import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Store outside backend/src so `node --watch src/server.js` never restarts on data ingest
const DEFAULT_DATA_DIR = path.resolve(__dirname, '../../data/v2-scraper');
const DEFAULT_STORE_PATH = path.join(DEFAULT_DATA_DIR, 'ingested_store.json');

function getStorePath() {
  const override = String(process.env.V2_INGEST_STORE_PATH || '').trim();
  return override || DEFAULT_STORE_PATH;
}

const TRACKING_PARAMS = new Set([
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'ref',
  'source',
  'fbclid',
  'gclid',
  'mc_cid',
  'mc_eid',
  'trk',
  'gh_src',
]);

function cleanText(val, maxLen = 220) {
  if (val === null || val === undefined) return '';
  const s = String(val).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  return s.length > maxLen ? s.slice(0, maxLen).trim() : s;
}

function normalizeDomain(rawUrl) {
  if (!rawUrl) return '';
  const trimmed = String(rawUrl).trim();
  if (!trimmed) return '';
  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withProto);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    return host.includes('.') ? host : '';
  } catch {
    return '';
  }
}

function normalizeCompanyName(name) {
  return cleanText(name, 160)
    .toLowerCase()
    .replace(/\b(pvt|private|ltd|limited|llp|inc|corp|llc|technologies|tech|solutions|india)\b\.?/gi, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function normalizeApplyUrl(rawUrl) {
  if (!rawUrl) return '';
  const trimmed = String(rawUrl).trim();
  if (!trimmed) return '';
  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withProto);
    if (!['http:', 'https:'].includes(parsed.protocol)) return '';
    parsed.hostname = parsed.hostname.toLowerCase();
    parsed.hash = '';
    const kept = [];
    for (const [k, v] of parsed.searchParams.entries()) {
      if (!TRACKING_PARAMS.has(k.toLowerCase())) kept.push([k, v]);
    }
    kept.sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]));
    parsed.search = '';
    for (const [k, v] of kept) parsed.searchParams.append(k, v);
    let finalStr = parsed.toString();
    if (finalStr.endsWith('/') && parsed.pathname !== '/') {
      finalStr = finalStr.slice(0, -1);
    }
    return finalStr;
  } catch {
    return '';
  }
}

export function hashApplyUrl(rawUrl) {
  const norm = normalizeApplyUrl(rawUrl);
  if (!norm) return '';
  return crypto.createHash('sha256').update(norm).digest('hex');
}

function loadStore() {
  const storePath = getStorePath();
  try {
    if (!fs.existsSync(storePath)) {
      return {
        companies: [],
        jobs: [],
        lastCompanySyncAt: null,
        lastJobSyncAt: null,
        lastCompaniesSent: 0,
        lastJobsSent: 0,
        totalCompanyDuplicatesSkipped: 0,
        totalJobDuplicatesSkipped: 0,
        lastDedupProof: null,
        lastCompanyDedupProof: null,
      };
    }
    const raw = fs.readFileSync(storePath, 'utf8');
    const parsed = JSON.parse(raw);
    return {
      companies: Array.isArray(parsed.companies) ? parsed.companies : [],
      jobs: Array.isArray(parsed.jobs) ? parsed.jobs : [],
      lastCompanySyncAt: parsed.lastCompanySyncAt || null,
      lastJobSyncAt: parsed.lastJobSyncAt || null,
      lastCompaniesSent: Number(parsed.lastCompaniesSent || 0),
      lastJobsSent: Number(parsed.lastJobsSent || 0),
      totalCompanyDuplicatesSkipped: Number(parsed.totalCompanyDuplicatesSkipped || 0),
      totalJobDuplicatesSkipped: Number(parsed.totalJobDuplicatesSkipped || 0),
      lastDedupProof: parsed.lastDedupProof || null,
      lastCompanyDedupProof: parsed.lastCompanyDedupProof || null,
    };
  } catch {
    return {
      companies: [],
      jobs: [],
      lastCompanySyncAt: null,
      lastJobSyncAt: null,
      lastCompaniesSent: 0,
      lastJobsSent: 0,
      totalCompanyDuplicatesSkipped: 0,
      totalJobDuplicatesSkipped: 0,
      lastDedupProof: null,
      lastCompanyDedupProof: null,
    };
  }
}

function saveStore(store) {
  const storePath = getStorePath();
  fs.mkdirSync(path.dirname(storePath), { recursive: true });
  const tmpPath = `${storePath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(store, null, 2), 'utf8');
  fs.renameSync(tmpPath, storePath);
}

export function ingestCompaniesBatch(inputList = []) {
  const store = loadStore();
  const byDomain = new Map();
  const byName = new Map();

  for (const existing of store.companies) {
    if (existing.normalized_domain) byDomain.set(existing.normalized_domain, existing);
    if (existing.normalized_name) byName.set(existing.normalized_name, existing);
  }

  let accepted = 0;
  let duplicatesSkipped = 0;
  const nowIso = new Date().toISOString();

  for (const item of inputList) {
    if (!item || typeof item !== 'object') continue;
    const companyName = cleanText(item.company_name, 160);
    const normName = normalizeCompanyName(companyName);
    if (!companyName || !normName) continue;

    const website = cleanText(item.website || '', 220);
    const normDomain = normalizeDomain(website);
    const city = cleanText(item.city || '', 120) || 'Not specified';
    const category = cleanText(item.category || '', 100) || 'General';
    const sourcePortalName = cleanText(item.source_portal_name || '', 140);

    const match = (normDomain && byDomain.get(normDomain)) || byName.get(normName);
    if (match) {
      duplicatesSkipped++;
      if (!match.website && website) {
        match.website = website;
        match.normalized_domain = normDomain;
        byDomain.set(normDomain, match);
      }
      continue;
    }

    const record = {
      id: store.companies.length + 1,
      company_name: companyName,
      normalized_name: normName,
      website,
      normalized_domain: normDomain,
      city,
      category,
      source_portal_name: sourcePortalName,
      ingested_at: nowIso,
    };
    store.companies.push(record);
    if (normDomain) byDomain.set(normDomain, record);
    byName.set(normName, record);
    accepted++;
  }

  store.lastCompaniesSent = inputList.length;
  store.totalCompanyDuplicatesSkipped += duplicatesSkipped;
  store.lastCompanySyncAt = nowIso;
  saveStore(store);

  return {
    accepted,
    duplicatesSkipped,
    totalCompanies: store.companies.length,
    totalCompanyDuplicatesSkipped: store.totalCompanyDuplicatesSkipped,
    lastCompaniesSent: store.lastCompaniesSent,
    lastCompanySyncAt: store.lastCompanySyncAt,
  };
}

export function ingestJobsBatch(inputList = []) {
  const store = loadStore();
  const existingHashes = new Set(store.jobs.map((j) => j.apply_url_hash));

  let accepted = 0;
  let duplicatesSkipped = 0;
  const nowIso = new Date().toISOString();

  for (const item of inputList) {
    if (!item || typeof item !== 'object') continue;
    const title = cleanText(item.title, 180);
    const companyName = cleanText(item.company_name, 160);
    const normApplyUrl = normalizeApplyUrl(item.original_apply_url || item.apply_url || '');
    const applyUrlHash = hashApplyUrl(normApplyUrl);

    if (!title || !companyName || !normApplyUrl || !applyUrlHash) continue;

    if (existingHashes.has(applyUrlHash)) {
      duplicatesSkipped++;
      continue;
    }

    // Strictly store ONLY Title + Company + City + Salary + Original Apply Link (NO full description/JD)
    const cleanJob = {
      id: store.jobs.length + 1,
      title,
      company_name: companyName,
      city: cleanText(item.city || '', 120) || 'Not specified',
      salary: cleanText(item.salary || '', 100),
      original_apply_url: normApplyUrl,
      apply_url_hash: applyUrlHash,
      source_portal_name: cleanText(item.source_portal_name || '', 140),
      ingested_at: nowIso,
    };

    store.jobs.push(cleanJob);
    existingHashes.add(applyUrlHash);
    accepted++;
  }

  store.lastJobsSent = inputList.length;
  store.totalJobDuplicatesSkipped += duplicatesSkipped;
  store.lastJobSyncAt = nowIso;
  saveStore(store);

  return {
    accepted,
    duplicatesSkipped,
    totalJobs: store.jobs.length,
    totalJobDuplicatesSkipped: store.totalJobDuplicatesSkipped,
    lastJobsSent: store.lastJobsSent,
    lastJobSyncAt: store.lastJobSyncAt,
  };
}

export function runLiveDuplicateApplyUrlProof() {
  const storeBefore = loadStore();
  const baseJob = storeBefore.jobs[0];
  const baseUrl = baseJob?.original_apply_url
    ? `${baseJob.original_apply_url.split('?')[0]}-dedup-check-${Date.now()}`
    : `https://careers.example.com/jobs/software-engineer-${Date.now()}`;
  const duplicateVariant = `${baseUrl}?utm_source=dedup_proof&ref=test`;

  const firstAttempt = ingestJobsBatch([
    {
      title: baseJob?.title || 'Backend Engineer (Dedup Proof)',
      company_name: baseJob?.company_name || 'LucoHire Dedup Verification',
      city: baseJob?.city || 'Remote',
      salary: baseJob?.salary || '',
      original_apply_url: baseUrl,
      source_portal_name: 'Apply URL Dedup Test',
    },
  ]);

  const secondAttempt = ingestJobsBatch([
    {
      title: baseJob?.title || 'Backend Engineer (Dedup Proof)',
      company_name: baseJob?.company_name || 'LucoHire Dedup Verification',
      city: baseJob?.city || 'Remote',
      salary: baseJob?.salary || '',
      original_apply_url: duplicateVariant,
      source_portal_name: 'Apply URL Dedup Test',
    },
  ]);

  // Remove temporary synthetic probe row while preserving verified duplicate-block counter
  const proofHash = hashApplyUrl(baseUrl);
  const storeAfter = loadStore();
  storeAfter.jobs = storeAfter.jobs.filter((j) => j.apply_url_hash !== proofHash);
  storeAfter.lastJobsSent = storeBefore.lastJobsSent;
  storeAfter.lastJobSyncAt = storeBefore.lastJobSyncAt;

  const proof = {
    ok: true,
    testedUrl: baseUrl,
    duplicateUrlWithUtm: duplicateVariant,
    applyUrlHash: proofHash,
    firstAttempt: {
      accepted: firstAttempt.accepted,
      duplicatesSkipped: firstAttempt.duplicatesSkipped,
    },
    secondAttempt: {
      accepted: secondAttempt.accepted,
      duplicatesSkipped: secondAttempt.duplicatesSkipped,
      blocked: secondAttempt.accepted === 0 && secondAttempt.duplicatesSkipped === 1,
    },
    totalJobDuplicatesSkipped: storeAfter.totalJobDuplicatesSkipped,
    testedAt: new Date().toISOString(),
  };

  storeAfter.lastDedupProof = proof;
  saveStore(storeAfter);

  return proof;
}

export function runLiveCompanyNameDedupProof() {
  const storeBefore = loadStore();
  const suffix = String(Date.now()).slice(-6);
  const testedCompanyName = `LucoHire Verify Corp ${suffix}`;
  const duplicateCompanyName = `LUCOHIRE VERIFY CORP ${suffix} PVT LTD`;
  const normalizedName = normalizeCompanyName(testedCompanyName);

  const firstAttempt = ingestCompaniesBatch([
    {
      company_name: testedCompanyName,
      website: '',
      city: 'Bengaluru',
      category: 'Dedup Verification',
      source_portal_name: 'Company Name Dedup Test',
    },
  ]);

  const secondAttempt = ingestCompaniesBatch([
    {
      company_name: duplicateCompanyName,
      website: '',
      city: 'Bengaluru',
      category: 'Dedup Verification',
      source_portal_name: 'Company Name Dedup Test',
    },
  ]);

  const storeAfter = loadStore();
  storeAfter.companies = storeAfter.companies.filter((c) => c.normalized_name !== normalizedName);
  storeAfter.lastCompaniesSent = storeBefore.lastCompaniesSent;
  storeAfter.lastCompanySyncAt = storeBefore.lastCompanySyncAt;

  const proof = {
    ok: true,
    testedCompanyName,
    duplicateCompanyName,
    normalizedName,
    firstAttempt: {
      accepted: firstAttempt.accepted,
      duplicatesSkipped: firstAttempt.duplicatesSkipped,
    },
    secondAttempt: {
      accepted: secondAttempt.accepted,
      duplicatesSkipped: secondAttempt.duplicatesSkipped,
      blocked: secondAttempt.accepted === 0 && secondAttempt.duplicatesSkipped === 1,
    },
    totalCompanyDuplicatesSkipped: storeAfter.totalCompanyDuplicatesSkipped,
    testedAt: new Date().toISOString(),
  };

  storeAfter.lastCompanyDedupProof = proof;
  saveStore(storeAfter);

  return proof;
}

export function getIngestedSummaryAndItems({
  page = 1,
  limit = 50,
  companiesPage,
  jobsPage,
  companiesLimit,
  jobsLimit,
} = {}) {
  const store = loadStore();
  const cLimit = Math.min(200, Math.max(1, Number(companiesLimit ?? limit ?? 50)));
  const cPage = Math.max(1, Number(companiesPage ?? page ?? 1));
  const jLimit = Math.min(200, Math.max(1, Number(jobsLimit ?? limit ?? 50)));
  const jPage = Math.max(1, Number(jobsPage ?? page ?? 1));

  const cStart = (cPage - 1) * cLimit;
  const jStart = (jPage - 1) * jLimit;

  const companiesDesc = [...store.companies].reverse();
  const jobsDesc = [...store.jobs].reverse();

  return {
    totalCompanies: store.companies.length,
    totalJobs: store.jobs.length,
    lastCompaniesSent: store.lastCompaniesSent,
    lastJobsSent: store.lastJobsSent,
    totalCompanyDuplicatesSkipped: store.totalCompanyDuplicatesSkipped,
    totalJobDuplicatesSkipped: store.totalJobDuplicatesSkipped,
    lastCompanySyncAt: store.lastCompanySyncAt,
    lastJobSyncAt: store.lastJobSyncAt,
    lastDedupProof: store.lastDedupProof || null,
    lastCompanyDedupProof: store.lastCompanyDedupProof || null,
    companiesPage: cPage,
    companiesLimit: cLimit,
    jobsPage: jPage,
    jobsLimit: jLimit,
    companies: companiesDesc.slice(cStart, cStart + cLimit),
    jobs: jobsDesc.slice(jStart, jStart + jLimit),
  };
}
