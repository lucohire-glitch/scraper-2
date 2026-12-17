import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { pool } from '../config/db.js';
import { buildJobSlug } from '../controllers/seoController.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const INDEXNOW_KEY_PATHS = [
  path.resolve(__dirname, '../../../dist/lucohire-indexnow-key.txt'),
  path.resolve(__dirname, '../../../public/lucohire-indexnow-key.txt'),
];

const BASE_ORIGIN = 'https://lucohire.com';
const GOOGLE_INDEXING_SCOPE = 'https://www.googleapis.com/auth/indexing';
const GOOGLE_WEBMASTERS_SCOPE = 'https://www.googleapis.com/auth/webmasters';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_PUBLISH_URL = 'https://indexing.googleapis.com/v3/urlNotifications:publish';
const INDEXNOW_ENDPOINT = 'https://api.indexnow.org/indexnow';

let _tableReadyPromise = null;
let _googleTokenCache = { accessToken: '', expiresAt: 0 };
let _gscTokenCache = { accessToken: '', expiresAt: 0 };

function base64UrlEncode(input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(String(input), 'utf8');
  return buf
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function getIndexNowKey() {
  const envKey = String(process.env.INDEXNOW_KEY || '').trim();
  if (envKey) return envKey;
  for (const keyPath of INDEXNOW_KEY_PATHS) {
    try {
      if (fs.existsSync(keyPath)) {
        const val = fs.readFileSync(keyPath, 'utf8').trim();
        if (val) return val;
      }
    } catch {}
  }
  return '';
}

function loadGoogleServiceAccount() {
  const keyPath = String(process.env.GOOGLE_INDEXING_KEY_PATH || '').trim();
  if (keyPath && fs.existsSync(keyPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(keyPath, 'utf8'));
      if (parsed?.client_email && parsed?.private_key) return parsed;
    } catch {}
  }

  const rawEnv = String(process.env.GOOGLE_INDEXING_SERVICE_ACCOUNT_JSON || '').trim();
  if (rawEnv) {
    try {
      const jsonText = rawEnv.startsWith('{')
        ? rawEnv
        : Buffer.from(rawEnv, 'base64').toString('utf8');
      const parsed = JSON.parse(jsonText);
      if (parsed?.client_email && parsed?.private_key) return parsed;
    } catch {}
  }
  return null;
}

export function isGoogleIndexingConfigured() {
  return Boolean(loadGoogleServiceAccount());
}

export async function ensureSeoIndexingTable() {
  if (_tableReadyPromise) return _tableReadyPromise;
  _tableReadyPromise = (async () => {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS seo_indexing_log (
        id SERIAL PRIMARY KEY,
        url TEXT NOT NULL,
        provider VARCHAR(32) NOT NULL,
        action VARCHAR(32) DEFAULT 'URL_UPDATED',
        status_code INT,
        ok BOOLEAN DEFAULT false,
        message TEXT,
        created_at TIMESTAMPTZ DEFAULT now()
      );
      CREATE INDEX IF NOT EXISTS idx_seo_indexing_log_provider_created
        ON seo_indexing_log (provider, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_seo_indexing_log_provider_url_created
        ON seo_indexing_log (provider, url, created_at DESC);
    `);
  })().catch((err) => {
    _tableReadyPromise = null;
    throw err;
  });
  return _tableReadyPromise;
}

async function logIndexingEvent({ url, provider, action = 'URL_UPDATED', statusCode = 0, ok = false, message = '' }) {
  try {
    await ensureSeoIndexingTable();
    await pool.query(
      `INSERT INTO seo_indexing_log (url, provider, action, status_code, ok, message)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [String(url || '').slice(0, 1000), provider, action, statusCode || 0, Boolean(ok), String(message || '').slice(0, 500)]
    );
  } catch (err) {
    console.warn('[SEO Indexing Log] Insert skipped:', err.message);
  }
}

export async function submitUrlsToIndexNow(urls = [], action = 'URL_UPDATED') {
  const key = getIndexNowKey();
  const cleanUrls = Array.from(
    new Set(
      (urls || [])
        .map((u) => String(u || '').trim())
        .filter((u) => u.startsWith(`${BASE_ORIGIN}/`))
    )
  );

  if (!key) {
    return { configured: false, submitted: 0, ok: false, message: 'IndexNow key missing' };
  }
  if (cleanUrls.length === 0) {
    return { configured: true, submitted: 0, ok: true, message: 'No valid LucoHire URLs to submit' };
  }

  let totalSubmitted = 0;
  let lastStatus = 200;
  let lastOk = true;
  let lastMessage = 'OK';

  for (let i = 0; i < cleanUrls.length; i += 1000) {
    const chunk = cleanUrls.slice(i, i + 1000);
    try {
      const resp = await fetch(INDEXNOW_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: JSON.stringify({
          host: 'lucohire.com',
          key,
          keyLocation: `${BASE_ORIGIN}/lucohire-indexnow-key.txt`,
          urlList: chunk,
        }),
      });
      lastStatus = resp.status;
      lastOk = resp.status >= 200 && resp.status < 300;
      const bodyText = await resp.text().catch(() => '');
      lastMessage = bodyText ? bodyText.slice(0, 200) : `HTTP ${resp.status}`;
      if (lastOk) totalSubmitted += chunk.length;

      await logIndexingEvent({
        url: `${chunk[0]} (+${Math.max(0, chunk.length - 1)} URLs, total ${chunk.length})`,
        provider: 'indexnow',
        action,
        statusCode: lastStatus,
        ok: lastOk,
        message: lastMessage,
      });
    } catch (err) {
      lastStatus = 0;
      lastOk = false;
      lastMessage = err.message;
      await logIndexingEvent({
        url: `${chunk[0]} (batch ${chunk.length})`,
        provider: 'indexnow',
        action,
        statusCode: 0,
        ok: false,
        message: lastMessage,
      });
    }
  }

  return {
    configured: true,
    submitted: totalSubmitted,
    requested: cleanUrls.length,
    statusCode: lastStatus,
    ok: lastOk,
    message: lastMessage,
  };
}

async function getGoogleScopedAccessToken(sa, scope = GOOGLE_INDEXING_SCOPE, cacheObj = _googleTokenCache) {
  if (cacheObj.accessToken && Date.now() < cacheObj.expiresAt - 60000) {
    return cacheObj.accessToken;
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const payload = base64UrlEncode(
    JSON.stringify({
      iss: sa.client_email,
      scope,
      aud: GOOGLE_TOKEN_URL,
      iat: nowSec,
      exp: nowSec + 3600,
    })
  );
  const signingInput = `${header}.${payload}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(signingInput);
  signer.end();
  const signature = base64UrlEncode(signer.sign(sa.private_key));
  const assertion = `${signingInput}.${signature}`;

  const tokenResp = await fetch(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }).toString(),
  });
  const tokenData = await tokenResp.json().catch(() => ({}));
  if (!tokenResp.ok || !tokenData.access_token) {
    throw new Error(tokenData.error_description || tokenData.error || `OAuth failed (${tokenResp.status})`);
  }

  const expiresInMs = (Number(tokenData.expires_in) || 3600) * 1000;
  cacheObj.accessToken = tokenData.access_token;
  cacheObj.expiresAt = Date.now() + expiresInMs;
  return cacheObj.accessToken;
}

async function getGoogleAccessToken(sa) {
  return getGoogleScopedAccessToken(sa, GOOGLE_INDEXING_SCOPE, _googleTokenCache);
}

export async function submitUrlsToGoogleIndexing(urls = [], type = 'URL_UPDATED') {
  const cleanType = type === 'URL_DELETED' ? 'URL_DELETED' : 'URL_UPDATED';
  const cleanUrls = Array.from(
    new Set(
      (urls || [])
        .map((u) => String(u || '').trim())
        .filter((u) => u.startsWith(`${BASE_ORIGIN}/`))
    )
  );

  const sa = loadGoogleServiceAccount();
  if (!sa) {
    return { configured: false, submitted: 0, skipped: cleanUrls.length, message: 'Google service account not configured' };
  }
  if (cleanUrls.length === 0) {
    return { configured: true, submitted: 0, skipped: 0, message: 'No valid LucoHire URLs to submit' };
  }

  await ensureSeoIndexingTable();
  const dailyLimit = Math.max(1, Number(process.env.GOOGLE_INDEXING_DAILY_LIMIT || 190));

  const quotaRes = await pool.query(
    `SELECT
       COUNT(*) FILTER (WHERE ok = true AND created_at >= CURRENT_DATE)::int AS cnt,
       COUNT(*) FILTER (WHERE status_code = 429 AND created_at >= now() - interval '30 minutes')::int AS recent_429
     FROM seo_indexing_log
     WHERE provider = 'google' AND created_at >= CURRENT_DATE`
  );
  const usedToday = Number(quotaRes.rows[0]?.cnt || 0);
  const recent429 = Number(quotaRes.rows[0]?.recent_429 || 0);
  const remainingQuota = Math.max(0, dailyLimit - usedToday);
  if (remainingQuota === 0 || recent429 > 0) {
    return {
      configured: true,
      submitted: 0,
      skipped: cleanUrls.length,
      quotaUsedToday: usedToday,
      dailyLimit,
      quotaExhausted: true,
      message: recent429 > 0 ? 'Google Indexing quota reached (429 cooldown)' : 'Daily Google Indexing quota reached',
    };
  }

  const recentRes = await pool.query(
    `SELECT DISTINCT url
     FROM seo_indexing_log
     WHERE provider = 'google' AND action = $1 AND ok = true AND created_at >= now() - interval '24 hours'
       AND url = ANY($2::text[])`,
    [cleanType, cleanUrls]
  );
  const alreadyPinged = new Set((recentRes.rows || []).map((r) => r.url));
  const pending = cleanUrls.filter((u) => !alreadyPinged.has(u)).slice(0, remainingQuota);

  if (pending.length === 0) {
    return { configured: true, submitted: 0, skipped: cleanUrls.length, quotaUsedToday: usedToday, dailyLimit, message: 'All URLs already pinged in the last 24h' };
  }

  const accessToken = await getGoogleAccessToken(sa);
  let submitted = 0;
  let failed = 0;
  let lastErrorMsg = '';
  let lastStatusCode = 0;

  for (const url of pending) {
    try {
      const resp = await fetch(GOOGLE_PUBLISH_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ url, type: cleanType }),
      });
      const ok = resp.status >= 200 && resp.status < 300;
      const msg = await resp.text().catch(() => '');
      lastStatusCode = resp.status;
      if (ok) {
        submitted++;
      } else {
        failed++;
        lastErrorMsg = msg ? msg.slice(0, 220) : `HTTP ${resp.status}`;
      }
      await logIndexingEvent({
        url,
        provider: 'google',
        action: cleanType,
        statusCode: resp.status,
        ok,
        message: msg.slice(0, 300),
      });
      if (resp.status === 429 || /quota exceeded|rate limit/i.test(msg)) {
        return {
          configured: true,
          submitted,
          failed,
          skipped: cleanUrls.length - (submitted + failed),
          quotaUsedToday: usedToday + submitted,
          dailyLimit,
          statusCode: 429,
          quotaExhausted: true,
          message: `Google Indexing API quota reached (HTTP 429)`,
        };
      }
    } catch (err) {
      failed++;
      lastErrorMsg = err.message;
      await logIndexingEvent({
        url,
        provider: 'google',
        action: cleanType,
        statusCode: 0,
        ok: false,
        message: err.message,
      });
    }
  }

  return {
    configured: true,
    submitted,
    failed,
    skipped: cleanUrls.length - pending.length,
    quotaUsedToday: usedToday + submitted,
    dailyLimit,
    statusCode: lastStatusCode,
    message: lastErrorMsg || undefined,
  };
}

export async function notifyJobUrlsChanged(urls = [], action = 'URL_UPDATED') {
  const cleanUrls = (urls || []).filter((u) => typeof u === 'string' && u.startsWith(`${BASE_ORIGIN}/`));
  if (cleanUrls.length === 0) return { indexnow: null, google: null };

  const [indexnow, google] = await Promise.all([
    submitUrlsToIndexNow(cleanUrls, action).catch((e) => ({ ok: false, message: e.message })),
    submitUrlsToGoogleIndexing(cleanUrls, action).catch((e) => ({ ok: false, message: e.message })),
  ]);
  return { indexnow, google };
}

export async function getPriorityJobUrlsForIndexing(limit = 500) {
  const safeLimit = Math.max(1, Math.min(2000, parseInt(limit, 10) || 500));
  const { rows } = await pool.query(
    `SELECT id, title, location, company_name
     FROM scraped_jobs
     WHERE status = 'ACTIVE'
       AND is_published = true
       AND LENGTH(COALESCE(description, '')) >= 200
       AND LENGTH(TRIM(COALESCE(title, ''))) >= 4
       AND TRIM(title) !~ '\\.$'
       AND LOWER(TRIM(title)) NOT IN ('careers', 'home', 'login', 'apply', 'apply now', 'about', 'about us', 'contact', 'privacy policy', 'terms', 'learn more', 'read more')
     ORDER BY
       CASE WHEN location ~* '(bangalore|bengaluru|mumbai|hyderabad|pune|delhi|gurugram|gurgaon|noida|chennai|kolkata|ahmedabad|jaipur|kochi|indore|chandigarh|india|remote)' THEN 0 ELSE 1 END,
       CASE WHEN salary IS NOT NULL AND salary <> '' THEN 0 ELSE 1 END,
       id DESC
     LIMIT $1`,
    [safeLimit]
  );
  return (rows || []).map((r) => `${BASE_ORIGIN}/jobs/${encodeURIComponent(buildJobSlug(r))}`);
}

export async function runSeoIndexingPush({ indexNowLimit = 1000, googleLimit = 50 } = {}) {
  const coreUrls = [
    `${BASE_ORIGIN}/`,
    `${BASE_ORIGIN}/jobs`,
    `${BASE_ORIGIN}/resume-check`,
    `${BASE_ORIGIN}/jobs/city/bangalore`,
    `${BASE_ORIGIN}/jobs/city/hyderabad`,
    `${BASE_ORIGIN}/jobs/city/mumbai`,
    `${BASE_ORIGIN}/jobs/city/pune`,
    `${BASE_ORIGIN}/jobs/city/delhi`,
    `${BASE_ORIGIN}/jobs/city/remote`,
    `${BASE_ORIGIN}/jobs/role/software-engineer-in-bangalore`,
    `${BASE_ORIGIN}/jobs/role/frontend-developer-in-bangalore`,
    `${BASE_ORIGIN}/jobs/role/python-developer-in-bangalore`,
    `${BASE_ORIGIN}/jobs/role/data-analyst-in-bangalore`,
  ];

  const priorityJobs = await getPriorityJobUrlsForIndexing(Math.max(indexNowLimit, googleLimit));
  const indexNowUrls = [...coreUrls, ...priorityJobs].slice(0, indexNowLimit);
  const googleUrls = priorityJobs.slice(0, googleLimit);

  const [indexnow, google] = await Promise.all([
    submitUrlsToIndexNow(indexNowUrls, 'URL_UPDATED'),
    submitUrlsToGoogleIndexing(googleUrls, 'URL_UPDATED'),
  ]);

  return {
    success: true,
    indexnow,
    google,
    timestamp: new Date().toISOString(),
  };
}

export async function getSeoIndexingStatus() {
  await ensureSeoIndexingTable();
  const dailyLimit = Math.max(1, Number(process.env.GOOGLE_INDEXING_DAILY_LIMIT || 190));

  const [countsRes, quotaRes, logsRes] = await Promise.all([
    pool.query(`
      SELECT
        COUNT(*) FILTER (WHERE status = 'ACTIVE' AND is_published = true)::int AS active_published,
        COUNT(*) FILTER (WHERE status = 'ACTIVE' AND is_published = true AND LENGTH(COALESCE(description, '')) >= 200)::int AS rich_seo_eligible,
        COUNT(*) FILTER (WHERE status <> 'ACTIVE' OR is_published = false)::int AS non_crawlable_closed
      FROM scraped_jobs
    `),
    pool.query(`
      SELECT COUNT(*)::int AS used_today
      FROM seo_indexing_log
      WHERE provider = 'google' AND ok = true AND created_at >= CURRENT_DATE
    `),
    pool.query(`
      SELECT id, url, provider, action, status_code, ok, message, created_at
      FROM seo_indexing_log
      ORDER BY id DESC
      LIMIT 10
    `),
  ]);

  const usedToday = Number(quotaRes.rows[0]?.used_today || 0);
  return {
    success: true,
    counts: countsRes.rows[0] || { active_published: 0, rich_seo_eligible: 0, non_crawlable_closed: 0 },
    indexNowConfigured: Boolean(getIndexNowKey()),
    googleIndexingConfigured: isGoogleIndexingConfigured(),
    googleQuota: {
      usedToday,
      dailyLimit,
      remainingToday: Math.max(0, dailyLimit - usedToday),
    },
    recentLogs: logsRes.rows || [],
  };
}

export async function fetchGoogleSearchConsoleSitemaps(
  candidateSites = [`${BASE_ORIGIN}/`, 'sc-domain:lucohire.com']
) {
  const sa = loadGoogleServiceAccount();
  if (!sa) {
    return { configured: false, ok: false, error: 'Google Service Account JSON not configured' };
  }

  try {
    const token = await getGoogleScopedAccessToken(sa, GOOGLE_WEBMASTERS_SCOPE, _gscTokenCache);
    for (const siteUrl of candidateSites) {
      const endpoint = `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(siteUrl)}/sitemaps`;
      const resp = await fetch(endpoint, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!resp.ok) continue;

      const data = await resp.json().catch(() => ({}));
      const sitemaps = Array.isArray(data.sitemap) ? data.sitemap : [];
      let submittedCount = 0;
      let indexedCount = 0;
      let errorsCount = 0;
      let lastDownloaded = null;
      let lastSubmitted = null;
      const topErrors = [];
      const gscSitemaps = [];

      for (const sm of sitemaps) {
        errorsCount += Number(sm.errors || 0);
        if (Number(sm.errors || 0) > 0) {
          topErrors.push(`${sm.path || 'sitemap'}: ${sm.errors} error(s)`);
        }
        if (sm.lastDownloaded && (!lastDownloaded || new Date(sm.lastDownloaded) > new Date(lastDownloaded))) {
          lastDownloaded = sm.lastDownloaded;
        }
        if (sm.lastSubmitted && (!lastSubmitted || new Date(sm.lastSubmitted) > new Date(lastSubmitted))) {
          lastSubmitted = sm.lastSubmitted;
        }
        let smSubmitted = 0;
        for (const c of sm.contents || []) {
          submittedCount += Number(c.submitted || 0);
          smSubmitted += Number(c.submitted || 0);
          indexedCount += Number(c.indexed || 0);
        }
        gscSitemaps.push({
          path: sm.path,
          lastSubmitted: sm.lastSubmitted || null,
          lastDownloaded: sm.lastDownloaded || null,
          errors: Number(sm.errors || 0),
          warnings: Number(sm.warnings || 0),
          submitted: smSubmitted,
          isPending: Boolean(sm.isPending),
        });
      }

      let searchActivePages = 0;
      try {
        const endDate = new Date().toISOString().slice(0, 10);
        const startDate = new Date(Date.now() - 28 * 86400 * 1000).toISOString().slice(0, 10);
        const saResp = await fetch(
          `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(siteUrl)}/searchAnalytics/query`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${token}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              startDate,
              endDate,
              dimensions: ['page'],
              rowLimit: 25000,
            }),
          }
        );
        if (saResp.ok) {
          const saData = await saResp.json().catch(() => ({}));
          if (Array.isArray(saData.rows)) {
            searchActivePages = saData.rows.length;
          }
        }
      } catch {}

      const effectiveIndexed =
        indexedCount > 0 ? indexedCount : searchActivePages > 0 ? searchActivePages : null;
      const indexedSource =
        indexedCount > 0 ? 'sitemaps' : searchActivePages > 0 ? 'search_analytics' : 'gsc_crawling';

      return {
        configured: true,
        ok: true,
        siteUrl,
        sitemaps,
        gscSitemaps,
        submittedCount,
        indexedCount: effectiveIndexed,
        searchActivePages,
        indexedSource,
        lastSubmitted,
        lastDownloaded,
        errorsCount,
        topErrors,
      };
    }

    return {
      configured: true,
      ok: false,
      error: `Add ${sa.client_email} as Owner in Search Console (${BASE_ORIGIN}/)`,
    };
  } catch (err) {
    return { configured: true, ok: false, error: err.message };
  }
}

export async function submitSitemapsToGoogleSearchConsole(
  sitemapUrls = [`${BASE_ORIGIN}/sitemap.xml`],
  siteUrl = `${BASE_ORIGIN}/`
) {
  const sa = loadGoogleServiceAccount();
  if (!sa) return { configured: false, ok: false, submitted: [] };

  try {
    const token = await getGoogleScopedAccessToken(sa, GOOGLE_WEBMASTERS_SCOPE, _gscTokenCache);
    const results = [];
    for (const feedUrl of sitemapUrls) {
      try {
        const endpoint = `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(siteUrl)}/sitemaps/${encodeURIComponent(feedUrl)}`;
        const resp = await fetch(endpoint, {
          method: 'PUT',
          headers: { Authorization: `Bearer ${token}` },
        });
        results.push({ url: feedUrl, ok: resp.ok, status: resp.status });
      } catch (e) {
        results.push({ url: feedUrl, ok: false, status: 0, error: e.message });
      }
    }
    return { configured: true, ok: results.some((r) => r.ok), results };
  } catch (err) {
    return { configured: true, ok: false, error: err.message, results: [] };
  }
}

export async function deleteSitemapsFromGoogleSearchConsole(sitemapUrls = [], siteUrl = `${BASE_ORIGIN}/`) {
  const sa = loadGoogleServiceAccount();
  if (!sa) return { configured: false, ok: false, results: [] };

  try {
    const token = await getGoogleScopedAccessToken(sa, GOOGLE_WEBMASTERS_SCOPE, _gscTokenCache);
    const results = [];
    for (const feedUrl of sitemapUrls) {
      try {
        const endpoint = `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(siteUrl)}/sitemaps/${encodeURIComponent(feedUrl)}`;
        const resp = await fetch(endpoint, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${token}` },
        });
        const bodyText = resp.ok ? '' : await resp.text().catch(() => '');
        results.push({ url: feedUrl, ok: resp.ok || resp.status === 404, status: resp.status, error: bodyText.slice(0, 160) });
      } catch (e) {
        results.push({ url: feedUrl, ok: false, status: 0, error: e.message });
      }
    }
    return { configured: true, ok: results.every((r) => r.ok), results };
  } catch (err) {
    return { configured: true, ok: false, error: err.message, results: [] };
  }
}

export async function fetchGoogleSearchConsoleQueries({
  days = 90,
  rowLimit = 2500,
  candidateSites = [`${BASE_ORIGIN}/`, 'sc-domain:lucohire.com'],
} = {}) {
  const sa = loadGoogleServiceAccount();
  if (!sa) {
    return { configured: false, ok: false, error: 'Google Service Account JSON not configured', rows: [] };
  }

  try {
    const token = await getGoogleScopedAccessToken(sa, GOOGLE_WEBMASTERS_SCOPE, _gscTokenCache);
    const safeDays = Math.max(7, Math.min(365, Number(days) || 90));
    const safeLimit = Math.max(50, Math.min(25000, Number(rowLimit) || 2500));
    const endDate = new Date().toISOString().slice(0, 10);
    const startDate = new Date(Date.now() - safeDays * 86400 * 1000).toISOString().slice(0, 10);

    for (const siteUrl of candidateSites) {
      const endpoint = `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(siteUrl)}/searchAnalytics/query`;
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          startDate,
          endDate,
          dimensions: ['query', 'page'],
          rowLimit: safeLimit,
        }),
      });
      if (!resp.ok) continue;

      const data = await resp.json().catch(() => ({}));
      const rawRows = Array.isArray(data.rows) ? data.rows : [];
      const rows = rawRows.map((r) => ({
        query: String(r?.keys?.[0] || '').trim(),
        page: String(r?.keys?.[1] || `${BASE_ORIGIN}/`).trim(),
        clicks: Number(r?.clicks || 0),
        impressions: Number(r?.impressions || 0),
        ctr: Math.round(Number(r?.ctr || 0) * 10000) / 100,
        position: Math.round(Number(r?.position || 0) * 100) / 100,
      })).filter((r) => r.query.length >= 2);

      return {
        configured: true,
        ok: true,
        siteUrl,
        startDate,
        endDate,
        rows,
      };
    }

    return {
      configured: true,
      ok: false,
      error: `Add ${sa.client_email} as Owner in Search Console (${BASE_ORIGIN}/)`,
      rows: [],
    };
  } catch (err) {
    return { configured: true, ok: false, error: err.message, rows: [] };
  }
}
