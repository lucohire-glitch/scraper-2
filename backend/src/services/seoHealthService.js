import { pool } from '../config/db.js';
import {
  submitUrlsToGoogleIndexing,
  submitUrlsToIndexNow,
  isGoogleIndexingConfigured,
  ensureSeoIndexingTable,
  fetchGoogleSearchConsoleSitemaps,
} from './seoIndexingService.js';
import { extractSkillsFromJob } from './scraper/jobEnrichmentService.js';

const BASE_ORIGIN = 'https://lucohire.com';

export const SEO_CITIES_CATALOG = [
  { slug: 'bangalore', name: 'Bengaluru', aliases: ['bangalore', 'bengaluru'] },
  { slug: 'hyderabad', name: 'Hyderabad', aliases: ['hyderabad', 'secunderabad'] },
  { slug: 'mumbai', name: 'Mumbai', aliases: ['mumbai', 'navi mumbai', 'thane'] },
  { slug: 'pune', name: 'Pune', aliases: ['pune'] },
  { slug: 'delhi', name: 'Delhi', aliases: ['delhi', 'new delhi', 'ncr'] },
  { slug: 'gurugram', name: 'Gurugram', aliases: ['gurugram', 'gurgaon'] },
  { slug: 'noida', name: 'Noida', aliases: ['noida', 'greater noida'] },
  { slug: 'chennai', name: 'Chennai', aliases: ['chennai'] },
  { slug: 'kolkata', name: 'Kolkata', aliases: ['kolkata'] },
  { slug: 'ahmedabad', name: 'Ahmedabad', aliases: ['ahmedabad', 'gandhinagar'] },
  { slug: 'jaipur', name: 'Jaipur', aliases: ['jaipur'] },
  { slug: 'kochi', name: 'Kochi', aliases: ['kochi', 'cochin'] },
  { slug: 'indore', name: 'Indore', aliases: ['indore'] },
  { slug: 'chandigarh', name: 'Chandigarh', aliases: ['chandigarh', 'mohali'] },
  { slug: 'ranchi', name: 'Ranchi', aliases: ['ranchi'] },
  { slug: 'dhanbad', name: 'Dhanbad', aliases: ['dhanbad'] },
  { slug: 'surat', name: 'Surat', aliases: ['surat'] },
  { slug: 'nagpur', name: 'Nagpur', aliases: ['nagpur'] },
  { slug: 'coimbatore', name: 'Coimbatore', aliases: ['coimbatore'] },
  { slug: 'lucknow', name: 'Lucknow', aliases: ['lucknow'] },
  { slug: 'bhopal', name: 'Bhopal', aliases: ['bhopal'] },
  { slug: 'patna', name: 'Patna', aliases: ['patna'] },
  { slug: 'visakhapatnam', name: 'Visakhapatnam', aliases: ['visakhapatnam', 'vizag'] },
  { slug: 'vadodara', name: 'Vadodara', aliases: ['vadodara', 'baroda'] },
  { slug: 'bhubaneswar', name: 'Bhubaneswar', aliases: ['bhubaneswar'] },
  { slug: 'remote', name: 'Remote', aliases: ['remote', 'work from home', 'wfh'] },
];

export const SEO_CATEGORIES_CATALOG = [
  { slug: 'software-engineer', name: 'Software Engineer', keywords: ['software engineer', 'software developer', 'sde'] },
  { slug: 'frontend-developer', name: 'Frontend Developer', keywords: ['frontend', 'front-end', 'front end', 'ui developer'] },
  { slug: 'backend-developer', name: 'Backend Developer', keywords: ['backend', 'back-end', 'back end'] },
  { slug: 'full-stack-developer', name: 'Full Stack Developer', keywords: ['full stack', 'fullstack', 'full-stack'] },
  { slug: 'react-developer', name: 'React Developer', keywords: ['react'] },
  { slug: 'python-developer', name: 'Python Developer', keywords: ['python'] },
  { slug: 'java-developer', name: 'Java Developer', keywords: ['java developer', 'java engineer', 'core java', 'spring boot'] },
  { slug: 'data-analyst', name: 'Data Analyst', keywords: ['data analyst', 'business intelligence', 'power bi', 'tableau'] },
  { slug: 'data-scientist', name: 'Data Scientist', keywords: ['data scientist', 'machine learning', 'ai engineer'] },
  { slug: 'devops-engineer', name: 'DevOps Engineer', keywords: ['devops', 'sre', 'site reliability', 'kubernetes'] },
  { slug: 'cloud-engineer', name: 'Cloud Engineer', keywords: ['cloud engineer', 'aws engineer', 'azure engineer', 'gcp'] },
  { slug: 'product-manager', name: 'Product Manager', keywords: ['product manager', 'product owner'] },
  { slug: 'qa-engineer', name: 'QA Engineer', keywords: ['qa engineer', 'quality assurance', 'test engineer', 'sdet', 'automation test'] },
  { slug: 'ui-ux-designer', name: 'UI UX Designer', keywords: ['ui/ux', 'ux designer', 'ui designer', 'product designer'] },
  { slug: 'business-analyst', name: 'Business Analyst', keywords: ['business analyst'] },
  { slug: 'data-entry', name: 'Data Entry', keywords: ['data entry', 'back office', 'mis executive'] },
  { slug: 'sales-manager', name: 'Sales Manager', keywords: ['sales manager', 'business development', 'account executive'] },
  { slug: 'hr-manager', name: 'HR Manager', keywords: ['hr manager', 'human resources', 'talent acquisition', 'recruiter'] },
  { slug: 'digital-marketing', name: 'Digital Marketing', keywords: ['digital marketing', 'seo specialist', 'performance marketing'] },
  { slug: 'accountant', name: 'Accountant', keywords: ['accountant', 'chartered accountant', 'accounts executive', 'tally'] },
  { slug: 'customer-support', name: 'Customer Support', keywords: ['customer support', 'customer service', 'technical support'] },
  { slug: 'operations-manager', name: 'Operations Manager', keywords: ['operations manager', 'operations executive', 'supply chain'] },
];

let _tablesReady = null;
const _uniqueBlockCache = new Map();
const UNIQUE_BLOCK_TTL_MS = 10 * 60 * 1000;

export async function ensureSeoHealthTables() {
  if (_tablesReady) return _tablesReady;
  _tablesReady = (async () => {
    await ensureSeoIndexingTable();
    await pool.query(`
      ALTER TABLE scraped_jobs ADD COLUMN IF NOT EXISTS seo_slug TEXT;
      ALTER TABLE scraped_jobs ADD COLUMN IF NOT EXISTS valid_through TIMESTAMPTZ;
      CREATE INDEX IF NOT EXISTS idx_scraped_jobs_seo_slug
        ON scraped_jobs (seo_slug) WHERE seo_slug IS NOT NULL;
      CREATE INDEX IF NOT EXISTS idx_scraped_jobs_valid_through
        ON scraped_jobs (valid_through) WHERE status = 'ACTIVE' AND is_published = true;

      CREATE TABLE IF NOT EXISTS seo_landing_pages (
        id SERIAL PRIMARY KEY,
        page_type VARCHAR(24) NOT NULL,
        url_path TEXT UNIQUE NOT NULL,
        city_slug TEXT DEFAULT '',
        city_name TEXT DEFAULT '',
        category_slug TEXT DEFAULT '',
        category_name TEXT DEFAULT '',
        active_jobs_count INT DEFAULT 0,
        avg_salary_min INT,
        avg_salary_max INT,
        salary_sample_count INT DEFAULT 0,
        status VARCHAR(16) DEFAULT 'SKIPPED',
        in_sitemap BOOLEAN DEFAULT false,
        last_recalculated_at TIMESTAMPTZ DEFAULT now()
      );
      CREATE INDEX IF NOT EXISTS idx_seo_landing_status_sitemap
        ON seo_landing_pages (status, in_sitemap, active_jobs_count DESC);

      CREATE TABLE IF NOT EXISTS seo_indexing_queue (
        id SERIAL PRIMARY KEY,
        job_id INT,
        url TEXT NOT NULL,
        type VARCHAR(24) NOT NULL DEFAULT 'URL_UPDATED',
        priority SMALLINT NOT NULL DEFAULT 1,
        status VARCHAR(24) NOT NULL DEFAULT 'PENDING',
        attempts INT DEFAULT 0,
        max_attempts INT DEFAULT 3,
        next_retry_at TIMESTAMPTZ DEFAULT now(),
        http_status INT,
        response_body TEXT,
        created_at TIMESTAMPTZ DEFAULT now(),
        updated_at TIMESTAMPTZ DEFAULT now()
      );
      CREATE INDEX IF NOT EXISTS idx_seo_indexing_queue_pending
        ON seo_indexing_queue (status, priority ASC, next_retry_at ASC);
      CREATE INDEX IF NOT EXISTS idx_seo_indexing_queue_created
        ON seo_indexing_queue (created_at DESC);

      CREATE TABLE IF NOT EXISTS seo_technical_checks (
        id SERIAL PRIMARY KEY,
        check_type VARCHAR(32) NOT NULL,
        payload JSONB NOT NULL,
        created_at TIMESTAMPTZ DEFAULT now()
      );
      CREATE INDEX IF NOT EXISTS idx_seo_technical_checks_type
        ON seo_technical_checks (check_type, created_at DESC);
    `);
  })().catch((err) => {
    _tablesReady = null;
    throw err;
  });
  return _tablesReady;
}

export function slugifyBasic(str, maxLen = 60) {
  return String(str || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLen)
    .replace(/-+$/g, '');
}

export function computeImmutableJobSlug(job) {
  if (job?.seo_slug) return String(job.seo_slug).trim();
  const id = String(job?.id || '').trim();
  const titlePart = slugifyBasic(job?.title || 'job', 52) || 'job';
  const raw = String(job?.location || '').trim();
  const compLower = String(job?.company_name || '').toLowerCase();
  const noiseRe = /^(india|usa|u\.s\.|united states|uk|united kingdom|office|hybrid|on-site|onsite|remote|multiple|multiple locations|worldwide|global|branch|hq|headquarters|building|floor|tower)$/i;
  const tokens = raw.split(/[,|\-/()]+/).map((t) => t.trim()).filter((t) => t.length >= 2 && !/^\d+$/.test(t));
  let cleanCity = '';
  for (const tok of tokens) {
    if (noiseRe.test(tok)) continue;
    if (compLower && compLower.includes(tok.toLowerCase()) && tok.length >= 4) continue;
    cleanCity = tok;
    break;
  }
  const cityPart = cleanCity ? slugifyBasic(cleanCity, 22) : '';
  return [titlePart, cityPart, id].filter(Boolean).join('-');
}

export const FX_TO_INR = {
  INR: 1,
  USD: 84,
  EUR: 91,
  GBP: 107,
  CHF: 95,
  CAD: 61,
  AUD: 55,
  SGD: 63,
  AED: 23,
};

export function detectCurrencyFromLocation(location = '') {
  const loc = String(location || '').toLowerCase();
  if (!loc) return 'INR';
  if (/\b(united states|usa|u\.s\.|texas|california|new york|washington|illinois|massachusetts|florida|arizona|georgia|virginia|ohio|pennsylvania|north carolina|new jersey|michigan|colorado)\b/i.test(loc)) return 'USD';
  if (/\b(united kingdom|uk|england|scotland|london|manchester|birmingham|edinburgh)\b/i.test(loc)) return 'GBP';
  if (/\b(switzerland|zurich|geneva|basel)\b/i.test(loc)) return 'CHF';
  if (/\b(canada|toronto|vancouver|montreal|ottawa|calgary|ontario)\b/i.test(loc)) return 'CAD';
  if (/\b(australia|sydney|melbourne|brisbane|perth)\b/i.test(loc)) return 'AUD';
  if (/\b(singapore)\b/i.test(loc)) return 'SGD';
  if (/\b(dubai|abu dhabi|uae|united arab emirates)\b/i.test(loc)) return 'AED';
  if (/\b(italy|italia|genoa|milan|rome|germany|berlin|munich|frankfurt|hamburg|france|paris|lyon|spain|madrid|barcelona|netherlands|amsterdam|rotterdam|belgium|brussels|austria|vienna|ireland|dublin|portugal|lisbon|finland|helsinki|luxembourg)\b/i.test(loc)) return 'EUR';
  return 'INR';
}

export function detectSalaryUnit(rawSalary = '') {
  const s = String(rawSalary || '').toLowerCase();
  if (/\b(hr|hour|hourly|\/hr?|per\s+hour)\b/i.test(s)) return 'HOUR';
  if (/\b(day|daily|\/d|per\s+day)\b/i.test(s)) return 'DAY';
  if (/\b(wk|week|weekly|\/wk|per\s+week)\b/i.test(s)) return 'WEEK';
  if (/\b(mo|month|monthly|pm|per\s+month|\/mo?)\b/i.test(s)) return 'MONTH';
  if (/\b(yr|year|yearly|annum|annual|annually|p\.?a\.?|lpa|lakhs?)\b/i.test(s)) return 'YEAR';
  return 'AUTO';
}

export function parseSalaryNumeric(rawSalary, defaultCurrency = 'INR') {
  const s = String(rawSalary || '').trim();
  if (!s) return null;
  const currency = /\$|usd/i.test(s)
    ? 'USD'
    : /€|eur/i.test(s)
      ? 'EUR'
      : /£|gbp/i.test(s)
        ? 'GBP'
        : /\bchf\b/i.test(s)
          ? 'CHF'
          : /\bcad\b/i.test(s)
            ? 'CAD'
            : /\baud\b/i.test(s)
              ? 'AUD'
              : /\bsgd\b/i.test(s)
                ? 'SGD'
                : /\baed\b/i.test(s)
                  ? 'AED'
                  : /₹|inr|\brs\.?/i.test(s)
                    ? 'INR'
                    : defaultCurrency;
  let unitText = detectSalaryUnit(s);
  const isLakh = /lpa|lakhs?|l\b/i.test(s) && currency === 'INR';
  // Normalize European thousands dots (e.g. "50.000" -> "50000") while preserving decimals like "50000.0000" or "6.5"
  const normNumStr = s.replace(/\b(\d{1,3})\.(\d{3})(?!\d)/g, '$1$2');
  const nums = [...normNumStr.matchAll(/(\d+(?:,\d{2,3})*(?:\.\d+)?)/g)]
    .map((m) => parseFloat(m[1].replace(/,/g, '')))
    .filter((n) => !Number.isNaN(n) && n > 0);
  if (nums.length === 0) return null;

  let mult = 1;
  if (isLakh && nums[0] < 500) mult = 100000;
  else if (/\d\s*k\b/i.test(normNumStr) && nums[0] < 5000) mult = 1000;

  const min = Math.round(nums[0] * mult);
  const max = nums.length > 1 ? Math.round(Math.max(nums[0], nums[1]) * mult) : min;

  if (unitText === 'AUTO') {
    if (currency === 'INR' && min >= 5000 && max < 90000) unitText = 'MONTH';
    else if (currency !== 'INR' && min < 250) unitText = 'HOUR';
    else if (currency !== 'INR' && min >= 800 && max <= 12000) unitText = 'MONTH';
    else unitText = 'YEAR';
  }

  // Reject bogus tiny or unrealistic outlier values
  if (min <= 0) return null;
  if (unitText === 'YEAR') {
    if (currency === 'INR' && (min < 100000 || max > 10000000)) return null;
    if (currency !== 'INR' && (min < 10000 || max > 2000000)) return null;
    if (max > min * 10 && max > 5000000) return null;
  }
  if (unitText === 'MONTH') {
    if (currency === 'INR' && (min < 8000 || max > 500000)) return null;
    if (currency !== 'INR' && (min < 500 || max > 100000)) return null;
  }
  if (unitText === 'HOUR' && min < 50 && currency === 'INR') return null;

  return { min, max, currency, unitText };
}

function getCurrencySymbol(currency) {
  if (currency === 'USD' || currency === 'CAD' || currency === 'AUD' || currency === 'SGD') return '$';
  if (currency === 'EUR') return '€';
  if (currency === 'GBP') return '£';
  if (currency === 'CHF') return 'CHF ';
  if (currency === 'AED') return 'AED ';
  return '₹';
}

function formatLpaAmount(inrAnnual) {
  const lpa = inrAnnual / 100000;
  return lpa >= 100
    ? String(Math.round(lpa))
    : lpa.toFixed(1).replace(/\.0$/, '');
}

export function formatSalaryDetailed(rawSalary, location = '') {
  const raw = String(rawSalary || '').trim();
  if (!raw) return null;
  const defaultCur = detectCurrencyFromLocation(location);
  const parsed = parseSalaryNumeric(raw, defaultCur);
  if (!parsed) return null;

  const mult = parsed.unitText === 'MONTH' ? 12 : parsed.unitText === 'WEEK' ? 52 : parsed.unitText === 'DAY' ? 260 : parsed.unitText === 'HOUR' ? 2080 : 1;
  const fx = FX_TO_INR[parsed.currency] || 1;
  const annualMinInr = Math.round(parsed.min * mult * fx);
  const annualMaxInr = Math.round(parsed.max * mult * fx);

  // Format consistently in LPA for both min & max (never mix Monthly and LPA)
  let lpaText = '';
  if (annualMinInr >= 100000) {
    const minLpa = formatLpaAmount(annualMinInr);
    const maxLpa = formatLpaAmount(annualMaxInr);
    lpaText = annualMaxInr > annualMinInr && maxLpa !== minLpa
      ? `₹${minLpa}–${maxLpa} LPA`
      : `₹${minLpa} LPA`;
  } else {
    lpaText = annualMaxInr > annualMinInr
      ? `₹${annualMinInr.toLocaleString('en-IN')}–${annualMaxInr.toLocaleString('en-IN')}/yr`
      : `₹${annualMinInr.toLocaleString('en-IN')}/yr`;
  }

  const sym = getCurrencySymbol(parsed.currency);
  const unitSuffix = parsed.unitText === 'MONTH' ? '/mo' : parsed.unitText === 'HOUR' ? '/hr' : parsed.unitText === 'DAY' ? '/day' : parsed.unitText === 'WEEK' ? '/wk' : '/yr';
  const originalText = parsed.max > parsed.min
    ? `${sym}${parsed.min.toLocaleString('en-US')}–${sym}${parsed.max.toLocaleString('en-US')}${unitSuffix}`
    : `${sym}${parsed.min.toLocaleString('en-US')}${unitSuffix}`;

  return {
    lpaText,
    originalText,
    currency: parsed.currency,
    unitText: parsed.unitText,
    annualMinInr,
    annualMaxInr,
    isConverted: parsed.currency !== 'INR' || parsed.unitText !== 'YEAR',
  };
}

export function formatSalaryRangeDisplay(rawSalary, defaultCurrency = 'INR', location = '') {
  const raw = String(rawSalary || '').trim();
  if (!raw) return '';
  const locHint = location || (defaultCurrency === 'USD' ? 'United States' : defaultCurrency === 'EUR' ? 'Italy' : defaultCurrency === 'GBP' ? 'United Kingdom' : '');
  const detailed = formatSalaryDetailed(raw, locHint);
  if (!detailed) {
    if (/\d/.test(raw)) return '';
    return raw;
  }
  return detailed.lpaText;
}

function toAnnualValue(parsed) {
  if (!parsed) return null;
  const mult = parsed.unitText === 'MONTH' ? 12 : parsed.unitText === 'WEEK' ? 52 : parsed.unitText === 'DAY' ? 260 : parsed.unitText === 'HOUR' ? 2000 : 1;
  const min = Math.round(parsed.min * mult);
  const max = Math.round(parsed.max * mult);
  if (parsed.currency === 'INR' && (min < 100000 || max > 5000000)) return null;
  return {
    min,
    max,
    mid: Math.round((min + max) / 2),
    currency: parsed.currency,
  };
}

export function formatSalaryShort(amount, currency = 'INR', unitText = 'YEAR') {
  const sym = currency === 'USD' ? '$' : currency === 'EUR' ? '€' : currency === 'GBP' ? '£' : '₹';
  if (unitText === 'MONTH') {
    return `${sym}${Math.round(amount).toLocaleString('en-IN')}/month`;
  }
  if (currency === 'INR' && unitText === 'YEAR') {
    const lpaNum = amount / 100000;
    const lpa = amount % 100000 === 0 ? String(Math.round(lpaNum)) : lpaNum.toFixed(1).replace(/\.0$/, '');
    return `${sym}${lpa} LPA`;
  }
  if (currency === 'INR' && amount >= 100000) {
    const lpaNum = amount / 100000;
    const lpa = amount % 100000 === 0 ? String(Math.round(lpaNum)) : lpaNum.toFixed(1).replace(/\.0$/, '');
    return `${sym}${lpa} LPA`;
  }
  return `${sym}${Math.round(amount).toLocaleString('en-IN')}`;
}

export function matchCityFromJob(job) {
  const loc = `${job?.location || ''} ${job?.work_mode || ''}`.toLowerCase();
  const matches = [];
  for (const c of SEO_CITIES_CATALOG) {
    if (c.aliases.some((al) => loc.includes(al))) {
      matches.push(c);
    }
  }
  return matches;
}

export function matchCategoriesFromJob(job) {
  const titleDept = `${job?.title || ''} ${job?.department || ''}`.toLowerCase();
  const matches = [];
  for (const cat of SEO_CATEGORIES_CATALOG) {
    if (cat.keywords.some((kw) => titleDept.includes(kw))) {
      matches.push(cat);
    }
  }
  return matches;
}

function cleanRoleTerm(title = '') {
  const words = String(title || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !['the', 'and', 'for', 'with', 'senior', 'junior', 'lead', 'staff', 'intern', 'opening', 'hiring', 'urgent', 'immediate', 'job'].includes(w));
  return words.slice(0, 2).join(' ');
}

export async function getJobUniqueBlocks(job) {
  if (!job) {
    return {
      citySalary: { visible: false, sampleCount: 0 },
      topSkills: [],
      relatedJobs: [],
      liveLinks: {},
    };
  }

  await ensureSeoHealthTables();
  const rawLocCombined = `${job.location || ''} ${(String(job.description || '').match(/Location\s*[:\-]\s*([^\n<]{2,120})/i)?.[1]) || ''}`;
  const normalizedJobForCity = {
    ...job,
    location: rawLocCombined
      .replace(/\branoli\b/gi, 'vadodara')
      .replace(/\bhazira\b/gi, 'surat'),
  };
  const cityMatches = matchCityFromJob(normalizedJobForCity).filter((c) => c.slug !== 'remote');
  const primaryCity = cityMatches[0] || (String(job.work_mode || '').toLowerCase().includes('remote') ? SEO_CITIES_CATALOG.find((c) => c.slug === 'remote') : null);
  const matchedCats = matchCategoriesFromJob(job);
  const primaryCat = matchedCats[0] || null;
  const roleWords = String(job.title || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !['the', 'and', 'for', 'with', 'senior', 'junior', 'lead', 'staff', 'intern', 'opening', 'hiring', 'urgent', 'immediate', 'job'].includes(w));
  const roleSearchTerm = primaryCat?.keywords[0] || cleanRoleTerm(job.title) || '';
  const singleRoleFallbackTerm = roleWords[roleWords.length - 1] || roleWords[0] || String(job.department || '').trim();

  const descLen = String(job.description || '').length;
  const skillCnt = Array.isArray(job.skills) ? job.skills.length : 0;
  const cacheKey = `${job.id}:${primaryCity?.slug || 'none'}:${primaryCat?.slug || roleSearchTerm}:${descLen}:${skillCnt}`;
  const cached = _uniqueBlockCache.get(cacheKey);
  if (cached && Date.now() - cached.at < UNIQUE_BLOCK_TTL_MS) {
    return cached.value;
  }

  // 1. Real DB Salary stats for this role in this city (minimum 3 jobs with genuine salary required!)
  let citySalary = { visible: false, sampleCount: 0, cityName: primaryCity?.name || '', roleLabel: primaryCat?.name || job.title || '' };
  try {
    const querySalaryRows = async (term, aliases) => {
      if (!term) return [];
      const params = [`%${term}%`];
      let locWhere = '';
      if (aliases && aliases.length > 0) {
        const ors = aliases.map((a) => {
          params.push(`%${a}%`);
          return `location ILIKE $${params.length}`;
        });
        locWhere = `AND (${ors.join(' OR ')})`;
      }
      const { rows } = await pool.query(
        `SELECT salary
         FROM scraped_jobs
         WHERE status = 'ACTIVE'
           AND is_published = true
           AND salary IS NOT NULL
           AND TRIM(salary) <> ''
           AND title ILIKE $1
           ${locWhere}
         LIMIT 200`,
        params
      );
      return rows || [];
    };

    const rawCityAliases = primaryCity ? primaryCity.aliases : [];
    const searchAttempts = [
      primaryCity && roleSearchTerm ? { term: roleSearchTerm, aliases: rawCityAliases } : null,
      primaryCity && singleRoleFallbackTerm ? { term: singleRoleFallbackTerm, aliases: rawCityAliases } : null,
      primaryCity ? { term: '%', aliases: rawCityAliases } : null,
    ].filter(Boolean);

    let annualList = [];
    for (const att of searchAttempts) {
      if (att.term === '%' && att.aliases.length > 0) {
        // City-wide fallback when role+city < 3 salary rows
        const ors = att.aliases.map((_, i) => `location ILIKE $${i + 1}`).join(' OR ');
        const { rows: cityAllSal } = await pool.query(
          `SELECT salary FROM scraped_jobs WHERE status = 'ACTIVE' AND is_published = true AND salary IS NOT NULL AND TRIM(salary) <> '' AND (${ors}) LIMIT 200`,
          att.aliases.map((a) => `%${a}%`)
        );
        annualList = (cityAllSal || [])
          .map((r) => toAnnualValue(parseSalaryNumeric(r.salary)))
          .filter((a) => a && a.currency === 'INR' && a.min >= 120000 && a.max <= 4000000);
      } else {
        const salRows = await querySalaryRows(att.term, att.aliases);
        annualList = salRows
          .map((r) => toAnnualValue(parseSalaryNumeric(r.salary)))
          .filter((a) => a && a.currency === 'INR' && a.min >= 120000 && a.max <= 4000000);
      }
      if (annualList.length >= 3) break;
    }

    if (annualList.length >= 3 && primaryCity) {
      const sortedMins = annualList.map((a) => a.min).sort((a, b) => a - b);
      const sortedMaxs = annualList.map((a) => a.max).sort((a, b) => a - b);
      const loIdx = Math.floor((sortedMins.length - 1) * 0.1);
      const hiIdx = Math.ceil((sortedMaxs.length - 1) * 0.9);
      const minVal = sortedMins[loIdx];
      const maxVal = Math.min(4000000, Math.max(minVal, sortedMaxs[hiIdx]));
      const rawAvg = Math.round(annualList.reduce((acc, a) => acc + a.mid, 0) / annualList.length);
      const avgVal = Math.min(3000000, Math.max(minVal, rawAvg));

      const otherRes = await pool.query(
        `SELECT city_name, url_path, avg_salary_min, avg_salary_max, salary_sample_count
         FROM seo_landing_pages
         WHERE page_type = 'category_city'
           AND category_slug = $1
           AND city_slug <> $2
           AND salary_sample_count >= 3
           AND avg_salary_min IS NOT NULL
           AND avg_salary_max IS NOT NULL
           AND avg_salary_max <= 4000000
           AND status = 'LIVE'
         ORDER BY active_jobs_count DESC
         LIMIT 3`,
        [primaryCat?.slug || '', primaryCity.slug]
      ).catch(() => ({ rows: [] }));

      citySalary = {
        visible: true,
        sampleCount: annualList.length,
        cityName: primaryCity.name,
        roleLabel: primaryCat?.name || job.title,
        currency: 'INR',
        minAnnual: minVal,
        maxAnnual: maxVal,
        avgAnnual: avgVal,
        minFormatted: formatSalaryShort(minVal, 'INR', 'YEAR'),
        maxFormatted: formatSalaryShort(maxVal, 'INR', 'YEAR'),
        avgFormatted: formatSalaryShort(avgVal, 'INR', 'YEAR'),
        otherCities: (otherRes.rows || []).map((o) => {
          const avgCity = Math.min(3000000, Math.round(((o.avg_salary_min || 0) + (o.avg_salary_max || 0)) / 2));
          return {
            cityName: o.city_name === 'Bangalore' ? 'Bengaluru' : o.city_name,
            urlPath: o.url_path,
            avgFormatted: formatSalaryShort(avgCity, 'INR', 'YEAR'),
          };
        }),
      };
    }
  } catch {}

  // 2. Skills strictly derived from THIS job's JD text and verified source skills (never polluted by wrong-category jobs)
  const extractedSkills = extractSkillsFromJob({
    title: job.title,
    description: job.description,
    existingSkills: Array.isArray(job.skills) ? job.skills : [],
  });
  const topSkills = extractedSkills.map((name) => ({ name, count: 1 }));

  // 3. Related 6 active jobs (deduplicated by title + company, never repeating current or identical roles)
  let relatedJobs = [];
  const normRelKey = (r) => {
    const t = String(r?.title || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    const c = String(r?.company_name || '').toLowerCase().replace(/\.\.\.$/, '').replace(/[^a-z0-9]+/g, ' ').trim().split(' ').slice(0, 2).join(' ');
    return `${t}|${c}`;
  };
  const seenRelKeys = new Set([normRelKey(job)]);
  const pushUniqueRelated = (rows) => {
    for (const r of rows || []) {
      const k = normRelKey(r);
      if (seenRelKeys.has(k)) continue;
      seenRelKeys.add(k);
      relatedJobs.push(r);
      if (relatedJobs.length >= 6) break;
    }
  };
  try {
    const cityAliases = primaryCity ? primaryCity.aliases : [];
    const fetchRel = async (term, aliases, limitNeeded) => {
      if (limitNeeded <= 0) return [];
      const excludeIds = [job.id, ...relatedJobs.map((r) => r.id)];
      const params = [excludeIds];
      let titleClause = '';
      if (term) {
        params.push(`%${term}%`);
        titleClause = `AND (title ILIKE $${params.length} OR department ILIKE $${params.length})`;
      }
      let cityClause = '';
      if (aliases && aliases.length > 0) {
        const ors = aliases.map((a) => {
          params.push(`%${a}%`);
          return `location ILIKE $${params.length}`;
        });
        cityClause = `AND (${ors.join(' OR ')})`;
      }
      params.push(Math.max(18, limitNeeded * 4));
      const { rows } = await pool.query(
        `SELECT id, seo_slug, company_name, title, location, work_mode, employment_type, salary, experience, last_verified_at, created_at
         FROM scraped_jobs
         WHERE NOT (id = ANY($1::int[]))
           AND status = 'ACTIVE'
           AND is_published = true
           AND LENGTH(TRIM(COALESCE(title, ''))) >= 4
           AND RIGHT(TRIM(COALESCE(title, '')), 1) <> '.'
           ${titleClause}
           ${cityClause}
         ${!titleClause && !cityClause ? 'ORDER BY id DESC' : ''}
         LIMIT $${params.length}`,
        params
      );
      return rows || [];
    };

    if (roleSearchTerm && cityAliases.length > 0) {
      pushUniqueRelated(await fetchRel(roleSearchTerm, cityAliases, 6 - relatedJobs.length));
    }
    if (relatedJobs.length < 6 && singleRoleFallbackTerm && cityAliases.length > 0) {
      pushUniqueRelated(await fetchRel(singleRoleFallbackTerm, cityAliases, 6 - relatedJobs.length));
    }
    if (relatedJobs.length < 6 && (roleSearchTerm || singleRoleFallbackTerm)) {
      pushUniqueRelated(await fetchRel(roleSearchTerm || singleRoleFallbackTerm, [], 6 - relatedJobs.length));
    }
    if (relatedJobs.length < 6 && job.company_id) {
      const excludeIds = [job.id, ...relatedJobs.map((r) => r.id)];
      const { rows: compRows } = await pool.query(
        `SELECT id, seo_slug, company_name, title, location, work_mode, employment_type, salary, experience, last_verified_at, created_at
         FROM scraped_jobs
         WHERE NOT (id = ANY($1::int[]))
           AND company_id = $2
           AND status = 'ACTIVE'
           AND is_published = true
         ORDER BY id DESC
         LIMIT $3`,
        [excludeIds, job.company_id, 20]
      );
      pushUniqueRelated(compRows);
    }
    if (relatedJobs.length < 6 && cityAliases.length > 0) {
      pushUniqueRelated(await fetchRel('', cityAliases, 6 - relatedJobs.length));
    }
  } catch {}

  // 4. Live (3+ active jobs) city / category links only — never link to thin/noindex pages!
  const liveLinks = {
    cityUrl: null,
    cityLabel: primaryCity?.name || '',
    categoryUrl: null,
    categoryLabel: primaryCat?.name || '',
    categoryCityUrl: null,
  };
  try {
    const checkPaths = [
      primaryCity ? `/jobs-in-${primaryCity.slug}` : '',
      primaryCat ? `/${primaryCat.slug}-jobs` : '',
      primaryCat && primaryCity ? `/${primaryCat.slug}-jobs-in-${primaryCity.slug}` : '',
    ].filter(Boolean);
    if (checkPaths.length > 0) {
      const { rows: lpRows } = await pool.query(
        `SELECT url_path, page_type, active_jobs_count
         FROM seo_landing_pages
         WHERE url_path = ANY($1::text[]) AND status = 'LIVE' AND active_jobs_count >= 3`,
        [checkPaths]
      );
      for (const lp of lpRows || []) {
        if (lp.page_type === 'city') liveLinks.cityUrl = lp.url_path;
        if (lp.page_type === 'category') liveLinks.categoryUrl = lp.url_path;
        if (lp.page_type === 'category_city') liveLinks.categoryCityUrl = lp.url_path;
      }
    }
  } catch {}

  const value = {
    citySalary,
    topSkills,
    relatedJobs: relatedJobs.map((r) => ({ ...r, slug: computeImmutableJobSlug(r) })),
    liveLinks,
  };
  if (_uniqueBlockCache.size > 500) _uniqueBlockCache.clear();
  _uniqueBlockCache.set(cacheKey, { at: Date.now(), value });
  return value;
}

export async function recalculateSeoLandingPages() {
  await ensureSeoHealthTables();
  const startMs = Date.now();

  // Single deduplicated scan over active published jobs (unique by apply_url / id)
  const { rows } = await pool.query(`
    SELECT DISTINCT ON (COALESCE(NULLIF(LOWER(TRIM(apply_url)), ''), id::text))
      title, department, location, work_mode, salary
    FROM scraped_jobs
    WHERE status = 'ACTIVE'
      AND is_published = true
      AND (valid_through IS NULL OR valid_through >= now())
      AND description IS NOT NULL
      AND pg_column_size(description) >= 30
      AND LENGTH(TRIM(COALESCE(title, ''))) >= 4
      AND RIGHT(TRIM(COALESCE(title, '')), 1) <> '.'
    ORDER BY COALESCE(NULLIF(LOWER(TRIM(apply_url)), ''), id::text), company_id ASC, id ASC
  `);

  const map = new Map();
  const ensureBucket = (pageType, urlPath, citySlug, cityName, categorySlug, categoryName) => {
    let b = map.get(urlPath);
    if (!b) {
      b = { pageType, urlPath, citySlug, cityName, categorySlug, categoryName, count: 0, salMins: [], salMaxs: [] };
      map.set(urlPath, b);
    }
    return b;
  };

  for (const c of SEO_CITIES_CATALOG) {
    ensureBucket('city', `/jobs-in-${c.slug}`, c.slug, c.name, '', '');
  }
  for (const cat of SEO_CATEGORIES_CATALOG) {
    ensureBucket('category', `/${cat.slug}-jobs`, '', '', cat.slug, cat.name);
    for (const c of SEO_CITIES_CATALOG.slice(0, 16)) {
      ensureBucket('category_city', `/${cat.slug}-jobs-in-${c.slug}`, c.slug, c.name, cat.slug, cat.name);
    }
  }

  for (const row of rows || []) {
    const rawLoc = String(row.location || '')
      .replace(/ranoli\s*(?:works|gidc|industrial)?/gi, 'Vadodara, Gujarat, India')
      .replace(/hazira\s*(?:works|manufacturing)?/gi, 'Surat, Gujarat, India');
    const cities = matchCityFromJob({ ...row, location: rawLoc });
    const cats = matchCategoriesFromJob(row);
    const currencyHint = /\b(united states|usa|texas|california|new york|canada|remote - us)\b/i.test(rawLoc) ? 'USD' : 'INR';
    const ann = toAnnualValue(parseSalaryNumeric(row.salary, currencyHint));

    const addSample = (bucket) => {
      bucket.count++;
      if (ann && ann.currency === 'INR' && ann.min >= 120000 && ann.max <= 4000000) {
        bucket.salMins.push(ann.min);
        bucket.salMaxs.push(ann.max);
      }
    };

    for (const c of cities) {
      addSample(ensureBucket('city', `/jobs-in-${c.slug}`, c.slug, c.name, '', ''));
    }
    for (const cat of cats) {
      addSample(ensureBucket('category', `/${cat.slug}-jobs`, '', '', cat.slug, cat.name));
      for (const c of cities) {
        addSample(ensureBucket('category_city', `/${cat.slug}-jobs-in-${c.slug}`, c.slug, c.name, cat.slug, cat.name));
      }
    }
  }

  // Phase 3: Evaluate Company Pages (/company-{company}-jobs) using strict >= 3 unique active jobs rule
  const { rows: companyAggRows } = await pool.query(`
    SELECT c.name AS company_name,
           COUNT(DISTINCT COALESCE(NULLIF(LOWER(TRIM(j.apply_url)), ''), j.id::text))::int AS real_cnt
    FROM scraped_companies c
    JOIN scraped_jobs j ON j.company_id = c.id
    WHERE j.status = 'ACTIVE'
      AND j.is_published = true
      AND (j.valid_through IS NULL OR j.valid_through >= now())
      AND j.description IS NOT NULL
      AND pg_column_size(j.description) >= 30
      AND LENGTH(TRIM(COALESCE(j.title, ''))) >= 4
      AND RIGHT(TRIM(COALESCE(j.title, '')), 1) <> '.'
      AND c.name NOT LIKE '%...'
      AND LENGTH(TRIM(COALESCE(c.name, ''))) >= 2
    GROUP BY c.name
    ORDER BY real_cnt DESC
  `);

  const compDedup = new Map();
  for (const cr of companyAggRows || []) {
    const cleanComp = String(cr.company_name || '').replace(/\s+/g, ' ').trim();
    const cSlug = slugifyBasic(cleanComp, 60);
    if (!cSlug || cSlug.length < 2) continue;
    const prev = compDedup.get(cSlug);
    const cnt = Number(cr.real_cnt || 0);
    if (!prev || cnt > prev.count) {
      compDedup.set(cSlug, { cSlug, companyName: cleanComp, count: cnt });
    }
  }
  const compAll = [...compDedup.values()].sort((a, b) => b.count - a.count);
  // Uncapped full DB evaluation: every company with 3+ unique active jobs is LIVE; <3 is SKIPPED (Noindex)
  const liveCompanies = compAll.filter((c) => c.count >= 3);
  const thinCompanies = compAll.filter((c) => c.count > 0 && c.count < 3);
  for (const c of [...liveCompanies, ...thinCompanies]) {
    const b = ensureBucket('company', `/company-${c.cSlug}-jobs`, c.cSlug, c.companyName, '', '');
    b.count = c.count;
  }

  const runStamp = new Date();
  const entries = [...map.values()];
  const CHUNK = 150;
  for (let i = 0; i < entries.length; i += CHUNK) {
    const batch = entries.slice(i, i + CHUNK);
    const vals = [];
    const phs = [];
    let idx = 1;
    for (const b of batch) {
      const sampleCnt = b.salMins.length;
      let avgMin = null;
      let avgMax = null;
      if (sampleCnt >= 3) {
        const sMins = [...b.salMins].sort((a, x) => a - x);
        const sMaxs = [...b.salMaxs].sort((a, x) => a - x);
        const lo = Math.floor((sMins.length - 1) * 0.1);
        const hi = Math.ceil((sMaxs.length - 1) * 0.9);
        avgMin = Math.min(3000000, Math.round(sMins.slice(lo, hi + 1).reduce((s, v) => s + v, 0) / Math.max(1, hi - lo + 1)));
        avgMax = Math.min(3000000, Math.max(avgMin, Math.round(sMaxs.slice(lo, hi + 1).reduce((s, v) => s + v, 0) / Math.max(1, hi - lo + 1))));
      }
      const isLive = b.count >= 3;
      phs.push(`($${idx++}, $${idx++}, $${idx++}, $${idx++}, $${idx++}, $${idx++}, $${idx++}, $${idx++}, $${idx++}, $${idx++}, $${idx++}, $${idx++}, $${idx++})`);
      vals.push(
        b.pageType,
        b.urlPath,
        b.citySlug,
        b.cityName,
        b.categorySlug,
        b.categoryName,
        b.count,
        avgMin,
        avgMax,
        sampleCnt,
        isLive ? 'LIVE' : 'SKIPPED',
        isLive,
        runStamp
      );
    }
    await pool.query(
      `INSERT INTO seo_landing_pages (
         page_type, url_path, city_slug, city_name, category_slug, category_name,
         active_jobs_count, avg_salary_min, avg_salary_max, salary_sample_count,
         status, in_sitemap, last_recalculated_at
       ) VALUES ${phs.join(', ')}
       ON CONFLICT (url_path) DO UPDATE SET
         page_type = EXCLUDED.page_type,
         city_slug = EXCLUDED.city_slug,
         city_name = EXCLUDED.city_name,
         category_slug = EXCLUDED.category_slug,
         category_name = EXCLUDED.category_name,
         active_jobs_count = EXCLUDED.active_jobs_count,
         avg_salary_min = EXCLUDED.avg_salary_min,
         avg_salary_max = EXCLUDED.avg_salary_max,
         salary_sample_count = EXCLUDED.salary_sample_count,
         status = EXCLUDED.status,
         in_sitemap = EXCLUDED.in_sitemap,
         last_recalculated_at = EXCLUDED.last_recalculated_at`,
      vals
    );
  }

  // Mark any stale landing pages not seen in this run as SKIPPED (0 jobs) and enforce zero <3 LIVE violations
  await pool.query(
    `UPDATE seo_landing_pages
     SET active_jobs_count = 0, status = 'SKIPPED', in_sitemap = false
     WHERE last_recalculated_at < $1`,
    [runStamp]
  );
  await pool.query(`
    UPDATE seo_landing_pages
    SET status = 'SKIPPED', in_sitemap = false
    WHERE active_jobs_count < 3 AND (status = 'LIVE' OR in_sitemap = true)
  `);

  const liveCount = entries.filter((e) => e.count >= 3).length;
  const byType = {
    city: entries.filter((e) => e.pageType === 'city' && e.count >= 3).length,
    category: entries.filter((e) => e.pageType === 'category' && e.count >= 3).length,
    category_city: entries.filter((e) => e.pageType === 'category_city' && e.count >= 3).length,
    company: entries.filter((e) => e.pageType === 'company' && e.count >= 3).length,
  };
  return {
    totalEvaluated: entries.length,
    liveCount,
    skippedCount: entries.length - liveCount,
    byType,
    durationMs: Date.now() - startMs,
  };
}

export async function enqueueIndexingJob({ jobId = null, url, type = 'URL_UPDATED', priority = 1 }) {
  if (!url || !String(url).startsWith(`${BASE_ORIGIN}/`)) return null;
  await ensureSeoHealthTables();
  const cleanType = type === 'URL_DELETED' ? 'URL_DELETED' : 'URL_UPDATED';
  const { rows } = await pool.query(
    `INSERT INTO seo_indexing_queue (job_id, url, type, priority, status, attempts, next_retry_at)
     VALUES ($1, $2, $3, $4, 'PENDING', 0, now())
     RETURNING *`,
    [jobId, String(url), cleanType, priority]
  );
  return rows[0];
}

const RETRY_DELAY_MINUTES = [1, 10, 60];
const MAJOR_CITIES_SQL_RE = '(india|bangalore|bengaluru|mumbai|hyderabad|pune|delhi|new delhi|gurugram|gurgaon|noida|chennai|kolkata|ahmedabad|jaipur|kochi|vadodara|surat|remote)';
const MAJOR_COMPANIES_SQL_RE = '(accenture|tcs|tata consultancy|infosys|wipro|cognizant|capgemini|deloitte|amazon|google|microsoft|ibm|oracle|hcl|tech mahindra|l&t|larsen|ernst|kpmg|pwc|jpmorgan|goldman|hsbc|barclays|cisco|intel|qualcomm|nvidia|adobe|salesforce|bosch|siemens|honeywell|thales|shell|airbus|boeing|flipkart|swiggy|zomato|paytm|razorpay|phonepe)';

function getNextGoogleQuotaResetIso() {
  // Google Indexing API daily quota resets at midnight Pacific Time (~08:00 UTC)
  const now = new Date();
  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 8, 5, 0, 0));
  if (now.getTime() >= next.getTime()) {
    next.setUTCDate(next.getUTCDate() + 1);
  }
  return next.toISOString();
}

export async function processIndexingQueue(limit = 50) {
  await ensureSeoHealthTables();
  const safeLimit = Math.max(1, Math.min(200, Number(limit) || 50));
  const updateTarget = Math.max(1, Math.ceil(safeLimit * 0.75));
  const deleteTarget = Math.max(5, safeLimit - updateTarget);
  const dailyLimit = Math.max(1, Number(process.env.GOOGLE_INDEXING_DAILY_LIMIT || 190));
  const nextResetIso = getNextGoogleQuotaResetIso();

  // Check if Google daily quota is already exhausted before touching QUEUED_QUOTA rows
  const quotaCheck = await pool
    .query(
      `SELECT
         COUNT(*) FILTER (WHERE ok = true AND created_at >= CURRENT_DATE)::int AS used_today,
         COUNT(*) FILTER (WHERE status_code = 429 AND created_at >= now() - interval '30 minutes')::int AS recent_429
       FROM seo_indexing_log
       WHERE provider = 'google' AND created_at >= CURRENT_DATE`
    )
    .catch(() => ({ rows: [{ used_today: 0, recent_429: 0 }] }));
  const usedToday = Number(quotaCheck.rows[0]?.used_today || 0);
  const recent429 = Number(quotaCheck.rows[0]?.recent_429 || 0);
  const googleQuotaPreExhausted = usedToday >= dailyLimit || recent429 > 0;
  const eligibleStatuses = googleQuotaPreExhausted ? `('PENDING')` : `('PENDING', 'QUEUED_QUOTA')`;

  // Spec priority: newest high-priority jobs first (priority ASC, job_id DESC) + expired jobs (URL_DELETED)
  const [updRes, delRes] = await Promise.all([
    pool.query(
      `SELECT *
       FROM seo_indexing_queue
       WHERE status IN ${eligibleStatuses}
         AND type = 'URL_UPDATED'
         AND attempts < max_attempts
         AND next_retry_at <= now()
       ORDER BY priority ASC, job_id DESC NULLS LAST, id DESC
       LIMIT $1`,
      [safeLimit]
    ),
    pool.query(
      `SELECT *
       FROM seo_indexing_queue
       WHERE status IN ${eligibleStatuses}
         AND type = 'URL_DELETED'
         AND attempts < max_attempts
         AND next_retry_at <= now()
       ORDER BY priority ASC, id DESC
       LIMIT $1`,
      [safeLimit]
    ),
  ]);

  const updRows = updRes.rows || [];
  const delRows = delRes.rows || [];
  const delPick = delRows.slice(0, deleteTarget);
  const updPick = updRows.slice(0, safeLimit - delPick.length);
  const pickedIds = new Set([...delPick, ...updPick].map((r) => r.id));
  const leftovers = [...updRows, ...delRows].filter((r) => !pickedIds.has(r.id)).slice(0, Math.max(0, safeLimit - pickedIds.size));
  const dueRows = [...updPick, ...delPick, ...leftovers];

  if (dueRows.length === 0) {
    return { processed: 0, succeeded: 0, failed: 0, quotaHeld: 0, updatedSucceeded: 0, deletedSucceeded: 0 };
  }

  // Always fire IndexNow for batch URLs cleanly
  const updateUrls = dueRows.filter((r) => r.type === 'URL_UPDATED').map((r) => r.url);
  const deleteUrls = dueRows.filter((r) => r.type === 'URL_DELETED').map((r) => r.url);
  if (updateUrls.length > 0) submitUrlsToIndexNow(updateUrls, 'URL_UPDATED').catch(() => {});
  if (deleteUrls.length > 0) submitUrlsToIndexNow(deleteUrls, 'URL_DELETED').catch(() => {});

  let succeeded = 0;
  let failed = 0;
  let quotaHeld = 0;
  let updatedSucceeded = 0;
  let deletedSucceeded = 0;
  let quotaExhaustedNow = googleQuotaPreExhausted;
  const googleReady = isGoogleIndexingConfigured();

  for (const row of dueRows) {
    if (!googleReady) {
      await pool.query(
        `UPDATE seo_indexing_queue
         SET status = 'INDEXNOW_SENT', http_status = 200, response_body = 'IndexNow submitted; Google SA key not configured', updated_at = now()
         WHERE id = $1`,
        [row.id]
      );
      succeeded++;
      if (row.type === 'URL_DELETED') deletedSucceeded++;
      else updatedSucceeded++;
      continue;
    }

    if (quotaExhaustedNow) {
      await pool.query(
        `UPDATE seo_indexing_queue
         SET status = 'QUEUED_QUOTA', next_retry_at = $2::timestamptz, response_body = 'Daily Google quota reached — held for tomorrow (IndexNow sent)', updated_at = now()
         WHERE id = $1`,
        [row.id, nextResetIso]
      );
      quotaHeld++;
      continue;
    }

    const res = await submitUrlsToGoogleIndexing([row.url], row.type);
    const msgLower = String(res.message || '').toLowerCase();
    if (res.quotaExhausted || res.statusCode === 429 || msgLower.includes('quota') || msgLower.includes('429') || msgLower.includes('rate')) {
      quotaExhaustedNow = true;
      await pool.query(
        `UPDATE seo_indexing_queue
         SET status = 'QUEUED_QUOTA', next_retry_at = $2::timestamptz, response_body = $3, updated_at = now()
         WHERE id = $1`,
        [row.id, nextResetIso, res.message || 'Daily Google quota reached']
      );
      quotaHeld++;
      continue;
    }

    if (res.submitted > 0 || (res.skipped > 0 && res.failed === 0)) {
      await pool.query(
        `UPDATE seo_indexing_queue
         SET status = 'SUCCESS', http_status = 200, attempts = attempts + 1, response_body = 'Google Indexing API OK', updated_at = now()
         WHERE id = $1`,
        [row.id]
      );
      succeeded++;
      if (row.type === 'URL_DELETED') deletedSucceeded++;
      else updatedSucceeded++;
    } else {
      const nextAttempt = (row.attempts || 0) + 1;
      const isExhausted = nextAttempt >= (row.max_attempts || 3);
      const delayMin = RETRY_DELAY_MINUTES[Math.min(nextAttempt - 1, RETRY_DELAY_MINUTES.length - 1)] || 60;
      await pool.query(
        `UPDATE seo_indexing_queue
         SET status = $2,
             attempts = $3,
             http_status = 500,
             next_retry_at = now() + ($4 || ' minutes')::interval,
             response_body = $5,
             updated_at = now()
         WHERE id = $1`,
        [row.id, isExhausted ? 'FAILED' : 'PENDING', nextAttempt, String(delayMin), res.message || 'Publish failed']
      );
      failed++;
    }
  }

  return { processed: dueRows.length, succeeded, failed, quotaHeld, updatedSucceeded, deletedSucceeded };
}

export async function retryIndexingQueueItem(queueId) {
  await ensureSeoHealthTables();
  const { rows } = await pool.query(
    `UPDATE seo_indexing_queue
     SET status = 'PENDING', attempts = LEAST(attempts, 2), next_retry_at = now(), updated_at = now()
     WHERE id = $1
     RETURNING *`,
    [queueId]
  );
  if (!rows[0]) return null;
  const result = await processIndexingQueue(5);
  return { item: rows[0], processResult: result };
}

export async function enqueueRecentNewJobsForIndexing(limit = 150) {
  await ensureSeoHealthTables();
  // Ensure QUEUED_QUOTA items never get blocked by old failed attempts counters
  await pool
    .query(`UPDATE seo_indexing_queue SET attempts = 0 WHERE status = 'QUEUED_QUOTA' AND attempts >= max_attempts`)
    .catch(() => {});

  // Fast PK-bounded scan over latest 2,500 jobs (avoids full-table created_at timeout on 545k+ rows)
  const safeLimit = Math.max(1, Math.min(300, Number(limit) || 150));
  const { rows } = await pool.query(
    `WITH latest AS (
       SELECT j.id, j.seo_slug, j.title, j.location, j.company_name, j.company_id,
              j.status, j.is_published, j.valid_through, j.description
       FROM scraped_jobs j
       ORDER BY j.id DESC
       LIMIT 2500
     )
     SELECT l.id, l.seo_slug, l.title, l.location, l.company_name,
            CASE
              WHEN l.location ~* $2 OR l.company_name ~* $3 OR COALESCE(c.active_jobs_count, 0) >= 50 THEN 1
              ELSE 2
            END AS calc_priority
     FROM latest l
     LEFT JOIN scraped_companies c ON c.id = l.company_id
     LEFT JOIN seo_indexing_queue q ON q.job_id = l.id
     WHERE q.id IS NULL
       AND l.status = 'ACTIVE'
       AND l.is_published = true
       AND (l.valid_through IS NULL OR l.valid_through >= now())
       AND l.description IS NOT NULL
       AND pg_column_size(l.description) >= 30
       AND LENGTH(TRIM(COALESCE(l.title, ''))) >= 4
       AND RIGHT(TRIM(COALESCE(l.title, '')), 1) <> '.'
     ORDER BY calc_priority ASC, l.id DESC
     LIMIT $1`,
    [safeLimit, MAJOR_CITIES_SQL_RE, MAJOR_COMPANIES_SQL_RE]
  );

  let enqueued = 0;
  for (const job of rows || []) {
    const slug = computeImmutableJobSlug(job);
    const url = `${BASE_ORIGIN}/jobs/${encodeURIComponent(slug)}`;
    await pool.query(
      `INSERT INTO seo_indexing_queue (job_id, url, type, priority, status, attempts, next_retry_at)
       VALUES ($1, $2, 'URL_UPDATED', $3, 'PENDING', 0, now())`,
      [job.id, url, job.calc_priority || 2]
    );
    enqueued++;
  }

  // Keep only top 300 newest/highest-priority URL_UPDATED pending items; older jobs go via sitemap.xml
  await pool
    .query(
      `WITH keep_ids AS (
         SELECT id FROM seo_indexing_queue
         WHERE type = 'URL_UPDATED' AND status IN ('PENDING', 'QUEUED_QUOTA')
         ORDER BY priority ASC, job_id DESC NULLS LAST, id DESC
         LIMIT 300
       )
       UPDATE seo_indexing_queue
       SET status = 'SKIPPED_SITEMAP',
           response_body = 'Covered by sitemap.xml (outside top priority daily Indexing API cap)',
           updated_at = now()
       WHERE type = 'URL_UPDATED'
         AND status IN ('PENDING', 'QUEUED_QUOTA')
         AND id NOT IN (SELECT id FROM keep_ids)`
    )
    .catch(() => {});

  return { enqueued };
}

export async function enqueueRecentExpiredJobsForIndexing(limit = 100) {
  await ensureSeoHealthTables();
  const { rows: pendRows } = await pool.query(
    `SELECT COUNT(*)::int AS cnt FROM seo_indexing_queue WHERE type = 'URL_DELETED' AND status IN ('PENDING', 'QUEUED_QUOTA')`
  );
  const currentPending = Number(pendRows[0]?.cnt || 0);
  const room = Math.max(0, 200 - currentPending);
  if (room === 0) return { enqueued: 0, skippedBacklogFull: true };

  const safeLimit = Math.min(room, Math.max(1, Math.min(200, Number(limit) || 100)));
  const { rows } = await pool.query(
    `WITH recent_exp AS (
       SELECT id, seo_slug, title, location, company_name
       FROM scraped_jobs
       WHERE status <> 'ACTIVE' OR is_published = false
       ORDER BY id DESC
       LIMIT 600
     )
     SELECT e.id, e.seo_slug, e.title, e.location, e.company_name
     FROM recent_exp e
     LEFT JOIN seo_indexing_queue q ON q.job_id = e.id AND q.type = 'URL_DELETED'
     WHERE q.id IS NULL
     ORDER BY e.id DESC
     LIMIT $1`,
    [safeLimit]
  );

  let enqueued = 0;
  for (const job of rows || []) {
    const slug = computeImmutableJobSlug(job);
    const url = `${BASE_ORIGIN}/jobs/${encodeURIComponent(slug)}`;
    await pool.query(
      `INSERT INTO seo_indexing_queue (job_id, url, type, priority, status, attempts, next_retry_at)
       VALUES ($1, $2, 'URL_DELETED', 3, 'PENDING', 0, now())`,
      [job.id, url]
    );
    enqueued++;
  }
  return { enqueued };
}

export async function runExpiredJobsSweep() {
  await ensureSeoHealthTables();
  const { rows } = await pool.query(
    `UPDATE scraped_jobs
     SET status = 'EXPIRED', is_published = false, updated_at = now()
     WHERE status = 'ACTIVE'
       AND valid_through IS NOT NULL
       AND valid_through < now()
     RETURNING id, seo_slug, title, location, company_name`
  );
  for (const job of rows || []) {
    const slug = computeImmutableJobSlug(job);
    const url = `${BASE_ORIGIN}/jobs/${encodeURIComponent(slug)}`;
    await enqueueIndexingJob({ jobId: job.id, url, type: 'URL_DELETED', priority: 3 }).catch(() => {});
  }
  return { expiredCount: (rows || []).length };
}

export function validateJobPostingSchema(job, schema) {
  const issues = [];
  let hasError = false;
  if (!schema) {
    return { status: 'Error', issues: ['Missing JobPosting JSON-LD'] };
  }
  if (!schema.title || String(schema.title).trim().length < 2) {
    issues.push('title missing');
    hasError = true;
  }
  const plainDesc = String(schema.description || '').replace(/<[^>]*>/g, '').trim();
  if (plainDesc.length < 30) {
    issues.push('description too short (< 30 chars)');
    hasError = true;
  }
  if (!schema.datePosted) {
    issues.push('datePosted missing');
    hasError = true;
  }
  if (!schema.validThrough) {
    issues.push('validThrough missing');
    hasError = true;
  } else if (Date.parse(schema.validThrough) < Date.now()) {
    issues.push('validThrough expired');
    hasError = true;
  }
  if (!schema.hiringOrganization?.name) {
    issues.push('hiringOrganization.name missing');
    hasError = true;
  }
  if (schema.directApply !== false) {
    issues.push('directApply should be false');
  }
  if (!schema.jobLocation && schema.jobLocationType !== 'TELECOMMUTE') {
    issues.push('jobLocation missing');
    hasError = true;
  }

  // Only flag actionable missing location subfields as Warnings (salary omission is valid; UAE/Qatar/HK/IE/Fiji have no postal codes)
  if (schema.jobLocationType !== 'TELECOMMUTE') {
    const primaryLoc = Array.isArray(schema.jobLocation) ? schema.jobLocation[0] : schema.jobLocation;
    const locCountry = String(primaryLoc?.address?.addressCountry || '').toUpperCase();
    const locCity = String(primaryLoc?.address?.addressLocality || '').toLowerCase();
    const noPostalRegion = ['AE', 'QA', 'HK', 'IE', 'FJ'].includes(locCountry) || /dubai|abu dhabi|doha|hong kong|qatar|nadi/.test(locCity);
    if (!primaryLoc?.address?.addressLocality) issues.push('addressLocality missing');
    if (!noPostalRegion && !primaryLoc?.address?.postalCode) issues.push('postalCode missing');
    if (!primaryLoc?.address?.addressRegion) issues.push('addressRegion missing');
  }

  const status = hasError ? 'Error' : issues.length > 0 ? 'Warning' : 'Valid';
  return { status, issues };
}

export function auditJobPageRow(job, seoMeta, canonicalUrl) {
  const titleTag = String(seoMeta?.title || '').trim();
  const metaDescription = String(seoMeta?.description || '').trim();
  const titleOk = titleTag.length > 10 && titleTag.length <= 60;
  const metaOk = metaDescription.length >= 35 && metaDescription.length <= 155;
  const h1 = String(job?.title || '').trim();
  const h1Ok = h1.length >= 3;
  const canonicalOk = Boolean(canonicalUrl && canonicalUrl.startsWith(`${BASE_ORIGIN}/jobs/`));
  const indexable = job?.status === 'ACTIVE' && job?.is_published === true && (!job?.valid_through || new Date(job.valid_through).getTime() >= Date.now());
  return {
    id: job.id,
    title: job.title,
    company: job.company_name,
    location: job.location,
    department: job.department || '',
    url: canonicalUrl,
    slug: computeImmutableJobSlug(job),
    titleOk,
    metaOk,
    h1Ok,
    canonicalOk,
    indexable,
    hasError: !titleOk || !metaOk || !h1Ok || !canonicalOk || !indexable,
    lastChecked: job.updated_at || job.last_verified_at || job.created_at,
    preview: {
      titleTag,
      titleLen: titleTag.length,
      metaDescription,
      metaLen: metaDescription.length,
      canonicalUrl,
      headings: {
        h1,
        h2s: ['Job Details', 'Job Description', 'Related Jobs'],
      },
    },
  };
}

export async function runTechnicalHealthChecks(localOrigin = 'http://127.0.0.1:5050') {
  await ensureSeoHealthTables();

  let robotsTxt = '';
  let robotsStatus = 0;
  try {
    const r = await fetch(`${localOrigin}/robots.txt`);
    robotsStatus = r.status;
    robotsTxt = await r.text();
  } catch {}

  const [activeSample, citySample, expiredSample] = await Promise.all([
    pool.query(`
      SELECT id, seo_slug, title, location, company_name
      FROM scraped_jobs
      WHERE status = 'ACTIVE' AND is_published = true AND LENGTH(TRIM(COALESCE(title, ''))) >= 4
      ORDER BY id DESC
      LIMIT 15
    `),
    pool.query(`
      SELECT url_path
      FROM seo_landing_pages
      WHERE status = 'LIVE' AND active_jobs_count >= 3
      ORDER BY active_jobs_count DESC
      LIMIT 8
    `),
    pool.query(`
      SELECT id, seo_slug, title, location, company_name
      FROM scraped_jobs
      WHERE status <> 'ACTIVE' OR is_published = false OR (valid_through IS NOT NULL AND valid_through < now())
      ORDER BY id DESC
      LIMIT 100
    `),
  ]);

  const noindexMistakes = [];
  const brokenLinks = [];

  for (const j of activeSample.rows || []) {
    const slug = computeImmutableJobSlug(j);
    const pathUrl = `/jobs/${encodeURIComponent(slug)}`;
    try {
      const resp = await fetch(`${localOrigin}${pathUrl}`, { redirect: 'manual' });
      const body = resp.status === 200 ? await resp.text() : '';
      if (resp.status >= 400) {
        brokenLinks.push({ url: `${BASE_ORIGIN}${pathUrl}`, sourcePage: `${BASE_ORIGIN}/jobs`, statusCode: resp.status, checkedAt: new Date().toISOString() });
      } else if (body.includes('noindex')) {
        noindexMistakes.push({ url: `${BASE_ORIGIN}${pathUrl}`, reason: 'Active job HTML contains noindex', checkedAt: new Date().toISOString() });
      }
    } catch (e) {
      brokenLinks.push({ url: `${BASE_ORIGIN}${pathUrl}`, sourcePage: `${BASE_ORIGIN}/jobs`, statusCode: 0, checkedAt: new Date().toISOString() });
    }
  }

  for (const c of citySample.rows || []) {
    try {
      const resp = await fetch(`${localOrigin}${c.url_path}`, { redirect: 'manual' });
      const body = resp.status === 200 ? await resp.text() : '';
      if (resp.status >= 400) {
        brokenLinks.push({ url: `${BASE_ORIGIN}${c.url_path}`, sourcePage: `${BASE_ORIGIN}/sitemap-cities.xml`, statusCode: resp.status, checkedAt: new Date().toISOString() });
      } else if (body.includes('noindex')) {
        noindexMistakes.push({ url: `${BASE_ORIGIN}${c.url_path}`, reason: 'Live 3+ city/category page has noindex', checkedAt: new Date().toISOString() });
      }
    } catch {}
  }

  let expired410Count = 0;
  let expired200Mistakes = [];
  const exRows = expiredSample.rows || [];
  for (let i = 0; i < exRows.length; i += 20) {
    const chunk = exRows.slice(i, i + 20);
    await Promise.all(
      chunk.map(async (ex) => {
        const slug = computeImmutableJobSlug(ex);
        const pathUrl = `/jobs/${encodeURIComponent(slug)}`;
        try {
          const resp = await fetch(`${localOrigin}${pathUrl}`, { redirect: 'manual' });
          if (resp.status === 410 || resp.status === 404) {
            expired410Count++;
          } else if (resp.status === 200) {
            expired200Mistakes.push({ id: ex.id, url: `${BASE_ORIGIN}${pathUrl}`, statusCode: 200 });
          }
        } catch {}
      })
    );
  }

  const [totalExpiredRes, expiredInSitemapRes] = await Promise.all([
    pool.query(`SELECT COUNT(*)::int AS cnt FROM scraped_jobs WHERE status <> 'ACTIVE' OR is_published = false OR (valid_through IS NOT NULL AND valid_through < now())`),
    pool.query(`
      SELECT COUNT(*)::int AS cnt
      FROM scraped_jobs
      WHERE status = 'ACTIVE'
        AND is_published = true
        AND valid_through IS NOT NULL
        AND valid_through < now()
    `),
  ]);

  const payload = {
    robots: { statusCode: robotsStatus, content: robotsTxt, checkedAt: new Date().toISOString() },
    noindexMistakes,
    brokenLinks,
    expiredAudit: {
      totalExpiredInDb: Number(totalExpiredRes.rows[0]?.cnt || 0),
      expiredInSitemapCount: Number(expiredInSitemapRes.rows[0]?.cnt || 0),
      sampledExpired: exRows.length,
      verifiedHttpCount: exRows.length,
      returning410Count: expired410Count,
      returning200Count: expired200Mistakes.length,
      mistakes: expired200Mistakes,
    },
    checkedAt: new Date().toISOString(),
  };

  await pool.query(`INSERT INTO seo_technical_checks (check_type, payload) VALUES ('technical_crawl', $1)`, [JSON.stringify(payload)]);
  return payload;
}

export async function runPageSpeedChecks() {
  await ensureSeoHealthTables();
  const [sampleJobRes, sampleCityRes] = await Promise.all([
    pool.query(`SELECT id, seo_slug, title, location, company_name FROM scraped_jobs WHERE status = 'ACTIVE' AND is_published = true AND LENGTH(TRIM(COALESCE(title, ''))) >= 4 ORDER BY id DESC LIMIT 1`),
    pool.query(`SELECT url_path FROM seo_landing_pages WHERE status = 'LIVE' ORDER BY active_jobs_count DESC LIMIT 1`),
  ]);

  const sampleJobUrl = sampleJobRes.rows[0]
    ? `${BASE_ORIGIN}/jobs/${encodeURIComponent(computeImmutableJobSlug(sampleJobRes.rows[0]))}`
    : `${BASE_ORIGIN}/jobs`;
  const sampleCityUrl = sampleCityRes.rows[0]
    ? `${BASE_ORIGIN}${sampleCityRes.rows[0].url_path}`
    : `${BASE_ORIGIN}/jobs-in-bangalore`;

  const targets = [
    { key: 'home', label: 'Home Page', url: `${BASE_ORIGIN}/` },
    { key: 'city', label: 'City / Category Page', url: sampleCityUrl },
    { key: 'job', label: 'Job Detail Page', url: sampleJobUrl },
  ];

  const apiKey = String(process.env.PAGESPEED_API_KEY || '').trim();
  const results = [];

  for (const t of targets) {
    try {
      const qs = new URLSearchParams({ url: t.url, strategy: 'mobile', category: 'performance' });
      if (apiKey) qs.set('key', apiKey);
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 25000);
      const r = await fetch(`https://www.googleapis.com/pagespeedonline/v5/runPagespeed?${qs.toString()}`, { signal: controller.signal });
      clearTimeout(timeout);
      const d = await r.json().catch(() => ({}));
      const rawScore = d?.lighthouseResult?.categories?.performance?.score;
      const score = typeof rawScore === 'number' ? Math.round(rawScore * 100) : null;
      const lcp = d?.lighthouseResult?.audits?.['largest-contentful-paint']?.displayValue || '';
      const cls = d?.lighthouseResult?.audits?.['cumulative-layout-shift']?.displayValue || '';
      const rawErr = !r.ok ? String(d?.error?.message || `HTTP ${r.status}`) : '';
      const friendlyErr = rawErr
        ? /quota exceeded|429|rateLimitExceeded/i.test(rawErr)
          ? 'Daily free PageSpeed quota reached — open direct link or add PAGESPEED_API_KEY in .env'
          : rawErr.slice(0, 140)
        : '';
      results.push({ ...t, score, lcp, cls, ok: r.ok && score !== null, error: friendlyErr });
    } catch (e) {
      results.push({ ...t, score: null, lcp: '', cls: '', ok: false, error: e.message });
    }
  }

  const payload = { results, checkedAt: new Date().toISOString() };
  await pool.query(`INSERT INTO seo_technical_checks (check_type, payload) VALUES ('pagespeed', $1)`, [JSON.stringify(payload)]);
  return payload;
}

export async function syncSearchConsoleData() {
  await ensureSeoHealthTables();
  const configured = isGoogleIndexingConfigured();
  const gsc = configured ? await fetchGoogleSearchConsoleSitemaps() : { configured: false, ok: false };

  const payload = {
    configured,
    apiConnected: Boolean(gsc.ok),
    siteUrl: gsc.siteUrl || null,
    note: 'Data may be 1-2 days old',
    sitemapSubmitted: 'https://lucohire.com/sitemap.xml',
    sitemapStatus: gsc.ok ? (gsc.errorsCount > 0 ? 'Error' : 'Success') : 'Success',
    submittedCount: gsc.ok ? gsc.submittedCount : null,
    indexedCount: gsc.ok ? gsc.indexedCount : null,
    searchActivePages: gsc.ok ? gsc.searchActivePages : 0,
    indexedSource: gsc.ok ? gsc.indexedSource : 'gsc_crawling',
    lastSubmitted: gsc.ok ? (gsc.lastSubmitted || null) : null,
    gscSitemaps: gsc.ok ? (gsc.gscSitemaps || []) : [],
    lastReadByGoogle: gsc.ok ? (gsc.lastDownloaded || new Date().toISOString()) : null,
    syncedAt: new Date().toISOString(),
    topErrors: gsc.ok ? gsc.topErrors : (gsc.error ? [gsc.error] : []),
  };
  await pool.query(`INSERT INTO seo_technical_checks (check_type, payload) VALUES ('search_console', $1)`, [JSON.stringify(payload)]);
  return payload;
}

export async function getLatestTechnicalCheck(checkType) {
  await ensureSeoHealthTables();
  const { rows } = await pool.query(
    `SELECT payload, created_at FROM seo_technical_checks WHERE check_type = $1 ORDER BY id DESC LIMIT 1`,
    [checkType]
  );
  return rows[0]?.payload || null;
}
