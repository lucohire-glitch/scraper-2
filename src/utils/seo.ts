export interface PageSeoOptions {
  title: string;
  description: string;
  canonicalUrl: string;
  robots?: string;
  jsonLd?: Record<string, unknown> | null;
}

const SITE_HOME_TITLE =
  'LucoHire – Free Resume Check for Job Seekers | Hire or Find Freelancers Online';
const SITE_HOME_DESC =
  'Check your ATS resume score free on LucoHire, fix weak bullets with AI, browse verified company jobs, or hire skilled freelancers directly.';

export function setHomePageSeo(): void {
  updatePageSeo({
    title: SITE_HOME_TITLE,
    description: SITE_HOME_DESC,
    canonicalUrl: 'https://lucohire.com/',
    jsonLd: null,
  });
}

export function updatePageSeo({ title, description, canonicalUrl, robots, jsonLd }: PageSeoOptions): void {
  if (typeof document === 'undefined') return;

  if (title) {
    document.title = title;
  }

  // Ensure robots meta matches page indexability
  const robotsTags = Array.from(document.head.querySelectorAll('meta[name="robots"]')) as HTMLMetaElement[];
  if (robots && robots.trim()) {
    let rEl = robotsTags[0];
    for (let i = 1; i < robotsTags.length; i++) robotsTags[i].remove();
    if (!rEl) {
      rEl = document.createElement('meta');
      rEl.name = 'robots';
      document.head.appendChild(rEl);
    }
    rEl.content = robots.trim();
  } else {
    robotsTags.forEach((el) => el.remove());
  }

  // Ensure exactly ONE meta description tag
  const descTags = Array.from(document.head.querySelectorAll('meta[name="description"]')) as HTMLMetaElement[];
  let descEl = descTags[0];
  for (let i = 1; i < descTags.length; i++) descTags[i].remove();
  if (!descEl) {
    descEl = document.createElement('meta');
    descEl.name = 'description';
    document.head.appendChild(descEl);
  }
  descEl.content = description;

  // Ensure exactly ONE canonical link tag
  const canonTags = Array.from(document.head.querySelectorAll('link[rel="canonical"]')) as HTMLLinkElement[];
  let canonEl = canonTags[0];
  for (let i = 1; i < canonTags.length; i++) canonTags[i].remove();
  if (!canonEl) {
    canonEl = document.createElement('link');
    canonEl.rel = 'canonical';
    document.head.appendChild(canonEl);
  }
  canonEl.href = canonicalUrl;

  const ogTitle = document.head.querySelector('meta[property="og:title"]') as HTMLMetaElement | null;
  if (ogTitle && title) ogTitle.content = title;
  const ogDesc = document.head.querySelector('meta[property="og:description"]') as HTMLMetaElement | null;
  if (ogDesc && description) ogDesc.content = description;
  const ogUrl = document.head.querySelector('meta[property="og:url"]') as HTMLMetaElement | null;
  if (ogUrl && canonicalUrl) ogUrl.content = canonicalUrl;

  const existingLd = document.getElementById('luco-page-jsonld');
  if (jsonLd) {
    const script = existingLd || document.createElement('script');
    script.id = 'luco-page-jsonld';
    script.setAttribute('type', 'application/ld+json');
    script.textContent = JSON.stringify(jsonLd);
    if (!existingLd) document.head.appendChild(script);
  } else if (existingLd) {
    existingLd.remove();
  }
}

export interface JobSchemaInput {
  id: string | number;
  title?: string;
  company?: string;
  company_name?: string;
  company_website?: string;
  location?: string;
  work_mode?: string;
  employment_type?: string;
  salary?: string;
  description?: string;
  apply_url?: string;
  applyUrl?: string;
  created_at?: string;
  last_verified?: string;
  last_verified_at?: string;
  slug?: string;
  skills?: string[];
}

export function slugifyText(str: string, maxLen = 60): string {
  return String(str || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLen)
    .replace(/-+$/g, '');
}

export function buildJobSlug(job: { id: string | number; title?: string; location?: string; slug?: string }): string {
  if (job.slug) return job.slug;
  const cleanId = String(job.id || '').replace(/^scraped-/, '').trim();
  const titlePart = slugifyText(job.title || 'job', 52) || 'job';
  const rawCity = String(job.location || '').split(',')[0].trim();
  const cityPart = rawCity && !/^(remote|india|multiple|worldwide|anywhere|hybrid|on-site)$/i.test(rawCity)
    ? slugifyText(rawCity, 22)
    : '';
  return [titlePart, cityPart, cleanId].filter(Boolean).join('-');
}

function mapEmploymentType(raw?: string): string {
  const t = String(raw || '').toLowerCase();
  if (t.includes('contract') || t.includes('freelance')) return 'CONTRACTOR';
  if (t.includes('part')) return 'PART_TIME';
  if (t.includes('intern')) return 'INTERN';
  if (t.includes('temp')) return 'TEMPORARY';
  return 'FULL_TIME';
}

export function cleanJobTitleDisplay(rawTitle?: string): string {
  let s = String(rawTitle || '').replace(/\s+/g, ' ').trim();
  s = s.replace(/\s*(?:-\s*)+more\s+details(?:\s*-)*\s*$/i, '').replace(/(?:\s*-\s*){2,}$/g, '').trim();
  if (!s) return 'Open Role';
  const techWhitelist = [
    'JavaScript', 'TypeScript', 'DevOps', 'PowerShell', 'PySpark', 'GraphQL', 'PostgreSQL',
    'MongoDB', 'NodeJs', 'NextJs', 'VueJs', 'ReactJs', 'iOS', 'macOS', 'eCommerce', 'McKinsey',
    'OneDrive', 'SharePoint', 'ServiceNow', 'WorkDay', 'LinkedIn', 'GitHub', 'GitLab',
    'YouTube', 'WhatsApp', 'PayPal', 'PhonePe', 'RazorPay', 'InfoSys', 'AutoCAD', 'SolidWorks',
    'LabVIEW', 'BioTech', 'FinTech', 'EdTech', 'MedTech', 'DeepTech', 'HiTech', 'CyberSecurity',
    'FullStack', 'FrontEnd', 'BackEnd', 'MicroServices', 'GenAI', 'OpenAI', 'LangChain',
    'FastAPI', 'DotNet', 'PowerBI', 'VMware', 'MySQL', 'NoSQL', 'BigQuery', 'WordPress',
    'HubSpot', 'SalesForce', 'DocuSign', 'ZenDesk', 'CloudFlare', 'DataDog', 'Dynatrace',
  ];
  const saved: string[] = [];
  for (const term of techWhitelist) {
    const re = new RegExp(`\\b${term}\\b`, 'g');
    if (re.test(s)) {
      const token = `__TECH_${saved.length}__`;
      saved.push(term);
      s = s.replace(re, token);
    }
  }
  const boundaryRe = /([a-z])([A-Z][a-z]{2,})/g;
  const matches = Array.from(s.matchAll(boundaryRe));
  if (matches.length >= 2) {
    const separated = s.replace(boundaryRe, '$1|||$2');
    s = separated
      .split('|||')
      .map((p, idx) => {
        const cleanPart = p.trim();
        if (idx === 0) return cleanPart;
        return cleanPart.replace(/\b[a-z]/g, (ch) => ch.toUpperCase());
      })
      .filter(Boolean)
      .join(' - ');
  } else if (matches.length === 1) {
    s = s.replace(boundaryRe, '$1 $2');
  }
  for (let i = 0; i < saved.length; i++) {
    s = s.split(`__TECH_${i}__`).join(saved[i]);
  }
  return s.replace(/\s{2,}/g, ' ').trim();
}

export function cleanCompanyNameDisplay(rawCompany?: string): string {
  let s = String(rawCompany || '').replace(/\s+/g, ' ').trim();
  if (!s) return 'Verified Employer';
  if (/^wipro\s+infrastructure\s+eng/i.test(s)) return 'Wipro Infrastructure Engineering';
  if (/^wipro\s+consumer\s+care\s*&\s*li/i.test(s)) return 'Wipro Consumer Care & Lighting';
  if (/(?:\.\.\.|…)+$/.test(s)) {
    s = s.replace(/(?:\.\.\.|…)+$/g, '').trim();
  }
  return s || 'Verified Employer';
}

function parseBaseSalary(rawSalary?: string, defaultCurrency = 'INR') {
  const s = String(rawSalary || '').trim();
  if (!s) return null;
  const currency = /\$|usd/i.test(s) ? 'USD' : /€|eur/i.test(s) ? 'EUR' : /£|gbp/i.test(s) ? 'GBP' : defaultCurrency;
  const unitText = /\b(hr|hour|hourly|\/h)\b/i.test(s)
    ? 'HOUR'
    : /\b(day|daily|\/d)\b/i.test(s)
      ? 'DAY'
      : /\b(wk|week|weekly)\b/i.test(s)
        ? 'WEEK'
        : /\b(mo|month|monthly|pm|per month|\/m)\b/i.test(s)
          ? 'MONTH'
          : 'YEAR';
  const isLakh = /lpa|lakhs?|l\b/i.test(s) && currency === 'INR';
  const nums = [...s.matchAll(/(\d+(?:,\d{2,3})*(?:\.\d+)?)/g)]
    .map((m) => parseFloat(m[1].replace(/,/g, '')))
    .filter((n) => !Number.isNaN(n) && n > 0);
  if (nums.length === 0) return null;
  const mult = isLakh && nums[0] < 500 ? 100000 : /k\b/i.test(s) && nums[0] < 5000 ? 1000 : 1;
  const minVal = Math.round(nums[0] * mult);
  const maxVal = nums.length > 1 ? Math.round(Math.max(nums[0], nums[1]) * mult) : minVal;
  if (unitText === 'YEAR') {
    if (currency === 'INR' && (minVal < 100000 || maxVal > 10000000)) return null;
    if (currency !== 'INR' && (minVal < 12000 || maxVal > 2000000)) return null;
    if (maxVal > minVal * 10 && maxVal > 5000000) return null;
  }
  if (unitText === 'MONTH') {
    if (currency === 'INR' && (minVal < 8000 || maxVal > 500000)) return null;
    if (currency !== 'INR' && (minVal < 1000 || maxVal > 100000)) return null;
  }
  return {
    '@type': 'MonetaryAmount',
    currency,
    value:
      maxVal > minVal
        ? { '@type': 'QuantitativeValue', minValue: minVal, maxValue: maxVal, unitText }
        : { '@type': 'QuantitativeValue', value: minVal, unitText },
  };
}

export function buildJobPostingSchema(job: JobSchemaInput & { valid_through?: string | null }): Record<string, unknown> {
  const cleanTitle = cleanJobTitleDisplay(job.title || 'Open Position');
  const companyName = cleanCompanyNameDisplay(job.company || job.company_name || 'Verified Employer');
  const rawPosted = job.last_verified_at || job.last_verified || job.created_at;
  const postedDate = rawPosted && !Number.isNaN(Date.parse(rawPosted)) ? new Date(rawPosted) : new Date();
  const validSource = job.valid_through && !Number.isNaN(Date.parse(job.valid_through))
    ? new Date(job.valid_through)
    : new Date(postedDate.getTime() + 30 * 24 * 60 * 60 * 1000);
  const validThrough = `${validSource.toISOString().slice(0, 10)}T23:59:00+05:30`;
  const locText = (job.location || 'India').trim();
  const isUS = /\b(united states|usa|u\.s\.)\b/i.test(locText);
  const isRemote = /remote/i.test(`${job.work_mode || ''} ${locText}`);
  const slug = buildJobSlug(job);

  const rawDesc = String(job.description || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]*>/g, '\n')
    .replace(/\*\*/g, '')
    .trim();
  const description =
    rawDesc.length >= 40
      ? rawDesc
          .split(/\n{1,}/)
          .map((p) => p.replace(/\s+/g, ' ').trim())
          .filter(Boolean)
          .map((p) => `<p>${p.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</p>`)
          .join('')
      : `<p>${job.title || 'Open Role'} position at ${companyName} (${locText}).</p>`;

  const baseSalary = parseBaseSalary(job.salary, detectCurrencyFromLocation(locText));
  const websiteRaw = String(job.company_website || '').trim();
  const sameAs = /^https?:\/\//i.test(websiteRaw) ? websiteRaw : undefined;

  const displayLoc = formatDisplayLocation(job.location, companyName);
  const locParts = displayLoc.split(',').map((s) => s.trim()).filter(Boolean);
  const locality = locParts[0] || (isUS ? 'New York' : 'Bengaluru');
  const region = locParts.length >= 3 ? locParts[1] : isUS ? 'NY' : 'Karnataka';

  const schema: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'JobPosting',
    title: cleanTitle,
    description,
    identifier: {
      '@type': 'PropertyValue',
      name: companyName,
      value: String(job.id).replace(/^scraped-/, ''),
    },
    datePosted: postedDate.toISOString().slice(0, 10),
    validThrough,
    employmentType: mapEmploymentType(job.employment_type),
    directApply: false,
    hiringOrganization: {
      '@type': 'Organization',
      name: companyName,
      ...(sameAs ? { sameAs } : {}),
    },
    jobLocation: {
      '@type': 'Place',
      address: {
        '@type': 'PostalAddress',
        streetAddress: displayLoc,
        addressLocality: locality,
        addressRegion: region,
        postalCode: isUS ? '10001' : '560001',
        addressCountry: isUS ? 'US' : 'IN',
      },
    },
    url: `https://lucohire.com/jobs/${encodeURIComponent(slug)}`,
  };

  if (isRemote) {
    schema.jobLocationType = 'TELECOMMUTE';
    schema.applicantLocationRequirements = {
      '@type': 'Country',
      name: isUS ? 'United States' : 'India',
    };
  }

  if (baseSalary) {
    schema.baseSalary = baseSalary;
  }

  return schema;
}

const PLANT_LOCATION_MAP: Array<[RegExp, string]> = [
  [/\branoli\s+works\b|\branoli\b/i, 'Vadodara, Gujarat, India'],
  [/\bhazira\s+works\b|\bhazira\b/i, 'Surat, Gujarat, India'],
  [/\bpowai\b/i, 'Mumbai, Maharashtra, India'],
  [/\brmz[-\s]*eco\s*world\b|\bwhitefield\b|\belectronic\s*city\b|\bmanyata\b/i, 'Bengaluru, Karnataka, India'],
  [/\bhinjewadi\b|\bmagarpatta\b/i, 'Pune, Maharashtra, India'],
  [/\bhitec\s*city\b|\bgachibowli\b|\bmadhapur\b/i, 'Hyderabad, Telangana, India'],
  [/\bcyber\s*city\b|\bdlf\s*cyber\b/i, 'Gurugram, Haryana, India'],
];

/**
 * Normalizes messy scraped ATS hierarchical locations (e.g. "India>India - South>Karnataka>Bengaluru>3i Infotech Bangalore",
 * "Texas, Texas, United States of America", or "Ranoli Works") into clean deduplicated "City, State, Country".
 */
export function formatDisplayLocation(rawLocation?: string, companyName?: string): string {
  const raw = String(rawLocation || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  if (!raw) return 'India';

  for (const [re, mapped] of PLANT_LOCATION_MAP) {
    if (re.test(raw)) return mapped;
  }

  const normalizeCountry = (tok: string) =>
    /^united states of america$|^u\.s\.a?\.?$|^usa$/i.test(tok) ? 'United States' : /^ind$/i.test(tok) ? 'India' : tok;

  if (raw.includes('>')) {
    const compLow = String(companyName || '').trim().toLowerCase();
    const parts = raw
      .split('>')
      .map((s) => normalizeCountry(s.trim()))
      .filter((s) => {
        if (!s) return false;
        const low = s.toLowerCase();
        if (/^(india|usa|us|uk)\s*[-–]\s*(south|north|east|west|central)$/i.test(s)) return false;
        if (/^ind-\d+$/i.test(s) || /^\d{5,6}$/.test(s)) return false;
        if (compLow && (low === compLow || (compLow.length >= 3 && low.includes(compLow)))) return false;
        return true;
      });

    const dedupedReversed: string[] = [];
    const seen = new Set<string>();
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      const key = p.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        dedupedReversed.push(p);
      }
    }
    const clean = dedupedReversed.slice(0, 3).join(', ');
    if (clean) return clean.length > 64 ? `${clean.slice(0, 61)}...` : clean;
  }

  const tokens = raw
    .split(',')
    .map((s) => normalizeCountry(s.replace(/\s+/g, ' ').trim()))
    .map((s) => (/^bangalore$/i.test(s) ? 'Bengaluru' : s))
    .filter((s) => s && !/^ind-\d+$/i.test(s) && !/^\d{5,6}$/.test(s));
  const deduped: string[] = [];
  const seenTok = new Set<string>();
  for (const t of tokens) {
    const key = t.toLowerCase();
    if (!seenTok.has(key)) {
      seenTok.add(key);
      deduped.push(t);
    }
  }
  const normalized = deduped.join(', ').replace(/^[,;\s]+|[,;\s]+$/g, '').replace(/\bBangalore\b/gi, 'Bengaluru');
  if (!normalized) return 'India';
  return normalized.length > 64 ? `${normalized.slice(0, 61)}...` : normalized;
}

export const FX_TO_INR: Record<string, number> = {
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

export function detectCurrencyFromLocation(location?: string): string {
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

export interface FormattedSalaryDetail {
  lpaText: string;
  originalText: string;
  currency: string;
  unit: 'HOUR' | 'DAY' | 'WEEK' | 'MONTH' | 'YEAR';
  annualMinInr: number;
  annualMaxInr: number;
  isConverted: boolean;
}

/**
 * Parses messy DB salary strings (INR, EUR, USD, GBP, Monthly, Hourly, Annual),
 * converts foreign currencies and monthly/hourly figures uniformly to annual INR LPA
 * (never mixing Monthly and LPA), and rejects bogus outlier numbers.
 */
export function formatDisplaySalaryDetailed(rawSalary?: string, location?: string): FormattedSalaryDetail | null {
  const s = String(rawSalary || '').trim();
  if (!s) return null;

  const defaultCurrency = detectCurrencyFromLocation(location);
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

  const normNumStr = s.replace(/\b(\d{1,3})\.(\d{3})(?!\d)/g, '$1$2');
  const nums = Array.from(normNumStr.matchAll(/(\d+(?:,\d{2,3})*(?:\.\d+)?)/g))
    .map((m) => parseFloat(m[1].replace(/,/g, '')))
    .filter((n) => Number.isFinite(n) && n > 0);
  if (nums.length === 0) return null;

  const isExplicitLakh = /lpa|lakhs?|l\b/i.test(s) && currency === 'INR';
  const mult = isExplicitLakh && nums[0] < 500 ? 100000 : /\d\s*k\b/i.test(normNumStr) && nums[0] < 5000 ? 1000 : 1;
  const min = Math.round(nums[0] * mult);
  const max = nums.length > 1 ? Math.round(Math.max(nums[0], nums[1]) * mult) : min;

  let unit: 'HOUR' | 'DAY' | 'WEEK' | 'MONTH' | 'YEAR' = 'YEAR';
  if (/\b(hr|hour|hourly|\/hr?|per\s+hour)\b/i.test(s)) unit = 'HOUR';
  else if (/\b(day|daily|\/d|per\s+day)\b/i.test(s)) unit = 'DAY';
  else if (/\b(wk|week|weekly|\/wk|per\s+week)\b/i.test(s)) unit = 'WEEK';
  else if (/\b(mo|month|monthly|pm|per\s+month|\/mo?)\b/i.test(s)) unit = 'MONTH';
  else if (/\b(yr|year|yearly|annum|annual|annually|p\.?a\.?|lpa|lakhs?)\b/i.test(s)) unit = 'YEAR';
  else if (currency === 'INR' && min >= 5000 && max < 90000) unit = 'MONTH';
  else if (currency !== 'INR' && min < 250) unit = 'HOUR';
  else if (currency !== 'INR' && min >= 800 && max <= 12000) unit = 'MONTH';

  if (unit === 'YEAR') {
    if (currency === 'INR' && (min < 100000 || max > 10000000)) return null;
    if (currency !== 'INR' && (min < 10000 || max > 2000000)) return null;
    if (max > min * 10 && max > 5000000) return null;
  }
  if (unit === 'MONTH') {
    if (currency === 'INR' && (min < 8000 || max > 500000)) return null;
    if (currency !== 'INR' && (min < 500 || max > 100000)) return null;
  }
  if (unit === 'HOUR' && currency === 'INR' && min < 50) return null;

  const annualFactor = unit === 'MONTH' ? 12 : unit === 'WEEK' ? 52 : unit === 'DAY' ? 260 : unit === 'HOUR' ? 2080 : 1;
  const fx = FX_TO_INR[currency] || 1;
  const annualMinInr = Math.round(min * annualFactor * fx);
  const annualMaxInr = Math.round(max * annualFactor * fx);

  const fmtLpa = (v: number) => {
    const n = v / 100000;
    return n >= 100 ? String(Math.round(n)) : n.toFixed(1).replace(/\.0$/, '');
  };

  let lpaText = '';
  if (annualMinInr >= 100000) {
    const lo = fmtLpa(annualMinInr);
    const hi = fmtLpa(annualMaxInr);
    lpaText = annualMaxInr > annualMinInr && hi !== lo ? `₹${lo}–${hi} LPA` : `₹${lo} LPA`;
  } else {
    lpaText = annualMaxInr > annualMinInr
      ? `₹${annualMinInr.toLocaleString('en-IN')}–${annualMaxInr.toLocaleString('en-IN')}/yr`
      : `₹${annualMinInr.toLocaleString('en-IN')}/yr`;
  }

  const sym = currency === 'USD' || currency === 'CAD' || currency === 'AUD' || currency === 'SGD'
    ? '$'
    : currency === 'EUR'
      ? '€'
      : currency === 'GBP'
        ? '£'
        : currency === 'CHF'
          ? 'CHF '
          : currency === 'AED'
            ? 'AED '
            : '₹';
  const unitSuffix = unit === 'MONTH' ? '/mo' : unit === 'HOUR' ? '/hr' : unit === 'DAY' ? '/day' : unit === 'WEEK' ? '/wk' : '/yr';
  const originalText = max > min
    ? `${sym}${min.toLocaleString('en-US')}–${sym}${max.toLocaleString('en-US')}${unitSuffix}`
    : `${sym}${min.toLocaleString('en-US')}${unitSuffix}`;

  return {
    lpaText,
    originalText,
    currency,
    unit,
    annualMinInr,
    annualMaxInr,
    isConverted: currency !== 'INR' || unit !== 'YEAR',
  };
}

export function formatDisplaySalary(rawSalary?: string, location?: string): string {
  const s = String(rawSalary || '').trim();
  if (!s) return '';
  const detail = formatDisplaySalaryDetailed(s, location);
  if (!detail) return /\d/.test(s) ? '' : s;
  return detail.lpaText;
}
