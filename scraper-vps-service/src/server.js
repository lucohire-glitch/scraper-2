import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import express from 'express';
import cors from 'cors';
import { initDb, getDbDriver, queryAll, queryOne, execute, getAllSettings, setSetting } from './db.js';
import { getRateLimitMs } from './compliance.js';
import { cleanText, normalizeCompanyName, normalizeDomain, slugify, toOriginWebsite } from './normalizers.js';
import { resolveCompanyWebsite } from './websiteResolver.js';
import { testPortalExtraction, runStage1ForPortal, runStage1ForPortals, enrichMissingCompanyWebsites } from './stage1Extractor.js';
import { runStage2ForApprovedCompanies } from './stage2Extractor.js';
import { scrapeCollegePublicStudents, runLiveStudentDedupProof } from './collegeStudentExtractor.js';
import { pushCleanDataToLucohire } from './lucohireClient.js';
import { startScheduler } from './scheduler.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const PORT = Number(process.env.PORT || 5050);
const API_KEY = (process.env.SCRAPER_API_KEY || 'lucohire-v2-scraper-shared-secret').trim();

const app = express();
app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: '5mb' }));

function requireScraperKey(req, res, next) {
  const provided = String(req.headers['x-scraper-key'] || '').trim();
  if (!provided || provided !== API_KEY) {
    return res.status(401).json({ success: false, error: 'Unauthorized: invalid X-Scraper-Key' });
  }
  next();
}

const asyncWrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

app.get('/health', asyncWrap(async (_req, res) => {
  const portalsRow = await queryOne(`SELECT COUNT(*) AS cnt FROM v2_portals`);
  const companiesRow = await queryOne(`SELECT COUNT(*) AS cnt FROM v2_company_master`);
  const jobsRow = await queryOne(`SELECT COUNT(*) AS cnt FROM v2_stage2_jobs`);
  const settings = await getAllSettings();
  res.json({
    ok: true,
    service: 'lucohire-scraper-vps',
    dbDriver: getDbDriver(),
    port: PORT,
    rateLimitMs: getRateLimitMs(),
    stage2Enabled: settings.stage2_enabled === 'true',
    scraperServerDomain: settings.scraper_server_domain || process.env.SCRAPER_SERVER_DOMAIN || 'localhost:5050',
    scraperServerIp: settings.scraper_server_ip || process.env.SCRAPER_SERVER_IP || '127.0.0.1',
    counts: {
      portals: Number(portalsRow?.cnt || 0),
      companies: Number(companiesRow?.cnt || 0),
      jobs: Number(jobsRow?.cnt || 0),
    },
  });
}));

app.use('/api', requireScraperKey);

// Portals list + per-portal counts
app.get('/api/portals', asyncWrap(async (_req, res) => {
  const portals = await queryAll(`SELECT * FROM v2_portals ORDER BY priority_order ASC, id ASC`);
  const counts = await queryAll(`SELECT source_portal_id, COUNT(*) AS cnt FROM v2_company_master GROUP BY source_portal_id`);
  const countMap = new Map(counts.map((c) => [Number(c.source_portal_id), Number(c.cnt)]));

  const formatted = portals.map((p) => {
    let cfg = {};
    try { cfg = JSON.parse(p.extract_config || '{}'); } catch {}
    return {
      ...p,
      is_enabled: Boolean(p.is_enabled),
      is_builtin: Boolean(p.is_builtin),
      extract_config: cfg,
      companies_found_count: countMap.get(Number(p.id)) ?? Number(p.companies_found_count || 0),
    };
  });

  res.json({ success: true, portals: formatted });
}));

// Add New Portal (No-code)
app.post('/api/portals', asyncWrap(async (req, res) => {
  const { name, url, group_name = 'Custom', frequency = 'MONTHLY', extract_mode = 'html_css', extract_config = {}, is_enabled = true } = req.body || {};
  if (!name || !url) {
    return res.status(400).json({ success: false, error: 'Portal name and URL are required' });
  }
  const cleanFreq = ['DAILY', 'WEEKLY', 'MONTHLY'].includes(String(frequency).toUpperCase())
    ? String(frequency).toUpperCase()
    : 'MONTHLY';
  const baseSlug = slugify(name);
  const existing = await queryOne(`SELECT id FROM v2_portals WHERE slug = ?`, [baseSlug]);
  const finalSlug = existing ? `${baseSlug}-${Date.now().toString().slice(-4)}` : baseSlug;

  const maxOrderRow = await queryOne(`SELECT MAX(priority_order) AS mx FROM v2_portals`);
  const nextOrder = Number(maxOrderRow?.mx || 15) + 1;
  const nowIso = new Date().toISOString();

  const ins = await execute(
    `INSERT INTO v2_portals (priority_order, group_name, name, slug, url, is_enabled, frequency, extract_mode, extract_config, is_builtin, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
    [
      nextOrder,
      String(group_name || 'Custom').trim(),
      String(name).trim(),
      finalSlug,
      String(url).trim(),
      is_enabled ? 1 : 0,
      cleanFreq,
      String(extract_mode || 'html_css'),
      JSON.stringify(extract_config || {}),
      nowIso,
      nowIso,
    ]
  );

  const created = await queryOne(`SELECT * FROM v2_portals WHERE id = ?`, [ins.lastInsertId]) ||
    await queryOne(`SELECT * FROM v2_portals WHERE slug = ?`, [finalSlug]);
  res.status(201).json({ success: true, portal: created });
}));

// Update Portal (ON/OFF, Daily/Weekly/Monthly, URL, Extract Config)
app.put('/api/portals/:id', asyncWrap(async (req, res) => {
  const id = Number(req.params.id);
  const portal = await queryOne(`SELECT * FROM v2_portals WHERE id = ?`, [id]);
  if (!portal) return res.status(404).json({ success: false, error: 'Portal not found' });

  const body = req.body || {};
  const nextName = body.name !== undefined ? String(body.name).trim() : portal.name;
  const nextUrl = body.url !== undefined ? String(body.url).trim() : portal.url;
  const nextGroup = body.group_name !== undefined ? String(body.group_name).trim() : portal.group_name;
  const nextEnabled = body.is_enabled !== undefined ? (body.is_enabled ? 1 : 0) : portal.is_enabled;
  const nextFreq = body.frequency !== undefined && ['DAILY', 'WEEKLY', 'MONTHLY'].includes(String(body.frequency).toUpperCase())
    ? String(body.frequency).toUpperCase()
    : portal.frequency;
  const nextMode = body.extract_mode !== undefined ? String(body.extract_mode) : portal.extract_mode;
  const nextCfg = body.extract_config !== undefined
    ? JSON.stringify(body.extract_config || {})
    : portal.extract_config;

  await execute(
    `UPDATE v2_portals SET name = ?, url = ?, group_name = ?, is_enabled = ?, frequency = ?, extract_mode = ?, extract_config = ?, updated_at = ? WHERE id = ?`,
    [nextName, nextUrl, nextGroup, nextEnabled, nextFreq, nextMode, nextCfg, new Date().toISOString(), id]
  );

  const updated = await queryOne(`SELECT * FROM v2_portals WHERE id = ?`, [id]);
  res.json({ success: true, portal: updated });
}));

// Delete custom portal (built-in 15 cannot be deleted, only toggled OFF)
app.delete('/api/portals/:id', asyncWrap(async (req, res) => {
  const id = Number(req.params.id);
  const portal = await queryOne(`SELECT * FROM v2_portals WHERE id = ?`, [id]);
  if (!portal) return res.status(404).json({ success: false, error: 'Portal not found' });
  if (portal.is_builtin) {
    return res.status(400).json({ success: false, error: 'Built-in 15 portals cannot be deleted; use ON/OFF toggle instead.' });
  }
  await execute(`DELETE FROM v2_portals WHERE id = ?`, [id]);
  res.json({ success: true });
}));

// Live Test Button -> 5 sample results without saving
app.post('/api/test-portal', asyncWrap(async (req, res) => {
  const { portalId, name, url, group_name, extract_mode, extract_config } = req.body || {};
  let targetConfig;
  if (portalId) {
    const portal = await queryOne(`SELECT * FROM v2_portals WHERE id = ?`, [Number(portalId)]);
    if (!portal) return res.status(404).json({ success: false, error: 'Portal not found' });
    targetConfig = {
      ...portal,
      url: url || portal.url,
      group_name: group_name || portal.group_name,
      extract_mode: extract_mode || portal.extract_mode,
      extract_config: extract_config || portal.extract_config,
    };
  } else {
    if (!url) return res.status(400).json({ success: false, error: 'URL is required to test portal' });
    targetConfig = {
      name: name || 'Test Portal',
      url,
      group_name: group_name || 'Custom',
      extract_mode: extract_mode || 'html_css',
      extract_config: extract_config || {},
    };
  }

  const result = await testPortalExtraction(targetConfig, 5);
  res.json({ success: true, ...result });
}));

// Run Stage 1 for one portal
app.post('/api/portals/:id/run-stage1', asyncWrap(async (req, res) => {
  const result = await runStage1ForPortal(Number(req.params.id));
  res.json({ success: true, result });
}));

// Run Stage 1 for all enabled portals (or subset)
app.post('/api/stage1/run-all', asyncWrap(async (req, res) => {
  const portalIds = Array.isArray(req.body?.portalIds) ? req.body.portalIds : null;
  const results = await runStage1ForPortals(portalIds);
  const totalRow = await queryOne(`SELECT COUNT(*) AS cnt FROM v2_company_master`);
  res.json({
    success: true,
    results,
    totalCompanyMasterCount: Number(totalRow?.cnt || 0),
  });
}));

// Company Master List + exact portal-wise & category counts
app.get('/api/companies', asyncWrap(async (req, res) => {
  const page = Math.max(1, Number(req.query.page || 1));
  const limit = Math.min(200, Math.max(1, Number(req.query.limit || 50)));
  const offset = (page - 1) * limit;
  const search = String(req.query.search || '').trim();
  const portalId = req.query.portalId ? Number(req.query.portalId) : null;

  const where = [];
  const params = [];
  if (search) {
    where.push(`(LOWER(company_name) LIKE ? OR LOWER(city) LIKE ? OR LOWER(website) LIKE ? OR LOWER(category) LIKE ?)`);
    const pat = `%${search.toLowerCase()}%`;
    params.push(pat, pat, pat, pat);
  }
  if (portalId) {
    where.push(`source_portal_id = ?`);
    params.push(portalId);
  }

  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const totalRow = await queryOne(`SELECT COUNT(*) AS cnt FROM v2_company_master ${whereSql}`, params);
  const rows = await queryAll(
    `SELECT * FROM v2_company_master ${whereSql} ORDER BY id DESC LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );

  const overallTotalRow = await queryOne(`SELECT COUNT(*) AS cnt FROM v2_company_master`);
  const withWebsiteRow = await queryOne(
    `SELECT COUNT(*) AS cnt FROM v2_company_master WHERE website IS NOT NULL AND TRIM(website) != ''`
  );
  const overallTotal = Number(overallTotalRow?.cnt || 0);
  const withWebsiteCount = Number(withWebsiteRow?.cnt || 0);
  const missingWebsiteCount = Math.max(0, overallTotal - withWebsiteCount);
  const portalBreakdown = await queryAll(
    `SELECT p.id, p.priority_order, p.group_name, p.name, p.is_enabled, p.frequency, p.last_status, p.last_run_at,
            COUNT(c.id) AS company_count
     FROM v2_portals p
     LEFT JOIN v2_company_master c ON c.source_portal_id = p.id
     GROUP BY p.id, p.priority_order, p.group_name, p.name, p.is_enabled, p.frequency, p.last_status, p.last_run_at
     ORDER BY p.priority_order ASC, p.id ASC`
  );

  res.json({
    success: true,
    total: Number(totalRow?.cnt || 0),
    overallTotal,
    withWebsiteCount,
    missingWebsiteCount,
    page,
    limit,
    companies: rows,
    portalBreakdown: portalBreakdown.map((r) => ({
      ...r,
      is_enabled: Boolean(r.is_enabled),
      company_count: Number(r.company_count || 0),
    })),
  });
}));

// Manually add a single company (with dedup check + auto website verification)
app.post('/api/companies', asyncWrap(async (req, res) => {
  const rawName = cleanText(req.body?.company_name || '', 160);
  const normName = normalizeCompanyName(rawName);
  if (!rawName || !normName || rawName.length < 2) {
    return res.status(400).json({ success: false, error: 'Valid company name is required.' });
  }

  let website = toOriginWebsite(req.body?.website || '');
  if (!website) {
    website = await resolveCompanyWebsite(rawName).catch(() => '');
  }
  const normDomain = normalizeDomain(website);

  let existing = null;
  if (normDomain) {
    existing = await queryOne(`SELECT id, company_name, website FROM v2_company_master WHERE normalized_domain = ?`, [normDomain]);
  }
  if (!existing) {
    existing = await queryOne(`SELECT id, company_name, website FROM v2_company_master WHERE normalized_name = ?`, [normName]);
  }
  if (existing) {
    return res.status(409).json({
      success: false,
      duplicate: true,
      error: `Duplicate company blocked: "${existing.company_name}" already exists in Company Master List.`,
      existing,
    });
  }

  const city = cleanText(req.body?.city || '', 120) || 'India';
  const category = cleanText(req.body?.category || '', 100) || 'General';
  const sourcePortalName = cleanText(req.body?.source_portal_name || '', 140) || 'Manual Admin Entry';
  const nowIso = new Date().toISOString();

  const ins = await execute(
    `INSERT INTO v2_company_master (company_name, normalized_name, website, normalized_domain, career_url, city, category, source_portal_id, source_portal_name, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?)`,
    [rawName, normName, website || '', normDomain || '', '', city, category, sourcePortalName, nowIso, nowIso]
  );

  const created = await queryOne(`SELECT * FROM v2_company_master WHERE id = ?`, [ins.lastInsertId]) ||
    await queryOne(`SELECT * FROM v2_company_master WHERE normalized_name = ?`, [normName]);

  if (process.env.V2_SERVERLESS !== 'true') {
    await pushCleanDataToLucohire().catch(() => null);
  }

  res.status(201).json({ success: true, company: created });
}));

// Enrich missing company websites via multi-tier verified directory + live probe, then auto-sync
app.post('/api/companies/enrich-websites', asyncWrap(async (req, res) => {
  const limit = Math.min(500, Math.max(1, Number(req.body?.limit || 250)));
  const summary = await enrichMissingCompanyWebsites(limit);
  if (process.env.V2_SERVERLESS !== 'true') {
    await pushCleanDataToLucohire().catch(() => null);
  }
  res.json({ success: true, ...summary });
}));

// Stage 2 Jobs + deduplication stats
app.get('/api/jobs', asyncWrap(async (req, res) => {
  const page = Math.max(1, Number(req.query.page || 1));
  const limit = Math.min(200, Math.max(1, Number(req.query.limit || 50)));
  const offset = (page - 1) * limit;
  const search = String(req.query.search || '').trim();

  const where = [];
  const params = [];
  if (search) {
    where.push(`(LOWER(title) LIKE ? OR LOWER(company_name) LIKE ? OR LOWER(city) LIKE ?)`);
    const pat = `%${search.toLowerCase()}%`;
    params.push(pat, pat, pat);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const totalRow = await queryOne(`SELECT COUNT(*) AS cnt FROM v2_stage2_jobs ${whereSql}`, params);
  const rows = await queryAll(
    `SELECT * FROM v2_stage2_jobs ${whereSql} ORDER BY id DESC LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );

  const dupRow = await queryOne(
    `SELECT COALESCE(SUM(duplicates_skipped), 0) AS skipped FROM v2_portal_runs WHERE stage = 'STAGE_2'`
  );
  const withWebsiteRow = await queryOne(
    `SELECT COUNT(*) AS cnt FROM v2_company_master WHERE (website IS NOT NULL AND website != '') OR (career_url IS NOT NULL AND career_url != '')`
  );
  const scrapedRow = await queryOne(
    `SELECT COUNT(*) AS cnt FROM v2_company_master WHERE last_stage2_run_at IS NOT NULL`
  );
  const companiesWithJobsRow = await queryOne(
    `SELECT COUNT(DISTINCT company_id) AS cnt FROM v2_stage2_jobs WHERE company_id IS NOT NULL`
  );
  const overallJobsRow = await queryOne(`SELECT COUNT(*) AS cnt FROM v2_stage2_jobs`);

  const companiesWithWebsite = Number(withWebsiteRow?.cnt || 0);
  const companiesScraped = Number(scrapedRow?.cnt || 0);
  const companiesPending = Math.max(0, companiesWithWebsite - companiesScraped);
  const companiesWithJobs = Number(companiesWithJobsRow?.cnt || 0);
  const successRatePct = companiesScraped > 0 ? Math.round((companiesWithJobs / companiesScraped) * 1000) / 10 : 0;

  res.json({
    success: true,
    total: Number(totalRow?.cnt || 0),
    duplicatesSkipped: Number(dupRow?.skipped || 0),
    page,
    limit,
    jobs: rows,
    stage2Stats: {
      companiesWithWebsite,
      companiesScraped,
      companiesPending,
      companiesWithJobs,
      successRatePct,
      totalJobs: Number(overallJobsRow?.cnt || 0),
      duplicatesSkipped: Number(dupRow?.skipped || 0),
    },
  });
}));

app.get('/api/runs', asyncWrap(async (_req, res) => {
  const runs = await queryAll(`SELECT * FROM v2_portal_runs ORDER BY id DESC LIMIT 60`);
  res.json({ success: true, runs });
}));

app.get('/api/settings', asyncWrap(async (_req, res) => {
  const settings = await getAllSettings();
  res.json({
    success: true,
    settings: {
      ...settings,
      stage2_enabled: false,
      follow_robots_txt: settings.follow_robots_txt !== 'false',
      rate_limit_ms: Number(settings.rate_limit_ms || getRateLimitMs()),
    },
  });
}));

app.put('/api/settings', asyncWrap(async (req, res) => {
  const body = req.body || {};
  // Stage 2 job scraping is permanently closed per updated client scope
  await setSetting('stage2_enabled', 'false');
  if (body.scraper_server_domain !== undefined) {
    await setSetting('scraper_server_domain', String(body.scraper_server_domain).trim());
  }
  if (body.scraper_server_ip !== undefined) {
    await setSetting('scraper_server_ip', String(body.scraper_server_ip).trim());
  }
  if (body.lucohire_server_domain !== undefined) {
    await setSetting('lucohire_server_domain', String(body.lucohire_server_domain).trim());
  }
  if (body.lucohire_server_ip !== undefined) {
    await setSetting('lucohire_server_ip', String(body.lucohire_server_ip).trim());
  }
  const settings = await getAllSettings();
  res.json({
    success: true,
    settings: {
      ...settings,
      stage2_enabled: false,
      follow_robots_txt: settings.follow_robots_txt !== 'false',
      rate_limit_ms: Number(settings.rate_limit_ms || getRateLimitMs()),
    },
  });
}));

app.post('/api/stage2/run', asyncWrap(async (_req, res) => {
  res.status(410).json({
    success: false,
    error: 'Stage 2 Job Scraping is permanently CLOSED per client scope. Only Company Names and Public College Students Data are active.',
  });
}));

app.post('/api/sync-to-lucohire', asyncWrap(async (_req, res) => {
  const syncResult = await pushCleanDataToLucohire();
  res.json(syncResult);
}));

// Stage 2: Public College Website Student Directory Scraper (robots.txt + 1 req / 5s enforced)
app.post('/api/college-students/scrape', asyncWrap(async (req, res) => {
  const { collegeName = '', collegeUrl = '', maxPages = 3 } = req.body || {};
  if (!String(collegeUrl).trim()) {
    return res.status(400).json({ success: false, error: 'College Website URL is required' });
  }
  const result = await scrapeCollegePublicStudents({
    collegeName,
    collegeUrl,
    maxPages: Math.min(5, Math.max(1, Number(maxPages) || 3)),
  });
  res.json({ success: true, ...result });
}));

app.get('/api/college-students', asyncWrap(async (req, res) => {
  const page = Math.max(1, Number(req.query.page || 1));
  const limit = Math.min(200, Math.max(1, Number(req.query.limit || 25)));
  const offset = (page - 1) * limit;
  const search = String(req.query.search || '').trim();
  const collegeFilter = String(req.query.college || '').trim();

  const where = [];
  const params = [];
  if (search) {
    where.push(
      `(LOWER(student_name) LIKE ? OR LOWER(college_name) LIKE ? OR LOWER(course_branch) LIKE ? OR LOWER(batch_year) LIKE ? OR LOWER(roll_or_id) LIKE ? OR LOWER(email) LIKE ? OR LOWER(skills_or_notes) LIKE ?)`
    );
    const pat = `%${search.toLowerCase()}%`;
    params.push(pat, pat, pat, pat, pat, pat, pat);
  }
  if (collegeFilter) {
    where.push(`college_name = ?`);
    params.push(collegeFilter);
  }

  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const totalRow = await queryOne(`SELECT COUNT(*) AS cnt FROM v2_college_students ${whereSql}`, params);
  const rows = await queryAll(
    `SELECT * FROM v2_college_students ${whereSql} ORDER BY id DESC LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );

  const overallRow = await queryOne(`SELECT COUNT(*) AS cnt FROM v2_college_students`);
  const withEmailRow = await queryOne(
    `SELECT COUNT(*) AS cnt FROM v2_college_students WHERE email IS NOT NULL AND email != ''`
  );
  const withProfileRow = await queryOne(
    `SELECT COUNT(*) AS cnt FROM v2_college_students WHERE profile_url IS NOT NULL AND profile_url != ''`
  );
  const colleges = await queryAll(
    `SELECT college_name, MAX(college_url) AS college_url, COUNT(*) AS student_count
     FROM v2_college_students
     GROUP BY college_name
     ORDER BY student_count DESC, college_name ASC`
  );

  res.json({
    success: true,
    total: Number(totalRow?.cnt || 0),
    overallTotal: Number(overallRow?.cnt || 0),
    page,
    limit,
    students: rows,
    colleges: colleges.map((c) => ({
      college_name: c.college_name,
      college_url: c.college_url,
      student_count: Number(c.student_count || 0),
    })),
    stats: {
      totalStudents: Number(overallRow?.cnt || 0),
      totalColleges: colleges.length,
      withEmail: Number(withEmailRow?.cnt || 0),
      withProfile: Number(withProfileRow?.cnt || 0),
    },
  });
}));

app.delete('/api/college-students', asyncWrap(async (req, res) => {
  const collegeFilter = String(req.query.college || '').trim();
  const resDel = collegeFilter
    ? await execute(`DELETE FROM v2_college_students WHERE college_name = ?`, [collegeFilter])
    : await execute(`DELETE FROM v2_college_students`);
  res.json({ success: true, deleted: Number(resDel.changes || 0) });
}));

app.get('/api/college-directories', asyncWrap(async (_req, res) => {
  const directories = await queryAll(`SELECT * FROM v2_college_directories ORDER BY is_builtin DESC, id ASC`);
  const proofRow = await queryOne(`SELECT setting_value FROM v2_settings WHERE setting_key = 'last_student_dedup_proof'`);
  let lastStudentDedupProof = null;
  if (proofRow?.setting_value) {
    try { lastStudentDedupProof = JSON.parse(proofRow.setting_value); } catch {}
  }
  res.json({
    success: true,
    directories: directories.map((d) => ({ ...d, is_builtin: Boolean(d.is_builtin) })),
    lastStudentDedupProof,
  });
}));

app.post('/api/college-directories', asyncWrap(async (req, res) => {
  const collegeName = String(req.body?.collegeName || '').trim();
  const directoryUrl = String(req.body?.directoryUrl || '').trim();
  const courseBranch = String(req.body?.courseBranch || '').trim();
  if (!collegeName || !/^https?:\/\//i.test(directoryUrl)) {
    return res.status(400).json({ success: false, error: 'College Name and valid http/https Directory Page URL are required' });
  }
  const existing = await queryOne(`SELECT * FROM v2_college_directories WHERE directory_url = ?`, [directoryUrl]);
  if (existing) {
    return res.status(409).json({ success: false, error: 'This College Directory URL is already in the list', directory: existing });
  }
  const ins = await execute(
    `INSERT INTO v2_college_directories (college_name, directory_url, course_branch, is_builtin) VALUES (?, ?, ?, 0)`,
    [collegeName, directoryUrl, courseBranch]
  );
  const created =
    (await queryOne(`SELECT * FROM v2_college_directories WHERE id = ?`, [ins.lastInsertId])) ||
    (await queryOne(`SELECT * FROM v2_college_directories WHERE directory_url = ?`, [directoryUrl]));
  res.status(201).json({ success: true, directory: created });
}));

app.post('/api/college-directories/:id/run', asyncWrap(async (req, res) => {
  const id = Number(req.params.id);
  const dir = await queryOne(`SELECT * FROM v2_college_directories WHERE id = ?`, [id]);
  if (!dir) return res.status(404).json({ success: false, error: 'College directory not found' });

  const result = await scrapeCollegePublicStudents({
    collegeName: dir.college_name,
    collegeUrl: dir.directory_url,
    maxPages: 1,
  });
  const nowIso = new Date().toISOString();
  const errNote = result.errors?.length ? result.errors.slice(0, 2).join(' | ') : null;

  await execute(
    `UPDATE v2_college_directories
     SET last_run_at = ?, last_status = ?, students_found = ?, new_inserted = ?, duplicates_blocked = ?, last_error = ?
     WHERE id = ?`,
    [nowIso, result.status, result.found, result.newInserted, result.duplicatesSkipped, errNote, id]
  );

  const updated = await queryOne(`SELECT * FROM v2_college_directories WHERE id = ?`, [id]);
  res.json({
    success: true,
    result,
    directory: { ...updated, is_builtin: Boolean(updated?.is_builtin) },
  });
}));

app.delete('/api/college-directories/:id', asyncWrap(async (req, res) => {
  const id = Number(req.params.id);
  const dir = await queryOne(`SELECT * FROM v2_college_directories WHERE id = ?`, [id]);
  if (!dir) return res.status(404).json({ success: false, error: 'College directory not found' });
  if (dir.is_builtin) {
    return res.status(400).json({ success: false, error: 'Built-in college directory cannot be deleted' });
  }
  await execute(`DELETE FROM v2_college_directories WHERE id = ?`, [id]);
  res.json({ success: true });
}));

app.post('/api/college-students/test-dedup', asyncWrap(async (_req, res) => {
  const proof = await runLiveStudentDedupProof();
  res.json({ success: true, ...proof });
}));

app.use((err, _req, res, _next) => {
  const status = err?.statusCode || 500;
  res.status(status).json({ success: false, error: err?.message || 'Internal scraper server error' });
});

if (process.env.V2_SERVERLESS !== 'true') {
  initDb()
    .then(() => {
      app.listen(PORT, () => {
        console.log(`[LucoHire Scraper VPS Service] Running on http://127.0.0.1:${PORT} (DB=${getDbDriver()}, RateLimit=${getRateLimitMs()}ms)`);
      });
      startScheduler();
    })
    .catch((err) => {
      console.error('[LucoHire Scraper VPS Service] Failed to initialize DB:', err);
      process.exit(1);
    });
}

export { app };
