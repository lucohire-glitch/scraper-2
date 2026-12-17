import { Readable } from 'stream';
import { load as cheerioLoad } from 'cheerio';
import { parseSitemap, parseSitemapIndex } from 'sitemap';
import { pool } from '../config/db.js';
import { computeImmutableJobSlug } from './seoHealthService.js';

const BASE_ORIGIN = 'https://lucohire.com';
let _weeklyTableReady = null;

/**
 * Ensures the Phase 5 weekly health report table exists in PostgreSQL.
 */
export async function ensureWeeklyHealthTables() {
  if (_weeklyTableReady) return _weeklyTableReady;
  _weeklyTableReady = pool
    .query(`
      CREATE TABLE IF NOT EXISTS seo_weekly_health_reports (
        id SERIAL PRIMARY KEY,
        run_id VARCHAR(64) NOT NULL UNIQUE,
        trigger_type VARCHAR(32) NOT NULL DEFAULT 'manual',
        overall_status VARCHAR(16) NOT NULL DEFAULT 'GREEN',
        pagespeed_status VARCHAR(16) NOT NULL DEFAULT 'GREEN',
        broken_links_status VARCHAR(16) NOT NULL DEFAULT 'GREEN',
        sitemap_status VARCHAR(16) NOT NULL DEFAULT 'GREEN',
        schema_status VARCHAR(16) NOT NULL DEFAULT 'GREEN',
        pagespeed_avg_score INT DEFAULT 0,
        links_checked_count INT DEFAULT 0,
        broken_links_count INT DEFAULT 0,
        sitemaps_checked_count INT DEFAULT 0,
        sitemap_urls_count INT DEFAULT 0,
        schemas_checked_count INT DEFAULT 0,
        schema_errors_count INT DEFAULT 0,
        report_json JSONB NOT NULL DEFAULT '{}'::jsonb,
        summary_notes TEXT DEFAULT '',
        started_at TIMESTAMPTZ DEFAULT NOW(),
        finished_at TIMESTAMPTZ
      );
      CREATE INDEX IF NOT EXISTS idx_seo_weekly_health_started ON seo_weekly_health_reports (started_at DESC);
    `)
    .catch((err) => {
      _weeklyTableReady = null;
      throw err;
    });
  return _weeklyTableReady;
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 15000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        'User-Agent': 'LucoHireWeeklyHealthBot/1.0 (+https://lucohire.com)',
        ...(options.headers || {}),
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

async function runSinglePageSpeedAudit(target, apiKey) {
  const qs = new URLSearchParams({
    url: target.url,
    strategy: 'mobile',
    category: 'performance',
  });
  qs.append('category', 'seo');
  if (apiKey) qs.set('key', apiKey);

  try {
    const resp = await fetchWithTimeout(
      `https://www.googleapis.com/pagespeedonline/v5/runPagespeed?${qs.toString()}`,
      {},
      65000
    );
    const data = await resp.json().catch(() => ({}));
    const rawPerf = data?.lighthouseResult?.categories?.performance?.score;
    const rawSeo = data?.lighthouseResult?.categories?.seo?.score;
    const perfScore = typeof rawPerf === 'number' ? Math.round(rawPerf * 100) : null;
    const seoScore = typeof rawSeo === 'number' ? Math.round(rawSeo * 100) : null;
    const audits = data?.lighthouseResult?.audits || {};
    const lcp = audits['largest-contentful-paint']?.displayValue || '';
    const cls = audits['cumulative-layout-shift']?.displayValue || '';
    const clsNumeric = typeof audits['cumulative-layout-shift']?.numericValue === 'number'
      ? audits['cumulative-layout-shift'].numericValue
      : (parseFloat(cls) || 0);
    const fcp = audits['first-contentful-paint']?.displayValue || '';
    const ok = resp.ok && perfScore !== null;
    const errMsg = !resp.ok
      ? String(data?.error?.message || `HTTP ${resp.status}`).slice(0, 160)
      : clsNumeric > 0.1
        ? `CLS ${clsNumeric} > 0.10 threshold`
        : '';

    return {
      key: target.key,
      label: target.label,
      url: target.url,
      performanceScore: perfScore,
      seoScore,
      lcp,
      cls,
      clsNumeric: Math.round(clsNumeric * 1000) / 1000,
      fcp,
      ok,
      status: ok && perfScore >= 60 && clsNumeric <= 0.1 ? 'GREEN' : 'RED',
      error: errMsg,
    };
  } catch (err) {
    return {
      key: target.key,
      label: target.label,
      url: target.url,
      performanceScore: null,
      seoScore: null,
      lcp: '',
      cls: '',
      fcp: '',
      ok: false,
      status: 'RED',
      error: String(err?.message || 'PageSpeed timeout').slice(0, 160),
    };
  }
}

async function auditPageSpeedTargets(sampleCityPath, sampleJobPath) {
  const targets = [
    { key: 'home', label: 'Home Page', url: `${BASE_ORIGIN}/` },
    { key: 'city', label: 'City / Category Page', url: `${BASE_ORIGIN}${sampleCityPath}` },
    { key: 'job', label: 'Active Job Detail', url: `${BASE_ORIGIN}${sampleJobPath}` },
    { key: 'guide', label: 'Content Guide (Phase 4)', url: `${BASE_ORIGIN}/resume-examples/software-engineer` },
  ];

  const apiKey = String(process.env.PAGESPEED_API_KEY || '').trim();
  const results = [];
  for (let i = 0; i < targets.length; i += 1) {
    const chunk = targets.slice(i, i + 1);
    const settled = await Promise.all(chunk.map((t) => runSinglePageSpeedAudit(t, apiKey)));
    results.push(...settled);
  }

  const validScores = results.map((r) => r.performanceScore).filter((s) => typeof s === 'number');
  const avgPerformanceScore = validScores.length > 0
    ? Math.round(validScores.reduce((a, b) => a + b, 0) / validScores.length)
    : 0;
  const minPerformanceScore = validScores.length > 0 ? Math.min(...validScores) : 0;
  const allGreen = results.every((r) => r.ok && r.status === 'GREEN');
  const status = allGreen && avgPerformanceScore >= 70 && minPerformanceScore >= 50 ? 'GREEN' : 'RED';

  // Keep Phase 1 PageSpeed cache fresh alongside Phase 5
  const legacyPayload = {
    results: results.map((r) => ({
      key: r.key,
      label: r.label,
      url: r.url,
      score: r.performanceScore,
      lcp: r.lcp,
      cls: r.cls,
      ok: r.ok,
      error: r.error,
    })),
    checkedAt: new Date().toISOString(),
  };
  await pool
    .query(`INSERT INTO seo_technical_checks (check_type, payload) VALUES ('pagespeed', $1)`, [
      JSON.stringify(legacyPayload),
    ])
    .catch(() => {});

  return {
    status,
    avgPerformanceScore,
    minPerformanceScore,
    targets: results,
  };
}

function normalizeInternalPath(href) {
  const raw = String(href || '').trim();
  if (!raw || raw.startsWith('#') || /^(mailto:|tel:|javascript:)/i.test(raw)) return null;
  let pathOnly = raw;
  if (raw.startsWith('https://lucohire.com') || raw.startsWith('http://lucohire.com')) {
    try {
      const u = new URL(raw);
      pathOnly = u.pathname || '/';
    } catch {
      return null;
    }
  } else if (/^https?:\/\//i.test(raw) || raw.startsWith('//')) {
    return null;
  }
  pathOnly = pathOnly.split('#')[0].split('?')[0].trim();
  if (!pathOnly.startsWith('/')) return null;
  if (pathOnly.startsWith('/api/') || pathOnly.startsWith('/assets/') || pathOnly.startsWith('/admin')) return null;
  return pathOnly.length > 1 ? pathOnly.replace(/\/+$/, '') : '/';
}

async function auditBrokenLinksAndRobots(seedPaths) {
  let robotsStatus = 0;
  let robotsOk = false;
  try {
    const r = await fetchWithTimeout(`${BASE_ORIGIN}/robots.txt`, {}, 10000);
    robotsStatus = r.status;
    const txt = await r.text();
    robotsOk = r.status === 200 && /sitemap:\s*https:\/\/lucohire\.com\/sitemap\.xml/i.test(txt);
  } catch {}

  const discoveredLinks = new Map();
  for (const sp of seedPaths) {
    discoveredLinks.set(sp, `${BASE_ORIGIN}${sp}`);
  }

  const noindexMistakes = [];
  for (const sp of seedPaths) {
    try {
      const resp = await fetchWithTimeout(`${BASE_ORIGIN}${sp}`, { redirect: 'follow' }, 10000);
      if (!resp.ok) continue;
      const html = await resp.text();
      const $ = cheerioLoad(html);
      const robotsMeta = ($('meta[name="robots"]').attr('content') || '').toLowerCase();
      if (robotsMeta.includes('noindex')) {
        noindexMistakes.push({ url: `${BASE_ORIGIN}${sp}`, robotsMeta });
      }
      $('a[href]').each((_idx, el) => {
        const clean = normalizeInternalPath($(el).attr('href'));
        if (clean && !discoveredLinks.has(clean)) {
          discoveredLinks.set(clean, `${BASE_ORIGIN}${sp}`);
        }
      });
    } catch {}
  }

  const urlsToVerify = Array.from(discoveredLinks.entries()).slice(0, 60);
  const brokenLinks = [];
  const checkedSamples = [];

  for (let i = 0; i < urlsToVerify.length; i += 4) {
    const batch = urlsToVerify.slice(i, i + 4);
    const results = await Promise.all(
      batch.map(async ([relPath, sourcePage]) => {
        const fullUrl = `${BASE_ORIGIN}${relPath}`;
        try {
          const resp = await fetchWithTimeout(fullUrl, { redirect: 'manual' }, 15000);
          return {
            url: fullUrl,
            relPath,
            sourcePage,
            statusCode: resp.status,
            ok: resp.status >= 200 && resp.status < 400,
          };
        } catch (err) {
          return {
            url: fullUrl,
            relPath,
            sourcePage,
            statusCode: 0,
            ok: false,
            error: String(err?.message || 'Fetch error').slice(0, 120),
          };
        }
      })
    );

    for (const item of results) {
      if (!item.ok) {
        brokenLinks.push(item);
      } else {
        checkedSamples.push(item);
      }
    }
  }

  const status =
    brokenLinks.length === 0 && noindexMistakes.length === 0 && robotsOk && urlsToVerify.length >= 15
      ? 'GREEN'
      : 'RED';

  return {
    status,
    robotsStatus,
    robotsOk,
    linksCheckedCount: urlsToVerify.length,
    brokenLinksCount: brokenLinks.length,
    brokenLinks,
    noindexMistakes,
    checkedSamples,
  };
}

function parseMaxLastmod(entries) {
  let latestMs = 0;
  let latestIso = '';
  for (const e of entries || []) {
    if (!e?.lastmod) continue;
    const ms = Date.parse(e.lastmod);
    if (!Number.isNaN(ms) && ms > latestMs) {
      latestMs = ms;
      latestIso = new Date(ms).toISOString().slice(0, 10);
    }
  }
  const ageDays = latestMs > 0 ? Math.max(0, Math.round((Date.now() - latestMs) / 86400000)) : 999;
  return { latestIso, ageDays };
}

async function auditSingleSitemap(pathUrl, isIndex = false) {
  const fullUrl = `${BASE_ORIGIN}${pathUrl}`;
  try {
    const resp = await fetchWithTimeout(fullUrl, {}, 25000);
    const xml = await resp.text();
    const trimmed = xml.trim();
    if (!resp.ok || !trimmed.startsWith('<')) {
      return {
        url: fullUrl,
        path: pathUrl,
        type: isIndex ? 'index' : 'urlset',
        httpStatus: resp.status,
        validXml: false,
        urlCount: 0,
        latestLastmod: '',
        ageDays: 999,
        isFresh: false,
        status: 'RED',
        error: `HTTP ${resp.status}`,
      };
    }

    if (isIndex) {
      const entries = await parseSitemapIndex(Readable.from([xml]));
      const { latestIso, ageDays } = parseMaxLastmod(entries);
      const isFresh = ageDays <= 7;
      const ok = resp.status === 200 && Array.isArray(entries) && entries.length > 0 && isFresh;
      return {
        url: fullUrl,
        path: pathUrl,
        type: 'index',
        httpStatus: resp.status,
        validXml: true,
        urlCount: entries.length,
        latestLastmod: latestIso,
        ageDays,
        isFresh,
        childLocs: entries.map((e) => e.url),
        status: ok ? 'GREEN' : 'RED',
        error: ok ? '' : entries.length === 0 ? 'Empty sitemap index' : `Stale lastmod (${ageDays}d)`,
      };
    }

    // For large job shard urlsets (up to 50k URLs), avoid slow DOM parsing when clean <urlset> structure is intact
    if (xml.length > 600000) {
      const hasUrlset = /<urlset\b[^>]*>[\s\S]*<\/urlset>\s*$/i.test(trimmed);
      const urlMatches = xml.match(/<url>/gi) || [];
      const modMatches = xml.match(/<lastmod>([^<]+)<\/lastmod>/gi) || [];
      let latestMs = 0;
      let latestIso = '';
      for (const m of modMatches.slice(0, 200)) {
        const val = m.replace(/<\/?lastmod>/gi, '').trim();
        const ms = Date.parse(val);
        if (!Number.isNaN(ms) && ms > latestMs) {
          latestMs = ms;
          latestIso = new Date(ms).toISOString().slice(0, 10);
        }
      }
      const ageDays = latestMs > 0 ? Math.max(0, Math.round((Date.now() - latestMs) / 86400000)) : 999;
      const isFresh = ageDays <= 7;
      const ok = resp.status === 200 && hasUrlset && urlMatches.length > 0 && isFresh;
      return {
        url: fullUrl,
        path: pathUrl,
        type: 'urlset',
        httpStatus: resp.status,
        validXml: hasUrlset,
        urlCount: urlMatches.length,
        latestLastmod: latestIso,
        ageDays,
        isFresh,
        status: ok ? 'GREEN' : 'RED',
        error: ok ? '' : !hasUrlset ? 'Malformed urlset XML' : urlMatches.length === 0 ? 'Empty sitemap' : `Stale lastmod (${ageDays}d)`,
      };
    }

    const entries = await parseSitemap(Readable.from([xml]));
    const { latestIso, ageDays } = parseMaxLastmod(entries);
    const isFresh = ageDays <= 7;
    const ok = resp.status === 200 && Array.isArray(entries) && entries.length > 0 && isFresh;

    return {
      url: fullUrl,
      path: pathUrl,
      type: 'urlset',
      httpStatus: resp.status,
      validXml: true,
      urlCount: entries.length,
      latestLastmod: latestIso,
      ageDays,
      isFresh,
      status: ok ? 'GREEN' : 'RED',
      error: ok ? '' : entries.length === 0 ? 'Empty sitemap' : `Stale lastmod (${ageDays}d)`,
    };
  } catch (err) {
    return {
      url: fullUrl,
      path: pathUrl,
      type: isIndex ? 'index' : 'urlset',
      httpStatus: 0,
      validXml: false,
      urlCount: 0,
      latestLastmod: '',
      ageDays: 999,
      isFresh: false,
      status: 'RED',
      error: String(err?.message || 'XML parse failed').slice(0, 140),
    };
  }
}

async function auditSitemapsFreshness() {
  const indexRow = await auditSingleSitemap('/sitemap.xml', true);
  const rawChildLocs = Array.isArray(indexRow.childLocs) ? indexRow.childLocs : [];

  const childPaths = rawChildLocs
    .map((loc) => {
      try {
        return new URL(loc).pathname;
      } catch {
        return '';
      }
    })
    .filter(Boolean);

  // Fallback only if index couldn't be parsed
  const pathsToAudit = childPaths.length > 0
    ? childPaths
    : ['/sitemap-static.xml', '/sitemap-cities.xml', '/sitemap-guides.xml', '/sitemap-jobs-1.xml'];

  const childResults = [];
  for (let i = 0; i < pathsToAudit.length; i += 4) {
    const batch = pathsToAudit.slice(i, i + 4);
    const settled = await Promise.all(batch.map((p) => auditSingleSitemap(p, false)));
    childResults.push(...settled);
  }

  const childLocSet = new Set(rawChildLocs);
  const requiredChildren = [
    `${BASE_ORIGIN}/sitemap-static.xml`,
    `${BASE_ORIGIN}/sitemap-cities.xml`,
    `${BASE_ORIGIN}/sitemap-guides.xml`,
    `${BASE_ORIGIN}/sitemap-jobs-1.xml`,
  ];
  const missingInIndex = requiredChildren.filter((u) => !childLocSet.has(u));
  if (missingInIndex.length > 0 && indexRow.status === 'GREEN') {
    indexRow.status = 'RED';
    indexRow.error = `Missing in index: ${missingInIndex.join(', ')}`;
  }

  const totalUrlsSampled = childResults.reduce((sum, r) => sum + Number(r.urlCount || 0), 0);
  const validChildCount = childResults.filter((r) => r.status === 'GREEN').length;
  const { childLocs: _drop, ...cleanIndex } = indexRow;
  const allSitemaps = [cleanIndex, ...childResults];
  const status = cleanIndex.status === 'GREEN' && validChildCount === childResults.length && childResults.length > 0 ? 'GREEN' : 'RED';

  return {
    status,
    indexChildCount: childResults.length,
    validChildCount,
    sitemapsCheckedCount: childResults.length,
    totalUrlsSampled,
    missingInIndex,
    sitemaps: allSitemaps,
  };
}

function collectJsonLdNodes($) {
  const nodes = [];
  const parseErrors = [];

  $('script[type="application/ld+json"]').each((idx, el) => {
    const raw = $(el).html() || '';
    if (!raw.trim()) return;
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (item && typeof item === 'object') nodes.push(item);
        }
      } else if (parsed && Array.isArray(parsed['@graph'])) {
        for (const item of parsed['@graph']) {
          if (item && typeof item === 'object') nodes.push(item);
        }
      } else if (parsed && typeof parsed === 'object') {
        nodes.push(parsed);
      }
    } catch (err) {
      parseErrors.push(`JSON-LD block #${idx + 1} invalid JSON: ${err.message}`);
    }
  });

  return { nodes, parseErrors };
}

function validateSchemaByArchetype(archetype, nodes) {
  const missing = [];
  const types = Array.from(
    new Set(
      nodes.flatMap((n) => (Array.isArray(n['@type']) ? n['@type'] : [n['@type']])).filter(Boolean)
    )
  );

  const findByType = (t) =>
    nodes.find((n) => (Array.isArray(n['@type']) ? n['@type'].includes(t) : n['@type'] === t));

  if (archetype === 'Homepage') {
    if (!findByType('Organization') && !findByType('WebSite')) {
      missing.push('Missing Organization or WebSite schema');
    }
  } else if (archetype === 'Job Detail') {
    const jp = findByType('JobPosting');
    if (!jp) {
      missing.push('Missing JobPosting schema');
    } else {
      if (!jp.title) missing.push('JobPosting.title');
      if (!jp.description) missing.push('JobPosting.description');
      if (!jp.datePosted) missing.push('JobPosting.datePosted');
      if (!jp.hiringOrganization?.name) missing.push('JobPosting.hiringOrganization.name');
      if (!jp.jobLocation && !jp.jobLocationType) missing.push('JobPosting.jobLocation');
    }
    const bc = findByType('BreadcrumbList');
    if (!bc || !Array.isArray(bc.itemListElement) || bc.itemListElement.length < 2) {
      missing.push('BreadcrumbList (>=2 items)');
    }
  } else if (archetype === 'City / Category Page' || archetype === 'Company Page') {
    const bc = findByType('BreadcrumbList');
    if (!bc || !Array.isArray(bc.itemListElement) || bc.itemListElement.length < 2) {
      missing.push('BreadcrumbList (>=2 items)');
    }
  } else if (archetype === 'Content Guide') {
    const art = findByType('Article');
    const faq = findByType('FAQPage');
    const bc = findByType('BreadcrumbList');
    if (!art || !art.headline) missing.push('Article.headline');
    if (!faq || !Array.isArray(faq.mainEntity) || faq.mainEntity.length === 0) missing.push('FAQPage.mainEntity');
    if (!bc || !Array.isArray(bc.itemListElement) || bc.itemListElement.length < 2) {
      missing.push('BreadcrumbList (>=2 items)');
    }
  }

  return { detectedTypes: types, missingFields: missing };
}

async function auditJsonLdSchemas(schemaTargets) {
  const results = await Promise.all(
    schemaTargets.map(async (target) => {
      const fullUrl = `${BASE_ORIGIN}${target.path}`;
      try {
        const resp = await fetchWithTimeout(fullUrl, { redirect: 'follow' }, 12000);
        const html = await resp.text();
        if (!resp.ok) {
          return {
            archetype: target.archetype,
            url: fullUrl,
            httpStatus: resp.status,
            detectedTypes: [],
            missingFields: [`HTTP ${resp.status}`],
            parseErrors: [],
            status: 'RED',
          };
        }
        const $ = cheerioLoad(html);
        const { nodes, parseErrors } = collectJsonLdNodes($);
        const { detectedTypes, missingFields } = validateSchemaByArchetype(target.archetype, nodes);
        const ok = parseErrors.length === 0 && missingFields.length === 0;
        return {
          archetype: target.archetype,
          url: fullUrl,
          httpStatus: resp.status,
          detectedTypes,
          missingFields,
          parseErrors,
          status: ok ? 'GREEN' : 'RED',
        };
      } catch (err) {
        return {
          archetype: target.archetype,
          url: fullUrl,
          httpStatus: 0,
          detectedTypes: [],
          missingFields: [String(err?.message || 'Schema fetch failed').slice(0, 120)],
          parseErrors: [],
          status: 'RED',
        };
      }
    })
  );

  const schemaErrorsCount = results.filter((r) => r.status !== 'GREEN').length;
  return {
    status: schemaErrorsCount === 0 ? 'GREEN' : 'RED',
    schemasCheckedCount: results.length,
    schemaErrorsCount,
    pages: results,
  };
}

/**
 * Runs all 4 Phase 5 checks (PageSpeed Insights, Broken Links, Sitemap Freshness via sitemap.js, Schema Validation)
 * and persists the Green/Red weekly health report in PostgreSQL.
 */
export async function runWeeklyTechnicalHealthCheck({
  triggerType = 'manual',
  localOrigin = 'http://127.0.0.1:5050',
} = {}) {
  await ensureWeeklyHealthTables();
  const stamp = new Date().toISOString().replace(/[-:T.Z]/g, '').slice(0, 14);
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  const runId = `P5-${stamp}-${rand}`;

  await pool.query(
    `INSERT INTO seo_weekly_health_reports (run_id, trigger_type, overall_status, started_at) VALUES ($1, $2, 'RUNNING', NOW())`,
    [runId, triggerType]
  );

  try {
    const [cityRes, companyRes, jobRes] = await Promise.all([
      pool.query(`
        SELECT url_path
        FROM seo_landing_pages
        WHERE status = 'LIVE' AND active_jobs_count >= 3 AND page_type IN ('city', 'category_city', 'category')
        ORDER BY active_jobs_count DESC
        LIMIT 1
      `),
      pool.query(`
        SELECT url_path
        FROM seo_landing_pages
        WHERE status = 'LIVE' AND active_jobs_count >= 3 AND page_type = 'company'
        ORDER BY active_jobs_count DESC
        LIMIT 1
      `),
      pool.query(`
        SELECT id, seo_slug, title, location, company_name
        FROM scraped_jobs
        WHERE status = 'ACTIVE' AND is_published = true AND LENGTH(TRIM(COALESCE(title, ''))) >= 4
        ORDER BY id DESC
        LIMIT 1
      `),
    ]);

    const sampleCityPath = cityRes.rows[0]?.url_path || '/jobs-in-bangalore';
    const sampleCompanyPath = companyRes.rows[0]?.url_path || '/jobs';
    const sampleJobPath = jobRes.rows[0]
      ? `/jobs/${encodeURIComponent(computeImmutableJobSlug(jobRes.rows[0]))}`
      : '/jobs';

    const seedPaths = Array.from(
      new Set([
        '/',
        '/jobs',
        '/resume-check',
        sampleCityPath,
        sampleCompanyPath,
        sampleJobPath,
        '/resume-examples/software-engineer',
        '/salary-guide/data-analyst',
      ])
    );

    const schemaTargets = [
      { archetype: 'Homepage', path: '/' },
      { archetype: 'Job Detail', path: sampleJobPath },
      { archetype: 'City / Category Page', path: sampleCityPath },
      { archetype: 'Company Page', path: sampleCompanyPath },
      { archetype: 'Content Guide', path: '/interview-questions/python-developer' },
    ];

    // Audit sitemaps first so CPU/network stays free for external Google PageSpeed Insights checks
    const sitemaps = await auditSitemapsFreshness();
    const pagespeed = await auditPageSpeedTargets(sampleCityPath, sampleJobPath);
    const brokenLinks = await auditBrokenLinksAndRobots(seedPaths);
    const schema = await auditJsonLdSchemas(schemaTargets);

    const overallStatus =
      pagespeed.status === 'GREEN' &&
      brokenLinks.status === 'GREEN' &&
      sitemaps.status === 'GREEN' &&
      schema.status === 'GREEN'
        ? 'GREEN'
        : 'RED';

    const summaryNotes = `Overall ${overallStatus} | PageSpeed avg ${pagespeed.avgPerformanceScore}/100 (${pagespeed.status}) | Links ${brokenLinks.linksCheckedCount} checked, ${brokenLinks.brokenLinksCount} broken (${brokenLinks.status}) | Sitemaps ${sitemaps.validChildCount}/${sitemaps.indexChildCount} child sitemaps valid (${sitemaps.totalUrlsSampled.toLocaleString('en-IN')} URLs, ${sitemaps.status}) | Schemas ${schema.schemasCheckedCount - schema.schemaErrorsCount}/${schema.schemasCheckedCount} valid (${schema.status})`;

    const reportJson = {
      checkedAt: new Date().toISOString(),
      localOrigin,
      pagespeed,
      brokenLinks,
      sitemaps,
      schema,
    };

    await pool.query(
      `UPDATE seo_weekly_health_reports
       SET overall_status = $1,
           pagespeed_status = $2,
           broken_links_status = $3,
           sitemap_status = $4,
           schema_status = $5,
           pagespeed_avg_score = $6,
           links_checked_count = $7,
           broken_links_count = $8,
           sitemaps_checked_count = $9,
           sitemap_urls_count = $10,
           schemas_checked_count = $11,
           schema_errors_count = $12,
           report_json = $13,
           summary_notes = $14,
           finished_at = NOW()
       WHERE run_id = $15`,
      [
        overallStatus,
        pagespeed.status,
        brokenLinks.status,
        sitemaps.status,
        schema.status,
        pagespeed.avgPerformanceScore,
        brokenLinks.linksCheckedCount,
        brokenLinks.brokenLinksCount,
        sitemaps.sitemapsCheckedCount,
        sitemaps.totalUrlsSampled,
        schema.schemasCheckedCount,
        schema.schemaErrorsCount,
        JSON.stringify(reportJson),
        summaryNotes,
        runId,
      ]
    );

    return {
      success: true,
      runId,
      triggerType,
      overallStatus,
      pagespeedStatus: pagespeed.status,
      brokenLinksStatus: brokenLinks.status,
      sitemapStatus: sitemaps.status,
      schemaStatus: schema.status,
      pagespeedAvgScore: pagespeed.avgPerformanceScore,
      linksCheckedCount: brokenLinks.linksCheckedCount,
      brokenLinksCount: brokenLinks.brokenLinksCount,
      sitemapsCheckedCount: sitemaps.sitemapsCheckedCount,
      sitemapUrlsCount: sitemaps.totalUrlsSampled,
      schemasCheckedCount: schema.schemasCheckedCount,
      schemaErrorsCount: schema.schemaErrorsCount,
      summaryNotes,
      report: reportJson,
    };
  } catch (err) {
    await pool
      .query(
        `UPDATE seo_weekly_health_reports
         SET overall_status = 'RED', summary_notes = $1, finished_at = NOW()
         WHERE run_id = $2`,
        [String(err?.message || err).slice(0, 480), runId]
      )
      .catch(() => {});
    throw err;
  }
}

export async function getWeeklyHealthDashboardData(limit = 12) {
  await ensureWeeklyHealthTables();
  const safeLimit = Math.min(30, Math.max(1, parseInt(limit, 10) || 12));
  const { rows } = await pool.query(
    `SELECT run_id, trigger_type, overall_status, pagespeed_status, broken_links_status,
            sitemap_status, schema_status, pagespeed_avg_score, links_checked_count,
            broken_links_count, sitemaps_checked_count, sitemap_urls_count,
            schemas_checked_count, schema_errors_count, report_json, summary_notes,
            started_at, finished_at
     FROM seo_weekly_health_reports
     ORDER BY id DESC
     LIMIT $1`,
    [safeLimit]
  );

  const latestRow = rows[0] || null;
  const history = rows.map(({ report_json: _drop, ...summary }) => summary);

  return {
    success: true,
    scheduleInfo: {
      cronExpression: '0 3 * * 0',
      description: 'Automated every Sunday 03:00 UTC via node-cron + PM2',
    },
    latestReport: latestRow,
    history,
  };
}
