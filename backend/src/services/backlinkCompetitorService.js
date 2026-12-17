import { load as cheerioLoad } from 'cheerio';
import { pool } from '../config/db.js';
import {
  BACKLINK_OPPORTUNITIES_CATALOG,
  COMPETITOR_RESEARCH_TARGETS,
} from '../data/backlinkOpportunitiesData.js';

const BASE_ORIGIN = 'https://lucohire.com';
const GSC_LINKS_REPORT_URL = 'https://search.google.com/search-console/links?resource_id=sc-domain:lucohire.com';
let _phase6TablesReady = null;

/**
 * Ensures PostgreSQL tables for Phase 6 Backlinks Outreach, Live Verification,
 * Competitor Research & Gap Audits exist.
 */
export async function ensurePhase6Tables() {
  if (_phase6TablesReady) return _phase6TablesReady;
  _phase6TablesReady = pool
    .query(`
      CREATE TABLE IF NOT EXISTS seo_backlink_opportunities (
        id SERIAL PRIMARY KEY,
        domain VARCHAR(180) NOT NULL,
        site_name VARCHAR(180) NOT NULL,
        opportunity_url VARCHAR(400) NOT NULL UNIQUE,
        category VARCHAR(80) NOT NULL,
        search_dork VARCHAR(280) DEFAULT '',
        target_lucohire_url VARCHAR(220) DEFAULT '/',
        authority_tier VARCHAR(24) DEFAULT 'High',
        pitch_template TEXT DEFAULT '',
        status VARCHAR(32) NOT NULL DEFAULT 'OPPORTUNITY',
        source VARCHAR(32) NOT NULL DEFAULT 'catalog',
        live_backlink_url VARCHAR(400) DEFAULT '',
        anchor_text VARCHAR(220) DEFAULT '',
        rel_type VARCHAR(32) DEFAULT '',
        verified_live BOOLEAN NOT NULL DEFAULT false,
        http_status INT DEFAULT 0,
        notes TEXT DEFAULT '',
        last_checked_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_seo_backlinks_status ON seo_backlink_opportunities (status, verified_live);
      CREATE INDEX IF NOT EXISTS idx_seo_backlinks_cat ON seo_backlink_opportunities (category);

      CREATE TABLE IF NOT EXISTS seo_competitor_audits (
        id SERIAL PRIMARY KEY,
        run_id VARCHAR(64) NOT NULL,
        competitor_name VARCHAR(120) NOT NULL,
        domain VARCHAR(140) NOT NULL,
        segment VARCHAR(80) NOT NULL,
        target_url VARCHAR(320) NOT NULL,
        http_status INT DEFAULT 0,
        page_title VARCHAR(260) DEFAULT '',
        meta_description VARCHAR(400) DEFAULT '',
        h1_text VARCHAR(260) DEFAULT '',
        word_count INT DEFAULT 0,
        internal_links_count INT DEFAULT 0,
        detected_schemas JSONB NOT NULL DEFAULT '[]'::jsonb,
        h2_topics JSONB NOT NULL DEFAULT '[]'::jsonb,
        gaps_json JSONB NOT NULL DEFAULT '[]'::jsonb,
        crawl_status VARCHAR(24) NOT NULL DEFAULT 'SUCCESS',
        error_message VARCHAR(280) DEFAULT '',
        audited_at TIMESTAMPTZ DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_seo_comp_audits_run ON seo_competitor_audits (run_id, id);
      ALTER TABLE seo_competitor_audits ADD COLUMN IF NOT EXISTS da_score VARCHAR(32) DEFAULT '';
      ALTER TABLE seo_competitor_audits ADD COLUMN IF NOT EXISTS da_source VARCHAR(160) DEFAULT '';

      CREATE TABLE IF NOT EXISTS seo_phase6_runs (
        id SERIAL PRIMARY KEY,
        run_id VARCHAR(64) NOT NULL UNIQUE,
        action_type VARCHAR(32) NOT NULL,
        trigger_type VARCHAR(32) NOT NULL DEFAULT 'manual',
        status VARCHAR(24) NOT NULL DEFAULT 'SUCCESS',
        competitors_crawled INT DEFAULT 0,
        competitors_succeeded INT DEFAULT 0,
        total_gaps_found INT DEFAULT 0,
        notes TEXT DEFAULT '',
        started_at TIMESTAMPTZ DEFAULT NOW(),
        finished_at TIMESTAMPTZ
      );
    `)
    .catch((err) => {
      _phase6TablesReady = null;
      throw err;
    });
  return _phase6TablesReady;
}

async function fetchPageHtml(url, timeoutMs = 12000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, {
      signal: controller.signal,
      redirect: 'follow',
      headers: {
        'User-Agent': 'LucoHireResearchBot/1.0 (+https://lucohire.com)',
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      },
    });
    const html = await resp.text().catch(() => '');
    return { ok: resp.ok, status: resp.status, html };
  } finally {
    clearTimeout(timer);
  }
}

function makeRunId(prefix) {
  const stamp = new Date().toISOString().replace(/[-:T.Z]/g, '').slice(0, 14);
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `${prefix}-${stamp}-${rand}`;
}

/**
 * Seeds all 105 real backlink opportunities cleanly without touching user edits.
 */
export async function seedBacklinkOpportunities({ triggerType = 'manual' } = {}) {
  await ensurePhase6Tables();
  const runId = makeRunId('P6-SEED');

  const CHUNK = 35;
  let insertedOrUpdated = 0;
  for (let i = 0; i < BACKLINK_OPPORTUNITIES_CATALOG.length; i += CHUNK) {
    const chunk = BACKLINK_OPPORTUNITIES_CATALOG.slice(i, i + CHUNK);
    const vals = [];
    const phs = [];
    let idx = 1;
    for (const item of chunk) {
      phs.push(`($${idx++}, $${idx++}, $${idx++}, $${idx++}, $${idx++}, $${idx++}, $${idx++}, $${idx++}, 'OPPORTUNITY', 'catalog')`);
      vals.push(
        item.domain,
        item.siteName,
        item.opportunityUrl,
        item.category,
        item.searchDork,
        item.targetLucohireUrl,
        item.authorityTier,
        item.pitchTemplate
      );
    }
    const res = await pool.query(
      `INSERT INTO seo_backlink_opportunities
        (domain, site_name, opportunity_url, category, search_dork, target_lucohire_url, authority_tier, pitch_template, status, source)
       VALUES ${phs.join(', ')}
       ON CONFLICT (opportunity_url) DO NOTHING`,
      vals
    );
    insertedOrUpdated += Number(res.rowCount || 0);
  }

  const totalRes = await pool.query(`SELECT COUNT(*)::int AS cnt FROM seo_backlink_opportunities`);
  const totalCount = Number(totalRes.rows[0]?.cnt || 0);

  await pool.query(
    `INSERT INTO seo_phase6_runs (run_id, action_type, trigger_type, status, notes, finished_at)
     VALUES ($1, 'backlink_seed', $2, 'SUCCESS', $3, NOW())`,
    [runId, triggerType, `Catalog synced (${BACKLINK_OPPORTUNITIES_CATALOG.length} targets, ${insertedOrUpdated} new inserted, ${totalCount} total rows)`]
  );

  return {
    success: true,
    runId,
    insertedCount: insertedOrUpdated,
    totalOpportunities: totalCount,
  };
}

function buildUtmLinkForOpportunity(domain, targetLucohireUrl) {
  const pathClean = String(targetLucohireUrl || '/').startsWith('/') ? targetLucohireUrl : `/${targetLucohireUrl}`;
  const srcClean = encodeURIComponent(String(domain || 'partner').replace(/[^a-z0-9.-]/gi, '-').toLowerCase());
  return `${BASE_ORIGIN}${pathClean}?utm_source=${srcClean}&utm_medium=outreach&utm_campaign=phase6_backlinks`;
}

export async function listBacklinkOpportunitiesAdmin({
  page = 1,
  pageSize = 20,
  category = 'all',
  status = 'all',
  search = '',
} = {}) {
  await ensurePhase6Tables();
  const safePage = Math.max(1, parseInt(page, 10) || 1);
  const safeSize = Math.min(100, Math.max(10, parseInt(pageSize, 10) || 20));
  const offset = (safePage - 1) * safeSize;

  const params = [];
  const wheres = ['1=1'];
  if (category && category !== 'all') {
    params.push(category);
    wheres.push(`category = $${params.length}`);
  }
  if (status && status !== 'all') {
    if (status === 'VERIFIED_REAL') {
      wheres.push(`verified_live = true`);
    } else {
      params.push(status.toUpperCase());
      wheres.push(`status = $${params.length}`);
    }
  }
  const q = String(search || '').trim();
  if (q) {
    params.push(`%${q}%`);
    wheres.push(`(domain ILIKE $${params.length} OR site_name ILIKE $${params.length} OR opportunity_url ILIKE $${params.length} OR search_dork ILIKE $${params.length})`);
  }
  const whereSql = wheres.join(' AND ');

  const [countRes, itemsRes, summaryRes, catRes] = await Promise.all([
    pool.query(`SELECT COUNT(*)::int AS cnt FROM seo_backlink_opportunities WHERE ${whereSql}`, params),
    pool.query(
      `SELECT id, domain, site_name, opportunity_url, category, search_dork, target_lucohire_url,
              authority_tier, pitch_template, status, source, live_backlink_url, anchor_text,
              rel_type, verified_live, http_status, notes, last_checked_at, updated_at
       FROM seo_backlink_opportunities
       WHERE ${whereSql}
       ORDER BY verified_live DESC, (status = 'PUBLISHED') DESC, (status = 'OUTREACH_SENT') DESC, id ASC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, safeSize, offset]
    ),
    pool.query(`
      SELECT
        COUNT(*)::int AS total_opportunities,
        COUNT(*) FILTER (WHERE verified_live = true)::int AS verified_real_backlinks,
        COUNT(*) FILTER (WHERE status = 'OUTREACH_SENT')::int AS outreach_sent_count,
        COUNT(*) FILTER (WHERE status = 'PUBLISHED' AND verified_live = false)::int AS published_unverified_count,
        COUNT(*) FILTER (WHERE source = 'gsc_import')::int AS gsc_imported_count
      FROM seo_backlink_opportunities
    `),
    pool.query(`
      SELECT category, COUNT(*)::int AS cnt
      FROM seo_backlink_opportunities
      GROUP BY category
      ORDER BY cnt DESC
    `),
  ]);

  const totalItems = Number(countRes.rows[0]?.cnt || 0);
  const s = summaryRes.rows[0] || {};

  return {
    success: true,
    summary: {
      totalOpportunities: Number(s.total_opportunities || 0),
      targetOpportunities: 100,
      verifiedRealBacklinks: Number(s.verified_real_backlinks || 0),
      targetRealBacklinks: 20,
      outreachSentCount: Number(s.outreach_sent_count || 0),
      publishedUnverifiedCount: Number(s.published_unverified_count || 0),
      gscImportedCount: Number(s.gsc_imported_count || 0),
      gscLinksReportUrl: GSC_LINKS_REPORT_URL,
      byCategory: catRes.rows || [],
    },
    items: (itemsRes.rows || []).map((row) => {
      const utmTrackedUrl = buildUtmLinkForOpportunity(row.domain, row.target_lucohire_url);
      const rawPitch = String(row.pitch_template || '');
      const pitchWithUtm = rawPitch.includes('utm_source=')
        ? rawPitch
        : rawPitch.replace(new RegExp(`https://lucohire\\.com${String(row.target_lucohire_url || '/').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'g'), utmTrackedUrl);
      return {
        ...row,
        utm_tracked_url: utmTrackedUrl,
        pitch_template: pitchWithUtm,
      };
    }),
    pagination: {
      page: safePage,
      pageSize: safeSize,
      totalItems,
      totalPages: Math.max(1, Math.ceil(totalItems / safeSize)),
    },
  };
}

export async function createBacklinkOpportunity(payload = {}) {
  await ensurePhase6Tables();
  const oppUrl = String(payload.opportunityUrl || '').trim();
  if (!/^https?:\/\//i.test(oppUrl)) {
    throw new Error('Valid http/https opportunity URL is required');
  }
  const u = new URL(oppUrl);
  const domain = String(payload.domain || u.hostname.replace(/^www\./i, '')).trim();
  const siteName = String(payload.siteName || domain).trim();
  const category = String(payload.category || 'Guest Post (Write for Us)').trim();
  const targetLucohireUrl = String(payload.targetLucohireUrl || '/').trim() || '/';
  const liveUrl = String(payload.liveBacklinkUrl || '').trim();
  const status = String(payload.status || (liveUrl ? 'PUBLISHED' : 'OPPORTUNITY')).toUpperCase();
  const pitchTemplate =
    String(payload.pitchTemplate || '').trim() ||
    `Hi ${siteName} Team,\n\nSharing an original Indian hiring/career resource from LucoHire: https://lucohire.com${targetLucohireUrl}\n\nBest regards,\nLucoHire`;

  const { rows } = await pool.query(
    `INSERT INTO seo_backlink_opportunities
      (domain, site_name, opportunity_url, category, search_dork, target_lucohire_url, authority_tier, pitch_template, status, source, live_backlink_url, anchor_text)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'manual', $10, $11)
     ON CONFLICT (opportunity_url) DO UPDATE SET
       live_backlink_url = COALESCE(NULLIF(EXCLUDED.live_backlink_url, ''), seo_backlink_opportunities.live_backlink_url),
       status = EXCLUDED.status,
       updated_at = NOW()
     RETURNING *`,
    [
      domain,
      siteName,
      oppUrl,
      category,
      String(payload.searchDork || ''),
      targetLucohireUrl,
      String(payload.authorityTier || 'Medium'),
      pitchTemplate,
      status,
      liveUrl,
      String(payload.anchorText || ''),
    ]
  );

  return { success: true, item: rows[0] };
}

export async function updateBacklinkOpportunity(id, updates = {}) {
  await ensurePhase6Tables();
  const rowId = parseInt(id, 10);
  if (!rowId) throw new Error('Valid opportunity ID required');

  const fields = [];
  const params = [];
  if (updates.status !== undefined) {
    params.push(String(updates.status).toUpperCase());
    fields.push(`status = $${params.length}`);
  }
  if (updates.liveBacklinkUrl !== undefined) {
    params.push(String(updates.liveBacklinkUrl || '').trim());
    fields.push(`live_backlink_url = $${params.length}`);
  }
  if (updates.anchorText !== undefined) {
    params.push(String(updates.anchorText || '').trim());
    fields.push(`anchor_text = $${params.length}`);
  }
  if (updates.notes !== undefined) {
    params.push(String(updates.notes || '').trim());
    fields.push(`notes = $${params.length}`);
  }
  if (fields.length === 0) throw new Error('No fields provided to update');

  params.push(rowId);
  const { rows } = await pool.query(
    `UPDATE seo_backlink_opportunities
     SET ${fields.join(', ')}, updated_at = NOW()
     WHERE id = $${params.length}
     RETURNING *`,
    params
  );
  if (!rows[0]) throw new Error('Opportunity not found');
  return { success: true, item: rows[0] };
}

/**
 * Fetches liveBacklinkUrl (or opportunityUrl) using Node fetch + Cheerio and checks whether
 * a genuine <a href="...lucohire.com..."> backlink exists on the live page.
 */
export async function verifyBacklinkLive(id) {
  await ensurePhase6Tables();
  const rowId = parseInt(id, 10);
  if (!rowId) throw new Error('Valid ID required');

  const existing = await pool.query(`SELECT * FROM seo_backlink_opportunities WHERE id = $1`, [rowId]);
  const row = existing.rows[0];
  if (!row) throw new Error('Opportunity not found');

  const checkUrl = String(row.live_backlink_url || row.opportunity_url || '').trim();
  if (!/^https?:\/\//i.test(checkUrl)) {
    throw new Error('Add a valid http/https Live Backlink URL first');
  }

  let httpStatus = 0;
  let verifiedLive = false;
  let anchorText = row.anchor_text || '';
  let relType = '';
  let notes = '';

  try {
    const { ok, status, html } = await fetchPageHtml(checkUrl, 12000);
    httpStatus = status;
    if (ok && html) {
      const $ = cheerioLoad(html);
      const matchedLinks = [];
      $('a[href]').each((_idx, el) => {
        const href = String($(el).attr('href') || '').trim();
        if (/lucohire\.com/i.test(href)) {
          matchedLinks.push({
            href,
            text: $(el).text().replace(/\s+/g, ' ').trim().slice(0, 180),
            rel: String($(el).attr('rel') || '').toLowerCase(),
          });
        }
      });

      if (matchedLinks.length > 0) {
        verifiedLive = true;
        anchorText = matchedLinks[0].text || matchedLinks[0].href;
        relType = matchedLinks[0].rel.includes('nofollow') ? 'nofollow' : 'dofollow';
        notes = `Verified live via fetch+Cheerio (${matchedLinks.length} lucohire.com link(s), ${relType})`;
      } else {
        notes = `Page returned HTTP ${status} but no <a href="...lucohire.com..."> link was found`;
      }
    } else {
      notes = `Verification HTTP ${status} (page unreachable or blocked)`;
    }
  } catch (err) {
    notes = `Verification failed: ${String(err?.message || err).slice(0, 160)}`;
  }

  const nextStatus = verifiedLive ? 'PUBLISHED' : row.status;
  const { rows } = await pool.query(
    `UPDATE seo_backlink_opportunities
     SET verified_live = $1,
         http_status = $2,
         anchor_text = $3,
         rel_type = $4,
         status = $5,
         notes = $6,
         last_checked_at = NOW(),
         updated_at = NOW()
     WHERE id = $7
     RETURNING *`,
    [verifiedLive, httpStatus, anchorText, relType, nextStatus, notes, rowId]
  );

  return {
    success: true,
    verifiedLive,
    httpStatus,
    relType,
    anchorText,
    notes,
    item: rows[0],
  };
}

/**
 * Imports backlink domains/URLs exported from Google Search Console -> Links Report CSV.
 */
export async function importGscBacklinksCsv(csvText) {
  await ensurePhase6Tables();
  const rawLines = String(csvText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (rawLines.length === 0) {
    throw new Error('Empty CSV content');
  }

  let imported = 0;
  for (const line of rawLines) {
    const firstCol = line.split(',')[0].replace(/^"|"$/g, '').trim();
    if (!firstCol || /^(target|external|linking|domain|url|page)/i.test(firstCol)) continue;

    let oppUrl = firstCol;
    let domain = firstCol;
    if (/^https?:\/\//i.test(firstCol)) {
      try {
        domain = new URL(firstCol).hostname.replace(/^www\./i, '');
      } catch {
        continue;
      }
    } else if (/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(firstCol)) {
      domain = firstCol.replace(/^www\./i, '').toLowerCase();
      oppUrl = `https://${domain}/`;
    } else {
      continue;
    }

    await pool.query(
      `INSERT INTO seo_backlink_opportunities
        (domain, site_name, opportunity_url, category, search_dork, target_lucohire_url, authority_tier, status, source, verified_live, live_backlink_url, notes, last_checked_at)
       VALUES ($1, $2, $3, 'GSC Existing Backlink', $4, '/', 'Verified GSC', 'PUBLISHED', 'gsc_import', true, $3, 'Imported from Google Search Console Links Report', NOW())
       ON CONFLICT (opportunity_url) DO UPDATE SET
         source = 'gsc_import',
         status = 'PUBLISHED',
         verified_live = true,
         live_backlink_url = EXCLUDED.live_backlink_url,
         notes = 'Verified in Google Search Console Links Report',
         last_checked_at = NOW(),
         updated_at = NOW()`,
      [domain, domain, oppUrl, `site:${domain} lucohire.com`]
    );
    imported++;
  }

  return { success: true, importedCount: imported };
}

export async function exportBacklinkOpportunitiesCsv({ category = 'all', status = 'all', search = '' } = {}) {
  const data = await listBacklinkOpportunitiesAdmin({ page: 1, pageSize: 500, category, status, search });
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const headers = ['ID', 'Domain', 'Site Name', 'Category', 'Opportunity URL', 'Google Dork', 'Target LucoHire URL', 'UTM Outreach Link', 'Authority', 'Status', 'Verified Live', 'Live Backlink URL', 'Rel Type', 'Anchor Text'];
  const lines = [headers.join(',')];
  for (const r of data.items) {
    lines.push([
      r.id,
      esc(r.domain),
      esc(r.site_name),
      esc(r.category),
      esc(r.opportunity_url),
      esc(r.search_dork),
      esc(`${BASE_ORIGIN}${r.target_lucohire_url}`),
      esc(r.utm_tracked_url || buildUtmLinkForOpportunity(r.domain, r.target_lucohire_url)),
      esc(r.authority_tier),
      esc(r.status),
      r.verified_live ? 'YES' : 'NO',
      esc(r.live_backlink_url),
      esc(r.rel_type),
      esc(r.anchor_text),
    ].join(','));
  }
  return lines.join('\n');
}

function buildCompetitorGaps(target, extracted, lucoBenchmarks) {
  const gaps = [];
  const h2Text = extracted.h2Topics.join(' | ').toLowerCase();
  const titleLower = `${extracted.pageTitle} ${extracted.h1Text}`.toLowerCase();

  if (extracted.detectedSchemas.length > 0) {
    const missingSchemas = extracted.detectedSchemas.filter(
      (s) => !['Organization', 'WebSite', 'BreadcrumbList', 'JobPosting', 'Article', 'FAQPage', 'ItemList', 'CollectionPage'].includes(s)
    );
    if (missingSchemas.length > 0) {
      gaps.push({
        competitor: target.name,
        domain: target.domain,
        segment: target.segment,
        category: 'Schema Gap',
        whatTheyHave: `Uses ${missingSchemas.join(', ')} JSON-LD structured markup on ranking landing pages.`,
        whatLucoHireMustDo: `Evaluate and add ${missingSchemas.join(', ')} JSON-LD where eligible on matching LucoHire hubs.`,
        pageOrAction: `${target.segment === 'Resume Guides' ? '/resume-examples' : target.segment === 'Salary Benchmarks' ? '/salary-guide' : '/jobs'} + JSON-LD Template`,
        summary: `Schema Opportunity: ${target.name} uses ${missingSchemas.join(', ')} JSON-LD — add matching schema where applicable.`,
      });
    }
  }

  if (target.segment.includes('Resume') && (/cover\s*letter/i.test(h2Text) || /cover\s*letter/i.test(titleLower))) {
    gaps.push({
      competitor: target.name,
      domain: target.domain,
      segment: target.segment,
      category: 'Content Gap',
      whatTheyHave: `Dedicated "Cover Letter Examples & Templates" funnel alongside resume guides.`,
      whatLucoHireMustDo: `Build /cover-letter-examples hub (20+ roles) interlinked cleanly with /resume-examples.`,
      pageOrAction: `/cover-letter-examples`,
      summary: `Content Gap: ${target.name} captures "Cover Letter Templates" traffic alongside resume examples — build /cover-letter-examples hub on LucoHire.`,
    });
  }
  if (/fresher|internship|campus/i.test(h2Text) && lucoBenchmarks.fresherGuides < 3) {
    gaps.push({
      competitor: target.name,
      domain: target.domain,
      segment: target.segment,
      category: 'Audience Gap',
      whatTheyHave: `Dedicated Freshers & Campus Internships category landing funnel.`,
      whatLucoHireMustDo: `Create dedicated /fresher-jobs and internship hiring filter pages for graduate job seekers.`,
      pageOrAction: `/fresher-jobs + /career-guide/fresher-tech-job-roadmap-india`,
      summary: `Audience Gap: ${target.name} highlights Dedicated Freshers / Internship category funnels — add /fresher-jobs cluster.`,
    });
  }
  if (/walk-in|govt|work from home|part.?time/i.test(h2Text)) {
    gaps.push({
      competitor: target.name,
      domain: target.domain,
      segment: target.segment,
      category: 'Intent Slice Gap',
      whatTheyHave: `Dedicated high-volume job-intent hubs (Work From Home, Part-Time, Walk-In, Immediate Joiners).`,
      whatLucoHireMustDo: `Launch intent-sliced SEO pages for /work-from-home-jobs and /part-time-jobs when 3+ active jobs match.`,
      pageOrAction: `/jobs-in-remote + /work-from-home-jobs`,
      summary: `Intent Filter Gap: ${target.name} promotes high-volume intent tags (Work From Home / Part-Time / Walk-In) as dedicated SEO landing slices.`,
    });
  }
  if (target.segment === 'Interview Prep' && (/company|amazon|google|tcs|infosys|microsoft/i.test(h2Text) || /coding|system design/i.test(h2Text))) {
    gaps.push({
      competitor: target.name,
      domain: target.domain,
      segment: target.segment,
      category: 'Topic Depth Gap',
      whatTheyHave: `Company-specific interview question tracks (TCS, Amazon, Infosys, Microsoft) & System Design hubs.`,
      whatLucoHireMustDo: `Expand /interview-questions with top-25 Indian employer interview tracks interlinked to company job pages.`,
      pageOrAction: `/interview-questions + Company Pages`,
      summary: `Topic Depth Gap: ${target.name} structures Company-Specific Interview Questions & System Design sets — expand /interview-questions.`,
    });
  }
  if (target.segment === 'Salary Benchmarks' && (/calculator|take.?home|stock|rsu|compare|city/i.test(h2Text) || extracted.wordCount > 500)) {
    gaps.push({
      competitor: target.name,
      domain: target.domain,
      segment: target.segment,
      category: 'Interactive Tool Gap',
      whatTheyHave: `Interactive In-Hand Take-Home Salary Calculator & City Cost-of-Living Comparison tool.`,
      whatLucoHireMustDo: `Add a free interactive INR In-Hand CTC Calculator widget across /salary-guide pages.`,
      pageOrAction: `/salary-guide (In-Hand CTC Calculator)`,
      summary: `Interactive Tool Gap: ${target.name} ranks via In-Hand Take-Home Salary Calculator — add free INR In-Hand CTC Calculator to /salary-guide.`,
    });
  }
  if (extracted.internalLinksCount > 80) {
    gaps.push({
      competitor: target.name,
      domain: target.domain,
      segment: target.segment,
      category: 'Internal Linking Gap',
      whatTheyHave: `Places ${extracted.internalLinksCount}+ structured internal category & metro links directly on the hub page.`,
      whatLucoHireMustDo: `Surface popular city + role clusters directly on /jobs and top programmatic footer hubs.`,
      pageOrAction: `/jobs + Homepage Directory Block`,
      summary: `Internal Linking Velocity: ${target.name} places ${extracted.internalLinksCount} internal links directly on its hub page.`,
    });
  }
  if (gaps.length === 0) {
    gaps.push({
      competitor: target.name,
      domain: target.domain,
      segment: target.segment,
      category: 'Content Depth Parity',
      whatTheyHave: `Publishes ${extracted.wordCount} words across ${extracted.h2Topics.length} sections targeting ${target.segment.toLowerCase()}.`,
      whatLucoHireMustDo: `Expand regional long-tail FAQs & fresher examples on matching LucoHire guides (${lucoBenchmarks.publishedContentGuides} published).`,
      pageOrAction: `/resume-examples + /career-guide`,
      summary: `Content Parity: ${target.name} ranks ${extracted.wordCount} words across ${extracted.h2Topics.length} H2 sections; LucoHire already covers skills, salary LPA & schema.`,
    });
  }
  return gaps;
}

/**
 * Crawls all 12 real competitors using Node.js fetch + Cheerio and builds
 * a data-backed Competitor Gap Report stored in PostgreSQL (strict HTTP 200 + >100w gate).
 */
export async function runCompetitorGapAudit({ triggerType = 'manual' } = {}) {
  await ensurePhase6Tables();
  const runId = makeRunId('P6');

  await pool.query(
    `INSERT INTO seo_phase6_runs (run_id, action_type, trigger_type, status, started_at)
     VALUES ($1, 'competitor_gap', $2, 'RUNNING', NOW())`,
    [runId, triggerType]
  );

  try {
    const [lpRes, cpRes, kwRes] = await Promise.all([
      pool.query(`SELECT COUNT(*)::int AS live_pages FROM seo_landing_pages WHERE status = 'LIVE'`),
      pool.query(`SELECT COUNT(*)::int AS content_pages FROM seo_content_pages WHERE status = 'PUBLISHED'`),
      pool.query(`SELECT COUNT(*)::int AS keywords FROM seo_keywords`),
    ]);
    const lucoBenchmarks = {
      liveProgrammaticPages: Number(lpRes.rows[0]?.live_pages || 0),
      publishedContentGuides: Number(cpRes.rows[0]?.content_pages || 0),
      trackedKeywords: Number(kwRes.rows[0]?.keywords || 0),
      fresherGuides: 2,
    };

    const audits = [];
    for (let i = 0; i < COMPETITOR_RESEARCH_TARGETS.length; i += 4) {
      const batch = COMPETITOR_RESEARCH_TARGETS.slice(i, i + 4);
      const settled = await Promise.all(
        batch.map(async (target) => {
          try {
            const { status, html } = await fetchPageHtml(target.url, 12000);
            if (status !== 200 || !html) {
              return {
                ...target,
                httpStatus: status,
                pageTitle: '',
                metaDescription: '',
                h1Text: '',
                wordCount: 0,
                internalLinksCount: 0,
                detectedSchemas: [],
                h2Topics: [],
                gaps: [],
                crawlStatus: 'FAILED',
                errorMessage: status === 202
                  ? `HTTP 202 Bot-Challenged (WAF challenge — not crawled)`
                  : `HTTP ${status} blocked automated crawl (inspect via GSC / manual browser)`,
              };
            }

            const $ = cheerioLoad(html);
            const pageTitle = $('title').first().text().replace(/\s+/g, ' ').trim().slice(0, 240);
            const metaDescription = ($('meta[name="description"]').attr('content') || '').replace(/\s+/g, ' ').trim().slice(0, 380);
            const h1Text = $('h1').first().text().replace(/\s+/g, ' ').trim().slice(0, 240);

            const h2Set = new Set();
            $('h2, h3').each((_idx, el) => {
              const txt = $(el).text().replace(/\s+/g, ' ').trim();
              if (txt.length >= 4 && txt.length <= 90 && h2Set.size < 14) {
                h2Set.add(txt);
              }
            });

            const bodyText = $('body').text().replace(/\s+/g, ' ').trim();
            const wordCount = bodyText ? bodyText.split(' ').filter(Boolean).length : 0;

            let internalLinksCount = 0;
            $('a[href]').each((_idx, el) => {
              const href = String($(el).attr('href') || '').trim();
              if (href.startsWith('/') || href.includes(target.domain)) internalLinksCount++;
            });

            if (wordCount < 100 || (internalLinksCount === 0 && !pageTitle)) {
              return {
                ...target,
                httpStatus: status,
                pageTitle,
                metaDescription,
                h1Text,
                wordCount,
                internalLinksCount,
                detectedSchemas: [],
                h2Topics: [],
                gaps: [],
                crawlStatus: 'FAILED',
                errorMessage: `Bot-challenged shell (${wordCount} words, ${internalLinksCount} links — not crawled)`,
              };
            }

            const schemaTypes = new Set();
            $('script[type="application/ld+json"]').each((_idx, el) => {
              const raw = $(el).html() || '';
              try {
                const parsed = JSON.parse(raw);
                const nodes = Array.isArray(parsed)
                  ? parsed
                  : Array.isArray(parsed?.['@graph'])
                    ? parsed['@graph']
                    : [parsed];
                for (const n of nodes) {
                  if (!n?.['@type']) continue;
                  const ts = Array.isArray(n['@type']) ? n['@type'] : [n['@type']];
                  ts.forEach((t) => schemaTypes.add(String(t)));
                }
              } catch {}
            });

            const extracted = {
              pageTitle,
              metaDescription,
              h1Text,
              wordCount,
              internalLinksCount,
              detectedSchemas: Array.from(schemaTypes),
              h2Topics: Array.from(h2Set),
            };
            const gaps = buildCompetitorGaps(target, extracted, lucoBenchmarks);

            return {
              ...target,
              httpStatus: status,
              ...extracted,
              gaps,
              crawlStatus: 'SUCCESS',
              errorMessage: '',
            };
          } catch (err) {
            return {
              ...target,
              httpStatus: 0,
              pageTitle: '',
              metaDescription: '',
              h1Text: '',
              wordCount: 0,
              internalLinksCount: 0,
              detectedSchemas: [],
              h2Topics: [],
              gaps: [],
              crawlStatus: 'FAILED',
              errorMessage: String(err?.message || err).slice(0, 180),
            };
          }
        })
      );
      audits.push(...settled);
    }

    for (const row of audits) {
      await pool.query(
        `INSERT INTO seo_competitor_audits
          (run_id, competitor_name, domain, segment, target_url, http_status, page_title, meta_description,
           h1_text, word_count, internal_links_count, detected_schemas, h2_topics, gaps_json, crawl_status, error_message, da_score, da_source)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)`,
        [
          runId,
          row.name,
          row.domain,
          row.segment,
          row.url,
          row.httpStatus,
          row.pageTitle,
          row.metaDescription,
          row.h1Text,
          row.wordCount,
          row.internalLinksCount,
          JSON.stringify(row.detectedSchemas),
          JSON.stringify(row.h2Topics),
          JSON.stringify(row.gaps),
          row.crawlStatus,
          row.errorMessage,
          row.daScore || '',
          row.daSource || 'Moz Free Domain Analysis (moz.com/domain-analysis) & Open PageRank',
        ]
      );
    }

    const succeeded = audits.filter((a) => a.crawlStatus === 'SUCCESS').length;
    const failed = audits.length - succeeded;
    const totalGaps = audits.reduce((s, a) => s + a.gaps.length, 0);
    const notes = `Crawled ${audits.length} competitors via Node fetch+Cheerio (${succeeded}/${audits.length} crawled HTTP 200, ${failed} failed/bot-challenged), extracted ${totalGaps} structured gaps.`;

    await pool.query(
      `UPDATE seo_phase6_runs
       SET status = $1, competitors_crawled = $2, competitors_succeeded = $3, total_gaps_found = $4, notes = $5, finished_at = NOW()
       WHERE run_id = $6`,
      [succeeded >= 8 ? 'SUCCESS' : 'PARTIAL', audits.length, succeeded, totalGaps, notes, runId]
    );

    return {
      success: true,
      runId,
      competitorsCrawled: audits.length,
      competitorsSucceeded: succeeded,
      competitorsFailed: failed,
      totalGapsFound: totalGaps,
      notes,
      competitors: audits,
    };
  } catch (err) {
    await pool
      .query(
        `UPDATE seo_phase6_runs SET status = 'FAILED', notes = $1, finished_at = NOW() WHERE run_id = $2`,
        [String(err?.message || err).slice(0, 480), runId]
      )
      .catch(() => {});
    throw err;
  }
}

export async function getCompetitorGapDashboardData() {
  await ensurePhase6Tables();
  const [runsRes, lpRes, cpRes, kwRes, blRes] = await Promise.all([
    pool.query(`SELECT * FROM seo_phase6_runs WHERE action_type = 'competitor_gap' ORDER BY id DESC LIMIT 8`),
    pool.query(`SELECT COUNT(*)::int AS cnt FROM seo_landing_pages WHERE status = 'LIVE'`),
    pool.query(`SELECT COUNT(*)::int AS cnt FROM seo_content_pages WHERE status = 'PUBLISHED'`),
    pool.query(`SELECT COUNT(*)::int AS cnt FROM seo_keywords`),
    pool.query(`SELECT COUNT(*) FILTER (WHERE verified_live = true)::int AS real_cnt FROM seo_backlink_opportunities`),
  ]);

  const latestRun = runsRes.rows[0] || null;
  let competitors = [];
  if (latestRun?.run_id) {
    const compRes = await pool.query(
      `SELECT * FROM seo_competitor_audits WHERE run_id = $1 ORDER BY id ASC`,
      [latestRun.run_id]
    );
    const metaByDomain = new Map(COMPETITOR_RESEARCH_TARGETS.map((t) => [t.domain, t]));
    competitors = (compRes.rows || []).map((c) => {
      const m = metaByDomain.get(c.domain);
      return {
        ...c,
        da_score: c.da_score || m?.daScore || 'N/A',
        da_source: c.da_source || m?.daSource || 'Moz Free Domain Analysis (moz.com/domain-analysis) & Open PageRank',
        da_check_url: m?.daCheckUrl || `https://moz.com/domain-analysis/${encodeURIComponent(c.domain || '')}`,
      };
    });
  }

  const structuredGaps = [];
  const summarySet = new Set();
  competitors.forEach((c) => {
    if (c.crawl_status !== 'SUCCESS') return;
    const rawGaps = Array.isArray(c.gaps_json) ? c.gaps_json : [];
    rawGaps.forEach((g) => {
      if (g && typeof g === 'object') {
        const key = `${g.competitor}:${g.category}:${g.pageOrAction}`;
        if (!summarySet.has(key)) {
          summarySet.add(key);
          structuredGaps.push({
            gapNo: structuredGaps.length + 1,
            competitor: g.competitor || c.competitor_name,
            domain: g.domain || c.domain,
            segment: g.segment || c.segment,
            category: g.category || 'Gap',
            whatTheyHave: g.whatTheyHave || '',
            whatLucoHireMustDo: g.whatLucoHireMustDo || '',
            pageOrAction: g.pageOrAction || '/',
            summary: g.summary || '',
          });
        }
      } else if (typeof g === 'string' && !summarySet.has(g)) {
        summarySet.add(g);
        structuredGaps.push({
          gapNo: structuredGaps.length + 1,
          competitor: c.competitor_name,
          domain: c.domain,
          segment: c.segment,
          category: 'Research Finding',
          whatTheyHave: g,
          whatLucoHireMustDo: g,
          pageOrAction: '/jobs',
          summary: g,
        });
      }
    });
  });

  const realBacklinks = Number(blRes.rows[0]?.real_cnt || 0);
  const phaseStatus = realBacklinks >= 20 ? '20+ Verified Backlinks Achieved' : 'Research Complete / Outreach Pending';

  return {
    success: true,
    phaseStatus,
    latestRun,
    runs: runsRes.rows || [],
    competitors,
    structuredGaps,
    aggregatedGaps: structuredGaps.map((g) => g.summary || `${g.competitor}: ${g.whatLucoHireMustDo}`),
    lucohireBenchmarks: {
      liveProgrammaticPages: Number(lpRes.rows[0]?.cnt || 0),
      publishedContentGuides: Number(cpRes.rows[0]?.cnt || 0),
      trackedKeywords: Number(kwRes.rows[0]?.cnt || 0),
    },
  };
}
