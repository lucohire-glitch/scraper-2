import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { EventEmitter } from 'events';
import { get, list, put } from '@vercel/blob';

const SQLITE_TMP_PATH = '/tmp/scraper_v2.sqlite';
const STORE_TMP_PATH = '/tmp/ingested_store.json';
const BLOB_SQLITE_KEY = 'v2/scraper_v2.sqlite';
const BLOB_STORE_KEY = 'v2/ingested_store.json';
const SHARED_SCRAPER_KEY = (process.env.SCRAPER_API_KEY || 'lucohire-v2-scraper-shared-secret').trim();

// Configure runtime env BEFORE loading scraper-vps-service or v2Scraper store
process.env.V2_SERVERLESS = 'true';
process.env.DB_DRIVER = 'sqlite';
process.env.SQLITE_PATH = SQLITE_TMP_PATH;
process.env.V2_INGEST_STORE_PATH = STORE_TMP_PATH;
process.env.SCRAPER_API_KEY = SHARED_SCRAPER_KEY;

const ADMIN_AUTH_CACHE = new Map();
let lastSqliteUploadedMs = 0;
let lastStoreUploadedMs = 0;
let runtimePromise = null;
let hydrationPromise = null;

async function getRuntime() {
  if (!runtimePromise) {
    runtimePromise = (async () => {
      const [serverMod, dbMod, storeMod] = await Promise.all([
        import('../scraper-vps-service/src/server.js'),
        import('../scraper-vps-service/src/db.js'),
        import('../backend/src/v2Scraper/store.js'),
      ]);
      return {
        scraperApp: serverMod.app,
        db: dbMod,
        store: storeMod,
      };
    })();
  }
  return runtimePromise;
}

async function readStreamToBuffer(stream) {
  const chunks = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

async function doHydrateFromBlob(dbMod) {
  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    if (!dbMod.isDbInitialized()) {
      await dbMod.initDb();
    }
    return;
  }

  let sqliteBlobMeta = null;
  let storeBlobMeta = null;
  try {
    const listed = await list({ prefix: 'v2/' });
    for (const item of listed.blobs || []) {
      if (item.pathname === BLOB_SQLITE_KEY) sqliteBlobMeta = item;
      if (item.pathname === BLOB_STORE_KEY) storeBlobMeta = item;
    }
  } catch (err) {
    console.warn('[V2 Vercel] Blob list warning:', err?.message || err);
  }

  const sqliteBlobMs = sqliteBlobMeta?.uploadedAt ? new Date(sqliteBlobMeta.uploadedAt).getTime() : 0;
  const needSqliteDownload =
    sqliteBlobMeta && (!fs.existsSync(SQLITE_TMP_PATH) || sqliteBlobMs > lastSqliteUploadedMs + 2000);

  if (needSqliteDownload) {
    dbMod.resetSqliteConnection();
    for (const suffix of ['', '-wal', '-shm']) {
      try {
        if (fs.existsSync(`${SQLITE_TMP_PATH}${suffix}`)) {
          fs.unlinkSync(`${SQLITE_TMP_PATH}${suffix}`);
        }
      } catch {}
    }
    const blobRes = await get(BLOB_SQLITE_KEY, { access: 'private' });
    if (blobRes?.statusCode === 200 && blobRes.stream) {
      const buf = await readStreamToBuffer(blobRes.stream);
      fs.writeFileSync(SQLITE_TMP_PATH, buf);
      lastSqliteUploadedMs = sqliteBlobMs;
    }
  }

  const storeBlobMs = storeBlobMeta?.uploadedAt ? new Date(storeBlobMeta.uploadedAt).getTime() : 0;
  const needStoreDownload =
    storeBlobMeta && (!fs.existsSync(STORE_TMP_PATH) || storeBlobMs > lastStoreUploadedMs + 2000);

  if (needStoreDownload) {
    const blobRes = await get(BLOB_STORE_KEY, { access: 'private' });
    if (blobRes?.statusCode === 200 && blobRes.stream) {
      const buf = await readStreamToBuffer(blobRes.stream);
      fs.writeFileSync(STORE_TMP_PATH, buf);
      lastStoreUploadedMs = storeBlobMs;
    }
  }

  if (!dbMod.isDbInitialized()) {
    await dbMod.initDb();
  }
}

async function hydrateFromBlob(dbMod) {
  if (!hydrationPromise) {
    hydrationPromise = doHydrateFromBlob(dbMod).finally(() => {
      hydrationPromise = null;
    });
  }
  return hydrationPromise;
}

async function persistToBlob(dbMod, { dbChanged = false, storeChanged = false } = {}) {
  if (!process.env.BLOB_READ_WRITE_TOKEN) return;

  if (dbChanged) {
    dbMod.checkpointSqlite();
    if (fs.existsSync(SQLITE_TMP_PATH)) {
      const buf = fs.readFileSync(SQLITE_TMP_PATH);
      const uploaded = await put(BLOB_SQLITE_KEY, buf, {
        access: 'private',
        addRandomSuffix: false,
        allowOverwrite: true,
        contentType: 'application/octet-stream',
      });
      lastSqliteUploadedMs = uploaded?.uploadedAt ? new Date(uploaded.uploadedAt).getTime() : Date.now() + 2000;
    }
  }

  if (storeChanged && fs.existsSync(STORE_TMP_PATH)) {
    const buf = fs.readFileSync(STORE_TMP_PATH);
    const uploaded = await put(BLOB_STORE_KEY, buf, {
      access: 'private',
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: 'application/json',
    });
    lastStoreUploadedMs = uploaded?.uploadedAt ? new Date(uploaded.uploadedAt).getTime() : Date.now() + 2000;
  }
}

async function verifyAdminBearer(req) {
  const authHeader = String(req.headers?.authorization || '');
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    return { ok: false, status: 401, error: 'Not authenticated.' };
  }

  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const cached = ADMIN_AUTH_CACHE.get(tokenHash);
  if (cached && cached.expiresAt > Date.now()) {
    return { ok: true, admin: cached.admin };
  }

  const endpoints = [
    process.env.LUCOHIRE_AUTH_BASE_URL ? `${process.env.LUCOHIRE_AUTH_BASE_URL.replace(/\/+$/, '')}/api/admin/me` : '',
    'https://lucohire.onrender.com/api/admin/me',
    'https://lucohire.com/api/admin/me',
  ].filter(Boolean);

  for (const url of endpoints) {
    try {
      const r = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(7000),
      });
      if (r.ok) {
        const data = await r.json().catch(() => ({}));
        if (data?.admin || data?.role === 'admin' || data?.email) {
          ADMIN_AUTH_CACHE.set(tokenHash, {
            admin: data.admin || data,
            expiresAt: Date.now() + 5 * 60 * 1000,
          });
          return { ok: true, admin: data.admin || data };
        }
      } else if (r.status === 401 || r.status === 403) {
        return { ok: false, status: r.status, error: 'Invalid or expired admin session.' };
      }
    } catch {
      // Try next upstream auth server
    }
  }

  return { ok: false, status: 401, error: 'Unable to verify admin session.' };
}

async function syncCompaniesInProcess(dbMod, storeMod) {
  const companies = await dbMod.queryAll(
    `SELECT company_name, normalized_name, website, normalized_domain, city, category, source_portal_name
     FROM v2_company_master
     ORDER BY id ASC`
  );
  const payload = companies.map((c) => ({
    company_name: c.company_name,
    website: c.website || '',
    city: c.city || '',
    category: c.category || '',
    source_portal_name: c.source_portal_name || '',
  }));

  const ingestRes = storeMod.ingestCompaniesBatch(payload);

  // Reconcile updated/cleared websites into ingested_store.json cleanly
  if (fs.existsSync(STORE_TMP_PATH)) {
    try {
      const raw = JSON.parse(fs.readFileSync(STORE_TMP_PATH, 'utf8'));
      const byNorm = new Map(companies.map((c) => [c.normalized_name, c]));
      let touched = false;
      for (const item of raw.companies || []) {
        const match = byNorm.get(item.normalized_name);
        if (match && (item.website || '') !== (match.website || '')) {
          item.website = match.website || '';
          item.normalized_domain = match.normalized_domain || '';
          touched = true;
        }
      }
      if (touched) {
        const tmp = `${STORE_TMP_PATH}.sync`;
        fs.writeFileSync(tmp, JSON.stringify(raw, null, 2), 'utf8');
        fs.renameSync(tmp, STORE_TMP_PATH);
      }
    } catch {}
  }

  return {
    ok: true,
    ingestUrl: 'https://scraper-2-sandy.vercel.app/api/v2-scraper/ingest',
    companiesSent: payload.length,
    jobsSent: 0,
    companyIngest: ingestRes,
    jobIngest: { accepted: 0, duplicatesSkipped: 0, totalJobs: 0 },
  };
}

function dispatchToScraperApp(scraperApp, req, targetUrl) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    const headersMap = new Map();
    const mockRes = new EventEmitter();
    mockRes.statusCode = 200;
    mockRes.locals = {};
    mockRes.headersSent = false;

    mockRes.status = (code) => {
      mockRes.statusCode = code;
      return mockRes;
    };
    mockRes.setHeader = (name, value) => {
      headersMap.set(String(name).toLowerCase(), value);
      return mockRes;
    };
    mockRes.getHeader = (name) => headersMap.get(String(name).toLowerCase());
    mockRes.removeHeader = (name) => {
      headersMap.delete(String(name).toLowerCase());
    };
    mockRes.writeHead = (code, hdrs) => {
      if (code) mockRes.statusCode = code;
      if (hdrs && typeof hdrs === 'object') {
        for (const [k, v] of Object.entries(hdrs)) {
          headersMap.set(k.toLowerCase(), v);
        }
      }
      mockRes.headersSent = true;
      return mockRes;
    };
    mockRes.write = (chunk) => {
      if (chunk !== undefined && chunk !== null) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
      }
      return true;
    };
    mockRes.end = (chunk) => {
      if (chunk !== undefined && chunk !== null) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
      }
      mockRes.headersSent = true;
      resolve({
        statusCode: mockRes.statusCode,
        headers: Object.fromEntries(headersMap.entries()),
        body: Buffer.concat(chunks),
      });
    };

    // Express compatibility helpers
    mockRes.set = (field, val) => {
      if (typeof field === 'string') {
        mockRes.setHeader(field, val);
      } else if (field && typeof field === 'object') {
        for (const [k, v] of Object.entries(field)) mockRes.setHeader(k, v);
      }
      return mockRes;
    };
    mockRes.header = mockRes.set;
    mockRes.type = (t) => mockRes.setHeader('content-type', t);
    mockRes.json = (payload) => {
      if (!headersMap.has('content-type')) {
        mockRes.setHeader('content-type', 'application/json; charset=utf-8');
      }
      mockRes.end(JSON.stringify(payload));
      return mockRes;
    };
    mockRes.send = (body) => {
      if (body === undefined || body === null) {
        mockRes.end();
      } else if (typeof body === 'object' && !Buffer.isBuffer(body)) {
        mockRes.json(body);
      } else {
        if (!headersMap.has('content-type')) {
          mockRes.setHeader('content-type', 'text/plain; charset=utf-8');
        }
        mockRes.end(body);
      }
      return mockRes;
    };

    req.url = targetUrl;
    req.originalUrl = targetUrl;
    req.headers['x-scraper-key'] = SHARED_SCRAPER_KEY;
    if (req.body !== undefined) {
      req._body = true;
    }

    try {
      scraperApp(req, mockRes, (err) => {
        if (err) return reject(err);
        mockRes.statusCode = 404;
        mockRes.json({ success: false, error: `Route not found: ${targetUrl}` });
      });
    } catch (err) {
      reject(err);
    }
  });
}

function parseCleanSubpath(req) {
  const host = req.headers?.host || 'scraper-2-sandy.vercel.app';
  const urlObj = new URL(req.url || '/', `https://${host}`);
  const v2PathParam = urlObj.searchParams.get('__v2path') || '';
  urlObj.searchParams.delete('__v2path');

  let rawPath = v2PathParam;
  if (!rawPath) {
    rawPath = urlObj.pathname.replace(/^\/api\/v2-scraper\/?/i, '');
  }
  const cleanPath = `/${rawPath.replace(/^\/+/, '')}`.replace(/\/+$/, '') || '/';
  const qs = urlObj.searchParams.toString();
  return {
    subPath: cleanPath,
    query: Object.fromEntries(urlObj.searchParams.entries()),
    queryString: qs ? `?${qs}` : '',
  };
}

export default async function handler(req, res) {
  try {
    const { subPath, query, queryString } = parseCleanSubpath(req);

    // Public health probe if hit directly without /admin
    if (req.method === 'GET' && subPath === '/health') {
      const { db } = await getRuntime();
      await hydrateFromBlob(db);
      const portalsRow = await db.queryOne(`SELECT COUNT(*) AS cnt FROM v2_portals`);
      const companiesRow = await db.queryOne(`SELECT COUNT(*) AS cnt FROM v2_company_master`);
      return res.status(200).json({
        ok: true,
        service: 'lucohire-scraper-vps-vercel',
        dbDriver: 'sqlite (Vercel Blob)',
        counts: {
          portals: Number(portalsRow?.cnt || 0),
          companies: Number(companiesRow?.cnt || 0),
          jobs: 0,
        },
      });
    }

    // Strict Admin Auth required for all dashboard & college-student endpoints
    const auth = await verifyAdminBearer(req);
    if (!auth.ok) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const { scraperApp, db, store } = await getRuntime();
    await hydrateFromBlob(db);

    if (req.method === 'GET' && subPath === '/status') {
      const portalsRow = await db.queryOne(`SELECT COUNT(*) AS cnt FROM v2_portals`);
      const companiesRow = await db.queryOne(`SELECT COUNT(*) AS cnt FROM v2_company_master`);
      const ingested = store.getIngestedSummaryAndItems({ page: 1, limit: 1 });

      return res.status(200).json({
        success: true,
        server1: {
          role: 'LucoHire Main Server (Vercel + Private Blob — 0 Outbound Scraping Requests)',
          domain: 'scraper-2-sandy.vercel.app',
          ip: 'Vercel Edge / Fluid Compute',
          ingestedCompanies: ingested.totalCompanies,
          ingestedJobs: 0,
          totalJobDuplicatesSkipped: 0,
          lastCompanySyncAt: ingested.lastCompanySyncAt,
          lastJobSyncAt: null,
        },
        server2: {
          configuredUrl: 'https://scraper-2-sandy.vercel.app (Vercel Function + Blob)',
          connected: true,
          error: null,
          health: {
            ok: true,
            service: 'lucohire-scraper-vps',
            dbDriver: 'sqlite (Vercel Blob)',
            port: 443,
            rateLimitMs: 5000,
            stage2Enabled: false,
            scraperServerDomain: 'scraper-2-sandy.vercel.app',
            scraperServerIp: 'Vercel Fluid Compute',
            counts: {
              portals: Number(portalsRow?.cnt || 0),
              companies: Number(companiesRow?.cnt || 0),
              jobs: 0,
            },
          },
        },
      });
    }

    if (req.method === 'GET' && subPath === '/ingested') {
      const summary = store.getIngestedSummaryAndItems({
        page: Number(query.page || 1),
        limit: Number(query.limit || 50),
        companiesPage: query.companiesPage ? Number(query.companiesPage) : undefined,
        companiesLimit: query.companiesLimit ? Number(query.companiesLimit) : undefined,
        jobsPage: 1,
        jobsLimit: 1,
      });
      return res.status(200).json({ success: true, ...summary });
    }

    if (req.method === 'POST' && subPath === '/test-company-dedup') {
      const result = store.runLiveCompanyNameDedupProof();
      await persistToBlob(db, { storeChanged: true });
      return res.status(200).json(result);
    }

    if (req.method === 'POST' && subPath === '/sync-to-lucohire') {
      const syncResult = await syncCompaniesInProcess(db, store);
      await persistToBlob(db, { storeChanged: true });
      return res.status(200).json(syncResult);
    }

    // Forward all Server-2 routes in-process into scraper-vps-service Express app
    let mappedApiPath = `/api${subPath}`;
    if (subPath === '/portals/test') {
      mappedApiPath = '/api/test-portal';
    }

    const upstreamRes = await dispatchToScraperApp(scraperApp, req, `${mappedApiPath}${queryString}`);

    const methodUpper = String(req.method || 'GET').toUpperCase();
    const isReadOnlyPost =
      subPath === '/portals/test' ||
      subPath === '/test-portal' ||
      subPath === '/college-students/test-dedup';
    const isMutation = !['GET', 'HEAD', 'OPTIONS'].includes(methodUpper) && !isReadOnlyPost;

    if (isMutation && upstreamRes.statusCode >= 200 && upstreamRes.statusCode < 400) {
      let storeChanged = false;
      const affectsCompanies =
        subPath === '/companies' ||
        subPath === '/companies/enrich-websites' ||
        subPath === '/stage1/run-all' ||
        /^\/portals\/\d+\/run-stage1$/.test(subPath);
      if (affectsCompanies) {
        await syncCompaniesInProcess(db, store).catch(() => null);
        storeChanged = true;
      }
      await persistToBlob(db, { dbChanged: true, storeChanged });
    }

    for (const [k, v] of Object.entries(upstreamRes.headers)) {
      if (k === 'content-length' || k === 'transfer-encoding') continue;
      res.setHeader(k, v);
    }
    res.statusCode = upstreamRes.statusCode;
    return res.end(upstreamRes.body);
  } catch (err) {
    console.error('[V2 Vercel Function Error]:', err);
    return res.status(err?.statusCode || 500).json({
      success: false,
      error: err?.message || 'Vercel V2 Scraper function error',
    });
  }
}
