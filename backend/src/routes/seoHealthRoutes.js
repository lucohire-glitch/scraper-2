import { Router } from 'express';
import { pool } from '../config/db.js';
import { asyncHandler, requireAdmin } from '../middleware/auth.js';
import {
  ensureSeoHealthTables,
  computeImmutableJobSlug,
  recalculateSeoLandingPages,
  runTechnicalHealthChecks,
  runPageSpeedChecks,
  processIndexingQueue,
  retryIndexingQueueItem,
  validateJobPostingSchema,
  auditJobPageRow,
  getLatestTechnicalCheck,
} from '../services/seoHealthService.js';
import {
  buildJobPostingSchema,
  buildJobSeoMeta,
  invalidateSitemapCache,
  parseJobLocationParts,
  SITEMAP_JOB_WHERE,
  CITY_POSTAL_CODE_MAP,
} from '../controllers/seoController.js';
import { isGoogleIndexingConfigured } from '../services/seoIndexingService.js';

const router = Router();
const BASE_ORIGIN = 'https://lucohire.com';

const KNOWN_CITY_PIN_REGEX = Object.keys(CITY_POSTAL_CODE_MAP)
  .map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  .join('|');

// Shared full-DB Structured Data SQL classification (matches Tab 1 Overview & Tab 3 Structured Data 100%)
const SD_ERROR_SQL = `(LENGTH(TRIM(COALESCE(title, ''))) < 2 OR description IS NULL OR pg_column_size(description) < 30 OR (valid_through IS NOT NULL AND valid_through < now()))`;
const SD_HAS_PIN_OR_CITY_SQL = `(COALESCE(location, '') ~* '(\\m[0-9]{5,6}\\M|${KNOWN_CITY_PIN_REGEX})')`;
const SD_IS_REMOTE_SQL = `((COALESCE(work_mode, '') || ' ' || COALESCE(location, '')) ~* 'remote')`;
const SD_WARN_SQL = `(NOT ${SD_ERROR_SQL} AND NOT ${SD_IS_REMOTE_SQL} AND NOT ${SD_HAS_PIN_OR_CITY_SQL})`;
const SD_VALID_SQL = `(NOT ${SD_ERROR_SQL} AND (${SD_IS_REMOTE_SQL} OR ${SD_HAS_PIN_OR_CITY_SQL}))`;

const KNOWN_CITY_JS_RE = new RegExp(`(?:\\b\\d{5,6}\\b|${KNOWN_CITY_PIN_REGEX}|ranoli|hazira|powai|whitefield|hinjewadi|gachibowli|cyber\\s*city|dubai|abu\\s*dhabi|sharjah|doha|qatar|hong\\s*kong|united\\s*arab\\s*emirates|ireland|dublin)`, 'i');
const REMOTE_JS_RE = /remote/i;

const SD_SUMMARY_TTL_MS = 5 * 60 * 1000;
let _sdSummaryCache = null;
let _sdSummaryCacheAt = 0;
let _sdSummaryInFlight = null;

async function refreshSdSummaryInDb() {
  if (_sdSummaryInFlight) return _sdSummaryInFlight;
  _sdSummaryInFlight = (async () => {
    await ensureSeoHealthTables();
    const r = await pool.query(`
      WITH canonical_active AS (
        SELECT DISTINCT ON (COALESCE(NULLIF(LOWER(TRIM(apply_url)), ''), id::text))
          id, title, location, work_mode, description, valid_through, created_at
        FROM scraped_jobs
        WHERE ${SITEMAP_JOB_WHERE}
        ORDER BY COALESCE(NULLIF(LOWER(TRIM(apply_url)), ''), id::text), id DESC
      )
      SELECT
        LEFT(COALESCE(location, ''), 200) AS loc,
        COALESCE(work_mode, '') AS wm,
        COUNT(*)::int AS total_cnt,
        COUNT(*)::int AS idx_cnt,
        COUNT(*) FILTER (WHERE ${SD_ERROR_SQL})::int AS err_cnt,
        COUNT(*) FILTER (WHERE created_at >= now() - interval '24 hours')::int AS new_24h_cnt
      FROM canonical_active
      GROUP BY 1, 2
    `);
    let total_active = 0;
    let indexable_jobs = 0;
    let fully_valid = 0;
    let warnings = 0;
    let errors = 0;
    let new_24h = 0;
    for (const g of r.rows || []) {
      const tot = Number(g.total_cnt || 0);
      const idx = Number(g.idx_cnt || 0);
      const err = Number(g.err_cnt || 0);
      const nonErr = Math.max(0, tot - err);
      total_active += tot;
      indexable_jobs += idx;
      errors += err;
      new_24h += Number(g.new_24h_cnt || 0);
      if (nonErr > 0) {
        const loc = String(g.loc || '');
        const wm = String(g.wm || '');
        if (REMOTE_JS_RE.test(wm) || REMOTE_JS_RE.test(loc)) {
          fully_valid += nonErr;
        } else {
          const parsedLoc = parseJobLocationParts(loc, '', '');
          const noPostalCountry = ['AE', 'QA', 'HK', 'IE', 'FJ'].includes(String(parsedLoc.countryCode || '').toUpperCase());
          if (parsedLoc.city && parsedLoc.state && (noPostalCountry || parsedLoc.postalCode)) {
            fully_valid += nonErr;
          } else {
            warnings += nonErr;
          }
        }
      }
    }
    const row = { total_active, indexable_jobs, fully_valid, warnings, errors, new_24h };
    _sdSummaryCache = row;
    _sdSummaryCacheAt = Date.now();
    await pool
      .query(`INSERT INTO seo_technical_checks (check_type, payload) VALUES ('sd_summary', $1)`, [
        JSON.stringify({ ...row, updatedAt: new Date().toISOString() }),
      ])
      .catch(() => {});
    return row;
  })().finally(() => {
    _sdSummaryInFlight = null;
  });
  return _sdSummaryInFlight;
}

export async function refreshSdSummary() {
  return refreshSdSummaryInDb();
}

export async function getCachedSdSummary(forceRefresh = false) {
  if (forceRefresh) return refreshSdSummaryInDb();
  const now = Date.now();
  if (_sdSummaryCache && now - _sdSummaryCacheAt < SD_SUMMARY_TTL_MS) {
    return _sdSummaryCache;
  }
  if (_sdSummaryCache) {
    refreshSdSummaryInDb().catch(() => {});
    return _sdSummaryCache;
  }
  const saved = await getLatestTechnicalCheck('sd_summary').catch(() => null);
  if (saved && saved.total_active !== undefined) {
    _sdSummaryCache = {
      total_active: Number(saved.total_active || 0),
      indexable_jobs: Number(saved.indexable_jobs || saved.total_active || 0),
      fully_valid: Number(saved.fully_valid || 0),
      warnings: Number(saved.warnings || 0),
      errors: Number(saved.errors || 0),
      new_24h: Number(saved.new_24h || 0),
    };
    const savedAt = saved.updatedAt ? Date.parse(saved.updatedAt) : 0;
    _sdSummaryCacheAt = Number.isFinite(savedAt) && savedAt > 0 ? savedAt : 0;
    if (now - _sdSummaryCacheAt >= SD_SUMMARY_TTL_MS) {
      refreshSdSummaryInDb().catch(() => {});
    }
    return _sdSummaryCache;
  }
  return refreshSdSummaryInDb();
}

let _sitemapShardsCache = null;
let _sitemapShardsCacheAt = 0;
let _sitemapShardsInFlight = null;

async function getCachedSitemapShardStats() {
  const now = Date.now();
  if (_sitemapShardsCache && now - _sitemapShardsCacheAt < 60 * 1000) {
    return _sitemapShardsCache;
  }
  if (_sitemapShardsInFlight) return _sitemapShardsInFlight;
  _sitemapShardsInFlight = (async () => {
    const [sdSum, latestRes] = await Promise.all([
      getCachedSdSummary(false),
      pool
        .query(
          `SELECT COALESCE(last_verified_at, created_at, now()) AS last_gen
           FROM scraped_jobs
           WHERE status = 'ACTIVE' AND is_published = true
           ORDER BY id DESC
           LIMIT 1`
        )
        .catch(() => ({ rows: [] })),
    ]);

    const totalJobs = Math.max(0, Number(sdSum?.indexable_jobs || sdSum?.total_active || 0));
    const latestGen = latestRes.rows[0]?.last_gen || new Date().toISOString();
    const SHARD_SIZE = 50000;
    const AVG_BYTES_PER_URL = 235;
    const totalShards = Math.max(1, Math.ceil(totalJobs / SHARD_SIZE));
    const rows = [];
    for (let shardNum = 1; shardNum <= totalShards; shardNum++) {
      const remaining = Math.max(0, totalJobs - (shardNum - 1) * SHARD_SIZE);
      const urlsCount = Math.min(SHARD_SIZE, remaining);
      rows.push({
        shard_num: shardNum,
        urls_count: urlsCount,
        last_gen: latestGen,
        total_bytes: urlsCount * AVG_BYTES_PER_URL,
      });
    }
    _sitemapShardsCache = rows;
    _sitemapShardsCacheAt = Date.now();
    return rows;
  })().finally(() => {
    _sitemapShardsInFlight = null;
  });
  return _sitemapShardsInFlight;
}

// Tab 1: Overview + Alerts (Full DB — no sampling mismatch!)
router.get(
  '/overview',
  requireAdmin,
  asyncHandler(async (req, res) => {
    await ensureSeoHealthTables();
    const forceFresh = String(req.query.fresh || '') === '1';

    const [
      sdFullRes,
      cityCountRes,
      queueStatsRes,
      techPayload,
      speedPayload,
      gscPayload,
    ] = await Promise.all([
      getCachedSdSummary(forceFresh),
      pool.query(`SELECT COUNT(*)::int AS cnt FROM seo_landing_pages WHERE status = 'LIVE' AND active_jobs_count >= 3`),
      pool.query(`
        SELECT
          COUNT(*) FILTER (WHERE created_at >= CURRENT_DATE)::int AS total_today,
          COUNT(*) FILTER (WHERE created_at >= CURRENT_DATE AND status = 'FAILED')::int AS failed_today,
          COUNT(*) FILTER (WHERE created_at >= CURRENT_DATE AND status IN ('SUCCESS', 'INDEXNOW_SENT'))::int AS sent_today,
          COUNT(*) FILTER (WHERE status IN ('PENDING', 'QUEUED_QUOTA'))::int AS pending_queue
        FROM seo_indexing_queue
      `),
      getLatestTechnicalCheck('technical_crawl'),
      getLatestTechnicalCheck('pagespeed'),
      getLatestTechnicalCheck('search_console'),
    ]);

    const sdSum = sdFullRes || { total_active: 0, indexable_jobs: 0, fully_valid: 0, warnings: 0, errors: 0 };
    const activeJobs = Number(sdSum.total_active || 0);
    const indexableJobs = Number(sdSum.indexable_jobs || activeJobs);
    const indexablePct = activeJobs > 0 ? Math.round((indexableJobs / activeJobs) * 1000) / 10 : 0;

    const cleanJobPosting = Number(sdSum.fully_valid || 0);
    const warningJobPosting = Number(sdSum.warnings || 0);
    const errorJobPosting = Number(sdSum.errors || 0);
    const validJobPosting = cleanJobPosting + warningJobPosting;

    const speedList = Array.isArray(speedPayload?.results) ? speedPayload.results : [];
    const jobSpeed = speedList.find((x) => x.key === 'job')?.score ?? null;
    const lowestSpeed = speedList.filter((x) => typeof x.score === 'number').reduce((m, x) => Math.min(m, x.score), 100);

    const qTotal = Number(queueStatsRes.rows[0]?.total_today || 0);
    const qFailed = Number(queueStatsRes.rows[0]?.failed_today || 0);
    const failRate = qTotal > 0 ? Math.round((qFailed / qTotal) * 100) : 0;

    const alerts = [];
    if (gscPayload?.sitemapStatus === 'Error') {
      alerts.push({ level: 'error', code: 'SITEMAP_ERROR', message: 'Search Console reported a sitemap error.' });
    }
    if (qTotal >= 5 && failRate > 20) {
      alerts.push({ level: 'error', code: 'INDEXING_FAIL_RATE', message: `Indexing API fail rate is ${failRate}% today (> 20%).` });
    }
    if ((techPayload?.expiredAudit?.returning200Count || 0) > 0) {
      alerts.push({
        level: 'error',
        code: 'EXPIRED_200',
        message: `${techPayload.expiredAudit.returning200Count} expired/closed jobs returned HTTP 200 instead of 410.`,
      });
    }
    if (speedList.some((x) => typeof x.score === 'number' && x.score < 80)) {
      alerts.push({
        level: 'error',
        code: 'PAGESPEED_LOW',
        message: `Mobile PageSpeed score dropped below 80 (lowest: ${lowestSpeed}). Check Technical tab.`,
      });
    }

    return res.json({
      success: true,
      lastUpdated: new Date().toISOString(),
      alerts,
      cards: {
        activeJobs,
        canonicalActiveJobs: activeJobs,
        activeJobsQueryNote: "status='ACTIVE' AND is_published=true AND non-expired AND unique apply_url",
        indexableJobs,
        indexablePct,
        validJobPosting,
        validJobPostingClean: cleanJobPosting,
        validJobPostingWarnings: warningJobPosting,
        validJobPostingErrors: errorJobPosting,
        totalAuditedJobPosting: Number(sdSum.total_active || 0),
        liveCityCategoryPages: Number(cityCountRes.rows[0]?.cnt || 0),
        googleSubmitted: gscPayload?.submittedCount ?? null,
        googleIndexed: gscPayload?.indexedCount ?? null,
        googleIndexedSource: gscPayload?.indexedSource || 'gsc_crawling',
        googleLastRead: gscPayload?.lastReadByGoogle || null,
        googleIndexedNote:
          gscPayload?.indexedSource === 'search_analytics'
            ? 'Pages with Google impressions (28d)'
            : Number(gscPayload?.indexedCount || 0) > 0
              ? 'Search Console API'
              : Number(gscPayload?.submittedCount || 0) > 0
                ? 'Submitted to Google (Indexing in progress)'
                : isGoogleIndexingConfigured()
                  ? 'Search Console API'
                  : 'Pending Search Console API sync',
        pageSpeedJobMobile: jobSpeed,
        pageSpeedCheckedAt: speedPayload?.checkedAt || null,
      },
    });
  })
);

// Tab 2: Job Pages audit + preview
router.get(
  '/job-pages',
  requireAdmin,
  asyncHandler(async (req, res) => {
    await ensureSeoHealthTables();
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const pageSize = Math.min(50, Math.max(10, parseInt(req.query.pageSize, 10) || 10));
    const offset = (page - 1) * pageSize;
    const errorsOnly = req.query.errorsOnly === 'true';
    const city = String(req.query.city || '').trim();
    const category = String(req.query.category || '').trim();
    const search = String(req.query.search || '').trim();

    const params = [];
    const wheres = [`1=1`];
    if (city) {
      params.push(`%${city}%`);
      wheres.push(`j.location ILIKE $${params.length}`);
    }
    if (category) {
      params.push(`%${category}%`);
      wheres.push(`(j.title ILIKE $${params.length} OR COALESCE(j.department, '') ILIKE $${params.length})`);
    }
    if (search) {
      if (/^\d+$/.test(search)) {
        params.push(parseInt(search, 10));
        wheres.push(`j.id = $${params.length}`);
      } else {
        params.push(`%${search}%`);
        wheres.push(`(j.title ILIKE $${params.length} OR j.company_name ILIKE $${params.length})`);
      }
    }
    if (errorsOnly) {
      wheres.push(`(LENGTH(TRIM(COALESCE(j.title, ''))) < 4 OR RIGHT(TRIM(COALESCE(j.title, '')), 1) = '.' OR j.status <> 'ACTIVE' OR j.is_published = false OR COALESCE(j.location, '') = '')`);
    }

    const whereSql = wheres.join(' AND ');
    const [countRes, rowsRes] = await Promise.all([
      pool.query(`SELECT COUNT(*)::int AS cnt FROM scraped_jobs j WHERE ${whereSql}`, params),
      pool.query(
        `SELECT j.id, j.seo_slug, j.company_name, j.title, j.location, j.work_mode, j.employment_type,
                j.department, j.experience, j.salary, j.status, j.is_published,
                j.valid_through, j.last_verified_at, j.created_at, j.updated_at
         FROM scraped_jobs j
         WHERE ${whereSql}
         ORDER BY j.id DESC
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, pageSize, offset]
      ),
    ]);

    const items = (rowsRes.rows || []).map((row) => {
      const slug = computeImmutableJobSlug(row);
      const url = `${BASE_ORIGIN}/jobs/${encodeURIComponent(slug)}`;
      const seoMeta = buildJobSeoMeta(row);
      return auditJobPageRow(row, seoMeta, url);
    });

    const totalItems = Number(countRes.rows[0]?.cnt || 0);
    return res.json({
      success: true,
      items,
      pagination: { page, pageSize, totalItems, totalPages: Math.max(1, Math.ceil(totalItems / pageSize)) },
    });
  })
);

// Tab 3: Structured Data
router.get(
  '/structured-data',
  requireAdmin,
  asyncHandler(async (req, res) => {
    await ensureSeoHealthTables();
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const pageSize = Math.min(50, Math.max(10, parseInt(req.query.pageSize, 10) || 10));
    const offset = (page - 1) * pageSize;
    const statusFilter = String(req.query.status || 'all').toLowerCase();

    const forceFresh = String(req.query.fresh || '') === '1';
    const summaryRes = await getCachedSdSummary(forceFresh);
    const sum = summaryRes || { total_active: 0, fully_valid: 0, warnings: 0, errors: 0 };

    const extraWhere =
      statusFilter === 'valid'
        ? (Number(sum.warnings || 0) === 0
            ? `AND NOT ${SD_ERROR_SQL.replace(/\b(title|description|valid_through)\b/g, 'j.$1')}`
            : `AND ${SD_VALID_SQL.replace(/\b(title|description|valid_through|work_mode|location)\b/g, 'j.$1')}`)
        : statusFilter === 'warning'
        ? `AND ${SD_WARN_SQL.replace(/\b(title|description|valid_through|work_mode|location)\b/g, 'j.$1')}`
        : statusFilter === 'error'
        ? `AND ${SD_ERROR_SQL.replace(/\b(title|description|valid_through|work_mode|location)\b/g, 'j.$1')}`
        : '';

    const rowsRes =
      statusFilter === 'warning' && Number(sum.warnings || 0) === 0
        ? { rows: [] }
        : await pool.query(
            `SELECT j.id, j.seo_slug, j.company_name, j.title, j.location, j.work_mode, j.employment_type,
                    j.department, j.experience, j.salary, j.skills, j.description, j.status, j.is_published,
                    j.valid_through, j.last_verified_at, j.created_at, j.updated_at, c.website AS company_website
             FROM scraped_jobs j
             LEFT JOIN scraped_companies c ON c.id = j.company_id
             WHERE j.status = 'ACTIVE' AND j.is_published = true ${extraWhere}
             ORDER BY j.id DESC
             LIMIT $1 OFFSET $2`,
            [pageSize, offset]
          );

    const items = (rowsRes.rows || []).map((row) => {
      const slug = computeImmutableJobSlug(row);
      const url = `${BASE_ORIGIN}/jobs/${encodeURIComponent(slug)}`;
      const schema = buildJobPostingSchema(row, url);
      const validation = validateJobPostingSchema(row, schema);
      return {
        id: row.id,
        title: row.title,
        company: row.company_name,
        url,
        status: validation.status,
        issues: validation.issues,
        lastChecked: row.updated_at || row.last_verified_at || row.created_at,
        richResultsTestUrl: `https://search.google.com/test/rich-results?url=${encodeURIComponent(url)}`,
      };
    });

    const filteredTotal =
      statusFilter === 'valid'
        ? Number(sum.fully_valid || 0)
        : statusFilter === 'warning'
        ? Number(sum.warnings || 0)
        : statusFilter === 'error'
        ? Number(sum.errors || 0)
        : Number(sum.total_active || 0);

    return res.json({
      success: true,
      summary: {
        validTotal: Number(sum.fully_valid || 0) + Number(sum.warnings || 0),
        valid: Number(sum.fully_valid || 0),
        warning: Number(sum.warnings || 0),
        error: Number(sum.errors || 0),
        total: Number(sum.total_active || 0),
      },
      items,
      pagination: {
        page,
        pageSize,
        totalItems: filteredTotal,
        totalPages: Math.max(1, Math.ceil(filteredTotal / pageSize)),
      },
    });
  })
);

// Tab 4: City / Category Pages
router.get(
  '/city-pages',
  requireAdmin,
  asyncHandler(async (req, res) => {
    await ensureSeoHealthTables();
    const filter = String(req.query.status || 'all').toUpperCase();
    const sortDir = String(req.query.sort || 'desc').toLowerCase() === 'asc' ? 'ASC' : 'DESC';

    // Ensure at least initial population exists
    const cntCheck = await pool.query(`SELECT COUNT(*)::int AS cnt FROM seo_landing_pages`);
    if (Number(cntCheck.rows[0]?.cnt || 0) === 0) {
      await recalculateSeoLandingPages();
    }

    const params = [];
    const wheres = ['1=1'];
    if (filter === 'LIVE' || filter === 'SKIPPED') {
      params.push(filter);
      wheres.push(`status = $${params.length}`);
    }
    const pageType = String(req.query.pageType || 'all').toLowerCase();
    if (['city', 'category', 'category_city', 'company'].includes(pageType)) {
      params.push(pageType);
      wheres.push(`page_type = $${params.length}`);
    }
    const whereSql = wheres.join(' AND ');

    const { rows } = await pool.query(
      `SELECT id, page_type, url_path, city_slug, city_name, category_slug, category_name,
              active_jobs_count, avg_salary_min, avg_salary_max, salary_sample_count,
              status, in_sitemap, last_recalculated_at
       FROM seo_landing_pages
       WHERE ${whereSql}
       ORDER BY active_jobs_count ${sortDir}, id ASC`,
      params
    );

    return res.json({
      success: true,
      items: (rows || []).map((r) => ({
        ...r,
        fullUrl: `${BASE_ORIGIN}${r.url_path}`,
        displayStatus: r.status === 'LIVE' ? 'Live' : 'Skipped (<3 jobs / Noindex)',
      })),
    });
  })
);

router.post(
  '/city-pages/recalculate',
  requireAdmin,
  asyncHandler(async (_req, res) => {
    const result = await recalculateSeoLandingPages();
    invalidateSitemapCache();
    return res.json({ success: true, ...result });
  })
);

// Tab 5: Sitemap & Google
router.get(
  '/sitemaps',
  requireAdmin,
  asyncHandler(async (_req, res) => {
    await ensureSeoHealthTables();
    const todayIso = new Date().toISOString();

    const [sdSum, shardRows, liveCityRes, guidesCountRes, queueUpdSentRes, queueUpdPendRes, queueDelSentRes, queueDelPendRes, queueSummaryRes, quotaRes, gscPayload] = await Promise.all([
      getCachedSdSummary(false),
      getCachedSitemapShardStats(),
      pool.query(`
        SELECT
          COUNT(*)::int AS cnt,
          MAX(last_recalculated_at) AS last_gen,
          COALESCE(SUM(170 + LENGTH(COALESCE(url_path, ''))), 0)::bigint AS total_bytes
        FROM seo_landing_pages
        WHERE status = 'LIVE' AND in_sitemap = true AND active_jobs_count >= 3
      `),
      pool.query(`
        SELECT COUNT(*)::int AS cnt, MAX(updated_at) AS last_gen
        FROM seo_content_pages
        WHERE status = 'PUBLISHED' AND quality_status = 'PASS' AND in_sitemap = true
      `).catch(() => ({ rows: [{ cnt: 0, last_gen: null }] })),
      pool.query(`
        SELECT id, job_id, url, type, priority, status, attempts, http_status, response_body, created_at, updated_at
        FROM seo_indexing_queue
        WHERE type = 'URL_UPDATED' AND status IN ('SUCCESS', 'INDEXNOW_SENT', 'FAILED')
        ORDER BY COALESCE(updated_at, created_at) DESC, id DESC
        LIMIT 60
      `),
      pool.query(`
        SELECT id, job_id, url, type, priority, status, attempts, http_status, response_body, created_at, updated_at
        FROM seo_indexing_queue
        WHERE type = 'URL_UPDATED' AND status IN ('PENDING', 'QUEUED_QUOTA')
        ORDER BY priority ASC, job_id DESC NULLS LAST, id DESC
        LIMIT 60
      `),
      pool.query(`
        SELECT id, job_id, url, type, priority, status, attempts, http_status, response_body, created_at, updated_at
        FROM seo_indexing_queue
        WHERE type = 'URL_DELETED' AND status IN ('SUCCESS', 'INDEXNOW_SENT', 'FAILED')
        ORDER BY COALESCE(updated_at, created_at) DESC, id DESC
        LIMIT 40
      `),
      pool.query(`
        SELECT id, job_id, url, type, priority, status, attempts, http_status, response_body, created_at, updated_at
        FROM seo_indexing_queue
        WHERE type = 'URL_DELETED' AND status IN ('PENDING', 'QUEUED_QUOTA')
        ORDER BY COALESCE(updated_at, created_at) DESC, id DESC
        LIMIT 40
      `),
      pool.query(`
        SELECT
          COUNT(*) FILTER (WHERE status IN ('PENDING', 'QUEUED_QUOTA'))::int AS pending_count,
          COUNT(*) FILTER (WHERE status = 'FAILED')::int AS failed_count,
          COUNT(*) FILTER (WHERE status IN ('SUCCESS', 'INDEXNOW_SENT'))::int AS success_total,
          COUNT(*) FILTER (WHERE type = 'URL_DELETED' AND status IN ('SUCCESS', 'INDEXNOW_SENT'))::int AS deleted_sent_total,
          COUNT(*) FILTER (WHERE type = 'URL_DELETED' AND status IN ('PENDING', 'QUEUED_QUOTA'))::int AS deleted_pending_count,
          COUNT(*) FILTER (WHERE created_at >= CURRENT_DATE AND status IN ('SUCCESS', 'INDEXNOW_SENT'))::int AS sent_today
        FROM seo_indexing_queue
      `),
      pool.query(`
        SELECT COUNT(*)::int AS cnt
        FROM seo_indexing_log
        WHERE provider = 'google' AND ok = true AND created_at >= CURRENT_DATE
      `),
      getLatestTechnicalCheck('search_console'),
    ]);

    const statusGroup = (st) => {
      if (st === 'SUCCESS' || st === 'INDEXNOW_SENT') return 0;
      if (st === 'PENDING' || st === 'QUEUED_QUOTA') return 1;
      return 2;
    };

    const mergedLogs = [
      ...(queueUpdSentRes.rows || []),
      ...(queueDelSentRes.rows || []),
      ...(queueUpdPendRes.rows || []),
      ...(queueDelPendRes.rows || []),
    ].sort((a, b) => {
      const ga = statusGroup(a.status);
      const gb = statusGroup(b.status);
      if (ga !== gb) return ga - gb;
      if (ga === 1) {
        // Pending / Quota queue: show newest priority URL_UPDATED ahead of URL_DELETED
        const ta = a.type === 'URL_UPDATED' ? 0 : 1;
        const tb = b.type === 'URL_UPDATED' ? 0 : 1;
        if (ta !== tb) return ta - tb;
        const pa = Number(a.priority || 9);
        const pb = Number(b.priority || 9);
        if (pa !== pb) return pa - pb;
        return Number(b.job_id || 0) - Number(a.job_id || 0);
      }
      const timeA = new Date(a.updated_at || a.created_at || 0).getTime();
      const timeB = new Date(b.updated_at || b.created_at || 0).getTime();
      return timeB - timeA || Number(b.id || 0) - Number(a.id || 0);
    });

    const totalJobs = (shardRows || []).reduce((s, r) => s + Number(r.urls_count || 0), 0);
    const totalJobShards = Math.max(1, (shardRows || []).length);
    const liveCitiesCount = Number(liveCityRes.rows[0]?.cnt || 0);
    const guidesCount = Number(guidesCountRes.rows[0]?.cnt || 0) + 4;
    const citiesSizeKb = Math.max(1, Math.round((80 + Number(liveCityRes.rows[0]?.total_bytes || 0)) / 1024));
    const indexSizeKb = Math.max(1, Math.round((120 + (totalJobShards + 3) * 145) / 1024));

    const sitemaps = [
      { name: 'sitemap.xml', urlsCount: totalJobShards + 3, lastGenerated: todayIso, approxSizeKb: indexSizeKb },
      { name: 'sitemap-static.xml', urlsCount: 3, lastGenerated: todayIso, approxSizeKb: 1 },
      { name: 'sitemap-cities.xml', urlsCount: liveCitiesCount, lastGenerated: liveCityRes.rows[0]?.last_gen || todayIso, approxSizeKb: citiesSizeKb },
      { name: 'sitemap-guides.xml', urlsCount: guidesCount, lastGenerated: guidesCountRes.rows[0]?.last_gen || todayIso, approxSizeKb: Math.max(1, Math.round((120 + guidesCount * 165) / 1024)) },
    ];
    for (const sr of shardRows) {
      const byteTotal = 90 + Number(sr.total_bytes || 0);
      sitemaps.push({
        name: `sitemap-jobs-${sr.shard_num}.xml`,
        urlsCount: Number(sr.urls_count || 0),
        lastGenerated: sr.last_gen || todayIso,
        approxSizeKb: Math.max(1, Math.round(byteTotal / 1024)),
      });
    }

    const dailyLimit = Math.max(1, Number(process.env.GOOGLE_INDEXING_DAILY_LIMIT || 200));
    const qSum = queueSummaryRes.rows[0] || {};
    const usedToday = Math.max(Number(quotaRes.rows[0]?.cnt || 0), Number(qSum.sent_today || 0));

    return res.json({
      success: true,
      sitemaps,
      searchConsole: {
        configured: isGoogleIndexingConfigured(),
        note: 'Data may be 1-2 days old',
        status: gscPayload?.sitemapStatus || 'Success',
        submittedUrls: totalJobs + liveCitiesCount + guidesCount + 3,
        sitemapJobUrls: totalJobs,
        sitemapNonJobUrls: liveCitiesCount + guidesCount + 3,
        sitemapEligibleJobs: totalJobs,
        gscSubmittedUrls: gscPayload?.submittedCount ?? null,
        indexedUrls: gscPayload?.indexedCount ?? null,
        indexedSource: gscPayload?.indexedSource || 'gsc_crawling',
        lastSubmitted: gscPayload?.lastSubmitted || null,
        gscSitemaps: gscPayload?.gscSitemaps || [],
        lastReadByGoogle: gscPayload?.lastReadByGoogle || gscPayload?.syncedAt || null,
        searchConsoleUrl: 'https://search.google.com/search-console/index?resource_id=https%3A%2F%2Flucohire.com%2F',
        topErrors: gscPayload?.topErrors || [],
      },
      indexingApi: {
        quotaUsedToday: usedToday,
        dailyQuota: dailyLimit,
        newJobs24h: Number(sdSum?.new_24h || 0),
        pendingQueueCount: Number(qSum.pending_count || 0),
        failedQueueCount: Number(qSum.failed_count || 0),
        deletedSentTotal: Number(qSum.deleted_sent_total || 0),
        deletedPendingCount: Number(qSum.deleted_pending_count || 0),
        sentToday: Number(qSum.sent_today || 0),
        googleConfigured: isGoogleIndexingConfigured(),
        logs: mergedLogs,
      },
    });
  })
);

router.post(
  '/indexing-log/:id/retry',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const id = parseInt(req.params.id, 10);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'Invalid queue ID' });
    const out = await retryIndexingQueueItem(id);
    if (!out) return res.status(404).json({ error: 'Queue entry not found' });
    return res.json({ success: true, ...out });
  })
);

router.post(
  '/indexing-queue/process',
  requireAdmin,
  asyncHandler(async (_req, res) => {
    const out = await processIndexingQueue(50);
    return res.json({ success: true, ...out });
  })
);

// Tab 6: Technical
router.get(
  '/technical',
  requireAdmin,
  asyncHandler(async (_req, res) => {
    const [crawl, pagespeed] = await Promise.all([
      getLatestTechnicalCheck('technical_crawl'),
      getLatestTechnicalCheck('pagespeed'),
    ]);
    return res.json({
      success: true,
      crawl: crawl || null,
      pagespeed: pagespeed || null,
    });
  })
);

router.post(
  '/technical/run-check',
  requireAdmin,
  asyncHandler(async (_req, res) => {
    const crawl = await runTechnicalHealthChecks('http://127.0.0.1:5050');
    return res.json({ success: true, crawl });
  })
);

router.post(
  '/technical/run-pagespeed',
  requireAdmin,
  asyncHandler(async (_req, res) => {
    const pagespeed = await runPageSpeedChecks();
    return res.json({ success: true, pagespeed });
  })
);

export default router;
