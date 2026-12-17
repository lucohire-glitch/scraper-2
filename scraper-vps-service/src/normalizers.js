import crypto from 'crypto';

const PORTAL_HOST_PATTERNS = [
  'internshala.com',
  'unstop.com',
  'hellointern.com',
  'letsintern.com',
  'hirist.tech',
  'hirist.com',
  'remoteok.com',
  'weworkremotely.com',
  'remotive.com',
  'ncs.gov.in',
  'employmentnews.gov.in',
  'sarkariresult.com',
  'hackerrank.com',
  'hackerearth.com',
  'dribbble.com',
  'behance.net',
  'jobhai.com',
  'hirect.in',
  'jooble.org',
  'naukri.com',
  'indeed.com',
  'linkedin.com',
  'glassdoor.com',
  'monster.com',
  'foundit.in',
];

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

export function cleanText(value, maxLen = 240) {
  if (value === null || value === undefined) return '';
  const stripped = String(value)
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return stripped.length > maxLen ? stripped.slice(0, maxLen).trim() : stripped;
}

export function normalizeCompanyName(name) {
  return cleanText(name, 180)
    .toLowerCase()
    .replace(/\b(pvt|private|ltd|limited|llp|inc|corp|llc|technologies|tech|solutions|india)\b\.?/gi, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function normalizeDomain(rawUrl) {
  if (!rawUrl) return '';
  const trimmed = String(rawUrl).trim();
  if (!trimmed) return '';
  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withProto);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    if (!host || !host.includes('.')) return '';
    return host;
  } catch {
    return '';
  }
}

export function toOriginWebsite(rawUrl) {
  const domain = normalizeDomain(rawUrl);
  if (!domain) return '';
  return `https://${domain}`;
}

export function isThirdPartyPortalDomain(rawUrl) {
  const domain = normalizeDomain(rawUrl);
  if (!domain) return false;
  return PORTAL_HOST_PATTERNS.some((p) => domain === p || domain.endsWith(`.${p}`));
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
      if (!TRACKING_PARAMS.has(k.toLowerCase())) {
        kept.push([k, v]);
      }
    }
    kept.sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]));
    parsed.search = '';
    for (const [k, v] of kept) {
      parsed.searchParams.append(k, v);
    }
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

export function slugify(text) {
  return cleanText(text, 120)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || `portal-${Date.now()}`;
}
