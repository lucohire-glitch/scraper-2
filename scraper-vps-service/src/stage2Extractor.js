import * as cheerio from 'cheerio';
import { compliantFetch } from './compliance.js';
import { queryAll, queryOne, execute, getSetting } from './db.js';
import { cleanText, normalizeApplyUrl, hashApplyUrl, isThirdPartyPortalDomain } from './normalizers.js';

const CAREER_CANDIDATE_PATHS = ['/careers', '/jobs', '/careers/jobs'];

const NAV_OR_NOISE_TITLE_RE =
  /\b(privacy|cookie|terms of|why\s+[a-z]|join us|log\s*in|sign\s*in|sign\s*up|see all|view all|explore\s+(internships|open|all|careers|our)|careers?\s+and\s+job|open\s+roles|our\s+culture|benefits|diversity|contact\s+us|about\s+us|virtual|learn\s+more|read\s+more|read\s+announcement|candidate\s+experience|life\s+at\b|carbon\s+accounting|annual\s+report|apply\s+now)\b/i;

const NON_JOB_PATH_RE =
  /(\.(pdf|docx?|png|jpe?g|svg|zip)$|\/(about-us|newsroom|press-releases|wp-content|privacy|terms|cookie|login|signin|signup|about|contact|faq|blog|news|press|culture|benefits|diversity|locations?|teams?|department|resources?|events?|learn-by-life)\b)/i;

function isValidCleanJobTitle(title) {
  if (!title) return false;
  const t = cleanText(title, 140);
  if (t.length < 4 || t.length > 100) return false;
  if (NAV_OR_NOISE_TITLE_RE.test(t)) return false;
  // Reject glued card text like "Solutions Architect...Full timeRemoteApply"
  if (/(Full\s*time|Part\s*time)?\s*(Remote|Hybrid|On-?site)\s*Apply$/i.test(t)) return false;
  return true;
}

function isIndividualJobUrl(absUrl, baseOrigin) {
  try {
    const u = new URL(absUrl);
    if (NON_JOB_PATH_RE.test(u.pathname)) return false;
    // Reject search/filter links like /careers?team=sales
    if (u.search && /(\bteam=|\bcategory=|\bdepartment=|\bfilter=)/i.test(u.search)) return false;

    const p = u.pathname.replace(/\/+$/, '');
    if (!p || p === '/careers' || p === '/jobs' || p === '/careers/jobs' || p === '/openings') {
      return false;
    }

    const host = u.hostname.toLowerCase();
    // Known ATS job posting URLs
    if (
      host.includes('lever.co') ||
      host.includes('greenhouse.io') ||
      host.includes('ashbyhq.com') ||
      host.includes('workable.com') ||
      host.includes('bamboohr.com') ||
      host.includes('smartrecruiters.com') ||
      host.includes('myworkdayjobs.com')
    ) {
      return p.split('/').filter(Boolean).length >= 2;
    }

    // Individual posting ID (UUID or numeric id or deep slug under /careers/, /jobs/, /job/, /positions/)
    if (/[0-9a-f]{8}-[0-9a-f]{4}-/i.test(p)) return true;
    if (/\/\d{4,}/.test(p)) return true;
    if (/^\/(careers|jobs|job|positions|openings|role|roles)\/[^/]{4,}/i.test(p)) {
      const seg = p.split('/').filter(Boolean)[1] || '';
      if (/^(internships?|remote|hybrid|virtual|locations?|cities|all|search|st-louis|cincinnati|birmingham|candidate-experience|early-careers|university|our-culture)|^life-at-/i.test(seg)) {
        return false;
      }
      return true;
    }

    // Only accept off-origin links if they look like a real job posting
    if (baseOrigin && u.origin !== baseOrigin && /\/(job|jobs|career|careers)\/[^/]{4,}/i.test(p)) {
      return true;
    }

    return false;
  } catch {
    return false;
  }
}

function formatSalaryFromJsonLd(baseSalary) {
  if (!baseSalary) return '';
  if (typeof baseSalary === 'string') return cleanText(baseSalary, 80);
  const currency = baseSalary.currency || '';
  const val = baseSalary.value;
  if (!val) return '';
  if (typeof val === 'string' || typeof val === 'number') {
    return cleanText(`${currency} ${val}`, 80);
  }
  const min = val.minValue ?? val.value ?? '';
  const max = val.maxValue ?? '';
  const unit = val.unitText ? ` / ${val.unitText}` : '';
  if (min && max) return cleanText(`${currency} ${min}-${max}${unit}`, 80);
  if (min) return cleanText(`${currency} ${min}${unit}`, 80);
  return '';
}

function detectAtsFromUrl(rawUrl) {
  try {
    const u = new URL(rawUrl);
    const host = u.hostname.toLowerCase();
    const parts = u.pathname.split('/').filter(Boolean);
    if (!parts.length) return null;

    if (host === 'jobs.lever.co' && parts[0]) {
      return { provider: 'lever', slug: parts[0] };
    }
    if ((host === 'boards.greenhouse.io' || host === 'job-boards.greenhouse.io') && parts[0]) {
      return { provider: 'greenhouse', slug: parts[0] };
    }
    if (host === 'jobs.ashbyhq.com' && parts[0]) {
      return { provider: 'ashby', slug: parts[0] };
    }
    if (host === 'apply.workable.com' && parts[0] && parts[0] !== 'j') {
      return { provider: 'workable', slug: parts[0] };
    }
    return null;
  } catch {
    return null;
  }
}

async function fetchJobsFromAts(ats, companyName, defaultCity) {
  if (!ats || !ats.slug) return [];

  if (ats.provider === 'lever') {
    const apiUrl = `https://api.lever.co/v0/postings/${encodeURIComponent(ats.slug)}?mode=json`;
    const res = await compliantFetch(apiUrl, { accept: 'application/json' });
    if (!res.ok || !res.text) return [];
    try {
      const list = JSON.parse(res.text);
      if (!Array.isArray(list)) return [];
      return list
        .map((j) => {
          const title = cleanText(j.text, 120);
          const applyUrl = normalizeApplyUrl(j.hostedUrl || j.applyUrl || '');
          if (!isValidCleanJobTitle(title) || !applyUrl) return null;
          return {
            title,
            company_name: companyName,
            city: cleanText(j.categories?.location || defaultCity || 'Not specified', 100),
            salary: j.salaryRange ? cleanText(`${j.salaryRange.currency || ''} ${j.salaryRange.min || ''}-${j.salaryRange.max || ''}`, 80) : '',
            original_apply_url: applyUrl,
          };
        })
        .filter(Boolean)
        .slice(0, 30);
    } catch {
      return [];
    }
  }

  if (ats.provider === 'greenhouse') {
    const apiUrl = `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(ats.slug)}/jobs`;
    const res = await compliantFetch(apiUrl, { accept: 'application/json' });
    if (!res.ok || !res.text) return [];
    try {
      const data = JSON.parse(res.text);
      const list = Array.isArray(data?.jobs) ? data.jobs : [];
      return list
        .map((j) => {
          const title = cleanText(j.title, 120);
          const applyUrl = normalizeApplyUrl(j.absolute_url || '');
          if (!isValidCleanJobTitle(title) || !applyUrl) return null;
          return {
            title,
            company_name: companyName,
            city: cleanText(j.location?.name || defaultCity || 'Not specified', 100),
            salary: '',
            original_apply_url: applyUrl,
          };
        })
        .filter(Boolean)
        .slice(0, 30);
    } catch {
      return [];
    }
  }

  if (ats.provider === 'ashby') {
    const apiUrl = `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(ats.slug)}`;
    const res = await compliantFetch(apiUrl, { accept: 'application/json' });
    if (!res.ok || !res.text) return [];
    try {
      const data = JSON.parse(res.text);
      const list = Array.isArray(data?.jobs) ? data.jobs : [];
      return list
        .map((j) => {
          const title = cleanText(j.title, 120);
          const applyUrl = normalizeApplyUrl(j.jobUrl || j.applyUrl || '');
          if (!isValidCleanJobTitle(title) || !applyUrl) return null;
          return {
            title,
            company_name: companyName,
            city: cleanText(j.location || defaultCity || 'Not specified', 100),
            salary: cleanText(j.compensation?.compensationTierSummary || '', 80),
            original_apply_url: applyUrl,
          };
        })
        .filter(Boolean)
        .slice(0, 30);
    } catch {
      return [];
    }
  }

  if (ats.provider === 'workable') {
    const apiUrl = `https://apply.workable.com/api/v1/widget/accounts/${encodeURIComponent(ats.slug)}`;
    const res = await compliantFetch(apiUrl, { accept: 'application/json' });
    if (!res.ok || !res.text) return [];
    try {
      const data = JSON.parse(res.text);
      const list = Array.isArray(data?.jobs) ? data.jobs : [];
      return list
        .map((j) => {
          const title = cleanText(j.title, 120);
          const applyUrl = normalizeApplyUrl(j.url || j.shortlink || '');
          if (!isValidCleanJobTitle(title) || !applyUrl) return null;
          const city = cleanText([j.city, j.state, j.country].filter(Boolean).join(', ') || defaultCity || 'Remote', 100);
          return {
            title,
            company_name: companyName,
            city,
            salary: '',
            original_apply_url: applyUrl,
          };
        })
        .filter(Boolean)
        .slice(0, 30);
    } catch {
      return [];
    }
  }

  return [];
}

function extractJobsFromCareerHtml(html, pageUrl, companyName, defaultCity) {
  const $ = cheerio.load(html);
  const jobs = [];
  let baseOrigin = '';
  try {
    baseOrigin = new URL(pageUrl).origin;
  } catch {}

  // 1. Structured JSON-LD JobPosting (strictly NO description copied)
  $('script[type="application/ld+json"]').each((_idx, el) => {
    const raw = $(el).html();
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw);
      const nodes = Array.isArray(parsed) ? parsed : parsed['@graph'] ? parsed['@graph'] : [parsed];
      for (const node of nodes) {
        if (!node || typeof node !== 'object') continue;
        const types = Array.isArray(node['@type']) ? node['@type'] : [node['@type']];
        if (!types.some((t) => String(t || '').toLowerCase().includes('jobposting'))) continue;

        const title = cleanText(node.title, 120);
        const rawUrl = node.url || node.applicationContact?.url || pageUrl;
        const applyUrl = normalizeApplyUrl(rawUrl);
        if (!isValidCleanJobTitle(title) || !applyUrl) continue;

        const addr = node.jobLocation?.address || node.jobLocation?.[0]?.address || {};
        const city = cleanText(addr.addressLocality || addr.addressRegion || defaultCity || 'Remote/On-site', 100);
        const salary = formatSalaryFromJsonLd(node.baseSalary);

        jobs.push({
          title,
          company_name: companyName,
          city,
          salary,
          original_apply_url: applyUrl,
        });
      }
    } catch {}
  });

  if (jobs.length > 0) return { jobs, discoveredAts: null };

  // 2. Scan for embedded ATS links (Lever, Greenhouse, Ashby, Workable)
  let discoveredAts = null;
  $('a[href]').each((_idx, el) => {
    if (discoveredAts) return;
    const href = ($(el).attr('href') || '').trim();
    if (!href) return;
    try {
      const abs = new URL(href, pageUrl).toString();
      const ats = detectAtsFromUrl(abs);
      if (ats) discoveredAts = ats;
    } catch {}
  });

  // 3. Clean individual job links (extract inner heading/title first to avoid glued badge text)
  $('a[href]').each((_idx, el) => {
    const $a = $(el);
    const href = ($a.attr('href') || '').trim();
    if (!href || href.startsWith('#') || href.startsWith('mailto:') || href.startsWith('javascript:')) return;

    let absUrl = '';
    try {
      absUrl = new URL(href, pageUrl).toString();
    } catch {
      return;
    }

    if (!isIndividualJobUrl(absUrl, baseOrigin)) return;

    const innerHeading = cleanText(
      $a.find('h1, h2, h3, h4, strong, [class*="title"], [class*="role"], [class*="position"]').first().text(),
      120
    );
    const rawText = innerHeading || cleanText($a.text(), 120);
    if (!isValidCleanJobTitle(rawText)) return;

    const applyUrl = normalizeApplyUrl(absUrl);
    if (!applyUrl) return;

    jobs.push({
      title: rawText,
      company_name: companyName,
      city: defaultCity || 'Not specified',
      salary: '',
      original_apply_url: applyUrl,
    });
  });

  return { jobs: jobs.slice(0, 30), discoveredAts };
}

export async function runStage2ForApprovedCompanies(limitCompanies = 10) {
  const stage2Enabled = (await getSetting('stage2_enabled', 'false')) === 'true';
  if (!stage2Enabled) {
    const err = new Error('Stage 2 is locked until Testing Team approves Architecture Diagram & Stage 1 Company Master List count.');
    err.statusCode = 403;
    throw err;
  }

  // Prioritize companies with ATS URLs or clean websites that haven't been scanned yet
  const companies = await queryAll(
    `SELECT * FROM v2_company_master
     WHERE stage2_enabled = 1 AND (website != '' OR career_url != '')
     ORDER BY
       CASE WHEN last_stage2_run_at IS NULL THEN 0 ELSE 1 END ASC,
       CASE
         WHEN website LIKE '%lever.co%' OR website LIKE '%greenhouse.io%' OR website LIKE '%ashbyhq.com%' OR website LIKE '%workable.com%'
           OR career_url LIKE '%lever.co%' OR career_url LIKE '%greenhouse.io%' OR career_url LIKE '%ashbyhq.com%' OR career_url LIKE '%workable.com%'
         THEN 0 ELSE 1
       END ASC,
       COALESCE(last_stage2_run_at, '') ASC,
       id ASC
     LIMIT ?`,
    [Number(limitCompanies)]
  );

  const startedAt = new Date().toISOString();
  let totalScanned = 0;
  let totalFound = 0;
  let newJobs = 0;
  let duplicatesSkipped = 0;
  let robotsBlockedCount = 0;

  for (const company of companies) {
    const baseSite = company.career_url || company.website;
    if (!baseSite || isThirdPartyPortalDomain(baseSite)) continue;

    totalScanned++;
    let extractedForCompany = [];

    // Direct ATS check on company website/career_url first
    const directAts = detectAtsFromUrl(baseSite);
    if (directAts) {
      extractedForCompany = await fetchJobsFromAts(directAts, company.company_name, company.city);
    }

    if (extractedForCompany.length === 0) {
      const candidates = company.career_url
        ? [company.career_url]
        : CAREER_CANDIDATE_PATHS.map((p) => {
            try {
              return new URL(p, baseSite).toString();
            } catch {
              return '';
            }
          }).filter(Boolean);

      for (const candidateUrl of candidates) {
        const res = await compliantFetch(candidateUrl);
        if (res.robotsBlocked) {
          robotsBlockedCount++;
          continue;
        }
        if (!res.ok || !res.text) continue;

        const { jobs: parsedJobs, discoveredAts } = extractJobsFromCareerHtml(
          res.text,
          res.finalUrl || candidateUrl,
          company.company_name,
          company.city
        );

        if (discoveredAts) {
          const atsJobs = await fetchJobsFromAts(discoveredAts, company.company_name, company.city);
          if (atsJobs.length > 0) {
            extractedForCompany = atsJobs;
            if (!company.career_url) {
              await execute(`UPDATE v2_company_master SET career_url = ? WHERE id = ?`, [candidateUrl, company.id]);
            }
            break;
          }
        }

        if (parsedJobs.length > 0) {
          extractedForCompany = parsedJobs;
          if (!company.career_url) {
            await execute(`UPDATE v2_company_master SET career_url = ? WHERE id = ?`, [candidateUrl, company.id]);
          }
          break;
        }
      }
    }

    const nowIso = new Date().toISOString();
    await execute(`UPDATE v2_company_master SET last_stage2_run_at = ?, updated_at = ? WHERE id = ?`, [
      nowIso,
      nowIso,
      company.id,
    ]);

    for (const job of extractedForCompany) {
      totalFound++;
      const urlHash = hashApplyUrl(job.original_apply_url);
      if (!urlHash) continue;

      const existing = await queryOne(`SELECT id FROM v2_stage2_jobs WHERE apply_url_hash = ?`, [urlHash]);
      if (existing) {
        duplicatesSkipped++;
        await execute(`UPDATE v2_stage2_jobs SET last_seen_at = ? WHERE id = ?`, [nowIso, existing.id]);
        continue;
      }

      await execute(
        `INSERT INTO v2_stage2_jobs (company_id, company_name, title, city, salary, original_apply_url, apply_url_hash, source_portal_name, synced_to_lucohire, discovered_at, last_seen_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
        [
          company.id,
          job.company_name,
          job.title,
          job.city || 'Not specified',
          job.salary || '',
          job.original_apply_url,
          urlHash,
          company.source_portal_name || '',
          nowIso,
          nowIso,
        ]
      );
      newJobs++;
    }
  }

  const finishedAt = new Date().toISOString();
  await execute(
    `INSERT INTO v2_portal_runs (portal_id, portal_name, stage, status, items_found, new_items, duplicates_skipped, robots_blocked, notes, started_at, finished_at)
     VALUES (NULL, 'Stage 2 Career Pages', 'STAGE_2', 'SUCCESS', ?, ?, ?, ?, ?, ?, ?)`,
    [
      totalFound,
      newJobs,
      duplicatesSkipped,
      robotsBlockedCount,
      `Scanned ${totalScanned} companies: ${newJobs} new clean jobs, ${duplicatesSkipped} Apply URL duplicates skipped`,
      startedAt,
      finishedAt,
    ]
  );

  return {
    scannedCompanies: totalScanned,
    totalFound,
    newJobs,
    duplicatesSkipped,
    robotsBlockedCount,
  };
}
