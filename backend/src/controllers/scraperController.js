import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { ScraperModel } from '../models/scraperModel.js';
import { ScraperEngine } from '../services/scraper/scraperEngine.js';
import { DiscoveryService } from '../services/scraper/discoveryService.js';
import { ScraperQueueService } from '../services/scraper/queueService.js';
import { lookupNseCompany } from '../services/scraper/nseDirectory.js';
import { parseCsvPayload, isCsvHeaderLine, prepareCsvCompanies } from '../services/scraper/csvParser.js';
import { sendEmail } from '../services/mailService.js';
import { buildJobSlug, extractJobIdFromParam, queryJobCollection, invalidateSitemapCache, cleanJobTitleDisplay, cleanCompanyNameDisplay, cleanJobDescriptionText } from './seoController.js';
import { getSeoIndexingStatus, runSeoIndexingPush, notifyJobUrlsChanged } from '../services/seoIndexingService.js';
import { getJobUniqueBlocks, enqueueIndexingJob, processIndexingQueue, formatSalaryDetailed } from '../services/seoHealthService.js';
import { enrichJobIfNeeded } from '../services/scraper/jobEnrichmentService.js';
import { recordSiteSearch } from '../services/keywordDiscoveryService.js';
import { pool } from '../config/db.js';

const CSV_QUEUE_UPLOAD_DIR = path.resolve(process.cwd(), 'uploads', 'csv_queues');

export const ScraperController = {
  // Add single company
  async addCompany(req, res) {
    const { name, website, careerUrl, contactEmail, country } = req.body;

    // 1. Guard against 3rd-party job portals / aggregators
    const portalDetected =
      DiscoveryService.isJobPortal(name) ||
      DiscoveryService.isJobPortal(website) ||
      DiscoveryService.isJobPortal(careerUrl) ||
      DiscoveryService.isJobPortal(contactEmail);

    if (portalDetected) {
      return res.status(400).json({
        success: false,
        error: 'JOB_PORTAL_BLOCKED',
        reason: `Scanning 3rd-party job portals ("${portalDetected}") is strictly blocked. LucoHire Engine only connects directly to official company career sites (e.g. accenture.com, stripe.com, adobe.com) to guarantee 100% active, verified, and unexpired employer jobs without intermediary spam. Please enter the direct hiring company name or official website.`
      });
    }

    // Normalize input from company name, website, or email
    const norm = DiscoveryService.normalizeCompanyInput({
      name,
      website,
      careerUrl,
      contactEmail,
    });

    if (!norm.name || norm.name === 'Unnamed Company') {
      return res.status(400).json({ error: 'Please provide at least a company name, official website, or email' });
    }

    const company = await ScraperModel.createOrFindCompany({
      name: norm.name,
      website: norm.websiteGuessed ? '' : norm.website,
      careerUrl: norm.careerUrl,
      contactEmail: norm.contactEmail,
      country: country || (norm.nseMatch ? 'India' : ''),
      symbol: norm.nseMatch?.symbol || '',
      atsProvider: norm.nseMatch?.ats || '',
    });
    return res.status(201).json({ success: true, company });
  },

  // Bulk import CSV (supports NSE format SYMBOL + NAME OF COMPANY, Standard CSV, or raw csvText)
  // Streams unlimited file sizes chunk-by-chunk with auto-break batches (default 100/batch)
  async importCsv(req, res) {
    const {
      companies: bodyCompanies,
      csvText,
      label,
      autoQueue = true,
      batchSize: rawBatchSize = 100,
      appendToBatchId = null,
      startOffset = 0,
      isFinalChunk = true,
      allowRescan = false,
      fileHash = '',
    } = req.body || {};

    let rawItems = [];
    let detectedFormat = 'JSON_ARRAY';

    if (typeof csvText === 'string' && csvText.trim()) {
      const parsed = parseCsvPayload(csvText);
      rawItems = parsed.rows;
      detectedFormat = parsed.detectedFormat;
    } else if (Array.isArray(bodyCompanies) && bodyCompanies.length > 0) {
      rawItems = bodyCompanies;
    } else {
      return res.status(400).json({ error: 'Provide either csvText or a non-empty companies array.' });
    }

    if (rawItems.length === 0) {
      return res.status(400).json({ error: 'No valid company rows found in uploaded CSV.' });
    }

    let effectiveHash = String(fileHash || '').trim();
    if (!effectiveHash && !appendToBatchId && isFinalChunk) {
      if (typeof csvText === 'string' && csvText.trim()) {
        effectiveHash = `csv:${crypto.createHash('sha256').update(csvText.trim()).digest('hex')}`;
      } else if (Array.isArray(bodyCompanies) && bodyCompanies.length > 0) {
        const normKey = bodyCompanies
          .map((c) => String(c?.name || '').trim().toLowerCase())
          .filter(Boolean)
          .sort()
          .join('\n');
        if (normKey) {
          effectiveHash = `arr:${crypto.createHash('sha256').update(normKey).digest('hex')}`;
        }
      }
    }

    if (!appendToBatchId && !allowRescan && effectiveHash) {
      const dupBatch = await ScraperModel.findDuplicateBatch({ fileHash: effectiveHash });
      if (dupBatch) {
        return res.json({
          success: true,
          duplicate: true,
          inTrash: Boolean(dupBatch.isRemoved),
          detectedFormat,
          importedCount: 0,
          enqueuedCount: 0,
          skippedDuplicates: rawItems.length,
          existingBatch: dupBatch,
          batch: dupBatch,
          companies: [],
          rejectedPortals: [],
          message: dupBatch.isRemoved
            ? `This list was already uploaded earlier as Queue #${dupBatch.id} (currently in Removed tab). Restore it instead of re-uploading.`
            : `Duplicate list skipped: already uploaded as Queue #${dupBatch.id} (${dupBatch.status}). Duplicate data will not be scanned or saved again.`,
        });
      }
    }

    const { prepared, rejectedPortals } = prepareCsvCompanies(rawItems, DiscoveryService, lookupNseCompany);

    const created = await ScraperModel.bulkCreateOrFindCompanies(prepared);
    const cleanBatchSize = Math.max(10, Math.min(1000, parseInt(rawBatchSize, 10) || 100));

    let batch = null;
    let enqueuedCount = 0;
    let skippedDuplicates = 0;
    const globalOn = await ScraperQueueService.isGlobalEnabled();

    if (autoQueue && created.length > 0) {
      if (appendToBatchId) {
        const existingBatch = await ScraperModel.getBatchById(parseInt(appendToBatchId, 10));
        if (!existingBatch) {
          return res.status(404).json({ error: 'Target queue batch not found for chunk append.' });
        }
        const effectiveBatchSize = existingBatch.batchSize || cleanBatchSize;
        const offsetVal = Number(startOffset) > 0 ? Number(startOffset) : existingBatch.total;
        const insertedQueue = await ScraperModel.enqueueBulkCompanies(
          created,
          existingBatch.id,
          'CSV_UPLOAD_SCAN',
          3,
          1,
          { batchSize: effectiveBatchSize, startOffset: offsetVal, skipDuplicates: !allowRescan }
        );
        enqueuedCount = insertedQueue.length;
        skippedDuplicates = Number(insertedQueue.skippedCount || 0);
        const updatedHeader = enqueuedCount > 0
          ? await ScraperModel.appendToImportBatch(existingBatch.id, enqueuedCount)
          : existingBatch;
        if (skippedDuplicates > 0) {
          await ScraperModel.incrementBatchSkippedDuplicates(existingBatch.id, skippedDuplicates);
        }
        if (isFinalChunk) {
          batch = (await ScraperModel.syncBatchProgress(existingBatch.id)) || updatedHeader || existingBatch;
        } else {
          batch = updatedHeader || existingBatch;
        }
        if (enqueuedCount > 0 && globalOn && !ScraperQueueService.isManualScanActive()) {
          ScraperQueueService.triggerBackgroundDrain(5);
        }
      } else {
        const batchLabel = label || (detectedFormat === 'NSE_EQUITY_CSV'
          ? `NSE List (${created.length} companies)`
          : `Company List (${created.length} companies)`);
        batch = await ScraperModel.createImportBatch({
          label: batchLabel,
          totalCompanies: created.length,
          batchSize: cleanBatchSize,
          fileHash: effectiveHash,
        });
        const insertedQueue = await ScraperModel.enqueueBulkCompanies(
          created,
          batch.id,
          'CSV_UPLOAD_SCAN',
          3,
          1,
          { batchSize: cleanBatchSize, startOffset: 0, skipDuplicates: !allowRescan }
        );
        enqueuedCount = insertedQueue.length;
        skippedDuplicates = Number(insertedQueue.skippedCount || 0);
        if (enqueuedCount === 0 && skippedDuplicates > 0) {
          await pool.query(`DELETE FROM scraper_import_batches WHERE id = $1`, [batch.id]).catch(() => { });
          return res.json({
            success: true,
            duplicate: true,
            allCompaniesDuplicate: true,
            detectedFormat,
            importedCount: created.length,
            enqueuedCount: 0,
            skippedDuplicates,
            batch: null,
            companies: created.slice(0, 50),
            rejectedPortals,
            message: `All ${skippedDuplicates.toLocaleString()} companies in this list are already scanned or in an active queue. No duplicate scan was started.`,
          });
        }
        if (skippedDuplicates > 0) {
          await ScraperModel.incrementBatchSkippedDuplicates(batch.id, skippedDuplicates);
        }
        if (isFinalChunk) {
          batch = (await ScraperModel.syncBatchProgress(batch.id)) || batch;
        }
        if (enqueuedCount > 0 && globalOn && !ScraperQueueService.isManualScanActive()) {
          ScraperQueueService.triggerBackgroundDrain(5);
        }
      }
    }

    return res.json({
      success: true,
      detectedFormat,
      importedCount: created.length,
      enqueuedCount,
      skippedDuplicates,
      batch,
      companies: created.slice(0, 50),
      rejectedPortals
    });
  },

  // Trigger scan for filtered list (unlimited companies via SQL filter) or explicit companyIds
  async scanBatch(req, res) {
    const { companyIds, filter, label, batchSize = 100 } = req.body || {};
    const cleanBatchSize = Math.max(10, Math.min(1000, parseInt(batchSize, 10) || 100));
    const globalOn = await ScraperQueueService.isGlobalEnabled();

    if (filter && typeof filter === 'object') {
      const batch = await ScraperModel.createImportBatch({
        label: label || 'Filtered Batch Rescan',
        totalCompanies: 0,
        batchSize: cleanBatchSize,
      });
      const enqueuedCount = await ScraperModel.enqueueCompaniesByFilter({
        filter,
        batchId: batch.id,
        taskType: 'MANUAL_BATCH_SCAN',
        priority: 4,
        batchSize: cleanBatchSize,
        maxAttempts: 1,
      });
      const syncedBatch = (await ScraperModel.syncBatchProgress(batch.id)) || batch;
      if (enqueuedCount > 0 && globalOn && !ScraperQueueService.isManualScanActive()) {
        ScraperQueueService.triggerBackgroundDrain(5);
      }
      return res.status(202).json({
        success: true,
        queued: true,
        enqueuedCount,
        batch: syncedBatch,
      });
    }

    if (!Array.isArray(companyIds) || companyIds.length === 0) {
      return res.status(400).json({ error: 'Provide either a filter object or non-empty companyIds array.' });
    }
    const cleanIds = [...new Set(companyIds.map((id) => parseInt(id, 10)).filter((id) => Number.isInteger(id) && id > 0))];
    if (cleanIds.length === 0) {
      return res.status(400).json({ error: 'No valid company IDs provided.' });
    }

    const targetsRes = await pool.query(
      `SELECT id, name, symbol, access_status, is_scan_enabled
       FROM scraped_companies
       WHERE id = ANY($1::int[]) AND access_status <> 'BLOCKED_BY_OWNER' AND COALESCE(is_scan_enabled, true) = true`,
      [cleanIds]
    );
    const targets = targetsRes.rows;
    if (targets.length === 0) {
      return res.status(404).json({ error: 'No eligible active companies found to scan.' });
    }

    const batch = await ScraperModel.createImportBatch({
      label: label || `Manual Batch Rescan (${targets.length} companies)`,
      totalCompanies: targets.length,
      batchSize: cleanBatchSize,
    });
    const inserted = await ScraperModel.enqueueBulkCompanies(
      targets,
      batch.id,
      'MANUAL_BATCH_SCAN',
      4,
      1,
      { batchSize: cleanBatchSize, startOffset: 0 }
    );
    const syncedBatch = (await ScraperModel.syncBatchProgress(batch.id)) || batch;
    if (globalOn && !ScraperQueueService.isManualScanActive()) {
      ScraperQueueService.triggerBackgroundDrain(5);
    }

    return res.status(202).json({
      success: true,
      queued: true,
      enqueuedCount: inserted.length,
      batch: syncedBatch,
    });
  },

  // Cancel all active queued / retry-scheduled tasks
  async cancelQueue(_req, res) {
    try {
      const result = await ScraperModel.cancelActiveQueue();
      return res.json({ success: true, ...result });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  },

  // Per-queue Pause / Resume / Stop / Report controls
  async pauseQueueBatch(req, res) {
    const batchId = parseInt(req.params.id, 10);
    if (!Number.isInteger(batchId)) return res.status(400).json({ error: 'Invalid queue batch ID' });
    try {
      const batch = await ScraperQueueService.pauseQueue(batchId);
      return res.json({ success: true, batch });
    } catch (err) {
      return res.status(err.message.includes('not found') ? 404 : 500).json({ error: err.message });
    }
  },

  async resumeQueueBatch(req, res) {
    const batchId = parseInt(req.params.id, 10);
    if (!Number.isInteger(batchId)) return res.status(400).json({ error: 'Invalid queue batch ID' });
    try {
      const batch = await ScraperQueueService.resumeQueue(batchId);
      return res.json({ success: true, batch });
    } catch (err) {
      return res.status(err.message.includes('not found') ? 404 : 500).json({ error: err.message });
    }
  },

  async stopQueueBatch(req, res) {
    const batchId = parseInt(req.params.id, 10);
    if (!Number.isInteger(batchId)) return res.status(400).json({ error: 'Invalid queue batch ID' });
    try {
      const batch = await ScraperQueueService.stopQueue(batchId);
      return res.json({ success: true, batch });
    } catch (err) {
      return res.status(err.message.includes('not found') ? 404 : 500).json({ error: err.message });
    }
  },

  async removeQueueBatch(req, res) {
    const batchId = parseInt(req.params.id, 10);
    if (!Number.isInteger(batchId)) return res.status(400).json({ error: 'Invalid queue batch ID' });
    try {
      const batch = await ScraperQueueService.removeQueue(batchId);
      return res.json({ success: true, batch });
    } catch (err) {
      return res.status(err.message.includes('not found') ? 404 : 500).json({ error: err.message });
    }
  },

  async restoreQueueBatch(req, res) {
    const batchId = parseInt(req.params.id, 10);
    if (!Number.isInteger(batchId)) return res.status(400).json({ error: 'Invalid queue batch ID' });
    try {
      const batch = await ScraperQueueService.restoreQueue(batchId);
      return res.json({ success: true, batch });
    } catch (err) {
      return res.status(err.message.includes('not found') ? 404 : 500).json({ error: err.message });
    }
  },

  async getQueueBatchReport(req, res) {
    const batchId = parseInt(req.params.id, 10);
    if (!Number.isInteger(batchId)) return res.status(400).json({ error: 'Invalid queue batch ID' });
    try {
      const report = await ScraperQueueService.getQueueReport(batchId, {
        tab: req.query.tab ? String(req.query.tab) : null,
        page: req.query.page ? parseInt(req.query.page, 10) : null,
        pageSize: req.query.pageSize ? parseInt(req.query.pageSize, 10) : null,
        search: req.query.search ? String(req.query.search) : '',
      });
      if (!report) return res.status(404).json({ error: 'Queue batch not found' });
      return res.json({ success: true, report });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  },

  // Quick manual single-company scan by name/domain (auto-pauses running queue & auto-resumes when done)
  async quickScanSingleCompany(req, res) {
    const { name, query, website, contactEmail, keyword, location } = req.body || {};
    const inputName = String(name || query || '').trim();
    if (!inputName && !website && !contactEmail) {
      return res.status(400).json({ error: 'Please enter a company name or official website to scan.' });
    }

    const portalDetected =
      DiscoveryService.isJobPortal(inputName) ||
      DiscoveryService.isJobPortal(website) ||
      DiscoveryService.isJobPortal(contactEmail);
    if (portalDetected) {
      return res.status(400).json({
        success: false,
        error: 'JOB_PORTAL_BLOCKED',
        reason: `Scanning 3rd-party job portals ("${portalDetected}") is blocked. Enter an official company name or domain.`,
      });
    }

    const norm = DiscoveryService.normalizeCompanyInput({
      name: inputName,
      website,
      contactEmail,
    });
    const company = await ScraperModel.createOrFindCompany({
      name: norm.name,
      website: norm.websiteGuessed ? '' : norm.website,
      careerUrl: norm.careerUrl,
      contactEmail: norm.contactEmail,
      country: norm.nseMatch ? 'India' : '',
      symbol: norm.nseMatch?.symbol || '',
      atsProvider: norm.nseMatch?.ats || '',
    });

    const result = await ScraperQueueService.runManualSingleCompanyScan(company.id, company.name, {
      keyword,
      location,
    });
    return res.json({
      success: true,
      company,
      ...result,
    });
  },

  // Get paginated companies + summary counts + database storage overview (scales to 7L+ companies)
  async getCompanies(req, res) {
    const {
      paginated,
      page,
      pageSize,
      search = '',
      frequencyFilter = 'all',
      statusFilter = 'all',
      hiringFilter = 'all',
      emailFilter = 'all',
      sortBy = 'queue_and_jobs',
      datePeriod = 'all',
      dateFrom = '',
      dateTo = '',
    } = req.query || {};

    if (paginated === 'true' || page !== undefined) {
      const [pagedRes, storageSummary, settings] = await Promise.all([
        ScraperModel.getCompaniesPaginated({
          page: page || 1,
          pageSize: pageSize || 50,
          search,
          frequencyFilter,
          statusFilter,
          hiringFilter,
          emailFilter,
          sortBy,
          datePeriod,
          dateFrom,
          dateTo,
        }),
        ScraperModel.getStorageSummary(),
        ScraperModel.getGlobalSettings(),
      ]);
      return res.json({
        success: true,
        ...pagedRes,
        storageSummary,
        settings,
      });
    }

    const [pagedFallback, storageSummary, settings] = await Promise.all([
      ScraperModel.getCompaniesPaginated({
        page: 1,
        pageSize: 200,
        search,
        frequencyFilter,
        statusFilter,
        hiringFilter,
        emailFilter,
        sortBy,
        datePeriod,
        dateFrom,
        dateTo,
      }),
      ScraperModel.getStorageSummary(),
      ScraperModel.getGlobalSettings(),
    ]);
    return res.json({
      success: true,
      ...pagedFallback,
      storageSummary,
      settings,
    });
  },

  async getSettings(_req, res) {
    try {
      const settings = await ScraperModel.getGlobalSettings();
      return res.json({ success: true, settings });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  },

  async updateSettings(req, res) {
    try {
      const {
        global_enabled,
        smart_auto_frequency,
        daily_min_jobs,
        weekly_min_jobs,
        auto_pause_zero_scans,
        worker_concurrency,
      } = req.body || {};
      const settings = await ScraperModel.updateGlobalSettings({
        global_enabled,
        smart_auto_frequency,
        daily_min_jobs,
        weekly_min_jobs,
        auto_pause_zero_scans,
        worker_concurrency,
      });
      ScraperQueueService.setGlobalSettingsCache(settings);
      if (settings.global_enabled && !ScraperQueueService.isManualScanActive()) {
        ScraperQueueService.triggerBackgroundDrain();
      }
      return res.json({ success: true, settings });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  },

  async applySmartFrequency(_req, res) {
    try {
      const summary = await ScraperModel.recalculateAllSmartFrequencies();
      return res.json({ success: true, summary });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  },

  async searchCompanyOptions(req, res) {
    try {
      const q = String(req.query.q || '').trim();
      const limit = Math.max(5, Math.min(80, parseInt(req.query.limit, 10) || 40));
      const options = await ScraperModel.searchCompanyOptions(q, limit);
      return res.json({ success: true, options });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  },

  async getAnalyticsCards(req, res) {
    try {
      const period = String(req.query.period || 'all').toLowerCase();
      const from = String(req.query.from || '').trim();
      const to = String(req.query.to || '').trim();
      const stats = await ScraperModel.getDateFilteredCardStats({ period, from, to });
      return res.json({ success: true, stats });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  },

  async updateCompanySchedule(req, res) {
    const companyId = parseInt(req.params.id, 10);
    if (!Number.isInteger(companyId)) return res.status(400).json({ error: 'Invalid company ID' });
    try {
      const { is_scan_enabled, scan_frequency, custom_scan_date } = req.body || {};
      const company = await ScraperModel.updateCompanySchedule(companyId, {
        is_scan_enabled,
        scan_frequency,
        custom_scan_date,
      });
      return res.json({ success: true, company });
    } catch (err) {
      return res.status(err.message.includes('not found') ? 404 : 500).json({ error: err.message });
    }
  },

  // Get company by ID
  async getCompanyById(req, res) {
    const { id } = req.params;
    const company = await ScraperModel.getCompanyById(id);
    if (!company) {
      return res.status(404).json({ error: 'Company not found' });
    }
    const scans = await ScraperModel.getScanRuns(id, 10);
    return res.json({ success: true, company, recentScans: scans });
  },

  // Update company access / verification status
  async updateCompany(req, res) {
    const { id } = req.params;
    const { access_status, verification_status, contact_email, career_url, website } = req.body;
    const fields = {};
    if (access_status) fields.access_status = access_status;
    if (verification_status) fields.verification_status = verification_status;
    if (contact_email !== undefined) fields.contact_email = contact_email;
    if (career_url !== undefined) fields.career_url = career_url;
    if (website !== undefined) fields.website = website;

    const updated = await ScraperModel.updateCompany(id, fields);
    return res.json({ success: true, company: updated });
  },

  // Trigger scan for a company (supports sync & background queue mode)
  async scanCompany(req, res) {
    const { id } = req.params;
    const { keyword, title, location, isAsync } = req.body || {};
    const useAsync = isAsync || req.query.async === 'true';

    try {
      const company = await ScraperModel.getCompanyById(id);
      if (!company) {
        return res.status(404).json({ error: 'Company not found' });
      }

      const portalDetected =
        DiscoveryService.isJobPortal(company.name) ||
        DiscoveryService.isJobPortal(company.website) ||
        DiscoveryService.isJobPortal(company.career_url);

      if (portalDetected) {
        return res.status(400).json({
          success: false,
          error: 'JOB_PORTAL_BLOCKED',
          reason: `Cannot scan "${company.name}": Detected as a 3rd-party job portal (${portalDetected}). Scanning job aggregators is prohibited to protect data freshness and direct application URLs.`
        });
      }

      // Background Queue execution: returns immediately to avoid serverless timeout
      if (useAsync) {
        const queuedTask = await ScraperQueueService.enqueueScan(id, { keyword, title, location });
        return res.status(202).json({
          success: true,
          queued: true,
          taskId: queuedTask.id,
          message: `Scan for ${company.name} successfully queued in background worker.`
        });
      }

      // Manual single-company scan auto-pauses running batch queues and resumes them automatically when done
      const result = await ScraperQueueService.runManualSingleCompanyScan(company.id, company.name, { keyword, title, location });
      return res.json({ success: true, ...result });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  },

  // Trigger scan for all allowed companies (Background Queue supported)
  async scanAll(req, res) {
    const useAsync = req.body?.isAsync !== false && req.query.sync !== 'true';
    try {
      if (useAsync) {
        const queueResult = await ScraperQueueService.enqueueAllAllowed();
        return res.status(202).json({
          success: true,
          queued: true,
          message: `Queued ${queueResult.enqueuedCount} companies for background scan without serverless timeout limits.`,
          ...queueResult
        });
      }

      const results = await ScraperEngine.scanAllAllowed();
      return res.json({ success: true, results });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  },

  // Get background queue stats, incomplete scans list, and recent tasks
  async getQueueStatus(_req, res) {
    try {
      const data = await ScraperQueueService.getStats();
      return res.json({ success: true, ...data });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  },

  // Process a batch of queued jobs (used by worker or cron)
  async processQueueBatch(req, res) {
    const concurrency = req.body?.concurrency ? parseInt(req.body.concurrency, 10) : 2;
    const maxTasks = req.body?.maxTasks ? parseInt(req.body.maxTasks, 10) : 5;
    try {
      const result = await ScraperQueueService.processBatch(concurrency, maxTasks);
      return res.json({ success: true, ...result });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  },

  // Trigger automatic retry for all incomplete/partial scans
  async retryIncompleteScans(_req, res) {
    try {
      const result = await ScraperQueueService.enqueueIncompleteRetries();
      return res.json({
        success: true,
        message: `Queued ${result.retriedCount} incomplete scans for automated retry.`,
        ...result
      });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  },

  // Daily Cron Rescan & Audit Job (Vercel Cron / External Scheduler / Admin)
  async triggerDailyCron(req, res) {
    const isVercelCron = Boolean(req.headers['x-vercel-cron']);
    const authHeader = req.headers.authorization || '';
    const cronSecret = process.env.CRON_SECRET;
    const isSecretAuthorized = cronSecret && authHeader === `Bearer ${cronSecret}`;
    const isAdmin = req.user?.role === 'admin';

    if (!isVercelCron && !isSecretAuthorized && !isAdmin) {
      return res.status(401).json({ error: 'Unauthorized cron request. Provide CRON_SECRET or run as admin.' });
    }

    try {
      console.log('[Daily Cron] Triggering daily full audit and rescan...');
      // 1. Enqueue all allowed companies for daily rescan
      const allQueued = await ScraperQueueService.enqueueAllAllowed();
      // 2. Enqueue any incomplete / failed retry jobs
      const retries = await ScraperQueueService.enqueueIncompleteRetries();
      // 3. Process immediate batch within serverless budget
      const batchResult = await ScraperQueueService.processBatch(2, 4);
      // 4. Refresh sitemap cache & push latest priority jobs via IndexNow / Google Indexing API (non-blocking)
      invalidateSitemapCache();
      runSeoIndexingPush({ indexNowLimit: 500, googleLimit: 100 }).catch(() => {});

      return res.json({
        success: true,
        cron: 'daily-rescan-audit',
        enqueuedCompanies: allQueued.enqueuedCount,
        incompleteRetries: retries.retriedCount,
        immediateBatch: batchResult,
        timestamp: new Date().toISOString()
      });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  },

  // Get scan runs history
  async getScanRuns(req, res) {
    const companyId = req.query.company_id ? parseInt(req.query.company_id, 10) : null;
    const limit = req.query.limit ? parseInt(req.query.limit, 10) : 50;
    const runs = await ScraperModel.getScanRuns(companyId, limit);
    return res.json({ success: true, scans: runs });
  },

  // Get single scan run detail with coverage report
  async getScanRunById(req, res) {
    const { id } = req.params;
    const scan = await ScraperModel.getScanRunById(id);
    if (!scan) {
      return res.status(404).json({ error: 'Scan run not found' });
    }
    return res.json({ success: true, scan });
  },

  // Partial Scan Recovery: retry unfinished parts only
  async retryPending(req, res) {
    const { id } = req.params;
    const scan = await ScraperModel.getScanRunById(id);
    if (!scan) {
      return res.status(404).json({ error: 'Scan run not found' });
    }

    // Trigger recovery scan
    const result = await ScraperEngine.scanCompany(scan.company_id);
    await ScraperModel.updateScanRun(id, {
      retry_outcome: 'Recovered via incremental retry. Earlier work preserved.',
      pending_tasks: [],
    });
    return res.json({ success: true, message: 'Recovery scan completed', result });
  },

  // Get jobs (supports searching by company, title, location, work mode, date range, or general search)
  async getJobs(req, res) {
    const {
      company_id,
      company_name,
      company_query,
      title,
      location,
      work_mode,
      status,
      is_published,
      search,
      date_from,
      date_to,
      limit,
      offset,
    } = req.query;
    const { jobs, totalCount } = await ScraperModel.getAllJobs({
      company_id: company_id ? parseInt(company_id, 10) : null,
      company_name: company_name || null,
      company_query: company_query || null,
      title: title || null,
      location: location || null,
      work_mode: work_mode || null,
      status: status || null,
      is_published: is_published !== undefined ? is_published === 'true' : null,
      search: search || null,
      date_from: date_from || null,
      date_to: date_to || null,
      limit: limit ? Math.min(parseInt(limit, 10) || 500, 5000) : 500,
      offset: offset ? parseInt(offset, 10) : 0,
    });
    return res.json({ success: true, jobs, count: jobs.length, totalCount });
  },

  // Toggle publish / unpublish
  async toggleJobPublish(req, res) {
    const { id } = req.params;
    const { is_published } = req.body;
    const updated = await ScraperModel.toggleJobPublish(id, is_published);
    if (!updated) {
      return res.status(404).json({ error: 'Job not found' });
    }
    invalidateSitemapCache();
    const canonicalUrl = `https://lucohire.com/jobs/${encodeURIComponent(buildJobSlug(updated))}`;
    const action = updated.is_published ? 'URL_UPDATED' : 'URL_DELETED';
    enqueueIndexingJob({ jobId: updated.id, url: canonicalUrl, type: action, priority: action === 'URL_UPDATED' ? 1 : 2 })
      .then(() => processIndexingQueue(10))
      .catch(() => {});
    notifyJobUrlsChanged([canonicalUrl], action).catch(() => {});
    return res.json({ success: true, job: updated });
  },

  // Delete job post completely & remove from Google / IndexNow crawl
  async deleteJob(req, res) {
    const id = parseInt(req.params.id, 10);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid job ID' });
    }
    const deleted = await ScraperModel.deleteJob(id);
    if (!deleted) {
      return res.status(404).json({ error: 'Job not found' });
    }
    invalidateSitemapCache();
    const canonicalUrl = `https://lucohire.com/jobs/${encodeURIComponent(buildJobSlug(deleted))}`;
    enqueueIndexingJob({ jobId: deleted.id, url: canonicalUrl, type: 'URL_DELETED', priority: 2 })
      .then(() => processIndexingQueue(10))
      .catch(() => {});
    notifyJobUrlsChanged([canonicalUrl], 'URL_DELETED').catch(() => {});
    return res.json({ success: true, deletedId: deleted.id });
  },

  // Public candidate jobs listing API (for LucoHire website)
  async getPublicJobs(req, res) {
    const { search, location, work_mode, category, experience, employment_type, limit, offset } = req.query;
    const { jobs, totalCount, didYouMean, isCorrected } = await ScraperModel.getAllJobs({
      status: 'ACTIVE',
      is_published: true,
      search: search || null,
      location: location || null,
      work_mode: (work_mode && work_mode !== 'All' && work_mode !== 'all') ? work_mode : null,
      category: (category && category !== 'all' && category !== 'All') ? category : null,
      experience: (experience && experience !== 'all' && experience !== 'All') ? experience : null,
      employment_type: (employment_type && employment_type !== 'all' && employment_type !== 'All') ? employment_type : null,
      limit: limit ? parseInt(limit, 10) : 60,
      offset: offset ? parseInt(offset, 10) : 0,
    });

    const officialCountRes = await pool.query(`
      SELECT COALESCE(SUM(COALESCE(s.reported_job_count, 0)), 46537) as official_count
      FROM scraped_companies c
      LEFT JOIN LATERAL (
        SELECT reported_job_count FROM scraper_scan_runs WHERE company_id = c.id AND reported_job_count IS NOT NULL ORDER BY created_at DESC LIMIT 1
      ) s ON true
    `).catch(() => ({ rows: [{ official_count: 46537 }] }));
    const officialTotalCount = parseInt(officialCountRes.rows[0]?.official_count || '46537', 10) || 46537;

    if ((search && String(search).trim().length >= 2) || (category && !/^all$/i.test(String(category)) && location && !/^all$/i.test(String(location)))) {
      recordSiteSearch({ search, location, category, resultsCount: totalCount }).catch(() => {});
    }

    return res.json({
      success: true,
      jobs: jobs.map(j => {
        const rawSkills = Array.isArray(j.skills)
          ? j.skills
          : typeof j.skills === 'string'
            ? j.skills.split(',')
            : [];
        const cleanSkills = Array.from(
          new Set(
            rawSkills
              .map((s) =>
                typeof s === 'string'
                  ? s.trim()
                  : s && typeof s === 'object'
                    ? String(s.name || s.skill || s.label || s.title || '').trim()
                    : ''
              )
              .filter(Boolean)
          )
        );
        const cleanTitle = cleanJobTitleDisplay(j.title);
        const cleanComp = cleanCompanyNameDisplay(j.company_name);
        return {
          id: j.id,
          slug: buildJobSlug(j),
          title: cleanTitle,
          company: cleanComp,
          company_website: j.company_website,
          company_email: j.contact_email || j.company_email,
          location: j.location,
          work_mode: j.work_mode,
          employment_type: j.employment_type,
          department: j.department,
          salary: j.salary,
          experience: j.experience,
          skills: cleanSkills,
          description: cleanJobDescriptionText(j.description || ''),
          external_job_id: j.external_job_id,
          ats_provider: j.ats_provider,
          apply_url: j.apply_url || j.original_job_url,
          last_verified: j.last_verified_at,
          created_at: j.created_at,
        };
      }),
      count: jobs.length,
      totalCount: totalCount || officialTotalCount || 46524,
      officialTotalCount,
      didYouMean,
      isCorrected,
    });
  },

  async getPublicJobCollection(req, res) {
    const type = String(req.params.type || '').toLowerCase();
    const slug = String(req.params.slug || '');
    const page = parseInt(req.query.page, 10) || 1;
    const pageSize = parseInt(req.query.pageSize, 10) || 20;
    const canonicalBasePath = req.query.cleanPath ? String(req.query.cleanPath) : '';
    const citySlug = req.query.city ? String(req.query.city) : '';
    if (!['company', 'city', 'role', 'category', 'category_city'].includes(type) || !slug.trim()) {
      return res.status(400).json({ error: 'Invalid collection type or slug.' });
    }
    const result = await queryJobCollection(type, slug, page, pageSize, {
      canonicalBasePath: canonicalBasePath || undefined,
      citySlug: citySlug || undefined,
    });
    if (!result) {
      return res.status(404).json({ success: false, notFound404: true, error: 'Collection not found.' });
    }
    if (Number(result.totalCount || 0) === 0) {
      return res.status(404).json({ success: false, notFound404: true, ...result });
    }
    return res.json({ success: true, ...result });
  },

  async getPublicJobById(req, res) {
    const jobId = extractJobIdFromParam(req.params.idOrSlug);
    if (!jobId || jobId <= 0) {
      return res.status(404).json({ error: 'Invalid job identifier.' });
    }

    const { rows } = await pool.query(
      `SELECT j.id, j.seo_slug, j.company_id, j.company_name, j.title, j.location, j.locations, j.work_mode,
              j.employment_type, j.department, j.experience, j.salary, j.skills, j.description,
              j.valid_through, j.status, j.is_published,
              j.original_job_url, j.apply_url, j.external_job_id, j.ats_provider,
              j.contact_email, j.last_verified_at, j.created_at,
              c.website AS company_website, c.contact_email AS company_contact_email,
              c.career_url AS company_career_url
       FROM scraped_jobs j
       LEFT JOIN scraped_companies c ON c.id = j.company_id
       WHERE j.id = $1
       LIMIT 1`,
      [jobId]
    );
    let j = rows[0];
    const isExpired = !j || j.status !== 'ACTIVE' || j.is_published !== true || (j.valid_through && new Date(j.valid_through).getTime() < Date.now());
    if (isExpired) {
      const fallbackRes = await pool.query(
        `SELECT id, seo_slug, company_name, title, location, work_mode, employment_type, salary, experience, last_verified_at, created_at
         FROM scraped_jobs
         WHERE status = 'ACTIVE' AND is_published = true AND LENGTH(TRIM(COALESCE(title, ''))) >= 4 AND RIGHT(TRIM(COALESCE(title, '')), 1) <> '.'
         ORDER BY id DESC
         LIMIT 6`
      ).catch(() => ({ rows: [] }));
      return res.status(410).json({
        success: false,
        expired: true,
        error: 'This job is no longer available.',
        relatedJobs: (fallbackRes.rows || []).map((r) => ({
          id: r.id,
          slug: buildJobSlug(r),
          title: r.title,
          company_name: r.company_name,
          location: r.location || 'India',
          work_mode: r.work_mode || 'On-site',
        })),
      });
    }

    j = await enrichJobIfNeeded(j, pool).catch(() => j);

    const uniqueBlocks = await getJobUniqueBlocks(j).catch(() => ({
      citySalary: { visible: false, sampleCount: 0 },
      topSkills: [],
      relatedJobs: [],
      liveLinks: {},
    }));

    const formatPublicJob = (row) => {
      const cleanComp = cleanCompanyNameDisplay(row.company_name);
      const salDetail = formatSalaryDetailed(row.salary || '', row.location || '');
      return {
        id: row.id,
        slug: row.slug || buildJobSlug(row),
        title: cleanJobTitleDisplay(row.title),
        company: cleanComp,
        company_name: cleanComp,
        company_website: row.company_website || '',
        company_email: row.contact_email || row.company_contact_email || '',
        location: row.location || 'India',
        locations: Array.isArray(row.locations) ? row.locations : [],
        work_mode: row.work_mode || 'On-site',
        employment_type: row.employment_type || 'Full-time',
        department: row.department || '',
        salary: row.salary || '',
        salary_display: salDetail ? salDetail.lpaText : 'Salary: Not Disclosed',
        experience: row.experience || '',
        skills: Array.isArray(row.skills) ? row.skills : [],
        description: cleanJobDescriptionText(row.description || ''),
        valid_through: row.valid_through || null,
        external_job_id: row.external_job_id || '',
        ats_provider: row.ats_provider || '',
        apply_url: row.apply_url || row.original_job_url || '',
        original_job_url: row.original_job_url || '',
        last_verified: row.last_verified_at || row.created_at,
        created_at: row.created_at,
      };
    };

    return res.json({
      success: true,
      job: formatPublicJob(j),
      relatedJobs: (uniqueBlocks.relatedJobs || []).map((r) => formatPublicJob(r)),
      uniqueBlocks,
    });
  },

  async getPublicJobInsights(req, res) {
    const jobId = extractJobIdFromParam(req.params.id);
    if (!jobId || jobId <= 0) {
      return res.status(404).json({ error: 'Job not found.' });
    }

    const { rows } = await pool.query(
      `SELECT id, title, company_name, location, work_mode, employment_type, department, experience, salary, skills, description
       FROM scraped_jobs
       WHERE id = $1 AND status = 'ACTIVE' AND is_published = true
       LIMIT 1`,
      [jobId]
    );
    const job = rows[0];
    if (!job) {
      return res.status(404).json({ error: 'Job listing not found.' });
    }

    let isUnlocked = req.user?.role === 'admin';
    let candidateSkills = [];
    if (!isUnlocked && req.user) {
      const uid = req.user.id || 0;
      const uemail = String(req.user.email || '').trim().toLowerCase();
      const candRes = await pool.query(
        `SELECT is_paid, profile FROM candidates WHERE id = $1 OR LOWER(email) = $2 LIMIT 1`,
        [uid, uemail]
      ).catch(() => ({ rows: [] }));
      const cand = candRes.rows[0];
      if (cand?.is_paid) isUnlocked = true;
      if (!isUnlocked && uemail) {
        const recRes = await pool.query(
          `SELECT is_paid FROM recruiters WHERE id = $1 OR LOWER(email) = $2 LIMIT 1`,
          [uid, uemail]
        ).catch(() => ({ rows: [] }));
        if (recRes.rows[0]?.is_paid) isUnlocked = true;
      }
      if (Array.isArray(cand?.profile?.skills)) {
        candidateSkills = cand.profile.skills.map((s) => String(s || '').trim()).filter(Boolean);
      }
    }

    if (!isUnlocked) {
      return res.json({
        success: true,
        locked: true,
        jobId: job.id,
        insights: [],
      });
    }

    const jobSkills = Array.isArray(job.skills) ? job.skills.map((s) => String(s || '').trim()).filter(Boolean) : [];
    const candLower = new Set(candidateSkills.map((s) => s.toLowerCase()));
    const missingSkills = jobSkills.filter((s) => !candLower.has(s.toLowerCase())).slice(0, 6);
    const matchedSkills = jobSkills.filter((s) => candLower.has(s.toLowerCase())).slice(0, 6);
    const role = job.title || 'this role';
    const company = job.company_name || 'this company';
    const expText = job.experience ? `${job.experience} experience` : 'domain-aligned experience';
    const topSkillsStr = jobSkills.length > 0 ? jobSkills.slice(0, 5).join(', ') : `${job.department || role} core skills`;

    const insights = [
      {
        num: 1,
        question: 'Why Am I Not Getting Hired for Jobs Like This?',
        answer: `Recruiters screening ${role} at ${company} filter first on exact role title match, measurable impact bullets, and core stack (${topSkillsStr}). Generic summaries without quantified outcomes get skipped in the 6-second scan.`,
      },
      {
        num: 2,
        question: 'What Could Get Me Rejected for This Job?',
        answer: `Major rejection triggers: missing ${expText} proof, unverified work mode/location alignment (${job.work_mode || 'On-site'} · ${job.location || 'India'}), or failing ATS keyword checks on ${topSkillsStr}.`,
      },
      {
        num: 3,
        question: 'Why Could Another Candidate Beat Me?',
        answer: `Shortlisted candidates for ${company} typically show recent projects matching ${topSkillsStr}, clear scale metrics (users, revenue, speed, uptime), and zero employment-date formatting issues.`,
      },
      {
        num: 4,
        question: 'What Should I Change in My Resume Before Applying?',
        answer: `Mirror "${role}" in your headline, place ${topSkillsStr} in your top skills block & recent 2 roles, and rewrite 3 bullets to show concrete tools + business outcome.`,
      },
      {
        num: 5,
        question: 'What Am I Missing for This Specific Job?',
        answer: missingSkills.length > 0
          ? `Key keywords from ${company}'s JD not detected in your profile: ${missingSkills.join(', ')}. Matched: ${matchedSkills.length > 0 ? matchedSkills.join(', ') : 'Update your profile resume for exact gap scoring'}.`
          : `Upload or refresh your latest resume in LucoHire Resume Check to compare your exact profile against ${company}'s requirements (${topSkillsStr}).`,
      },
      {
        num: 6,
        question: 'Would I Actually Get Shortlisted for This Job?',
        answer: matchedSkills.length >= 3
          ? `Strong fit signal (${matchedSkills.length} matching skills detected). Highlight ${missingSkills.slice(0, 2).join(', ') || expText} near the top of page 1 before hitting Apply Now.`
          : `Moderate/needs tailoring: prioritize ${topSkillsStr} keywords and run a 30-second ATS check before applying directly on ${company}'s career page.`,
      },
    ];

    return res.json({
      success: true,
      locked: false,
      jobId: job.id,
      insights,
    });
  },

  // Smart Search Auto-Suggestions API with Typo-Tolerance
  async getSuggestions(req, res) {
    const { q = '' } = req.query;
    const result = await ScraperModel.getSuggestions(String(q).trim());
    return res.json(result);
  },

  // Dynamic Filters API
  async getDynamicFilters(req, res) {
    const filters = await ScraperModel.getDynamicFilters(req.query);
    return res.json(filters);
  },

  // Get scraper watchdog alerts (30%+ drop, zero jobs, count discrepancies)
  async getAlerts(req, res) {
    try {
      const status = req.query.status || 'ACTIVE';
      const severity = req.query.severity || null;
      const limit = req.query.limit ? parseInt(req.query.limit, 10) : 50;

      const alerts = await ScraperModel.getAlerts({ status, severity, limit });
      const stats = await ScraperModel.getAlertStats();

      return res.json({ success: true, stats, alerts });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  },

  // Resolve or acknowledge an alert
  async resolveAlert(req, res) {
    const { id } = req.params;
    const { status = 'RESOLVED' } = req.body || {};
    try {
      const updated = await ScraperModel.updateAlertStatus(id, status);
      return res.json({ success: true, alert: updated });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  },

  // Initialize SSD byte-offset streaming CSV queue batch (unlimited rows, ~0 DB bloat)
  async initCsvFileUpload(req, res) {
    const {
      fileName = 'upload.csv',
      label = '',
      totalBytes = 0,
      estimatedRows = 0,
      batchSize: rawBatchSize = 100,
      headerLine = '',
      fileHash = '',
    } = req.body || {};

    await fs.promises.mkdir(CSV_QUEUE_UPLOAD_DIR, { recursive: true });
    const cleanBatchSize = Math.max(10, Math.min(1000, parseInt(rawBatchSize, 10) || 100));
    const estRowsNum = Math.max(1, parseInt(estimatedRows, 10) || 1);
    const totalBytesNum = Math.max(0, Number(totalBytes) || 0);
    const safeBase = String(fileName || 'upload.csv').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80) || 'upload.csv';
    const cleanHash = String(fileHash || '').trim();

    const dupBatch = await ScraperModel.findDuplicateBatch({
      fileHash: cleanHash,
      fileName: safeBase,
      totalBytes: totalBytesNum,
    });
    if (dupBatch) {
      return res.status(200).json({
        success: true,
        duplicate: true,
        inTrash: Boolean(dupBatch.isRemoved),
        existingBatch: dupBatch,
        batch: dupBatch,
        message: dupBatch.isRemoved
          ? `This file was already uploaded earlier as Queue #${dupBatch.id} (currently in Removed tab). Restore it instead of re-uploading.`
          : `Duplicate file skipped: "${fileName}" is already uploaded as Queue #${dupBatch.id} (${dupBatch.status}). Duplicate data will not be scanned or saved again.`,
      });
    }

    const effectiveLabel = String(label || '').trim() || `${safeBase} (~${estRowsNum.toLocaleString()} companies)`;
    const cleanHeader = headerLine && isCsvHeaderLine(headerLine) ? String(headerLine).trim() : '';

    const batch = await ScraperModel.createFileBackedBatch({
      label: effectiveLabel,
      estimatedRows: estRowsNum,
      batchSize: cleanBatchSize,
      sourceFilePath: '',
      sourceFileBytes: totalBytesNum,
      csvHeaderLine: cleanHeader,
      uploadComplete: false,
      fileHash: cleanHash,
      sourceFileName: safeBase,
    });

    const targetPath = path.join(CSV_QUEUE_UPLOAD_DIR, `batch_${batch.id}_${Date.now()}_${safeBase}`);
    await fs.promises.writeFile(targetPath, '', 'utf8');
    const updated = await ScraperModel.updateFileBatchAppendState(batch.id, {
      sourceFilePath: targetPath,
      sourceFileBytes: totalBytesNum,
      csvHeaderLine: cleanHeader,
      uploadComplete: false,
    });

    return res.status(201).json({ success: true, batch: updated || batch });
  },

  // Append a UTF-8 whole-line CSV chunk directly to VPS SSD and top up rolling 512 KB queue window
  async appendCsvFileChunk(req, res) {
    const {
      batchId: rawBatchId,
      chunkText = '',
      chunkIndex = 0,
      isFinalChunk = false,
    } = req.body || {};

    const batchId = parseInt(rawBatchId, 10);
    if (!Number.isInteger(batchId) || batchId <= 0) {
      return res.status(400).json({ error: 'Valid batchId is required.' });
    }

    const batch = await ScraperModel.getBatchById(batchId);
    if (!batch || !batch.source_file_path) {
      return res.status(404).json({ error: 'Streaming file batch not found.' });
    }

    const resolvedTarget = path.resolve(batch.source_file_path);
    if (!resolvedTarget.startsWith(CSV_QUEUE_UPLOAD_DIR)) {
      return res.status(400).json({ error: 'Invalid upload file path.' });
    }

    const cleanChunk = String(chunkText || '');
    if (cleanChunk.length > 0) {
      await fs.promises.appendFile(resolvedTarget, cleanChunk, 'utf8');
    }

    const stat = await fs.promises.stat(resolvedTarget);
    let detectedHeader = batch.csv_header_line || '';
    if (Number(chunkIndex) === 0 && !detectedHeader && cleanChunk) {
      const firstLine = cleanChunk.replace(/^\uFEFF/, '').split(/\r?\n/, 1)[0]?.trim() || '';
      if (isCsvHeaderLine(firstLine)) detectedHeader = firstLine;
    }

    await ScraperModel.updateFileBatchAppendState(batchId, {
      sourceFileBytes: isFinalChunk ? stat.size : Math.max(Number(batch.source_file_bytes || 0), stat.size),
      csvHeaderLine: detectedHeader,
      uploadComplete: Boolean(isFinalChunk),
    });

    let enqueuedInitial = 0;
    if (Number(chunkIndex) === 0 || isFinalChunk) {
      enqueuedInitial = await ScraperQueueService.refillFileBackedBatchIfNeeded(batchId, 1000).catch(() => 0);
      const globalOn = await ScraperQueueService.isGlobalEnabled();
      if (globalOn && !ScraperQueueService.isManualScanActive()) {
        ScraperQueueService.triggerBackgroundDrain(5);
      }
    }

    const latestBatch = await ScraperModel.getBatchById(batchId);
    return res.json({
      success: true,
      batch: latestBatch,
      receivedBytes: stat.size,
      processedBytes: Number(latestBatch?.processedFileBytes || 0),
      enqueuedInitial,
    });
  },

  async sendCompanyEmail(req, res) {
    const { to = '', subject = '', message = '' } = req.body || {};
    const cleanTo = String(to).trim();
    const cleanSubject = String(subject).trim().slice(0, 200);
    const cleanMessage = String(message).trim().slice(0, 10000);

    if (!cleanTo || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanTo)) {
      return res.status(400).json({ error: 'Please provide a valid recipient email address.' });
    }
    if (!cleanSubject) {
      return res.status(400).json({ error: 'Please provide an email subject.' });
    }
    if (!cleanMessage) {
      return res.status(400).json({ error: 'Please provide an email message.' });
    }

    const escapedHtml = cleanMessage
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;')
      .replace(/\r?\n/g, '<br/>');

    const result = await sendEmail({
      to: cleanTo,
      subject: cleanSubject,
      text: cleanMessage,
      html: `<div style="font-family:Segoe UI,Arial,sans-serif;font-size:14px;line-height:1.6;color:#1C1733">${escapedHtml}</div>`,
    });

    return res.json({
      success: Boolean(result.sent),
      sent: Boolean(result.sent),
      provider: result.provider,
      id: result.id || null,
      error: result.error || null,
    });
  },

  async getSeoStatus(_req, res) {
    const status = await getSeoIndexingStatus();
    return res.json(status);
  },

  async triggerSeoPing(req, res) {
    const indexNowLimit = Math.min(2000, Math.max(10, parseInt(req.body?.indexNowLimit, 10) || 1000));
    const googleLimit = Math.min(200, Math.max(1, parseInt(req.body?.googleLimit, 10) || 50));
    invalidateSitemapCache();
    const result = await runSeoIndexingPush({ indexNowLimit, googleLimit });
    return res.json(result);
  },
};
