import * as cheerio from 'cheerio';
import { ComplianceService } from './complianceService.js';

const ACRONYM_MAP = new Map([
  ['cctv', 'CCTV'],
  ['x-ray', 'X-Ray'],
  ['xray', 'X-Ray'],
  ['it', 'IT'],
  ['sap', 'SAP'],
  ['aws', 'AWS'],
  ['gcp', 'GCP'],
  ['sql', 'SQL'],
  ['nosql', 'NoSQL'],
  ['api', 'API'],
  ['apis', 'APIs'],
  ['rest', 'REST'],
  ['soc', 'SOC'],
  ['siem', 'SIEM'],
  ['iam', 'IAM'],
  ['plc', 'PLC'],
  ['scada', 'SCADA'],
  ['bms', 'BMS'],
  ['hse', 'HSE'],
  ['iso', 'ISO'],
  ['qa', 'QA'],
  ['qc', 'QC'],
  ['ui', 'UI'],
  ['ux', 'UX'],
  ['ui/ux', 'UI/UX'],
  ['crm', 'CRM'],
  ['erp', 'ERP'],
  ['wms', 'WMS'],
  ['hr', 'HR'],
  ['b2b', 'B2B'],
  ['b2c', 'B2C'],
  ['seo', 'SEO'],
  ['sem', 'SEM'],
  ['ci/cd', 'CI/CD'],
  ['ml', 'ML'],
  ['ai', 'AI'],
  ['nlp', 'NLP'],
  ['llm', 'LLM'],
  ['bi', 'BI'],
  ['gmp', 'GMP'],
  ['cad', 'CAD'],
  ['autocad', 'AutoCAD'],
  ['solidworks', 'SolidWorks'],
  ['javascript', 'JavaScript'],
  ['typescript', 'TypeScript'],
  ['node.js', 'Node.js'],
  ['nodejs', 'Node.js'],
  ['next.js', 'Next.js'],
  ['nextjs', 'Next.js'],
  ['vue.js', 'Vue.js'],
  ['vuejs', 'Vue.js'],
  ['graphql', 'GraphQL'],
  ['postgresql', 'PostgreSQL'],
  ['mysql', 'MySQL'],
  ['mongodb', 'MongoDB'],
  ['pytorch', 'PyTorch'],
  ['tensorflow', 'TensorFlow'],
  ['power bi', 'Power BI'],
  ['servicenow', 'ServiceNow'],
  ['salesforce', 'Salesforce'],
  ['workday', 'Workday'],
  ['devops', 'DevOps'],
  ['ios', 'iOS'],
  ['.net', '.NET'],
  ['c#', 'C#'],
  ['c++', 'C++'],
]);

const JUNK_SKILL_RE = /^(general|full[\s-]?time|part[\s-]?time|permanent|contract|temporary|internship|on[\s-]?site|onsite|remote|hybrid|n\/a|na|none|other|others|all|any|experience|skills?|requirements?|qualifications?|erection)$/i;

/**
 * Clean and convert raw HTML job descriptions into human-readable markdown
 * preserving headings, paragraphs, and bullet points without cutting content.
 */
export function cleanHtmlToMarkdownRich(html) {
  if (!html || typeof html !== 'string') return '';
  let text = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<h[1-6][^>]*>([\s\S]*?)<\/h[1-6]>/gi, (_, inner) => {
      const clean = inner.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      return clean ? `\n\n### ${clean}\n` : '\n';
    })
    .replace(/<li[^>]*>/gi, '\n• ')
    .replace(/<\/li>/gi, '')
    .replace(/<(?:p|div|section|article|tr)[^>]*>/gi, '\n')
    .replace(/<\/(?:p|div|section|article|tr|ul|ol|table)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<(?:strong|b)[^>]*>([\s\S]*?)<\/(?:strong|b)>/gi, (_, inner) => {
      if (/<(?:h[1-6]|p|div|ul|ol|li|br)\b/i.test(inner)) return inner;
      const clean = inner.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      return clean ? `**${clean}**` : '';
    })
    .replace(/<(?:em|i)[^>]*>([\s\S]*?)<\/(?:em|i)>/gi, (_, inner) => {
      if (/<(?:h[1-6]|p|div|ul|ol|li|br)\b/i.test(inner)) return inner;
      const clean = inner.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      return clean ? `*${clean}*` : '';
    })
    .replace(/<[^>]+>/g, ' ');

  text = text
    .replace(/&#(\d+);/g, (_, code) => {
      const n = parseInt(code, 10);
      return n === 13 ? '\n' : n === 10 ? '\n' : n === 160 ? ' ' : String.fromCharCode(n);
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const n = parseInt(hex, 16);
      return n === 13 || n === 10 ? '\n' : n === 160 ? ' ' : String.fromCharCode(n);
    })
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;|&rsquo;|&lsquo;/g, "'")
    .replace(/&rdquo;|&ldquo;/g, '"')
    .replace(/&nbsp;/g, ' ')
    .replace(/&ndash;/g, '–')
    .replace(/&mdash;/g, '—')
    .replace(/&bull;/g, '• ')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return text;
}

export function formatSkillLabel(raw) {
  let s = String(raw || '').replace(/\s+/g, ' ').trim();
  if (!s || s.length < 2 || s.length > 48) return '';
  s = s
    .replace(/\bequipment\s+erection\b/gi, 'Equipment Installation')
    .replace(/\b(?:esp|boiler|structural|steel|plant|machinery)\s+erection\b/gi, 'Site Installation')
    .trim();
  if (JUNK_SKILL_RE.test(s) || /\berection\b/i.test(s)) return '';
  const words = s.split(/\s+/);
  const formatted = words
    .map((w) => {
      const low = w.toLowerCase();
      if (ACRONYM_MAP.has(low)) return ACRONYM_MAP.get(low);
      if (low.includes('/')) {
        return low
          .split('/')
          .map((part) => ACRONYM_MAP.get(part) || (part ? part.charAt(0).toUpperCase() + part.slice(1) : ''))
          .join('/');
      }
      if (low.includes('-')) {
        if (ACRONYM_MAP.has(low)) return ACRONYM_MAP.get(low);
        return low
          .split('-')
          .map((part) => ACRONYM_MAP.get(part) || (part ? part.charAt(0).toUpperCase() + part.slice(1) : ''))
          .join('-');
      }
      if (/^(of|and|for|in|to|on|the|with|by)$/i.test(low)) return low;
      return w.charAt(0).toUpperCase() + w.slice(1);
    })
    .join(' ');
  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}

// Curated skill patterns: [Canonical Label, RegExp, priorityWeight (3=domain/technical, 2=functional, 1=soft)]
const SKILL_DICTIONARY = [
  // Physical / Technical Security & Maritime
  ['CCTV Systems', /\bcctv\b/i, 3],
  ['X-Ray Screening', /\bx[\s-]?ray\b/i, 3],
  ['Access Control Systems', /\baccess[\s-]+control\b/i, 3],
  ['Metal Detectors', /\bmetal\s+detectors?\b/i, 3],
  ['Body Cameras', /\bbody\s+cameras?\b/i, 3],
  ['Electronic Locking Systems', /\belectronic(?:\s+and\s+mechanical)?\s+locking\b/i, 3],
  ['Mechanical Locking Systems', /\bmechanical\s+locking\b/i, 3],
  ['Security Systems', /\b(?:technical\s+)?security\s+(?:systems?|equipment|infrastructure)\b/i, 3],
  ['Maritime Security', /\b(?:maritime|vessel|ship|fleet)\s+security\b/i, 3],
  ['Maritime Technology', /\bmaritime\s+(?:technology|systems|operations)\b|\bdry\s+docks?\b|\brefits?\b/i, 3],
  ['Fleet Operations', /\bfleet[\s-]+wide\b|\bfleet\s+(?:operations|systems|vessels?)\b/i, 2],
  ['Equipment Maintenance', /\bequipment\s+maintenance\b|\bserviceability\b|\brepair(?:s|\s+and\s+maintenance)?\b/i, 3],
  ['Preventive Maintenance', /\bpreventive\s+maintenance\b/i, 3],
  ['Commissioning', /\bcommissioning\b/i, 3],
  ['Functional Testing', /\bfunctional\s+testing\b/i, 3],
  ['Spare Parts Management', /\bspare\s+parts?\b/i, 3],
  ['Inventory Management', /\binventory\b/i, 2],
  ['Vendor Coordination', /\bvendor(?:s|\s+coordination|\s+management)?\b|\bsuppliers?\b/i, 2],
  ['Technical Reporting', /\btechnical\s+report(?:s|ing)?\b/i, 2],
  ['Electrical Engineering', /\belectrical\s+engineering\b|\belectrical\b/i, 3],
  ['Electronic Engineering', /\belectronic\s+engineering\b|\belectronics?\b/i, 3],
  ['Security Systems Engineering', /\bsecurity\s+systems\s+engineering\b/i, 3],
  ['Fire Safety', /\bfire\s+(?:safety|alarm|detection|protection)\b/i, 3],
  ['HSE', /\bhse\b|\bhealth,?\s*safety\b/i, 3],
  ['SCADA', /\bscada\b/i, 3],
  ['PLC', /\bplc\b/i, 3],
  ['BMS', /\bbms\b|\bbuilding\s+management\s+system/i, 3],
  ['AutoCAD', /\bautocad\b/i, 3],
  ['SolidWorks', /\bsolidworks\b/i, 3],
  ['Troubleshooting', /\btroubleshooting\b|\bdiagnos(?:tic|ing)\b/i, 2],
  ['Field Service', /\bfield\s+service\b|\bon[\s-]?site\s+support\b/i, 2],

  // Software, Cloud, Data & Cybersecurity
  ['JavaScript', /\bjavascript\b/i, 3],
  ['TypeScript', /\btypescript\b/i, 3],
  ['React', /\breact(?:\.?js)?\b/i, 3],
  ['Angular', /\bangular\b/i, 3],
  ['Vue.js', /\bvue(?:\.?js)?\b/i, 3],
  ['Next.js', /\bnext\.?js\b/i, 3],
  ['Node.js', /\bnode\.?js\b/i, 3],
  ['Python', /\bpython\b/i, 3],
  ['Java', /\bjava\b(?!\s*script)/i, 3],
  ['Spring Boot', /\bspring\s+boot\b/i, 3],
  ['C++', /\bc\+\+/i, 3],
  ['C#', /\bc#/i, 3],
  ['.NET', /\b\.net\b|\bdotnet\b/i, 3],
  ['Go', /\bgolang\b|\bgo\s+(?:programming|developer|engineer|services)\b/i, 3],
  ['Rust', /\brust\b/i, 3],
  ['PHP', /\bphp\b/i, 3],
  ['Ruby', /\bruby(?:\s+on\s+rails)?\b/i, 3],
  ['Swift', /\bswift\b/i, 3],
  ['Kotlin', /\bkotlin\b/i, 3],
  ['Flutter', /\bflutter\b/i, 3],
  ['SQL', /\bsql\b/i, 3],
  ['PostgreSQL', /\bpostgres(?:ql)?\b/i, 3],
  ['MySQL', /\bmysql\b/i, 3],
  ['MongoDB', /\bmongodb\b/i, 3],
  ['Redis', /\bredis\b/i, 3],
  ['Elasticsearch', /\belasticsearch\b/i, 3],
  ['GraphQL', /\bgraphql\b/i, 3],
  ['REST APIs', /\brest(?:ful)?\s+apis?\b/i, 3],
  ['Microservices', /\bmicroservices?\b/i, 3],
  ['Docker', /\bdocker\b/i, 3],
  ['Kubernetes', /\bkubernetes\b|\bk8s\b/i, 3],
  ['AWS', /\baws\b|\bamazon\s+web\s+services\b/i, 3],
  ['Azure', /\bazure\b/i, 3],
  ['GCP', /\bgcp\b|\bgoogle\s+cloud\b/i, 3],
  ['Terraform', /\bterraform\b/i, 3],
  ['CI/CD', /\bci\s*\/\s*cd\b/i, 3],
  ['Jenkins', /\bjenkins\b/i, 3],
  ['Linux', /\blinux\b/i, 3],
  ['Git', /\bgit\b|\bgithub\b|\bgitlab\b/i, 3],
  ['Machine Learning', /\bmachine\s+learning\b/i, 3],
  ['Deep Learning', /\bdeep\s+learning\b/i, 3],
  ['PyTorch', /\bpytorch\b/i, 3],
  ['TensorFlow', /\btensorflow\b/i, 3],
  ['NLP', /\bnlp\b|\bnatural\s+language\s+processing\b/i, 3],
  ['LLM', /\bllms?\b|\blarge\s+language\s+models?\b|\bgenerative\s+ai\b/i, 3],
  ['Data Analysis', /\bdata\s+analys(?:is|tics)\b/i, 3],
  ['Data Science', /\bdata\s+science\b/i, 3],
  ['Power BI', /\bpower\s*bi\b/i, 3],
  ['Tableau', /\btableau\b/i, 3],
  ['Apache Spark', /\bspark\b|\bpyspark\b/i, 3],
  ['Kafka', /\bkafka\b/i, 3],
  ['Airflow', /\bairflow\b/i, 3],
  ['Snowflake', /\bsnowflake\b/i, 3],
  ['Databricks', /\bdatabricks\b/i, 3],
  ['Cybersecurity', /\bcyber\s*security\b|\binformation\s+security\b/i, 3],
  ['Network Security', /\bnetwork\s+security\b/i, 3],
  ['SIEM', /\bsiem\b/i, 3],
  ['SOC', /\bsoc\b/i, 3],
  ['Firewall', /\bfirewalls?\b/i, 3],
  ['Penetration Testing', /\bpenetration\s+testing\b|\bpentest\b/i, 3],
  ['IAM', /\biam\b|\bidentity\s+and\s+access\b/i, 3],
  ['Active Directory', /\bactive\s+directory\b/i, 3],
  ['Networking', /\bnetworking\b|\btcp\/ip\b|\bvlan\b|\bvpn\b/i, 3],
  ['IT Support', /\bit\s+support\b|\bit\s+infrastructure\b/i, 3],
  ['ServiceNow', /\bservicenow\b/i, 3],
  ['Salesforce', /\bsalesforce\b/i, 3],
  ['SAP', /\bsap\b/i, 3],
  ['Oracle', /\boracle\b/i, 3],
  ['Workday', /\bworkday\b/i, 3],
  ['QA Testing', /\bqa\b|\bautomated\s+testing\b|\btest\s+automation\b/i, 3],
  ['Selenium', /\bselenium\b/i, 3],
  ['Playwright', /\bplaywright\b/i, 3],
  ['Cypress', /\bcypress\b/i, 3],

  // Business, Finance, Pharma, Healthcare, Ops, HR & Marketing
  ['Financial Modeling', /\bfinancial\s+model(?:ing|s)?\b/i, 3],
  ['Accounting', /\baccounting\b|\bgaap\b|\bifrs\b/i, 3],
  ['Auditing', /\baudit(?:ing|s)?\b/i, 2],
  ['Budgeting', /\bbudget(?:ing|s)?\b/i, 2],
  ['Forecasting', /\bforecasting\b/i, 2],
  ['Excel', /\b(?:ms\s+)?excel\b/i, 2],
  ['Risk Management', /\brisk\s+management\b/i, 2],
  ['Compliance', /\bcompliance\b/i, 2],
  ['Regulatory Affairs', /\bregulatory\s+affairs\b/i, 3],
  ['Clinical Trials', /\bclinical\s+trials?\b/i, 3],
  ['GMP', /\bgmp\b|\bgood\s+manufacturing\b/i, 3],
  ['Quality Assurance', /\bquality\s+assurance\b/i, 3],
  ['Quality Control', /\bquality\s+control\b/i, 3],
  ['Pharmacovigilance', /\bpharmacovigilance\b/i, 3],
  ['Laboratory Operations', /\blaboratory\b/i, 2],
  ['Molecular Biology', /\bmolecular\s+biology\b/i, 3],
  ['Biostatistics', /\bbiostatistics\b/i, 3],
  ['Medical Devices', /\bmedical\s+devices?\b|\bdiagnostics?\b/i, 3],
  ['Sales', /\bsales\s+(?:strategy|operations|pipeline|targets?)\b/i, 2],
  ['B2B Sales', /\bb2b\b/i, 3],
  ['CRM', /\bcrm\b/i, 3],
  ['Account Management', /\baccount\s+management\b/i, 2],
  ['Business Development', /\bbusiness\s+development\b/i, 2],
  ['Digital Marketing', /\bdigital\s+marketing\b/i, 3],
  ['SEO', /\bseo\b/i, 3],
  ['SEM', /\bsem\b/i, 3],
  ['Google Analytics', /\bgoogle\s+analytics\b/i, 3],
  ['Content Strategy', /\bcontent\s+(?:strategy|marketing)\b/i, 2],
  ['Talent Acquisition', /\btalent\s+acquisition\b|\brecruit(?:ing|ment)\b/i, 3],
  ['HR Operations', /\bhuman\s+resources\b|\bhr\s+operations\b/i, 2],
  ['Payroll', /\bpayroll\b/i, 3],
  ['Supply Chain Management', /\bsupply\s+chain\b/i, 2],
  ['Procurement', /\bprocurement\b|\bpurchasing\b/i, 2],
  ['Logistics', /\blogistics\b|\bshipyard\s+logistics\b/i, 2],
  ['Warehouse Management', /\bwarehouse\s+management\b|\bwms\b/i, 3],
  ['Project Management', /\bproject\s+management\b/i, 2],
  ['Agile', /\bagile\b/i, 2],
  ['Scrum', /\bscrum\b/i, 2],
  ['Jira', /\bjira\b/i, 3],
  ['Product Management', /\bproduct\s+management\b|\broadmap\b/i, 3],
  ['Stakeholder Management', /\bstakeholder(?:s|\s+management)?\b/i, 1],
  ['Vendor Management', /\bvendor\s+management\b/i, 2],
  ['Team Leadership', /\bteam\s+leadership\b|\bleadership\b/i, 1],
  ['Problem Solving', /\bproblem[\s-]+solving\b/i, 1],
  ['Customer Service', /\bcustomer\s+(?:service|support)\b/i, 2],
  ['Technical Support', /\btechnical\s+support\b/i, 2],
  ['Hospitality', /\bhospitality\b/i, 2],
  ['Culinary', /\bculinary\b/i, 2],
  ['Food & Beverage', /\bfood\s*(?:&|and)\s*beverage\b/i, 2],
];

const OVERLAP_PARENTS = new Map([
  ['CCTV', 'CCTV Systems'],
  ['Access Control', 'Access Control Systems'],
  ['X-Ray', 'X-Ray Screening'],
  ['Locking Systems', 'Electronic Locking Systems'],
  ['Vendor Management', 'Vendor Coordination'],
]);

/**
 * Extract accurate skills strictly from THIS job's verified JD and source skill fields.
 * Never pulls unrelated category skills from other DB jobs.
 */
export function extractSkillsFromJob({ title = '', description = '', existingSkills = [], mlSkills = [] } = {}) {
  const plainDesc = String(description || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[*_`#•]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const plainTitle = String(title || '').replace(/\s+/g, ' ').trim();

  const scoreMap = new Map(); // canonical -> weight

  const addCandidate = (rawLabel, weight) => {
    const label = formatSkillLabel(rawLabel);
    if (!label) return;
    const prev = scoreMap.get(label) || 0;
    if (weight > prev) scoreMap.set(label, weight);
  };

  // 1. Verified source ml_skills / explicit skills (only keep if relevant to JD when JD is substantial)
  const sourceSkills = [
    ...(Array.isArray(mlSkills) ? mlSkills : []),
    ...(Array.isArray(existingSkills)
      ? existingSkills.map((s) => (typeof s === 'string' ? s : s?.name || s?.skill || s?.label || ''))
      : []),
  ].filter(Boolean);

  for (const rawSk of sourceSkills) {
    const formatted = formatSkillLabel(rawSk);
    if (!formatted) continue;
    // If JD text is rich, filter out blatantly mismatched source skills unless they appear in JD or come from mlSkills
    const inMl = Array.isArray(mlSkills) && mlSkills.some((m) => String(m).trim().toLowerCase() === String(rawSk).trim().toLowerCase());
    if (inMl) {
      addCandidate(formatted, 4.5);
    } else if (plainDesc.length < 300) {
      addCandidate(formatted, 3.5);
    } else {
      const tokens = formatted.toLowerCase().split(/\s+/).filter((t) => t.length >= 3);
      const descLower = `${plainDesc} ${plainTitle}`.toLowerCase();
      if (tokens.some((t) => descLower.includes(t))) {
        addCandidate(formatted, 4);
      }
    }
  }

  // 2. Match curated skills strictly against JD description text first
  if (plainDesc.length >= 40) {
    for (const [label, re, priority] of SKILL_DICTIONARY) {
      if (re.test(plainDesc)) {
        addCandidate(label, priority + 1);
      }
    }
  }

  // 3. Only fall back to title if JD is very short and yielded fewer than 3 skills
  if (scoreMap.size < 3 && plainTitle) {
    for (const [label, re, priority] of SKILL_DICTIONARY) {
      if (re.test(plainTitle)) {
        addCandidate(label, priority);
      }
    }
  }

  // 4. Deduplicate overlapping short forms
  for (const [shortName, fullName] of OVERLAP_PARENTS.entries()) {
    if (scoreMap.has(fullName) && scoreMap.has(shortName)) {
      scoreMap.delete(shortName);
    }
  }
  // Also drop "Logistics" / "Procurement" / "SAP" if they only appeared as low-priority in title while technical skills exist
  if (scoreMap.size >= 5) {
    const hasSecurityDomain = scoreMap.has('CCTV Systems') || scoreMap.has('X-Ray Screening') || scoreMap.has('Access Control Systems') || scoreMap.has('Security Systems');
    if (hasSecurityDomain && scoreMap.has('Logistics') && !/\bshipyard\s+logistics\b|\blogistics\b/i.test(plainDesc)) {
      scoreMap.delete('Logistics');
    }
  }

  return [...scoreMap.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12)
    .map(([name]) => name);
}

/**
 * Extract salary string from JD text when structured field is missing.
 * Avoids false positives like company revenue ($5B), 401(k), ISO 9001, or years.
 */
export function extractSalaryFromText(rawText = '') {
  const text = String(rawText || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  if (!text) return '';

  const patterns = [
    /(?:salary|compensation|pay\s*range|remuneration|ctc|package|stipend)\s*[:\-–]?\s*((?:₹|rs\.?|inr|\$|usd|€|eur|£|gbp)\s*\d[\d,.]*(?:\s*k|\s*lpa|\s*lakhs?)?(?:\s*[-–to]+\s*(?:₹|rs\.?|inr|\$|usd|€|eur|£|gbp)?\s*\d[\d,.]*(?:\s*k|\s*lpa|\s*lakhs?)?)?(?:\s*(?:per\s+(?:year|annum|month|hour)|\/\s*(?:yr|year|mo|month|hr|hour)|p\.?a\.?|lpa|annually|monthly|hourly))?)/i,
    /((?:₹|rs\.?|inr)\s*\d[\d,.]*(?:\s*[-–to]+\s*\d[\d,.]*)?\s*(?:lpa|lakhs?\s*(?:per\s*annum)?|per\s*month|\/\s*(?:mo|month|yr|year)))/i,
    /((?:€|eur|£|gbp|\$|usd)\s*\d{2,3}(?:,\d{3})+(?:\s*[-–to]+\s*(?:€|eur|£|gbp|\$|usd)?\s*\d{2,3}(?:,\d{3})+)?(?:\s*(?:per\s+(?:year|annum|month)|\/\s*(?:yr|year|mo|month)|annually|gross))?)/i,
    /((?:\$|€|£)\s*\d{2,3}k\s*[-–to]+\s*(?:\$|€|£)?\s*\d{2,3}k(?:\s*(?:per\s+year|\/\s*yr|annually))?)/i,
    /((?:\$|€|£)\s*\d{2,3}(?:\.\d{1,2})?\s*(?:[-–to]+\s*(?:\$|€|£)?\s*\d{2,3}(?:\.\d{1,2})?)?\s*(?:per\s*hour|\/\s*hr|hourly))/i,
  ];

  for (const re of patterns) {
    const m = text.match(re);
    if (!m || !m[1]) continue;
    const candidate = m[1].replace(/\s+/g, ' ').trim();
    if (/\b(billion|million|revenue|funding|401\s*\(?k\)?|iso\s*\d+|employees|passengers|vessels)\b/i.test(candidate)) continue;
    if (/^(?:19|20)\d{2}$/.test(candidate)) continue;
    if (candidate.length >= 3 && candidate.length <= 64) {
      return candidate;
    }
  }
  return '';
}

export function extractExperienceFromText(rawText = '') {
  const text = String(rawText || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  if (!text) return '';
  const m = text.match(/\b(\d{1,2}\s*[-–to]+\s*\d{1,2}\s*\+?\s*years?|\d{1,2}\+\s*years?|minimum\s+(?:of\s+)?\d{1,2}\s+years?)\b(?:\s+of\s+(?:relevant\s+)?experience)?/i);
  if (!m) return '';
  return m[1].replace(/\s+/g, ' ').trim();
}

export function isShortOrBoilerplateDesc(desc = '') {
  const plain = String(desc || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[*_`#•]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (plain.length < 550) return true;
  if (/^Official (?:verified )?opening at /i.test(plain) && plain.length < 700) return true;
  if (/^Direct career posting from /i.test(plain) && plain.length < 700) return true;
  return false;
}

function detectPhenomLocaleFromUrl(urlStr = '') {
  const uStr = String(urlStr || '');
  const m = uStr.match(/\/([a-z]{2}|global)\/([a-z]{2})(?:\/|$|\?)/i);
  if (m) {
    const c = m[1].toLowerCase();
    const l = m[2].toLowerCase();
    return {
      country: c,
      lang: `${l}_${c}`,
      urlLocale: `${c}/${l}`,
    };
  }
  return { country: 'global', lang: 'en_global', urlLocale: 'global/en' };
}

function parseJsonLdJobPosting(html) {
  const $ = cheerio.load(html);
  let found = null;
  $('script[type="application/ld+json"]').each((_, el) => {
    if (found) return;
    try {
      const parsed = JSON.parse($(el).html() || '');
      const items = Array.isArray(parsed) ? parsed : (parsed?.['@graph'] ? parsed['@graph'] : [parsed]);
      for (const item of items) {
        if (item?.['@type'] === 'JobPosting') {
          found = item;
          break;
        }
      }
    } catch {}
  });
  return { $, jobPosting: found };
}

function formatJsonLdSalary(baseSalary) {
  if (!baseSalary || typeof baseSalary !== 'object') return '';
  const cur = String(baseSalary.currency || '').trim().toUpperCase();
  const val = baseSalary.value || {};
  const unit = String(val.unitText || 'YEAR').toLowerCase();
  const unitLabel = unit.includes('month') ? '/month' : unit.includes('hour') ? '/hr' : unit.includes('week') ? '/wk' : '/yr';
  if (val.minValue && val.maxValue) {
    return `${cur} ${val.minValue} - ${val.maxValue}${unitLabel}`.trim();
  }
  if (val.value) {
    return `${cur} ${val.value}${unitLabel}`.trim();
  }
  return '';
}

async function fetchPhenomJobDetail(job) {
  const origUrl = String(job.original_job_url || job.apply_url || '');
  const careerUrl = String(job.company_career_url || '');
  let host = '';
  try {
    host = new URL(origUrl || careerUrl).hostname;
  } catch {
    return null;
  }
  if (!host) return null;

  const locale = detectPhenomLocaleFromUrl(careerUrl || origUrl);
  const reqId = String(job.external_job_id || '').trim();
  const seqMatch = origUrl.match(/\/job\/([A-Za-z0-9_-]+)/);
  const jobSeqOrId = seqMatch ? seqMatch[1] : reqId;
  const slugTitle = String(job.title || 'job').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

  // 1. Try /widgets ddoKey: 'jobDetail'
  if (jobSeqOrId) {
    for (const keyField of [{ jobSeqNo: jobSeqOrId }, { jobId: reqId || jobSeqOrId }]) {
      try {
        const res = await ComplianceService.safeFetch(`https://${host}/widgets`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({
            lang: locale.lang,
            deviceType: 'desktop',
            country: locale.country,
            pageName: 'job',
            ddoKey: 'jobDetail',
            siteType: 'external',
            ...keyField,
          }),
          timeout: 4500,
        });
        if (res.ok) {
          const data = await res.json().catch(() => null);
          const jd = data?.jobDetail?.data?.job;
          if (jd && jd.description) {
            const desc = cleanHtmlToMarkdownRich(jd.description);
            const properUrl = `https://${host}/${locale.urlLocale}/job/${encodeURIComponent(jd.jobSeqNo || jd.reqId || reqId)}/${slugTitle}`;
            const applyUrl = jd.applyUrl || (origUrl.includes('/global/en/job/') && locale.urlLocale !== 'global/en' ? properUrl : origUrl) || properUrl;
            const sal = jd.salary || (jd.minSalary && jd.maxSalary ? `${jd.currency || ''} ${jd.minSalary}-${jd.maxSalary}` : '') || extractSalaryFromText(desc);
            return {
              description: desc,
              mlSkills: Array.isArray(jd.ml_skills) ? jd.ml_skills : [],
              existingSkills: Array.isArray(jd.skills) ? jd.skills : [],
              salary: sal,
              experience: jd.experienceLevel || jd.experience || extractExperienceFromText(desc),
              original_job_url: origUrl.includes('/global/en/job/') && locale.urlLocale !== 'global/en' ? properUrl : origUrl,
              apply_url: applyUrl,
            };
          }
        }
      } catch {}
    }
  }

  // 2. Fallback: fetch the locale-aware Phenom job HTML page directly
  const candidateUrls = [
    reqId ? `https://${host}/${locale.urlLocale}/job/${encodeURIComponent(reqId)}/${slugTitle}` : '',
    origUrl,
  ].filter((u) => u && /^https?:\/\//i.test(u));

  for (const targetUrl of [...new Set(candidateUrls)]) {
    try {
      const r = await ComplianceService.safeFetch(targetUrl, { timeout: 4500, redirect: 'follow' });
      if (!r.ok) continue;
      const html = await r.text();
      const ddoMatch = html.match(/phApp\.ddo\s*=\s*(\{.+?\});\s*(?:phApp|window|var|<\/script>)/s);
      if (ddoMatch) {
        const ddo = JSON.parse(ddoMatch[1]);
        const jd = ddo?.jobDetail?.data?.job;
        if (jd && jd.description) {
          const desc = cleanHtmlToMarkdownRich(jd.description);
          const finalUrl = r.url || targetUrl;
          return {
            description: desc,
            mlSkills: Array.isArray(jd.ml_skills) ? jd.ml_skills : [],
            existingSkills: Array.isArray(jd.skills) ? jd.skills : [],
            salary: jd.salary || extractSalaryFromText(desc),
            experience: jd.experienceLevel || extractExperienceFromText(desc),
            original_job_url: finalUrl,
            apply_url: jd.applyUrl || finalUrl,
          };
        }
      }
      const { jobPosting } = parseJsonLdJobPosting(html);
      if (jobPosting?.description) {
        const desc = cleanHtmlToMarkdownRich(jobPosting.description);
        return {
          description: desc,
          salary: formatJsonLdSalary(jobPosting.baseSalary) || extractSalaryFromText(desc),
          experience: typeof jobPosting.experienceRequirements === 'string' ? jobPosting.experienceRequirements : extractExperienceFromText(desc),
          original_job_url: r.url || targetUrl,
          apply_url: r.url || targetUrl,
        };
      }
    } catch {}
  }

  return null;
}

async function fetchWorkdayJobDetail(targetUrl) {
  try {
    const u = new URL(targetUrl);
    if (!u.hostname.includes('myworkdayjobs.com')) return null;
    const tenant = u.hostname.split('.')[0];
    const cleanPath = u.pathname.replace(/\/apply\/?$/i, '');
    const segs = cleanPath.split('/').filter(Boolean);
    const jobIdx = segs.indexOf('job');
    if (jobIdx <= 0) return null;
    const site = segs[jobIdx - 1];
    const jobRelPath = '/' + segs.slice(jobIdx).join('/');
    const cxsUrl = `https://${u.hostname}/wday/cxs/${tenant}/${site}${jobRelPath}`;
    const res = await ComplianceService.safeFetch(cxsUrl, {
      headers: { Accept: 'application/json' },
      timeout: 4500,
    });
    if (!res.ok) return null;
    const data = await res.json().catch(() => null);
    const info = data?.jobPostingInfo;
    if (!info?.jobDescription) return null;
    const desc = cleanHtmlToMarkdownRich(info.jobDescription);
    return {
      description: desc,
      salary: extractSalaryFromText(desc),
      experience: extractExperienceFromText(desc),
    };
  } catch {
    return null;
  }
}

async function fetchSmartRecruitersDetail(targetUrl) {
  try {
    const m = targetUrl.match(/smartrecruiters\.com\/([^/?#]+)\/([A-Za-z0-9_-]+)/i);
    if (!m) return null;
    const apiUrl = `https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(m[1])}/postings/${encodeURIComponent(m[2])}`;
    const res = await ComplianceService.safeFetch(apiUrl, { headers: { Accept: 'application/json' }, timeout: 4500 });
    if (!res.ok) return null;
    const detail = await res.json().catch(() => null);
    const sections = detail?.jobAd?.sections;
    if (!sections) return null;
    let richDesc = '';
    if (sections.companyDescription?.text) richDesc += `### About Company\n${cleanHtmlToMarkdownRich(sections.companyDescription.text)}\n\n`;
    if (sections.jobDescription?.text) richDesc += `### Job Description\n${cleanHtmlToMarkdownRich(sections.jobDescription.text)}\n\n`;
    if (sections.qualifications?.text) richDesc += `### Qualifications & Requirements\n${cleanHtmlToMarkdownRich(sections.qualifications.text)}\n\n`;
    if (sections.additionalInformation?.text) richDesc += `### Additional Information\n${cleanHtmlToMarkdownRich(sections.additionalInformation.text)}\n\n`;
    richDesc = richDesc.trim();
    if (!richDesc) return null;
    return {
      description: richDesc,
      salary: extractSalaryFromText(richDesc),
      experience: detail?.experienceLevel?.label || extractExperienceFromText(richDesc),
    };
  } catch {
    return null;
  }
}

async function fetchEightfoldDetail(targetUrl, externalJobId = '') {
  try {
    const u = new URL(targetUrl);
    const posId = (u.pathname.match(/\/(?:job|position)\/(\d+)/i)?.[1]) || (String(externalJobId).match(/^(\d+)/)?.[1]);
    if (!posId) return null;
    const res = await ComplianceService.safeFetch(`https://${u.hostname}/api/pcsx/position_details?position_id=${encodeURIComponent(posId)}`, {
      headers: { Accept: 'application/json' },
      timeout: 4500,
    });
    if (!res.ok) return null;
    const data = await res.json().catch(() => null);
    const d = data?.data;
    if (!d?.jobDescription) return null;
    let richDesc = cleanHtmlToMarkdownRich(d.jobDescription);
    if (Array.isArray(d?.positionExtraDetails?.customContent)) {
      for (const cc of d.positionExtraDetails.customContent) {
        if (cc.title && cc.body) {
          const cleanBody = cleanHtmlToMarkdownRich(cc.body);
          if (cleanBody) richDesc += `\n\n### ${cc.title}\n${cleanBody}`;
        }
      }
    }
    return {
      description: richDesc.trim(),
      existingSkills: Array.isArray(d.skills) ? d.skills : [],
      salary: extractSalaryFromText(richDesc),
      experience: extractExperienceFromText(richDesc),
    };
  } catch {
    return null;
  }
}

async function fetchOracleHcmDetail(targetUrl, externalJobId = '') {
  try {
    const u = new URL(targetUrl);
    if (!u.hostname.includes('oraclecloud.com')) return null;
    const siteMatch = targetUrl.match(/sites\/([A-Za-z0-9_]+)/i);
    const siteNumber = siteMatch ? siteMatch[1] : 'CX_1001';
    const jobMatch = targetUrl.match(/\/job\/([A-Za-z0-9_-]+)/i);
    const reqId = (jobMatch && jobMatch[1]) || externalJobId;
    if (!reqId) return null;
    const apiUrl = `https://${u.hostname}/hcmRestApi/resources/latest/recruitingCEJobRequisitionDetails?expand=all&onlyData=true&finder=ById;Id="${encodeURIComponent(reqId)}",siteNumber=${encodeURIComponent(siteNumber)}`;
    const res = await ComplianceService.safeFetch(apiUrl, { headers: { Accept: 'application/json' }, timeout: 4500 });
    if (!res.ok) return null;
    const data = await res.json().catch(() => null);
    const item = data?.items?.[0];
    if (!item) return null;
    const parts = [
      item.ExternalDescriptionStr ? cleanHtmlToMarkdownRich(item.ExternalDescriptionStr) : '',
      item.ExternalResponsibilitiesStr ? `### Responsibilities\n${cleanHtmlToMarkdownRich(item.ExternalResponsibilitiesStr)}` : '',
      item.ExternalQualificationsStr ? `### Qualifications\n${cleanHtmlToMarkdownRich(item.ExternalQualificationsStr)}` : '',
    ].filter(Boolean);
    const desc = parts.join('\n\n').trim();
    if (!desc) return null;
    return {
      description: desc,
      salary: extractSalaryFromText(desc),
      experience: extractExperienceFromText(desc),
    };
  } catch {
    return null;
  }
}

async function fetchGenericJobHtmlDetail(targetUrl) {
  if (!targetUrl || !/^https?:\/\//i.test(targetUrl)) return null;
  // Never fetch root/listing pages as single job detail
  if (/\/(?:search|joblist|jobs\/?|careers\/?)$/i.test(targetUrl.split('?')[0])) return null;
  try {
    const res = await ComplianceService.safeFetch(targetUrl, { timeout: 4500, redirect: 'follow' });
    if (!res.ok) return null;
    const html = await res.text();
    const { $, jobPosting } = parseJsonLdJobPosting(html);
    if (jobPosting?.description) {
      const desc = cleanHtmlToMarkdownRich(jobPosting.description);
      if (desc.length >= 120) {
        return {
          description: desc,
          existingSkills: Array.isArray(jobPosting.skills) ? jobPosting.skills : [],
          salary: formatJsonLdSalary(jobPosting.baseSalary) || extractSalaryFromText(desc),
          experience: typeof jobPosting.experienceRequirements === 'string' ? jobPosting.experienceRequirements : extractExperienceFromText(desc),
        };
      }
    }
    const selectors = [
      '[itemprop="description"]',
      '.jobdescription',
      '.job-description',
      '#job-description',
      '[class*="jobDescription"]',
      '[class*="job-detail"]',
      'article',
      'main',
    ];
    for (const sel of selectors) {
      const el = $(sel).first();
      if (el.length > 0) {
        const md = cleanHtmlToMarkdownRich(el.html() || '');
        if (md.length >= 250) {
          return {
            description: md,
            salary: extractSalaryFromText(md),
            experience: extractExperienceFromText(md),
          };
        }
      }
    }
  } catch {}
  return null;
}

/**
 * Fetch full JD + skills + salary from the original ATS/employer URL when DB record is incomplete.
 */
export async function fetchFullJobDetailFromSource(job) {
  if (!job) return null;
  const origUrl = String(job.original_job_url || '');
  const applyUrl = String(job.apply_url || '');
  const ats = String(job.ats_provider || '').toLowerCase();

  if (ats.includes('phenom') || /\/global\/en\/job\/|\/[a-z]{2}\/en\/job\//i.test(origUrl)) {
    const phRes = await fetchPhenomJobDetail(job);
    if (phRes) return phRes;
  }

  const wdTarget = applyUrl.includes('myworkdayjobs.com') ? applyUrl : (origUrl.includes('myworkdayjobs.com') ? origUrl : '');
  if (wdTarget) {
    const wdRes = await fetchWorkdayJobDetail(wdTarget);
    if (wdRes) return wdRes;
  }

  if (origUrl.includes('smartrecruiters.com') || applyUrl.includes('smartrecruiters.com')) {
    const srRes = await fetchSmartRecruitersDetail(origUrl || applyUrl);
    if (srRes) return srRes;
  }

  if (ats.includes('eightfold') || origUrl.includes('eightfold.ai') || /\/careers\/job\/\d+/.test(origUrl)) {
    const efRes = await fetchEightfoldDetail(origUrl || applyUrl, job.external_job_id);
    if (efRes) return efRes;
  }

  if (ats.includes('oracle') || origUrl.includes('oraclecloud.com')) {
    const ocRes = await fetchOracleHcmDetail(origUrl || applyUrl, job.external_job_id);
    if (ocRes) return ocRes;
  }

  return fetchGenericJobHtmlDetail(origUrl || applyUrl);
}

const _enrichInFlight = new Map();
const _enrichCooldown = new Map(); // jobId -> timestamp
const ENRICH_COOLDOWN_MS = 30 * 60 * 1000;

/**
 * On-demand enrichment for single job detail view (API & SSR).
 * Fetches full JD from source if incomplete, extracts accurate skills from JD text,
 * extracts disclosed salary/experience if missing, and persists improvements to DB.
 */
export async function enrichJobIfNeeded(job, dbPool = null) {
  if (!job || !job.id) return job;

  const existingSkillsArr = Array.isArray(job.skills) ? job.skills.filter(Boolean) : [];
  const needsSourceFetch = isShortOrBoilerplateDesc(job.description) || String(job.original_job_url || '').includes('/global/en/job/');
  const needsSkills = existingSkillsArr.length === 0;

  if (!needsSourceFetch && !needsSkills) {
    return job;
  }

  if (_enrichInFlight.has(job.id)) {
    return _enrichInFlight.get(job.id);
  }

  const run = (async () => {
    let enriched = { ...job };
    let fetched = null;

    const cooledAt = _enrichCooldown.get(job.id) || 0;
    if (needsSourceFetch && Date.now() - cooledAt > ENRICH_COOLDOWN_MS) {
      fetched = await fetchFullJobDetailFromSource(job).catch(() => null);
      if (!fetched || !fetched.description || fetched.description.length <= String(job.description || '').length) {
        _enrichCooldown.set(job.id, Date.now());
        if (_enrichCooldown.size > 2000) _enrichCooldown.clear();
      }
    }

    const bestDesc = (fetched?.description && fetched.description.length > String(job.description || '').length)
      ? fetched.description
      : String(job.description || '');
    const bestSalary = String(job.salary || '').trim() || fetched?.salary || extractSalaryFromText(bestDesc);
    const bestExperience = String(job.experience || '').trim() || fetched?.experience || extractExperienceFromText(bestDesc);
    const bestOrigUrl = fetched?.original_job_url || job.original_job_url;
    const bestApplyUrl = fetched?.apply_url || job.apply_url;

    const extractedSkills = extractSkillsFromJob({
      title: job.title,
      description: bestDesc,
      existingSkills: fetched?.existingSkills?.length ? fetched.existingSkills : existingSkillsArr,
      mlSkills: fetched?.mlSkills || [],
    });

    const changed =
      bestDesc !== String(job.description || '') ||
      bestSalary !== String(job.salary || '') ||
      bestExperience !== String(job.experience || '') ||
      bestOrigUrl !== job.original_job_url ||
      bestApplyUrl !== job.apply_url ||
      JSON.stringify(extractedSkills) !== JSON.stringify(existingSkillsArr);

    enriched = {
      ...job,
      description: bestDesc,
      salary: bestSalary,
      experience: bestExperience,
      original_job_url: bestOrigUrl,
      apply_url: bestApplyUrl,
      skills: extractedSkills,
    };

    if (changed && dbPool) {
      await dbPool.query(
        `UPDATE scraped_jobs
         SET description = $1,
             skills = $2::jsonb,
             salary = COALESCE(NULLIF($3, ''), salary),
             experience = COALESCE(NULLIF($4, ''), experience),
             original_job_url = COALESCE(NULLIF($5, ''), original_job_url),
             apply_url = COALESCE(NULLIF($6, ''), apply_url),
             updated_at = now()
         WHERE id = $7`,
        [
          bestDesc,
          JSON.stringify(extractedSkills),
          bestSalary,
          bestExperience,
          bestOrigUrl || '',
          bestApplyUrl || '',
          job.id,
        ]
      ).catch(() => {});
    }

    return enriched;
  })().finally(() => {
    _enrichInFlight.delete(job.id);
  });

  _enrichInFlight.set(job.id, run);
  return run;
}
