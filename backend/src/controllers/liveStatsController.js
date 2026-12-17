import { pool } from '../config/db.js';
import { AdminModel } from '../models/adminModel.js';
import { getCachedSdSummary } from '../routes/seoHealthRoutes.js';
import { SITEMAP_JOB_WHERE } from './seoController.js';

const DEFAULT_CONFIG = {
  mode: 'real', // legacy combined summary ('real' | 'demo')
  jobs_mode: 'real', // 'real' | 'demo'
  visitors_mode: 'real', // 'real' | 'demo'
  demo_jobs_count: 38500,
  demo_jobs_min: 38200,
  demo_jobs_max: 38900,
  demo_jobs_use_range: true,
  demo_visitors_count: 142,
  demo_visitors_min: 120,
  demo_visitors_max: 250,
  demo_use_range: true,
};

function normalizeLiveConfig(raw = {}) {
  const merged = { ...DEFAULT_CONFIG, ...(raw && typeof raw === 'object' ? raw : {}) };
  const legacyDemo = merged.mode === 'demo';
  const jobs_mode = raw?.jobs_mode === 'demo' || raw?.jobs_mode === 'real'
    ? raw.jobs_mode
    : (legacyDemo ? 'demo' : 'real');
  const visitors_mode = raw?.visitors_mode === 'demo' || raw?.visitors_mode === 'real'
    ? raw.visitors_mode
    : (legacyDemo ? 'demo' : 'real');
  const demo_jobs_count = Number(merged.demo_jobs_count) || 38500;
  const demo_jobs_min = Number(merged.demo_jobs_min) || Math.max(1, demo_jobs_count - 300);
  const demo_jobs_max = Number(merged.demo_jobs_max) || (demo_jobs_count + 400);
  const demo_visitors_count = Number(merged.demo_visitors_count) || 142;
  const demo_visitors_min = Number(merged.demo_visitors_min) || 120;
  const demo_visitors_max = Number(merged.demo_visitors_max) || 250;
  return {
    mode: jobs_mode === 'demo' || visitors_mode === 'demo' ? 'demo' : 'real',
    jobs_mode,
    visitors_mode,
    demo_jobs_count,
    demo_jobs_min: Math.min(demo_jobs_min, demo_jobs_max),
    demo_jobs_max: Math.max(demo_jobs_min, demo_jobs_max),
    demo_jobs_use_range: merged.demo_jobs_use_range !== undefined ? Boolean(merged.demo_jobs_use_range) : true,
    demo_visitors_count,
    demo_visitors_min: Math.min(demo_visitors_min, demo_visitors_max),
    demo_visitors_max: Math.max(demo_visitors_min, demo_visitors_max),
    demo_use_range: Boolean(merged.demo_use_range),
    updated_at: merged.updated_at,
  };
}

let _realCountsCache = null;
let _realCountsCacheAt = 0;
let _realCountsInflight = null;
let _liveConfigCache = null;
let _liveConfigCacheAt = 0;
let _liveConfigInflight = null;

async function getLiveConfigCached() {
  const now = Date.now();
  if (_liveConfigCache && now - _liveConfigCacheAt < 30000) {
    return _liveConfigCache;
  }
  if (_liveConfigInflight) return _liveConfigInflight;
  _liveConfigInflight = (async () => {
    try {
      const rawConfig = await AdminModel.getSetting('live_stats_config', DEFAULT_CONFIG);
      const cfg = normalizeLiveConfig(rawConfig);
      _liveConfigCache = cfg;
      _liveConfigCacheAt = Date.now();
      return cfg;
    } catch {
      return _liveConfigCache || normalizeLiveConfig(DEFAULT_CONFIG);
    } finally {
      _liveConfigInflight = null;
    }
  })();
  if (_liveConfigCache) return _liveConfigCache;
  return _liveConfigInflight;
}

/**
 * Helper to get real counts directly from shared sd_summary (exact match with Admin SEO Health Overview) + cached visitor pings
 */
async function getRealDatabaseCounts() {
  const refreshVisitors = () => {
    if (_realCountsInflight) return _realCountsInflight;
    _realCountsInflight = (async () => {
      let realVisitors = _realCountsCache?.realVisitors || 1;
      const visitorsRes = await pool
        .query(`SELECT COUNT(DISTINCT id)::int AS count FROM visitor_pings WHERE last_seen_at >= now() - INTERVAL '15 minutes'`)
        .catch((err) => {
          console.error('Error fetching real visitors count:', err.message);
          return null;
        });
      if (visitorsRes?.rows?.[0]) {
        realVisitors = Math.max(1, Number(visitorsRes.rows[0].count || 0));
      }
      _realCountsCache = { realJobs: _realCountsCache?.realJobs || 0, realVisitors };
      _realCountsCacheAt = Date.now();
      return _realCountsCache;
    })().finally(() => {
      _realCountsInflight = null;
    });
    return _realCountsInflight;
  };

  const visitorsPromise =
    _realCountsCache && Date.now() - _realCountsCacheAt < 20000
      ? Promise.resolve(_realCountsCache)
      : _realCountsCache
        ? (refreshVisitors().catch(() => {}), Promise.resolve(_realCountsCache))
        : refreshVisitors();

  const [sd, visData] = await Promise.all([
    getCachedSdSummary(false).catch(() => null),
    visitorsPromise,
  ]);

  let realJobs = Number(sd?.total_active || 0);
  if (realJobs <= 0) {
    const jobsRes = await pool.query(`
      SELECT COALESCE(
        (SELECT (payload->>'total_active')::int FROM seo_technical_checks WHERE check_type = 'sd_summary' ORDER BY id DESC LIMIT 1),
        (SELECT COUNT(DISTINCT COALESCE(NULLIF(LOWER(TRIM(apply_url)), ''), id::text))::int FROM scraped_jobs WHERE ${SITEMAP_JOB_WHERE}),
        (SELECT GREATEST(0, reltuples)::int FROM pg_class WHERE relname = 'scraped_jobs')
      ) AS count
    `).catch((err) => {
      console.error('Error fetching real jobs count:', err.message);
      return null;
    });
    if (jobsRes?.rows?.[0]) {
      realJobs = Number(jobsRes.rows[0].count || 0);
    }
  }
  if (realJobs > 0 && _realCountsCache) {
    _realCountsCache.realJobs = realJobs;
  }

  return {
    realJobs: realJobs || _realCountsCache?.realJobs || 0,
    realVisitors: visData?.realVisitors || 1,
  };
}

/**
 * Public endpoint to fetch Live Jobs & Live Visitors for the top bar
 * GET /api/live-stats
 */
export async function getLiveStats(_req, res) {
  try {
    const [config, counts] = await Promise.all([
      getLiveConfigCached(),
      getRealDatabaseCounts(),
    ]);
    const { realJobs, realVisitors } = counts;

    let displayJobs = realJobs;
    let displayVisitors = realVisitors;

    if (config.jobs_mode === 'demo') {
      if (config.demo_jobs_use_range) {
        const jMin = config.demo_jobs_min;
        const jMax = config.demo_jobs_max;
        const seed = Math.floor(Date.now() / 2000);
        const wave = (Math.sin(seed * 0.6) + 1) / 2;
        displayJobs = Math.round(jMin + wave * (jMax - jMin));
      } else {
        displayJobs = config.demo_jobs_count;
      }
    }

    if (config.visitors_mode === 'demo') {
      if (config.demo_use_range) {
        const min = config.demo_visitors_min;
        const max = config.demo_visitors_max;
        const seed = Math.floor(Date.now() / 2000);
        const wave = (Math.sin(seed * 0.45) + 1) / 2;
        displayVisitors = Math.round(min + wave * (max - min));
      } else {
        displayVisitors = config.demo_visitors_count;
      }
    }

    res.json({
      success: true,
      mode: config.mode,
      jobs_mode: config.jobs_mode,
      visitors_mode: config.visitors_mode,
      demo_ranges: {
        jobs_min: config.demo_jobs_min,
        jobs_max: config.demo_jobs_max,
        jobs_use_range: config.demo_jobs_use_range,
        jobs_base: config.demo_jobs_count,
        visitors_min: config.demo_visitors_min,
        visitors_max: config.demo_visitors_max,
        visitors_use_range: config.demo_use_range,
        visitors_base: config.demo_visitors_count,
      },
      live_jobs: displayJobs,
      live_jobs_formatted: typeof displayJobs === 'number' ? displayJobs.toLocaleString('en-IN') : String(displayJobs),
      live_visitors: displayVisitors,
      live_visitors_formatted: typeof displayVisitors === 'number' ? displayVisitors.toLocaleString('en-IN') : String(displayVisitors),
      updated_at: new Date().toISOString(),
    });
  } catch (err) {
    console.error('getLiveStats error:', err);
    const fallbackJobs = _realCountsCache?.realJobs || 0;
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve live stats',
      live_jobs: fallbackJobs,
      live_jobs_formatted: fallbackJobs.toLocaleString('en-IN'),
      live_visitors: _realCountsCache?.realVisitors || 1,
      live_visitors_formatted: String(_realCountsCache?.realVisitors || 1),
      mode: 'real',
      jobs_mode: 'real',
      visitors_mode: 'real',
    });
  }
}

/**
 * Heartbeat ping from clients to track active visitors
 * POST /api/live-stats/heartbeat
 */
export async function recordVisitorHeartbeat(req, res) {
  try {
    const rawIp = req.headers['x-forwarded-for'] || req.socket.remoteAddress || '';
    const ip = typeof rawIp === 'string' ? rawIp.split(',')[0].trim() : '127.0.0.1';
    const visitorId = req.body?.visitorId || ip || 'anon';

    await pool.query(
      `INSERT INTO visitor_pings (id, ip_address, last_seen_at)
       VALUES ($1, $2, now())
       ON CONFLICT (id) DO UPDATE SET last_seen_at = now()`,
      [visitorId, ip]
    );

    // Housekeeping: clean up old records older than 24h asynchronously
    pool.query(`DELETE FROM visitor_pings WHERE last_seen_at < now() - INTERVAL '24 hours'`).catch(() => {});

    res.json({ success: true });
  } catch (err) {
    res.status(200).json({ success: false, error: err.message });
  }
}

/**
 * Admin endpoint: Fetch current configuration + real database stats for preview
 * GET /api/live-stats/admin/settings
 */
export async function getAdminLiveStatsSettings(_req, res) {
  try {
    const rawConfig = await AdminModel.getSetting('live_stats_config', DEFAULT_CONFIG);
    const config = normalizeLiveConfig(rawConfig);
    const { realJobs, realVisitors } = await getRealDatabaseCounts();

    res.json({
      success: true,
      config,
      real_preview: {
        jobs: realJobs,
        jobs_formatted: realJobs.toLocaleString('en-IN'),
        visitors: realVisitors,
        visitors_formatted: realVisitors.toLocaleString('en-IN'),
      },
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

/**
 * Admin endpoint: Save configuration into PostgreSQL database
 * PUT /api/live-stats/admin/settings
 */
export async function updateAdminLiveStatsSettings(req, res) {
  try {
    let payload = req.body || {};
    if (typeof payload === 'string') {
      try {
        payload = JSON.parse(payload);
        if (typeof payload === 'string') payload = JSON.parse(payload);
      } catch (e) {}
    }

    const existingRaw = await AdminModel.getSetting('live_stats_config', DEFAULT_CONFIG);
    const existing = normalizeLiveConfig(existingRaw);

    const jobs_mode = payload.jobs_mode === 'demo' || payload.jobs_mode === 'real'
      ? payload.jobs_mode
      : (payload.mode === 'demo' ? 'demo' : payload.mode === 'real' ? 'real' : existing.jobs_mode);
    const visitors_mode = payload.visitors_mode === 'demo' || payload.visitors_mode === 'real'
      ? payload.visitors_mode
      : (payload.mode === 'demo' ? 'demo' : payload.mode === 'real' ? 'real' : existing.visitors_mode);

    const updatedConfig = normalizeLiveConfig({
      ...existing,
      ...payload,
      jobs_mode,
      visitors_mode,
      mode: jobs_mode === 'demo' || visitors_mode === 'demo' ? 'demo' : 'real',
      updated_at: new Date().toISOString(),
    });

    // Save permanently in database
    await AdminModel.setSetting('live_stats_config', updatedConfig);
    _liveConfigCache = updatedConfig;
    _liveConfigCacheAt = Date.now();
    _realCountsCacheAt = 0;

    const { realJobs, realVisitors } = await getRealDatabaseCounts();

    res.json({
      success: true,
      message: 'Live stats bar configuration saved successfully in database!',
      config: updatedConfig,
      real_preview: {
        jobs: realJobs,
        jobs_formatted: realJobs.toLocaleString('en-IN'),
        visitors: realVisitors,
        visitors_formatted: realVisitors.toLocaleString('en-IN'),
      },
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}
