import * as cheerio from 'cheerio';
import { cleanText, normalizeCompanyName, normalizeDomain, toOriginWebsite, isThirdPartyPortalDomain } from './normalizers.js';

export const KNOWN_GOVT_ORGS = [
  { name: 'Union Public Service Commission (UPSC)', website: 'https://upsc.gov.in', pattern: /\bUPSC\b/i },
  { name: 'Staff Selection Commission (SSC)', website: 'https://ssc.gov.in', pattern: /\bSSC\b/i },
  { name: 'Institute of Banking Personnel Selection (IBPS)', website: 'https://ibps.in', pattern: /\bIBPS\b/i },
  { name: 'State Bank of India (SBI)', website: 'https://sbi.co.in', pattern: /\bSBI\b/i },
  { name: 'Reserve Bank of India (RBI)', website: 'https://rbi.org.in', pattern: /\bRBI\b/i },
  { name: 'NABARD', website: 'https://nabard.org', pattern: /\bNABARD\b/i },
  { name: 'Railway Recruitment Board (RRB)', website: 'https://indianrailways.gov.in', pattern: /\b(RRB|Railway|Railways|RRC|RPF)\b/i },
  { name: 'DRDO', website: 'https://drdo.gov.in', pattern: /\bDRDO\b/i },
  { name: 'ISRO', website: 'https://isro.gov.in', pattern: /\bISRO\b/i },
  { name: 'BARC', website: 'https://barc.gov.in', pattern: /\bBARC\b/i },
  { name: 'BHEL', website: 'https://bhel.com', pattern: /\bBHEL\b/i },
  { name: 'NTPC Limited', website: 'https://ntpc.co.in', pattern: /\bNTPC\b/i },
  { name: 'ONGC', website: 'https://ongcindia.com', pattern: /\bONGC\b/i },
  { name: 'GAIL (India) Limited', website: 'https://gailonline.com', pattern: /\bGAIL\b/i },
  { name: 'Indian Oil Corporation (IOCL)', website: 'https://iocl.com', pattern: /\b(IOCL|Indian Oil)\b/i },
  { name: 'NHPC Limited', website: 'https://nhpcindia.com', pattern: /\bNHPC\b/i },
  { name: 'Bharat Electronics Limited (BEL)', website: 'https://bel-india.in', pattern: /\bBEL\b/i },
  { name: 'Hindustan Aeronautics Limited (HAL)', website: 'https://hal-india.co.in', pattern: /\bHAL\b/i },
  { name: 'Steel Authority of India (SAIL)', website: 'https://sail.co.in', pattern: /\bSAIL\b/i },
  { name: 'Bihar Public Service Commission (BPSC)', website: 'https://bpsc.bih.nic.in', pattern: /\bBPSC\b/i },
  { name: 'Uttar Pradesh Public Service Commission (UPPSC)', website: 'https://uppsc.up.nic.in', pattern: /\bUPPSC\b/i },
  { name: 'UP Subordinate Services Selection Commission (UPSSSC)', website: 'https://upsssc.gov.in', pattern: /\bUPSSSC\b/i },
  { name: 'Madhya Pradesh Public Service Commission (MPPSC)', website: 'https://mppsc.mp.gov.in', pattern: /\bMPPSC\b/i },
  { name: 'Rajasthan Public Service Commission (RPSC)', website: 'https://rpsc.rajasthan.gov.in', pattern: /\bRPSC\b/i },
  { name: 'Haryana Public Service Commission (HPSC)', website: 'https://hpsc.gov.in', pattern: /\bHPSC\b/i },
  { name: 'Haryana Staff Selection Commission (HSSC)', website: 'https://hssc.gov.in', pattern: /\bHSSC\b/i },
  { name: 'Uttarakhand Public Service Commission (UKPSC)', website: 'https://psc.uk.gov.in', pattern: /\bUKPSC\b/i },
  { name: 'Jharkhand Public Service Commission (JPSC)', website: 'https://jpsc.gov.in', pattern: /\bJPSC\b/i },
  { name: 'West Bengal Public Service Commission (WBPSC)', website: 'https://psc.wb.gov.in', pattern: /\bWBPSC\b/i },
  { name: 'Tamil Nadu Public Service Commission (TNPSC)', website: 'https://tnpsc.gov.in', pattern: /\bTNPSC\b/i },
  { name: 'Karnataka Public Service Commission (KPSC)', website: 'https://kpsc.kar.nic.in', pattern: /\bKPSC\b/i },
  { name: 'Maharashtra Public Service Commission (MPSC)', website: 'https://mpsc.gov.in', pattern: /\bMPSC\b/i },
  { name: 'Gujarat Public Service Commission (GPSC)', website: 'https://gpsc.gujarat.gov.in', pattern: /\bGPSC\b/i },
  { name: 'Odisha Public Service Commission (OPSC)', website: 'https://opsc.gov.in', pattern: /\bOPSC\b/i },
  { name: 'Chhattisgarh Public Service Commission (CGPSC)', website: 'https://psc.cg.gov.in', pattern: /\bCGPSC\b/i },
  { name: 'Andhra Pradesh Public Service Commission (APPSC)', website: 'https://psc.ap.gov.in', pattern: /\bAPPSC\b/i },
  { name: 'Telangana Public Service Commission (TGPSC)', website: 'https://tspsc.gov.in', pattern: /\b(TSPSC|TGPSC)\b/i },
  { name: 'Delhi Subordinate Services Selection Board (DSSSB)', website: 'https://dsssb.delhi.gov.in', pattern: /\bDSSSB\b/i },
  { name: 'Kendriya Vidyalaya Sangathan (KVS)', website: 'https://kvsangathan.nic.in', pattern: /\bKVS\b/i },
  { name: 'Navodaya Vidyalaya Samiti (NVS)', website: 'https://navodaya.gov.in', pattern: /\bNVS\b/i },
  { name: 'NCERT', website: 'https://ncert.nic.in', pattern: /\bNCERT\b/i },
  { name: 'National Testing Agency (NTA)', website: 'https://nta.ac.in', pattern: /\bNTA\b/i },
  { name: 'AIIMS', website: 'https://aiimsexams.ac.in', pattern: /\bAIIMS\b/i },
  { name: 'ESIC', website: 'https://esic.gov.in', pattern: /\bESIC\b/i },
  { name: 'EPFO', website: 'https://epfindia.gov.in', pattern: /\bEPFO\b/i },
  { name: 'Life Insurance Corporation (LIC)', website: 'https://licindia.in', pattern: /\bLIC\b/i },
  { name: 'New India Assurance (NIACL)', website: 'https://newindia.co.in', pattern: /\bNIACL\b/i },
  { name: 'Food Corporation of India (FCI)', website: 'https://fci.gov.in', pattern: /\bFCI\b/i },
  { name: 'Indian Army', website: 'https://joinindianarmy.nic.in', pattern: /\b(Indian Army|Join Indian Army|Agniveer Army)\b/i },
  { name: 'Indian Navy', website: 'https://joinindiannavy.gov.in', pattern: /\b(Indian Navy|Join Indian Navy)\b/i },
  { name: 'Indian Air Force', website: 'https://indianairforce.nic.in', pattern: /\b(Indian Air ?Force|IAF|Airforce)\b/i },
  { name: 'Indian Coast Guard', website: 'https://joinindiancoastguard.cdac.in', pattern: /\bCoast Guard\b/i },
  { name: 'Border Security Force (BSF)', website: 'https://rectt.bsf.gov.in', pattern: /\bBSF\b/i },
  { name: 'CRPF', website: 'https://crpf.gov.in', pattern: /\bCRPF\b/i },
  { name: 'CISF', website: 'https://cisfrectt.cisf.gov.in', pattern: /\bCISF\b/i },
  { name: 'ITBP', website: 'https://recruitment.itbpolice.nic.in', pattern: /\bITBP\b/i },
  { name: 'Sashastra Seema Bal (SSB)', website: 'https://ssbrectt.gov.in', pattern: /\bSSB\b/i },
  { name: 'UP Police Recruitment Board (UPPRPB)', website: 'https://uppbpb.gov.in', pattern: /\b(UP Police|UPPBPB)\b/i },
  { name: 'Bihar Police (CSBC / BPSSC)', website: 'https://csbc.bih.nic.in', pattern: /\b(Bihar Police|CSBC|BPSSC)\b/i },
  { name: 'Delhi Police', website: 'https://delhipolice.gov.in', pattern: /\bDelhi Police\b/i },
  { name: 'Rajasthan Police', website: 'https://police.rajasthan.gov.in', pattern: /\bRajasthan Police\b/i },
  { name: 'India Post (GDS)', website: 'https://indiapostgdsonline.gov.in', pattern: /\b(India Post|GDS)\b/i },
  { name: 'Airports Authority of India (AAI)', website: 'https://aai.aero', pattern: /\bAAI\b/i },
  { name: 'Delhi Metro Rail Corporation (DMRC)', website: 'https://delhimetrorail.com', pattern: /\bDMRC\b/i },
  { name: 'National Informatics Centre (NIC)', website: 'https://nic.in', pattern: /\bNIC\b/i },
  { name: 'C-DAC', website: 'https://cdac.in', pattern: /\bC-?DAC\b/i },
  { name: 'Punjab National Bank (PNB)', website: 'https://pnbindia.in', pattern: /\bPNB\b/i },
  { name: 'Bank of Baroda', website: 'https://bankofbaroda.in', pattern: /\bBank of Baroda\b/i },
  { name: 'Bank of Maharashtra', website: 'https://bankofmaharashtra.in', pattern: /\b(Bank of Maharashtra|Bank of Maharashra)\b/i },
  { name: 'Canara Bank', website: 'https://canarabank.com', pattern: /\bCanara Bank\b/i },
  { name: 'Intelligence Bureau (IB)', website: 'https://mha.gov.in', pattern: /\b(IB ACIO|IB JIO|Intelligence Bureau)\b/i },
  { name: 'BPSC / Bihar Vidhan Sabha', website: 'https://vidhansabha.bih.nic.in', pattern: /\bBihar Vidhan Sabha\b/i },
  { name: 'UPPCL / UP Power Corporation', website: 'https://uppcl.org', pattern: /\bUPPCL\b/i },
  { name: 'IIIT', website: 'https://iiit.ac.in', pattern: /\bIIIT\b/i },
  { name: 'IIT', website: 'https://iitm.ac.in', pattern: /\bIIT\b/i },
  { name: 'NIT', website: 'https://nitt.edu', pattern: /\bNIT\b/i },
];

export const KNOWN_BRAND_WEBSITES = [
  { pattern: /\bAmazon\s+AWS\b/i, website: 'https://aws.amazon.com' },
  { pattern: /\bAmazon\s+Alexa\b/i, website: 'https://www.amazon.com' },
  { pattern: /\bJio\s*Hotstar\b/i, website: 'https://www.hotstar.com' },
  { pattern: /\bUrban\s+Company\b/i, website: 'https://www.urbancompany.com' },
  { pattern: /\bKPMG\b/i, website: 'https://kpmg.com' },
  { pattern: /\bTech\s+Mahindra\b/i, website: 'https://www.techmahindra.com' },
  { pattern: /\bSiemens\b/i, website: 'https://www.siemens.com' },
  { pattern: /\bMcAfee\b/i, website: 'https://www.mcafee.com' },
  { pattern: /\bMonster\s+India\b/i, website: 'https://www.foundit.in' },
  { pattern: /\bSodexo\s+India\b/i, website: 'https://in.sodexo.com' },
  { pattern: /\bTELUS\s+Digital\b/i, website: 'https://www.telusdigital.com' },
  { pattern: /\b(?:The\s+)?Nielsen\s+Company\b/i, website: 'https://www.nielsen.com' },
  { pattern: /\bCIEL\s+HR\b/i, website: 'https://www.cielhr.com' },
  { pattern: /\bVXI\s+Global\b/i, website: 'https://www.vxi.com' },
  { pattern: /\bCRH\s+Medical\b/i, website: 'https://www.crhmedical.com' },
  { pattern: /\bCUNY\b/i, website: 'https://www.cuny.edu' },
  { pattern: /\bFortune\s+Brands\b/i, website: 'https://www.fbin.com' },
  { pattern: /\bCoder\s+Technologies\b/i, website: 'https://coder.com' },
  { pattern: /\bAconex\b/i, website: 'https://www.oracle.com' },
  { pattern: /\bVeralto\b/i, website: 'https://www.veralto.com' },
  { pattern: /\bFresenius\s+Medical\s+Care\b/i, website: 'https://www.freseniusmedicalcare.com' },
  { pattern: /\bAccelya\b/i, website: 'https://www.accelya.com' },
  { pattern: /\bSaks\s+OFF\s+5th\b/i, website: 'https://www.saksoff5th.com' },
  { pattern: /\bAmerican\s+Management\s+Association\b/i, website: 'https://www.amanet.org' },
  { pattern: /^quinto$/i, website: 'https://quintoltd.com' },
];

const PARKING_HOST_PATTERNS = [
  'sedo.com',
  'dan.com',
  'afternic.com',
  'hugedomains.com',
  'godaddy.com',
  'bodis.com',
  'parkingcrew.net',
  'sav.com',
  'atom.com',
  'squadhelp.com',
  'buy.domains',
  'undeveloped.com',
  'spaceship.com',
  'namecheap.com',
  'register.com',
  'networksolutions.com',
];

const MISMATCH_CC_TLDS = new Set(['ng', 'mx', 'my', 'br', 'ru', 'cn', 'jp', 'kr', 'pl', 'tr', 'vn', 'id', 'th', 'ro', 'cz']);

const PARKED_PAGE_PHRASES = [
  'domain is for sale',
  'buy this domain',
  'this domain may be for sale',
  'parked free',
  'parked domain',
  'hostinger dns',
  'inquire about this domain',
  'domain expired',
  'account suspended',
  'this page does not exist',
  'page not found',
  '404 not found',
  'welcome to nginx',
  'apache2 ubuntu default',
  'index of /',
  'coming soon',
  'website is parked',
];

const NON_BRAND_STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'india', 'indian', 'pvt', 'private', 'ltd', 'limited',
  'llp', 'inc', 'corp', 'corporation', 'llc', 'company', 'group', 'global', 'services',
  'service', 'solutions', 'solution', 'technologies', 'technology', 'tech', 'consulting',
  'consultancy', 'enterprises', 'enterprise', 'ventures', 'partners', 'capital',
  'academy', 'education', 'edtech', 'infotech', 'systems', 'system', 'software',
  'digital', 'international', 'south', 'asia', 'trial', 'campus', 'part',
]);

const GENERIC_SINGLE_WORDS = new Set([
  'sl', 'works', 'forte', 'quo', 'zip', 'chaitan', 'eagle', 'horizon', 'alpha', 'delta',
]);

const websiteCache = new Map();

export function extractKnownGovtOrgsFromLinks(anchorTexts = []) {
  const matchedMap = new Map();
  for (const raw of anchorTexts) {
    const text = cleanText(raw, 200);
    if (!text || text.length < 4) continue;
    for (const org of KNOWN_GOVT_ORGS) {
      if (org.pattern.test(text) && !matchedMap.has(org.name)) {
        matchedMap.set(org.name, {
          company_name: org.name,
          website: org.website,
          city: 'India',
          category: 'Govt',
        });
      }
    }
  }
  return Array.from(matchedMap.values());
}

function tokenOverlapScore(a, b) {
  const tokensA = new Set(a.split(/\s+/).filter((t) => t.length >= 2));
  const tokensB = new Set(b.split(/\s+/).filter((t) => t.length >= 2));
  if (tokensA.size === 0 || tokensB.size === 0) return 0;
  let shared = 0;
  for (const t of tokensA) {
    if (tokensB.has(t)) shared++;
  }
  return shared / Math.max(tokensA.size, tokensB.size);
}

function stripCompanyQueryNoise(name) {
  return cleanText(name, 160)
    .replace(/_/g, ' ')
    .replace(/,\s*Part of\b.*$/gi, ' ')
    .replace(/\([^)]{1,10}\)/g, ' ')
    .replace(/\bjob\s*board\b/gi, ' ')
    .replace(/[-–|]\s*(?:trial|south\s*asia|english|india|remote|global|careers?|jobs?)\b.*$/gi, ' ')
    .replace(/\b(?:allegis|campus|p1d3|trial)\b/gi, ' ')
    .replace(/\b20[12]\d\b/g, ' ')
    .replace(
      /\b(?:pvt|private|ltd|limited|llp|inc|corp|corporation|llc|co\.?|india|technologies|technology|solutions|services|edtech|infotech)\b\.?/gi,
      ' '
    )
    .replace(/^(?:the)\s+/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function hasMismatchCcTld(domain) {
  const parts = String(domain || '').toLowerCase().split('.');
  const tld = parts[parts.length - 1] || '';
  return MISMATCH_CC_TLDS.has(tld);
}

function isParkingHost(domain) {
  const host = normalizeDomain(domain);
  if (!host) return true;
  return PARKING_HOST_PATTERNS.some((p) => host === p || host.endsWith(`.${p}`));
}

function getDistinctiveTokens(cleanName) {
  const cleaned = stripCompanyQueryNoise(cleanName)
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, ' ')
    .trim();
  const tokens = cleaned.split(/\s+/).filter((t) => t.length >= 3 && !NON_BRAND_STOPWORDS.has(t));
  if (tokens.length > 0) return tokens;
  return cleaned.split(/\s+/).filter((t) => t.length >= 3);
}

/**
 * Probes a candidate domain over HTTP(S) and enforces a 4-part verification gate:
 * status/HTML check, parking-host check, parked/404 phrase check, and brand-token verification.
 */
async function probeAndVerifyDomain(candidateDomain, companyName) {
  const host = normalizeDomain(candidateDomain);
  if (!host || isThirdPartyPortalDomain(host) || isParkingHost(host)) return '';

  const targetUrl = `https://${host}`;
  try {
    const res = await fetch(targetUrl, {
      redirect: 'follow',
      signal: AbortSignal.timeout(4500),
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml',
      },
    });
    if (!res.ok || res.status >= 400) return '';

    const contentType = String(res.headers.get('content-type') || '').toLowerCase();
    if (!contentType.includes('text/html') && !contentType.includes('application/xhtml')) return '';

    const finalOrigin = toOriginWebsite(res.url || targetUrl);
    const finalHost = normalizeDomain(finalOrigin);
    if (!finalHost || isThirdPartyPortalDomain(finalHost) || isParkingHost(finalHost)) return '';

    // Read up to 65KB cleanly
    const rawText = (await res.text()).slice(0, 65536);
    const lowerHtml = rawText.toLowerCase();

    for (const phrase of PARKED_PAGE_PHRASES) {
      if (lowerHtml.includes(phrase)) return '';
    }

    const $ = cheerio.load(rawText);
    const titleText = cleanText($('title').first().text(), 220);
    const ogSite = cleanText($('meta[property="og:site_name"]').attr('content') || '', 200);
    const ogTitle = cleanText($('meta[property="og:title"]').attr('content') || '', 200);
    const metaDesc = cleanText($('meta[name="description"]').attr('content') || '', 320);
    const h1Text = cleanText($('h1').first().text(), 220);

    const brandSurface = `${titleText} ${ogSite} ${ogTitle} ${metaDesc} ${h1Text}`.toLowerCase();
    const tokens = getDistinctiveTokens(companyName);
    const compactInput = cleanText(companyName, 160)
      .replace(/\b(?:pvt|private|ltd|limited|llp|inc|corp|corporation|llc)\b\.?/gi, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '');
    const domainBase = host.split('.')[0] || '';

    const tokenMatched = tokens.some((tok) => brandSurface.includes(tok));
    const compactMetaMatch = compactInput.length >= 6 && brandSurface.replace(/[^a-z0-9]+/g, '').includes(compactInput);

    if (tokenMatched || compactMetaMatch) {
      return finalOrigin;
    }

    // JS/Wix shells (e.g. empty <title> SSR shell) allowed ONLY on exact long multi-word domain match
    if (compactInput.length >= 14 && domainBase === compactInput && rawText.length > 2000) {
      return finalOrigin;
    }

    return '';
  } catch {
    return '';
  }
}

async function queryClearbitForName(queryText, baseNorm) {
  const q = cleanText(queryText, 120);
  if (!q || q.length < 2) return '';
  const queryUrl = `https://autocomplete.clearbit.com/v1/companies/suggest?query=${encodeURIComponent(q)}`;
  const res = await fetch(queryUrl, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(4000),
  });
  if (!res.ok) return '';
  const suggestions = await res.json().catch(() => []);
  if (!Array.isArray(suggestions) || suggestions.length === 0) return '';

  const strippedNorm = normalizeCompanyName(q);
  const wordCount = strippedNorm.split(/\s+/).filter(Boolean).length;

  for (const item of suggestions) {
    const sugName = normalizeCompanyName(item?.name || '');
    const dom = normalizeDomain(item?.domain || '');
    if (!sugName || !dom || isThirdPartyPortalDomain(dom) || isParkingHost(dom)) continue;

    const compactSug = sugName.replace(/\s+/g, '');
    const compactInput = strippedNorm.replace(/\s+/g, '');
    const isExact =
      sugName === baseNorm ||
      sugName === strippedNorm ||
      compactSug === baseNorm.replace(/\s+/g, '') ||
      compactSug === compactInput;
    const overlap = Math.max(tokenOverlapScore(baseNorm, sugName), tokenOverlapScore(strippedNorm, sugName));

    if (hasMismatchCcTld(dom) && !(isExact && wordCount >= 2)) {
      continue;
    }

    if (isExact || overlap >= 0.75) {
      return `https://${dom}`;
    }
  }
  return '';
}

async function queryWikidataOfficialWebsite(companyName, baseNorm) {
  const q = stripCompanyQueryNoise(companyName) || cleanText(companyName, 120);
  if (!q || q.length < 3) return '';
  const strippedNorm = normalizeCompanyName(q);

  try {
    const searchUrl = `https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${encodeURIComponent(
      q
    )}&language=en&format=json&limit=3`;
    const searchRes = await fetch(searchUrl, {
      headers: {
        'User-Agent': 'LucoHireV2Bot/1.0 (https://lucohire.com)',
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(4500),
    });
    if (!searchRes.ok) return '';
    const searchData = await searchRes.json().catch(() => null);
    const results = Array.isArray(searchData?.search) ? searchData.search : [];
    if (results.length === 0) return '';

    const skipDescRe = /\b(human|person|actor|actress|singer|politician|author|film|movie|song|album|book|village|municipality|commune|town|city|river|fictional)\b/i;
    const goodEntityIds = [];
    for (const item of results) {
      const labelNorm = normalizeCompanyName(item?.label || '');
      const desc = String(item?.description || '');
      if (!labelNorm || skipDescRe.test(desc)) continue;
      const overlap = Math.max(tokenOverlapScore(baseNorm, labelNorm), tokenOverlapScore(strippedNorm, labelNorm));
      const isExact = labelNorm === baseNorm || labelNorm === strippedNorm;
      if (isExact || overlap >= 0.75) {
        goodEntityIds.push(item.id);
      }
    }
    if (goodEntityIds.length === 0) return '';

    const entUrl = `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${encodeURIComponent(
      goodEntityIds.join('|')
    )}&props=claims&format=json`;
    const entRes = await fetch(entUrl, {
      headers: {
        'User-Agent': 'LucoHireV2Bot/1.0 (https://lucohire.com)',
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(4500),
    });
    if (!entRes.ok) return '';
    const entData = await entRes.json().catch(() => null);
    const entities = entData?.entities || {};

    for (const eid of goodEntityIds) {
      const p856 = entities[eid]?.claims?.P856;
      if (!Array.isArray(p856) || p856.length === 0) continue;
      const rawUrl = p856[0]?.mainsnak?.datavalue?.value;
      if (!rawUrl || isThirdPartyPortalDomain(rawUrl)) continue;
      const origin = toOriginWebsite(rawUrl);
      if (origin && !isParkingHost(origin)) {
        return origin;
      }
    }
  } catch {
    return '';
  }
  return '';
}

function buildDomainCandidates(companyName) {
  const withoutLegal = cleanText(companyName, 140)
    .replace(/_/g, ' ')
    .replace(/,\s*Part of\b.*$/gi, '')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[-–|]\s*(?:trial|south\s*asia|india|remote|global)\b.*$/gi, '')
    .replace(/\b(?:pvt|private|ltd|limited|llp|inc|corp|corporation|llc)\b\.?/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const words = withoutLegal.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 1) {
    const single = words[0].replace(/[^a-z0-9]/g, '');
    if (single.length < 5 || GENERIC_SINGLE_WORDS.has(single)) return [];
  }

  const fullCompact = withoutLegal.toLowerCase().replace(/[^a-z0-9]+/g, '');
  const coreCompact = stripCompanyQueryNoise(companyName)
    .toLowerCase()
    .replace(/\b(?:education|edtech|infotech|consulting|consultancy|ventures|enterprises|group|capital|studio|partners|services|solutions)\b/gi, '')
    .replace(/[^a-z0-9]+/g, '');

  const candidates = [];
  const seen = new Set();
  const pushTlds = (slug) => {
    if (!slug || slug.length < 4 || slug.length > 36) return;
    for (const tld of ['.com', '.in', '.co.in', '.ai', '.io']) {
      const dom = `${slug}${tld}`;
      if (!seen.has(dom)) {
        seen.add(dom);
        candidates.push(dom);
      }
    }
  };

  pushTlds(fullCompact);
  if (coreCompact && coreCompact !== fullCompact && coreCompact.length >= 6) {
    pushTlds(coreCompact);
    const indiaDom = `${coreCompact}india.com`;
    if (!seen.has(indiaDom)) {
      seen.add(indiaDom);
      candidates.push(indiaDom);
    }
  }

  return candidates.slice(0, 10);
}

async function probeOfficialDomain(companyName) {
  const candidates = buildDomainCandidates(companyName);
  if (candidates.length === 0) return '';

  for (let i = 0; i < candidates.length; i += 4) {
    const chunk = candidates.slice(i, i + 4);
    const results = await Promise.all(chunk.map((dom) => probeAndVerifyDomain(dom, companyName)));
    const hit = results.find(Boolean);
    if (hit) return hit;
  }
  return '';
}

/**
 * Resolves an official, verified company website using 4 compliant tiers:
 * Tier 0 (Domain-in-Name), Tier 1 (Govt/Brand + Clearbit), Tier 2 (Wikidata P856), Tier 3 (Verified Domain Probe).
 */
export async function resolveCompanyWebsite(companyName) {
  const cleanName = cleanText(companyName, 160);
  const normInput = normalizeCompanyName(cleanName);
  if (!cleanName || !normInput || normInput.length < 2) return '';

  if (websiteCache.has(normInput)) {
    return websiteCache.get(normInput);
  }

  // Tier 0: Direct domain embedded in company name (e.g., Fractal.ai, Techery.io, eternal.ag)
  const domMatch = cleanName.match(/\b([a-z0-9][a-z0-9-]{1,32}\.(?:com|in|co\.in|io|ai|ag|org|net|tech|dev))\b/i);
  if (domMatch && !isThirdPartyPortalDomain(domMatch[1])) {
    const verifiedDirect = await probeAndVerifyDomain(domMatch[1], cleanName);
    if (verifiedDirect) {
      websiteCache.set(normInput, verifiedDirect);
      return verifiedDirect;
    }
  }

  // Tier 1a: Known Indian Govt / PSU directory
  for (const org of KNOWN_GOVT_ORGS) {
    if (org.pattern.test(cleanName)) {
      websiteCache.set(normInput, org.website);
      return org.website;
    }
  }

  // Tier 1b: Known verified global/Indian brand aliases (normalize underscores first so _Allegis/_P1D3 match cleanly)
  const brandSearchName = cleanName.replace(/_/g, ' ');
  for (const brand of KNOWN_BRAND_WEBSITES) {
    if (brand.pattern.test(brandSearchName)) {
      websiteCache.set(normInput, brand.website);
      return brand.website;
    }
  }

  let bestWebsite = '';
  try {
    // Tier 1c: Clearbit company autocomplete
    bestWebsite = await queryClearbitForName(cleanName, normInput);
    if (!bestWebsite) {
      const stripped = stripCompanyQueryNoise(cleanName);
      if (stripped && stripped.toLowerCase() !== cleanName.toLowerCase()) {
        bestWebsite = await queryClearbitForName(stripped, normInput);
      }
    }

    // Tier 2: Wikidata P856 Official Website
    if (!bestWebsite) {
      bestWebsite = await queryWikidataOfficialWebsite(cleanName, normInput);
    }

    // Tier 3: Live verified domain probing with 4-part brand/HTML gate
    if (!bestWebsite) {
      bestWebsite = await probeOfficialDomain(cleanName);
    }
  } catch {
    // Graceful empty fallback if external lookup fails
  }

  websiteCache.set(normInput, bestWebsite || '');
  return bestWebsite || '';
}
