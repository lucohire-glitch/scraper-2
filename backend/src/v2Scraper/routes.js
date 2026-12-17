import { Router } from 'express';
import { requireAdmin, asyncHandler } from '../middleware/auth.js';
import {
  ingestCompaniesBatch,
  ingestJobsBatch,
  getIngestedSummaryAndItems,
  runLiveDuplicateApplyUrlProof,
  runLiveCompanyNameDedupProof,
} from './store.js';

const router = Router();

function getVpsBaseUrl() {
  return (process.env.SCRAPER_VPS_URL || 'http://127.0.0.1:5050').replace(/\/+$/, '');
}

function getSharedApiKey() {
  return (process.env.V2_SCRAPER_API_KEY || 'lucohire-v2-scraper-shared-secret').trim();
}

function getAllowedScraperIps() {
  const raw = String(process.env.V2_SCRAPER_ALLOWED_IPS || '').trim();
  if (!raw) return null;
  return raw.split(',').map((s) => s.trim()).filter(Boolean);
}

function requireIngestAuth(req, res, next) {
  const providedKey = String(req.headers['x-scraper-key'] || '').trim();
  if (!providedKey || providedKey !== getSharedApiKey()) {
    return res.status(401).json({ success: false, error: 'Invalid X-Scraper-Key' });
  }

  const allowedIps = getAllowedScraperIps();
  if (allowedIps && allowedIps.length > 0) {
    const reqIp = String(req.ip || req.socket?.remoteAddress || '').replace(/^::ffff:/, '');
    if (!allowedIps.includes(reqIp) && reqIp !== '127.0.0.1' && reqIp !== '::1') {
      return res.status(403).json({ success: false, error: `Scraper IP ${reqIp} not in V2_SCRAPER_ALLOWED_IPS` });
    }
  }
  next();
}

async function forwardToScraperVps(path, { method = 'GET', body } = {}) {
  const url = `${getVpsBaseUrl()}${path}`;
  let res;
  try {
    const headers = { 'X-Scraper-Key': getSharedApiKey() };
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }
    res = await fetch(url, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(45000),
    });
  } catch (err) {
    const e = new Error(`Dedicated Scraper VPS (${getVpsBaseUrl()}) unreachable: ${err?.message || 'Connection refused'}`);
    e.statusCode = 502;
    throw e;
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = new Error(data.error || `Scraper VPS returned HTTP ${res.status}`);
    e.statusCode = res.status;
    throw e;
  }
  return data;
}

// ============================================================
// 1. INGEST ENDPOINTS (Called ONLY by Server 2 Scraper VPS)
// ============================================================

router.get('/ingest/health', requireIngestAuth, (_req, res) => {
  const summary = getIngestedSummaryAndItems({ page: 1, limit: 1 });
  res.json({
    ok: true,
    server: 'lucohire-server-1-ingest',
    totalCompanies: summary.totalCompanies,
    totalJobs: summary.totalJobs,
  });
});

router.post('/ingest/companies', requireIngestAuth, asyncHandler(async (req, res) => {
  const companies = Array.isArray(req.body?.companies) ? req.body.companies : [];
  const result = ingestCompaniesBatch(companies);
  res.json({ success: true, ...result });
}));

router.post('/ingest/jobs', requireIngestAuth, asyncHandler(async (req, res) => {
  const jobs = Array.isArray(req.body?.jobs) ? req.body.jobs : [];
  const result = ingestJobsBatch(jobs);
  res.json({ success: true, ...result });
}));

// ============================================================
// 2. ADMIN PROXY ENDPOINTS (LucoHire KVM 2 NEVER scrapes portals;
//    Admin actions are forwarded to Server 2 Scraper VPS)
// ============================================================

router.get('/status', requireAdmin, asyncHandler(async (_req, res) => {
  const ingested = getIngestedSummaryAndItems({ page: 1, limit: 1 });
  let scraperVps = null;
  let scraperError = null;

  try {
    const r = await fetch(`${getVpsBaseUrl()}/health`, { signal: AbortSignal.timeout(5000) });
    if (r.ok) scraperVps = await r.json();
    else scraperError = `HTTP ${r.status}`;
  } catch (err) {
    scraperError = err?.message || 'Unreachable';
  }

  res.json({
    success: true,
    server1: {
      role: 'LucoHire Main Server (Displays Jobs Only — 0 External Scraping Requests)',
      domain: process.env.LUCOHIRE_SERVER_DOMAIN || 'lucohire.com',
      ip: process.env.LUCOHIRE_SERVER_IP || '2.25.163.175',
      ingestedCompanies: ingested.totalCompanies,
      ingestedJobs: ingested.totalJobs,
      totalJobDuplicatesSkipped: ingested.totalJobDuplicatesSkipped,
      lastCompanySyncAt: ingested.lastCompanySyncAt,
      lastJobSyncAt: ingested.lastJobSyncAt,
    },
    server2: {
      configuredUrl: getVpsBaseUrl(),
      connected: Boolean(scraperVps?.ok),
      error: scraperError,
      health: scraperVps,
    },
  });
}));

router.get('/portals', requireAdmin, asyncHandler(async (_req, res) => {
  res.json(await forwardToScraperVps('/api/portals'));
}));

router.post('/portals', requireAdmin, asyncHandler(async (req, res) => {
  res.status(201).json(await forwardToScraperVps('/api/portals', { method: 'POST', body: req.body }));
}));

router.put('/portals/:id', requireAdmin, asyncHandler(async (req, res) => {
  res.json(await forwardToScraperVps(`/api/portals/${req.params.id}`, { method: 'PUT', body: req.body }));
}));

router.delete('/portals/:id', requireAdmin, asyncHandler(async (req, res) => {
  res.json(await forwardToScraperVps(`/api/portals/${req.params.id}`, { method: 'DELETE' }));
}));

router.post('/portals/test', requireAdmin, asyncHandler(async (req, res) => {
  res.json(await forwardToScraperVps('/api/test-portal', { method: 'POST', body: req.body }));
}));

router.post('/portals/:id/run-stage1', requireAdmin, asyncHandler(async (req, res) => {
  res.json(await forwardToScraperVps(`/api/portals/${req.params.id}/run-stage1`, { method: 'POST', body: req.body || {} }));
}));

router.post('/stage1/run-all', requireAdmin, asyncHandler(async (req, res) => {
  res.json(await forwardToScraperVps('/api/stage1/run-all', { method: 'POST', body: req.body || {} }));
}));

router.get('/companies', requireAdmin, asyncHandler(async (req, res) => {
  const qs = new URLSearchParams();
  if (req.query.page) qs.set('page', String(req.query.page));
  if (req.query.limit) qs.set('limit', String(req.query.limit));
  if (req.query.search) qs.set('search', String(req.query.search));
  if (req.query.portalId) qs.set('portalId', String(req.query.portalId));
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  res.json(await forwardToScraperVps(`/api/companies${suffix}`));
}));

router.post('/companies', requireAdmin, asyncHandler(async (req, res) => {
  res.status(201).json(await forwardToScraperVps('/api/companies', { method: 'POST', body: req.body || {} }));
}));

router.post('/companies/enrich-websites', requireAdmin, asyncHandler(async (req, res) => {
  res.json(await forwardToScraperVps('/api/companies/enrich-websites', { method: 'POST', body: req.body || {} }));
}));

router.get('/jobs', requireAdmin, asyncHandler(async (req, res) => {
  const qs = new URLSearchParams();
  if (req.query.page) qs.set('page', String(req.query.page));
  if (req.query.limit) qs.set('limit', String(req.query.limit));
  if (req.query.search) qs.set('search', String(req.query.search));
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  res.json(await forwardToScraperVps(`/api/jobs${suffix}`));
}));

router.get('/runs', requireAdmin, asyncHandler(async (_req, res) => {
  res.json(await forwardToScraperVps('/api/runs'));
}));

router.get('/settings', requireAdmin, asyncHandler(async (_req, res) => {
  res.json(await forwardToScraperVps('/api/settings'));
}));

router.put('/settings', requireAdmin, asyncHandler(async (req, res) => {
  res.json(await forwardToScraperVps('/api/settings', { method: 'PUT', body: req.body }));
}));

router.post('/stage2/run', requireAdmin, asyncHandler(async (req, res) => {
  res.json(await forwardToScraperVps('/api/stage2/run', { method: 'POST', body: req.body || {} }));
}));

router.post('/sync-to-lucohire', requireAdmin, asyncHandler(async (_req, res) => {
  res.json(await forwardToScraperVps('/api/sync-to-lucohire', { method: 'POST', body: {} }));
}));

router.post('/test-dedup', requireAdmin, asyncHandler(async (_req, res) => {
  res.json(runLiveDuplicateApplyUrlProof());
}));

router.post('/test-company-dedup', requireAdmin, asyncHandler(async (_req, res) => {
  res.json(runLiveCompanyNameDedupProof());
}));

// Managed College Directories + Student Dedup Proof proxy routes
router.get('/college-directories', requireAdmin, asyncHandler(async (_req, res) => {
  res.json(await forwardToScraperVps('/api/college-directories'));
}));

router.post('/college-directories', requireAdmin, asyncHandler(async (req, res) => {
  res.status(201).json(await forwardToScraperVps('/api/college-directories', { method: 'POST', body: req.body || {} }));
}));

router.post('/college-directories/:id/run', requireAdmin, asyncHandler(async (req, res) => {
  res.json(await forwardToScraperVps(`/api/college-directories/${req.params.id}/run`, { method: 'POST', body: {} }));
}));

router.delete('/college-directories/:id', requireAdmin, asyncHandler(async (req, res) => {
  res.json(await forwardToScraperVps(`/api/college-directories/${req.params.id}`, { method: 'DELETE' }));
}));

router.post('/college-students/test-dedup', requireAdmin, asyncHandler(async (_req, res) => {
  res.json(await forwardToScraperVps('/api/college-students/test-dedup', { method: 'POST', body: {} }));
}));

// College Public Student Directory Scraper proxy routes (0 outbound calls from Server 1)
router.post('/college-students/scrape', requireAdmin, asyncHandler(async (req, res) => {
  res.json(await forwardToScraperVps('/api/college-students/scrape', { method: 'POST', body: req.body || {} }));
}));

router.get('/college-students', requireAdmin, asyncHandler(async (req, res) => {
  const qs = new URLSearchParams();
  if (req.query.page) qs.set('page', String(req.query.page));
  if (req.query.limit) qs.set('limit', String(req.query.limit));
  if (req.query.search) qs.set('search', String(req.query.search));
  if (req.query.college) qs.set('college', String(req.query.college));
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  res.json(await forwardToScraperVps(`/api/college-students${suffix}`));
}));

router.delete('/college-students', requireAdmin, asyncHandler(async (req, res) => {
  const qs = new URLSearchParams();
  if (req.query.college) qs.set('college', String(req.query.college));
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  res.json(await forwardToScraperVps(`/api/college-students${suffix}`, { method: 'DELETE' }));
}));

router.get('/ingested', requireAdmin, asyncHandler(async (req, res) => {
  const page = Number(req.query.page || 1);
  const limit = Number(req.query.limit || 50);
  const companiesPage = req.query.companiesPage ? Number(req.query.companiesPage) : undefined;
  const companiesLimit = req.query.companiesLimit ? Number(req.query.companiesLimit) : undefined;
  const jobsPage = req.query.jobsPage ? Number(req.query.jobsPage) : undefined;
  const jobsLimit = req.query.jobsLimit ? Number(req.query.jobsLimit) : undefined;
  res.json({
    success: true,
    ...getIngestedSummaryAndItems({ page, limit, companiesPage, companiesLimit, jobsPage, jobsLimit }),
  });
}));

router.use((err, _req, res, _next) => {
  const status = err?.statusCode || 500;
  res.status(status).json({ success: false, error: err?.message || 'V2 Scraper bridge error' });
});

export default router;
