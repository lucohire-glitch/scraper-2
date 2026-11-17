/**
 * Smart Search Engine: Typo-Tolerance, Levenshtein Distance, Fast Auto-Suggestions, and Keyword Expansion
 */
import { pool } from '../config/db.js';

// Common typographical errors mapping to canonical job terms
export const TYPO_DICTIONARY = {
  // Finance & Accounting
  'acountant': 'accountant',
  'accontant': 'accountant',
  'accuntant': 'accountant',
  'acount': 'account',
  'acounting': 'accounting',
  'accouting': 'accounting',
  'acounts': 'accounts',
  'finace': 'finance',
  'fincance': 'finance',
  'finacial': 'financial',
  'auditer': 'auditor',
  'taly': 'tally',
  'boking': 'bookkeeping',

  // Tech & Engineering
  'pyton': 'python',
  'pythn': 'python',
  'pyhton': 'python',
  'develepor': 'developer',
  'devloper': 'developer',
  'devlopr': 'developer',
  'develeoper': 'developer',
  'dveloper': 'developer',
  'softwer': 'software',
  'sofware': 'software',
  'sofftware': 'software',
  'enginer': 'engineer',
  'engnr': 'engineer',
  'engeneer': 'engineer',
  'frentend': 'frontend',
  'fontend': 'frontend',
  'front-end': 'frontend',
  'frntend': 'frontend',
  'bckend': 'backend',
  'back-end': 'backend',
  'fullstck': 'full stack',
  'fulstack': 'full stack',
  'fullstak': 'full stack',
  'reactjs': 'react',
  'reect': 'react',
  'javascrip': 'javascript',
  'javscript': 'javascript',
  'type-script': 'typescript',
  'typscript': 'typescript',
  'artifitial': 'artificial intelligence',
  'machne': 'machine learning',
  'machin': 'machine learning',
  'kuberntes': 'kubernetes',
  'kubernates': 'kubernetes',
  'k8s': 'kubernetes',
  'docer': 'docker',
  'dockr': 'docker',
  'datbase': 'database',
  'databse': 'database',

  // Design
  'desginer': 'designer',
  'dsigner': 'designer',
  'desinger': 'designer',
  'desgn': 'design',
  'figma': 'figma',
  'uiux': 'ui/ux',
  'ui/ux': 'ui/ux',
  'grafic': 'graphic',
  'graphc': 'graphic',

  // Management & Operations
  'manger': 'manager',
  'mngr': 'manager',
  'maneger': 'manager',
  'managment': 'management',
  'analist': 'analyst',
  'anlyst': 'analyst',
  'conslatant': 'consultant',
  'consultnt': 'consultant',
  'adminstrator': 'administrator',
  'adminstrative': 'administrative',
  'coperate': 'corporate',
  'operatns': 'operations',
  'scrm': 'scrum',

  // Marketing & Sales
  'markting': 'marketing',
  'markteing': 'marketing',
  'markiting': 'marketing',
  'sels': 'sales',
  'saels': 'sales',
  'slas': 'sales',
  'bde': 'business development',
  'bizdev': 'business development',

  // HR & Recruitment
  'recruter': 'recruiter',
  'recrutier': 'recruiter',
  'recruitr': 'recruiter',
  'hr': 'human resources',
  'hiring': 'recruiter',

  // Locations
  'bengaluru': 'bengaluru',
  'bangalore': 'bengaluru',
  'banglore': 'bengaluru',
  'bombay': 'mumbai',
  'mumbi': 'mumbai',
  'gurgoan': 'gurugram',
  'delhi ncr': 'delhi',
  'hydrabad': 'hyderabad',
  'hyderabd': 'hyderabad',
  'puna': 'pune',
  'chenai': 'chennai',
  'calcutta': 'kolkata',
  'remot': 'remote',
  'remte': 'remote'
};

// Canonical Category mappings
export const CATEGORY_KEYWORDS = {
  'tech': ['developer', 'software', 'engineer', 'frontend', 'backend', 'full stack', 'python', 'java', 'react', 'node', 'devops', 'cloud', 'data', 'qa', 'architect', 'technical'],
  'design': ['designer', 'ui', 'ux', 'product design', 'graphic', 'figma', 'creative', 'visual', 'animator', 'illustrator'],
  'product': ['product manager', 'scrum', 'agile', 'project manager', 'program manager', 'business analyst', 'product owner'],
  'marketing': ['marketing', 'seo', 'content', 'social media', 'growth', 'copywriter', 'brand', 'digital marketing', 'pr'],
  'finance': ['accountant', 'finance', 'accounts', 'tax', 'audit', 'banking', 'financial', 'tally', 'bookkeeper', 'payroll'],
  'sales': ['sales', 'business development', 'bde', 'account executive', 'lead generation', 'inside sales', 'client success'],
  'hr': ['hr', 'recruiter', 'human resources', 'talent acquisition', 'people operations', 'talent', 'staffing']
};

export const COMMON_SKILLS = [
  'React', 'Node.js', 'Python', 'Java', 'TypeScript', 'JavaScript', 'SQL',
  'Accounting', 'Financial Analysis', 'Tally Prime', 'Taxation', 'Auditing',
  'Figma', 'UI/UX Design', 'User Research', 'Product Design', 'Graphic Design',
  'AWS', 'Docker', 'Kubernetes', 'DevOps', 'CI/CD', 'Git', 'Linux',
  'SEO', 'Content Writing', 'Digital Marketing', 'Social Media', 'Copywriting',
  'Sales', 'Business Development', 'CRM', 'Lead Generation', 'Client Relations',
  'Human Resources', 'Recruitment', 'Talent Acquisition', 'Onboarding', 'Payroll',
  'Machine Learning', 'Artificial Intelligence', 'Data Science', 'Deep Learning',
  'Scrum', 'Agile', 'Jira', 'Product Management', 'System Design'
];

export const TOP_LOCATIONS = [
  'Remote', 'Hybrid', 'Bengaluru', 'Mumbai', 'Delhi NCR', 'Hyderabad',
  'Pune', 'Chennai', 'Noida', 'Gurugram', 'Kolkata', 'Ahmedabad', 'India'
];

// Calculate Levenshtein distance between two strings
export function levenshteinDistance(s1, s2) {
  const m = s1.length;
  const n = s2.length;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));

  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      if (s1[i - 1].toLowerCase() === s2[j - 1].toLowerCase()) {
        dp[i][j] = dp[i - 1][j - 1];
      } else {
        dp[i][j] = 1 + Math.min(
          dp[i - 1][j],     // deletion
          dp[i][j - 1],     // insertion
          dp[i - 1][j - 1]  // substitution
        );
      }
    }
  }
  return dp[m][n];
}

// Canonical vocabulary list for fuzzy matching
const STANDARD_TERMS = [
  'accountant', 'accounting', 'accounts', 'developer', 'software', 'engineer',
  'designer', 'manager', 'analyst', 'consultant', 'marketing', 'sales',
  'recruiter', 'frontend', 'backend', 'full stack', 'python', 'react',
  'product', 'finance', 'business', 'remote', 'hybrid', 'executive',
  'specialist', 'associate', 'intern', 'director', 'lead', 'architect',
  'bengaluru', 'mumbai', 'delhi', 'hyderabad', 'pune', 'chennai', 'kolkata'
];

/**
 * Correct spelling mistakes and expand query keywords
 */
export function normalizeAndExpandQuery(rawQuery = '') {
  const clean = rawQuery.trim().toLowerCase();
  if (!clean) {
    return {
      rawQuery: '',
      correctedQuery: '',
      isCorrected: false,
      searchTerms: [],
      categoryHint: null,
    };
  }

  const words = clean.split(/\s+/).filter(Boolean);
  let isCorrected = false;
  const correctedWords = [];

  for (const word of words) {
    // 1. Direct typo dictionary check
    if (TYPO_DICTIONARY[word]) {
      correctedWords.push(TYPO_DICTIONARY[word]);
      if (TYPO_DICTIONARY[word] !== word) {
        isCorrected = true;
      }
      continue;
    }

    // 2. Levenshtein fuzzy distance against standard terms
    let bestMatch = word;
    let minDistance = 999;
    const maxAllowedDist = word.length <= 4 ? 1 : (word.length <= 7 ? 2 : 3);

    for (const term of STANDARD_TERMS) {
      if (Math.abs(term.length - word.length) > maxAllowedDist) continue;
      const dist = levenshteinDistance(word, term);
      if (dist < minDistance && dist <= maxAllowedDist) {
        minDistance = dist;
        bestMatch = term;
      }
    }

    if (minDistance <= maxAllowedDist && bestMatch !== word) {
      correctedWords.push(bestMatch);
      isCorrected = true;
    } else {
      correctedWords.push(word);
    }
  }

  const correctedQuery = correctedWords.join(' ');

  // Unique search terms to include in SQL matching
  const searchTerms = Array.from(new Set([
    clean,
    correctedQuery,
    ...words,
    ...correctedWords,
  ])).filter(t => t.length >= 2);

  // Detect category hint
  let categoryHint = null;
  for (const [cat, kws] of Object.entries(CATEGORY_KEYWORDS)) {
    if (kws.some(kw => correctedQuery.includes(kw) || clean.includes(kw))) {
      categoryHint = cat;
      break;
    }
  }

  return {
    rawQuery: clean,
    correctedQuery,
    isCorrected: isCorrected && correctedQuery !== clean,
    searchTerms,
    categoryHint,
  };
}

// In-Memory cache for top job titles and companies to respond instantaneously
let cachedTopTitles = [];
let cachedCompanies = [];
let cachedLocations = [];
let lastCacheTime = 0;
const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes

export async function warmSearchIndex() {
  try {
    const [titlesRes, compsRes, locsRes] = await Promise.all([
      pool.query(`
        SELECT title, COUNT(*)::int as count 
        FROM scraped_jobs 
        WHERE status = 'ACTIVE' 
        GROUP BY title 
        ORDER BY count DESC 
        LIMIT 600
      `),
      pool.query(`
        SELECT name, COUNT(j.id)::int as count 
        FROM scraped_companies c 
        LEFT JOIN scraped_jobs j ON j.company_id = c.id 
        GROUP BY c.name 
        ORDER BY count DESC 
        LIMIT 200
      `),
      pool.query(`
        SELECT location, COUNT(*)::int as count 
        FROM scraped_jobs 
        WHERE location IS NOT NULL AND status = 'ACTIVE' 
        GROUP BY location 
        ORDER BY count DESC 
        LIMIT 300
      `)
    ]);

    cachedTopTitles = titlesRes.rows;
    cachedCompanies = compsRes.rows;
    cachedLocations = locsRes.rows;
    lastCacheTime = Date.now();
  } catch (err) {
    console.warn('[SEARCH INDEX WARM FAILED]', err.message);
  }
}

/**
 * Smart Auto-Suggestions API with Typo-Tolerance and Multi-Category Suggestions
 */
export async function getSmartSuggestions(rawQuery = '') {
  if (Date.now() - lastCacheTime > CACHE_TTL_MS || cachedTopTitles.length === 0) {
    await warmSearchIndex().catch(() => {});
  }

  const { rawQuery: clean, correctedQuery, isCorrected, searchTerms } = normalizeAndExpandQuery(rawQuery);

  if (!clean || clean.length < 1) {
    // Return trending suggestions
    const trendingJobs = (cachedTopTitles.length > 0 ? cachedTopTitles : [
      { title: 'Full Stack Developer', count: 1840 },
      { title: 'Accountant', count: 1250 },
      { title: 'Product Manager', count: 980 },
      { title: 'UX Designer', count: 860 },
      { title: 'Data Analyst', count: 740 }
    ]).slice(0, 5).map(j => ({
      type: 'job',
      title: j.title,
      count: j.count,
      icon: '💼',
    }));

    const trendingLocations = TOP_LOCATIONS.slice(0, 4).map(l => ({
      type: 'location',
      title: l,
      icon: '📍',
    }));

    return {
      success: true,
      query: '',
      isCorrected: false,
      suggestions: [...trendingJobs, ...trendingLocations],
      grouped: {
        jobs: trendingJobs,
        companies: [],
        skills: [],
        locations: trendingLocations
      }
    };
  }

  const termsLower = searchTerms.map(t => t.toLowerCase());

  // Helper matching function with typo tolerance
  const matchesTerm = (text = '') => {
    const tLower = text.toLowerCase();
    return termsLower.some(term => {
      if (tLower.includes(term)) return true;
      if (term.length >= 4 && tLower.length >= 4) {
        return levenshteinDistance(term, tLower.slice(0, term.length)) <= (term.length <= 6 ? 1 : 2);
      }
      return false;
    });
  };

  // 1. Matching Job Titles
  const matchedJobs = cachedTopTitles
    .filter(j => matchesTerm(j.title))
    .slice(0, 6)
    .map(j => ({
      type: 'job',
      title: j.title,
      count: j.count,
      icon: '💼'
    }));

  // Fallback: If cache didn't catch, query DB with similarity
  if (matchedJobs.length === 0 && clean.length >= 3) {
    try {
      const dbRes = await pool.query(
        `SELECT title, count(*)::int as count 
         FROM scraped_jobs 
         WHERE (title ILIKE $1 OR title ILIKE $2 OR similarity(title, $3) > 0.25) AND status = 'ACTIVE'
         GROUP BY title 
         ORDER BY count DESC, similarity(title, $3) DESC 
         LIMIT 6`,
        [`%${clean}%`, `%${correctedQuery}%`, correctedQuery || clean]
      );
      for (const row of dbRes.rows) {
        matchedJobs.push({
          type: 'job',
          title: row.title,
          count: row.count,
          icon: '💼'
        });
      }
    } catch (e) {}
  }

  // 2. Matching Companies
  const matchedCompanies = cachedCompanies
    .filter(c => matchesTerm(c.name))
    .slice(0, 4)
    .map(c => ({
      type: 'company',
      title: c.name,
      count: c.count,
      icon: '🏢'
    }));

  // 3. Matching Skills
  const matchedSkills = COMMON_SKILLS
    .filter(s => matchesTerm(s))
    .slice(0, 5)
    .map(s => ({
      type: 'skill',
      title: s,
      icon: '⚡'
    }));

  // 4. Matching Locations
  const matchedLocations = (cachedLocations.length > 0 ? cachedLocations : TOP_LOCATIONS.map(l => ({ location: l, count: 100 })))
    .filter(l => matchesTerm(l.location || ''))
    .slice(0, 4)
    .map(l => ({
      type: 'location',
      title: l.location,
      count: l.count,
      icon: '📍'
    }));

  const combined = [
    ...matchedJobs.slice(0, 4),
    ...matchedCompanies.slice(0, 2),
    ...matchedSkills.slice(0, 3),
    ...matchedLocations.slice(0, 2)
  ];

  return {
    success: true,
    query: clean,
    correctedQuery: isCorrected ? correctedQuery : null,
    isCorrected,
    suggestions: combined,
    grouped: {
      jobs: matchedJobs,
      companies: matchedCompanies,
      skills: matchedSkills,
      locations: matchedLocations
    }
  };
}
