// LucoHire Backend Server
import { env } from './config/env.js';
import { initSchema } from './config/db.js';
import { PlanModel } from './models/planModel.js';
import { CareerPathModel } from './models/careerPathModel.js';
import { PromptModel } from './models/promptModel.js';
import { ScraperModel } from './models/scraperModel.js';
import { ScraperEngine } from './services/scraper/scraperEngine.js';
import { ScraperQueueService } from './services/scraper/queueService.js';
import { processAllDueSubscriptions } from './controllers/paymentController.js';
import {
  ensureSeoHealthTables,
  runExpiredJobsSweep,
  enqueueRecentNewJobsForIndexing,
  enqueueRecentExpiredJobsForIndexing,
  processIndexingQueue,
  recalculateSeoLandingPages,
  syncSearchConsoleData,
  runTechnicalHealthChecks,
  runPageSpeedChecks,
} from './services/seoHealthService.js';
import { invalidateSitemapCache, refreshSitemapBoundaries } from './controllers/seoController.js';
import { refreshSdSummary } from './routes/seoHealthRoutes.js';
import { ensureGrowthKeywordTables, runKeywordDiscovery } from './services/keywordDiscoveryService.js';
import cron from 'node-cron';
import { ensureContentPagesTables, generateAndAuditAllContentPages } from './services/contentPagesService.js';
import { ensureWeeklyHealthTables, runWeeklyTechnicalHealthCheck } from './services/weeklyHealthService.js';
import { ensurePhase6Tables, seedBacklinkOpportunities } from './services/backlinkCompetitorService.js';
import { ensurePhase7Tables, generateWeeklyDistributionDrafts, getIsoWeekKey } from './services/contentDistributionService.js';
import { ensurePhase8Tables, syncRazorpayRevenueData } from './services/revenueAttributionService.js';
import { sendEmail } from './services/mailService.js';
import app from './app.js';

initSchema()
  .then(() => PlanModel.initTableAndSeed())
  .then(() => CareerPathModel.initTableAndSeed())
  .then(() => PromptModel.initTableAndSeed())
  .then(() => ScraperModel.initTables())
  .then(async () => {
    console.log('DB, Plans, Career Paths, and Scraper Engine ready');
    const isRemoteScraperMode = String(process.env.SCRAPER_EXECUTION_MODE || '').toLowerCase() === 'remote';
    if (isRemoteScraperMode) {
      console.log('[Scraper Execution Mode: REMOTE] Local background scraping disabled on this server (0 outbound portal requests)');
    } else {
      try {
        const recovered = await ScraperModel.resetStaleRunningJobs(5);
        if (recovered > 0) {
          console.log(`[Queue Recovery] Reset ${recovered} stale RUNNING task(s) back to QUEUED`);
        }
        await ScraperModel.promoteNextQueuedBatch();
        const [qStats, gSettings] = await Promise.all([
          ScraperModel.getQueueStats(),
          ScraperModel.getGlobalSettings(),
        ]);
        if (gSettings.global_enabled && !ScraperQueueService.isManualScanActive() && ((qStats?.queued_count || 0) > 0 || (qStats?.retry_scheduled_count || 0) > 0)) {
          ScraperQueueService.triggerBackgroundDrain(5);
        }
      } catch {}

      // 1. Continuous Background Queue Worker: Recover stuck RUNNING locks and drain runnable queued tasks every 20s
      setInterval(async () => {
        try {
          if (ScraperQueueService.isManualScanActive()) return;
          const gSettings = await ScraperModel.getGlobalSettings();
          if (!gSettings.global_enabled) return;
          await ScraperModel.resetStaleRunningJobs(5);
          await ScraperModel.promoteNextQueuedBatch();
          const stats = await ScraperModel.getQueueStats();
          if ((stats?.queued_count || 0) > 0 || (stats?.retry_scheduled_count || 0) > 0) {
            ScraperQueueService.triggerBackgroundDrain(5);
          }
        } catch {}
      }, 20 * 1000);

      // 2. Startup Smart-Frequency Tier Classification + Periodic Auto-Recalc (every 6h)
      const runSmartTierClassification = async () => {
        try {
          const gSettings = await ScraperModel.getGlobalSettings();
          if (gSettings.smart_auto_frequency !== false) {
            const summary = await ScraperModel.recalculateAllSmartFrequencies();
            console.log(`[Smart Frequency] Tiered classification complete: Daily=${summary.daily}, Weekly=${summary.weekly}, Monthly=${summary.monthly}, Paused=${summary.paused}`);
          }
        } catch (err) {
          console.warn('[Smart Frequency] Auto-classification warning:', err.message);
        }
      };
      setTimeout(() => { runSmartTierClassification(); }, 4000);
      setInterval(runSmartTierClassification, 6 * 60 * 60 * 1000);

      // 3. Periodic Smart-Frequency Due Scanner: Enqueues due Daily (P5), Weekly (P4), Monthly (P2) companies
      let isAutoSyncRunning = false;
      setInterval(async () => {
        if (isAutoSyncRunning || process.env.DISABLE_AUTO_SYNC === 'true' || ScraperQueueService.isManualScanActive()) return;
        isAutoSyncRunning = true;
        try {
          const gSettings = await ScraperModel.getGlobalSettings();
          if (!gSettings.global_enabled) return;
          const unbatchedDue = await ScraperModel.countPendingUnbatchedTasks();
          if (unbatchedDue >= 15) return;
          const due = await ScraperModel.getDueCompaniesForAutoSync(10);
          for (const c of due) {
            const freq = String(c.effective_frequency || 'MONTHLY').toUpperCase();
            const priority = freq === 'DAILY' ? 5 : freq === 'MONTHLY' ? 2 : 4;
            await ScraperQueueService.enqueueScan(c.id, { priority });
          }
          if (due.length > 0 && !ScraperQueueService.isManualScanActive()) {
            ScraperQueueService.triggerBackgroundDrain(5);
          }
        } catch (err) {
          console.warn('[Auto-Sync] Background scan warning:', err.message);
        } finally {
          isAutoSyncRunning = false;
        }
      }, 10 * 60 * 1000); // Check due companies every 10 minutes
    }

    // 3. Periodic Subscription Auto-Renewal & Expiry Worker: Runs every 10 minutes
    let isSubWorkerRunning = false;
    setInterval(async () => {
      if (isSubWorkerRunning) return;
      isSubWorkerRunning = true;
      try {
        await processAllDueSubscriptions();
      } catch (err) {
        console.warn('[Subscription Worker] Background renewal check warning:', err.message);
      } finally {
        isSubWorkerRunning = false;
      }
    }, 10 * 60 * 1000); // Check every 10 minutes

    // 4. SEO Indexing Spec Schedules (Section 7):
    // - Initialize SEO health tables & initial city/category counts if empty
    ensureSeoHealthTables()
      .then(async () => {
        setTimeout(async () => {
          try {
            const lpCheck = await import('./config/db.js').then(({ pool }) =>
              pool.query(`SELECT COUNT(*)::int AS cnt FROM seo_landing_pages`)
            );
            if (Number(lpCheck.rows[0]?.cnt || 0) === 0) {
              await recalculateSeoLandingPages();
              invalidateSitemapCache();
            }
            await refreshSdSummary().catch(() => {});
            await processIndexingQueue(50).catch(() => {});
            await refreshSitemapBoundaries(true).catch(() => {});
          } catch {}
        }, 12 * 1000);
      })
      .catch(() => {});

    // - Every 10 minutes: Regenerate sitemap boundaries & clear shard cache (new jobs appear in sitemap-jobs-*.xml within <= 10-15 min)
    setInterval(async () => {
      try {
        invalidateSitemapCache();
        await refreshSitemapBoundaries(true);
      } catch (err) {
        console.warn('[SEO 10m Sitemap Regen] Warning:', err.message);
      }
    }, 10 * 60 * 1000);

    // - Every 15 minutes: Process Indexing Queue FIRST (isolated try/catch so no heavy scan can ever block daily quota)
    setInterval(async () => {
      try {
        await processIndexingQueue(50);
      } catch (err) {
        console.warn('[SEO 15m Queue] Warning:', err.message);
      }
      try {
        await enqueueRecentNewJobsForIndexing(150);
      } catch (err) {
        console.warn('[SEO 15m Enqueue New] Warning:', err.message);
      }
      try {
        await enqueueRecentExpiredJobsForIndexing(100);
      } catch (err) {
        console.warn('[SEO 15m Enqueue Expired] Warning:', err.message);
      }
      try {
        const sweep = await runExpiredJobsSweep();
        if (sweep.expiredCount > 0) invalidateSitemapCache();
      } catch (err) {
        console.warn('[SEO 15m Sweep] Warning:', err.message);
      }
      try {
        await refreshSdSummary();
      } catch (err) {
        console.warn('[SEO 15m SD Summary] Warning:', err.message);
      }
    }, 15 * 60 * 1000);

    // - Every 1 hour: City / Category 3+ rule recalculation (keeps public & Admin Tab 4 counts 100% synced)
    setInterval(async () => {
      try {
        await recalculateSeoLandingPages();
        invalidateSitemapCache();
      } catch (err) {
        console.warn('[SEO Hourly Recalc] Warning:', err.message);
      }
    }, 60 * 60 * 1000);

    // - Every 24 hours: Search Console daily sync
    setInterval(async () => {
      try {
        await syncSearchConsoleData();
      } catch (err) {
        console.warn('[SEO Daily Worker] Warning:', err.message);
      }
    }, 24 * 60 * 60 * 1000);

    // - Weekly (7 days): Broken links & noindex crawl audit + Mobile PageSpeed Insights check
    setInterval(async () => {
      try {
        await runTechnicalHealthChecks(`http://127.0.0.1:${env.port}`);
        await runPageSpeedChecks();
      } catch (err) {
        console.warn('[SEO Weekly Worker] Warning:', err.message);
      }
    }, 7 * 24 * 60 * 60 * 1000);

    // 5. Growth OS Phase 2: Keyword Discovery boot check + Daily 24h refresh (GSC + Search Box + Job DB)
    ensureGrowthKeywordTables()
      .then(() => {
        setTimeout(async () => {
          try {
            const { pool } = await import('./config/db.js');
            const cntRes = await pool.query(`SELECT COUNT(*)::int AS cnt FROM seo_keywords`);
            if (Number(cntRes.rows[0]?.cnt || 0) < 100) {
              await runKeywordDiscovery({ triggerType: 'startup' });
            }
          } catch (err) {
            console.warn('[Growth OS Startup Keyword Sync] Warning:', err.message);
          }
        }, 20 * 1000);
      })
      .catch(() => {});

    setInterval(async () => {
      try {
        await runKeywordDiscovery({ triggerType: 'cron' });
      } catch (err) {
        console.warn('[Growth OS Daily Keyword Sync] Warning:', err.message);
      }
    }, 24 * 60 * 60 * 1000);

    // 6. Growth OS Phase 4: Original Content Guides boot check + initial 160-page audit
    ensureContentPagesTables()
      .then(() => {
        setTimeout(async () => {
          try {
            const { pool } = await import('./config/db.js');
            const cntRes = await pool.query(`SELECT COUNT(*)::int AS cnt FROM seo_content_pages WHERE status = 'PUBLISHED'`);
            if (Number(cntRes.rows[0]?.cnt || 0) < 150) {
              await generateAndAuditAllContentPages({ triggerType: 'startup' });
            }
          } catch (err) {
            console.warn('[Growth OS Startup Content Pages] Warning:', err.message);
          }
        }, 25 * 1000);
      })
      .catch(() => {});

    // 7. Growth OS Phase 5: Weekly Technical Health Check (node-cron + PM2, Sundays 03:00 UTC + initial seed if empty)
    ensureWeeklyHealthTables()
      .then(() => {
        setTimeout(async () => {
          try {
            const { pool } = await import('./config/db.js');
            const cntRes = await pool.query(`SELECT COUNT(*)::int AS cnt FROM seo_weekly_health_reports WHERE overall_status IN ('GREEN', 'RED')`);
            if (Number(cntRes.rows[0]?.cnt || 0) === 0) {
              await runWeeklyTechnicalHealthCheck({
                triggerType: 'startup',
                localOrigin: `http://127.0.0.1:${env.port}`,
              });
            }
          } catch (err) {
            console.warn('[Growth OS Startup Weekly Health] Warning:', err.message);
          }
        }, 45 * 1000);
      })
      .catch(() => {});

    /**
     * Logs Growth OS cron failures to PostgreSQL (`seo_cron_alerts`) and sends an admin alert email with restart & re-run steps.
     */
    const notifyCronFailure = async (jobName, err) => {
      const errMsg = String(err?.message || err || 'Unknown cron error').slice(0, 2000);
      try {
        const { pool } = await import('./config/db.js');
        await pool.query(`
          CREATE TABLE IF NOT EXISTS seo_cron_alerts (
            id SERIAL PRIMARY KEY,
            job_name VARCHAR(120) NOT NULL,
            error_message TEXT NOT NULL,
            notified_email VARCHAR(200) DEFAULT '',
            email_sent BOOLEAN DEFAULT FALSE,
            created_at TIMESTAMPTZ DEFAULT NOW()
          )
        `);
        let recipient = String(process.env.ADMIN_ALERT_EMAIL || process.env.SMTP_USER || '').trim();
        if (!recipient) {
          const adm = await pool.query(`SELECT email FROM admins ORDER BY id ASC LIMIT 1`).catch(() => ({ rows: [] }));
          recipient = String(adm.rows[0]?.email || '').trim();
        }
        let emailSent = false;
        if (recipient) {
          const mailRes = await sendEmail({
            to: recipient,
            subject: `[LucoHire Growth OS] Cron Failed: ${jobName}`,
            text: [
              `Growth OS scheduled job failed.`,
              `Job: ${jobName}`,
              `UTC Time: ${new Date().toISOString()}`,
              `Error: ${errMsg}`,
              ``,
              `Restart Command (VPS 2.25.163.175):`,
              `  pm2 restart lucohire-glitch-backend --update-env`,
              ``,
              `Manual Re-Run Options (Admin Portal -> Growth OS):`,
              `  Phase 5: POST /api/growth-os/weekly-health/run`,
              `  Phase 7: POST /api/growth-os/distribution/generate`,
              `  Phase 8: POST /api/growth-os/revenue/sync-razorpay`,
            ].join('\n'),
          }).catch(() => ({ sent: false }));
          emailSent = Boolean(mailRes?.sent);
        }
        await pool.query(
          `INSERT INTO seo_cron_alerts (job_name, error_message, notified_email, email_sent)
           VALUES ($1, $2, $3, $4)`,
          [jobName, errMsg, recipient, emailSent]
        );
      } catch (alertErr) {
        console.error('[CRON ALERT LOG ERROR]', alertErr?.message || alertErr);
      }
    };

    cron.schedule('0 3 * * 0', async () => {
      console.log(`[CRON FIRED] Phase 5 Weekly Health Check started at ${new Date().toISOString()}`);
      try {
        const res = await runWeeklyTechnicalHealthCheck({
          triggerType: 'weekly_cron',
          localOrigin: `http://127.0.0.1:${env.port}`,
        });
        console.log(`[CRON DONE] Phase 5 Weekly Health Run ${res.runId}: ${res.overallStatus}`);
      } catch (err) {
        console.error('[CRON FAILED] Phase 5 Weekly Health Cron alert:', err.message);
        await notifyCronFailure('Phase 5 Weekly Health Check (0 3 * * 0)', err);
      }
    });
    console.log('[CRON REGISTERED] Phase 5 Weekly Health Check -> 0 3 * * 0 (Sundays 03:00 UTC via node-cron + PM2)');

    // 8. Growth OS Phase 6: Backlinks 105+ catalog seed + Competitor Gap schema
    ensurePhase6Tables()
      .then(() => {
        setTimeout(async () => {
          try {
            const { pool } = await import('./config/db.js');
            const cntRes = await pool.query(`SELECT COUNT(*)::int AS cnt FROM seo_backlink_opportunities`);
            if (Number(cntRes.rows[0]?.cnt || 0) < 100) {
              await seedBacklinkOpportunities({ triggerType: 'startup' });
            }
          } catch (err) {
            console.warn('[Growth OS Startup Backlinks Seed] Warning:', err.message);
          }
        }, 55 * 1000);
      })
      .catch(() => {});

    // 9. Growth OS Phase 7: Weekly Content Distribution Drafts (5/week, manual approval only) + Google Alerts
    ensurePhase7Tables()
      .then(() => {
        setTimeout(async () => {
          try {
            const { pool } = await import('./config/db.js');
            const wk = getIsoWeekKey();
            const cntRes = await pool.query(`SELECT COUNT(*)::int AS cnt FROM seo_distribution_drafts WHERE week_key = $1`, [wk]);
            if (Number(cntRes.rows[0]?.cnt || 0) < 5) {
              await generateWeeklyDistributionDrafts({ triggerType: 'startup', targetCount: 5 });
            }
          } catch (err) {
            console.warn('[Growth OS Startup Distribution Drafts] Warning:', err.message);
          }
        }, 65 * 1000);
      })
      .catch(() => {});

    cron.schedule('0 4 * * 1', async () => {
      console.log(`[CRON FIRED] Phase 7 Weekly Distribution Drafts started at ${new Date().toISOString()}`);
      try {
        const res = await generateWeeklyDistributionDrafts({ triggerType: 'weekly_cron', targetCount: 5 });
        console.log(`[CRON DONE] Phase 7 Weekly Distribution Run ${res.runId}: ${res.draftsCreated} created`);
      } catch (err) {
        console.error('[CRON FAILED] Phase 7 Weekly Distribution Cron alert:', err.message);
        await notifyCronFailure('Phase 7 Weekly Distribution Drafts (0 4 * * 1)', err);
      }
    });
    console.log('[CRON REGISTERED] Phase 7 Weekly Distribution Drafts -> 0 4 * * 1 (Mondays 04:00 UTC via node-cron + PM2)');

    // 10. Growth OS Phase 8: Conversion Funnel + Real Razorpay Revenue Sync (every 6 hours + initial startup sync)
    ensurePhase8Tables()
      .then(() => {
        setTimeout(async () => {
          try {
            const { pool } = await import('./config/db.js');
            const cntRes = await pool.query(`SELECT COUNT(*)::int AS cnt FROM seo_revenue_sync_runs`);
            if (Number(cntRes.rows[0]?.cnt || 0) === 0) {
              await syncRazorpayRevenueData({ triggerType: 'startup' });
            }
          } catch (err) {
            console.warn('[Growth OS Startup Razorpay Sync] Warning:', err.message);
          }
        }, 75 * 1000);
      })
      .catch(() => {});

    cron.schedule('0 */6 * * *', async () => {
      console.log(`[CRON FIRED] Phase 8 Razorpay Revenue Sync started at ${new Date().toISOString()}`);
      try {
        const res = await syncRazorpayRevenueData({ triggerType: 'cron' });
        console.log(`[CRON DONE] Phase 8 Revenue Sync Run ${res.runId}: ₹${res.capturedRevenueInr}`);
      } catch (err) {
        console.error('[CRON FAILED] Phase 8 Razorpay Revenue Cron alert:', err.message);
        await notifyCronFailure('Phase 8 Razorpay Revenue Sync (0 */6 * * *)', err);
      }
    });
    console.log('[CRON REGISTERED] Phase 8 Razorpay Revenue Sync -> 0 */6 * * * (Every 6h UTC via node-cron + PM2)');
  })
  .catch((e) => console.error('DB init failed:', e.message));

const server = app.listen(env.port, () => {
  console.log(`API running on http://localhost:${env.port}`);
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.warn(`[PORT IN USE] Port ${env.port} busy, waiting to release...`);
    setTimeout(() => {
      try {
        server.close();
      } catch {}
      server.listen(env.port);
    }, 1000);
  } else {
    console.error('[SERVER ERROR]', err);
  }
});

process.on('SIGTERM', () => {
  try { server.close(); } catch {}
});
process.on('SIGINT', () => {
  try { server.close(); } catch {}
});
process.on('unhandledRejection', (err) => {
  console.warn('[UNHANDLED REJECTION]', err?.message || err);
});
process.on('uncaughtException', (err) => {
  console.error('[UNCAUGHT EXCEPTION]', err?.message || err);
});

