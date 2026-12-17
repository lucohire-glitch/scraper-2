import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { fileURLToPath } from 'url';
import { pool } from '../config/db.js';
import {
  parseSalaryNumeric,
  getJobUniqueBlocks,
  recalculateSeoLandingPages,
  SEO_CITIES_CATALOG,
  SEO_CATEGORIES_CATALOG,
  formatSalaryShort,
  formatSalaryRangeDisplay,
  formatSalaryDetailed,
  detectCurrencyFromLocation,
} from '../services/seoHealthService.js';
import { enrichJobIfNeeded } from '../services/scraper/jobEnrichmentService.js';
import {
  CONTENT_HUB_META,
  listPublishedContentHub,
  getPublishedContentPageByPath,
  getContentGuidesSitemapRows,
} from '../services/contentPagesService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DIST_HTML_PATH = path.resolve(__dirname, '../../../dist/index.html');
const DEV_HTML_PATH = path.resolve(__dirname, '../../../index.html');

const SITEMAP_PAGE_SIZE = 50000;
const SITEMAP_TTL_MS = 10 * 60 * 1000;
const MAX_CACHED_SHARDS = 24;
export const SEO_QUALITY_TITLE_FILTER = `
  LENGTH(TRIM(COALESCE(title, ''))) >= 4
  AND RIGHT(TRIM(COALESCE(title, '')), 1) <> '.'
  AND LOWER(TRIM(COALESCE(title, ''))) NOT IN ('careers', 'home', 'login', 'apply', 'apply now', 'about', 'about us', 'contact', 'privacy policy', 'terms', 'learn more', 'read more')
`.replace(/\s+/g, ' ').trim();

export const SITEMAP_JOB_WHERE = `
  status = 'ACTIVE'
  AND is_published = true
  AND (valid_through IS NULL OR valid_through >= now())
  AND description IS NOT NULL
  AND pg_column_size(description) >= 30
  AND ${SEO_QUALITY_TITLE_FILTER}
`.replace(/\s+/g, ' ').trim();

const _sitemapCache = {
  count: 0,
  countAt: 0,
  boundaries: [],
  duplicateIds: [],
  boundariesAt: 0,
  boundariesInFlight: null,
  collectionsXml: '',
  collectionsAt: 0,
  citiesXml: '',
  citiesAt: 0,
  priorityXml: '',
  priorityAt: 0,
  shards: new Map(), // key -> { gz: Buffer, at: number }
  shardInFlight: new Map(),
};

const _collectionCache = new Map(); // key -> { data, at }
const _collectionInFlight = new Map();
const COLLECTION_FRESH_TTL_MS = 5 * 60 * 1000;
const COLLECTION_STALE_TTL_MS = 30 * 60 * 1000;
const MAX_COLLECTION_CACHE = 300;

export function invalidateSitemapCache() {
  _sitemapCache.countAt = 0;
  _sitemapCache.boundariesAt = 0;
  _sitemapCache.collectionsAt = 0;
  _sitemapCache.citiesAt = 0;
  _sitemapCache.priorityAt = 0;
  for (const entry of _sitemapCache.shards.values()) {
    entry.at = 0;
  }
  _collectionCache.clear();
}

let cachedHtmlPath = '';
let cachedHtmlMtime = 0;
let cachedHtmlContent = '';

function getBaseHtml() {
  const targetPath = fs.existsSync(DIST_HTML_PATH) ? DIST_HTML_PATH : DEV_HTML_PATH;
  const stat = fs.statSync(targetPath);
  if (cachedHtmlContent && cachedHtmlPath === targetPath && cachedHtmlMtime === stat.mtimeMs) {
    return cachedHtmlContent;
  }
  cachedHtmlPath = targetPath;
  cachedHtmlMtime = stat.mtimeMs;
  cachedHtmlContent = fs.readFileSync(targetPath, 'utf8');
  return cachedHtmlContent;
}

function escapeHtml(val) {
  return String(val || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeAttr(val) {
  return String(val || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeXml(val) {
  return String(val || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function slugifyText(str, maxLen = 60) {
  return String(str || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLen)
    .replace(/-+$/g, '');
}

export const CITY_POSTAL_CODE_MAP = {
  bangalore: '560001', bengaluru: '560001', karnataka: '560001',
  hyderabad: '500001', secunderabad: '500003', telangana: '500001',
  mumbai: '400001', 'navi mumbai': '400703', thane: '400601', powai: '400076', maharashtra: '400001',
  pune: '411001', hinjewadi: '411057', magarpatta: '411028',
  delhi: '110001', 'new delhi': '110001', ncr: '110001',
  gurugram: '122001', gurgaon: '122001', faridabad: '121001', haryana: '122001',
  noida: '201301', 'greater noida': '201310', ghaziabad: '201001', 'uttar pradesh': '201301',
  chennai: '600001', kattupalli: '600120', hosur: '635109', coimbatore: '641001', madurai: '625001', trichy: '620001', 'tamil nadu': '600001',
  kolkata: '700001', howrah: '711101', siliguri: '734001', durgapur: '713201', 'west bengal': '700001',
  ahmedabad: '380001', gandhinagar: '382010', gujarat: '380001',
  vadodara: '390001', baroda: '390001', ranoli: '391350', 'ranoli works': '391350',
  surat: '395003', hazira: '394270', 'hazira works': '394270', rajkot: '360001',
  jaipur: '302001', udaipur: '313001', jodhpur: '342001', kota: '324001', rajasthan: '302001',
  kochi: '682001', cochin: '682001', thiruvananthapuram: '695001', trivandrum: '695001', kozhikode: '673001', kerala: '682001',
  indore: '452001', bhopal: '462001', gwalior: '474001', 'madhya pradesh': '452001',
  chandigarh: '160001', mohali: '160055', panchkula: '134109', punjab: '160017',
  nagpur: '440001', nashik: '422001', aurangabad: '431001',
  lucknow: '226001', kanpur: '208001', varanasi: '221001', agra: '282001',
  bhubaneswar: '751001', cuttack: '753001', visakhapatnam: '530001', vizag: '530001', vijayawada: '520001',
  ranchi: '834001', jamshedpur: '831001', dhanbad: '826001',
  patna: '800001', guwahati: '781001', dehradun: '248001', haridwar: '249401',
  ludhiana: '141001', amritsar: '143001', jalandhar: '144001', mysore: '570001', mysuru: '570001', mangalore: '575001', hubli: '580020',
  goa: '403001', panaji: '403001', margao: '403601',
  singapore: '018956',
  bangkok: '10110', phuket: '83000', jakarta: '10110', bali: '80361',
  'kuala lumpur': '50088', taipei: '100', tokyo: '100-0001', osaka: '530-0001', seoul: '04524', manila: '1000',
  'ho chi minh': '700000', 'ho chi minh city': '700000', hanoi: '100000', 'phu quoc': '920000',
  cairo: '11511', riyadh: '11564', jeddah: '21411',
  london: 'EC2N 1AR', manchester: 'M1 1AE', birmingham: 'B1 1BB', edinburgh: 'EH1 1YZ',
  paris: '75001', lannemezan: '65300', serquigny: '27470', sainville: '28700', lacq: '64170', lyon: '69001',
  berlin: '10117', munich: '80331', frankfurt: '60311', hamburg: '20095', stuttgart: '70173',
  amsterdam: '1012', vlissingen: '4381', giessen: '4283', rotterdam: '3011',
  zurich: '8001', geneva: '1201', basel: '4001', madrid: '28001', barcelona: '08001',
  milan: '20121', rome: '00118', mozzate: '22076',
  warsaw: '00-001', krakow: '31-000', lodz: '90-001',
  toronto: 'M5J 2N8', vancouver: 'V6B 1A1', montreal: 'H3B 1A7', ottawa: 'K1P 1J1', calgary: 'T2P 1J9',
  sydney: '2000', melbourne: '3000', brisbane: '4000', perth: '6000', 'sao paulo': '01310-100', 'mexico city': '06600', cdmx: '06600',
  'new york': '10001', manhattan: '10001', brooklyn: '11201', nyc: '10001',
  'san francisco': '94105', 'los angeles': '90001', 'san jose': '95113', 'palo alto': '94301', 'santa clara': '95050', california: '90001',
  austin: '78701', dallas: '75201', houston: '77001', 'fort worth': '76102', texas: '75201',
  seattle: '98101', bellevue: '98004', redmond: '98052', washington: '98101',
  chicago: '60601', illinois: '60601', boston: '02108', cambridge: '02139', massachusetts: '02108',
  phoenix: '85001', scottsdale: '85251', arizona: '85001', bethesda: '20814', maryland: '20814',
  vacaville: '95688', atlanta: '30303', georgia: '30303', conyers: '30012', miami: '33131', florida: '33131',
  radnor: '19087', birdsboro: '19508', piedmont: '29673', nashville: '37219',
  raleigh: '27601', 'north carolina': '27601', ohio: '43215', pennsylvania: '19103', virginia: '22102',
  michigan: '48226', colorado: '80202', denver: '80202', minnesota: '55402', oregon: '97204', utah: '84101',
  indiana: '46204', tennessee: '37219', missouri: '63101', wisconsin: '53202', connecticut: '06103', 'new jersey': '07102',
};

const REGION_POSTAL_CODE_MAP = {
  karnataka: '560001', maharashtra: '400001', telangana: '500001', gujarat: '380001', haryana: '122001',
  'uttar pradesh': '201301', 'tamil nadu': '600001', 'west bengal': '700001', rajasthan: '302001',
  kerala: '682001', 'madhya pradesh': '452001', punjab: '160017', odisha: '751001', 'andhra pradesh': '530001',
  uttarakhand: '248001', bihar: '800001', jharkhand: '834001', assam: '781001', delhi: '110001',
  chandigarh: '160001', goa: '403001', chhattisgarh: '492001', 'himachal pradesh': '171001',
  al: '35203', ak: '99501', az: '85001', ar: '72201', ca: '94105', co: '80202', ct: '06103',
  de: '19801', dc: '20001', fl: '33131', ga: '30303', hi: '96801', id: '83702', il: '60601',
  in: '46204', ia: '50309', ks: '66603', ky: '40202', la: '70112', me: '04101', md: '21201',
  ma: '02108', mi: '48226', mn: '55402', ms: '39201', mo: '63101', mt: '59601', ne: '68102',
  nv: '89101', nh: '03301', nj: '07102', nm: '87102', ny: '10001', nc: '27601', nd: '58102',
  oh: '43215', ok: '73102', or: '97204', pa: '19103', ri: '02903', sc: '29201', sd: '57104',
  tn: '37219', tx: '75201', ut: '84101', vt: '05401', va: '23219', wa: '98101', wv: '25301',
  wi: '53202', wy: '82001',
  zeeland: '4381', 'noord-brabant': '5211', 'north holland': '1012',
  occitanie: '31000', normandie: '76000', 'centre-val de loire': '45000', 'nouvelle-aquitaine': '33000', 'île-de-france': '75001',
  kansai: '530-0001', lombardy: '20121', nsw: '2000', vic: '3000', qld: '4000',
  on: 'M5J 2N8', bc: 'V6B 1A1', qc: 'H3B 1A7', ab: 'T2P 1J9', sp: '01310-100', cdmx: '06600', nay: '63000',
};

const COUNTRY_DEFAULT_GEO = {
  IN: { name: 'India', capitalCity: 'Bengaluru', defaultRegion: 'Karnataka', defaultPostalCode: '560001' },
  US: { name: 'United States', capitalCity: 'New York', defaultRegion: 'NY', defaultPostalCode: '10001' },
  GB: { name: 'United Kingdom', capitalCity: 'London', defaultRegion: 'England', defaultPostalCode: 'EC2N 1AR' },
  CA: { name: 'Canada', capitalCity: 'Toronto', defaultRegion: 'ON', defaultPostalCode: 'M5J 2N8' },
  DE: { name: 'Germany', capitalCity: 'Berlin', defaultRegion: 'Berlin', defaultPostalCode: '10117' },
  FR: { name: 'France', capitalCity: 'Paris', defaultRegion: 'Île-de-France', defaultPostalCode: '75001' },
  NL: { name: 'Netherlands', capitalCity: 'Amsterdam', defaultRegion: 'North Holland', defaultPostalCode: '1012' },
  IT: { name: 'Italy', capitalCity: 'Milan', defaultRegion: 'Lombardy', defaultPostalCode: '20121' },
  ES: { name: 'Spain', capitalCity: 'Madrid', defaultRegion: 'Madrid', defaultPostalCode: '28001' },
  PL: { name: 'Poland', capitalCity: 'Warsaw', defaultRegion: 'Masovia', defaultPostalCode: '00-001' },
  CH: { name: 'Switzerland', capitalCity: 'Zurich', defaultRegion: 'Zurich', defaultPostalCode: '8001' },
  IE: { name: 'Ireland', capitalCity: 'Dublin', defaultRegion: 'Dublin', defaultPostalCode: '' },
  SE: { name: 'Sweden', capitalCity: 'Stockholm', defaultRegion: 'Stockholm', defaultPostalCode: '111 22' },
  BE: { name: 'Belgium', capitalCity: 'Brussels', defaultRegion: 'Brussels', defaultPostalCode: '1000' },
  AT: { name: 'Austria', capitalCity: 'Vienna', defaultRegion: 'Vienna', defaultPostalCode: '1010' },
  PT: { name: 'Portugal', capitalCity: 'Lisbon', defaultRegion: 'Lisbon', defaultPostalCode: '1100-148' },
  CZ: { name: 'Czech Republic', capitalCity: 'Prague', defaultRegion: 'Prague', defaultPostalCode: '110 00' },
  RO: { name: 'Romania', capitalCity: 'Bucharest', defaultRegion: 'Bucharest', defaultPostalCode: '010011' },
  HU: { name: 'Hungary', capitalCity: 'Budapest', defaultRegion: 'Budapest', defaultPostalCode: '1051' },
  DK: { name: 'Denmark', capitalCity: 'Copenhagen', defaultRegion: 'Capital Region', defaultPostalCode: '1050' },
  NO: { name: 'Norway', capitalCity: 'Oslo', defaultRegion: 'Oslo', defaultPostalCode: '0150' },
  FI: { name: 'Finland', capitalCity: 'Helsinki', defaultRegion: 'Uusimaa', defaultPostalCode: '00100' },
  AE: { name: 'United Arab Emirates', capitalCity: 'Dubai', defaultRegion: 'Dubai', defaultPostalCode: '' },
  SA: { name: 'Saudi Arabia', capitalCity: 'Riyadh', defaultRegion: 'Riyadh', defaultPostalCode: '11564' },
  QA: { name: 'Qatar', capitalCity: 'Doha', defaultRegion: 'Doha', defaultPostalCode: '' },
  KW: { name: 'Kuwait', capitalCity: 'Kuwait City', defaultRegion: 'Al Asimah', defaultPostalCode: '13001' },
  BH: { name: 'Bahrain', capitalCity: 'Manama', defaultRegion: 'Capital', defaultPostalCode: '317' },
  OM: { name: 'Oman', capitalCity: 'Muscat', defaultRegion: 'Muscat', defaultPostalCode: '100' },
  SG: { name: 'Singapore', capitalCity: 'Singapore', defaultRegion: 'Singapore', defaultPostalCode: '018956' },
  MY: { name: 'Malaysia', capitalCity: 'Kuala Lumpur', defaultRegion: 'Kuala Lumpur', defaultPostalCode: '50088' },
  TH: { name: 'Thailand', capitalCity: 'Bangkok', defaultRegion: 'Bangkok', defaultPostalCode: '10110' },
  ID: { name: 'Indonesia', capitalCity: 'Jakarta', defaultRegion: 'DKI Jakarta', defaultPostalCode: '10110' },
  PH: { name: 'Philippines', capitalCity: 'Manila', defaultRegion: 'Metro Manila', defaultPostalCode: '1000' },
  VN: { name: 'Vietnam', capitalCity: 'Ho Chi Minh City', defaultRegion: 'Ho Chi Minh', defaultPostalCode: '700000' },
  KR: { name: 'South Korea', capitalCity: 'Seoul', defaultRegion: 'Seoul', defaultPostalCode: '04524' },
  CN: { name: 'China', capitalCity: 'Shanghai', defaultRegion: 'Shanghai', defaultPostalCode: '200000' },
  HK: { name: 'Hong Kong', capitalCity: 'Hong Kong', defaultRegion: 'Hong Kong', defaultPostalCode: '' },
  TW: { name: 'Taiwan', capitalCity: 'Taipei', defaultRegion: 'Taipei', defaultPostalCode: '100' },
  JP: { name: 'Japan', capitalCity: 'Tokyo', defaultRegion: 'Tokyo', defaultPostalCode: '100-0001' },
  AU: { name: 'Australia', capitalCity: 'Sydney', defaultRegion: 'NSW', defaultPostalCode: '2000' },
  NZ: { name: 'New Zealand', capitalCity: 'Auckland', defaultRegion: 'Auckland', defaultPostalCode: '1010' },
  BR: { name: 'Brazil', capitalCity: 'Sao Paulo', defaultRegion: 'SP', defaultPostalCode: '01310-100' },
  MX: { name: 'Mexico', capitalCity: 'Mexico City', defaultRegion: 'CDMX', defaultPostalCode: '06600' },
  CO: { name: 'Colombia', capitalCity: 'Bogota', defaultRegion: 'Bogota', defaultPostalCode: '110111' },
  AR: { name: 'Argentina', capitalCity: 'Buenos Aires', defaultRegion: 'Buenos Aires', defaultPostalCode: 'C1002' },
  CL: { name: 'Chile', capitalCity: 'Santiago', defaultRegion: 'Santiago', defaultPostalCode: '8320000' },
  CR: { name: 'Costa Rica', capitalCity: 'San Jose', defaultRegion: 'San Jose', defaultPostalCode: '10101' },
  FJ: { name: 'Fiji', capitalCity: 'Nadi', defaultRegion: 'Western Division', defaultPostalCode: '' },
  EG: { name: 'Egypt', capitalCity: 'Cairo', defaultRegion: 'Cairo', defaultPostalCode: '11511' },
  ZA: { name: 'South Africa', capitalCity: 'Johannesburg', defaultRegion: 'Gauteng', defaultPostalCode: '2000' },
  IL: { name: 'Israel', capitalCity: 'Tel Aviv', defaultRegion: 'Tel Aviv', defaultPostalCode: '6100001' },
  TR: { name: 'Turkey', capitalCity: 'Istanbul', defaultRegion: 'Istanbul', defaultPostalCode: '34000' },
};

const PLANT_TO_CITY = [
  { re: /\branoli\s+works\b|\branoli\b/i, city: 'Vadodara', state: 'Gujarat', countryCode: 'IN', country: 'India', postalCode: '391350' },
  { re: /\bhazira\s+works\b|\bhazira\b/i, city: 'Surat', state: 'Gujarat', countryCode: 'IN', country: 'India', postalCode: '394270' },
  { re: /\bpowai\b/i, city: 'Mumbai', state: 'Maharashtra', countryCode: 'IN', country: 'India', postalCode: '400076' },
  { re: /\brmz[-\s]*eco\s*world\b|\bwhitefield\b|\belectronic\s*city\b|\bmanyata\b/i, city: 'Bengaluru', state: 'Karnataka', countryCode: 'IN', country: 'India', postalCode: '560001' },
  { re: /\bhinjewadi\b|\bmagarpatta\b/i, city: 'Pune', state: 'Maharashtra', countryCode: 'IN', country: 'India', postalCode: '411057' },
  { re: /\bhitec\s*city\b|\bgachibowli\b|\bmadhapur\b/i, city: 'Hyderabad', state: 'Telangana', countryCode: 'IN', country: 'India', postalCode: '500081' },
  { re: /\bcyber\s*city\b|\bdlf\s*cyber\b/i, city: 'Gurugram', state: 'Haryana', countryCode: 'IN', country: 'India', postalCode: '122002' },
];

export function parseJobLocationParts(rawLocation, companyName = '', description = '') {
  const raw = String(rawLocation || '').replace(/<[^>]*>/g, ' ').replace(/\*\*/g, ' ').replace(/\s+/g, ' ').trim();
  const descLocMatch = String(description || '').replace(/\*\*/g, ' ').match(/(?:Location|City)\s*[:\-]+\s*([^\n<]{2,120})/i);
  const combinedSource = `${raw} ${descLocMatch ? descLocMatch[1] : ''}`.replace(/\s+/g, ' ').trim();

  for (const pl of PLANT_TO_CITY) {
    if (pl.re.test(combinedSource)) {
      return {
        city: pl.city,
        state: pl.state,
        country: pl.country,
        countryCode: pl.countryCode,
        postalCode: pl.postalCode,
        displayLocation: `${pl.city}, ${pl.state}, ${pl.country}`,
      };
    }
  }

  const countryCode = detectCountryCode(combinedSource);
  const geo = COUNTRY_DEFAULT_GEO[countryCode] || COUNTRY_DEFAULT_GEO.IN;
  const country = geo.name;
  const compLower = String(companyName || '').toLowerCase();
  const noiseRe = /^(india|ind|ind-\d+|usa|us|u\.s\.|u\.s\.a\.|united states|united states of america|uk|united kingdom|uae|united arab emirates|saudi arabia|thailand|indonesia|malaysia|vietnam|viet nam|brazil|mexico|fiji|japan|netherlands|france|italy|germany|spain|poland|switzerland|ireland|australia|canada|qatar|kuwait|bahrain|oman|egypt|south africa|israel|turkey|south korea|china|taiwan|philippines|office|hybrid|on-site|onsite|remote|multiple|multiple locations|\d+\s+locations?|worldwide|global|various|any location|pan india|n\/a|na|branch|hq|headquarters|building|floor|tower|see listing|see details|more details|refer jd|refer description|check listing|as per company)$/i;

  let city = '';
  const cleanedRaw = raw
    .replace(/^(india|usa|uk)\s*[-–]\s*(south|north|east|west|central)\s*>/gi, '')
    .trim();

  const rawSegments = (cleanedRaw.includes('>') ? cleanedRaw.split('>').reverse() : cleanedRaw.split(/[,|\-/()]+/))
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !/^\d+$/.test(t) && !/^(india|usa|us)\s*[-–]\s*(south|north|east|west|central)$/i.test(t));

  for (const tok of rawSegments) {
    if (noiseRe.test(tok)) continue;
    if (compLower && compLower.length >= 3 && (tok.toLowerCase().includes(compLower) || compLower.includes(tok.toLowerCase()))) continue;
    city = tok.toLowerCase().replace(/\b\w/g, (ch) => ch.toUpperCase()).slice(0, 28).trim();
    break;
  }

  if (!city && descLocMatch) {
    const descParts = descLocMatch[1].split(/[>,|/]+/).map((s) => s.trim()).filter(Boolean).reverse();
    for (const dp of descParts) {
      for (const pl of PLANT_TO_CITY) {
        if (pl.re.test(dp)) {
          city = pl.city;
          break;
        }
      }
      if (city) break;
      if (!noiseRe.test(dp)) {
        city = dp.toLowerCase().replace(/\b\w/g, (ch) => ch.toUpperCase()).slice(0, 28).trim();
        break;
      }
    }
  }

  if (!city && /remote/i.test(raw)) city = 'Remote';
  if (!city || noiseRe.test(city)) {
    city = geo.capitalCity;
  }
  if (/^bangalore$/i.test(city)) city = 'Bengaluru';

  let state = detectStateRegion(combinedSource) || detectStateRegion(city);
  if (!state && cleanedRaw.includes(',')) {
    const commaSegs = cleanedRaw
      .split(',')
      .map((s) => s.replace(/^usa-/i, '').trim())
      .filter((s) => s.length >= 2 && !/^\d{4,6}$/.test(s));
    if (commaSegs.length >= 3) {
      const mid = commaSegs[1];
      if (mid && !noiseRe.test(mid) && !/^\d+$/.test(mid) && mid.toLowerCase() !== city.toLowerCase()) {
        state = /^[A-Z]{2,4}$/.test(mid) ? mid : mid.replace(/\b\w/g, (c) => c.toUpperCase()).slice(0, 32);
      }
    }
  }
  if (!state) {
    state = geo.defaultRegion || city;
  }

  const literalPin = combinedSource.match(/\b(\d{6}|\d{5})(?:-\d{4})?\b/);
  let postalCode = literalPin ? literalPin[1] : '';
  if (!postalCode && city) {
    postalCode = CITY_POSTAL_CODE_MAP[city.toLowerCase()] || '';
  }
  if (!postalCode && state) {
    postalCode = CITY_POSTAL_CODE_MAP[state.toLowerCase()] || REGION_POSTAL_CODE_MAP[state.toLowerCase()] || '';
  }
  if (!postalCode && geo.defaultPostalCode !== undefined) {
    postalCode = geo.defaultPostalCode;
  }

  // Deduplicate displayLocation cleanly (never "Texas, Texas, United States")
  const dispParts = [];
  const seenDisp = new Set();
  for (const part of [city, state, country]) {
    const p = String(part || '').trim();
    if (!p) continue;
    const key = p.toLowerCase();
    // Skip US 2-letter code repetition if city already equals full state name (e.g. Texas + TX)
    if (key === 'tx' && seenDisp.has('texas')) continue;
    if (key === 'ny' && seenDisp.has('new york')) continue;
    if (key === 'ca' && seenDisp.has('california')) continue;
    if (key === 'wa' && seenDisp.has('washington')) continue;
    if (key === 'il' && seenDisp.has('illinois')) continue;
    if (key === 'ma' && seenDisp.has('massachusetts')) continue;
    if (key === 'az' && seenDisp.has('arizona')) continue;
    if (!seenDisp.has(key)) {
      seenDisp.add(key);
      dispParts.push(p);
    }
  }

  return {
    city,
    state,
    country,
    countryCode,
    postalCode,
    displayLocation: dispParts.join(', ') || country || 'India',
  };
}

export function extractCleanCity(rawLocation, companyName = '', description = '') {
  return parseJobLocationParts(rawLocation, companyName, description).city;
}

function detectStateRegion(locText) {
  const t = String(locText || '').toLowerCase();
  if (/\b(surat|vadodara|baroda|rajkot|gandhinagar|ahmedabad|gujarat)\b/i.test(t)) return 'Gujarat';
  if (/\b(bangalore|bengaluru|mysore|mysuru|mangalore|hubli|karnataka)\b/i.test(t)) return 'Karnataka';
  if (/\b(mumbai|pune|nagpur|nashik|thane|navi mumbai|aurangabad|powai|maharashtra)\b/i.test(t)) return 'Maharashtra';
  if (/\b(hyderabad|secunderabad|warangal|telangana)\b/i.test(t)) return 'Telangana';
  if (/\b(chennai|kattupalli|hosur|coimbatore|madurai|trichy|salem|tamil nadu)\b/i.test(t)) return 'Tamil Nadu';
  if (/\b(gurugram|gurgaon|faridabad|panipat|ambala|haryana)\b/i.test(t)) return 'Haryana';
  if (/\b(noida|greater noida|ghaziabad|lucknow|kanpur|agra|varanasi|uttar pradesh)\b/i.test(t)) return 'Uttar Pradesh';
  if (/\b(delhi|new delhi|ncr)\b/i.test(t)) return 'Delhi';
  if (/\b(kolkata|howrah|siliguri|durgapur|west bengal)\b/i.test(t)) return 'West Bengal';
  if (/\b(jaipur|udaipur|jodhpur|kota|rajasthan)\b/i.test(t)) return 'Rajasthan';
  if (/\b(kochi|cochin|thiruvananthapuram|trivandrum|kozhikode|kerala)\b/i.test(t)) return 'Kerala';
  if (/\b(chandigarh|mohali|panchkula)\b/i.test(t)) return 'Chandigarh';
  if (/\b(indore|bhopal|gwalior|madhya pradesh)\b/i.test(t)) return 'Madhya Pradesh';
  if (/\b(bhubaneswar|cuttack|odisha|orissa)\b/i.test(t)) return 'Odisha';
  if (/\b(visakhapatnam|vizag|vijayawada|andhra pradesh)\b/i.test(t)) return 'Andhra Pradesh';
  if (/\b(dehradun|haridwar|uttarakhand)\b/i.test(t)) return 'Uttarakhand';
  if (/\b(ludhiana|amritsar|jalandhar|punjab)\b/i.test(t)) return 'Punjab';
  if (/\b(patna|bihar)\b/i.test(t)) return 'Bihar';
  if (/\b(ranchi|jamshedpur|dhanbad|jharkhand)\b/i.test(t)) return 'Jharkhand';
  if (/\b(guwahati|assam)\b/i.test(t)) return 'Assam';
  if (/\b(goa|panaji|margao)\b/i.test(t)) return 'Goa';
  if (/\b(dubai)\b/i.test(t)) return 'Dubai';
  if (/\b(abu dhabi)\b/i.test(t)) return 'Abu Dhabi';
  if (/\b(sharjah)\b/i.test(t)) return 'Sharjah';
  if (/\b(doha|qatar)\b/i.test(t)) return 'Doha';
  if (/\b(riyadh)\b/i.test(t)) return 'Riyadh';
  if (/\b(jeddah)\b/i.test(t)) return 'Makkah';
  if (/\b(singapore)\b/i.test(t)) return 'Singapore';
  if (/\b(bangkok)\b/i.test(t)) return 'Bangkok';
  if (/\b(phuket)\b/i.test(t)) return 'Phuket';
  if (/\b(bali)\b/i.test(t)) return 'Bali';
  if (/\b(jakarta)\b/i.test(t)) return 'DKI Jakarta';
  if (/\b(kuala lumpur)\b/i.test(t)) return 'Kuala Lumpur';
  if (/\b(london|manchester|birmingham|england)\b/i.test(t)) return 'England';
  if (/\b(edinburgh|scotland)\b/i.test(t)) return 'Scotland';
  if (/\b(dublin)\b/i.test(t)) return 'Dublin';
  if (/\b(paris|île-de-france|ile-de-france)\b/i.test(t)) return 'Île-de-France';
  if (/\b(sydney|nsw|new south wales)\b/i.test(t)) return 'NSW';
  if (/\b(melbourne|vic|victoria)\b/i.test(t)) return 'VIC';
  if (/\b(brisbane|qld|queensland)\b/i.test(t)) return 'QLD';
  if (/\b(sao paulo|são paulo)\b/i.test(t)) return 'SP';
  if (/\b(mexico city|cdmx)\b/i.test(t)) return 'CDMX';
  if (/\b(tokyo)\b/i.test(t)) return 'Tokyo';
  if (/\b(osaka|kansai)\b/i.test(t)) return 'Osaka';
  if (/\b(seoul)\b/i.test(t)) return 'Seoul';
  if (/\b(toronto|ontario)\b/i.test(t)) return 'ON';
  if (/\b(vancouver|british columbia)\b/i.test(t)) return 'BC';
  if (/\b(montreal|quebec)\b/i.test(t)) return 'QC';
  if (/\b(phoenix|scottsdale|tempe|arizona|az)\b/i.test(t)) return 'AZ';
  if (/\b(new york|manhattan|brooklyn|nyc|ny)\b/i.test(t)) return 'NY';
  if (/\b(san francisco|los angeles|san jose|palo alto|santa clara|vacaville|california|ca)\b/i.test(t)) return 'CA';
  if (/\b(austin|dallas|houston|fort worth|san antonio|texas|tx)\b/i.test(t)) return 'TX';
  if (/\b(seattle|bellevue|redmond|washington|wa)\b/i.test(t)) return 'WA';
  if (/\b(chicago|illinois|il)\b/i.test(t)) return 'IL';
  if (/\b(boston|cambridge|massachusetts|ma)\b/i.test(t)) return 'MA';
  if (/\b(atlanta|conyers|georgia|ga)\b/i.test(t)) return 'GA';
  if (/\b(radnor|birdsboro|philadelphia|pittsburgh|pennsylvania|pa)\b/i.test(t)) return 'PA';
  if (/\b(piedmont|charleston|columbia|south carolina|sc)\b/i.test(t)) return 'SC';
  if (/\b(nashville|memphis|tennessee|tn)\b/i.test(t)) return 'TN';
  if (/\b(raleigh|charlotte|north carolina|nc)\b/i.test(t)) return 'NC';
  if (/\b(miami|orlando|tampa|florida|fl)\b/i.test(t)) return 'FL';
  if (/\b(denver|colorado|co)\b/i.test(t)) return 'CO';
  if (/\b(ohio|columbus|cleveland|oh)\b/i.test(t)) return 'OH';
  if (/\b(virginia|reston|arlington|va)\b/i.test(t)) return 'VA';
  if (/\b(new jersey|newark|jersey city|nj)\b/i.test(t)) return 'NJ';
  if (/\b(michigan|detroit|mi)\b/i.test(t)) return 'MI';
  if (/\b(minnesota|minneapolis|mn)\b/i.test(t)) return 'MN';
  if (/\b(maryland|bethesda|baltimore|md)\b/i.test(t)) return 'MD';
  if (/\b(oregon|portland|or)\b/i.test(t)) return 'OR';
  if (/\b(utah|salt lake|ut)\b/i.test(t)) return 'UT';
  if (/\b(wisconsin|milwaukee|wi)\b/i.test(t)) return 'WI';
  if (/\b(missouri|st\.?\s*louis|kansas city|mo)\b/i.test(t)) return 'MO';
  if (/\b(connecticut|hartford|stamford|ct)\b/i.test(t)) return 'CT';
  if (/\b(usa-([a-z]{2}))\b/i.test(t)) return t.match(/\busa-([a-z]{2})\b/i)[1].toUpperCase();
  const usCodeMatch = String(locText || '').match(/,\s*(AL|AK|AZ|AR|CA|CO|CT|DE|DC|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY)\s*(?:,|$|\d)/);
  if (usCodeMatch && !/\bindia\b/i.test(t) && (usCodeMatch[1] !== 'IN' || /\b(united states|usa)\b/i.test(t))) {
    return usCodeMatch[1];
  }
  return '';
}

export function buildJobSlug(job) {
  if (job?.seo_slug) return String(job.seo_slug).trim();
  const id = String(job?.id || '').trim();
  const titlePart = slugifyText(job?.title || 'job', 52) || 'job';
  const cleanCity = extractCleanCity(job?.location, job?.company_name || '');
  const cityPart = cleanCity && !/^(remote|india)$/i.test(cleanCity)
    ? slugifyText(cleanCity, 22)
    : '';
  const parts = [titlePart, cityPart, id].filter(Boolean);
  return parts.join('-');
}

export function extractJobIdFromParam(rawParam) {
  const s = String(rawParam || '').trim();
  if (!s) return null;
  const bare = s.match(/^(\d+)$/);
  if (bare) return parseInt(bare[1], 10);
  const trailing = s.match(/-(\d+)$/);
  if (trailing) return parseInt(trailing[1], 10);
  return null;
}

function mapEmploymentType(raw) {
  const t = String(raw || '').toLowerCase();
  const found = [];
  if (t.includes('full')) found.push('FULL_TIME');
  if (t.includes('part')) found.push('PART_TIME');
  if (t.includes('contract') || t.includes('freelance')) found.push('CONTRACTOR');
  if (t.includes('temp')) found.push('TEMPORARY');
  if (t.includes('intern')) found.push('INTERN');
  if (found.length > 1) return found;
  return found[0] || 'FULL_TIME';
}

function detectCountryCode(locText) {
  const raw = String(locText || '').trim();
  const t = raw.toLowerCase();
  if (/\b(united states|usa|u\.s\.a?\.?|usa-[a-z]{2}|california|texas|new york|seattle|austin|san francisco|chicago|boston|atlanta|florida|phoenix|radnor|birdsboro|conyers|piedmont|nashville|pennsylvania|georgia|south carolina|tennessee|north carolina|new jersey|ohio|virginia|michigan|colorado|minnesota|oregon|utah|maryland|wisconsin|missouri|connecticut)\b/i.test(t)) return 'US';
  if (/\b(united kingdom|uk|london|manchester|birmingham|edinburgh|scotland|england)\b/i.test(t)) return 'GB';
  if (/\b(canada|toronto|vancouver|montreal|ottawa|calgary|ontario|british columbia|quebec|alberta)\b/i.test(t)) return 'CA';
  if (/\b(germany|deutschland|berlin|munich|münchen|frankfurt|hamburg|stuttgart)\b/i.test(t)) return 'DE';
  if (/\b(france|paris|lannemezan|serquigny|sainville|lacq|occitanie|normandie|nouvelle-aquitaine|centre-val de loire)\b/i.test(t)) return 'FR';
  if (/\b(netherlands|amsterdam|rotterdam|vlissingen|zeeland|giessen|noord-brabant)\b/i.test(t)) return 'NL';
  if (/\b(italy|italia|milan|rome|mozzate)\b/i.test(t)) return 'IT';
  if (/\b(spain|españa|madrid|barcelona)\b/i.test(t)) return 'ES';
  if (/\b(poland|warsaw|krakow|lodz)\b/i.test(t)) return 'PL';
  if (/\b(switzerland|zurich|geneva|basel)\b/i.test(t)) return 'CH';
  if (/\b(ireland|dublin)\b/i.test(t)) return 'IE';
  if (/\b(sweden|stockholm)\b/i.test(t)) return 'SE';
  if (/\b(belgium|brussels|antwerp)\b/i.test(t)) return 'BE';
  if (/\b(austria|vienna)\b/i.test(t)) return 'AT';
  if (/\b(portugal|lisbon)\b/i.test(t)) return 'PT';
  if (/\b(czech|prague)\b/i.test(t)) return 'CZ';
  if (/\b(romania|bucharest)\b/i.test(t)) return 'RO';
  if (/\b(hungary|budapest)\b/i.test(t)) return 'HU';
  if (/\b(denmark|copenhagen)\b/i.test(t)) return 'DK';
  if (/\b(norway|oslo)\b/i.test(t)) return 'NO';
  if (/\b(finland|helsinki)\b/i.test(t)) return 'FI';
  if (/\b(united arab emirates|uae|dubai|abu dhabi|sharjah)\b/i.test(t)) return 'AE';
  if (/\b(saudi arabia|riyadh|jeddah)\b/i.test(t)) return 'SA';
  if (/\b(qatar|doha)\b/i.test(t)) return 'QA';
  if (/\b(kuwait)\b/i.test(t)) return 'KW';
  if (/\b(bahrain|manama)\b/i.test(t)) return 'BH';
  if (/\b(oman|muscat)\b/i.test(t)) return 'OM';
  if (/\b(singapore)\b/i.test(t)) return 'SG';
  if (/\b(malaysia|kuala lumpur|selangor|penang)\b/i.test(t)) return 'MY';
  if (/\b(thailand|bangkok|phuket|surat thani)\b/i.test(t)) return 'TH';
  if (/\b(indonesia|jakarta|bali)\b/i.test(t)) return 'ID';
  if (/\b(philippines|manila)\b/i.test(t)) return 'PH';
  if (/\b(viet\s*nam|vietnam|ho chi minh|hanoi|phu quoc)\b/i.test(t)) return 'VN';
  if (/\b(south korea|korea|seoul)\b/i.test(t)) return 'KR';
  if (/\b(china|beijing|shanghai|shenzhen)\b/i.test(t)) return 'CN';
  if (/\b(hong kong)\b/i.test(t)) return 'HK';
  if (/\b(taiwan|taipei)\b/i.test(t)) return 'TW';
  if (/\b(japan|tokyo|osaka|kansai)\b/i.test(t)) return 'JP';
  if (/\b(australia|sydney|melbourne|brisbane|perth)\b/i.test(t)) return 'AU';
  if (/\b(new zealand|auckland|wellington)\b/i.test(t)) return 'NZ';
  if (/\b(brazil|brasil|sao paulo|são paulo|rio de janeiro)\b/i.test(t)) return 'BR';
  if (/\b(mexico|méxico|cdmx|mexico city|aguascalientes|nayarit|mexicali)\b/i.test(t)) return 'MX';
  if (/\b(colombia|bogota)\b/i.test(t)) return 'CO';
  if (/\b(argentina|buenos aires)\b/i.test(t)) return 'AR';
  if (/\b(chile|santiago)\b/i.test(t)) return 'CL';
  if (/\b(costa rica|san jose)\b/i.test(t)) return 'CR';
  if (/\b(fiji|nadi)\b/i.test(t)) return 'FJ';
  if (/\b(egypt|cairo|sharm el)\b/i.test(t)) return 'EG';
  if (/\b(south africa|johannesburg|cape town)\b/i.test(t)) return 'ZA';
  if (/\b(israel|tel aviv)\b/i.test(t)) return 'IL';
  if (/\b(turkey|türkiye|istanbul|ankara)\b/i.test(t)) return 'TR';
  if (/\b(india|bangalore|bengaluru|mumbai|hyderabad|pune|delhi|gurugram|gurgaon|noida|chennai|kolkata|ahmedabad|jaipur|kochi|vadodara|surat|goa|ranchi|patna|lucknow|bhubaneswar|indore|bhopal|nagpur|chandigarh)\b/i.test(t)) return 'IN';

  // Trailing 2-letter ISO code (e.g. "VLISSINGEN, Zeeland, NL" or "Osaka, Kansai, JP")
  const isoMatch = raw.match(/(?:,|\b)\s*(NL|FR|IT|JP|DE|GB|ES|PL|CH|IE|SE|BE|AT|PT|CZ|RO|HU|DK|NO|FI|AE|SA|QA|KW|BH|OM|SG|MY|TH|ID|PH|VN|KR|CN|HK|TW|AU|NZ|BR|MX|CO|AR|CL|CR|FJ|EG|ZA|IL|TR|CA|US|IN)\s*$/);
  if (isoMatch) return isoMatch[1];

  // US 2-letter state code inside comma-delimited string (e.g. "Radnor, PA")
  if (/,\s*(AL|AK|AZ|AR|CA|CO|CT|DE|DC|FL|GA|HI|ID|IL|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY)\s*(?:,|$)/i.test(raw)) {
    return 'US';
  }
  return 'IN';
}

export function cleanJobDescriptionText(rawDesc) {
  return String(rawDesc || '')
    .replace(/WIPRO\s+CONSUMER\s+CARE\s*&\s*LI\.{2,}/gi, 'Wipro Consumer Care & Lighting')
    .replace(/Wipro\s+Infrastructure\s+Eng\.{2,}/gi, 'Wipro Infrastructure Engineering')
    .split(/\r?\n/)
    .filter((line) => {
      const plain = line.replace(/<[^>]*>/g, '').replace(/\*\*/g, '').replace(/^[•\-*\s]+/, '').trim();
      if (!plain) return true;
      if (/^Organization\s*:/i.test(plain) && plain.includes('>')) return false;
      if (/^Location\s*:/i.test(plain) && plain.includes('>')) return false;
      if (/^Job\s*Code\s*:/i.test(plain)) return false;
      if (/^[A-Z0-9]{2,6}-[A-Za-z &]+>[A-Za-z0-9 &>-]+$/i.test(plain)) return false;
      return true;
    })
    .join('\n')
    .trim();
}

function buildOriginalJdHtml(job, companyName, cleanCity) {
  const raw = cleanJobDescriptionText(job.description || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]*>/g, '\n')
    .trim();

  if (raw.length < 40) {
    return `<p>${escapeHtml(job.title || 'Open Role')} at ${escapeHtml(companyName)}${cleanCity ? ` in ${escapeHtml(cleanCity)}` : ''}.</p>`;
  }

  const lines = raw
    .split(/\n{1,}/)
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  const chunks = [];
  let listItems = [];
  const flushList = () => {
    if (listItems.length > 0) {
      chunks.push(`<ul>${listItems.map((li) => `<li>${escapeHtml(li)}</li>`).join('')}</ul>`);
      listItems = [];
    }
  };

  for (const line of lines) {
    if (/^[•\-*]\s+/.test(line)) {
      listItems.push(line.replace(/^[•\-*]\s+/, '').replace(/\*\*/g, '').trim());
    } else if (/^#{1,3}\s+/.test(line)) {
      flushList();
      chunks.push(`<h3>${escapeHtml(line.replace(/^#{1,3}\s+/, '').replace(/\*\*/g, '').trim())}</h3>`);
    } else {
      flushList();
      chunks.push(`<p>${escapeHtml(line.replace(/\*\*/g, ''))}</p>`);
    }
  }
  flushList();
  return chunks.join('');
}

function formatValidThroughIso(rawValid, postedDate) {
  const d = rawValid && !Number.isNaN(Date.parse(rawValid))
    ? new Date(rawValid)
    : new Date(postedDate.getTime() + 30 * 24 * 60 * 60 * 1000);
  const ymd = d.toISOString().slice(0, 10);
  return `${ymd}T23:59:00+05:30`;
}

const NON_CITY_LOCATION_KEYS = new Set([
  'india', 'ind', 'usa', 'u.s.', 'united states', 'uk', 'united kingdom', 'remote',
  'karnataka', 'maharashtra', 'telangana', 'gujarat', 'haryana', 'uttar pradesh',
  'tamil nadu', 'west bengal', 'rajasthan', 'kerala', 'madhya pradesh', 'punjab',
  'california', 'texas', 'illinois', 'massachusetts', 'arizona', 'washington',
  'florida', 'georgia', 'north carolina', 'new jersey', 'ohio', 'pennsylvania',
  'virginia', 'michigan', 'colorado', 'minnesota', 'oregon', 'utah', 'indiana',
  'tennessee', 'missouri', 'wisconsin', 'connecticut',
]);

const CITY_CANONICAL_ALIAS = {
  bangalore: 'bengaluru',
  gurgaon: 'gurugram',
  cochin: 'kochi',
  baroda: 'vadodara',
  trivandrum: 'thiruvananthapuram',
  mysore: 'mysuru',
  'new delhi': 'delhi',
  ncr: 'delhi',
  nyc: 'new york',
  manhattan: 'new york',
  brooklyn: 'new york',
  'ranoli works': 'vadodara',
  ranoli: 'vadodara',
  'hazira works': 'surat',
  hazira: 'surat',
};

function buildPostalPlace(locParts) {
  const cleanCity = locParts.city || 'India';
  const streetValue = locParts.displayLocation || cleanCity || 'India';
  const addressObj = {
    '@type': 'PostalAddress',
    streetAddress: streetValue,
    addressLocality: cleanCity,
    addressCountry: locParts.countryCode || 'IN',
  };
  if (locParts.state) addressObj.addressRegion = locParts.state;
  if (locParts.postalCode) addressObj.postalCode = locParts.postalCode;
  return { '@type': 'Place', address: addressObj };
}

function extractMultiCityLocations(rawLocation, companyName = '', description = '', extraLocations = []) {
  const places = [];
  const seenKeys = new Set();

  const pushLoc = (locStr, useDesc = false) => {
    const parts = parseJobLocationParts(locStr, companyName, useDesc ? description : '');
    const cityKey = CITY_CANONICAL_ALIAS[String(parts.city || '').toLowerCase()] || String(parts.city || '').toLowerCase();
    const dedupeKey = `${cityKey}|${parts.countryCode || 'IN'}`;
    if (!cityKey || seenKeys.has(dedupeKey)) return;
    seenKeys.add(dedupeKey);
    places.push(buildPostalPlace(parts));
  };

  if (Array.isArray(extraLocations) && extraLocations.length > 1) {
    for (const loc of extraLocations) {
      if (loc) pushLoc(loc, false);
    }
  }

  // Also parse multi-city tokens inside a single location field (e.g. "Noida, Hyderabad, Pune, Bangalore")
  const primaryStr = String(rawLocation || '')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/<[^>]*>/g, ' ')
    .trim();
  const hasGlobalRegionOrCountry = /\b(united states|usa|united kingdom|uk|netherlands|france|italy|japan|germany|australia|canada|brazil|mexico|thailand|indonesia|malaysia|uae|united arab emirates|saudi arabia|qatar|spain|switzerland)\b|,\s*(NL|FR|IT|JP|DE|GB|ES|PL|CH|IE|AU|CA|BR|MX|US|PA|GA|SC|TN|TX|NY|CA|WA|IL|MA|FL|NC|NJ|OH|VA)\b/i.test(primaryStr);
  if (!hasGlobalRegionOrCountry) {
    const tokens = primaryStr.split(/[,|/]+/).map((t) => t.replace(/\s+/g, ' ').trim()).filter(Boolean);
    for (const tok of tokens) {
      const lower = tok.toLowerCase();
      if (NON_CITY_LOCATION_KEYS.has(lower)) continue;
      if (Object.prototype.hasOwnProperty.call(CITY_POSTAL_CODE_MAP, lower)) {
        pushLoc(tok, false);
      }
    }
  }

  if (places.length === 0) {
    pushLoc(rawLocation || 'India', true);
  }
  return places;
}

export function buildJobPostingSchema(job, canonicalUrl, extraLocations = []) {
  const cleanTitle = cleanJobTitleDisplay(job.title || 'Open Position');
  const companyName = cleanCompanyNameDisplay(job.company_name || 'Verified Employer');
  const rawPosted = job.last_verified_at || job.created_at;
  const postedDate = rawPosted && !Number.isNaN(Date.parse(rawPosted)) ? new Date(rawPosted) : new Date();
  const validThrough = formatValidThroughIso(job.valid_through, postedDate);
  const locText = String(job.location || 'India').trim();
  const locParts = parseJobLocationParts(locText, companyName, job.description);
  const cleanCity = locParts.city || locText;
  const countryCode = locParts.countryCode;
  const isRemote = /remote/i.test(`${job.work_mode || ''} ${locText}`);

  // Spec Rule: JSON-LD description must ONLY contain the original JD HTML (cleaned of internal ERP hierarchy tags; no unique block!)
  const description = buildOriginalJdHtml({ ...job, title: cleanTitle }, companyName, cleanCity);

  const parsedSal = parseSalaryNumeric(job.salary, detectCurrencyFromLocation(locText));
  const baseSalary = parsedSal
    ? {
        '@type': 'MonetaryAmount',
        currency: parsedSal.currency,
        value:
          parsedSal.max > parsedSal.min
            ? { '@type': 'QuantitativeValue', minValue: parsedSal.min, maxValue: parsedSal.max, unitText: parsedSal.unitText }
            : { '@type': 'QuantitativeValue', value: parsedSal.min, unitText: parsedSal.unitText },
      }
    : null;

  const websiteRaw = String(job.company_website || '').trim();
  const sameAs = /^https?:\/\//i.test(websiteRaw) ? websiteRaw : undefined;

  const multiPlaces = extractMultiCityLocations(locText, companyName, job.description, extraLocations);
  const jobLocationValue = multiPlaces.length > 1 ? multiPlaces : multiPlaces[0] || buildPostalPlace(locParts);

  const schema = {
    '@context': 'https://schema.org',
    '@type': 'JobPosting',
    title: cleanTitle,
    description,
    identifier: {
      '@type': 'PropertyValue',
      name: companyName,
      value: String(job.id),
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
    jobLocation: jobLocationValue,
    url: canonicalUrl,
  };

  if (isRemote) {
    schema.jobLocationType = 'TELECOMMUTE';
    const countryNameMap = COUNTRY_DEFAULT_GEO;
    schema.applicantLocationRequirements = {
      '@type': 'Country',
      name: countryNameMap[countryCode]?.name || 'India',
    };
  }
  if (baseSalary) {
    schema.baseSalary = baseSalary;
  }

  return schema;
}

export function truncateAtWordBoundary(str, maxLen) {
  const clean = String(str || '').replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  if (maxLen <= 1) return clean.slice(0, Math.max(0, maxLen));
  const slice = clean.slice(0, maxLen + 1);
  const trimmed = slice.replace(/\s+\S*$/, '').replace(/[\s\-&,|/:;]+$/, '').trim();
  return trimmed.length >= 3
    ? trimmed
    : clean.slice(0, maxLen).replace(/[\s\-&,|/:;]+$/, '').trim();
}

export function cleanJobTitleDisplay(rawTitle) {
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
  const saved = [];
  for (const term of techWhitelist) {
    const re = new RegExp(`\\b${term}\\b`, 'g');
    if (re.test(s)) {
      const token = `__TECH_${saved.length}__`;
      saved.push(term);
      s = s.replace(re, token);
    }
  }

  // Detect concatenated camelCase boundaries (e.g. "StewardFood & beverage serviceMumbai", "Marketing ExecutiveMarketingGoa", "SeniorAdministrator")
  const boundaryRe = /([a-z])([A-Z][a-z]{2,})/g;
  const matches = [...s.matchAll(boundaryRe)];
  if (matches.length >= 2) {
    const separated = s.replace(boundaryRe, '$1|||$2');
    const parts = separated
      .split('|||')
      .map((p, idx) => {
        const cleanPart = p.trim();
        if (idx === 0) return cleanPart;
        return cleanPart.replace(/\b[a-z]/g, (ch) => ch.toUpperCase());
      })
      .filter(Boolean);
    s = parts.join(' - ');
  } else if (matches.length === 1) {
    s = s.replace(boundaryRe, '$1 $2');
  }

  for (let i = 0; i < saved.length; i++) {
    s = s.replaceAll(`__TECH_${i}__`, saved[i]);
  }
  return s.replace(/\s{2,}/g, ' ').trim();
}

export function cleanCompanyNameDisplay(rawCompany) {
  let s = String(rawCompany || '').replace(/\s+/g, ' ').trim();
  if (!s) return 'Verified Employer';
  if (/^wipro\s+infrastructure\s+eng/i.test(s)) return 'Wipro Infrastructure Engineering';
  if (/^wipro\s+consumer\s+care\s*&\s*li/i.test(s)) return 'Wipro Consumer Care & Lighting';
  if (/(?:\.\.\.|…)+$/.test(s)) {
    s = s.replace(/(?:\.\.\.|…)+$/g, '').trim();
  }
  return s || 'Verified Employer';
}

export function buildJobSeoMeta(job) {
  const fullRole = cleanJobTitleDisplay(job.title || 'Open Role');
  const fullCompany = cleanCompanyNameDisplay(job.company_name || 'Employer');
  const locParts = parseJobLocationParts(job.location, fullCompany, job.description);
  const shortCity = locParts.city;
  const sal = String(job.salary || '').trim();
  const hasSpecificCity = Boolean(shortCity && !/^(india|remote)$/i.test(shortCity));
  const cityBit = shortCity ? ` in ${shortCity}` : '';

  // Unified Title Formula: [Job Title] at [Company] in [City] | LucoHire (max 60 chars, word-boundary, no mid-word cut)
  let title = `${fullRole} at ${fullCompany}${cityBit} | LucoHire`;
  if (title.length > 60) {
    const noCity = `${fullRole} at ${fullCompany} | LucoHire`;
    if (noCity.length <= 60) title = noCity;
  }
  if (title.length > 60) {
    const atCompSuffix = ` at ${fullCompany} | LucoHire`;
    const roleBudget = 60 - atCompSuffix.length;
    if (roleBudget >= 18) {
      const compactRole = truncateAtWordBoundary(fullRole, roleBudget);
      if (compactRole.length >= 10) title = `${compactRole}${atCompSuffix}`;
    }
  }
  if (title.length > 60) {
    const roleCity = `${fullRole}${cityBit} | LucoHire`;
    if (roleCity.length <= 60) title = roleCity;
  }
  if (title.length > 60) {
    const suffix = `${cityBit} | LucoHire`;
    const roleBudget = 60 - suffix.length;
    if (roleBudget >= 16) {
      title = `${truncateAtWordBoundary(fullRole, roleBudget)}${suffix}`;
    } else {
      title = `${truncateAtWordBoundary(fullRole, 49)} | LucoHire`;
    }
  }

  // Spec Section 1 / Phase 1 #3: Exact format "[Job Title] at [Company] in [City] - [Salary if available]. Apply now. Check skills. | LucoHire" (<= 155 chars, no extra Q&A text)
  const salText = sal ? formatSalaryRangeDisplay(sal, detectCurrencyFromLocation(job.location || ''), job.location || '') : '';
  const salPart = salText ? ` - ${salText}` : '';
  const locBit = hasSpecificCity ? ` in ${shortCity}` : '';
  const suffix = `${salPart}. Apply now. Check skills. | LucoHire`;
  let description = `${fullRole} at ${fullCompany}${locBit}${suffix}`.replace(/\s+/g, ' ').trim();

  if (description.length > 155) {
    const compCompact = fullCompany.length > 26 ? truncateAtWordBoundary(fullCompany, 26) : fullCompany;
    const roleBudget = 155 - ` at ${compCompact}${locBit}${suffix}`.length;
    if (roleBudget >= 14) {
      description = `${truncateAtWordBoundary(fullRole, roleBudget)} at ${compCompact}${locBit}${suffix}`.replace(/\s+/g, ' ').trim();
    } else {
      const noCityRoleBudget = 155 - ` at ${compCompact}${suffix}`.length;
      if (noCityRoleBudget >= 14) {
        description = `${truncateAtWordBoundary(fullRole, noCityRoleBudget)} at ${compCompact}${suffix}`.replace(/\s+/g, ' ').trim();
      }
    }
  }
  if (description.length > 155) {
    description = truncateAtWordBoundary(description, 155);
  }

  return { title, description };
}

function buildSsrTopShellHtml() {
  return `
    <div class="luco-live-stats-bar" role="region" aria-label="Live Platform Activity">
      <div class="luco-live-stats-inner">
        <span>Live Jobs</span><span>|</span><span>Live Visitors</span>
      </div>
    </div>
    <header class="header">
      <div class="header-inner">
        <div class="header-left">
          <a href="/" class="logo" style="text-decoration:none;color:inherit;">Luco<span class="hire">Hire</span></a>
        </div>
        <div style="display:flex;align-items:center;gap:10px;">
          <a href="/jobs" style="font-size:13px;font-weight:700;color:#4A3AE0;text-decoration:none;padding:6px 10px;">Jobs</a>
          <a href="/resume-check" style="font-size:13px;font-weight:700;color:#FFFFFF;background:#4A3AE0;padding:7px 14px;border-radius:999px;text-decoration:none;">Resume Check</a>
        </div>
      </div>
    </header>
  `;
}

function buildJobSsrHtmlSnapshot(job, canonicalUrl, uniqueBlocks = {}) {
  const cleanRole = cleanJobTitleDisplay(job.title || 'Open Role');
  const title = escapeHtml(cleanRole);
  const rawCompany = cleanCompanyNameDisplay(job.company_name || 'Verified Employer');
  const company = escapeHtml(rawCompany);
  const locParts = parseJobLocationParts(job.location, rawCompany, job.description);
  const rawCleanCity = locParts.city || String(job.location || '').trim();
  const location = escapeHtml(locParts.displayLocation || rawCleanCity || 'India');
  const empType = escapeHtml(job.employment_type || 'Full-time');
  const workMode = escapeHtml(job.work_mode || 'On-site');
  const salDetail = formatSalaryDetailed(job.salary || '', job.location || '');
  const salaryChipText = salDetail ? escapeHtml(salDetail.lpaText) : 'Salary: Not Disclosed';
  const exp = escapeHtml(job.experience || '');
  const postedDate = job.last_verified_at || job.created_at ? new Date(job.last_verified_at || job.created_at) : new Date();
  const applyUrl = escapeAttr(job.apply_url || job.original_job_url || canonicalUrl);
  const daysAgo = Math.max(0, Math.floor((Date.now() - postedDate.getTime()) / (1000 * 60 * 60 * 24)));
  const relPosted = daysAgo === 0 ? 'today' : daysAgo === 1 ? 'yesterday' : `${daysAgo}d ago`;

  // Original JD text verbatim — no keyword stuffing or truncation
  const descParagraphs = buildOriginalJdHtml(job, rawCompany, rawCleanCity);
  const plainDescLen = String(job.description || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().length;
  const shortJdFallbackHtml = plainDescLen < 500
    ? `<div class="jdp-short-jd-box"><p style="margin:0 0 10px;font-size:13.5px;color:#374151;">The employer published a brief summary for this role. View the complete job details directly on the official career portal.</p><div style="display:flex;gap:10px;flex-wrap:wrap;"><a class="jdp-btn-outline" href="${applyUrl}" target="_blank" rel="nofollow noreferrer">Full JD on Company Website</a><a class="jdp-btn-primary" href="${applyUrl}" target="_blank" rel="nofollow noreferrer">Apply now</a></div></div>`
    : '';

  const citySalary = uniqueBlocks?.citySalary;
  const ownSkills = Array.isArray(job.skills) ? job.skills.filter(Boolean).map((name) => ({ name })) : [];
  const topSkills = ownSkills.length > 0 ? ownSkills : (Array.isArray(uniqueBlocks?.topSkills) ? uniqueBlocks.topSkills : []);
  const relatedJobs = Array.isArray(uniqueBlocks?.relatedJobs) ? uniqueBlocks.relatedJobs : [];
  const liveLinks = uniqueBlocks?.liveLinks || {};

  const salaryCardHtml = `<aside class="jdp-card jdp-salary-card">
    <h2 style="margin:0 0 6px;font-size:17px;font-weight:800;color:#111827;">Salary</h2>
    ${salDetail
      ? `<div style="font-size:24px;font-weight:800;color:#047857;margin-bottom:6px;">${escapeHtml(salDetail.lpaText)}</div>
         ${salDetail.isConverted ? `<div style="font-size:12.5px;color:#4B5563;">Source: ${escapeHtml(salDetail.originalText)} (converted to INR LPA)</div>` : `<div style="font-size:12.5px;color:#4B5563;">Disclosed by ${company}</div>`}`
      : `<div class="jdp-salary-not-disclosed">Salary: Not Disclosed</div>
         <p style="margin:8px 0 0;font-size:12.5px;color:#6B7280;">Employer has not publicly disclosed compensation for this role.</p>`
    }
    ${citySalary?.visible
      ? `<div style="margin-top:14px;padding-top:12px;border-top:1px solid #F3F4F6;">
           <div style="font-size:13px;font-weight:700;color:#111827;margin-bottom:4px;">${escapeHtml(citySalary.cityName || rawCleanCity)} Market Range (${escapeHtml(citySalary.roleLabel || cleanRole)})</div>
           <div style="font-size:14px;font-weight:700;color:#111827;">${escapeHtml(citySalary.minFormatted)} – ${escapeHtml(citySalary.maxFormatted)}</div>
           <div style="font-size:12px;color:#6B7280;">City average: ${escapeHtml(citySalary.avgFormatted)} (${citySalary.sampleCount} active jobs)</div>
         </div>`
      : ''}
  </aside>`;

  const skillsSectionHtml = topSkills.length > 0
    ? `<div style="margin-top:20px;padding-top:16px;border-top:1px solid #F3F4F6;">
        <h2 style="margin:0 0 10px;font-size:15px;font-weight:800;color:#111827;">Skills for ${title}</h2>
        <div style="display:flex;flex-wrap:wrap;gap:7px;">
          ${topSkills.map((s) => `<span class="jdp-chip-pill">${escapeHtml(s.name)}</span>`).join('\n          ')}
        </div>
      </div>`
    : '';

  const relatedHtml = relatedJobs.length > 0
    ? `<section style="display:grid;gap:12px;">
        <h2 style="margin:0;font-size:16px;font-weight:800;color:#111827;">Related Jobs</h2>
        <div class="jdp-related-grid">
          ${relatedJobs
            .slice(0, 6)
            .map((rj) => {
              const rSlug = rj.slug || buildJobSlug(rj);
              const rTitle = escapeHtml(cleanJobTitleDisplay(rj.title));
              const rComp = escapeHtml(cleanCompanyNameDisplay(rj.company_name));
              const rCity = escapeHtml(extractCleanCity(rj.location, rj.company_name) || rj.location || 'India');
              return `<a class="jdp-related-card" href="/jobs/${escapeAttr(encodeURIComponent(rSlug))}"><div><div style="font-size:14px;font-weight:800;color:#111827;">${rTitle}</div><div style="font-size:12.5px;font-weight:700;color:#4A3AE0;margin-top:4px;">${rComp}</div></div><div style="font-size:12px;color:#6B7280;">${rCity} · ${escapeHtml(rj.work_mode || 'On-site')}</div></a>`;
            })
            .join('\n          ')}
        </div>
      </section>`
    : '';

  return `
    <div class="app landing-desktop-app">
      ${buildSsrTopShellHtml()}
      <main id="luco-ssr-job" class="jdp-page">
        <div class="jdp-container">
          <nav class="jdp-breadcrumb" aria-label="Breadcrumb">
            <a href="/">Home</a> &gt; <a href="/jobs">Jobs</a>${liveLinks.cityUrl ? ` &gt; <a href="${escapeAttr(liveLinks.cityUrl)}">${escapeHtml(liveLinks.cityLabel)} Jobs</a>` : ''} &gt; <span style="color:#111827;font-weight:600;">${title}</span>
          </nav>
          <section class="jdp-card">
            <div class="jdp-hero-top">
              <div style="flex:1 1 min(100%, 420px);min-width:0;">
                <h1 class="jdp-title">${title}</h1>
                <div style="font-size:13.5px;color:#6B7280;font-weight:600;margin-bottom:14px;display:flex;gap:10px;flex-wrap:wrap;align-items:center;">
                  <strong style="color:#111827;font-size:14.5px;">${company}</strong>
                  <span>·</span>
                  <span>Posted ${escapeHtml(relPosted)}</span>
                </div>
                <div style="display:flex;flex-wrap:wrap;gap:8px;">
                  <span class="jdp-chip-pill">${location}</span>
                  <span class="jdp-chip-pill">${empType} · ${workMode}</span>
                  ${exp ? `<span class="jdp-chip-pill">${exp}</span>` : ''}
                  <span class="jdp-chip-pill ${salDetail ? 'sal' : 'sal-muted'}">${salaryChipText}</span>
                </div>
              </div>
              <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;">
                <span class="jdp-btn-outline">Save</span>
                <a class="jdp-btn-primary" href="${applyUrl}" target="_blank" rel="nofollow noreferrer">Apply now</a>
              </div>
            </div>
          </section>
          <div class="jdp-two-col">
            <section class="jdp-card">
              <h2 style="margin:0 0 12px;font-size:17px;font-weight:800;color:#111827;">About the role</h2>
              <div class="jdp-desc-content">
                ${descParagraphs}
              </div>
              ${shortJdFallbackHtml}
              ${skillsSectionHtml}
            </section>
            ${salaryCardHtml}
          </div>
          ${relatedHtml}
        </div>
      </main>
    </div>
  `;
}

function buildCollectionSsrSnapshot({ type, heading, subheading, totalCount, jobs, averageSalary, topCompanies }) {
  const h = escapeHtml(heading);
  const sub = escapeHtml(subheading);
  const topCompaniesHtml =
    Array.isArray(topCompanies) && topCompanies.length > 0 && type !== 'company'
      ? `<section class="jdp-card" style="padding:16px 20px;">
          <h2 style="margin:0 0 10px;font-size:14px;font-weight:800;color:#111827;">Top Companies Hiring Now</h2>
          <div style="display:flex;flex-wrap:wrap;gap:7px;">
            ${topCompanies
              .map(
                (c) =>
                  `<a href="/company-${escapeAttr(encodeURIComponent(c.slug))}-jobs" class="jdp-btn-outline jdp-chip-link" style="padding:5px 11px;font-size:12px;text-decoration:none;">${escapeHtml(c.name)} (${Number(c.count || 0)})</a>`
              )
              .join('')}
          </div>
        </section>`
      : '';

  const jobCards = jobs
    .slice(0, 20)
    .map((j) => {
      const slug = j.slug || buildJobSlug(j);
      const jTitle = escapeHtml(cleanJobTitleDisplay(j.title));
      const jComp = escapeHtml(cleanCompanyNameDisplay(j.company_name));
      const city = escapeHtml(extractCleanCity(j.location, j.company_name) || j.location || 'India');
      return `<article class="jdp-card jdp-job-card"><div style="min-width:0;"><h2 style="margin:0;font-size:16px;font-weight:800;line-height:1.35;"><a href="/jobs/${escapeAttr(encodeURIComponent(slug))}" style="color:#111827;text-decoration:none;">${jTitle}</a></h2><div style="font-size:13.5px;font-weight:700;color:#4A3AE0;margin-top:5px;">${jComp}</div><div class="jdp-job-meta"><span class="jdp-job-meta-item">${city}</span><span class="jdp-job-meta-item">${escapeHtml(j.work_mode || 'On-site')}</span>${j.experience ? `<span class="jdp-job-meta-item">${escapeHtml(j.experience)}</span>` : ''}</div></div><div style="padding-top:10px;border-top:1px solid #F3F4F6;"><a href="/jobs/${escapeAttr(encodeURIComponent(slug))}" class="jdp-btn-primary" style="padding:8px 14px;font-size:12.5px;width:100%;text-decoration:none;box-sizing:border-box;">View Details &amp; Apply</a></div></article>`;
    })
    .join('\n        ');

  return `
    <div class="app landing-desktop-app">
      ${buildSsrTopShellHtml()}
      <main id="luco-ssr-collection" class="jdp-page">
        <div class="jdp-container">
          <nav class="jdp-breadcrumb" aria-label="Breadcrumb">
            <a href="/">Home</a> &gt; <a href="/jobs">Jobs</a> &gt; <span style="color:#111827;font-weight:600;">${h}</span>
          </nav>
          <section class="jdp-card">
            <div class="jdp-hero-top">
              <div style="flex:1 1 min(100%, 420px);min-width:0;">
                <div style="display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:999px;background:#EEF2FF;color:#4338CA;font-size:11.5px;font-weight:700;margin-bottom:10px;">Verified Direct Employer Openings</div>
                <h1 class="jdp-title">${h}</h1>
                <p style="margin:0 0 12px;font-size:14px;color:#4B5563;line-height:1.55;">${sub}</p>
                <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;font-size:13px;font-weight:700;color:#1F2937;">
                  <span style="color:#4A3AE0;">${Number(totalCount || 0).toLocaleString('en-IN')} Active Openings</span>
                  ${averageSalary ? `<span style="color:#047857;">· Avg Salary: ${escapeHtml(averageSalary.avgFormatted)} (${escapeHtml(averageSalary.minFormatted)} – ${escapeHtml(averageSalary.maxFormatted)})</span>` : ''}
                </div>
              </div>
              <div class="jdp-hero-actions">
                <a href="/resume-check" class="jdp-btn-primary" style="text-decoration:none;">Free ATS Resume Check</a>
                <a href="/jobs" class="jdp-btn-outline" style="text-decoration:none;">Search All Jobs</a>
              </div>
            </div>
          </section>
          ${topCompaniesHtml}
          <section style="display:grid;gap:12px;min-width:0;">
            <div class="jdp-collection-grid">
              ${jobCards || '<div class="jdp-card">Browse active employer openings on LucoHire.</div>'}
            </div>
          </section>
        </div>
      </main>
    </div>
  `;
}

function injectHeadSeo(
  html,
  { title, description, canonicalUrl, jsonLd, robotsMeta = '', rootSnapshotHtml = '', ssrData = null, stripProductSchema = false, extraHeadTags = [] }
) {
  let out = html;

  out = out.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeAttr(title)}</title>`);

  // Strip any existing canonical / description / OG / keywords tags so job pages never inherit "Freelancers"
  out = out.replace(/<link[^>]*rel=["']canonical["'][^>]*>\s*/gi, '');
  out = out.replace(/<meta[^>]*name=["']description["'][^>]*>\s*/gi, '');
  out = out.replace(/<meta[^>]*name=["']keywords["'][^>]*>\s*/gi, '');
  out = out.replace(/<meta[^>]*name=["']robots["'][^>]*>\s*/gi, '');
  out = out.replace(/<meta[^>]*property=["']og:title["'][^>]*>\s*/gi, '');
  out = out.replace(/<meta[^>]*property=["']og:description["'][^>]*>\s*/gi, '');
  out = out.replace(/<meta[^>]*property=["']og:url["'][^>]*>\s*/gi, '');
  out = out.replace(/<meta[^>]*property=["']og:type["'][^>]*>\s*/gi, '');
  out = out.replace(/<meta[^>]*property=["']og:site_name["'][^>]*>\s*/gi, '');

  const headInject = [
    `    <meta name="description" content="${escapeAttr(description)}" />`,
    ...(robotsMeta ? [`    <meta name="robots" content="${escapeAttr(robotsMeta)}" />`] : []),
    `    <meta property="og:site_name" content="LucoHire" />`,
    `    <meta property="og:title" content="${escapeAttr(title)}" />`,
    `    <meta property="og:description" content="${escapeAttr(description)}" />`,
    `    <meta property="og:url" content="${escapeAttr(canonicalUrl)}" />`,
    `    <meta property="og:type" content="article" />`,
    `    <link rel="canonical" href="${escapeAttr(canonicalUrl)}" />`,
    ...(Array.isArray(extraHeadTags) ? extraHeadTags : []),
  ];

  const items = jsonLd ? (Array.isArray(jsonLd) ? jsonLd : [jsonLd]) : [];
  const hasCustomBreadcrumb = items.some((it) => it && it['@type'] === 'BreadcrumbList');
  if (hasCustomBreadcrumb || stripProductSchema) {
    out = out.replace(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/i, (full, jsonBody) => {
      try {
        const parsed = JSON.parse(jsonBody);
        if (Array.isArray(parsed['@graph'])) {
          parsed['@graph'] = parsed['@graph'].filter((n) => {
            if (hasCustomBreadcrumb && n?.['@type'] === 'BreadcrumbList') return false;
            if (stripProductSchema && n?.['@type'] === 'Product') return false;
            return true;
          });
          return `<script type="application/ld+json">${JSON.stringify(parsed)}</script>`;
        }
      } catch {}
      return full;
    });
  }

  items.forEach((item, idx) => {
    if (!item) return;
    const jsonText = JSON.stringify(item).replace(/</g, '\\u003c');
    const idAttr = idx === 0 ? ' id="luco-page-jsonld"' : ` id="luco-page-jsonld-${idx}"`;
    headInject.push(`    <script${idAttr} type="application/ld+json">${jsonText}</script>`);
  });

  if (ssrData) {
    const ssrJson = JSON.stringify(ssrData).replace(/</g, '\\u003c');
    headInject.push(`    <script id="__LUCO_SSR_DATA__" type="application/json">${ssrJson}</script>`);
  }

  out = out.replace(/<\/head>/i, `${headInject.join('\n')}\n  </head>`);
  if (rootSnapshotHtml) {
    out = out.replace(/<div id="root"><\/div>/i, `<div id="root">${rootSnapshotHtml}</div>`);
  }
  return out;
}

const TOP_CITIES_COLLECTION = [
  'bangalore', 'hyderabad', 'mumbai', 'pune', 'chennai', 'gurugram', 'noida',
  'delhi', 'kolkata', 'ahmedabad', 'jaipur', 'kochi', 'indore', 'chandigarh',
  'remote', 'new-york', 'san-francisco', 'austin', 'seattle', 'chicago',
  'london', 'dubai', 'singapore', 'toronto', 'berlin',
];

const TOP_ROLES_COLLECTION = [
  'frontend-developer', 'frontend-developer-in-bangalore', 'frontend-developer-in-hyderabad',
  'frontend-developer-in-pune', 'frontend-developer-in-mumbai',
  'software-engineer', 'software-engineer-in-bangalore', 'software-engineer-in-hyderabad',
  'software-engineer-in-pune', 'software-engineer-in-mumbai', 'software-engineer-in-chennai',
  'backend-developer', 'backend-developer-in-bangalore', 'backend-developer-in-hyderabad',
  'full-stack-developer', 'full-stack-developer-in-bangalore', 'full-stack-developer-in-pune',
  'react-developer', 'react-developer-in-bangalore', 'react-developer-in-remote',
  'python-developer', 'python-developer-in-bangalore', 'python-developer-in-hyderabad',
  'java-developer', 'java-developer-in-bangalore', 'java-developer-in-pune',
  'data-analyst', 'data-analyst-in-bangalore', 'data-analyst-in-mumbai',
  'data-scientist', 'data-scientist-in-bangalore',
  'devops-engineer', 'devops-engineer-in-bangalore', 'devops-engineer-in-pune',
  'cloud-engineer', 'cloud-engineer-in-bangalore',
  'product-manager', 'product-manager-in-bangalore', 'product-manager-in-mumbai',
  'qa-engineer', 'qa-engineer-in-bangalore', 'ui-ux-designer-in-bangalore',
  'business-analyst', 'business-analyst-in-hyderabad', 'sales-manager-in-mumbai',
  'hr-manager-in-delhi', 'machine-learning-engineer', 'node-js-developer',
  'android-developer', 'digital-marketing',
];

function buildCitySqlCondition(cityTerm, params) {
  const c = String(cityTerm || '').toLowerCase().trim();
  if (!c) return '';
  if (c === 'remote') {
    return `(j.work_mode ILIKE '%remote%' OR j.location ILIKE '%remote%')`;
  }
  const aliasGroups = {
    bangalore: ['bangalore', 'bengaluru'],
    bengaluru: ['bangalore', 'bengaluru'],
    gurugram: ['gurugram', 'gurgaon'],
    gurgaon: ['gurugram', 'gurgaon'],
    mumbai: ['mumbai', 'bombay'],
    kolkata: ['kolkata', 'calcutta'],
    kochi: ['kochi', 'cochin'],
    delhi: ['delhi', 'new delhi'],
    trivandrum: ['trivandrum', 'thiruvananthapuram'],
  };
  const alts = aliasGroups[c] || [c];
  const ors = [];
  for (const a of alts) {
    params.push(`%${a}%`);
    ors.push(`j.location ILIKE $${params.length}`);
  }
  return `(${ors.join(' OR ')})`;
}

function titleCaseFromSlug(s) {
  return String(s || '')
    .replace(/-/g, ' ')
    .trim()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export async function queryJobCollection(type, rawSlug, page = 1, pageSize = 20, options = {}) {
  const allowedTypes = ['company', 'city', 'role', 'category', 'category_city'];
  const cleanType = allowedTypes.includes(String(type || '').toLowerCase())
    ? String(type).toLowerCase()
    : 'role';
  const cleanSlug = slugifyText(rawSlug, 100);
  const safePage = Math.max(1, parseInt(page, 10) || 1);
  const safePageSize = Math.max(6, Math.min(48, parseInt(pageSize, 10) || 20));
  if (!cleanSlug) return null;

  const cacheKey = `${cleanType}:${cleanSlug}:${safePage}:${safePageSize}:${options.canonicalBasePath || ''}`;
  const runFetch = () => {
    if (_collectionInFlight.has(cacheKey)) return _collectionInFlight.get(cacheKey);
    const p = _queryJobCollectionUncached(cleanType, cleanSlug, safePage, safePageSize, options)
      .then((res) => {
        if (res) {
          if (_collectionCache.size >= MAX_COLLECTION_CACHE) {
            const firstKey = _collectionCache.keys().next().value;
            if (firstKey) _collectionCache.delete(firstKey);
          }
          _collectionCache.set(cacheKey, { data: res, at: Date.now() });
        }
        return res;
      })
      .finally(() => {
        _collectionInFlight.delete(cacheKey);
      });
    _collectionInFlight.set(cacheKey, p);
    return p;
  };

  const cached = _collectionCache.get(cacheKey);
  if (cached) {
    const age = Date.now() - cached.at;
    if (age < COLLECTION_FRESH_TTL_MS) return cached.data;
    if (age < COLLECTION_STALE_TTL_MS) {
      runFetch().catch(() => {});
      return cached.data;
    }
  }
  return runFetch();
}

async function _queryJobCollectionUncached(cleanType, cleanSlug, safePage, safePageSize, options = {}) {
  const offset = (safePage - 1) * safePageSize;

  let heading = 'Verified Jobs';
  let subheading = 'Browse direct company career openings on LucoHire.';
  let metaTitle = 'Verified Direct Company Jobs | LucoHire';
  let metaDescription = 'Browse verified direct-company jobs on LucoHire.';
  let companyInfo = null;
  let canonicalBasePath = options.canonicalBasePath || `/jobs/${cleanType}/${encodeURIComponent(cleanSlug)}`;
  let citySlugForMeta = '';
  let categorySlugForMeta = '';
  let cityLabelForMeta = '';
  let categoryLabelForMeta = '';

  const params = [];
  let whereExtra = '';

  if (cleanType === 'company') {
    canonicalBasePath = options.canonicalBasePath || `/company-${encodeURIComponent(cleanSlug)}-jobs`;
    const terms = cleanSlug.split('-').filter(Boolean);
    const pattern = `%${terms.join('%')}%`;
    const compRes = await pool.query(
      `SELECT id, name, website, ats_provider, active_jobs_count
       FROM scraped_companies
       WHERE name ILIKE $1
       ORDER BY COALESCE(active_jobs_count, 0) DESC, LENGTH(name) ASC, id ASC
       LIMIT 40`,
      [pattern]
    ).catch(() => ({ rows: [] }));

    let matched = (compRes.rows || []).find((r) => slugifyText(r.name, 60) === cleanSlug) || null;
    if (!matched && terms.length > 0) {
      const broadRes = await pool.query(
        `SELECT id, name, website, ats_provider, active_jobs_count
         FROM scraped_companies
         WHERE name ILIKE $1
         ORDER BY COALESCE(active_jobs_count, 0) DESC, LENGTH(name) ASC, id ASC
         LIMIT 40`,
        [`%${terms[0]}%`]
      ).catch(() => ({ rows: [] }));
      matched = (broadRes.rows || []).find((r) => slugifyText(r.name, 60) === cleanSlug) || null;
    }

    companyInfo = matched;

    if (companyInfo) {
      params.push(companyInfo.id);
      whereExtra = ` AND j.company_id = $${params.length}`;
      const cleanComp = cleanCompanyNameDisplay(companyInfo.name);
      heading = `${cleanComp} Jobs & Careers`;
      subheading = `Verified job openings directly from ${cleanComp}'s official career portal.`;
      metaTitle = `${truncateAtWordBoundary(cleanComp, 44)} Jobs | LucoHire`;
      metaDescription = `Explore verified active jobs at ${cleanComp}. Direct company career links on LucoHire.`.slice(0, 155);
    } else {
      const compLabel = titleCaseFromSlug(cleanSlug);
      params.push(`%${compLabel}%`);
      whereExtra = ` AND j.company_name ILIKE $${params.length}`;
      heading = `${compLabel} Jobs & Careers`;
      subheading = `Verified openings matching ${compLabel}.`;
      metaTitle = `${truncateAtWordBoundary(compLabel, 44)} Jobs | LucoHire`;
      metaDescription = `Explore verified jobs at ${compLabel} on LucoHire.`.slice(0, 155);
    }
  } else if (cleanType === 'city') {
    citySlugForMeta = cleanSlug;
    const catCity = SEO_CITIES_CATALOG.find((c) => c.slug === cleanSlug);
    cityLabelForMeta = catCity?.name || titleCaseFromSlug(cleanSlug);
    const cityClause = buildCitySqlCondition(cleanSlug.replace(/-/g, ' '), params);
    if (cityClause) whereExtra = ` AND ${cityClause}`;
    heading = cleanSlug === 'remote' ? 'Remote Jobs' : `Jobs in ${cityLabelForMeta}`;
    subheading = cleanSlug === 'remote'
      ? 'Direct employer remote and work-from-home openings.'
      : `Verified direct-company job openings hiring in ${cityLabelForMeta}.`;
  } else {
    // Handles 'role', 'category', 'category_city' (<category>-in-<city> or rawSlug)
    let roleSlug = cleanSlug;
    let citySlug = options.citySlug || '';
    const inIdx = cleanSlug.indexOf('-in-');
    if (inIdx > 0) {
      roleSlug = cleanSlug.slice(0, inIdx);
      if (!citySlug) citySlug = cleanSlug.slice(inIdx + 4);
    }

    const matchedCat = SEO_CATEGORIES_CATALOG.find((c) => c.slug === roleSlug);
    const matchedCity = citySlug ? SEO_CITIES_CATALOG.find((c) => c.slug === citySlug) : null;

    categorySlugForMeta = roleSlug;
    categoryLabelForMeta = matchedCat?.name || titleCaseFromSlug(roleSlug);
    citySlugForMeta = citySlug;
    cityLabelForMeta = matchedCity?.name || (citySlug ? titleCaseFromSlug(citySlug) : '');

    if (matchedCat && matchedCat.keywords.length > 0) {
      const kwOrs = matchedCat.keywords.map((kw) => {
        params.push(`%${kw}%`);
        const p = `$${params.length}`;
        return `(j.title ILIKE ${p} OR j.department ILIKE ${p})`;
      });
      whereExtra += ` AND (${kwOrs.join(' OR ')})`;
    } else {
      const roleWords = roleSlug.split('-').filter((w) => w.length >= 2);
      if (roleWords.length > 0) {
        params.push(`%${roleWords.join('%')}%`);
        whereExtra += ` AND j.title ILIKE $${params.length}`;
      }
    }

    if (citySlug) {
      const cityClause = buildCitySqlCondition(citySlug.replace(/-/g, ' '), params);
      if (cityClause) whereExtra += ` AND ${cityClause}`;
    }

    heading = cityLabelForMeta ? `${categoryLabelForMeta} Jobs in ${cityLabelForMeta}` : `${categoryLabelForMeta} Jobs`;
    subheading = cityLabelForMeta
      ? `Verified ${categoryLabelForMeta} openings hiring directly in ${cityLabelForMeta}.`
      : `Verified ${categoryLabelForMeta} openings from direct company career pages.`;
  }

  const baseWhere = `j.status = 'ACTIVE' AND j.is_published = true AND (j.valid_through IS NULL OR j.valid_through >= now()) AND j.description IS NOT NULL AND pg_column_size(j.description) >= 30 AND LENGTH(TRIM(COALESCE(j.title, ''))) >= 4 AND RIGHT(TRIM(COALESCE(j.title, '')), 1) <> '.'${whereExtra}`;
  const countSql = `SELECT COUNT(DISTINCT COALESCE(NULLIF(LOWER(TRIM(j.apply_url)), ''), j.id::text))::int AS cnt FROM scraped_jobs j WHERE ${baseWhere}`;
  const dataSql = `
    SELECT j.id, j.seo_slug, j.company_id, j.company_name, j.title, j.location, j.work_mode, j.employment_type,
           j.department, j.experience, j.salary, j.skills, j.description, j.valid_through,
           j.original_job_url, j.apply_url, j.last_verified_at, j.created_at,
           c.website AS company_website
    FROM scraped_jobs j
    LEFT JOIN scraped_companies c ON c.id = j.company_id
    WHERE ${baseWhere}
    ORDER BY j.last_verified_at DESC NULLS LAST, j.id DESC
    LIMIT $${params.length + 1} OFFSET $${params.length + 2}
  `;
  const topCompSql = `
    SELECT j.company_name AS name, COUNT(*)::int AS cnt
    FROM scraped_jobs j
    WHERE ${baseWhere}
    GROUP BY j.company_name
    ORDER BY cnt DESC
    LIMIT 8
  `;
  const salSampleSql = `
    SELECT j.salary
    FROM scraped_jobs j
    WHERE ${baseWhere} AND j.salary IS NOT NULL AND TRIM(j.salary) <> ''
    ORDER BY j.id DESC
    LIMIT 120
  `;

  const fetchLimit = Math.min(100, safePageSize * 3);
  const [countRes, rowsRes, topCompRes, salRes, nearbyCitiesRes] = await Promise.all([
    pool.query(countSql, params),
    pool.query(dataSql, [...params, fetchLimit, offset]),
    pool.query(topCompSql, params).catch(() => ({ rows: [] })),
    pool.query(salSampleSql, params).catch(() => ({ rows: [] })),
    pool.query(
      `SELECT city_slug, city_name, url_path, active_jobs_count
       FROM seo_landing_pages
       WHERE page_type = 'city' AND status = 'LIVE' AND active_jobs_count >= 3 AND city_slug <> $1
       ORDER BY active_jobs_count DESC
       LIMIT 10`,
      [citySlugForMeta || '']
    ).catch(() => ({ rows: [] })),
  ]);

  const totalCount = Number(countRes.rows[0]?.cnt || 0);
  const indexable = totalCount >= 3;

  // Phase 3 Exact Template Title Format: "{Job Title} Jobs in {City} | LucoHire" (<= 60 chars, no mid-word cut)
  if (cleanType === 'city') {
    const rawCityTitle = `${heading} | LucoHire`;
    metaTitle = rawCityTitle.length <= 60 ? rawCityTitle : `${truncateAtWordBoundary(heading, 49)} | LucoHire`;
    metaDescription = totalCount >= 3
      ? `Browse ${totalCount.toLocaleString('en-IN')}+ verified ${heading.toLowerCase()}. Direct employer links and skill insights on LucoHire.`.slice(0, 155)
      : `Browse verified ${heading.toLowerCase()} on LucoHire.`.slice(0, 155);
  } else if (cleanType === 'company') {
    const compName = cleanCompanyNameDisplay(companyInfo?.name || titleCaseFromSlug(cleanSlug));
    const baseCompanyTitle = `${compName} Jobs | LucoHire`;
    metaTitle = baseCompanyTitle.length <= 60 ? baseCompanyTitle : `${truncateAtWordBoundary(compName, 44)} Jobs | LucoHire`;
    metaDescription = totalCount >= 3
      ? `Apply to ${totalCount.toLocaleString('en-IN')}+ active jobs at ${compName}. Official company career links on LucoHire.`.slice(0, 155)
      : `Explore verified jobs at ${compName} on LucoHire.`.slice(0, 155);
  } else {
    // category or category_city: exact "{Job Title} Jobs in {City} | LucoHire"
    const baseTitle = cleanType === 'category'
      ? `${categoryLabelForMeta} Jobs in India | LucoHire`
      : `${heading} | LucoHire`;
    if (baseTitle.length <= 60) {
      metaTitle = baseTitle;
    } else if (cleanType === 'category') {
      const shortCatTitle = `${categoryLabelForMeta} Jobs | LucoHire`;
      metaTitle = shortCatTitle.length <= 60 ? shortCatTitle : `${truncateAtWordBoundary(categoryLabelForMeta, 44)} Jobs | LucoHire`;
    } else if (cityLabelForMeta) {
      const suffix = ` Jobs in ${cityLabelForMeta} | LucoHire`;
      const budget = 60 - suffix.length;
      metaTitle = budget >= 10
        ? `${truncateAtWordBoundary(categoryLabelForMeta, budget)}${suffix}`
        : `${truncateAtWordBoundary(heading, 49)} | LucoHire`;
    } else {
      metaTitle = `${truncateAtWordBoundary(heading, 49)} | LucoHire`;
    }
    metaDescription = totalCount >= 3
      ? `Apply to ${totalCount.toLocaleString('en-IN')}+ verified ${heading.toLowerCase()}. Official company career links on LucoHire.`.slice(0, 155)
      : `Explore verified ${heading.toLowerCase()} on LucoHire.`.slice(0, 155);
  }

  // Real average salary (strictly ONLY if >= 3 jobs have real numeric salary within 1.2–40 LPA; cap avg at 30 LPA)
  let averageSalary = null;
  const parsedSalList = [];
  for (const sr of salRes.rows || []) {
    const p = parseSalaryNumeric(sr.salary);
    if (p && p.currency === 'INR' && p.min > 0) {
      const mult = p.unitText === 'MONTH' ? 12 : p.unitText === 'WEEK' ? 52 : p.unitText === 'DAY' ? 260 : p.unitText === 'HOUR' ? 2000 : 1;
      const annMin = Math.round(p.min * mult);
      const annMax = Math.round(p.max * mult);
      if (annMin >= 120000 && annMax <= 4000000) {
        parsedSalList.push({ min: annMin, max: annMax });
      }
    }
  }
  if (parsedSalList.length >= 3) {
    const sMins = parsedSalList.map((a) => a.min).sort((a, b) => a - b);
    const sMaxs = parsedSalList.map((a) => a.max).sort((a, b) => a - b);
    const lo = Math.floor((sMins.length - 1) * 0.1);
    const hi = Math.ceil((sMaxs.length - 1) * 0.9);
    const avgMin = Math.min(3000000, Math.round(sMins.slice(lo, hi + 1).reduce((a, b) => a + b, 0) / Math.max(1, hi - lo + 1)));
    const avgMax = Math.min(3000000, Math.max(avgMin, Math.round(sMaxs.slice(lo, hi + 1).reduce((a, b) => a + b, 0) / Math.max(1, hi - lo + 1))));
    const avgMid = Math.min(3000000, Math.round((avgMin + avgMax) / 2));
    averageSalary = {
      sampleCount: parsedSalList.length,
      minFormatted: formatSalaryShort(avgMin, 'INR', 'YEAR'),
      maxFormatted: formatSalaryShort(avgMax, 'INR', 'YEAR'),
      avgFormatted: formatSalaryShort(avgMid, 'INR', 'YEAR'),
    };
  }

  const seenCollectionCards = new Set();
  const jobs = [];
  for (const row of rowsRes.rows || []) {
    const cleanTitle = cleanJobTitleDisplay(row.title);
    const cleanComp = cleanCompanyNameDisplay(row.company_name);
    const cardKey = cleanTitle.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    if (!cardKey || seenCollectionCards.has(cardKey)) continue;
    seenCollectionCards.add(cardKey);
    jobs.push({
      ...row,
      title: cleanTitle,
      company_name: cleanComp,
      slug: buildJobSlug(row),
      company: cleanComp,
      description: cleanJobDescriptionText(row.description),
      apply_url: row.apply_url || row.original_job_url || '',
      last_verified: row.last_verified_at || row.created_at,
    });
    if (jobs.length >= safePageSize) break;
  }

  // Spec Section 3 rule: ?page=2+ has self-canonical with ?page=N; page 1 has canonical without ?page
  const canonicalUrl = safePage > 1
    ? `https://lucohire.com${canonicalBasePath}?page=${safePage}`
    : `https://lucohire.com${canonicalBasePath}`;

  // Keep seo_landing_pages synced with real active count on live page visits (no mismatch between public & Admin Tab 4)
  if (options.canonicalBasePath && ['city', 'category', 'category_city', 'company'].includes(cleanType)) {
    pool.query(
      `UPDATE seo_landing_pages
       SET active_jobs_count = $1,
           status = CASE WHEN $1 >= 3 THEN 'LIVE' ELSE 'SKIPPED' END,
           in_sitemap = ($1 >= 3),
           last_recalculated_at = now()
       WHERE url_path = $2`,
      [totalCount, canonicalBasePath]
    ).catch(() => {});
  }

  return {
    type: cleanType,
    slug: cleanSlug,
    heading,
    subheading,
    metaTitle: metaTitle.slice(0, 75),
    metaDescription,
    canonicalUrl,
    indexable,
    companyInfo,
    totalCount,
    jobs,
    topCompanies: (topCompRes.rows || []).map((c) => ({
      name: c.name,
      slug: slugifyText(c.name, 60),
      count: c.cnt,
    })),
    averageSalary,
    nearbyCities: (nearbyCitiesRes.rows || []).map((nc) => ({
      citySlug: nc.city_slug,
      cityName: nc.city_name,
      urlPath: nc.url_path,
      count: nc.active_jobs_count,
    })),
    pagination: {
      page: safePage,
      pageSize: safePageSize,
      totalItems: totalCount,
      totalPages: Math.max(1, Math.ceil(totalCount / safePageSize)),
    },
  };
}

export async function refreshSitemapBoundaries(force = false) {
  if (_sitemapCache.boundariesInFlight) return _sitemapCache.boundariesInFlight;
  if (!force && _sitemapCache.boundaries.length > 0 && Date.now() - _sitemapCache.boundariesAt < SITEMAP_TTL_MS) {
    return _sitemapCache.boundaries;
  }

  _sitemapCache.boundariesInFlight = (async () => {
    try {
      const [boundsRes, dupRes] = await Promise.all([
        pool.query(
          `WITH dedup AS (
             SELECT id,
                    ROW_NUMBER() OVER (
                      PARTITION BY COALESCE(NULLIF(LOWER(TRIM(apply_url)), ''), id::text)
                      ORDER BY id DESC
                    ) AS rn
             FROM scraped_jobs
             WHERE ${SITEMAP_JOB_WHERE}
           ),
           numbered AS (
             SELECT id, ((ROW_NUMBER() OVER (ORDER BY id DESC) - 1) / $1)::int + 1 AS shard_num
             FROM dedup
             WHERE rn = 1
           )
           SELECT shard_num, MAX(id)::int AS max_id, MIN(id)::int AS min_id, COUNT(*)::int AS cnt
           FROM numbered
           GROUP BY shard_num
           ORDER BY shard_num ASC`,
          [SITEMAP_PAGE_SIZE]
        ),
        pool.query(
          `WITH dedup AS (
             SELECT id,
                    ROW_NUMBER() OVER (
                      PARTITION BY COALESCE(NULLIF(LOWER(TRIM(apply_url)), ''), id::text)
                      ORDER BY id DESC
                    ) AS rn
             FROM scraped_jobs
             WHERE ${SITEMAP_JOB_WHERE}
           )
           SELECT id::int AS id FROM dedup WHERE rn > 1`
        ),
      ]);
      const rows = boundsRes.rows;
      _sitemapCache.duplicateIds = (dupRes.rows || []).map((r) => Number(r.id)).filter(Number.isInteger);
      if (Array.isArray(rows) && rows.length > 0) {
        _sitemapCache.boundaries = rows;
        _sitemapCache.boundariesAt = Date.now();
        _sitemapCache.count = rows.reduce((sum, r) => sum + Number(r.cnt || 0), 0);
        _sitemapCache.countAt = Date.now();
      }
      return _sitemapCache.boundaries;
    } catch (err) {
      console.warn('[SEO] Sitemap boundaries refresh warning:', err.message);
      return _sitemapCache.boundaries;
    } finally {
      _sitemapCache.boundariesInFlight = null;
    }
  })();

  return _sitemapCache.boundariesInFlight;
}

async function getSitemapShardBoundaries() {
  if (_sitemapCache.boundaries.length > 0) {
    if (Date.now() - _sitemapCache.boundariesAt >= SITEMAP_TTL_MS) {
      refreshSitemapBoundaries(true).catch(() => {});
    }
    return _sitemapCache.boundaries;
  }
  return refreshSitemapBoundaries(true);
}

async function getActiveJobTotalCount() {
  if (_sitemapCache.count > 0 && Date.now() - _sitemapCache.countAt < SITEMAP_TTL_MS) {
    return _sitemapCache.count;
  }
  if (_sitemapCache.boundaries.length > 0) {
    refreshSitemapBoundaries(true).catch(() => {});
    return _sitemapCache.count;
  }
  try {
    const bounds = await refreshSitemapBoundaries(true);
    if (Array.isArray(bounds) && bounds.length > 0 && _sitemapCache.count > 0) {
      return _sitemapCache.count;
    }
    const { rows } = await pool.query(
      `SELECT COUNT(DISTINCT COALESCE(NULLIF(LOWER(TRIM(apply_url)), ''), id::text))::int AS cnt
       FROM scraped_jobs
       WHERE ${SITEMAP_JOB_WHERE}`
    );
    const cnt = Math.max(0, Number(rows[0]?.cnt || 0));
    _sitemapCache.count = cnt;
    _sitemapCache.countAt = Date.now();
    return cnt;
  } catch (err) {
    console.warn('[SEO] Sitemap count fallback:', err.message);
    return _sitemapCache.count || 0;
  }
}

export function robotsTxt(_req, res) {
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  return res.send(
    [
      'User-agent: *',
      'Allow: /',
      'Disallow: /admin',
      'Disallow: /api/',
      'Disallow: /search?',
      'Disallow: /*?sort=',
      'Disallow: /*?filter=',
      'Disallow: /dashboard',
      'Disallow: /profile',
      '',
      'Sitemap: https://lucohire.com/sitemap.xml',
    ].join('\n')
  );
}

export async function sitemapXml(_req, res) {
  const totalJobs = await getActiveJobTotalCount();
  const totalShards = Math.max(1, Math.ceil(totalJobs / SITEMAP_PAGE_SIZE));
  const todayIso = new Date().toISOString().slice(0, 10);

  const entries = [
    `<sitemap>\n    <loc>https://lucohire.com/sitemap-static.xml</loc>\n    <lastmod>${todayIso}</lastmod>\n  </sitemap>`,
    `<sitemap>\n    <loc>https://lucohire.com/sitemap-cities.xml</loc>\n    <lastmod>${todayIso}</lastmod>\n  </sitemap>`,
    `<sitemap>\n    <loc>https://lucohire.com/sitemap-guides.xml</loc>\n    <lastmod>${todayIso}</lastmod>\n  </sitemap>`,
  ];
  for (let shard = 1; shard <= totalShards; shard++) {
    entries.push(
      `<sitemap>\n    <loc>https://lucohire.com/sitemap-jobs-${shard}.xml</loc>\n    <lastmod>${todayIso}</lastmod>\n  </sitemap>`
    );
  }

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...entries.map((e) => `  ${e}`),
    '</sitemapindex>',
  ].join('\n');

  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  return res.send(xml);
}

export function sitemapStaticXml(_req, res) {
  const todayIso = new Date().toISOString().slice(0, 10);
  const urls = [
    { loc: 'https://lucohire.com/', lastmod: todayIso, changefreq: 'daily', priority: '1.0' },
    { loc: 'https://lucohire.com/jobs', lastmod: todayIso, changefreq: 'hourly', priority: '0.9' },
    { loc: 'https://lucohire.com/resume-check', lastmod: todayIso, changefreq: 'weekly', priority: '0.9' },
  ];
  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls.map(
      (u) =>
        `  <url>\n    <loc>${escapeXml(u.loc)}</loc>\n    <lastmod>${escapeXml(u.lastmod)}</lastmod>\n    <changefreq>${u.changefreq}</changefreq>\n    <priority>${u.priority}</priority>\n  </url>`
    ),
    '</urlset>',
  ].join('\n');

  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  return res.send(xml);
}

export async function sitemapCitiesXml(_req, res) {
  if (_sitemapCache.citiesXml && Date.now() - _sitemapCache.citiesAt < SITEMAP_TTL_MS) {
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    return res.send(_sitemapCache.citiesXml);
  }

  let { rows } = await pool
    .query(
      `SELECT url_path, last_recalculated_at
       FROM seo_landing_pages
       WHERE status = 'LIVE' AND in_sitemap = true AND active_jobs_count >= 3
       ORDER BY active_jobs_count DESC, id ASC`
    )
    .catch(() => ({ rows: [] }));

  if (!rows || rows.length === 0) {
    await recalculateSeoLandingPages().catch(() => {});
    const retry = await pool
      .query(
        `SELECT url_path, last_recalculated_at
         FROM seo_landing_pages
         WHERE status = 'LIVE' AND in_sitemap = true AND active_jobs_count >= 3
         ORDER BY active_jobs_count DESC, id ASC`
      )
      .catch(() => ({ rows: [] }));
    rows = retry.rows || [];
  }

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...rows.map((r) => {
      const loc = `https://lucohire.com${r.url_path}`;
      const lastmod = new Date(r.last_recalculated_at || Date.now()).toISOString().slice(0, 10);
      return `  <url>\n    <loc>${escapeXml(loc)}</loc>\n    <lastmod>${escapeXml(lastmod)}</lastmod>\n    <changefreq>daily</changefreq>\n    <priority>0.85</priority>\n  </url>`;
    }),
    '</urlset>',
  ].join('\n');

  _sitemapCache.citiesXml = xml;
  _sitemapCache.citiesAt = Date.now();

  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  return res.send(xml);
}

export async function sitemapCollectionsXml(_req, res) {
  if (_sitemapCache.collectionsXml && Date.now() - _sitemapCache.collectionsAt < SITEMAP_TTL_MS) {
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    return res.send(_sitemapCache.collectionsXml);
  }

  const todayIso = new Date().toISOString().slice(0, 10);
  let companySlugs = [];
  try {
    const { rows } = await pool.query(
      `SELECT name
       FROM scraped_companies
       WHERE COALESCE(active_jobs_count, 0) >= 5 AND COALESCE(is_scan_enabled, true) = true
       ORDER BY active_jobs_count DESC, id ASC
       LIMIT 200`
    );
    const seen = new Set();
    for (const r of rows || []) {
      const sl = slugifyText(r.name, 60);
      if (sl && !seen.has(sl)) {
        seen.add(sl);
        companySlugs.push(sl);
      }
    }
  } catch (err) {
    console.warn('[SEO] Collections company query fallback:', err.message);
  }

  const urls = [
    ...TOP_ROLES_COLLECTION.map((r) => ({ loc: `https://lucohire.com/jobs/role/${r}`, priority: '0.85' })),
    ...TOP_CITIES_COLLECTION.map((c) => ({ loc: `https://lucohire.com/jobs/city/${c}`, priority: '0.85' })),
    ...companySlugs.map((c) => ({ loc: `https://lucohire.com/company-${encodeURIComponent(c)}-jobs`, priority: '0.8' })),
  ];

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls.map(
      (u) =>
        `  <url>\n    <loc>${escapeXml(u.loc)}</loc>\n    <lastmod>${todayIso}</lastmod>\n    <changefreq>daily</changefreq>\n    <priority>${u.priority}</priority>\n  </url>`
    ),
    '</urlset>',
  ].join('\n');

  _sitemapCache.collectionsXml = xml;
  _sitemapCache.collectionsAt = Date.now();

  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  return res.send(xml);
}

export async function sitemapPriorityXml(_req, res) {
  if (_sitemapCache.priorityXml && Date.now() - _sitemapCache.priorityAt < SITEMAP_TTL_MS) {
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    return res.send(_sitemapCache.priorityXml);
  }

  let jobRows = [];
  try {
    const { rows } = await pool.query(
      `SELECT id, title, location, company_name, COALESCE(last_verified_at, created_at, now()) AS lastmod
       FROM scraped_jobs
       WHERE status = 'ACTIVE'
         AND is_published = true
         AND LENGTH(COALESCE(description, '')) >= 200
         AND ${SEO_QUALITY_TITLE_FILTER}
       ORDER BY
         CASE WHEN location ~* '(bangalore|bengaluru|mumbai|hyderabad|pune|delhi|gurugram|gurgaon|noida|chennai|kolkata|ahmedabad|jaipur|kochi|indore|chandigarh|india|remote)' THEN 0 ELSE 1 END,
         CASE WHEN salary IS NOT NULL AND salary <> '' THEN 0 ELSE 1 END,
         id DESC
       LIMIT 10000`
    );
    jobRows = rows || [];
  } catch (err) {
    console.warn('[SEO] Priority sitemap query error:', err.message);
  }

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...jobRows.map((r) => {
      const slug = buildJobSlug(r);
      const loc = `https://lucohire.com/jobs/${encodeURIComponent(slug)}`;
      const lastmod = new Date(r.lastmod || Date.now()).toISOString().slice(0, 10);
      return `  <url>\n    <loc>${escapeXml(loc)}</loc>\n    <lastmod>${escapeXml(lastmod)}</lastmod>\n    <changefreq>daily</changefreq>\n    <priority>0.95</priority>\n  </url>`;
    }),
    '</urlset>',
  ].join('\n');

  _sitemapCache.priorityXml = xml;
  _sitemapCache.priorityAt = Date.now();

  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  return res.send(xml);
}

function sendGzippedXml(req, res, gzBuffer, extraHeaders = {}) {
  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  res.setHeader('Vary', 'Accept-Encoding');
  for (const [k, v] of Object.entries(extraHeaders)) {
    res.setHeader(k, v);
  }
  if (/\bgzip\b/i.test(String(req.headers['accept-encoding'] || ''))) {
    res.setHeader('Content-Encoding', 'gzip');
    return res.send(gzBuffer);
  }
  return res.send(zlib.gunzipSync(gzBuffer));
}

export async function sitemapJobsShardXml(req, res) {
  const shardNum = parseInt(req.params.shard, 10);
  if (!Number.isInteger(shardNum) || shardNum < 1) {
    return res.status(404).type('text/plain').send('Sitemap shard not found');
  }

  const cacheKey = `jobs:${shardNum}`;
  const cached = _sitemapCache.shards.get(cacheKey);
  if (cached && cached.at > 0 && Date.now() - cached.at < SITEMAP_TTL_MS) {
    return sendGzippedXml(req, res, cached.gz);
  }

  let loader = _sitemapCache.shardInFlight.get(cacheKey);
  if (!loader) {
    loader = (async () => {
      try {
        let boundaries = _sitemapCache.boundaries.length > 0 ? _sitemapCache.boundaries : await getSitemapShardBoundaries();
        if (shardNum > 1 && boundaries.length > 0 && shardNum > boundaries.length) {
          return { outOfRange: true };
        }

        const bound = boundaries.find((b) => Number(b.shard_num) === shardNum) || null;
        const dupIds = Array.isArray(_sitemapCache.duplicateIds) ? _sitemapCache.duplicateIds : [];
        let querySql = '';
        let queryParams = [];

        if (shardNum === 1) {
          if (bound?.min_id) {
            queryParams = dupIds.length > 0 ? [bound.min_id, SITEMAP_PAGE_SIZE, dupIds] : [bound.min_id, SITEMAP_PAGE_SIZE];
            const dupSql = dupIds.length > 0 ? `AND NOT (id = ANY($3::int[]))` : '';
            querySql = `SELECT id, seo_slug, title, location, company_name, COALESCE(last_verified_at, created_at, now()) AS lastmod
                        FROM scraped_jobs
                        WHERE id >= $1 AND ${SITEMAP_JOB_WHERE} ${dupSql}
                        ORDER BY id DESC
                        LIMIT $2`;
          } else {
            queryParams = dupIds.length > 0 ? [SITEMAP_PAGE_SIZE, dupIds] : [SITEMAP_PAGE_SIZE];
            const dupSql = dupIds.length > 0 ? `AND NOT (id = ANY($2::int[]))` : '';
            querySql = `SELECT id, seo_slug, title, location, company_name, COALESCE(last_verified_at, created_at, now()) AS lastmod
                        FROM scraped_jobs
                        WHERE ${SITEMAP_JOB_WHERE} ${dupSql}
                        ORDER BY id DESC
                        LIMIT $1`;
          }
        } else if (bound?.min_id && bound?.max_id) {
          queryParams = dupIds.length > 0 ? [bound.min_id, bound.max_id, SITEMAP_PAGE_SIZE, dupIds] : [bound.min_id, bound.max_id, SITEMAP_PAGE_SIZE];
          const dupSql = dupIds.length > 0 ? `AND NOT (id = ANY($4::int[]))` : '';
          querySql = `SELECT id, seo_slug, title, location, company_name, COALESCE(last_verified_at, created_at, now()) AS lastmod
                      FROM scraped_jobs
                      WHERE id >= $1 AND id <= $2 AND ${SITEMAP_JOB_WHERE} ${dupSql}
                      ORDER BY id DESC
                      LIMIT $3`;
        } else {
          const offset = (shardNum - 1) * SITEMAP_PAGE_SIZE;
          queryParams = dupIds.length > 0 ? [SITEMAP_PAGE_SIZE, offset, dupIds] : [SITEMAP_PAGE_SIZE, offset];
          const dupSql = dupIds.length > 0 ? `AND NOT (id = ANY($3::int[]))` : '';
          querySql = `SELECT id, seo_slug, title, location, company_name, COALESCE(last_verified_at, created_at, now()) AS lastmod
                      FROM scraped_jobs
                      WHERE ${SITEMAP_JOB_WHERE} ${dupSql}
                      ORDER BY id DESC
                      LIMIT $1 OFFSET $2`;
        }

        const { rows } = await pool.query(querySql, queryParams);
        const jobRows = rows || [];

        if (jobRows.length === 0 && shardNum > 1) {
          return { outOfRange: true };
        }

        const xml = [
          '<?xml version="1.0" encoding="UTF-8"?>',
          '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
          ...jobRows.map((r) => {
            const slug = buildJobSlug(r);
            const loc = `https://lucohire.com/jobs/${encodeURIComponent(slug)}`;
            const lastmod = new Date(r.lastmod || Date.now()).toISOString().slice(0, 10);
            return `  <url>\n    <loc>${escapeXml(loc)}</loc>\n    <lastmod>${escapeXml(lastmod)}</lastmod>\n    <changefreq>daily</changefreq>\n    <priority>0.8</priority>\n  </url>`;
          }),
          '</urlset>',
        ].join('\n');

        const gz = zlib.gzipSync(xml, { level: 6 });
        if (_sitemapCache.shards.size >= MAX_CACHED_SHARDS) {
          const oldestKey = _sitemapCache.shards.keys().next().value;
          if (oldestKey) _sitemapCache.shards.delete(oldestKey);
        }
        _sitemapCache.shards.set(cacheKey, { gz, at: Date.now() });
        return { gz };
      } catch (err) {
        console.warn(`[SEO] Sitemap shard #${shardNum} query error:`, err.message);
        return { error: err };
      } finally {
        _sitemapCache.shardInFlight.delete(cacheKey);
      }
    })();
    _sitemapCache.shardInFlight.set(cacheKey, loader);
  }

  const result = await loader;
  if (result?.outOfRange) {
    return res.status(404).type('text/plain').send('Sitemap shard out of range');
  }
  if (result?.error) {
    if (cached?.gz) {
      return sendGzippedXml(req, res, cached.gz, { 'X-Sitemap-Stale': '1' });
    }
    res.setHeader('Retry-After', '30');
    return res.status(503).type('text/plain').send('Sitemap shard temporarily unavailable, please retry');
  }
  return sendGzippedXml(req, res, result.gz);
}

function buildCollection404SsrSnapshot(data) {
  const heading = escapeHtml(data?.heading || 'Jobs Page Not Found');
  const nearbyLinks = Array.isArray(data?.nearbyCities) ? data.nearbyCities.slice(0, 6) : [];
  return `
    <div class="app landing-desktop-app">
      ${buildSsrTopShellHtml()}
      <main id="luco-ssr-collection-404" class="jdp-page">
        <div class="jdp-container">
          <nav class="jdp-breadcrumb" aria-label="Breadcrumb">
            <a href="/">Home</a> &gt; <a href="/jobs">Jobs</a> &gt; <span style="color:#DC2626;font-weight:700;">404 Not Found</span>
          </nav>
          <section class="jdp-card" style="text-align:center;padding:44px 24px;">
            <div style="display:inline-flex;align-items:center;gap:6px;padding:4px 12px;border-radius:999px;background:#FEE2E2;color:#B91C1C;font-size:12px;font-weight:800;margin-bottom:12px;">HTTP 404 &bull; Page Not Found</div>
            <h1 class="jdp-title" style="margin-bottom:10px;">404 &mdash; No Active Jobs Found (${heading})</h1>
            <p style="margin:0 0 18px;font-size:14.5px;color:#4B5563;max-width:620px;margin-left:auto;margin-right:auto;line-height:1.6;">
              There are currently 0 active job openings matching this company, city, or category URL. Explore verified live openings across LucoHire below.
            </p>
            <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;">
              <a href="/jobs" class="jdp-btn-primary" style="text-decoration:none;">Browse Active Jobs</a>
              <a href="/resume-check" class="jdp-btn-outline" style="text-decoration:none;">Free ATS Resume Check</a>
            </div>
            ${nearbyLinks.length > 0 ? `<div style="margin-top:22px;padding-top:16px;border-top:1px solid #F3F4F6;display:flex;flex-wrap:wrap;gap:8px;justify-content:center;">${nearbyLinks.map((c) => `<a href="${escapeAttr(c.urlPath)}" class="jdp-btn-outline" style="padding:5px 11px;font-size:12px;text-decoration:none;">${escapeHtml(c.cityName)} (${Number(c.count || 0).toLocaleString('en-IN')})</a>`).join('')}</div>` : ''}
          </section>
        </div>
      </main>
    </div>
  `;
}

async function renderCollectionResult(res, data) {
  let ssrPathname = '';
  try {
    ssrPathname = new URL(data.canonicalUrl).pathname;
  } catch {}

  const isZeroJobs = Number(data.totalCount || 0) === 0;
  if (isZeroJobs) {
    const ssr404Snapshot = buildCollection404SsrSnapshot(data);
    const html404 = injectHeadSeo(getBaseHtml(), {
      title: '404 Page Not Found | LucoHire',
      description: 'No active jobs found for this page. Browse verified active openings on LucoHire.',
      canonicalUrl: 'https://lucohire.com/jobs',
      jsonLd: [],
      robotsMeta: 'noindex, nofollow',
      rootSnapshotHtml: ssr404Snapshot,
      ssrData: {
        kind: 'collection',
        pathname: ssrPathname,
        page: 1,
        notFound404: true,
        data: { ...data, totalCount: 0, jobs: [], notFound404: true },
      },
      stripProductSchema: true,
    });
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.status(404).send(html404);
  }

  const breadcrumbSchema = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://lucohire.com/' },
      { '@type': 'ListItem', position: 2, name: 'Jobs', item: 'https://lucohire.com/jobs' },
      { '@type': 'ListItem', position: 3, name: data.heading, item: data.canonicalUrl },
    ],
  };

  const itemListSchema = data.jobs.length > 0
    ? {
        '@context': 'https://schema.org',
        '@type': 'ItemList',
        itemListElement: data.jobs.slice(0, 10).map((j, idx) => ({
          '@type': 'ListItem',
          position: idx + 1,
          item: buildJobPostingSchema(j, `https://lucohire.com/jobs/${encodeURIComponent(j.slug)}`),
        })),
      }
    : null;

  const compactJobs = (data.jobs || []).map((j) => ({
    id: j.id,
    slug: j.slug,
    company_name: j.company_name,
    company: j.company_name,
    title: j.title,
    location: j.location,
    work_mode: j.work_mode,
    employment_type: j.employment_type,
    experience: j.experience,
    salary: j.salary,
    valid_through: j.valid_through,
    apply_url: j.apply_url,
    last_verified_at: j.last_verified_at,
    last_verified: j.last_verified,
    created_at: j.created_at,
    company_website: j.company_website,
  }));

  const ssrSnapshot = buildCollectionSsrSnapshot(data);
  const html = injectHeadSeo(getBaseHtml(), {
    title: data.metaTitle,
    description: data.metaDescription,
    canonicalUrl: data.canonicalUrl,
    jsonLd: [breadcrumbSchema, ...(itemListSchema ? [itemListSchema] : [])],
    robotsMeta: data.indexable === false ? 'noindex, follow' : '',
    rootSnapshotHtml: ssrSnapshot,
    ssrData: {
      kind: 'collection',
      pathname: ssrPathname,
      page: data.pagination?.page || 1,
      data: { ...data, jobs: compactJobs },
    },
    stripProductSchema: true,
  });

  if (data.indexable === false) {
    res.setHeader('X-Robots-Tag', 'noindex, follow');
  }
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  return res.send(html);
}

export function renderJobCollectionPage(type) {
  return async (req, res) => {
    const page = parseInt(req.query.page, 10) || 1;
    if (type === 'company') {
      const compSlug = slugifyText(req.params.slug || '', 60);
      if (compSlug) {
        const suffix = page > 1 ? `?page=${page}` : '';
        return res.redirect(301, `/company-${encodeURIComponent(compSlug)}-jobs${suffix}`);
      }
    }
    const data = await queryJobCollection(type, req.params.slug, page, 20);
    if (!data) {
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      return res.status(404).type('text/html').send('<h1>404 - Page Not Found</h1><p><a href="/jobs">Browse Active Jobs on LucoHire</a></p>');
    }
    return renderCollectionResult(res, data);
  };
}

export function renderCleanSeoLandingPage(pageType) {
  return async (req, res) => {
    const page = parseInt(req.query.page, 10) || 1;
    const city = slugifyText(req.params.city || '', 60);
    const category = slugifyText(req.params.category || '', 60);
    const company = slugifyText(req.params.company || '', 60);
    const cleanPath =
      pageType === 'city'
        ? `/jobs-in-${city}`
        : pageType === 'category_city'
          ? `/${category}-jobs-in-${city}`
          : pageType === 'company'
            ? `/company-${company}-jobs`
            : `/${category}-jobs`;
    const slug = pageType === 'city' ? city : pageType === 'category_city' ? `${category}-in-${city}` : pageType === 'company' ? company : category;

    const data = await queryJobCollection(pageType, slug, page, 20, {
      canonicalBasePath: cleanPath,
      citySlug: city,
    });
    if (!data) {
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      return res.status(404).type('text/html').send('<h1>404 - Page Not Found</h1><p><a href="/jobs">Browse Active Jobs on LucoHire</a></p>');
    }
    return renderCollectionResult(res, data);
  };
}

export async function renderJobsListPage(req, res) {
  const q = String(req.query?.q || '').trim().slice(0, 80);
  let jobs = [];
  try {
    const params = [];
    let searchSql = '';
    if (q) {
      params.push(`%${q}%`);
      searchSql = ` AND (j.title ILIKE $1 OR j.company_name ILIKE $1 OR j.location ILIKE $1 OR COALESCE(j.description, '') ILIKE $1)`;
    }
    const { rows } = await pool.query(
      `SELECT j.id, j.company_name, j.title, j.location, j.work_mode, j.employment_type,
              j.salary, j.experience, j.skills, j.description, j.last_verified_at, j.created_at,
              c.website AS company_website
       FROM scraped_jobs j
       LEFT JOIN scraped_companies c ON c.id = j.company_id
       WHERE j.status = 'ACTIVE' AND j.is_published = true AND ${SEO_QUALITY_TITLE_FILTER}${searchSql}
       ORDER BY j.last_verified_at DESC NULLS LAST, j.id DESC
       LIMIT 25`,
      params
    );
    jobs = rows || [];
  } catch (err) {
    console.warn('[SEO] /jobs query fallback:', err.message);
  }

  const breadcrumbSchema = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://lucohire.com/' },
      { '@type': 'ListItem', position: 2, name: 'Verified Jobs', item: 'https://lucohire.com/jobs' },
    ],
  };

  const itemListSchema =
    jobs.length > 0
      ? {
          '@context': 'https://schema.org',
          '@type': 'ItemList',
          itemListElement: jobs.slice(0, 10).map((j, idx) => ({
            '@type': 'ListItem',
            position: idx + 1,
            item: buildJobPostingSchema(j, `https://lucohire.com/jobs/${encodeURIComponent(buildJobSlug(j))}`),
          })),
        }
      : null;

  const pageTitle = q ? `${q} Jobs & AI Resume Match – LucoHire` : 'Verified Jobs & AI Resume Match – LucoHire';
  const pageDesc = q
    ? `Browse verified ${q} job openings across India and check your AI ATS resume match score before applying on LucoHire.`
    : 'Browse verified direct-company jobs and check your AI ATS resume match score before applying on LucoHire.';

  const jobListHtml = jobs
    .map((j) => {
      const slug = buildJobSlug(j);
      const city = escapeHtml(extractCleanCity(j.location, j.company_name) || j.location || 'India');
      return `<li><a href="/jobs/${escapeAttr(encodeURIComponent(slug))}">${escapeHtml(j.title)} at ${escapeHtml(j.company_name)}</a> — ${city} (${escapeHtml(j.work_mode || 'On-site')})</li>`;
    })
    .join('\n          ');

  const topCityLinks = [
    { slug: 'bangalore', label: 'Jobs in Bengaluru' },
    { slug: 'hyderabad', label: 'Jobs in Hyderabad' },
    { slug: 'mumbai', label: 'Jobs in Mumbai' },
    { slug: 'pune', label: 'Jobs in Pune' },
    { slug: 'delhi', label: 'Jobs in Delhi' },
    { slug: 'remote', label: 'Remote Jobs' },
  ];
  const topRoleLinks = [
    { slug: 'frontend-developer-in-bangalore', label: 'Frontend Developer Jobs in Bengaluru' },
    { slug: 'software-engineer-in-bangalore', label: 'Software Engineer Jobs in Bengaluru' },
    { slug: 'python-developer-in-bangalore', label: 'Python Developer Jobs in Bengaluru' },
    { slug: 'data-analyst-in-bangalore', label: 'Data Analyst Jobs in Bengaluru' },
  ];

  const rootSnapshotHtml = `
    <main id="luco-ssr-jobs-list">
      <nav aria-label="Breadcrumb">
        <a href="/">Home</a> &gt; <span>Verified Jobs</span>
      </nav>
      <header>
        <h1>${escapeHtml(q ? `${q} Jobs on LucoHire` : 'Verified Direct Company Jobs on LucoHire')}</h1>
        <p>${escapeHtml(pageDesc)}</p>
      </header>
      <section>
        <h2>Latest Verified Job Openings</h2>
        <ul>
          ${jobListHtml || '<li>Browse active direct employer openings on LucoHire.</li>'}
        </ul>
      </section>
      <section>
        <h2>Browse Jobs by City &amp; Role</h2>
        <ul>
          ${topCityLinks.map((c) => `<li><a href="/jobs/city/${c.slug}">${escapeHtml(c.label)}</a></li>`).join('\n          ')}
          ${topRoleLinks.map((r) => `<li><a href="/jobs/role/${r.slug}">${escapeHtml(r.label)}</a></li>`).join('\n          ')}
        </ul>
      </section>
    </main>
  `;

  const html = injectHeadSeo(getBaseHtml(), {
    title: pageTitle,
    description: pageDesc,
    canonicalUrl: 'https://lucohire.com/jobs',
    jsonLd: [breadcrumbSchema, ...(itemListSchema ? [itemListSchema] : [])],
    rootSnapshotHtml,
    stripProductSchema: true,
  });

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  return res.send(html);
}

export async function renderJobDetailPage(req, res) {
  const jobId = extractJobIdFromParam(req.params.id);
  if (!jobId || jobId <= 0) {
    return renderJobsListPage(req, res);
  }

  let job = null;
  let dbError = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const { rows } = await pool.query(
        `SELECT j.id, j.seo_slug, j.company_id, j.company_name, j.title, j.location, j.work_mode, j.employment_type,
                j.department, j.experience, j.salary, j.skills, j.description,
                j.status, j.is_published, j.valid_through,
                j.original_job_url, j.apply_url, j.external_job_id, j.ats_provider,
                j.last_verified_at, j.created_at,
                c.website AS company_website, c.career_url AS company_career_url
         FROM scraped_jobs j
         LEFT JOIN scraped_companies c ON c.id = j.company_id
         WHERE j.id = $1
         LIMIT 1`,
        [jobId]
      );
      job = rows[0] || null;
      dbError = null;
      break;
    } catch (err) {
      dbError = err;
      console.warn(`[SEO] /jobs/:id query error (attempt ${attempt + 1}):`, err.message);
      if (attempt === 0) await new Promise((r) => setTimeout(r, 250));
    }
  }

  if (dbError) {
    res.setHeader('Retry-After', '15');
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.status(503).send('<h1>Temporarily unavailable</h1><p>Please refresh in a moment.</p>');
  }

  const isExpiredByDate = job?.valid_through && new Date(job.valid_through).getTime() < Date.now();
  if (!job || job.status !== 'ACTIVE' || job.is_published !== true || isExpiredByDate) {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    let fallbackSimilar = [];
    try {
      const { rows: simRows } = await pool.query(
        `SELECT id, seo_slug, title, company_name, location
         FROM scraped_jobs
         WHERE status = 'ACTIVE' AND is_published = true AND ${SEO_QUALITY_TITLE_FILTER}
         ORDER BY id DESC
         LIMIT 6`
      );
      fallbackSimilar = simRows || [];
    } catch {}
    const closedSnapshot = `
      <main id="luco-ssr-job-closed">
        <h1>This Job Is No Longer Available (Ye job ab available nahi hai)</h1>
        <p>The employer has closed, expired, or removed this job listing from LucoHire. Explore similar active openings below.</p>
        <p><a href="/jobs">Browse Active Jobs on LucoHire</a></p>
        ${fallbackSimilar.length > 0 ? `<section><h2>Similar Active Jobs</h2><ul>${fallbackSimilar.map((s) => `<li><a href="/jobs/${escapeAttr(encodeURIComponent(buildJobSlug(s)))}">${escapeHtml(s.title)} at ${escapeHtml(s.company_name)}</a> — ${escapeHtml(extractCleanCity(s.location, s.company_name) || 'India')}</li>`).join('')}</ul></section>` : ''}
      </main>
    `;
    const notFoundHtml = injectHeadSeo(getBaseHtml(), {
      title: 'This Job Is No Longer Available | LucoHire',
      description: 'This job listing is closed or expired. Browse similar active jobs on LucoHire.',
      canonicalUrl: 'https://lucohire.com/jobs',
      robotsMeta: 'noindex, nofollow',
      rootSnapshotHtml: closedSnapshot,
      stripProductSchema: true,
    });
    return res.status(410).send(notFoundHtml);
  }

  // Consolidate true duplicate postings across subsidiaries/brands (exact same title + specific requisition URL)
  let siblingLocations = [];
  const origUrl = String(job.original_job_url || '').trim();
  const looksSpecificRequisitionUrl =
    Boolean(origUrl) &&
    (/[?&](?:id|job|jobId|req|requisition)=/i.test(origUrl) || /\/jobs?\/[^/?#]{3,}/i.test(origUrl));
  if (looksSpecificRequisitionUrl) {
    try {
      const { rows: rawSibs } = await pool.query(
        `SELECT id, seo_slug, title, location, company_name
         FROM scraped_jobs
         WHERE original_job_url = $1
           AND status = 'ACTIVE'
           AND is_published = true
         ORDER BY id ASC
         LIMIT 25`,
        [origUrl]
      );
      const normTitle = String(job.title || '').trim().toLowerCase();
      const sibs = (rawSibs || []).filter((s) => String(s.title || '').trim().toLowerCase() === normTitle);
      if (sibs.length > 1) {
        const canonicalSibling = sibs[0];
        if (canonicalSibling.id !== job.id) {
          return res.redirect(301, `/jobs/${encodeURIComponent(buildJobSlug(canonicalSibling))}`);
        }
        siblingLocations = sibs.map((s) => s.location).filter(Boolean);
      }
    } catch {}
  }

  // Persist immutable slug lazily if null
  const canonicalSlug = buildJobSlug(job);
  if (!job.seo_slug) {
    pool.query(`UPDATE scraped_jobs SET seo_slug = $1 WHERE id = $2 AND seo_slug IS NULL`, [canonicalSlug, job.id]).catch(() => {});
  }
  if (req.params.id !== canonicalSlug) {
    return res.redirect(301, `/jobs/${encodeURIComponent(canonicalSlug)}`);
  }

  job = await enrichJobIfNeeded(job, pool).catch(() => job);

  const uniqueBlocks = await getJobUniqueBlocks(job).catch(() => ({
    citySalary: { visible: false, sampleCount: 0 },
    topSkills: [],
    relatedJobs: [],
    liveLinks: {},
  }));

  const canonicalUrl = `https://lucohire.com/jobs/${encodeURIComponent(canonicalSlug)}`;
  const breadcrumbItems = [
    { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://lucohire.com/' },
    { '@type': 'ListItem', position: 2, name: 'Jobs', item: 'https://lucohire.com/jobs' },
  ];
  if (uniqueBlocks?.liveLinks?.cityUrl) {
    breadcrumbItems.push({
      '@type': 'ListItem',
      position: 3,
      name: `${uniqueBlocks.liveLinks.cityLabel} Jobs`,
      item: `https://lucohire.com${uniqueBlocks.liveLinks.cityUrl}`,
    });
    breadcrumbItems.push({ '@type': 'ListItem', position: 4, name: job.title || 'Job Opening', item: canonicalUrl });
  } else {
    breadcrumbItems.push({ '@type': 'ListItem', position: 3, name: job.title || 'Job Opening', item: canonicalUrl });
  }
  const breadcrumbSchema = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: breadcrumbItems,
  };

  const schema = buildJobPostingSchema(job, canonicalUrl, siblingLocations);
  const seoMeta = buildJobSeoMeta(job);
  const ssrSnapshot = buildJobSsrHtmlSnapshot(job, canonicalUrl, uniqueBlocks);

  const cleanSsrJob = {
    ...job,
    title: cleanJobTitleDisplay(job.title),
    company_name: cleanCompanyNameDisplay(job.company_name),
    company: cleanCompanyNameDisplay(job.company_name),
    description: cleanJobDescriptionText(job.description),
    slug: canonicalSlug,
  };
  const cleanRelated = (uniqueBlocks?.relatedJobs || []).map((r) => ({
    ...r,
    title: cleanJobTitleDisplay(r.title),
    company_name: cleanCompanyNameDisplay(r.company_name),
  }));

  const html = injectHeadSeo(getBaseHtml(), {
    title: seoMeta.title,
    description: seoMeta.description,
    canonicalUrl,
    jsonLd: [breadcrumbSchema, schema],
    rootSnapshotHtml: ssrSnapshot,
    ssrData: {
      kind: 'job',
      slug: canonicalSlug,
      job: cleanSsrJob,
      relatedJobs: cleanRelated,
      uniqueBlocks,
    },
    stripProductSchema: true,
  });

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  return res.send(html);
}

export function renderResumeCheckPage(_req, res) {
  const breadcrumbSchema = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://lucohire.com/' },
      { '@type': 'ListItem', position: 2, name: 'Free ATS Resume Check', item: 'https://lucohire.com/resume-check' },
    ],
  };

  const html = injectHeadSeo(getBaseHtml(), {
    title: 'Free AI ATS Resume Analyzer & Builder – LucoHire',
    description:
      'Upload your resume to get a free AI ATS score, 6-second recruiter verdict, missing JD keywords, and an ATS-optimized resume PDF.',
    canonicalUrl: 'https://lucohire.com/resume-check',
    jsonLd: breadcrumbSchema,
  });

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  return res.send(html);
}

/* ============================================================================
 * PHASE 4: ORIGINAL CONTENT GUIDES (Resume / Interview / Salary / Career)
 * ========================================================================== */

const VALID_CONTENT_TYPES = new Set([
  'resume_example',
  'interview_questions',
  'salary_guide',
  'career_guide',
]);

function guideAuthorName(page) {
  return String(page?.author_name || 'LucoHire Research Team').trim();
}

function getGuideDateMeta(page) {
  const pubRaw = page?.publishedDateIso || page?.created_at || page?.updated_at || '2026-11-30';
  const updRaw = page?.updatedDateIso || page?.updated_at || pubRaw;
  const pubDate = !Number.isNaN(Date.parse(pubRaw)) ? new Date(pubRaw) : new Date('2026-11-30T00:00:00Z');
  const updDate = !Number.isNaN(Date.parse(updRaw)) ? new Date(updRaw) : pubDate;
  const fmt = (d) => d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
  const pubIso = pubDate.toISOString().slice(0, 10);
  const updIso = updDate.toISOString().slice(0, 10);
  return {
    pubIso,
    updIso,
    pubDateTimeIso: `${pubIso}T09:00:00+05:30`,
    updDateTimeIso: `${updIso}T09:00:00+05:30`,
    pubDisplay: fmt(pubDate),
    updDisplay: fmt(updDate),
  };
}

function buildContentDetailSsrSnapshot(page) {
  const cj = page.content_json || {};
  const hub = page.hubMeta || CONTENT_HUB_META[page.page_type];
  const bullets = Array.isArray(cj.achievements)
    ? cj.achievements
    : Array.isArray(cj.questions)
      ? cj.questions.map((q) => `${q.q} — ${q.answer}`)
      : Array.isArray(cj.experienceBands)
        ? cj.experienceBands.map((b) => `${b.level}: ${b.range} (${b.focus})`)
        : Array.isArray(cj.steps)
          ? cj.steps.map((s) => `${s.heading}: ${s.detail}`)
          : [];
  const links = Array.isArray(cj.internalLinks) ? cj.internalLinks : [];
  const ds = cj.dataSource && typeof cj.dataSource === 'object' ? cj.dataSource : null;
  const hubTabs = [
    { type: 'resume_example', path: '/resume-examples', label: 'Resume Examples (50)' },
    { type: 'interview_questions', path: '/interview-questions', label: 'Interview Questions (50)' },
    { type: 'salary_guide', path: '/salary-guide', label: 'Salary Guides (30)' },
    { type: 'career_guide', path: '/career-guide', label: 'Career Guides (30)' },
  ];

  const authorName = guideAuthorName(page);
  const { pubIso, updIso, pubDisplay, updDisplay } = getGuideDateMeta(page);

  // Layout matches ContentGuidePage.tsx (.cg-wrap) geometry to eliminate CLS during React hydration
  return `
    <div style="max-width:1120px;margin:0 auto;padding:20px 16px 56px;font-family:Inter,system-ui,sans-serif;color:#0f172a;box-sizing:border-box">
      ${buildSsrTopShellHtml()}
      <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;margin-bottom:16px">
        <nav aria-label="Breadcrumb" style="display:flex;flex-wrap:wrap;align-items:center;gap:6px;font-size:13px;color:#64748b">
          <a href="/" style="color:#4a3ae0;font-weight:600;text-decoration:none">Home</a> <span>&rsaquo;</span>
          <a href="${escapeAttr(hub?.hubPath || '/jobs')}" style="color:#4a3ae0;font-weight:600;text-decoration:none">${escapeHtml(hub?.hubHeading || 'Guides')}</a> <span>&rsaquo;</span>
          <span>${escapeHtml(page.h1)}</span>
        </nav>
        <div style="display:flex;flex-wrap:wrap;gap:8px">
          ${hubTabs.map((t) => `<a href="${t.path}" style="display:inline-flex;align-items:center;padding:8px 14px;border-radius:999px;border:1px solid ${t.type === page.page_type ? '#4a3ae0' : '#e2e8f0'};background:${t.type === page.page_type ? '#4a3ae0' : '#ffffff'};color:${t.type === page.page_type ? '#ffffff' : '#334155'};font-size:13px;font-weight:700;text-decoration:none">${t.label}</a>`).join('')}
        </div>
      </div>
      <section style="background:linear-gradient(135deg,#ffffff 0%,#f5f3ff 100%);border:1px solid #e2e8f0;border-radius:18px;padding:26px;margin-bottom:22px">
        <span style="display:inline-flex;align-items:center;gap:6px;padding:4px 11px;border-radius:999px;background:#eef2ff;color:#4338ca;font-size:12px;font-weight:700;margin-bottom:10px">${escapeHtml(page.category_label || 'Career Guide')} &bull; ${Number(page.word_count || 0)} words &bull; Verified Original Guide</span>
        <h1 style="font-size:clamp(22px,3vw,31px);line-height:1.25;font-weight:800;margin:0 0 10px">${escapeHtml(page.h1)}</h1>
        <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;font-size:12.5px;color:#475569;font-weight:600;margin:0 0 12px">
          <span>Author: <strong style="color:#0f172a">${escapeHtml(authorName)}</strong></span>
          <span>&bull;</span>
          <span>Published: <time datetime="${escapeAttr(pubIso)}">${escapeHtml(pubDisplay)}</time></span>
          <span>&bull;</span>
          <span>Updated: <time datetime="${escapeAttr(updIso)}">${escapeHtml(updDisplay)}</time></span>
        </div>
        <p style="font-size:15.5px;line-height:1.65;color:#334155;margin:0;max-width:820px">${escapeHtml(cj.intro || page.meta_description)}</p>
        <div style="display:flex;flex-wrap:wrap;gap:10px;margin-top:16px">
          ${links[0] ? `<a href="${escapeAttr(links[0].href)}" style="display:inline-flex;align-items:center;padding:9px 16px;border-radius:10px;background:#4a3ae0;border:1px solid #4a3ae0;color:#fff;font-size:13.5px;font-weight:700;text-decoration:none">${escapeHtml(links[0].label)}</a>` : ''}
          <a href="/resume-check" style="display:inline-flex;align-items:center;padding:9px 16px;border-radius:10px;background:#fff;border:1px solid #cbd5e1;color:#1e293b;font-size:13.5px;font-weight:700;text-decoration:none">Check Your Resume ATS Score</a>
        </div>
      </section>
      ${ds ? `<section style="background:#f0fdf4;border:1px solid #86efac;border-radius:16px;padding:22px;margin-bottom:18px"><h2 style="font-size:18px;font-weight:800;margin:0 0 12px;color:#14532d">Verified Data Source &amp; Methodology (${escapeHtml(String(ds.benchmarkYear || 2026))})</h2><p style="margin:0 0 6px;font-size:13.5px;color:#1e293b"><strong>Primary Source:</strong> ${escapeHtml(ds.primarySource)} | <strong>Cross-Benchmarks:</strong> ${escapeHtml(ds.crossBenchmarks)}</p><p style="margin:0;font-size:13px;color:#334155"><strong>Last Updated:</strong> ${escapeHtml(ds.lastUpdatedDate || '30 Nov 2026')} &mdash; ${escapeHtml(ds.methodologyNote || '')}</p></section>` : ''}
      <article style="background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:22px;margin-bottom:18px">
        ${cj.sampleSummary ? `<p style="background:#f8fafc;border-left:4px solid #4f46e5;padding:12px 16px;border-radius:8px;color:#1e293b">${escapeHtml(cj.sampleSummary)}</p>` : ''}
        ${bullets.length > 0 ? `<ul style="line-height:1.7;color:#1e293b;padding-left:20px">${bullets.map((b) => `<li style="margin-bottom:8px">${escapeHtml(b)}</li>`).join('')}</ul>` : ''}
      </article>
      ${links.length > 0 ? `<section style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:14px;padding:18px"><h2 style="font-size:17px;margin:0 0 10px">Explore Related Guides &amp; Live Openings</h2><div style="display:flex;flex-wrap:wrap;gap:10px">${links.map((l) => `<a href="${escapeAttr(l.href)}" style="padding:8px 14px;border-radius:10px;background:#fff;border:1px solid #cbd5e1;color:#1d4ed8;text-decoration:none;font-weight:600;font-size:13px">${escapeHtml(l.label)}</a>`).join('')}</div></section>` : ''}
    </div>
  `;
}

export async function sitemapGuidesXml(_req, res) {
  const todayIso = new Date().toISOString().slice(0, 10);
  const rows = await getContentGuidesSitemapRows().catch(() => []);
  const hubPaths = ['/resume-examples', '/interview-questions', '/salary-guide', '/career-guide'];

  const urlNodes = [
    ...hubPaths.map(
      (hp) =>
        `  <url>\n    <loc>https://lucohire.com${hp}</loc>\n    <lastmod>${todayIso}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>0.8</priority>\n  </url>`
    ),
    ...rows.map((r) => {
      const mod = r.updated_at ? new Date(r.updated_at).toISOString().slice(0, 10) : todayIso;
      return `  <url>\n    <loc>https://lucohire.com${escapeXml(r.url_path)}</loc>\n    <lastmod>${mod}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>0.75</priority>\n  </url>`;
    }),
  ];

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urlNodes,
    '</urlset>',
  ].join('\n');

  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  return res.send(xml);
}

export async function apiListContentHub(req, res) {
  const pageType = String(req.params.type || '').trim();
  if (!VALID_CONTENT_TYPES.has(pageType)) {
    return res.status(404).json({ success: false, message: 'Invalid content hub type' });
  }
  const hub = await listPublishedContentHub(pageType);
  return res.json({ success: true, ...hub });
}

export async function apiGetContentGuide(req, res) {
  const pageType = String(req.params.type || '').trim();
  const slug = String(req.params.slug || '').trim().toLowerCase();
  if (!VALID_CONTENT_TYPES.has(pageType) || !slug) {
    return res.status(404).json({ success: false, message: 'Guide not found' });
  }
  const guide = await getPublishedContentPageByPath(pageType, slug);
  if (!guide) {
    return res.status(404).json({ success: false, message: 'Guide not found' });
  }
  return res.json({ success: true, guide });
}

export function renderContentHubPage(pageType) {
  return async (_req, res) => {
    const hub = await listPublishedContentHub(pageType).catch(() => null);
    if (!hub) return res.status(404).send('Not found');

    const { meta, canonicalUrl, items } = hub;
    const breadcrumbSchema = {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://lucohire.com/' },
        { '@type': 'ListItem', position: 2, name: meta.hubHeading, item: canonicalUrl },
      ],
    };
    const collectionSchema = {
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      name: meta.hubHeading,
      description: meta.hubSubheading,
      url: canonicalUrl,
    };

    const ssrSnapshot = `
      <div style="max-width:1080px;margin:0 auto;padding:20px 16px 48px;font-family:Inter,system-ui,sans-serif;color:#0f172a">
        ${buildSsrTopShellHtml()}
        <h1 style="font-size:28px;margin:16px 0 8px">${escapeHtml(meta.hubHeading)}</h1>
        <p style="font-size:16px;color:#475569;margin:0 0 20px">${escapeHtml(meta.hubSubheading)}</p>
        <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:14px">
          ${items
            .map(
              (item) =>
                `<a href="${escapeAttr(item.url_path)}" style="display:block;padding:16px;border:1px solid #e2e8f0;border-radius:12px;background:#fff;text-decoration:none;color:#0f172a"><strong style="display:block;font-size:15px;margin-bottom:6px">${escapeHtml(item.h1)}</strong><span style="font-size:13px;color:#64748b">${escapeHtml(item.category_label)} &bull; ${Number(item.word_count || 0)} words</span></a>`
            )
            .join('')}
        </div>
      </div>
    `;

    const html = injectHeadSeo(getBaseHtml(), {
      title: meta.hubTitle,
      description: meta.hubSubheading.slice(0, 155),
      canonicalUrl,
      jsonLd: [breadcrumbSchema, collectionSchema],
      rootSnapshotHtml: ssrSnapshot,
      ssrData: { kind: 'content_hub', pageType, hub },
      stripProductSchema: true,
    });

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.send(html);
  };
}

export function renderContentDetailPage(pageType) {
  return async (req, res) => {
    const slug = String(req.params.slug || '').trim().toLowerCase();
    const guide = await getPublishedContentPageByPath(pageType, slug).catch(() => null);
    if (!guide) {
      const baseHtml = getBaseHtml();
      const missingHtml = injectHeadSeo(baseHtml, {
        title: 'Guide Not Found | LucoHire',
        description: 'The requested career or resume guide could not be found.',
        canonicalUrl: `https://lucohire.com${CONTENT_HUB_META[pageType]?.hubPath || '/jobs'}`,
        robotsMeta: 'noindex, nofollow',
        stripProductSchema: true,
      });
      res.status(404).setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.send(missingHtml);
    }

    const hub = guide.hubMeta || CONTENT_HUB_META[pageType];
    const breadcrumbSchema = {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://lucohire.com/' },
        { '@type': 'ListItem', position: 2, name: hub.hubHeading, item: `https://lucohire.com${hub.hubPath}` },
        { '@type': 'ListItem', position: 3, name: guide.h1, item: guide.canonicalUrl },
      ],
    };

    const authorName = guideAuthorName(guide);
    const { pubDateTimeIso, updDateTimeIso } = getGuideDateMeta(guide);

    const articleSchema = {
      '@context': 'https://schema.org',
      '@type': 'Article',
      headline: guide.h1,
      description: guide.meta_description,
      image: [{ '@type': 'ImageObject', url: 'https://lucohire.com/logo.png', width: 512, height: 512 }],
      mainEntityOfPage: { '@type': 'WebPage', '@id': guide.canonicalUrl },
      author: { '@type': 'Organization', name: authorName, url: 'https://lucohire.com/' },
      publisher: {
        '@type': 'Organization',
        name: 'LucoHire',
        url: 'https://lucohire.com/',
        logo: { '@type': 'ImageObject', url: 'https://lucohire.com/logo.png', width: 512, height: 512 },
      },
      datePublished: pubDateTimeIso,
      dateModified: updDateTimeIso,
    };

    const jsonLd = [breadcrumbSchema, articleSchema];
    const faqSource = guide.content_json?.faqs || guide.content_json?.questions;
    if (Array.isArray(faqSource) && faqSource.length > 0) {
      jsonLd.push({
        '@context': 'https://schema.org',
        '@type': 'FAQPage',
        mainEntity: faqSource.map((f) => ({
          '@type': 'Question',
          name: f.q,
          acceptedAnswer: { '@type': 'Answer', text: f.a || f.answer || '' },
        })),
      });
    }

    const html = injectHeadSeo(getBaseHtml(), {
      title: guide.title,
      description: guide.meta_description,
      canonicalUrl: guide.canonicalUrl,
      jsonLd,
      extraHeadTags: [
        `    <meta name="author" content="${escapeAttr(authorName)}" />`,
        `    <meta property="article:author" content="${escapeAttr(authorName)}" />`,
        `    <meta property="article:published_time" content="${escapeAttr(pubDateTimeIso)}" />`,
        `    <meta property="article:modified_time" content="${escapeAttr(updDateTimeIso)}" />`,
      ],
      rootSnapshotHtml: buildContentDetailSsrSnapshot(guide),
      ssrData: { kind: 'content_detail', pageType, slug: guide.slug, guide },
      stripProductSchema: true,
    });

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.send(html);
  };
}
