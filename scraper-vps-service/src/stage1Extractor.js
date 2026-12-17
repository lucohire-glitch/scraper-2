import * as cheerio from 'cheerio';
import { compliantFetch, compliantBrowserFetch, enforceRateLimit } from './compliance.js';
import { queryAll, queryOne, execute } from './db.js';
import {
  cleanText,
  normalizeCompanyName,
  normalizeDomain,
  toOriginWebsite,
  isThirdPartyPortalDomain,
} from './normalizers.js';
import { extractKnownGovtOrgsFromLinks, resolveCompanyWebsite } from './websiteResolver.js';

function getByDotPath(obj, dotPath) {
  if (!obj || !dotPath) return obj;
  const parts = String(dotPath)
    .split('.')
    .map((p) => p.trim())
    .filter(Boolean);
  let cur = obj;
  for (const key of parts) {
    if (cur === null || cur === undefined) return undefined;
    cur = cur[key];
  }
  return cur;
}

function resolveCandidateWebsite(rawUrl) {
  if (!rawUrl) return '';
  const str = String(rawUrl).trim();
  if (!str || !/^https?:\/\//i.test(str)) return '';
  if (isThirdPartyPortalDomain(str)) return '';
  return toOriginWebsite(str);
}

function stripUiNoise(rawName) {
  return cleanText(rawName, 200)
    .replace(/\bActively hiring\b/gi, '')
    .replace(/Featured listing posted by.*$/gi, '')
    .replace(/Hiring Suite subscriber\.?/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function sanitizeCompanyRecord(raw, defaultCategory = '') {
  const companyName = stripUiNoise(raw.company_name || raw.company || raw.name);
  if (!companyName || companyName.length < 2 || companyName.length > 120) return null;
  if (
    /^(remoteok|remotive|internshala|unstop|hirist|jobhai|hirect|jooble|legal|privacy|terms|login|sign up|home|jobs|recent posts|filters|more than \d+|contact us)$/i.test(
      companyName
    )
  ) {
    return null;
  }

  const website = resolveCandidateWebsite(raw.website || raw.company_url || '');
  let cityVal = raw.city ?? raw.location ?? '';
  if (Array.isArray(cityVal)) {
    cityVal = cityVal.filter(Boolean).slice(0, 3).join(', ');
  }
  const city = cleanText(cityVal, 120) || 'Not specified';
  let category = raw.category;
  if (Array.isArray(category)) {
    category = category.slice(0, 3).join(', ');
  }
  category = cleanText(category || defaultCategory || 'General', 100);

  return {
    company_name: companyName,
    website,
    city,
    category,
  };
}

function extractFromJsonPayload(jsonData, cfg, defaultCategory) {
  // Preset handling for HackerEarth public events JSON ({ response: [...] })
  if (jsonData && Array.isArray(jsonData.response) && !cfg.json_items_path) {
    const outHe = [];
    for (const ev of jsonData.response) {
      if (!ev || typeof ev !== 'object') continue;
      const isCorporateChallenge =
        ev.challenge_type === 'hiring' ||
        /(?:hiring|builder\s+challenge|recruitment)/i.test(ev.title || '') ||
        Boolean(ev.organization);
      if (!isCorporateChallenge) continue;
      let compName = cleanText(ev.organization || '', 120);
      if (!compName && ev.title) {
        compName = cleanText(
          String(ev.title)
            .replace(/\b(?:Intern\s+Hiring\s+Challenge|Developer\s+Hiring\s+Challenge|AI\s+Builder\s+Challenge|Builder\s+Challenge|Hiring\s+Challenge|Hiring\s+Test|Recruitment\s+Drive|Hackathon)\b.*$/i, '')
            .replace(/\b202\d\b/g, ''),
          120
        );
      }
      const rec = sanitizeCompanyRecord(
        {
          company_name: compName,
          website: '',
          city: 'India',
          category: defaultCategory || 'Tech + Design',
        },
        defaultCategory
      );
      if (rec) outHe.push(rec);
    }
    return outHe;
  }

  const pathStr = cfg.json_items_path || '';
  let list = pathStr ? getByDotPath(jsonData, pathStr) : jsonData;
  if (!Array.isArray(list)) {
    if (jsonData && Array.isArray(jsonData.data)) list = jsonData.data;
    else if (jsonData && Array.isArray(jsonData.jobs)) list = jsonData.jobs;
    else if (jsonData && Array.isArray(jsonData.results)) list = jsonData.results;
    else list = [];
  }

  const companyField = cfg.company_field || 'company';
  const websiteField = cfg.website_field || 'company_url';
  const fallbackUrlField = cfg.fallback_url_field || 'url';
  const cityField = cfg.city_field || 'location';
  const categoryField = cfg.category_field || 'category';

  const out = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const companyVal = getByDotPath(item, companyField) || item.company_name || item.hiringOrganization?.name;
    if (!companyVal) continue;

    let rawWeb =
      getByDotPath(item, websiteField) ||
      item.company_website ||
      item.hiringOrganization?.sameAs ||
      getByDotPath(item, fallbackUrlField);

    if (!rawWeb && Array.isArray(item.organisation?.official_email_domains) && item.organisation.official_email_domains[0]) {
      rawWeb = `https://${String(item.organisation.official_email_domains[0]).trim()}`;
    }

    const cityVal = getByDotPath(item, cityField) || cfg.default_city || '';
    const catVal = getByDotPath(item, categoryField) || cfg.default_category || defaultCategory;

    const rec = sanitizeCompanyRecord(
      {
        company_name: companyVal,
        website: rawWeb,
        city: cityVal,
        category: catVal,
      },
      defaultCategory
    );
    if (rec) out.push(rec);
  }
  return out;
}

function extractWwrHeaderMeta(descriptionHtml) {
  if (!descriptionHtml) return { website: '', headquarters: '' };
  const raw = String(descriptionHtml);
  let website = '';
  let headquarters = '';

  const urlMatch = raw.match(/URL:\s*<\/strong>\s*<a[^>]+href=["']([^"']+)["']/i) ||
    raw.match(/<strong>\s*URL:\s*<\/strong>\s*<a[^>]+href=["']([^"']+)["']/i);
  if (urlMatch && urlMatch[1]) {
    website = urlMatch[1].trim();
  }

  const hqMatch = raw.match(/Headquarters:\s*<\/strong>\s*([^<\n]+)/i);
  if (hqMatch && hqMatch[1]) {
    headquarters = cleanText(hqMatch[1], 100);
  }

  return { website, headquarters };
}

function extractFromRssPayload(xmlText, cfg, defaultCategory) {
  const $ = cheerio.load(xmlText, { xmlMode: true });
  const out = [];

  $('item, entry').each((_idx, el) => {
    const title = cleanText($(el).find('title').first().text(), 220);
    const link = cleanText($(el).find('link').first().text() || $(el).find('link').attr('href') || '', 400);
    const categoryText = cleanText($(el).find('category').first().text(), 100);
    const regionText = cleanText($(el).find('region, location').first().text(), 100);
    const rawDesc = $(el).find('description').first().text() || '';
    // Read ONLY the Headquarters + URL header from RSS metadata — NEVER copy full JD!
    const { website: headerWebsite, headquarters } = extractWwrHeaderMeta(rawDesc);

    let companyName = cleanText($(el).find('company, author > name').first().text(), 160);
    if (!companyName && title.includes(':')) {
      companyName = cleanText(title.split(':')[0], 140);
    } else if (!companyName && /\s+at\s+/i.test(title)) {
      const parts = title.split(/\s+at\s+/i);
      companyName = cleanText(parts[parts.length - 1], 140);
    }

    if (!companyName) return;

    const rec = sanitizeCompanyRecord(
      {
        company_name: companyName,
        website: headerWebsite || link,
        city: headquarters || regionText || cfg.default_city || 'Remote',
        category: categoryText || cfg.default_category || defaultCategory,
      },
      defaultCategory
    );
    if (rec) out.push(rec);
  });

  return out;
}

function walkNextDataForCompanies(node, depth, out, defaultCategory) {
  if (!node || depth > 6 || out.length >= 120) return;
  if (Array.isArray(node)) {
    for (const item of node) walkNextDataForCompanies(item, depth + 1, out, defaultCategory);
    return;
  }
  if (typeof node !== 'object') return;

  const compName =
    node.companyName ||
    node.company_name ||
    node.employerName ||
    node.organizationName ||
    (typeof node.company === 'string' ? node.company : node.company?.name);

  if (compName && typeof compName === 'string') {
    const rec = sanitizeCompanyRecord(
      {
        company_name: compName,
        website: node.companyUrl || node.company_url || node.website || node.company?.website || '',
        city: node.city || node.location || (Array.isArray(node.locations) ? node.locations[0] : ''),
        category: node.category || node.department || defaultCategory,
      },
      defaultCategory
    );
    if (rec) out.push(rec);
  }

  for (const val of Object.values(node)) {
    if (val && typeof val === 'object') {
      walkNextDataForCompanies(val, depth + 1, out, defaultCategory);
    }
  }
}

function extractFromHtmlCss(htmlText, baseUrl, cfg, defaultCategory, portalName = '') {
  const $ = cheerio.load(htmlText);
  const out = [];

  const itemSel = cfg.item_selector;
  const compSel = cfg.company_selector;
  const webSel = cfg.website_selector;
  const citySel = cfg.city_selector;
  const catSel = cfg.category_selector;

  if (itemSel && compSel) {
    $(itemSel).each((_idx, el) => {
      const $el = $(el);
      const companyName = cleanText($el.find(compSel).first().text(), 160);
      let websiteRaw = '';
      if (webSel) {
        const $w = $el.find(webSel).first();
        websiteRaw = $w.attr('href') || $w.text() || '';
      }
      if (websiteRaw && websiteRaw.startsWith('/')) {
        try {
          websiteRaw = new URL(websiteRaw, baseUrl).toString();
        } catch {}
      }
      const city = citySel ? cleanText($el.find(citySel).first().text(), 120) : cfg.default_city || '';
      const category = catSel ? cleanText($el.find(catSel).first().text(), 100) : cfg.default_category || defaultCategory;

      const rec = sanitizeCompanyRecord({ company_name: companyName, website: websiteRaw, city, category }, defaultCategory);
      if (rec) out.push(rec);
    });
    if (out.length > 0) return out;
  }

  // Preset 1: Internshala cards (.individual_internship)
  if ($('.individual_internship').length > 0) {
    $('.individual_internship').each((_idx, el) => {
      const $el = $(el);
      const $comp = $el.find('.company-name').first();
      const companyName = stripUiNoise($comp.clone().children('.actively-hiring-badge, .badge, span[class*="badge"]').remove().end().text() || $comp.text());
      const city = cleanText($el.find('.locations, .location_link').first().text(), 120) || cfg.default_city || '';
      let websiteRaw = '';
      $el.find('a[href^="http"]').each((_i, a) => {
        const href = $(a).attr('href') || '';
        if (!isThirdPartyPortalDomain(href) && !websiteRaw) websiteRaw = href;
      });
      const rec = sanitizeCompanyRecord({ company_name: companyName, website: websiteRaw, city, category: defaultCategory }, defaultCategory);
      if (rec) out.push(rec);
    });
    if (out.length > 0) return out;
  }

  // Preset 2: Dribbble job board (.job-list-item)
  if ($('.job-list-item').length > 0) {
    $('.job-list-item').each((_idx, el) => {
      const $el = $(el);
      const $comp = $el.find('.job-board-job-company, .company-name').first();
      const companyName = stripUiNoise($comp.text() || $el.find('[class*="company"]').first().text());
      const cardText = cleanText($el.text(), 300);
      const city = cleanText($el.find('[class*="location"]').first().text(), 120) || (/\bremote\b/i.test(cardText) ? 'Remote' : '');
      const rec = sanitizeCompanyRecord({ company_name: companyName, website: '', city, category: defaultCategory }, defaultCategory);
      if (rec) out.push(rec);
    });
    if (out.length > 0) return out;
  }

  // Preset 2b: HackerEarth public companies directory (.company-card-container)
  if ($('.company-card-container').length > 0) {
    $('.company-card-container').each((_idx, el) => {
      if (out.length >= 80) return false;
      const $el = $(el);
      const companyName = stripUiNoise($el.find('.company-meta-info .name, .name').first().text());
      const city = cleanText($el.find('.company-meta-info .location, .location').first().text(), 100) || cfg.default_city || 'India';
      const rec = sanitizeCompanyRecord(
        { company_name: companyName, website: '', city, category: cfg.default_category || defaultCategory },
        defaultCategory
      );
      if (rec) out.push(rec);
    });
    if (out.length > 0) return out;
  }

  // Preset 2c: NCS (ncs.gov.in/job-listing) rendered company cards (.company-name / .company-link)
  if (baseUrl.includes('ncs.gov.in') && $('.company-name, .company-link').length > 0) {
    $('.company-name, .company-link').each((_idx, el) => {
      const $el = $(el);
      const rawComp = cleanText($el.text(), 180)
        .replace(/\s*\(\s*On behalf of[^)]*\)\s*$/i, '')
        .trim();
      const $card = $el.closest('[class*="card"], [class*="job"], li, tr, div');
      const city = cleanText($card.find('[class*="location"], .location').first().text(), 100) || cfg.default_city || 'India';
      const rec = sanitizeCompanyRecord(
        { company_name: rawComp, website: '', city, category: cfg.default_category || defaultCategory },
        defaultCategory
      );
      if (rec) out.push(rec);
    });
    if (out.length > 0) return out;
  }

  // Preset 2d: Hirist rendered category listing (a[href*="/j/"] + trending "Jobs in <Company>" strip)
  if (baseUrl.includes('hirist.tech') || baseUrl.includes('hirist.com')) {
    const titlePrefixReject = /^(?:Chief|Senior|Sr\.?|Jr\.?|Lead|Principal|Associate|Staff|Software|Backend|Frontend|Full\s*Stack|Developer|Engineer|Manager|Architect|Director|Intern|Data|AI|ML|DevOps|Product|Tech|CTO|VP|Head|Cloud|Java|Python|Node|React|UI|UX|QA)\b/i;

    $('a[href*="/j/"]').each((_idx, el) => {
      const $el = $(el);
      const heading = cleanText(
        $el.find('.MuiTypography-subtitle2, h2, h3, h4').first().text() || $el.text(),
        180
      );
      const parts = heading.split(/\s+[-–]\s+/);
      if (parts.length < 2) return;
      const candidate = stripUiNoise(parts[0]);
      if (!candidate || titlePrefixReject.test(candidate)) return;

      let city = '';
      $el.find('.MuiTypography-body2, [class*="location"]').each((_i, span) => {
        const t = cleanText($(span).text(), 80);
        if (t && !/\byrs?\b|\byears?\b|posted/i.test(t) && !city) {
          city = t;
        }
      });

      const rec = sanitizeCompanyRecord(
        { company_name: candidate, website: '', city: city || 'India', category: cfg.default_category || defaultCategory },
        defaultCategory
      );
      if (rec) out.push(rec);
    });

    $('a[href]').each((_idx, el) => {
      const txt = cleanText($(el).text(), 80);
      const m = txt.match(/^Jobs\s+in\s+([A-Za-z0-9 &.+_-]{2,40})$/i);
      if (m && m[1]) {
        const rec = sanitizeCompanyRecord(
          { company_name: m[1].trim(), website: '', city: 'India', category: cfg.default_category || defaultCategory },
          defaultCategory
        );
        if (rec) out.push(rec);
      }
    });

    if (out.length > 0) return out;
  }

  // Preset 3: Govt Job Boards (Sarkari Result / Employment News) -> Clean verified Govt Recruiting Organizations ONLY
  if (String(defaultCategory).toLowerCase() === 'govt') {
    const anchorTexts = [];
    $('#post ul li a, .post ul li a, table a, ul li a').each((_idx, el) => {
      const txt = cleanText($(el).text(), 180);
      if (txt) anchorTexts.push(txt);
    });
    const cleanOrgs = extractKnownGovtOrgsFromLinks(anchorTexts);
    if (cleanOrgs.length > 0) return cleanOrgs;
  }

  // Preset 4: JSON-LD JobPosting + Organization/Employer scripts (structured & safe — NO full JD taken)
  $('script[type="application/ld+json"]').each((_idx, el) => {
    const raw = $(el).html();
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw);
      const nodes = Array.isArray(parsed) ? parsed : parsed['@graph'] ? parsed['@graph'] : [parsed];
      for (const node of nodes) {
        if (!node || typeof node !== 'object') continue;
        const types = Array.isArray(node['@type']) ? node['@type'] : [node['@type']];
        const lowerTypes = types.map((t) => String(t || '').toLowerCase());
        if (lowerTypes.some((t) => t.includes('jobposting'))) {
          const org = node.hiringOrganization || {};
          const companyName = org.name || '';
          const website = org.sameAs || org.url || '';
          const addr = node.jobLocation?.address || node.jobLocation?.[0]?.address || {};
          const city = addr.addressLocality || addr.addressRegion || cfg.default_city || '';
          const category = node.occupationalCategory || cfg.default_category || defaultCategory;
          const rec = sanitizeCompanyRecord({ company_name: companyName, website, city, category }, defaultCategory);
          if (rec) out.push(rec);
        } else if (lowerTypes.some((t) => ['organization', 'corporation', 'localbusiness', 'educationalorganization'].includes(t))) {
          const companyName = node.name || node.legalName || '';
          const website = (Array.isArray(node.sameAs) ? node.sameAs[0] : node.sameAs) || node.url || baseUrl;
          const addr = node.address || {};
          const city = addr.addressLocality || addr.addressRegion || cfg.default_city || 'India';
          const rec = sanitizeCompanyRecord({ company_name: companyName, website, city, category: cfg.default_category || defaultCategory }, defaultCategory);
          if (rec) out.push(rec);
        }
      }
    } catch {}
  });
  if (out.length > 0) return out;

  // Preset 4b: Schema.org microdata or data-company attributes
  $('[itemprop="hiringOrganization"], [data-company], [data-company-name]').each((_idx, el) => {
    const $el = $(el);
    const companyName = cleanText($el.attr('data-company-name') || $el.attr('data-company') || $el.text(), 160);
    const rec = sanitizeCompanyRecord(
      { company_name: companyName, website: '', city: cfg.default_city || '', category: defaultCategory },
      defaultCategory
    );
    if (rec) out.push(rec);
  });
  if (out.length > 0) return out;

  // Preset 5: Next.js __NEXT_DATA__ (e.g., Hirist)
  const nextRaw = $('script#__NEXT_DATA__').html();
  if (nextRaw) {
    try {
      const nextJson = JSON.parse(nextRaw);
      walkNextDataForCompanies(nextJson, 0, out, defaultCategory);
      if (out.length > 0) return out;
    } catch {}
  }

  // Fallback: Common HTML company name selectors on public job boards
  const commonPairs = [
    { item: '.individual_internship, .internship_meta', comp: '.company_name, .company-name', city: '.location_link, .locations' },
    { item: '[class*="job-card"], [class*="jobCard"], article, li', comp: '[class*="company"], .employer, .org-name', city: '[class*="location"], .city' },
  ];

  for (const pair of commonPairs) {
    $(pair.item).each((_idx, el) => {
      const $el = $(el);
      const companyName = cleanText($el.find(pair.comp).first().text(), 160);
      if (!companyName) return;
      const city = cleanText($el.find(pair.city).first().text(), 120) || cfg.default_city || '';
      let websiteRaw = '';
      $el.find('a[href^="http"]').each((_i, a) => {
        const href = $(a).attr('href') || '';
        if (!isThirdPartyPortalDomain(href) && !websiteRaw) {
          websiteRaw = href;
        }
      });
      const rec = sanitizeCompanyRecord({ company_name: companyName, website: websiteRaw, city, category: defaultCategory }, defaultCategory);
      if (rec) out.push(rec);
    });
    if (out.length > 0) break;
  }

  // Fallback 2: Direct official company website or company careers page (zero CSS selectors needed)
  if (out.length === 0 && !isThirdPartyPortalDomain(baseUrl)) {
    const ogSite = cleanText($('meta[property="og:site_name"]').attr('content') || '', 120);
    const appName = cleanText($('meta[name="application-name"]').attr('content') || '', 120);
    const titleHead = cleanText($('title').first().text().split(/[|–—:-]/)[0] || '', 120);
    const cleanBrandCandidate = (val) =>
      cleanText(val, 120)
        .replace(/\b(?:careers?|jobs?|hiring|official\s*site|home\s*page|welcome\s+to)\b/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();

    const candidateBrand =
      cleanBrandCandidate(ogSite) ||
      cleanBrandCandidate(appName) ||
      cleanBrandCandidate(titleHead) ||
      cleanBrandCandidate(portalName);

    const rec = sanitizeCompanyRecord(
      {
        company_name: candidateBrand,
        website: toOriginWebsite(baseUrl),
        city: cfg.default_city || 'India',
        category: cfg.default_category || defaultCategory,
      },
      defaultCategory
    );
    if (rec) out.push(rec);
  }

  return out;
}

function deduplicateExtractedCompanies(records) {
  const seen = new Set();
  const unique = [];
  for (const r of records) {
    const dom = normalizeDomain(r.website);
    const normName = normalizeCompanyName(r.company_name);
    const key = dom ? `d:${dom}` : `n:${normName}`;
    if (!normName || seen.has(key)) continue;
    seen.add(key);
    unique.push(r);
  }
  return unique;
}

export async function extractCompaniesFromPortalConfig(portal) {
  const startedAt = Date.now();
  const cfg = typeof portal.extract_config === 'string'
    ? JSON.parse(portal.extract_config || '{}')
    : (portal.extract_config || {});
  const mode = (portal.extract_mode || 'preset').toLowerCase();
  const defaultCategory = portal.group_name || 'General';

  // Official Jooble REST API path when client provides free JOOBLE_API_KEY (never bypasses Cloudflare)
  if (portal.slug === 'jooble' && String(process.env.JOOBLE_API_KEY || '').trim()) {
    const apiKey = String(process.env.JOOBLE_API_KEY).trim();
    await enforceRateLimit('jooble.org', 5000);
    try {
      const jRes = await fetch(`https://jooble.org/api/${encodeURIComponent(apiKey)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ keywords: 'software', location: 'India' }),
        signal: AbortSignal.timeout(15000),
      });
      if (jRes.ok) {
        const data = await jRes.json().catch(() => ({}));
        const jobs = Array.isArray(data?.jobs) ? data.jobs : [];
        const raw = [];
        for (const item of jobs) {
          const rec = sanitizeCompanyRecord(
            {
              company_name: item.company || '',
              website: '',
              city: item.location || 'India',
              category: defaultCategory,
            },
            defaultCategory
          );
          if (rec) raw.push(rec);
        }
        const unique = deduplicateExtractedCompanies(raw);
        return {
          ok: true,
          robotsAllowed: true,
          robotsReason: 'Official Jooble Partner API (1 req / 5s)',
          httpStatus: jRes.status,
          mode: 'json_api',
          durationMs: Date.now() - startedAt,
          error: unique.length === 0 ? 'Jooble API returned 0 companies' : null,
          companies: unique,
        };
      }
    } catch {}
  }

  const fetchRes = cfg.render_js
    ? await compliantBrowserFetch(portal.url)
    : await compliantFetch(portal.url, {
        accept: mode === 'json_api'
          ? 'application/json,text/plain,*/*'
          : mode === 'rss'
          ? 'application/rss+xml,application/xml,text/xml,*/*'
          : undefined,
      });

  if (fetchRes.robotsBlocked) {
    return {
      ok: false,
      robotsAllowed: false,
      robotsReason: fetchRes.robotsReason,
      httpStatus: fetchRes.status,
      mode,
      durationMs: Date.now() - startedAt,
      error: fetchRes.robotsReason,
      companies: [],
    };
  }

  if (!fetchRes.ok || !fetchRes.text) {
    return {
      ok: false,
      robotsAllowed: true,
      robotsReason: fetchRes.robotsReason,
      httpStatus: fetchRes.status,
      mode,
      durationMs: Date.now() - startedAt,
      error: fetchRes.error || `Empty response (HTTP ${fetchRes.status})`,
      companies: [],
    };
  }

  let rawRecords = [];
  const trimmed = fetchRes.text.trim();
  const looksJson = mode === 'json_api' || fetchRes.contentType.includes('application/json') || trimmed.startsWith('{') || trimmed.startsWith('[');
  const looksXml = mode === 'rss' || fetchRes.contentType.includes('xml') || trimmed.startsWith('<?xml') || trimmed.startsWith('<rss');

  if (looksJson) {
    try {
      const parsed = JSON.parse(fetchRes.text);
      rawRecords = extractFromJsonPayload(parsed, cfg, defaultCategory);
    } catch (e) {
      return {
        ok: false,
        robotsAllowed: true,
        robotsReason: fetchRes.robotsReason,
        httpStatus: fetchRes.status,
        mode,
        durationMs: Date.now() - startedAt,
        error: `Invalid JSON response: ${e.message}`,
        companies: [],
      };
    }
  } else if (looksXml) {
    rawRecords = extractFromRssPayload(fetchRes.text, cfg, defaultCategory);
  } else {
    rawRecords = extractFromHtmlCss(fetchRes.text, fetchRes.finalUrl || portal.url, cfg, defaultCategory, portal.name || '');
  }

  const uniqueCompanies = deduplicateExtractedCompanies(rawRecords);

  return {
    ok: true,
    robotsAllowed: true,
    robotsReason: fetchRes.robotsReason,
    httpStatus: fetchRes.status,
    mode,
    durationMs: Date.now() - startedAt,
    error: uniqueCompanies.length === 0 ? 'Page loaded, but 0 company records matched the current selectors/format (portal may require JS rendering or updated CSS selectors).' : null,
    companies: uniqueCompanies,
  };
}

export async function testPortalExtraction(portalConfig, limit = 5) {
  const result = await extractCompaniesFromPortalConfig(portalConfig);
  const samples = result.companies.slice(0, limit);
  for (const s of samples) {
    if (!s.website) {
      s.website = await resolveCompanyWebsite(s.company_name);
    }
  }
  return {
    ok: result.ok,
    robotsAllowed: result.robotsAllowed,
    robotsReason: result.robotsReason,
    httpStatus: result.httpStatus,
    mode: result.mode,
    durationMs: result.durationMs,
    totalExtracted: result.companies.length,
    error: result.error,
    samples,
  };
}

export async function runStage1ForPortal(portalId) {
  const portal = await queryOne(`SELECT * FROM v2_portals WHERE id = ?`, [portalId]);
  if (!portal) {
    const err = new Error('Portal not found');
    err.statusCode = 404;
    throw err;
  }

  const startedAt = new Date().toISOString();
  const result = await extractCompaniesFromPortalConfig(portal);
  const finishedAt = new Date().toISOString();

  if (!result.ok) {
    const statusLabel = result.robotsBlocked ? 'ROBOTS_BLOCKED' : 'FAILED';
    await execute(
      `UPDATE v2_portals SET last_run_at = ?, last_status = ?, last_error = ?, updated_at = ? WHERE id = ?`,
      [finishedAt, statusLabel, result.error || 'Extraction failed', finishedAt, portal.id]
    );
    await execute(
      `INSERT INTO v2_portal_runs (portal_id, portal_name, stage, status, items_found, new_items, duplicates_skipped, robots_blocked, notes, started_at, finished_at)
       VALUES (?, ?, 'STAGE_1', ?, 0, 0, 0, ?, ?, ?, ?)`,
      [portal.id, portal.name, statusLabel, result.robotsBlocked ? 1 : 0, result.error || '', startedAt, finishedAt]
    );
    return {
      portalId: portal.id,
      portalName: portal.name,
      status: statusLabel,
      robotsBlocked: result.robotsBlocked,
      itemsFound: 0,
      newCompanies: 0,
      duplicatesSkipped: 0,
      error: result.error,
    };
  }

  let newCompanies = 0;
  let duplicatesSkipped = 0;
  let enrichedLookups = 0;

  for (const comp of result.companies) {
    const normName = normalizeCompanyName(comp.company_name);
    if (!normName) continue;

    let resolvedWebsite = comp.website || '';
    if (!resolvedWebsite && enrichedLookups < 30) {
      enrichedLookups++;
      resolvedWebsite = await resolveCompanyWebsite(comp.company_name);
    }
    const normDomain = normalizeDomain(resolvedWebsite);

    let existing = null;
    if (normDomain) {
      existing = await queryOne(`SELECT id, website FROM v2_company_master WHERE normalized_domain = ?`, [normDomain]);
    }
    if (!existing) {
      existing = await queryOne(`SELECT id, website FROM v2_company_master WHERE normalized_name = ?`, [normName]);
    }

    if (existing) {
      duplicatesSkipped++;
      if (!existing.website && resolvedWebsite) {
        await execute(
          `UPDATE v2_company_master SET website = ?, normalized_domain = ?, updated_at = ? WHERE id = ?`,
          [resolvedWebsite, normDomain, finishedAt, existing.id]
        );
      }
      continue;
    }

    await execute(
      `INSERT INTO v2_company_master (company_name, normalized_name, website, normalized_domain, career_url, city, category, source_portal_id, source_portal_name, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        comp.company_name,
        normName,
        resolvedWebsite,
        normDomain || '',
        '',
        comp.city || 'Not specified',
        comp.category || portal.group_name || 'General',
        portal.id,
        portal.name,
        finishedAt,
        finishedAt,
      ]
    );
    newCompanies++;
  }

  const countRow = await queryOne(`SELECT COUNT(*) AS cnt FROM v2_company_master WHERE source_portal_id = ?`, [portal.id]);
  const totalForPortal = Number(countRow?.cnt || 0);
  const runStatus = result.companies.length > 0 ? 'SUCCESS' : 'NO_DATA';

  await execute(
    `UPDATE v2_portals SET last_run_at = ?, last_status = ?, last_error = ?, companies_found_count = ?, updated_at = ? WHERE id = ?`,
    [finishedAt, runStatus, result.error || null, totalForPortal, finishedAt, portal.id]
  );

  await execute(
    `INSERT INTO v2_portal_runs (portal_id, portal_name, stage, status, items_found, new_items, duplicates_skipped, robots_blocked, notes, started_at, finished_at)
     VALUES (?, ?, 'STAGE_1', ?, ?, ?, ?, 0, ?, ?, ?)`,
    [
      portal.id,
      portal.name,
      runStatus,
      result.companies.length,
      newCompanies,
      duplicatesSkipped,
      result.error || `Extracted ${result.companies.length} companies (${newCompanies} new, ${duplicatesSkipped} existing skipped)`,
      startedAt,
      finishedAt,
    ]
  );

  return {
    portalId: portal.id,
    portalName: portal.name,
    status: runStatus,
    robotsBlocked: false,
    itemsFound: result.companies.length,
    newCompanies,
    duplicatesSkipped,
    totalForPortal,
    error: result.error,
  };
}

export async function runStage1ForPortals(portalIds = null) {
  let portals = await queryAll(`SELECT * FROM v2_portals WHERE is_enabled = 1 ORDER BY priority_order ASC, id ASC`);
  if (Array.isArray(portalIds) && portalIds.length > 0) {
    const idSet = new Set(portalIds.map(Number));
    portals = portals.filter((p) => idSet.has(Number(p.id)));
  }

  const results = [];
  for (const p of portals) {
    try {
      const r = await runStage1ForPortal(p.id);
      results.push(r);
    } catch (err) {
      results.push({
        portalId: p.id,
        portalName: p.name,
        status: 'FAILED',
        itemsFound: 0,
        newCompanies: 0,
        duplicatesSkipped: 0,
        error: err?.message || 'Error',
      });
    }
  }
  return results;
}

export async function enrichMissingCompanyWebsites(limit = 250) {
  const rows = await queryAll(
    `SELECT id, company_name FROM v2_company_master WHERE website IS NULL OR TRIM(website) = '' ORDER BY id DESC LIMIT ?`,
    [Number(limit)]
  );
  let enriched = 0;
  const nowIso = new Date().toISOString();

  // Process in small concurrent batches of 5 so bulk enrichment stays fast without bursting upstream
  for (let i = 0; i < rows.length; i += 5) {
    const batch = rows.slice(i, i + 5);
    const resolvedList = await Promise.all(
      batch.map(async (row) => ({
        row,
        website: await resolveCompanyWebsite(row.company_name),
      }))
    );

    for (const { row, website } of resolvedList) {
      if (!website) continue;
      const normDomain = normalizeDomain(website);
      await execute(
        `UPDATE v2_company_master SET website = ?, normalized_domain = ?, updated_at = ? WHERE id = ?`,
        [website, normDomain, nowIso, row.id]
      );
      enriched++;
    }
  }

  const totalRow = await queryOne(`SELECT COUNT(*) AS cnt FROM v2_company_master`);
  const withWebsiteRow = await queryOne(
    `SELECT COUNT(*) AS cnt FROM v2_company_master WHERE website IS NOT NULL AND TRIM(website) != ''`
  );
  const totalCompanies = Number(totalRow?.cnt || 0);
  const withWebsite = Number(withWebsiteRow?.cnt || 0);
  const missingWebsite = Math.max(0, totalCompanies - withWebsite);

  return { checked: rows.length, enriched, totalCompanies, withWebsite, missingWebsite };
}
