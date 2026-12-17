import { pool } from '../config/db.js';
import { fetchGoogleSearchConsoleQueries } from './seoIndexingService.js';
import { SEO_CATEGORIES_CATALOG } from './seoHealthService.js';
import { slugifyText, cleanJobTitleDisplay, cleanCompanyNameDisplay, SEO_QUALITY_TITLE_FILTER } from '../controllers/seoController.js';

const BASE_ORIGIN = 'https://lucohire.com';

let _tablesReadyPromise = null;

/**
 * Ensures PostgreSQL tables and indexes for Growth OS Phase 2 Keyword Discovery exist.
 */
export async function ensureGrowthKeywordTables() {
  if (_tablesReadyPromise) return _tablesReadyPromise;
  _tablesReadyPromise = (async () => {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS seo_site_searches (
        id SERIAL PRIMARY KEY,
        query TEXT NOT NULL,
        normalized_query TEXT NOT NULL UNIQUE,
        location TEXT DEFAULT '',
        category TEXT DEFAULT '',
        results_count INT DEFAULT 0,
        page_path TEXT DEFAULT '/jobs',
        search_count INT DEFAULT 1,
        first_searched_at TIMESTAMPTZ DEFAULT NOW(),
        last_searched_at TIMESTAMPTZ DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_seo_site_searches_count_date
        ON seo_site_searches (search_count DESC, last_searched_at DESC);

      CREATE TABLE IF NOT EXISTS seo_keywords (
        id SERIAL PRIMARY KEY,
        keyword TEXT NOT NULL,
        normalized_keyword TEXT NOT NULL,
        source VARCHAR(64) NOT NULL,
        intent VARCHAR(32) NOT NULL,
        page_url TEXT NOT NULL DEFAULT '/',
        discovered_date DATE NOT NULL DEFAULT CURRENT_DATE,
        impressions INT DEFAULT 0,
        clicks INT DEFAULT 0,
        ctr NUMERIC(6,2) DEFAULT 0,
        avg_position NUMERIC(6,2) DEFAULT 0,
        search_volume_signal INT DEFAULT 0,
        run_id VARCHAR(64),
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW(),
        UNIQUE (normalized_keyword, source)
      );
      CREATE INDEX IF NOT EXISTS idx_seo_keywords_intent ON seo_keywords (intent);
      CREATE INDEX IF NOT EXISTS idx_seo_keywords_source ON seo_keywords (source);
      CREATE INDEX IF NOT EXISTS idx_seo_keywords_date ON seo_keywords (discovered_date DESC);
      CREATE INDEX IF NOT EXISTS idx_seo_keywords_signal ON seo_keywords (search_volume_signal DESC, impressions DESC);

      CREATE TABLE IF NOT EXISTS seo_keyword_runs (
        id SERIAL PRIMARY KEY,
        run_id VARCHAR(64) NOT NULL UNIQUE,
        trigger_type VARCHAR(32) NOT NULL DEFAULT 'manual',
        status VARCHAR(32) NOT NULL DEFAULT 'SUCCESS',
        gsc_count INT DEFAULT 0,
        search_box_count INT DEFAULT 0,
        job_db_count INT DEFAULT 0,
        total_saved INT DEFAULT 0,
        notes TEXT DEFAULT '',
        started_at TIMESTAMPTZ DEFAULT NOW(),
        finished_at TIMESTAMPTZ
      );
    `);
  })().catch((err) => {
    _tablesReadyPromise = null;
    throw err;
  });
  return _tablesReadyPromise;
}

function normalizeKeywordText(raw) {
  return String(raw || '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function toRelativeLucoPath(rawUrl) {
  const s = String(rawUrl || '').trim();
  if (!s) return '/';
  if (s.startsWith(BASE_ORIGIN)) {
    return s.slice(BASE_ORIGIN.length) || '/';
  }
  return s.startsWith('/') ? s : `/${s}`;
}

/**
 * Classifies a keyword into one of the 4 Phase 2 intents: Job, Resume, Salary, Interview.
 */
export function classifyKeywordIntent(keyword, fallback = 'Job') {
  const kw = String(keyword || '').toLowerCase();
  if (/\b(resume|cv|biodata|ats|cover\s*letter|portfolio|curriculum\s*vitae)\b/i.test(kw)) {
    return 'Resume';
  }
  if (/\b(salary|salaries|package|ctc|lpa|pay\s*scale|compensation|stipend|wage|hike|appraisal)\b/i.test(kw)) {
    return 'Salary';
  }
  if (/\b(interview|questions|prep|preparation|coding\s*round|hr\s*round|technical\s*round|aptitude|mock\s*test)\b/i.test(kw)) {
    return 'Interview';
  }
  if (/\b(job|jobs|hiring|vacancy|vacancies|opening|openings|career|careers|recruitment|walk[- ]?in|fresher|internship|work\s*from\s*home|remote|apply|developer|engineer|manager|analyst|consultant|designer|executive|specialist|intern|architect|lead|administrator|technician|officer|associate)\b/i.test(kw)) {
    return 'Job';
  }
  return fallback || 'Job';
}

function isCleanSearchTerm(s) {
  const t = String(s || '').replace(/\s+/g, ' ').trim();
  if (t.length < 3 || t.length > 120) return false;
  if (/\.\.\.$|…$/.test(t)) return false;
  if (/^see listing$/i.test(t) || /^https?:\/\//i.test(t)) return false;
  if (!/[a-zA-Z]{2,}/.test(t)) return false;
  return true;
}

/**
 * Records a live public job search query from Website Search Box into seo_site_searches & seo_keywords.
 */
export async function recordSiteSearch({ search, location, category, resultsCount = 0 }) {
  const cleanSearch = String(search || '').replace(/\s+/g, ' ').trim();
  const cleanLoc = String(location || '').replace(/\s+/g, ' ').trim();
  const cleanCat = String(category || '').replace(/\s+/g, ' ').trim();

  let phrase = '';
  if (cleanSearch.length >= 2) {
    phrase = cleanLoc && !/^(all|india)$/i.test(cleanLoc)
      ? `${cleanSearch} in ${cleanLoc}`
      : cleanSearch;
  } else if (cleanCat && !/^all$/i.test(cleanCat)) {
    phrase = cleanLoc && !/^(all|india)$/i.test(cleanLoc)
      ? `${cleanCat} jobs in ${cleanLoc}`
      : `${cleanCat} jobs`;
  }

  if (!isCleanSearchTerm(phrase)) return null;

  await ensureGrowthKeywordTables();
  const norm = normalizeKeywordText(phrase);
  const qs = new URLSearchParams();
  if (cleanSearch) qs.set('search', cleanSearch);
  if (cleanLoc && !/^all$/i.test(cleanLoc)) qs.set('location', cleanLoc);
  if (cleanCat && !/^all$/i.test(cleanCat)) qs.set('category', cleanCat);
  const pagePath = `/jobs${qs.toString() ? `?${qs.toString()}` : ''}`;

  const { rows } = await pool.query(
    `INSERT INTO seo_site_searches (query, normalized_query, location, category, results_count, page_path, search_count, first_searched_at, last_searched_at)
     VALUES ($1, $2, $3, $4, $5, $6, 1, NOW(), NOW())
     ON CONFLICT (normalized_query) DO UPDATE
       SET search_count = seo_site_searches.search_count + 1,
           results_count = GREATEST(seo_site_searches.results_count, EXCLUDED.results_count),
           page_path = EXCLUDED.page_path,
           last_searched_at = NOW()
     RETURNING search_count`,
    [phrase, norm, cleanLoc.slice(0, 120), cleanCat.slice(0, 120), Math.max(0, Number(resultsCount) || 0), pagePath]
  );

  const count = Number(rows[0]?.search_count || 1);
  const intent = classifyKeywordIntent(phrase, 'Job');
  await pool.query(
    `INSERT INTO seo_keywords (keyword, normalized_keyword, source, intent, page_url, discovered_date, search_volume_signal, updated_at)
     VALUES ($1, $2, 'Website Search Box', $3, $4, CURRENT_DATE, $5, NOW())
     ON CONFLICT (normalized_keyword, source) DO UPDATE
       SET keyword = EXCLUDED.keyword,
           intent = EXCLUDED.intent,
           page_url = EXCLUDED.page_url,
           discovered_date = CURRENT_DATE,
           search_volume_signal = GREATEST(seo_keywords.search_volume_signal, EXCLUDED.search_volume_signal),
           updated_at = NOW()`,
    [phrase, norm, intent, pagePath, count]
  );

  return { keyword: phrase, intent, pagePath, searchCount: count };
}

async function upsertKeywordBatch(entries, runId) {
  if (!entries || entries.length === 0) return 0;

  // Deduplicate within batch by normalized_keyword + source
  const dedup = new Map();
  for (const item of entries) {
    const norm = normalizeKeywordText(item.keyword);
    if (!norm || norm.length < 3) continue;
    const key = `${norm}:::${item.source}`;
    const existing = dedup.get(key);
    const signal = Math.max(0, Math.round(Number(item.search_volume_signal || 0)));
    const impressions = Math.max(0, Math.round(Number(item.impressions || 0)));
    if (!existing || impressions > existing.impressions || signal > existing.search_volume_signal) {
      dedup.set(key, {
        keyword: String(item.keyword).replace(/\s+/g, ' ').trim().slice(0, 240),
        normalized_keyword: norm.slice(0, 240),
        source: item.source,
        intent: item.intent,
        page_url: String(item.page_url || '/').slice(0, 500),
        discovered_date: item.discovered_date || new Date().toISOString().slice(0, 10),
        impressions,
        clicks: Math.max(0, Math.round(Number(item.clicks || 0))),
        ctr: Number(item.ctr || 0),
        avg_position: Number(item.avg_position || 0),
        search_volume_signal: signal,
      });
    }
  }

  const rows = Array.from(dedup.values());
  const CHUNK_SIZE = 250;
  let saved = 0;

  for (let i = 0; i < rows.length; i += CHUNK_SIZE) {
    const chunk = rows.slice(i, i + CHUNK_SIZE);
    await pool.query(
      `INSERT INTO seo_keywords (
         keyword, normalized_keyword, source, intent, page_url, discovered_date,
         impressions, clicks, ctr, avg_position, search_volume_signal, run_id, updated_at
       )
       SELECT u.keyword, u.normalized_keyword, u.source, u.intent, u.page_url, u.discovered_date,
              u.impressions, u.clicks, u.ctr, u.avg_position, u.search_volume_signal, u.run_id, NOW()
       FROM UNNEST(
         $1::text[], $2::text[], $3::varchar[], $4::varchar[], $5::text[], $6::date[],
         $7::int[], $8::int[], $9::numeric[], $10::numeric[], $11::int[], $12::varchar[]
       ) AS u(keyword, normalized_keyword, source, intent, page_url, discovered_date, impressions, clicks, ctr, avg_position, search_volume_signal, run_id)
       ON CONFLICT (normalized_keyword, source) DO UPDATE SET
         keyword = EXCLUDED.keyword,
         intent = EXCLUDED.intent,
         page_url = EXCLUDED.page_url,
         discovered_date = EXCLUDED.discovered_date,
         impressions = GREATEST(seo_keywords.impressions, EXCLUDED.impressions),
         clicks = GREATEST(seo_keywords.clicks, EXCLUDED.clicks),
         ctr = CASE WHEN EXCLUDED.impressions > 0 THEN EXCLUDED.ctr ELSE seo_keywords.ctr END,
         avg_position = CASE WHEN EXCLUDED.impressions > 0 THEN EXCLUDED.avg_position ELSE seo_keywords.avg_position END,
         search_volume_signal = GREATEST(seo_keywords.search_volume_signal, EXCLUDED.search_volume_signal),
         run_id = EXCLUDED.run_id,
         updated_at = NOW()`,
      [
        chunk.map((r) => r.keyword),
        chunk.map((r) => r.normalized_keyword),
        chunk.map((r) => r.source),
        chunk.map((r) => r.intent),
        chunk.map((r) => r.page_url),
        chunk.map((r) => r.discovered_date),
        chunk.map((r) => r.impressions),
        chunk.map((r) => r.clicks),
        chunk.map((r) => r.ctr),
        chunk.map((r) => r.avg_position),
        chunk.map((r) => r.search_volume_signal),
        chunk.map(() => runId),
      ]
    );
    saved += chunk.length;
  }
  return saved;
}

/**
 * Runs Phase 2 Keyword Discovery across:
 * 1) Google Search Console Search Analytics API (90 days)
 * 2) Website Search Box queries
 * 3) Live Job Database (landing pages, top titles, top companies + Resume/Salary/Interview topics)
 */
export async function runKeywordDiscovery({ triggerType = 'manual' } = {}) {
  await ensureGrowthKeywordTables();
  const stamp = new Date().toISOString().replace(/[-:T.Z]/g, '').slice(0, 14);
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  const runId = `KW-${stamp}-${rand}`;
  const todayIso = new Date().toISOString().slice(0, 10);

  await pool.query(
    `INSERT INTO seo_keyword_runs (run_id, trigger_type, status, started_at) VALUES ($1, $2, 'RUNNING', NOW())`,
    [runId, triggerType]
  );

  try {
    const entries = [];
    let gscStatusNote = '';

    // 1. Source 1: Google Search Console Search Analytics API
    const gscRes = await fetchGoogleSearchConsoleQueries({ days: 90, rowLimit: 2500 }).catch((err) => ({
      ok: false,
      error: err.message,
      rows: [],
    }));
    const gscRows = gscRes?.ok && Array.isArray(gscRes.rows) ? gscRes.rows : [];
    const gscDedup = new Map();
    for (const r of gscRows) {
      if (!isCleanSearchTerm(r.query)) continue;
      const norm = normalizeKeywordText(r.query);
      const prev = gscDedup.get(norm);
      if (!prev || r.impressions > prev.impressions) {
        gscDedup.set(norm, r);
      }
    }
    for (const r of gscDedup.values()) {
      entries.push({
        keyword: r.query,
        source: 'Google Search Console',
        intent: classifyKeywordIntent(r.query, 'Job'),
        page_url: toRelativeLucoPath(r.page),
        discovered_date: todayIso,
        impressions: r.impressions,
        clicks: r.clicks,
        ctr: r.ctr,
        avg_position: r.position,
        search_volume_signal: Math.max(1, r.impressions),
      });
    }
    if (!gscRes?.ok) {
      gscStatusNote = `GSC API warning: ${gscRes?.error || 'unavailable'}. `;
    }

    // 2. Source 2: Website Search Box data
    const { rows: searchBoxRows } = await pool.query(`
      SELECT query, page_path, search_count, last_searched_at
      FROM seo_site_searches
      ORDER BY search_count DESC, last_searched_at DESC
      LIMIT 500
    `);
    let searchBoxCount = 0;
    for (const r of searchBoxRows || []) {
      if (!isCleanSearchTerm(r.query)) continue;
      searchBoxCount++;
      entries.push({
        keyword: r.query,
        source: 'Website Search Box',
        intent: classifyKeywordIntent(r.query, 'Job'),
        page_url: r.page_path || `/jobs?search=${encodeURIComponent(r.query)}`,
        discovered_date: new Date(r.last_searched_at || Date.now()).toISOString().slice(0, 10),
        impressions: 0,
        clicks: 0,
        ctr: 0,
        avg_position: 0,
        search_volume_signal: Number(r.search_count || 1),
      });
    }

    // 3. Source 3: Job Database (Landing Pages + Top Roles + Top Companies + Resume/Salary/Interview patterns)
    const [landingRes, topTitlesRes, topCompaniesRes] = await Promise.all([
      pool.query(`
        SELECT page_type, url_path, city_name, category_name, active_jobs_count
        FROM seo_landing_pages
        WHERE status = 'LIVE' AND active_jobs_count >= 3
        ORDER BY active_jobs_count DESC
        LIMIT 350
      `),
      pool.query(`
        SELECT MIN(title) AS display_title, COUNT(*)::int AS cnt
        FROM scraped_jobs
        WHERE ${SEO_QUALITY_TITLE_FILTER}
          AND status = 'ACTIVE'
          AND is_published = true
          AND LENGTH(TRIM(title)) BETWEEN 5 AND 42
          AND title !~* '(see listing|click here|apply now|view current)'
          AND title ~ '[a-zA-Z]{3,}'
        GROUP BY LOWER(TRIM(title))
        HAVING COUNT(*) >= 8
        ORDER BY COUNT(*) DESC
        LIMIT 140
      `),
      pool.query(`
        SELECT name, active_jobs_count
        FROM scraped_companies
        WHERE COALESCE(active_jobs_count, 0) >= 15
          AND name NOT LIKE '%...'
          AND LENGTH(TRIM(name)) BETWEEN 2 AND 38
          AND name ~ '[a-zA-Z]{2,}'
        ORDER BY active_jobs_count DESC
        LIMIT 75
      `),
    ]);

    let jobDbCount = 0;
    const addDbKw = (keyword, intent, pageUrl, signal) => {
      if (!isCleanSearchTerm(keyword)) return;
      jobDbCount++;
      entries.push({
        keyword,
        source: 'Job Database',
        intent,
        page_url: pageUrl,
        discovered_date: todayIso,
        impressions: 0,
        clicks: 0,
        ctr: 0,
        avg_position: 0,
        search_volume_signal: Math.max(1, Math.round(Number(signal || 1))),
      });
    };

    // 3a. Landing pages -> Job Intent + Category/City Salary Intent
    const categoryCitySample = [];
    for (const lp of landingRes.rows || []) {
      const cnt = Number(lp.active_jobs_count || 0);
      if (lp.page_type === 'city' && lp.city_name) {
        addDbKw(`jobs in ${lp.city_name}`, 'Job', lp.url_path, cnt);
      } else if (lp.page_type === 'category' && lp.category_name) {
        addDbKw(`${lp.category_name} jobs`, 'Job', lp.url_path, cnt);
      } else if (lp.page_type === 'category_city' && lp.category_name && lp.city_name) {
        addDbKw(`${lp.category_name} jobs in ${lp.city_name}`, 'Job', lp.url_path, cnt);
        if (categoryCitySample.length < 45) categoryCitySample.push(lp);
      }
    }

    // 3b. Top Job Titles from scraped_jobs -> Job + Resume + Salary + Interview
    const roleSet = new Map();
    for (const cat of SEO_CATEGORIES_CATALOG) {
      roleSet.set(cat.name.toLowerCase(), { name: cat.name, cnt: 500, url: `/${cat.slug}-jobs` });
    }
    for (const row of topTitlesRes.rows || []) {
      const clean = cleanJobTitleDisplay(row.display_title || '');
      if (!isCleanSearchTerm(clean) || clean.length > 42) continue;
      const lower = clean.toLowerCase();
      if (!roleSet.has(lower)) {
        roleSet.set(lower, { name: clean, cnt: Number(row.cnt || 10), url: `/jobs?search=${encodeURIComponent(clean)}` });
      }
      const jobKw = /\bjobs?\b/i.test(clean) ? clean : `${clean} jobs`;
      addDbKw(jobKw, 'Job', `/jobs?search=${encodeURIComponent(clean)}`, row.cnt);
    }

    const rolesList = Array.from(roleSet.values());
    for (const r of rolesList.slice(0, 75)) {
      addDbKw(`${r.name} resume`, 'Resume', '/resume-check', r.cnt);
      if (rolesList.indexOf(r) < 55) {
        addDbKw(`${r.name} resume skills`, 'Resume', '/resume-check', r.cnt);
      }
    }
    for (const r of rolesList.slice(0, 70)) {
      addDbKw(`${r.name} salary in India`, 'Salary', r.url, r.cnt);
    }
    for (const lp of categoryCitySample) {
      addDbKw(`${lp.category_name} salary in ${lp.city_name}`, 'Salary', lp.url_path, lp.active_jobs_count);
    }
    for (const r of rolesList.slice(0, 70)) {
      addDbKw(`${r.name} interview questions`, 'Interview', r.url, r.cnt);
    }

    // 3c. Top Hiring Companies -> Job & Interview intents
    for (const comp of topCompaniesRes.rows || []) {
      const name = cleanCompanyNameDisplay(comp.name);
      if (!isCleanSearchTerm(name)) continue;
      const compUrl = `/company-${encodeURIComponent(slugifyText(name, 60))}-jobs`;
      addDbKw(`${name} jobs`, 'Job', compUrl, comp.active_jobs_count);
      if ((topCompaniesRes.rows || []).indexOf(comp) < 40) {
        addDbKw(`${name} interview questions`, 'Interview', compUrl, comp.active_jobs_count);
      }
    }

    const totalSaved = await upsertKeywordBatch(entries, runId);

    const gscCount = gscDedup.size;
    const notes = `${gscStatusNote}Synced ${gscCount} GSC + ${searchBoxCount} Search Box + ${jobDbCount} Job DB keyword candidates (${totalSaved} unique saved).`.trim();
    await pool.query(
      `UPDATE seo_keyword_runs
       SET status = 'SUCCESS', gsc_count = $1, search_box_count = $2, job_db_count = $3, total_saved = $4, notes = $5, finished_at = NOW()
       WHERE run_id = $6`,
      [gscCount, searchBoxCount, jobDbCount, totalSaved, notes, runId]
    );

    return {
      success: true,
      runId,
      gscCount,
      searchBoxCount,
      jobDbCount,
      totalSaved,
      notes,
    };
  } catch (err) {
    await pool.query(
      `UPDATE seo_keyword_runs SET status = 'FAILED', notes = $1, finished_at = NOW() WHERE run_id = $2`,
      [String(err?.message || err).slice(0, 500), runId]
    ).catch(() => {});
    throw err;
  }
}

function buildKeywordsWhere({ intent = 'all', source = 'all', search = '' } = {}) {
  const wheres = ['1=1'];
  const params = [];
  if (intent && intent !== 'all') {
    params.push(intent);
    wheres.push(`intent = $${params.length}`);
  }
  if (source && source !== 'all') {
    params.push(source);
    wheres.push(`source = $${params.length}`);
  }
  const q = String(search || '').trim();
  if (q) {
    params.push(`%${q}%`);
    wheres.push(`(keyword ILIKE $${params.length} OR page_url ILIKE $${params.length})`);
  }
  return { whereSql: wheres.join(' AND '), params };
}

export async function listDiscoveredKeywords({
  page = 1,
  pageSize = 20,
  intent = 'all',
  source = 'all',
  search = '',
  sort = 'signal',
} = {}) {
  await ensureGrowthKeywordTables();
  const safePage = Math.max(1, parseInt(page, 10) || 1);
  const safeSize = Math.min(100, Math.max(10, parseInt(pageSize, 10) || 20));
  const offset = (safePage - 1) * safeSize;

  const { whereSql, params } = buildKeywordsWhere({ intent, source, search });
  const orderSql =
    sort === 'impressions'
      ? 'impressions DESC, clicks DESC, search_volume_signal DESC, id DESC'
      : sort === 'newest'
        ? 'discovered_date DESC, updated_at DESC, id DESC'
        : sort === 'alpha'
          ? 'keyword ASC, id ASC'
          : 'search_volume_signal DESC, impressions DESC, clicks DESC, id DESC';

  const [countRes, itemsRes, summaryRes, runsRes, searchCountRes] = await Promise.all([
    pool.query(`SELECT COUNT(*)::int AS cnt FROM seo_keywords WHERE ${whereSql}`, params),
    pool.query(
      `SELECT id, keyword, source, intent, page_url, TO_CHAR(discovered_date, 'YYYY-MM-DD') AS discovered_date,
              impressions, clicks, ctr, avg_position, search_volume_signal, run_id, updated_at
       FROM seo_keywords
       WHERE ${whereSql}
       ORDER BY ${orderSql}
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, safeSize, offset]
    ),
    pool.query(`
      SELECT
        COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE intent = 'Job')::int AS job_cnt,
        COUNT(*) FILTER (WHERE intent = 'Resume')::int AS resume_cnt,
        COUNT(*) FILTER (WHERE intent = 'Salary')::int AS salary_cnt,
        COUNT(*) FILTER (WHERE intent = 'Interview')::int AS interview_cnt,
        COUNT(*) FILTER (WHERE source = 'Google Search Console')::int AS gsc_cnt,
        COUNT(*) FILTER (WHERE source = 'Website Search Box')::int AS search_box_cnt,
        COUNT(*) FILTER (WHERE source = 'Job Database')::int AS job_db_cnt
      FROM seo_keywords
    `),
    pool.query(`
      SELECT run_id, trigger_type, status, gsc_count, search_box_count, job_db_count, total_saved, notes, started_at, finished_at
      FROM seo_keyword_runs
      ORDER BY id DESC
      LIMIT 8
    `),
    pool.query(`SELECT COUNT(*)::int AS cnt FROM seo_site_searches`),
  ]);

  const totalItems = Number(countRes.rows[0]?.cnt || 0);
  const s = summaryRes.rows[0] || {};
  const runs = runsRes.rows || [];

  return {
    success: true,
    summary: {
      totalKeywords: Number(s.total || 0),
      byIntent: {
        Job: Number(s.job_cnt || 0),
        Resume: Number(s.resume_cnt || 0),
        Salary: Number(s.salary_cnt || 0),
        Interview: Number(s.interview_cnt || 0),
      },
      bySource: {
        gsc: Number(s.gsc_cnt || 0),
        searchBox: Number(s.search_box_cnt || 0),
        jobDb: Number(s.job_db_cnt || 0),
      },
      siteSearchesLogged: Number(searchCountRes.rows[0]?.cnt || 0),
      latestRun: runs[0] || null,
    },
    runs,
    items: (itemsRes.rows || []).map((r) => ({
      ...r,
      fullUrl: r.page_url?.startsWith('http') ? r.page_url : `${BASE_ORIGIN}${r.page_url || '/'}`,
    })),
    pagination: {
      page: safePage,
      pageSize: safeSize,
      totalItems,
      totalPages: Math.max(1, Math.ceil(totalItems / safeSize)),
    },
  };
}

function csvEscape(v) {
  const str = String(v ?? '');
  return /[",\r\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
}

export async function exportDiscoveredKeywordsCsv({ intent = 'all', source = 'all', search = '' } = {}) {
  await ensureGrowthKeywordTables();
  const { whereSql, params } = buildKeywordsWhere({ intent, source, search });
  const { rows } = await pool.query(
    `SELECT keyword, intent, source, page_url, TO_CHAR(discovered_date, 'YYYY-MM-DD') AS discovered_date,
            impressions, clicks, ctr, avg_position, search_volume_signal, run_id
     FROM seo_keywords
     WHERE ${whereSql}
     ORDER BY search_volume_signal DESC, impressions DESC, id DESC
     LIMIT 5000`,
    params
  );

  const header = ['Keyword', 'Intent', 'Source', 'Page URL', 'Date', 'Impressions', 'Clicks', 'CTR (%)', 'Avg Position', 'Signal', 'Run ID'];
  const lines = [
    header.join(','),
    ...(rows || []).map((r) =>
      [
        r.keyword,
        r.intent,
        r.source,
        r.page_url?.startsWith('http') ? r.page_url : `${BASE_ORIGIN}${r.page_url || '/'}`,
        r.discovered_date,
        r.impressions,
        r.clicks,
        r.ctr,
        r.avg_position,
        r.search_volume_signal,
        r.run_id || '',
      ]
        .map(csvEscape)
        .join(',')
    ),
  ];
  return lines.join('\r\n');
}
