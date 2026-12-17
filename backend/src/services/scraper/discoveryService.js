import * as cheerio from 'cheerio';
import { ComplianceService } from './complianceService.js';
import {
  lookupNseCompany,
  stripLegalSuffixes,
  isAutoGuessedDeadLegalDomain,
  resolveOfficialWebsiteViaWikidata,
  probeLiveDomainCandidates,
} from './nseDirectory.js';

export const DiscoveryService = {
  // Known 3rd party aggregators to strictly block from being scanned as direct companies
  AGGREGATOR_DOMAINS: [
    'indeed.com', 'naukri.com', 'linkedin.com', 'glassdoor.com', 'monster.com',
    'foundit.in', 'shine.com', 'simplyhired.com', 'ziprecruiter.com', 'dice.com',
    'timesjobs.com', 'freshersworld.com', 'upwork.com', 'fiverr.com', 'internshala.com',
    'instahyre.com', 'cutshort.io', 'freelancer.com', 'careerbuilder.com'
  ],

  /**
   * Checks if an input name, website, or URL belongs to a 3rd-party job portal.
   * Returns portal name if detected, or null if legitimate company.
   */
  isJobPortal(input = '') {
    if (!input) return null;
    const str = String(input).toLowerCase().trim();
    const portalPatterns = [
      { name: 'Naukri (naukri.com)', match: 'naukri' },
      { name: 'Indeed (indeed.com)', match: 'indeed' },
      { name: 'LinkedIn Jobs (linkedin.com)', match: 'linkedin' },
      { name: 'Glassdoor (glassdoor.com)', match: 'glassdoor' },
      { name: 'Monster / FoundIt (foundit.in)', match: 'foundit' },
      { name: 'Monster (monster.com)', match: 'monster' },
      { name: 'Shine (shine.com)', match: 'shine.com' },
      { name: 'ZipRecruiter (ziprecruiter.com)', match: 'ziprecruiter' },
      { name: 'SimplyHired (simplyhired.com)', match: 'simplyhired' },
      { name: 'Dice (dice.com)', match: 'dice.com' },
      { name: 'TimesJobs (timesjobs.com)', match: 'timesjobs' },
      { name: 'FreshersWorld (freshersworld.com)', match: 'freshersworld' },
      { name: 'Internshala (internshala.com)', match: 'internshala' },
      { name: 'Instahyre (instahyre.com)', match: 'instahyre' },
      { name: 'Cutshort (cutshort.io)', match: 'cutshort' },
      { name: 'CareerBuilder (careerbuilder.com)', match: 'careerbuilder' },
      { name: 'Upwork (upwork.com)', match: 'upwork' },
      { name: 'Fiverr (fiverr.com)', match: 'fiverr' },
      { name: 'Freelancer (freelancer.com)', match: 'freelancer' },
    ];

    for (const p of portalPatterns) {
      if (str.includes(p.match)) {
        return p.name;
      }
    }
    return null;
  },

  /**
   * Normalizes company name, website, and contact email from any combination of inputs.
   * If only email is provided (e.g. hr@accenture.com), extracts website and company name.
   * If only website is provided (e.g. accenture.com), extracts company name.
   * If only name is provided (e.g. Accenture), deduces domain and website.
   */
  normalizeCompanyInput({ name = '', website = '', email = '', contactEmail = '', careerUrl = '', symbol = '' } = {}) {
    let cleanName = (name || '').trim();
    let cleanWebsite = (website || '').trim();
    let cleanEmail = (email || contactEmail || '').trim().toLowerCase();
    let cleanCareerUrl = (careerUrl || '').trim();
    let domain = '';
    let websiteGuessed = false;

    // 0. If user typed an email or URL into the "Company Name" field, auto-parse it
    if (cleanName.includes('@') && !cleanName.includes(' ')) {
      if (!cleanEmail) cleanEmail = cleanName.toLowerCase();
      const emailPart = cleanName.split('@')[1] || '';
      const base = emailPart.split('.')[0] || cleanName.split('@')[0];
      cleanName = base.charAt(0).toUpperCase() + base.slice(1);
    } else if ((/^https?:\/\//i.test(cleanName) || /\.[a-z]{2,}(\/|$)/i.test(cleanName)) && !cleanName.includes(' ')) {
      try {
        const u = cleanName.startsWith('http') ? new URL(cleanName) : new URL(`https://${cleanName}`);
        if (!cleanWebsite) cleanWebsite = u.origin;
        if (!cleanCareerUrl && u.pathname && u.pathname !== '/') cleanCareerUrl = u.href;
        const hostBase = u.hostname.replace(/^(www|careers|jobs|apply|career)\./i, '').split('.')[0];
        cleanName = hostBase.charAt(0).toUpperCase() + hostBase.slice(1);
      } catch { }
    }

    // 0.5 Check NSE / verified enterprise registry before guessing domains from legal names
    const nseMatch = lookupNseCompany(cleanName, symbol);
    if (nseMatch) {
      if (!cleanWebsite || isAutoGuessedDeadLegalDomain(cleanWebsite, cleanName)) {
        cleanWebsite = nseMatch.website;
      }
      if (!cleanCareerUrl || isAutoGuessedDeadLegalDomain(cleanCareerUrl, cleanName)) {
        cleanCareerUrl = nseMatch.careerUrl || '';
      }
    }

    // 1. Try extracting domain from website or careerUrl
    const urlCandidate = cleanWebsite || cleanCareerUrl;
    if (urlCandidate) {
      try {
        const u = urlCandidate.startsWith('http') ? urlCandidate : `https://${urlCandidate}`;
        domain = new URL(u).hostname.toLowerCase().replace(/^www\./, '');
      } catch { }
    }

    // 2. If no domain from URL, extract from email
    if (!domain && cleanEmail && cleanEmail.includes('@')) {
      const emailDomain = cleanEmail.split('@')[1];
      if (emailDomain && !this.isIgnoredEmail(cleanEmail)) {
        domain = emailDomain.toLowerCase().replace(/^www\./, '');
      }
    }

    // 3. If no domain yet, strip corporate legal suffixes ("Limited", "Industries", etc.) before deducing fallback slug
    const stripped = stripLegalSuffixes(cleanName);
    if (!domain && stripped.primarySlug) {
      domain = `${stripped.primarySlug}.com`;
      websiteGuessed = true;
    }

    // 3.5 Resolve known parked/corporate domain aliases
    const DOMAIN_ALIASES = {
      'aptara.com': 'aptaracorp.com',
      'hcl.com': 'hcltech.com',
      'datadog.com': 'datadoghq.com',
      'jpmorgan.com': 'jpmorganchase.com',
      'tataconsultancyservices.com': 'tcs.com',
    };
    if (domain && DOMAIN_ALIASES[domain]) {
      const oldDomain = domain;
      domain = DOMAIN_ALIASES[domain];
      if (!cleanWebsite || cleanWebsite.includes(oldDomain)) {
        cleanWebsite = `https://www.${domain}`;
      }
      if (domain === 'aptaracorp.com' && (!cleanCareerUrl || cleanCareerUrl.includes('aptara.com'))) {
        cleanCareerUrl = `https://www.${domain}/careers/`;
      }
    }

    // Check if domain is a 3rd party aggregator
    const isAggregator = domain && this.AGGREGATOR_DOMAINS.some(aggr => domain.includes(aggr));
    if (isAggregator) {
      domain = stripped.primarySlug ? `${stripped.primarySlug}.com` : '';
      websiteGuessed = true;
    }

    // If company name was missing, derive from domain
    if (!cleanName && domain) {
      const base = domain.split('.')[0];
      cleanName = base.charAt(0).toUpperCase() + base.slice(1);
    }

    // Ensure website has valid protocol
    if (!cleanWebsite && domain) {
      cleanWebsite = `https://${domain}`;
    } else if (cleanWebsite && !/^https?:\/\//i.test(cleanWebsite)) {
      cleanWebsite = `https://${cleanWebsite}`;
    }

    return {
      name: cleanName || 'Unnamed Company',
      website: cleanWebsite,
      domain,
      contactEmail: cleanEmail,
      careerUrl: cleanCareerUrl,
      isAggregator,
      websiteGuessed,
      nseMatch,
      brandTokens: stripped.brandTokens,
    };
  },

  /**
   * Resolve a company's real official website & ATS portal:
   * 1) Verified NSE Directory match
   * 2) Existing non-fabricated URL
   * 3) Free Wikidata P856 Official Website API
   * 4) Multi-TLD live domain probe (.com, .co.in, .in) with stripped legal suffixes
   */
  async resolveRealWebsite(companyName = '', currentWebsite = '', symbol = '') {
    const nseEntry = lookupNseCompany(companyName, symbol);
    if (nseEntry) {
      return {
        website: nseEntry.website,
        careerUrl: nseEntry.careerUrl || '',
        ats: nseEntry.ats || '',
        atsToken: nseEntry.atsToken || '',
        brandAliases: nseEntry.aliases || [],
        verified: true,
        source: 'NSE_DIRECTORY',
      };
    }

    if (currentWebsite && !isAutoGuessedDeadLegalDomain(currentWebsite, companyName)) {
      const normUrl = this.normalizeWebsite(currentWebsite);
      if (normUrl) {
        return {
          website: normUrl,
          careerUrl: '',
          ats: '',
          atsToken: '',
          brandAliases: [],
          verified: true,
          source: 'EXISTING_URL',
        };
      }
    }

    // Query Wikidata P856 official website
    const wikiUrl = await resolveOfficialWebsiteViaWikidata(companyName, symbol);
    if (wikiUrl) {
      return {
        website: wikiUrl,
        careerUrl: '',
        ats: '',
        atsToken: '',
        brandAliases: [],
        verified: true,
        source: 'WIKIDATA_P856',
      };
    }

    // Probe live .com / .co.in / .in candidates
    const probedUrl = await probeLiveDomainCandidates(companyName, symbol);
    if (probedUrl) {
      return {
        website: probedUrl,
        careerUrl: '',
        ats: '',
        atsToken: '',
        brandAliases: [],
        verified: true,
        source: 'DOMAIN_PROBE',
      };
    }

    return {
      website: '',
      careerUrl: '',
      ats: '',
      atsToken: '',
      brandAliases: [],
      verified: false,
      source: 'UNRESOLVED',
    };
  },

  /**
   * Cleans and formats a domain or company website
   */
  normalizeWebsite(input) {
    if (!input) return '';
    let url = input.trim();
    if (!/^https?:\/\//i.test(url)) {
      url = 'https://' + url;
    }
    try {
      const parsed = new URL(url);
      return parsed.origin;
    } catch {
      return '';
    }
  },

  /**
   * Detects ATS provider from page HTML or URLs
   * Supports: Workday, Greenhouse, Lever, Ashby, SmartRecruiters, Workable, BambooHR, Recruitee
   */
  detectAts(html = '', url = '') {
    const combined = (url + ' ' + html);
    const combinedLower = combined.toLowerCase();

    // 0. Salesforce Careers Platform
    if (combinedLower.includes('salesforce.com/company/careers') || combinedLower.includes('careers.salesforce.com') || (url && url.includes('salesforce.com'))) {
      return { ats: 'Salesforce Careers', token: 'salesforce' };
    }

    // 0.05 IBM Global Careers Platform
    if (combinedLower.includes('ibm.com/careers') || (url && /\bibm\.com\b/i.test(url))) {
      return { ats: 'IBM Careers API', token: 'ibm' };
    }

    // 0.06 Capgemini JobStream Platform
    if (combinedLower.includes('cg-jobstream-api.azurewebsites.net') || (url && /\bcapgemini\.com\b/i.test(url))) {
      return { ats: 'Capgemini Careers', token: 'capgemini' };
    }

    // 0.07 Tata Group Global Careers
    if (combinedLower.includes('/bin/tata/jobpostings') || (url && /\btata\.com\b/i.test(url))) {
      return { ats: 'Tata Careers Portal', token: 'tata' };
    }

    // 0.08 Phenom People (Cisco careers.cisco.com, Disney join.disneycareers.com, Cognizant, Abbott, Booking, L'Oreal, Thermo Fisher, etc.)
    if (
      combinedLower.includes('phenompeople.com') ||
      combinedLower.includes('phapp.ddo') ||
      combinedLower.includes('careerconnectresources') ||
      (url && /careers\.cisco\.com|jobs\.cisco\.com|disneycareers\.com|join\.disneycareers\.com/i.test(url))
    ) {
      return { ats: 'Phenom People', token: 'phenom', phenomUrl: url };
    }

    // 0.085 Algolia InstantSearch Portals (BP careers.bp.com/listing, Deliveroo, Twitch, etc.)
    if (
      combinedLower.includes('algoliasearch') ||
      combinedLower.includes('algolia.net') ||
      combinedLower.includes('algoliaagent') ||
      (combinedLower.includes('instantsearch') && combinedLower.includes('algolia'))
    ) {
      return { ats: 'Algolia InstantSearch', token: 'algolia', algoliaUrl: url };
    }

    // 0.09 SAP SuccessFactors Recruiting Marketing (Wipro, Cipla, Sun Pharma, Birlasoft, Nestle, Colgate, Timken, etc.)
    if (
      combinedLower.includes('rmkcdn.successfactors.com') ||
      combinedLower.includes('sapsf.eu') ||
      combinedLower.includes('sapsf.com') ||
      combinedLower.includes('j2w.init') ||
      combinedLower.includes('jobtitle-link') ||
      (combinedLower.includes('data-row') && combinedLower.includes('paginationlabel')) ||
      combinedLower.includes('searchresultsunify') ||
      combinedLower.includes('/services/recruiting/v1/jobs') ||
      (url && /careers\.wipro\.com|careers\.cipla\.com|careers\.sunpharma\.com|jobs\.birlasoft\.com|jobdetails\.nestle\.com|jobs\.colgate\.com|careers\.timken\.com/i.test(url))
    ) {
      return { ats: 'SAP SuccessFactors', token: 'sapsf', sapsfUrl: url };
    }

    // 0.095 Zoho Recruit / PeopleStrong (Indian enterprise & mid-market ATS)
    if (combinedLower.includes('zohorecruit.com') || combinedLower.includes('zohorecruit.in') || combinedLower.includes('/recruit/v2/public/')) {
      return { ats: 'Zoho Recruit', token: 'zoho', careerUrl: url };
    }
    if (combinedLower.includes('peoplestrong.com')) {
      const psMatch = combined.match(/https?:\/\/[a-zA-Z0-9.-]*peoplestrong\.com[^\s"'<>]*/i);
      return { ats: 'PeopleStrong', token: 'peoplestrong', careerUrl: psMatch ? psMatch[0] : url };
    }

    // 0.1 Oracle Cloud HCM / Fusion Candidate Experience (Dell, Siemens, Marriott, FedEx, etc.)
    if (combinedLower.includes('candidateexperience') || combinedLower.includes('hcmui') || combinedLower.includes('hcmrestapi')) {
      const match = combined.match(/https?:\/\/[a-zA-Z0-9_.-]+\/hcmUI\/CandidateExperience\/[a-zA-Z0-9_/.\-%?&=#]*/i);
      return {
        ats: 'Oracle Cloud HCM',
        token: 'OracleHCM',
        oracleUrl: match ? match[0] : (url && url.includes('hcmUI') ? url : null)
      };
    }

    // 0.2 Eightfold AI (NVIDIA nvidia.eightfold.ai, HP apply.hp.com, Microsoft apply.careers.microsoft.com, Micron, Starbucks, etc.)
    if (
      combinedLower.includes('.eightfold.ai') ||
      combinedLower.includes('apply.hp.com') ||
      combinedLower.includes('apply.careers.microsoft.com') ||
      combinedLower.includes('/api/pcsx/') ||
      combinedLower.includes('_ef_group_id')
    ) {
      const efMatch = combined.match(/https?:\/\/([a-zA-Z0-9_-]+)\.eightfold\.ai(?:\/careers)?/i);
      const efUrl = efMatch ? efMatch[0] : (url && (url.includes('eightfold.ai') || url.includes('apply.')) ? url : null);
      return { ats: 'Eightfold AI', token: efMatch ? efMatch[1] : null, eightfoldUrl: efUrl || url };
    }

    // 1. Workday (Universal enterprise ATS)
    if (combinedLower.includes('myworkdayjobs.com')) {
      const wdMatch = combined.match(/https?:\/\/([a-zA-Z0-9_.-]+)\.myworkdayjobs\.com\/([a-zA-Z0-9_/%-]+)/i);
      if (wdMatch) {
        const fullWd = wdMatch[0].replace(/["';,].*$/, '').replace(/\/userHome.*$/, '');
        try {
          const u = new URL(fullWd);
          const host = u.hostname;
          const pathParts = u.pathname.split('/').filter(Boolean);
          const site = pathParts[0] || '';
          const tenant = host.split('.')[0];
          return {
            ats: 'Workday',
            token: site || tenant,
            workdayUrl: fullWd,
            host,
            tenant,
            site,
          };
        } catch { }
      }
      return { ats: 'Workday', token: null };
    }

    // 2. Greenhouse
    if (
      combinedLower.includes('boards.greenhouse.io') ||
      combinedLower.includes('job-boards.greenhouse.io') ||
      combinedLower.includes('job-boards.eu.greenhouse.io') ||
      combinedLower.includes('api.greenhouse.io') ||
      combinedLower.includes('grnh.se')
    ) {
      const match = url.match(/(?:boards|job-boards(?:\.eu)?)\.greenhouse\.io\/(?:embed\/job_board\?for=)?([^/?&#]+)/i) ||
        html.match(/(?:boards|job-boards(?:\.eu)?)\.greenhouse\.io\/(?:embed\/job_board\?for=)?([a-zA-Z0-9_-]+)/i) ||
        html.match(/grnh\.se\/([a-zA-Z0-9_-]+)/i);
      return { ats: 'Greenhouse', token: match ? match[1] : null };
    }

    // 3. Lever
    if (combinedLower.includes('jobs.lever.co') || combinedLower.includes('api.lever.co')) {
      const match = url.match(/jobs\.lever\.co\/([^/?&#]+)/i) ||
        html.match(/jobs\.lever\.co\/([a-zA-Z0-9_-]+)/i);
      return { ats: 'Lever', token: match ? match[1] : null };
    }

    // 4. Ashby
    if (combinedLower.includes('jobs.ashbyhq.com')) {
      const match = url.match(/jobs\.ashbyhq\.com\/([^/?&#]+)/i) ||
        html.match(/jobs\.ashbyhq\.com\/([a-zA-Z0-9_-]+)/i);
      return { ats: 'Ashby', token: match ? match[1] : null };
    }

    // 5. SmartRecruiters (Bosch, Swiggy, PhonePe, Skechers, Publicis, etc.)
    if (combinedLower.includes('smartrecruiters.com') || combinedLower.includes('smrtr.io')) {
      const match = url.match(/(?:careers\.)?smartrecruiters\.com\/([^/?&#]+)/i) ||
        html.match(/(?:careers\.)?smartrecruiters\.com\/([a-zA-Z0-9_-]+)/i);
      return { ats: 'SmartRecruiters', token: match ? match[1] : null };
    }

    // 5.5 Darwinbox (Top Indian enterprise ATS: Delhivery, Swiggy, Paytm, Kotak, Nykaa, BigBasket, etc.)
    if (combinedLower.includes('.darwinbox.in')) {
      const match = combined.match(/https?:\/\/([a-zA-Z0-9_-]+)\.darwinbox\.in/i);
      return { ats: 'Darwinbox', token: match ? match[1] : null, darwinboxUrl: match ? match[0] : url };
    }

    // 6. Workable
    if (combinedLower.includes('apply.workable.com')) {
      const match = url.match(/apply\.workable\.com\/([^/?&#]+)/i) ||
        html.match(/apply\.workable\.com\/([a-zA-Z0-9_-]+)/i);
      return { ats: 'Workable', token: match ? match[1] : null };
    }

    // 7. BambooHR
    if (combinedLower.includes('bamboohr.com')) {
      const match = url.match(/([a-zA-Z0-9_-]+)\.bamboohr\.com/i) ||
        html.match(/([a-zA-Z0-9_-]+)\.bamboohr\.com/i);
      return { ats: 'BambooHR', token: match ? match[1] : null };
    }

    // 8. Recruitee
    if (combinedLower.includes('recruitee.com')) {
      const match = url.match(/([a-zA-Z0-9_-]+)\.recruitee\.com/i) ||
        html.match(/([a-zA-Z0-9_-]+)\.recruitee\.com/i);
      return { ats: 'Recruitee', token: match ? match[1] : null };
    }

    // 9. iCIMS (AT&T, FedEx, Boeing, L'Oreal, Raytheon, Northrop Grumman, etc.)
    if (combinedLower.includes('icims.com') || combinedLower.includes('icims-jobs') || combinedLower.includes('icimscloud')) {
      const match = url.match(/([a-zA-Z0-9_-]+)\.icims\.com/i) ||
        html.match(/([a-zA-Z0-9_-]+)\.icims\.com/i) ||
        html.match(/iSiteID=([^&"' ]+)/i);
      return { ats: 'iCIMS', token: match ? match[1] : null, careerUrl: url };
    }

    // 10. Taleo / Oracle Recruiting Cloud (HP, Oracle, Toyota, Deutsche Bank, Nordstrom, Nissan)
    if (combinedLower.includes('taleo.net') || combinedLower.includes('oraclecloud.com/hcm') || combinedLower.includes('oracle recruiting')) {
      const match = url.match(/([a-zA-Z0-9_-]+)\.taleo\.net/i) ||
        html.match(/([a-zA-Z0-9_-]+)\.taleo\.net/i) ||
        html.match(/orgCode=([^&"' ]+)/i);
      return { ats: 'Taleo', token: match ? match[1] : null, careerUrl: url };
    }

    // 11. Brassring / Kenexa (GM, Lockheed Martin, P&G, Philips, government agencies)
    if (combinedLower.includes('brassring.com') || combinedLower.includes('kenexa.com') || combinedLower.includes('sjobs.brassring')) {
      const match = url.match(/([a-zA-Z0-9_-]+)\.brassring\.com/i) ||
        html.match(/([a-zA-Z0-9_-]+)\.brassring\.com/i);
      return { ats: 'Brassring', token: match ? match[1] : null, careerUrl: url };
    }

    // 12. Rippling ATS
    if (combinedLower.includes('ats.rippling.com') || combinedLower.includes('rippling.com')) {
      const match = url.match(/ats\.rippling\.com\/([^/?#]+)/i) ||
        html.match(/ats\.rippling\.com\/([a-zA-Z0-9_-]+)/i);
      return { ats: 'Rippling', token: match ? match[1] : null, careerUrl: url };
    }

    // 13. JazzHR
    if (combinedLower.includes('jazzhr.com') || combinedLower.includes('app.jazz.co') || combinedLower.includes('applytojob.com')) {
      const match = url.match(/([a-zA-Z0-9_-]+)\.applytojob\.com/i) ||
        html.match(/([a-zA-Z0-9_-]+)\.applytojob\.com/i);
      return { ats: 'JazzHR', token: match ? match[1] : null, careerUrl: url };
    }

    // 14. Comeet
    if (combinedLower.includes('comeet.co') || combinedLower.includes('comeet.com')) {
      const match = url.match(/comeet\.co\/jobs\/([^/?#]+)/i) ||
        html.match(/comeet\.co\/jobs\/([a-zA-Z0-9_-]+)/i);
      return { ats: 'Comeet', token: match ? match[1] : null, careerUrl: url };
    }

    // 15. Personio (European SaaS ATS — heavily used in Germany, Spain, UK)
    if (combinedLower.includes('personio.de') || combinedLower.includes('personio.com') || combinedLower.includes('jobs.personio')) {
      const match = url.match(/([a-zA-Z0-9_-]+)\.personio\.de/i) ||
        html.match(/([a-zA-Z0-9_-]+)\.personio\.de/i);
      return { ats: 'Personio', token: match ? match[1] : null, careerUrl: url };
    }

    // 16. Pinpoint
    if (combinedLower.includes('pinpointhq.com')) {
      const match = url.match(/([a-zA-Z0-9_-]+)\.pinpointhq\.com/i) ||
        html.match(/([a-zA-Z0-9_-]+)\.pinpointhq\.com/i);
      return { ats: 'Pinpoint', token: match ? match[1] : null, careerUrl: url };
    }

    // 17. Next.js / React SPA embedded career pages (Stripe, Airbnb, Notion, Figma, Vercel, Linear, etc.)
    if (html.includes('__NEXT_DATA__') || html.includes('__NUXT__') || html.includes('window.__PRELOADED_STATE__')) {
      return { ats: 'NextJS SPA', token: null, careerUrl: url };
    }

    return { ats: 'Custom website', token: null };
  },

  /**
   * Find Career Page by checking standard paths, robots.txt sitemaps, and homepage links
   */
  async findCareerPage(websiteUrl, companyName = '') {
    const origin = this.normalizeWebsite(websiteUrl);
    if (!origin) return null;

    let domain = '';
    try {
      domain = new URL(origin).hostname.replace(/^www\./, '');
    } catch { }

    // Step 1: Discovered Sitemaps from robots.txt
    let jobSitemap = '';
    let allSitemaps = [];
    if (domain) {
      try {
        allSitemaps = await ComplianceService.getRobotsSitemaps(domain);
        // Look specifically for job/career/jobpostings sitemaps
        for (const sm of allSitemaps) {
          const lower = sm.toLowerCase();
          if (lower.includes('job') || lower.includes('career') || lower.includes('opening')) {
            jobSitemap = sm;
            break;
          }
        }
      } catch { }
    }

    // Helper: scans any loaded HTML page for hiring / career links across header, footer, menus & ATS URLs
    const findHiringLinkInHtml = (htmlContent, baseUrl) => {
      const $ = cheerio.load(htmlContent);
      let found = null;

      $('a').each((_, el) => {
        const href = ($(el).attr('href') || '').trim();
        const text = $(el).text().toLowerCase().replace(/\s+/g, ' ').trim();
        const ariaLabel = ($(el).attr('aria-label') || '').toLowerCase();
        const titleAttr = ($(el).attr('title') || '').toLowerCase();
        const combinedLabels = `${text} ${ariaLabel} ${titleAttr}`;

        if (!href || href.startsWith('javascript:') || href.startsWith('#')) return;

        // Check 1: External ATS URLs (instant match regardless of anchor text)
        const isAtsUrl =
          href.includes('eightfold.ai') ||
          href.includes('apply.hp.com') ||
          href.includes('apply.careers.') ||
          href.includes('greenhouse.io') ||
          href.includes('lever.co') ||
          href.includes('myworkdayjobs.com') ||
          href.includes('ashbyhq.com') ||
          href.includes('smartrecruiters.com') ||
          href.includes('workable.com') ||
          href.includes('bamboohr.com') ||
          href.includes('recruitee.com') ||
          href.includes('candidateexperience') ||
          href.includes('hcmui') ||
          href.includes('phenompeople.com') ||
          href.includes('successfactors.com') ||
          href.includes('sapsf.') ||
          href.includes('darwinbox.in') ||
          href.includes('zohorecruit.') ||
          href.includes('peoplestrong.com') ||
          href.includes('kekahire.com') ||
          href.includes('ripplehire.com') ||
          href.includes('breezy.hr') ||
          href.includes('icims.com') ||
          href.includes('taleo.net') ||
          href.includes('brassring.com') ||
          href.includes('ats.rippling.com') ||
          href.includes('comeet.co') ||
          href.includes('personio.de') ||
          href.includes('pinpointhq.com') ||
          href.includes('applytojob.com');

        if (isAtsUrl) {
          found = href;
          return false;
        }

        // Check 2: Hiring / Career text triggers
        const textTriggers = [
          'career', 'careers',
          'job', 'jobs',
          'hiring', "we're hiring", 'we are hiring', 'now hiring',
          'work with us', 'work at', 'work for us',
          'join our team', 'join us',
          'open positions', 'openings', 'current openings',
          'opportunities', 'vacancies', 'positions',
          'explore roles', 'life at', 'talent'
        ];
        const hasTextTrigger = textTriggers.some(t => combinedLabels.includes(t));

        // Check 3: Hiring URL path triggers
        const hrefLower = href.toLowerCase();
        const hasHrefTrigger =
          hrefLower.includes('/career') ||
          hrefLower.includes('/job') ||
          hrefLower.includes('/join') ||
          hrefLower.includes('/hiring') ||
          hrefLower.includes('/opening') ||
          hrefLower.includes('/position') ||
          hrefLower.includes('/vacancy') ||
          hrefLower.includes('/opportunity');

        if (hasTextTrigger || hasHrefTrigger) {
          found = href;
          return false;
        }
      });

      if (found) {
        try {
          return new URL(found, baseUrl).href;
        } catch { }
      }
      return null;
    };

    // Step 1.5: Dedicated Career Subdomains Probe (e.g. jobs.nvidia.com, careers.adobe.com, jobs.apple.com)
    if (domain) {
      const subdomains = [
        `https://jobs.${domain}`,
        `https://careers.${domain}`,
      ];

      for (const subUrl of subdomains) {
        try {
          const subRes = await ComplianceService.safeFetch(subUrl, { method: 'GET', timeout: 8000 });
          if (subRes.ok) {
            const finalSubUrl = subRes.url || subUrl;
            const subHtml = await subRes.text();
            const atsInfo = this.detectAts(subHtml, finalSubUrl);

            if (atsInfo.ats !== 'Custom website' || atsInfo.workdayUrl) {
              return {
                careerUrl: atsInfo.workdayUrl || finalSubUrl,
                ats: atsInfo.ats,
                atsToken: atsInfo.token,
                atsData: atsInfo,
                jobSitemap,
                allSitemaps,
                html: subHtml,
              };
            }

            // Also check for ATS link on the subdomain page
            const subHiring = findHiringLinkInHtml(subHtml, finalSubUrl);
            if (subHiring) {
              const linkAts = this.detectAts(subHtml, subHiring);
              if (linkAts.ats !== 'Custom website' || linkAts.workdayUrl) {
                return {
                  careerUrl: linkAts.workdayUrl || subHiring,
                  ats: linkAts.ats,
                  atsToken: linkAts.token,
                  atsData: linkAts,
                  jobSitemap,
                  allSitemaps,
                  html: subHtml,
                };
              }
            }
          }
        } catch { }
      }
    }

    // Step 2: Check common career & hiring paths directly
    const commonPaths = [
      '/careers/jobsearch',
      '/careers/jobs/joblisting',
      '/careers/jobs',
      '/company/careers/jobs',
      '/careers/search',
      '/job-list',
      '/careers',
      '/career.html',
      '/careers.html',
      '/jobs',
      '/job-search',
      '/join-us',
      '/join',
      '/hiring',
      '/we-are-hiring',
      '/work-with-us',
      '/openings',
      '/positions',
      '/opportunities',
      '/vacancies',
      '/about/careers',
      '/about-us/careers',
      '/company/careers',
    ];

    for (const path of commonPaths) {
      try {
        const testUrl = `${origin}${path}`;
        const res = await ComplianceService.safeFetch(testUrl, { method: 'GET', timeout: 8000 });
        if (res.ok) {
          const finalUrl = res.url || testUrl;
          const html = await res.text();
          let atsInfo = this.detectAts(html, finalUrl);

          // If not detected directly on this page, look for deep links (e.g. jobs.nvidia.com on nvidia.com/careers)
          if (atsInfo.ats === 'Custom website' && !atsInfo.workdayUrl) {
            const deepLink = findHiringLinkInHtml(html, finalUrl);
            if (deepLink && deepLink !== finalUrl) {
              try {
                const deepRes = await ComplianceService.safeFetch(deepLink, { method: 'GET', timeout: 8000 });
                if (deepRes.ok) {
                  const deepHtml = await deepRes.text();
                  const deepAts = this.detectAts(deepHtml, deepRes.url || deepLink);
                  if (deepAts.ats !== 'Custom website' || deepAts.workdayUrl) {
                    atsInfo = deepAts;
                    return {
                      careerUrl: atsInfo.workdayUrl || deepRes.url || deepLink,
                      ats: atsInfo.ats,
                      atsToken: atsInfo.token,
                      atsData: atsInfo,
                      jobSitemap,
                      allSitemaps,
                      html: deepHtml,
                    };
                  }
                }
              } catch { }
            }
          }

          let targetCareerUrl = finalUrl;
          if (atsInfo.workdayUrl) {
            targetCareerUrl = atsInfo.workdayUrl;
          }

          return {
            careerUrl: targetCareerUrl,
            ats: atsInfo.ats,
            atsToken: atsInfo.token,
            atsData: atsInfo,
            jobSitemap,
            allSitemaps,
            html,
          };
        }
      } catch { }
    }

    // Step 3: Inspect homepage for career links anywhere (navigation, footer, submenus, buttons)
    try {
      const homeRes = await ComplianceService.safeFetch(origin, { timeout: 8000 });
      if (homeRes.ok) {
        const homeHtml = await homeRes.text();
        const discoveredUrl = findHiringLinkInHtml(homeHtml, origin);

        if (discoveredUrl) {
          const atsInfo = this.detectAts(homeHtml, discoveredUrl);
          return {
            careerUrl: atsInfo.workdayUrl || discoveredUrl,
            ats: atsInfo.ats,
            atsToken: atsInfo.token,
            atsData: atsInfo,
            jobSitemap,
            allSitemaps,
            html: homeHtml,
          };
        }

        // Step 4: If not directly on homepage, check company secondary pages (About, Company, Team)
        const secondaryPages = ['/about', '/about-us', '/company', '/team'];
        for (const sub of secondaryPages) {
          try {
            const subRes = await ComplianceService.safeFetch(`${origin}${sub}`, { timeout: 6000 });
            if (subRes.ok) {
              const subHtml = await subRes.text();
              const subDiscovered = findHiringLinkInHtml(subHtml, `${origin}${sub}`);
              if (subDiscovered) {
                const subAts = this.detectAts(subHtml, subDiscovered);
                return {
                  careerUrl: subAts.workdayUrl || subDiscovered,
                  ats: subAts.ats,
                  atsToken: subAts.token,
                  atsData: subAts,
                  jobSitemap,
                  allSitemaps,
                  html: subHtml,
                };
              }
            }
          } catch { }
        }
      }
    } catch { }

    return {
      careerUrl: origin,
      ats: 'Custom website',
      atsToken: null,
      atsData: null,
      jobSitemap,
      allSitemaps,
      html: '',
    };
  },

  /**
   * Extracts public contact email from HTML
   * Scans mailto links and regex matches for info@, careers@, hr@, etc.
   */
  extractContactEmail(html = '') {
    if (!html) return '';

    // 1. Check mailto: links first (highest confidence)
    const mailtoMatches = html.match(/mailto:([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/i);
    if (mailtoMatches && mailtoMatches[1]) {
      const email = mailtoMatches[1].toLowerCase().trim();
      if (!this.isIgnoredEmail(email)) return email;
    }

    // 2. Scan text for public emails
    const emailRegex = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b/g;
    const matches = html.match(emailRegex) || [];

    // Prefer hiring/contact prefixes
    const preferred = matches.find(e => /^(careers|jobs|recruitment|talent|hr|contact|info|hello|team)@/i.test(e));
    if (preferred && !this.isIgnoredEmail(preferred)) {
      return preferred.toLowerCase();
    }

    for (const email of matches) {
      if (!this.isIgnoredEmail(email)) {
        return email.toLowerCase();
      }
    }
    return '';
  },

  isIgnoredEmail(email) {
    if (!email) return true;
    const e = email.toLowerCase();
    return (
      e.includes('example.com') ||
      e.includes('domain.com') ||
      e.includes('email.com') ||
      e.includes('wixpress.com') ||
      e.includes('sentry.io') ||
      e.includes('eightfold.ai') ||
      e.includes('vs-errors') ||
      e.startsWith('accommodation') ||
      e.startsWith('accessibility') ||
      e.endsWith('.png') ||
      e.endsWith('.jpg') ||
      e.endsWith('.svg')
    );
  }
};
