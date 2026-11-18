import { pool } from '../config/db.js';
import { AdminModel } from '../models/adminModel.js';

const DEFAULT_CONFIG = {
  mode: 'real', // 'real' or 'demo'
  demo_jobs_count: 38500,
  demo_visitors_count: 142,
  demo_visitors_min: 120,
  demo_visitors_max: 250,
  demo_use_range: true,
};

/**
 * Helper to get real counts directly from database
 */
async function getRealDatabaseCounts() {
  let realJobs = 0;
  let realVisitors = 0;

  try {
    const jobsRes = await pool.query(
      `SELECT COUNT(*)::int AS count FROM scraped_jobs WHERE status = 'ACTIVE'`
    );
    realJobs = jobsRes.rows[0]?.count || 0;
  } catch (err) {
    console.error('Error fetching real jobs count:', err.message);
  }

  try {
    const visitorsRes = await pool.query(
      `SELECT COUNT(DISTINCT id)::int AS count FROM visitor_pings WHERE last_seen_at >= now() - INTERVAL '15 minutes'`
    );
    realVisitors = visitorsRes.rows[0]?.count || 0;
    // Always show at least 1 visitor (the current user)
    if (realVisitors < 1) realVisitors = 1;
  } catch (err) {
    console.error('Error fetching real visitors count:', err.message);
    realVisitors = 1;
  }

  return { realJobs, realVisitors };
}

/**
 * Public endpoint to fetch Live Jobs & Live Visitors for the top bar
 * GET /api/live-stats
 */
export async function getLiveStats(_req, res) {
  try {
    const config = await AdminModel.getSetting('live_stats_config', DEFAULT_CONFIG);
    const { realJobs, realVisitors } = await getRealDatabaseCounts();

    const isRealMode = config.mode === 'real';

    let displayJobs = realJobs;
    let displayVisitors = realVisitors;

    if (!isRealMode) {
      // Demo Mode
      displayJobs = Number(config.demo_jobs_count) || 38500;

      if (config.demo_use_range) {
        const min = Number(config.demo_visitors_min) || 120;
        const max = Number(config.demo_visitors_max) || 250;
        // Deterministic minute-based oscillation between min and max for realistic live variation
        const minuteSeed = Math.floor(Date.now() / 60000);
        const wave = (Math.sin(minuteSeed * 0.4) + 1) / 2; // 0 to 1
        displayVisitors = Math.round(min + wave * (max - min));
      } else {
        displayVisitors = Number(config.demo_visitors_count) || 142;
      }
    }

    res.json({
      success: true,
      mode: isRealMode ? 'real' : 'demo',
      live_jobs: displayJobs,
      live_jobs_formatted: typeof displayJobs === 'number' ? displayJobs.toLocaleString() : String(displayJobs),
      live_visitors: displayVisitors,
      live_visitors_formatted: typeof displayVisitors === 'number' ? displayVisitors.toLocaleString() : String(displayVisitors),
      updated_at: new Date().toISOString(),
    });
  } catch (err) {
    console.error('getLiveStats error:', err);
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve live stats',
      live_jobs: 17939,
      live_jobs_formatted: '17,939',
      live_visitors: 142,
      live_visitors_formatted: '142',
      mode: 'demo',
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
    const config = await AdminModel.getSetting('live_stats_config', DEFAULT_CONFIG);
    const { realJobs, realVisitors } = await getRealDatabaseCounts();

    res.json({
      success: true,
      config,
      real_preview: {
        jobs: realJobs,
        jobs_formatted: realJobs.toLocaleString(),
        visitors: realVisitors,
        visitors_formatted: realVisitors.toLocaleString(),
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
    const {
      mode,
      demo_jobs_count,
      demo_visitors_count,
      demo_visitors_min,
      demo_visitors_max,
      demo_use_range,
    } = req.body || {};

    const updatedConfig = {
      mode: mode === 'demo' ? 'demo' : 'real',
      demo_jobs_count: Number(demo_jobs_count) || 38500,
      demo_visitors_count: Number(demo_visitors_count) || 142,
      demo_visitors_min: Number(demo_visitors_min) || 120,
      demo_visitors_max: Number(demo_visitors_max) || 250,
      demo_use_range: Boolean(demo_use_range),
      updated_at: new Date().toISOString(),
    };

    // Save permanently in database
    await AdminModel.setSetting('live_stats_config', updatedConfig);

    const { realJobs, realVisitors } = await getRealDatabaseCounts();

    res.json({
      success: true,
      message: 'Live stats bar configuration saved successfully in database!',
      config: updatedConfig,
      real_preview: {
        jobs: realJobs,
        jobs_formatted: realJobs.toLocaleString(),
        visitors: realVisitors,
        visitors_formatted: realVisitors.toLocaleString(),
      },
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}
