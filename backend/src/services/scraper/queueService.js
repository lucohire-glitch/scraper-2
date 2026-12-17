import fs from 'node:fs';
import { ScraperModel } from '../../models/scraperModel.js';
import { ScraperEngine } from './scraperEngine.js';
import { DiscoveryService } from './discoveryService.js';
import { lookupNseCompany } from './nseDirectory.js';
import { parseCsvPayload, prepareCsvCompanies } from './csvParser.js';
import { isLocalDb } from '../../config/db.js';

const REFILL_WINDOW_BYTES = 512 * 1024;
const REFILL_LOW_WATER_MARK = 250;
const _refillInflight = new Map();

let isDrainActive = false;
let manualScanRefCount = 0;
let manualScanState = {
  active: false,
  companyId: null,
  companyName: '',
  startedAt: null,
  autoPausedBatchIds: [],
};
let cachedGlobalSettings = {
  global_enabled: true,
  smart_auto_frequency: true,
  daily_min_jobs: 25,
  weekly_min_jobs: 5,
  auto_pause_zero_scans: 3,
  worker_concurrency: 5,
};
let cachedSettingsAt = 0;
let _statsCache = null;
let _statsCacheAt = 0;
let _statsInflight = null;

export const ScraperQueueService = {
  async getGlobalSettingsCached(force = false) {
    const now = Date.now();
    if (!force && now - cachedSettingsAt < 3000) {
      return cachedGlobalSettings;
    }
    try {
      cachedGlobalSettings = await ScraperModel.getGlobalSettings();
      cachedSettingsAt = now;
    } catch {
      // keep previous cached value
    }
    return cachedGlobalSettings;
  },

  setGlobalSettingsCache(next) {
    if (next) {
      cachedGlobalSettings = {
        ...cachedGlobalSettings,
        ...next,
        global_enabled: next.global_enabled !== false,
        smart_auto_frequency: next.smart_auto_frequency !== false,
      };
      cachedSettingsAt = Date.now();
    }
  },

  async isGlobalEnabled(force = false) {
    const s = await this.getGlobalSettingsCached(force);
    return s.global_enabled !== false;
  },

  isManualScanActive() {
    return Boolean(manualScanState.active || manualScanRefCount > 0);
  },

  getManualScanState() {
    return { ...manualScanState };
  },

  /**
   * Preemptively pause active queue(s) while a manual single-company scan executes,
   * then automatically resume the paused queue(s) as soon as manual scan finishes.
   */
  async runManualSingleCompanyScan(companyId, companyName, options = {}) {
    manualScanRefCount++;
    if (manualScanRefCount === 1) {
      let pausedIds = [];
      try {
        pausedIds = await ScraperModel.pauseRunningBatchesForManualScan();
      } catch (e) {
        console.warn('[Manual Scan] Could not pause running batches:', e.message);
      }
      manualScanState = {
        active: true,
        companyId,
        companyName: companyName || `Company #${companyId}`,
        startedAt: new Date().toISOString(),
        autoPausedBatchIds: pausedIds,
      };
    } else {
      manualScanState = {
        ...manualScanState,
        active: true,
        companyId,
        companyName: companyName || manualScanState.companyName,
      };
    }

    try {
      const result = await ScraperEngine.scanCompany(companyId, options);
      return {
        ...result,
        autoPausedQueues: manualScanState.autoPausedBatchIds.length > 0,
        autoPausedBatchIds: [...manualScanState.autoPausedBatchIds],
      };
    } finally {
      manualScanRefCount = Math.max(0, manualScanRefCount - 1);
      if (manualScanRefCount === 0) {
        const toResume = [...manualScanState.autoPausedBatchIds];
        manualScanState = {
          active: false,
          companyId: null,
          companyName: '',
          startedAt: null,
          autoPausedBatchIds: [],
        };
        try {
          await ScraperModel.resumeManualPausedBatches(toResume);
          await ScraperModel.promoteNextQueuedBatch();
        } catch (e) {
          console.warn('[Manual Scan] Could not resume auto-paused batches:', e.message);
        }
        this.triggerBackgroundDrain(3);
      }
    }
  },

  /**
   * Enqueue a single company for background scanning
   */
  async enqueueScan(companyId, options = {}) {
    const company = await ScraperModel.getCompanyById(companyId);
    if (!company) throw new Error(`Company with ID ${companyId} not found`);

    const task = await ScraperModel.enqueueJob({
      companyId: company.id,
      companyName: company.name,
      taskType: options.taskType || 'COMPANY_SCAN',
      priority: options.priority || 1,
      payload: {
        keyword: options.keyword,
        title: options.title,
        location: options.location,
        enqueuedAt: new Date().toISOString()
      },
      maxAttempts: options.maxAttempts || 2,
      batchId: options.batchId || null,
    });
    if (options.startWorker !== false && !this.isManualScanActive()) {
      this.triggerBackgroundDrain(3);
    }
    return task;
  },

  /**
   * Enqueue all allowed & enabled companies in bulk via single-SQL batching (handles 7L+ companies)
   */
  async enqueueAllAllowed(options = {}) {
    const summary = await ScraperModel.getStorageSummary();
    const batchSize = Math.max(10, Math.min(1000, parseInt(options.batchSize, 10) || 100));
    const batch = await ScraperModel.createImportBatch({
      label: options.label || `Full Portal Scan`,
      totalCompanies: 0,
      batchSize,
    });
    const insertedCount = await ScraperModel.enqueueCompaniesByFilter({
      filter: {},
      batchId: batch.id,
      taskType: 'BULK_SCAN',
      priority: options.priority || 2,
      maxAttempts: 1,
      batchSize,
    });
    const synced = (await ScraperModel.syncBatchProgress(batch.id)) || batch;
    const globalOn = await this.isGlobalEnabled(true);
    if (options.startWorker !== false && insertedCount > 0 && globalOn && !this.isManualScanActive()) {
      this.triggerBackgroundDrain(5);
    }

    return {
      enqueuedCount: insertedCount,
      batch: synced,
      totalCatalogCompanies: summary?.total_companies || insertedCount,
    };
  },

  /**
   * Automatically detect all companies with INCOMPLETE or PARTIAL scans
   * and enqueue them with high priority for auto-retry
   */
  async enqueueIncompleteRetries() {
    const incomplete = await ScraperModel.getIncompleteCompanies();
    const retried = [];

    for (const c of incomplete) {
      const job = await ScraperModel.enqueueJob({
        companyId: c.id,
        companyName: c.name,
        taskType: 'INCOMPLETE_RETRY',
        priority: 5, // Higher priority than normal scans
        payload: {
          lastStatus: c.last_scan_status,
          expectedCount: c.expected_count,
          extractedCount: c.extracted_count,
          reason: `Auto-retry scheduled: Extracted ${c.extracted_count} of ${c.expected_count} expected`,
          enqueuedAt: new Date().toISOString()
        },
        maxAttempts: 2
      });
      retried.push({ companyId: c.id, name: c.name, jobId: job.id });
    }

    if (retried.length > 0) {
      this.triggerBackgroundDrain(3);
    }

    return {
      retriedCount: retried.length,
      companies: retried
    };
  },

  /**
   * Top up a file-backed import batch from VPS SSD into scraper_queue in rolling 512 KB slices
   * so Crore+ CSVs take ~0 RAM and keep the DB queue lean.
   */
  async refillFileBackedBatchIfNeeded(batchId = null, lowWaterMark = REFILL_LOW_WATER_MARK) {
    const key = batchId ? `batch:${batchId}` : 'active';
    if (_refillInflight.has(key)) return _refillInflight.get(key);

    const runPromise = (async () => {
      const batch = await ScraperModel.getFileBackedBatchNeedingRefill(batchId, lowWaterMark);
      if (!batch || !batch.source_file_path) return 0;
      if (batch.status === 'PAUSED' || batch.status === 'STOPPED' || batch.status === 'COMPLETED' || batch.status === 'FAILED') {
        return 0;
      }

      let fd = null;
      let totalAddedThisPass = 0;
      let totalEnqueuedInDb = Number(batch.total_enqueued_in_db || 0);
      try {
        fd = await fs.promises.open(batch.source_file_path, 'r');
        const stat = await fd.stat();
        let currentByte = Number(batch.processed_file_bytes || 0);
        if (currentByte >= stat.size) {
          if (batch.upload_complete !== false && Number(batch.source_file_bytes || 0) !== stat.size) {
            await ScraperModel.updateFileBatchAppendState(batch.id, {
              sourceFileBytes: stat.size,
              uploadComplete: true,
            });
          }
          return 0;
        }

        const MAX_SLICES_PER_PASS = 10;
        let sliceCount = 0;
        while (currentByte < stat.size && sliceCount < MAX_SLICES_PER_PASS) {
          sliceCount++;
          const toRead = Math.min(REFILL_WINDOW_BYTES, stat.size - currentByte);
          const buf = Buffer.allocUnsafe(toRead);
          const { bytesRead } = await fd.read(buf, 0, toRead, currentByte);
          if (bytesRead <= 0) break;

          const slice = buf.subarray(0, bytesRead);
          const atDiskEnd = currentByte + bytesRead >= stat.size;
          const canConsumeRemainder = atDiskEnd && batch.upload_complete !== false;

          let consumeBytes = bytesRead;
          if (!canConsumeRemainder) {
            const lastNl = slice.lastIndexOf(0x0a);
            if (lastNl >= 0) {
              consumeBytes = lastNl + 1;
            } else if (atDiskEnd && !batch.upload_complete) {
              break;
            }
          }

          let chunkStr = slice.subarray(0, consumeBytes).toString('utf8').replace(/^\uFEFF/, '');
          const nextOffset = currentByte + consumeBytes;

          if (currentByte > 0 && batch.csv_header_line && chunkStr.trim()) {
            const firstLine = chunkStr.split(/\r?\n/, 1)[0]?.trim() || '';
            if (firstLine !== batch.csv_header_line.trim()) {
              chunkStr = `${batch.csv_header_line.trim()}\n${chunkStr}`;
            }
          }

          const parsed = parseCsvPayload(chunkStr);
          if (parsed.rows.length > 0) {
            const { prepared } = prepareCsvCompanies(parsed.rows, DiscoveryService, lookupNseCompany);
            if (prepared.length > 0) {
              const created = await ScraperModel.bulkCreateOrFindCompanies(prepared);
              const inserted = await ScraperModel.enqueueBulkCompanies(
                created,
                batch.id,
                'CSV_UPLOAD_SCAN',
                3,
                1,
                {
                  batchSize: batch.batch_size || 100,
                  startOffset: totalEnqueuedInDb,
                  skipDuplicates: true,
                }
              );
              totalAddedThisPass += inserted.length;
              totalEnqueuedInDb += inserted.length;
              const skippedThisSlice = Number(inserted.skippedCount || 0);
              if (skippedThisSlice > 0) {
                await ScraperModel.incrementBatchSkippedDuplicates(batch.id, skippedThisSlice);
              }
            }
          }

          currentByte = nextOffset;
          await ScraperModel.updateFileBatchCursor(batch.id, { processedFileBytes: currentByte });
          if (totalAddedThisPass > 0) break;
        }

        if (currentByte >= stat.size && batch.upload_complete !== false) {
          await ScraperModel.syncBatchProgress(batch.id);
        }
        return totalAddedThisPass;
      } catch (err) {
        console.warn(`[Queue Refill] Batch #${batch.id} byte-slice refill failed:`, err.message);
        return 0;
      } finally {
        if (fd) await fd.close().catch(() => {});
      }
    })().finally(() => {
      if (_refillInflight.get(key) === runPromise) _refillInflight.delete(key);
    });

    _refillInflight.set(key, runPromise);
    return runPromise;
  },

  /**
   * Process a single queued task atomically
   */
  async processNextJob(workerId = `worker-${process.pid}`) {
    if (this.isManualScanActive()) return null;
    if (!(await this.isGlobalEnabled())) return null;

    let job = await ScraperModel.dequeueNextJob(workerId);
    if (!job) {
      const refilled = await this.refillFileBackedBatchIfNeeded(null, REFILL_LOW_WATER_MARK).catch(() => 0);
      if (refilled > 0) {
        job = await ScraperModel.dequeueNextJob(workerId);
      }
      if (!job) return null;
    } else if (job.batch_id) {
      this.refillFileBackedBatchIfNeeded(job.batch_id, REFILL_LOW_WATER_MARK).catch(() => {});
    }

    console.log(`[Queue Worker ${workerId}] Processing task #${job.id}: ${job.company_name} (${job.task_type}, Batch #${job.batch_id || '-'} Sub #${job.sub_batch_index || 1}). Attempt ${job.attempts}/${job.max_attempts}`);

    try {
      const scanResult = await ScraperEngine.scanCompany(job.company_id, job.payload || {});

      // Complete whenever jobs were extracted OR explicit 0 openings verified.
      // Only retry zero-job INCOMPLETE / SOURCE_ERROR failures when attempts remain.
      const hasExtracted = (scanResult.jobsExtracted || 0) > 0;
      const isTerminalSuccess =
        hasExtracted ||
        scanResult.status === 'PASS' ||
        scanResult.status === 'NO_OPENINGS' ||
        scanResult.status === 'ACCESS_RESTRICTED';

      if (!isTerminalSuccess) {
        const msg = scanResult.scanRun?.outcome_notes || `Scan ended with ${scanResult.status}`;
        const delay = Math.pow(2, job.attempts) * 20;
        await ScraperModel.failOrRetryQueueJob(job.id, msg, delay);
        if (job.batch_id && job.attempts >= job.max_attempts) {
          await ScraperModel.incrementBatchProgress(job.batch_id, {
            failedDelta: 1,
            subBatchIndex: job.sub_batch_index || 1,
          });
        }
        return { jobId: job.id, status: job.attempts < job.max_attempts ? 'RETRY_SCHEDULED' : 'FAILED', delay, scanResult };
      }

      // Mark completed successfully
      await ScraperModel.completeQueueJob(job.id, {
        jobsExtracted: scanResult.jobsExtracted,
        reportedCount: scanResult.reportedCount,
        status: scanResult.status,
        coverage: scanResult.coverage
      });
      if (job.batch_id) {
        await ScraperModel.incrementBatchProgress(job.batch_id, {
          succeededDelta: 1,
          subBatchIndex: job.sub_batch_index || 1,
        });
      }

      return { jobId: job.id, status: 'COMPLETED', scanResult };
    } catch (err) {
      console.error(`[Queue Worker ${workerId}] Task #${job.id} threw error:`, err.message);
      const delay = Math.pow(2, job.attempts) * 20;
      const updated = await ScraperModel.failOrRetryQueueJob(job.id, err.message, delay);
      if (job.batch_id && updated?.status === 'FAILED') {
        await ScraperModel.incrementBatchProgress(job.batch_id, {
          failedDelta: 1,
          subBatchIndex: job.sub_batch_index || 1,
        });
      }
      return { jobId: job.id, status: 'ERROR_OR_RETRY', error: err.message };
    }
  },

  /**
   * Non-blocking background queue drainer so bulk CSV uploads & batch scans progress automatically
   * across queued lists and auto-broken sub-batches, pausing gracefully on manual scan.
   */
  triggerBackgroundDrain(concurrency = null) {
    if (isDrainActive || this.isManualScanActive()) return;
    isDrainActive = true;

    (async () => {
      try {
        const settings = await this.getGlobalSettingsCached(true);
        if (settings.global_enabled === false) return;
        const maxWorkers = isLocalDb ? 5 : 2;
        const breatherMs = isLocalDb ? 100 : 500;
        const workerCount = Math.max(1, Math.min(maxWorkers, Number(concurrency ?? settings.worker_concurrency ?? maxWorkers) || maxWorkers));
        await ScraperModel.resetStaleRunningJobs(5);
        await ScraperModel.promoteNextQueuedBatch();
        while (true) {
          if (this.isManualScanActive()) break;
          const liveSettings = await this.getGlobalSettingsCached();
          if (liveSettings.global_enabled === false) break;
          const activeCount = Math.max(1, Math.min(maxWorkers, Number(concurrency ?? liveSettings.worker_concurrency ?? workerCount) || maxWorkers));
          const activePromises = [];
          for (let i = 0; i < activeCount; i++) {
            activePromises.push(this.processNextJob(`bg-worker-${i + 1}`));
          }
          const batchResults = await Promise.all(activePromises);
          const processedHere = batchResults.filter(Boolean).length;
          if (processedHere === 0) break;
          await new Promise((r) => setTimeout(r, breatherMs));
        }
      } catch (err) {
        console.warn('[Background Drain] Worker loop error:', err.message);
      } finally {
        isDrainActive = false;
      }
    })();
  },

  /**
   * Run a concurrency-controlled batch of queued jobs (e.g. for manual trigger / cron)
   */
  async processBatch(concurrency = 2, maxTasks = 10) {
    const results = [];
    let processed = 0;

    while (processed < maxTasks && !this.isManualScanActive()) {
      const activePromises = [];
      for (let i = 0; i < concurrency && (processed + i) < maxTasks; i++) {
        activePromises.push(this.processNextJob(`worker-${i + 1}`));
      }

      const batchResults = await Promise.all(activePromises);
      const activeCount = batchResults.filter(Boolean).length;
      if (activeCount === 0) {
        break;
      }

      results.push(...batchResults.filter(Boolean));
      processed += activeCount;
    }

    return {
      processedCount: results.length,
      results,
      stats: await ScraperModel.getQueueStats()
    };
  },

  async pauseQueue(batchId) {
    const updated = await ScraperModel.pauseBatch(batchId, false);
    _statsCacheAt = 0;
    if (!this.isManualScanActive()) {
      this.triggerBackgroundDrain(3);
    }
    return updated;
  },

  async resumeQueue(batchId) {
    const updated = await ScraperModel.resumeBatch(batchId);
    _statsCacheAt = 0;
    if (!this.isManualScanActive()) {
      this.triggerBackgroundDrain(5);
    }
    return updated;
  },

  async stopQueue(batchId) {
    const updated = await ScraperModel.stopBatch(batchId);
    _statsCacheAt = 0;
    if (!this.isManualScanActive()) {
      this.triggerBackgroundDrain(3);
    }
    return updated;
  },

  async removeQueue(batchId) {
    const updated = await ScraperModel.removeBatch(batchId);
    _statsCacheAt = 0;
    if (!this.isManualScanActive()) {
      this.triggerBackgroundDrain(5);
    }
    return updated;
  },

  async restoreQueue(batchId) {
    const updated = await ScraperModel.restoreBatch(batchId);
    _statsCacheAt = 0;
    if (!this.isManualScanActive()) {
      this.triggerBackgroundDrain(5);
    }
    return updated;
  },

  async getQueueReport(batchId, options = {}) {
    return ScraperModel.getBatchReport(batchId, options);
  },

  /**
   * Get immediate engine status, FIFO queue list, live batch progress, working/queued items & storage summary
   */
  async getStats(force = false) {
    const now = Date.now();
    if (!force && _statsCache && now - _statsCacheAt < 3000) {
      return _statsCache;
    }
    if (_statsInflight) return _statsInflight;

    _statsInflight = (async () => {
      try {
        const globalSettings = await this.getGlobalSettingsCached(false);
        await ScraperModel.promoteNextQueuedBatch().catch(() => null);
        const [stats, activeBatch, queues, workingQueued, recentItems, incompleteCompanies, storageSummary] = await Promise.all([
          ScraperModel.getQueueStats(),
          ScraperModel.getActiveBatch(),
          ScraperModel.getAllBatches(40),
          ScraperModel.getWorkingAndQueuedItems(),
          ScraperModel.getQueueItems(null, 15),
          ScraperModel.getIncompleteCompanies(),
          ScraperModel.getStorageSummary(),
        ]);

        const activeQueues = queues.filter((q) => !q.isRemoved && q.status !== 'REMOVED');
        const runningBatch = activeQueues.find((q) => q.status === 'RUNNING') || null;
        if (runningBatch?.isFileBacked) {
          this.refillFileBackedBatchIfNeeded(runningBatch.id, REFILL_LOW_WATER_MARK).catch(() => {});
        }
        const queuedBatches = activeQueues.filter((q) => q.status === 'QUEUED');
        const pausedBatches = activeQueues.filter((q) => q.status === 'PAUSED');

        let engineStatus = 'IDLE';
        let engineStatusLabel = 'Ready / Idle';
        if (!globalSettings.global_enabled) {
          engineStatus = 'OFF';
          engineStatusLabel = 'Scraper OFF (Globally Paused)';
        } else if (this.isManualScanActive()) {
          engineStatus = 'MANUAL_SCAN';
          engineStatusLabel = `Manual Scan Active: ${manualScanState.companyName}`;
        } else if (runningBatch || (stats?.running_count || 0) > 0) {
          engineStatus = 'RUNNING';
          engineStatusLabel = runningBatch
            ? `Running — ${runningBatch.label} (Batch ${runningBatch.currentSubBatch}/${runningBatch.totalSubBatches})`
            : `Running (${stats.running_count} active)`;
        } else if (pausedBatches.length > 0 && queuedBatches.length === 0) {
          engineStatus = 'PAUSED';
          engineStatusLabel = `Paused (${pausedBatches.length} queue${pausedBatches.length > 1 ? 's' : ''} paused)`;
        } else if (queuedBatches.length > 0 || (stats?.pending_tasks_count || 0) > 0) {
          engineStatus = 'QUEUED';
          engineStatusLabel = `Queued (${queuedBatches.length || stats.pending_tasks_count} waiting)`;
        }

        const out = {
          engineStatus,
          engineStatusLabel,
          settings: globalSettings,
          manualScan: this.getManualScanState(),
          queues,
          stats,
          activeBatch: runningBatch || activeBatch,
          workingCompanies: workingQueued.workingCompanies,
          queuedCompanies: workingQueued.queuedCompanies,
          storageSummary,
          isDraining: isDrainActive,
          incompleteCount: incompleteCompanies.length,
          incompleteCompanies: incompleteCompanies.map(c => ({
            id: c.id,
            name: c.name,
            expected: c.expected_count,
            extracted: c.extracted_count,
            lastStatus: c.last_scan_status
          })),
          recentTasks: recentItems
        };
        _statsCache = out;
        _statsCacheAt = Date.now();
        return out;
      } finally {
        _statsInflight = null;
      }
    })();

    return _statsInflight;
  }
};

