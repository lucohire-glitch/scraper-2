import { Router } from 'express';
import fs from 'fs';
import path from 'path';
import { pool } from '../config/db.js';
import { asyncHandler, requireAdmin } from '../middleware/auth.js';
import {
  listDiscoveredKeywords,
  runKeywordDiscovery,
  exportDiscoveredKeywordsCsv,
} from '../services/keywordDiscoveryService.js';
import {
  ensureSeoHealthTables,
  recalculateSeoLandingPages,
  SEO_CITIES_CATALOG,
  SEO_CATEGORIES_CATALOG,
} from '../services/seoHealthService.js';
import { invalidateSitemapCache, SITEMAP_JOB_WHERE } from '../controllers/seoController.js';
import {
  exportContentPagesCsv,
  generateAndAuditAllContentPages,
  listContentPagesAdmin,
} from '../services/contentPagesService.js';
import {
  getWeeklyHealthDashboardData,
  runWeeklyTechnicalHealthCheck,
} from '../services/weeklyHealthService.js';
import {
  createBacklinkOpportunity,
  exportBacklinkOpportunitiesCsv,
  getCompetitorGapDashboardData,
  importGscBacklinksCsv,
  listBacklinkOpportunitiesAdmin,
  runCompetitorGapAudit,
  seedBacklinkOpportunities,
  updateBacklinkOpportunity,
  verifyBacklinkLive,
} from '../services/backlinkCompetitorService.js';
import {
  generateWeeklyDistributionDrafts,
  listDistributionDashboardAdmin,
  syncBrandAlertsRss,
  updateBrandAlert,
  updateDistributionDraft,
} from '../services/contentDistributionService.js';
import {
  exportRevenueReportCsv,
  getRevenueAttributionDashboard,
  syncRazorpayRevenueData,
} from '../services/revenueAttributionService.js';

const router = Router();

router.get(
  '/keywords',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const out = await listDiscoveredKeywords({
      page: req.query.page,
      pageSize: req.query.pageSize,
      intent: req.query.intent || 'all',
      source: req.query.source || 'all',
      search: req.query.search || '',
      sort: req.query.sort || 'signal',
    });
    return res.json(out);
  })
);

router.post(
  '/keywords/sync',
  requireAdmin,
  asyncHandler(async (_req, res) => {
    const out = await runKeywordDiscovery({ triggerType: 'manual' });
    return res.json(out);
  })
);

router.get(
  '/keywords/export',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const csv = await exportDiscoveredKeywordsCsv({
      intent: req.query.intent || 'all',
      source: req.query.source || 'all',
      search: req.query.search || '',
    });
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="lucohire-keywords.csv"');
    return res.send(csv);
  })
);

// Phase 3: Programmatic City, Category, Category+City & Company Pages (Strict 3+ active jobs rule)
router.get(
  '/programmatic-pages',
  requireAdmin,
  asyncHandler(async (req, res) => {
    await ensureSeoHealthTables();
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const pageSize = Math.min(100, Math.max(10, parseInt(req.query.pageSize, 10) || 20));
    const offset = (page - 1) * pageSize;
    const status = String(req.query.status || 'all').toUpperCase();
    const pageType = String(req.query.pageType || 'all').toLowerCase();
    const search = String(req.query.search || '').trim();
    const sortDir = String(req.query.sort || 'desc').toLowerCase() === 'asc' ? 'ASC' : 'DESC';

    const params = [];
    const wheres = ['1=1'];
    if (status === 'LIVE' || status === 'SKIPPED') {
      params.push(status);
      wheres.push(`status = $${params.length}`);
    }
    if (['city', 'category', 'category_city', 'company'].includes(pageType)) {
      params.push(pageType);
      wheres.push(`page_type = $${params.length}`);
    }
    if (search) {
      params.push(`%${search}%`);
      wheres.push(`(url_path ILIKE $${params.length} OR city_name ILIKE $${params.length} OR category_name ILIKE $${params.length})`);
    }
    const whereSql = wheres.join(' AND ');

    const [countRes, rowsRes, sumRes, dbAuditRes] = await Promise.all([
      pool.query(`SELECT COUNT(*)::int AS cnt FROM seo_landing_pages WHERE ${whereSql}`, params),
      pool.query(
        `SELECT id, page_type, url_path, city_slug, city_name, category_slug, category_name,
                active_jobs_count, avg_salary_min, avg_salary_max, salary_sample_count,
                status, in_sitemap, last_recalculated_at
         FROM seo_landing_pages
         WHERE ${whereSql}
         ORDER BY active_jobs_count ${sortDir}, id ASC
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, pageSize, offset]
      ),
      pool.query(`
        SELECT
          COUNT(*)::int AS total_pages,
          COUNT(*) FILTER (WHERE status = 'LIVE')::int AS live_pages,
          COUNT(*) FILTER (WHERE status = 'SKIPPED')::int AS skipped_pages,
          COUNT(*) FILTER (WHERE status = 'LIVE' AND active_jobs_count < 3)::int AS empty_live_violations,
          COUNT(*) FILTER (WHERE status = 'LIVE' AND page_type = 'city')::int AS live_city,
          COUNT(*) FILTER (WHERE status = 'LIVE' AND page_type = 'category')::int AS live_category,
          COUNT(*) FILTER (WHERE status = 'LIVE' AND page_type = 'category_city')::int AS live_category_city,
          COUNT(*) FILTER (WHERE status = 'LIVE' AND page_type = 'company')::int AS live_company,
          COUNT(*) FILTER (WHERE status = 'SKIPPED' AND page_type = 'city')::int AS skipped_city,
          COUNT(*) FILTER (WHERE status = 'SKIPPED' AND page_type = 'category')::int AS skipped_category,
          COUNT(*) FILTER (WHERE status = 'SKIPPED' AND page_type = 'category_city')::int AS skipped_category_city,
          COUNT(*) FILTER (WHERE status = 'SKIPPED' AND page_type = 'company')::int AS skipped_company,
          MAX(last_recalculated_at) AS latest_recalculated_at
        FROM seo_landing_pages
      `),
      pool.query(`
        SELECT
          COUNT(*)::int AS total_active_rows,
          COUNT(DISTINCT COALESCE(NULLIF(LOWER(TRIM(apply_url)), ''), id::text))::int AS unique_jobs_by_apply_url
        FROM scraped_jobs
        WHERE ${SITEMAP_JOB_WHERE}
      `).catch(() => ({ rows: [{ total_active_rows: 0, unique_jobs_by_apply_url: 0 }] })),
    ]);

    const s = sumRes.rows[0] || {};
    const dbAuditRow = dbAuditRes.rows[0] || {};
    const totalItems = Number(countRes.rows[0]?.cnt || 0);
    return res.json({
      success: true,
      summary: {
        totalPages: Number(s.total_pages || 0),
        livePages: Number(s.live_pages || 0),
        draftNoindexPages: Number(s.skipped_pages || 0),
        emptyLiveViolations: Number(s.empty_live_violations || 0),
        liveByType: {
          city: Number(s.live_city || 0),
          category: Number(s.live_category || 0),
          category_city: Number(s.live_category_city || 0),
          company: Number(s.live_company || 0),
        },
        skippedByType: {
          city: Number(s.skipped_city || 0),
          category: Number(s.skipped_category || 0),
          category_city: Number(s.skipped_category_city || 0),
          company: Number(s.skipped_company || 0),
        },
        dbAudit: {
          totalActiveRows: Number(dbAuditRow.total_active_rows || 0),
          uniqueJobsByApplyUrl: Number(dbAuditRow.unique_jobs_by_apply_url || 0),
          uncappedFullDbCount: true,
          catalogCitiesTotal: SEO_CITIES_CATALOG.length,
          catalogCategoriesTotal: SEO_CATEGORIES_CATALOG.length,
          coverageNote: `${Number(s.live_city || 0)}/${SEO_CITIES_CATALOG.length} curated Indian metro cities & ${Number(s.live_category || 0)}/${SEO_CATEGORIES_CATALOG.length} core job categories LIVE; ${Number(s.live_category_city || 0)} Category+City combos & ${Number(s.live_company || 0)} companies LIVE (full uncapped DB count — Top 1,000 cap removed); ${Number(s.skipped_category_city || 0)} combos & ${Number(s.skipped_company || 0)} companies held as <3 Noindex; 0-job routes return HTTP 404.`,
        },
        latestRecalculatedAt: s.latest_recalculated_at || null,
      },
      items: (rowsRes.rows || []).map((r) => ({
        ...r,
        fullUrl: `https://lucohire.com${r.url_path}`,
        displayStatus: r.status === 'LIVE' ? 'Live (3+ Jobs)' : 'Draft / Noindex (<3)',
      })),
      pagination: {
        page,
        pageSize,
        totalItems,
        totalPages: Math.max(1, Math.ceil(totalItems / pageSize)),
      },
    });
  })
);

router.post(
  '/programmatic-pages/recalculate',
  requireAdmin,
  asyncHandler(async (_req, res) => {
    const stamp = new Date().toISOString().replace(/[-:T.Z]/g, '').slice(0, 14);
    const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
    const runId = `P3-${stamp}-${rand}`;
    const result = await recalculateSeoLandingPages();
    invalidateSitemapCache();
    return res.json({ success: true, runId, ...result });
  })
);

router.get(
  '/content-pages',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const data = await listContentPagesAdmin({
      page: req.query.page,
      pageSize: req.query.pageSize,
      pageType: req.query.pageType,
      qualityStatus: req.query.qualityStatus,
      search: req.query.search,
    });
    return res.json(data);
  })
);

router.post(
  '/content-pages/generate',
  requireAdmin,
  asyncHandler(async (_req, res) => {
    const result = await generateAndAuditAllContentPages({ triggerType: 'manual' });
    invalidateSitemapCache();
    return res.json(result);
  })
);

router.get(
  '/content-pages/export',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const csv = await exportContentPagesCsv({
      pageType: req.query.pageType,
      qualityStatus: req.query.qualityStatus,
      search: req.query.search,
    });
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="lucohire-phase4-160-content-pages.csv"');
    return res.send(csv);
  })
);

router.get(
  '/weekly-health',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const limit = Math.min(30, Math.max(1, parseInt(req.query.limit, 10) || 12));
    const data = await getWeeklyHealthDashboardData(limit);
    return res.json(data);
  })
);

router.post(
  '/weekly-health/run',
  requireAdmin,
  asyncHandler(async (_req, res) => {
    const port = process.env.PORT || 5050;
    const result = await runWeeklyTechnicalHealthCheck({
      triggerType: 'manual',
      localOrigin: `http://127.0.0.1:${port}`,
    });
    return res.json(result);
  })
);

router.get(
  '/backlinks',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const data = await listBacklinkOpportunitiesAdmin({
      page: req.query.page,
      pageSize: req.query.pageSize,
      category: req.query.category,
      status: req.query.status,
      search: req.query.search,
    });
    return res.json(data);
  })
);

router.post(
  '/backlinks/seed',
  requireAdmin,
  asyncHandler(async (_req, res) => {
    const result = await seedBacklinkOpportunities({ triggerType: 'manual' });
    return res.json(result);
  })
);

router.post(
  '/backlinks',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const result = await createBacklinkOpportunity(req.body || {});
    return res.json(result);
  })
);

router.patch(
  '/backlinks/:id',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const result = await updateBacklinkOpportunity(req.params.id, req.body || {});
    return res.json(result);
  })
);

router.post(
  '/backlinks/:id/verify',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const result = await verifyBacklinkLive(req.params.id);
    return res.json(result);
  })
);

router.post(
  '/backlinks/import-gsc-csv',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const result = await importGscBacklinksCsv(req.body?.csvText || '');
    return res.json(result);
  })
);

router.get(
  '/backlinks/export',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const csv = await exportBacklinkOpportunitiesCsv({
      category: req.query.category,
      status: req.query.status,
      search: req.query.search,
    });
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="lucohire-backlink-opportunities.csv"');
    return res.send(csv);
  })
);

router.get(
  '/competitor-gap',
  requireAdmin,
  asyncHandler(async (_req, res) => {
    const data = await getCompetitorGapDashboardData();
    return res.json(data);
  })
);

router.post(
  '/competitor-gap/run',
  requireAdmin,
  asyncHandler(async (_req, res) => {
    const result = await runCompetitorGapAudit({ triggerType: 'manual' });
    return res.json(result);
  })
);

router.get(
  '/distribution',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const data = await listDistributionDashboardAdmin({
      week: req.query.week,
      status: req.query.status,
      search: req.query.search,
      page: req.query.page,
      pageSize: req.query.pageSize,
    });
    return res.json(data);
  })
);

router.post(
  '/distribution/generate',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const result = await generateWeeklyDistributionDrafts({
      triggerType: 'manual',
      targetCount: Math.min(10, Math.max(1, parseInt(req.body?.targetCount, 10) || 5)),
      addMore: Boolean(req.body?.addMore),
    });
    return res.json(result);
  })
);

router.patch(
  '/distribution/:id',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const result = await updateDistributionDraft(req.params.id, req.body || {});
    return res.json(result);
  })
);

router.patch(
  '/brand-alerts/:id',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const result = await updateBrandAlert(req.params.id, req.body || {});
    return res.json(result);
  })
);

router.post(
  '/brand-alerts/sync',
  requireAdmin,
  asyncHandler(async (_req, res) => {
    const result = await syncBrandAlertsRss();
    return res.json(result);
  })
);

router.get(
  '/revenue',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const data = await getRevenueAttributionDashboard({
      search: req.query.search,
    });
    return res.json(data);
  })
);

router.post(
  '/revenue/sync-razorpay',
  requireAdmin,
  asyncHandler(async (_req, res) => {
    const result = await syncRazorpayRevenueData({ triggerType: 'manual' });
    return res.json(result);
  })
);

router.get(
  '/revenue/export',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const csv = await exportRevenueReportCsv({ search: req.query.search });
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="lucohire-conversion-revenue.csv"');
    return res.send(csv);
  })
);

router.get(
  '/handover-status',
  requireAdmin,
  asyncHandler(async (_req, res) => {
    const saPath = process.env.GOOGLE_INDEXING_KEY_FILE || path.resolve(process.cwd(), 'google-service-account.json');
    const saExists = fs.existsSync(saPath);
    const [p5Res, p7Res, p8Res, alertRes, adminEmailRes] = await Promise.all([
      pool.query(`SELECT run_id, trigger_type, overall_status, started_at FROM seo_weekly_health_reports ORDER BY id DESC LIMIT 3`).catch(() => ({ rows: [] })),
      pool.query(`SELECT run_id, trigger_type, week_key, drafts_created, created_at FROM seo_distribution_runs ORDER BY id DESC LIMIT 3`).catch(() => ({ rows: [] })),
      pool.query(`SELECT run_id, trigger_type, captured_revenue_inr, created_at FROM seo_revenue_sync_runs ORDER BY id DESC LIMIT 3`).catch(() => ({ rows: [] })),
      pool.query(`SELECT id, job_name, error_message, notified_email, email_sent, created_at FROM seo_cron_alerts ORDER BY id DESC LIMIT 10`).catch(() => ({ rows: [] })),
      pool.query(`SELECT email FROM admins ORDER BY id ASC LIMIT 1`).catch(() => ({ rows: [] })),
    ]);
    const alertRecipient = String(process.env.ADMIN_ALERT_EMAIL || process.env.SMTP_USER || adminEmailRes.rows[0]?.email || '').trim();
    const emailProviderConfigured = Boolean(
      (process.env.RESEND_API_KEY || '').trim() ||
      ((process.env.SMTP_HOST || '').trim() && (process.env.SMTP_USER || '').trim() && (process.env.SMTP_PASS || '').trim())
    );
    return res.json({
      success: true,
      serverTimeUtc: new Date().toISOString(),
      uptimeSeconds: Math.round(process.uptime()),
      nodeVersion: process.version,
      googleServiceAccountConfigured: saExists || Boolean(process.env.GOOGLE_SERVICE_ACCOUNT_JSON),
      googleServiceAccountKeyPath: saExists ? saPath : 'env:GOOGLE_SERVICE_ACCOUNT_JSON / default path',
      crons: [
        { name: 'Phase 3 Programmatic & SEO Recalc', schedule: 'Every 60m interval', utc: 'Hourly' },
        { name: 'Phase 5 Weekly Health Check', schedule: '0 3 * * 0', utc: 'Every Sunday 03:00 UTC' },
        { name: 'Phase 7 Weekly Distribution Drafts', schedule: '0 4 * * 1', utc: 'Every Monday 04:00 UTC' },
        { name: 'Phase 8 Razorpay Revenue Sync', schedule: '0 */6 * * *', utc: 'Every 6 hours UTC' },
        { name: 'Phase 2 Keyword Sync', schedule: 'Every 24h interval', utc: 'Daily' },
      ],
      failureAlerting: {
        emailProviderConfigured,
        alertRecipient: alertRecipient || 'Not configured',
        recentAlerts: alertRes.rows || [],
      },
      restartAndRerunRunbook: {
        deployCommand: 'node deploy_to_vps.cjs',
        pm2RestartCommand: 'pm2 restart lucohire-glitch-backend --update-env',
        pm2LogsCommand: 'pm2 logs lucohire-glitch-backend --lines 100',
        manualRerunEndpoints: {
          phase3: 'POST /api/growth-os/programmatic-pages/recalculate',
          phase4: 'POST /api/growth-os/content-pages/generate',
          phase5: 'POST /api/growth-os/weekly-health/run',
          phase6: 'POST /api/growth-os/competitor-gap/run',
          phase7: 'POST /api/growth-os/distribution/generate',
          phase8: 'POST /api/growth-os/revenue/sync-razorpay',
        },
      },
      recentRuns: {
        phase5: p5Res.rows || [],
        phase7: p7Res.rows || [],
        phase8: p8Res.rows || [],
      },
    });
  })
);

export default router;
