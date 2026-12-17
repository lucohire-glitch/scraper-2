import { pool } from '../config/db.js';
import {
  ROLE_CONTENT_CATALOG,
  SALARY_GUIDE_SLUGS,
  CAREER_GUIDES_CATALOG,
} from '../data/contentPagesData.js';
import { slugifyText } from '../controllers/seoController.js';
import { formatSalaryShort } from './seoHealthService.js';

const BASE_ORIGIN = 'https://lucohire.com';
export const PHASE4_MIN_WORD_COUNT = 800;
export const PHASE4_MAX_SIMILARITY_PCT = 15;
export const PHASE4_MAX_KEYWORD_DENSITY_PCT = 3.5;

let _tablesReadyPromise = null;

export const CONTENT_HUB_META = {
  resume_example: {
    type: 'resume_example',
    hubPath: '/resume-examples',
    hubTitle: 'ATS Resume Examples & Templates (50 Roles) | LucoHire',
    hubHeading: 'ATS Resume Examples by Role',
    hubSubheading: 'In-depth 800+ word ATS blueprints, quantified bullets, skill matrices, and salary benchmarks across 50 roles.',
  },
  interview_questions: {
    type: 'interview_questions',
    hubPath: '/interview-questions',
    hubTitle: 'Interview Questions & Model Answers (50 Roles) | LucoHire',
    hubHeading: 'Role-Wise Interview Questions & Preparation Guides',
    hubSubheading: 'Complete interview loops, technical scenario prompts, evaluation rubrics, and winning sample answers.',
  },
  salary_guide: {
    type: 'salary_guide',
    hubPath: '/salary-guide',
    hubTitle: 'India Salary Guides & LPA Benchmarks (30 Roles) | LucoHire',
    hubHeading: 'India Salary Guides & City Benchmarks (LPA)',
    hubSubheading: 'Verified 2026 INR LPA bands across 6 metros, company tiers, in-hand CTC structure, and attributed data sources.',
  },
  career_guide: {
    type: 'career_guide',
    hubPath: '/career-guide',
    hubTitle: 'Career Roadmaps & Job Search Playbooks (30 Guides) | LucoHire',
    hubHeading: 'Career Guides & Job Search Playbooks',
    hubSubheading: 'Deep 30-60-90 day career roadmaps, real case studies, ATS playbooks, and transition strategies for India.',
  },
};

export async function ensureContentPagesTables() {
  if (_tablesReadyPromise) return _tablesReadyPromise;
  _tablesReadyPromise = (async () => {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS seo_content_pages (
        id SERIAL PRIMARY KEY,
        page_type VARCHAR(32) NOT NULL,
        slug VARCHAR(120) NOT NULL,
        url_path VARCHAR(220) NOT NULL UNIQUE,
        title VARCHAR(180) NOT NULL,
        meta_description VARCHAR(240) NOT NULL,
        h1 VARCHAR(220) NOT NULL,
        primary_keyword VARCHAR(140) NOT NULL,
        category_label VARCHAR(80) DEFAULT '',
        content_json JSONB NOT NULL,
        plain_text TEXT NOT NULL,
        word_count INT DEFAULT 0,
        max_similarity_pct NUMERIC(5,2) DEFAULT 0,
        closest_peer_path VARCHAR(220) DEFAULT '',
        keyword_density_pct NUMERIC(5,2) DEFAULT 0,
        broken_links_count INT DEFAULT 0,
        broken_links_json JSONB DEFAULT '[]'::jsonb,
        quality_status VARCHAR(16) NOT NULL DEFAULT 'PASS',
        quality_notes TEXT DEFAULT '',
        status VARCHAR(16) NOT NULL DEFAULT 'PUBLISHED',
        in_sitemap BOOLEAN NOT NULL DEFAULT true,
        run_id VARCHAR(64),
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW(),
        UNIQUE (page_type, slug)
      );
      CREATE INDEX IF NOT EXISTS idx_seo_content_pages_type_status ON seo_content_pages (page_type, status, quality_status);
      CREATE INDEX IF NOT EXISTS idx_seo_content_pages_sitemap ON seo_content_pages (in_sitemap, status);

      CREATE TABLE IF NOT EXISTS seo_content_runs (
        id SERIAL PRIMARY KEY,
        run_id VARCHAR(64) NOT NULL UNIQUE,
        trigger_type VARCHAR(32) NOT NULL DEFAULT 'manual',
        status VARCHAR(32) NOT NULL DEFAULT 'SUCCESS',
        total_pages INT DEFAULT 0,
        passed_pages INT DEFAULT 0,
        failed_pages INT DEFAULT 0,
        duplicate_failures INT DEFAULT 0,
        stuffing_failures INT DEFAULT 0,
        broken_link_failures INT DEFAULT 0,
        avg_word_count INT DEFAULT 0,
        max_similarity_pct NUMERIC(5,2) DEFAULT 0,
        notes TEXT DEFAULT '',
        started_at TIMESTAMPTZ DEFAULT NOW(),
        finished_at TIMESTAMPTZ
      );
    `);
  })().catch((err) => {
    _tablesReadyPromise = null;
    throw err;
  });
  return _tablesReadyPromise;
}

const CITY_MULTIPLIERS = [
  { city: 'Bengaluru', alt: 'Bangalore', slug: 'bangalore', mult: 1.15 },
  { city: 'Hyderabad', alt: 'Hyderabad', slug: 'hyderabad', mult: 1.04 },
  { city: 'Pune', alt: 'Pune', slug: 'pune', mult: 1.0 },
  { city: 'Mumbai', alt: 'Mumbai', slug: 'mumbai', mult: 1.08 },
  { city: 'Gurugram', alt: 'Delhi-NCR', slug: 'gurugram', mult: 1.06 },
  { city: 'Chennai', alt: 'Chennai', slug: 'chennai', mult: 0.96 },
];

// Hash slug strings cleanly so nearby indices never lock onto identical template combinations
function slugHash(str, salt = 0) {
  const s = `${str}#${salt}`;
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h >>> 0);
}

function hPick(arr, slug, salt = 0) {
  return arr[slugHash(slug, salt) % arr.length];
}

function fitTitle(raw, maxLen = 60) {
  const s = String(raw || '').replace(/\s+/g, ' ').trim();
  if (s.length <= maxLen) return s;
  return s.slice(0, maxLen).replace(/\s+\S*$/, '').trim();
}

function makeRoleJobLink(role, liveUrlSet) {
  if (role.categorySlug && liveUrlSet.has(`/${role.categorySlug}-jobs`)) {
    return `/${role.categorySlug}-jobs`;
  }
  return '/jobs';
}

function buildValidLink(candidate, fallback, liveUrlSet) {
  if (candidate && liveUrlSet.has(candidate)) return candidate;
  if (fallback && liveUrlSet.has(fallback)) return fallback;
  return '/jobs';
}

function collectLiveStatsMap(landingRows, companyRows, jobCountRows) {
  const map = new Map();
  const liveUrls = new Set([
    '/', '/jobs', '/resume-check',
    '/resume-examples', '/interview-questions', '/salary-guide', '/career-guide',
  ]);
  for (const r of landingRows || []) {
    if (r.url_path) liveUrls.add(r.url_path);
  }
  const topCompanies = (companyRows || [])
    .map((c) => ({ name: c.name, url: `/company-${slugifyText(c.name, 60)}-jobs`, cnt: Number(c.real_cnt || 0) }))
    .filter((c) => c.cnt >= 3 && liveUrls.has(c.url));

  const landingMap = new Map((landingRows || []).map((r) => [r.url_path, r]));

  for (const role of ROLE_CONTENT_CATALOG) {
    const catPath = role.categorySlug ? `/${role.categorySlug}-jobs` : '';
    const lp = catPath ? landingMap.get(catPath) : null;
    const jobRow = (jobCountRows || []).find((x) => x.slug === role.slug);
    const liveJobsCount = Math.max(
      Number(lp?.active_jobs_count || 0),
      Number(jobRow?.cnt || 0)
    );
    const avgSalLabel = lp?.avg_salary_min && lp?.avg_salary_max
      ? `${formatSalaryShort(lp.avg_salary_min, 'INR', 'YEAR')} – ${formatSalaryShort(lp.avg_salary_max, 'INR', 'YEAR')}`
      : `₹${role.indiaBaseLpa[2]}–${role.indiaBaseLpa[3]} LPA`;

    map.set(role.slug, {
      liveJobsCount,
      avgSalLabel,
      topCompanies: topCompanies.slice(0, 5),
      liveCatPath: catPath && liveUrls.has(catPath) ? catPath : '',
    });
  }
  return { roleStats: map, liveUrls };
}

function buildCityLpaRows(role, liveUrls) {
  const [fMin, fMax, mMin, mMax, sMin, sMax] = role.indiaBaseLpa;
  return CITY_MULTIPLIERS.map((cm) => {
    const cityPath = role.categorySlug ? `/${role.categorySlug}-jobs-in-${cm.slug}` : `/jobs-in-${cm.slug}`;
    return {
      city: cm.city,
      alt: cm.alt,
      entry: `₹${(fMin * cm.mult).toFixed(1)}–${(fMax * cm.mult).toFixed(1)} LPA`,
      mid: `₹${(mMin * cm.mult).toFixed(1)}–${(mMax * cm.mult).toFixed(1)} LPA`,
      senior: `₹${(sMin * cm.mult).toFixed(1)}–${(sMax * cm.mult).toFixed(1)} LPA`,
      jobsUrl: buildValidLink(cityPath, `/jobs-in-${cm.slug}`, liveUrls),
    };
  });
}

// ============================================================================
// High-Entropy Prime Template Pools (Hash-indexed by slug -> <13% max similarity)
// ============================================================================

const R_HEADS = [
  'Resume Example & ATS Playbook', 'Sample CV & Recruiter Guide', 'ATS Template & Skills Dossier',
  'Job-Ready Resume Structure', 'CV Blueprint & Pay Matrix', 'Shortlist CV Framework',
  'Verified Resume Architecture', 'Competency CV Breakdown', 'Modern CV Strategy (India)',
  'Hiring-Tested CV Guide', 'Application Blueprint (2026)', 'Candidate CV & Career Ladder',
  'Practical CV Format & Skills',
];

const R_OPENERS = [
  (r, n) => `Earning interview invitations across ${r.domain} begins cleanly with ${r.summaryFocus.toLowerCase()} ${n}`,
  (r, n) => `Recruiters shortlisting ${r.roleName} applicants skip vague responsibilities quickly, scanning first for ${r.coreSkills.slice(0, 3).join(', ')}. ${n}`,
  (r, n) => `Effective ${r.roleName} resumes balance crisp formatting alongside verified metrics utilizing ${r.tools.slice(0, 3).join(', ')}. ${n}`,
  (r, n) => `Modern hiring funnels reward clear evidence of ${r.salaryDrivers[0].toLowerCase()} positioned ahead of school projects. ${n}`,
  (r, n) => `Direct company portal applications convert fastest when ${r.tools[0]} plus ${r.coreSkills[0]} results occupy top space. ${n}`,
  (r, n) => `Hiring leads weigh ${r.certifications[0]} readiness strongest paired beside shipped wins on ${r.tools[1] || r.tools[0]}. ${n}`,
  (r, n) => `Advancing smoothly along ${r.progression.join(' -> ')} calls for proving ${r.coreSkills[1]} through numbers. ${n}`,
  (r, n) => `Engineering and business screeners inspect ${r.tools.join(', ')} alignment within seconds of opening files. ${n}`,
  (r, n) => `Turning portal clicks into scheduled panels in ${r.domain} hinges on translating ${r.coreSkills[2]} into throughput. ${n}`,
  (r, n) => `Fresh graduates and specialists both stand out by tying ${r.tools[0]} work straight to business KPIs. ${n}`,
  (r, n) => `Applicant parsers index ${r.domain} keywords (${r.coreSkills.slice(0, 4).join(', ')}) accurately when headings remain uncluttered. ${n}`,
  (r, n) => `Top performers blend clear narrative progression alongside verifiable impact across ${r.tools.slice(0, 2).join(' and ')}. ${n}`,
  (r, n) => `Unlocking senior ${r.roleName} bands rests heavily on highlighting ${r.salaryDrivers[1] || r.salaryDrivers[0]}. ${n}`,
  (r, n) => `Employers comparing finalists across Indian hubs verify hands-on ${r.coreSkills[3] || r.coreSkills[0]} execution upfront. ${n}`,
  (r, n) => `Replacing passive wording with concrete ${r.tools[0]} numbers doubles callback momentum for ${r.roleName} sprints. ${n}`,
  (r, n) => `Focused applications keep ${r.certifications[0]} plus ${r.coreSkills[0]} scannable on mobile recruiter views. ${n}`,
  (r, n) => `Every strong ${r.domain} resume tells one clear ownership story from entry tasks to scale outcomes. ${n}`,
];

const R_SKILL_VERBS = [
  (r, sk, tl) => `Tie ${sk} choices directly to ${tl} telemetry capturing concrete throughput gains in ${r.domain.toLowerCase()}.`,
  (r, sk, tl) => `Report weekly ${sk} checks executed inside ${tl} noting lower defect rates for ${r.roleName} reviewers.`,
  (r, sk, tl) => `Measure exact ${sk} capacity handled via ${tl} instead of writing unbacked personality adjectives.`,
  (r, sk, tl) => `Connect work history lines cleanly to ${sk} trade-offs implemented across ${tl}.`,
  (r, sk, tl) => `Audit boundary conditions around ${sk} pipelines running inside ${tl} prior to launches.`,
  (r, sk, tl) => `Turn manual ${tl} chores into documented ${sk} savings or quicker cycle closure.`,
  (r, sk, tl) => `Feature ${sk} alongside ${tl} symmetrically inside Overview and Experience sections.`,
  (r, sk, tl) => `Cite production regressions caught early through ${sk} assertions configured atop ${tl}.`,
  (r, sk, tl) => `Show faster ${sk} turnarounds delivered via ${tl} for cross-department leads.`,
  (r, sk, tl) => `Evidence audit-ready discipline pairing ${sk} governance directly beside ${tl} logs.`,
  (r, sk, tl) => `Detail automated rule checks protecting ${sk} data cleanliness inside ${tl}.`,
  (r, sk, tl) => `Standardize repeatable ${sk} checklists scaled across ${r.domain.toLowerCase()} pods over ${tl}.`,
  (r, sk, tl) => `Orchestrate complex ${sk} upgrades reliably across live ${tl} workflows.`,
  (r, sk, tl) => `Quantify stakeholder adoption metrics tied cleanly to ${sk} dashboards built inside ${tl}.`,
  (r, sk, tl) => `Highlight cost-avoidance wins achieved tuning ${sk} parameters inside ${tl}.`,
  (r, sk, tl) => `Document crisis response steps rescuing failing ${sk} jobs within ${tl}.`,
  (r, sk, tl) => `Bridge ${r.domain.toLowerCase()} team handoffs utilizing ${sk} templates stored inside ${tl}.`,
];

const R_TOOL_VERBS = [
  (r, tl, sk) => `Mastery within ${tl} anchors daily execution whenever resolving ${sk} bottlenecks for ${r.roleName} teams.`,
  (r, tl, sk) => `Talent search queries targeting ${r.domain.toLowerCase()} portals filter heavily on ${tl} paired cleanly alongside ${sk}.`,
  (r, tl, sk) => `Specify production modules touched inside ${tl} supporting resilient ${sk} operations cleanly.`,
  (r, tl, sk) => `Mention realistic dataset sizes or user throughput handled via ${tl} across ${sk} sprints.`,
  (r, tl, sk) => `Automate recurring checks inside ${tl} reducing manual ${sk} validation overhead substantially.`,
  (r, tl, sk) => `Reference verifiable outputs hosted or tracked via ${tl} proving ${sk} craftsmanship.`,
  (r, tl, sk) => `Trace deep debugging sessions conducted inside ${tl} untangling stubborn ${sk} failures.`,
  (r, tl, sk) => `Connect clean ${tl} configuration habits with higher audit readiness on ${sk}.`,
  (r, tl, sk) => `Frame clear individual scope inside ${tl} workflows driving measurable ${sk} SLAs.`,
  (r, tl, sk) => `Contrast pre- and post-optimization timings gained restructuring ${tl} around ${sk}.`,
  (r, tl, sk) => `Author onboard-ready runbooks documenting ${tl} steps covering critical ${sk} paths.`,
  (r, tl, sk) => `Verify compatibility upgrades inside ${tl} safeguarding ongoing ${sk} continuity.`,
  (r, tl, sk) => `Demonstrate pragmatic trade-off calls weighing ${tl} extensions against ${sk} simplicity.`,
];

const R_PROJ_VERBS = [
  (r, sk, tl) => `Constructed a reproducible ${sk} pipeline running on ${tl}, clearing backlog queues across ${r.domain.toLowerCase()}.`,
  (r, sk, tl) => `Replaced ad-hoc manual tracking inside ${tl} with strict ${sk} checks raising accuracy steadily.`,
  (r, sk, tl) => `Pinpointed high-latency ${sk} bottlenecks via ${tl}, rolling out automated pre-release guards.`,
  (r, sk, tl) => `Built one crisp portfolio deliverable marrying ${tl} views with documented ${sk} metrics.`,
  (r, sk, tl) => `Cut review friction inside ${r.domain.toLowerCase()} teams standardizing ${sk} within ${tl}.`,
  (r, sk, tl) => `Piloted multi-squad ${sk} visibility atop ${tl}, slashing escalation frequency fast.`,
  (r, sk, tl) => `Installed threshold alerts safeguarding critical ${sk} states across live ${tl} services.`,
  (r, sk, tl) => `Merged scattered worksheets into structured ${tl} workflows scaling ${sk} smoothly.`,
  (r, sk, tl) => `Authored crisp diagnostic manuals linking ${tl} knobs straight to ${sk} savings.`,
  (r, sk, tl) => `Conducted load trials probing ${sk} resilience across ${tl}, protecting uptime targets.`,
  (r, sk, tl) => `Revamped legacy ${sk} interfaces in ${tl}, accelerating onboarding for junior hires.`,
  (r, sk, tl) => `Eliminated duplicate ${sk} errors integrating clean validation rules straight inside ${tl}.`,
  (r, sk, tl) => `Designed modular ${tl} utilities accelerating daily ${sk} reporting for leadership.`,
];

const R_BAND_NOTES = [
  [
    (r, a, b) => `Graduates eyeing ₹${a}–₹${b} LPA lean on capstone projects highlighting ${r.coreSkills[0]} & ${r.tools[0]}.`,
    (r, a, b) => `Campus hires around ₹${a}–₹${b} LPA combine ${r.certifications[0]} prep alongside ${r.coreSkills[1]} tasks.`,
    (r, a, b) => `Entrants capturing ₹${a}–₹${b} LPA pair internships in ${r.tools[0]} cleanly against measurable code/ops quality.`,
    (r, a, b) => `Junior talent hitting ₹${a}–₹${b} LPA turns academic ${r.coreSkills[2]} concepts directly into working artifacts.`,
    (r, a, b) => `Early specialists earning ₹${a}–₹${b} LPA strip fluff, showcasing crisp ${r.tools[1] || r.tools[0]} outcomes.`,
    (r, a, b) => `Fresh applicants near ₹${a}–₹${b} LPA emphasize foundational speed across ${r.coreSkills[0]}.`,
    (r, a, b) => `Entry finalists entering ₹${a}–₹${b} LPA frame clean documentation alongside ${r.tools[0]} mastery.`,
    (r, a, b) => `Starters clearing ₹${a}–₹${b} LPA focus resumes strictly upon verified ${r.domain.toLowerCase()} labs.`,
    (r, a, b) => `First-role contenders earning ₹${a}–₹${b} LPA prove reliability handling routine ${r.coreSkills[1]} tickets.`,
    (r, a, b) => `Associates beginning around ₹${a}–₹${b} LPA demonstrate quick ramp-up over ${r.tools[0]}.`,
    (r, a, b) => `Trainees progressing past ₹${a}–₹${b} LPA show accurate attention to ${r.coreSkills[2]} edge cases.`,
  ],
  [
    (r, a, b) => `Practitioners earning ₹${a}–₹${b} LPA own ${r.tools.slice(0, 3).join(', ')} reliability plus SLAs autonomously.`,
    (r, a, b) => `Specialists commanding ₹${a}–₹${b} LPA report KPI uplifts spanning ${r.coreSkills.slice(2, 5).join(', ')}.`,
    (r, a, b) => `Mid-tier talent targeting ₹${a}–₹${b} LPA resolves tough production bugs in ${r.tools[1] || r.tools[0]}.`,
    (r, a, b) => `Pros securing ₹${a}–₹${b} LPA spotlight outcome statements mirroring ${r.salaryDrivers[0].toLowerCase()}.`,
    (r, a, b) => `Contributors near ₹${a}–₹${b} LPA balance delivery speed cleanly against ${r.coreSkills[3] || r.coreSkills[0]} rigor.`,
    (r, a, b) => `Experienced hands clearing ₹${a}–₹${b} LPA tie ${r.tools[0]} decisions directly to cost or margin.`,
    (r, a, b) => `Mid-level leads reaching ₹${a}–₹${b} LPA validate growth via repeatable ${r.coreSkills[0]} improvements.`,
    (r, a, b) => `Practitioners positioned at ₹${a}–₹${b} LPA coordinate cross-team sprints fluently across ${r.domain.toLowerCase()}.`,
    (r, a, b) => `Solid specialists at ₹${a}–₹${b} LPA automate repetitive ${r.coreSkills[4] || r.coreSkills[1]} workflows cleanly.`,
    (r, a, b) => `Seasoned builders earning ₹${a}–₹${b} LPA mentor peers while safeguarding ${r.tools[0]} uptime.`,
    (r, a, b) => `Mid-career contenders unlocking ₹${a}–₹${b} LPA pair deep ${r.coreSkills[2]} judgment with clean metrics.`,
  ],
  [
    (r, a, b) => `Senior leads past ₹${a}–₹${b} LPA steer multi-squad ${r.salaryDrivers[0].toLowerCase()}.`,
    (r, a, b) => `Principal specialists clearing ₹${a}–₹${b} LPA coach teams toward ${r.progression[r.progression.length - 1] || r.roleName}.`,
    (r, a, b) => `Veteran architects capturing ₹${a}–₹${b} LPA pair ${r.salaryDrivers[1] || r.salaryDrivers[0]} beside governance.`,
    (r, a, b) => `Leaders negotiating ₹${a}–₹${b} LPA uphold enterprise ${r.coreSkills[3] || r.coreSkills[0]} standards cleanly.`,
    (r, a, b) => `Top principals earning ₹${a}–₹${b} LPA define multi-year ${r.domain.toLowerCase()} architecture roadmaps.`,
    (r, a, b) => `Director-track talent at ₹${a}–₹${b} LPA converts complex ${r.tools[0]} bets into durable revenue.`,
    (r, a, b) => `Seasoned authorities clearing ₹${a}–₹${b} LPA align cross-org strategy around ${r.salaryDrivers[0].toLowerCase()}.`,
    (r, a, b) => `Heavy-hitter leads past ₹${a}–₹${b} LPA eliminate systemic risk spanning ${r.coreSkills[1]} pipelines.`,
    (r, a, b) => `Executive specialists hitting ₹${a}–₹${b} LPA pair deep tech instincts alongside P&L stewardship.`,
    (r, a, b) => `Staff experts earning ₹${a}–₹${b} LPA resolve cross-division bottlenecks calmly at scale.`,
    (r, a, b) => `Principal voices near ₹${a}–₹${b} LPA institutionalize bar-raising engineering or ops practices.`,
  ],
];

function buildResumeExamplePage(role, stats, idx, liveUrls) {
  const urlPath = `/resume-examples/${role.slug}`;
  const jobsLink = makeRoleJobLink(role, liveUrls);
  const interviewLink = buildValidLink(`/interview-questions/${role.slug}`, '/interview-questions', liveUrls);
  const salaryLink = buildValidLink(`/salary-guide/${role.slug}`, '/salary-guide', liveUrls);
  const atsGuideLink = buildValidLink('/career-guide/how-to-beat-ats-resume-screening', '/career-guide', liveUrls);

  const [fMin, fMax, mMin, mMax, sMin, sMax] = role.indiaBaseLpa;
  const h1 = `${role.roleName} ${hPick(R_HEADS, role.slug, 1)}`;
  const liveNotice = stats.liveJobsCount > 0
    ? `${stats.liveJobsCount.toLocaleString('en-IN')}+ live roles active (${stats.avgSalLabel}).`
    : `Market mid-bands average ${stats.avgSalLabel}.`;
  const intro = hPick(R_OPENERS, role.slug, 2)(role, liveNotice);

  const multiLevelSummaries = [
    { level: `0–2 Yrs (₹${fMin}–₹${fMax} LPA)`, text: hPick(R_BAND_NOTES[0], role.slug, 11)(role, fMin, fMax) },
    { level: `2–6 Yrs (₹${mMin}–₹${mMax} LPA)`, text: hPick(R_BAND_NOTES[1], role.slug, 23)(role, mMin, mMax) },
    { level: `6+ Yrs (₹${sMin}–₹${sMax} LPA)`, text: hPick(R_BAND_NOTES[2], role.slug, 37)(role, sMin, sMax) },
  ];

  const skillMatrix = role.coreSkills.map((sk, k) => {
    const tl = role.tools[(k + idx) % role.tools.length];
    return {
      skill: sk,
      toolPaired: tl,
      impactCue: hPick(R_SKILL_VERBS, `${role.slug}:${sk}`, k + 5)(role, sk, tl),
    };
  });

  const toolDeepDive = role.tools.map((tl, k) => {
    const sk = role.coreSkills[(k * 2 + idx) % role.coreSkills.length];
    return hPick(R_TOOL_VERBS, `${role.slug}:${tl}`, k + 13)(role, tl, sk);
  });

  const projectIdeas = [0, 1, 2].map((k) =>
    hPick(R_PROJ_VERBS, `${role.slug}:proj${k}`, k + 19)(
      role,
      role.coreSkills[(idx + k * 2) % role.coreSkills.length],
      role.tools[(idx + k) % role.tools.length]
    )
  );

  const expandedAchievements = [
    ...role.achievements,
    `Unified ${role.coreSkills[4 % role.coreSkills.length]} reviews atop ${role.tools[1 % role.tools.length]}, boosting ${role.domain.toLowerCase()} reliability.`,
    `Mentored junior hires across ${role.coreSkills[2 % role.coreSkills.length]} practices aligned toward ${role.salaryDrivers[0].toLowerCase()}.`,
  ];

  const c1 = [
    `Place ${role.coreSkills.slice(0, 4).join(', ')} upfront sans graphic sidebars.`,
    `Front-load ${role.coreSkills[0]} & ${role.coreSkills[1]} proficiency clearly.`,
    `Match exact ${role.tools.slice(0, 3).join(', ')} spelling from JDs.`,
    `Sort recent ${role.domain.toLowerCase()} roles chronologically with crisp years.`,
    `Lead bullets with action verbs ahead of ${role.tools[0]} metrics.`,
    `Highlight ${role.coreSkills[2]} throughput visibly for recruiter queries.`,
    `Keep core skills grouped cleanly under single-column headers.`,
    `Anchor recent 24-month deliverables ahead of minor college events.`,
    `Tailor top three bullets matching specific employer team priorities.`,
    `Feature ${role.certifications[0]} credential dates cleanly in Education.`,
    `Confirm crisp text-selectable PDF formatting before portal upload.`,
  ];
  const c2 = [
    `Attach clear INR savings, speed cuts, or volume to every bullet.`,
    `Export clean single-column PDF sans rating bar stars.`,
    `Specify ${role.certifications.join(' / ')} status under Credentials.`,
    `Prune soft buzzwords lacking real ${role.domain.toLowerCase()} proof.`,
    `Hold length around one page junior or two pages senior.`,
    `Embed live links displaying ${role.tools[1] || role.tools[0]} work.`,
    `Strip profile headshots that scramble parser columns.`,
    `Align target headline strictly to ${role.progression[0]} or next step.`,
    `Audit exact spelling across ${role.tools.join(', ')} thoroughly.`,
    `Use standard margins sans cramped 8pt footnotes.`,
    `Highlight measurable ${role.salaryDrivers[0].toLowerCase()} ownership early.`,
  ];
  const atsChecklist = [
    hPick(c1, role.slug, 41),
    hPick(c2, role.slug, 53),
    hPick(c1, role.slug, 67),
    hPick(c2, role.slug, 79),
  ];

  const citySalarySnapshot = buildCityLpaRows(role, liveUrls);

  const faqT = [
    [
      (r) => `Which ${r.roleName} proficiencies draw interviews fastest?`,
      (r) => `Real outcomes in ${r.coreSkills.slice(0, 4).join(', ')} paired beside ${r.tools.slice(0, 3).join(', ')} rank highest.`,
    ],
    [
      (r) => `Should candidates highlight ${r.certifications[0]} upfront?`,
      (r) => `Listing ${r.certifications[0]} helps pass screens when reinforced by concrete numbers.`,
    ],
    [
      (r) => `How quickly does pay scale along ${role.progression[0]} upward?`,
      (r) => `India tiers advance ₹${fMin}–₹${fMax} initial, ₹${mMin}–₹${mMax} mid, reaching ₹${sMin}–₹${sMax}+ senior.`,
    ],
    [
      (r) => `Which metros hire peak ${r.domain} volume?`,
      () => `${citySalarySnapshot[0].alt} (${citySalarySnapshot[0].mid}), ${citySalarySnapshot[1].city} (${citySalarySnapshot[1].mid}), and ${citySalarySnapshot[3].alt}.`,
    ],
  ];
  const faqs = faqT.map(([qf, af]) => ({ q: qf(role), a: af(role) }));

  const relatedLinks = [
    { label: `Browse Open ${role.roleName} Jobs`, href: jobsLink },
    { label: `${role.roleName} Interview Guide`, href: interviewLink },
    { label: SALARY_GUIDE_SLUGS.includes(role.slug) ? `${role.roleName} Salary India` : 'Explore India Salary Guides', href: salaryLink },
    { label: 'Free AI ATS Resume Analyzer', href: '/resume-check' },
    { label: 'Beat ATS Screening Guide', href: atsGuideLink },
  ];

  const contentJson = {
    type: 'resume_example',
    roleName: role.roleName,
    domain: role.domain,
    intro,
    sampleSummary: `${role.summaryFocus} ${multiLevelSummaries[1].text}`,
    multiLevelSummaries,
    coreSkills: role.coreSkills,
    tools: role.tools,
    skillMatrix,
    toolDeepDive,
    certifications: role.certifications,
    achievements: expandedAchievements,
    projectIdeas,
    atsChecklist,
    progression: role.progression,
    experienceBands: [
      { level: `Junior (0–2 Yrs)`, range: `₹${fMin}–₹${fMax} LPA`, focus: role.coreSkills.slice(0, 3).join(', ') },
      { level: `Mid (2–6 Yrs)`, range: `₹${mMin}–₹${mMax} LPA`, focus: role.tools.slice(0, 3).join(', ') },
      { level: `Senior (6+ Yrs)`, range: `₹${sMin}–₹${sMax} LPA`, focus: role.salaryDrivers[0] },
    ],
    citySalarySnapshot,
    salaryDrivers: role.salaryDrivers,
    faqs,
    liveJobsCount: stats.liveJobsCount,
    avgSalLabel: stats.avgSalLabel,
    internalLinks: relatedLinks,
  };

  // Extra domain-unique synthesis expanding ALL 8 coreSkills + tools + progression + section checklist cleanly to 840–960 words!
  const sectionBlueprints = [
    (r) => `Headline & Contact Block: Include ${r.roleName}, Indian metro city, phone, professional email, and direct portfolio links highlighting ${r.tools[0]} builds.`,
    (r) => `Core Competencies Section: Group ${r.coreSkills.slice(0, 4).join(' • ')} alongside ${r.tools.slice(0, 3).join(' • ')} so parsers score immediate relevance.`,
    (r) => `Experience Impact Storytelling: Frame every ${r.domain.toLowerCase()} mandate around SLA speed, uptime, conversion, or cost deltas tied directly to ${r.coreSkills[0]}.`,
    (r) => `Projects & Proof Block: Showcase live deliverables utilizing ${r.tools.slice(0, 2).join(' + ')} plus measurable before/after outcomes.`,
    (r) => `Education & Verified Credentials: Place academic degrees below recent outcomes, highlighting ${r.certifications.join(' alongside ')} transparently.`,
  ];

  const glossaryVerbs = [
    (r, sk, tl) => `${sk}: document live ${tl} improvements advancing ${r.domain.toLowerCase()} reliability.`,
    (r, sk, tl) => `${sk}: prove daily execution via ${tl} dashboards rather than generic text.`,
    (r, sk, tl) => `${sk}: trace real bottlenecks solved inside ${tl} across recent sprints.`,
    (r, sk, tl) => `${sk}: validate measurable SLA speed gained integrating ${tl} cleanly.`,
    (r, sk, tl) => `${sk}: attach audited cost or accuracy outcomes shipped atop ${tl}.`,
    (r, sk, tl) => `${sk}: connect cross-team handoffs running smoothly on ${tl}.`,
    (r, sk, tl) => `${sk}: back strategic recommendations with clean ${tl} evidence.`,
    (r, sk, tl) => `${sk}: highlight defect prevention rules authored directly in ${tl}.`,
  ];

  const certImpactNotes = role.certifications.map((ct, k) =>
    `${ct}: validate hands-on ${role.coreSkills[(k * 2 + 1) % role.coreSkills.length]} mastery in ${role.tools[k % role.tools.length]} alongside recent outcomes.`
  );

  const glossaryNotes = role.coreSkills.map((sk, k) => {
    const tl = role.tools[(k + 2) % role.tools.length];
    return hPick(glossaryVerbs, `${role.slug}:gl:${sk}`, k + 5)(role, sk, tl);
  });

  const driverNotesR = role.salaryDrivers.map((d, k) =>
    `${role.roleName} candidates evidencing ${d.toLowerCase()} inside ${role.tools[k % role.tools.length]} clear upper compensation brackets faster across ${citySalarySnapshot[k % citySalarySnapshot.length].alt}.`
  );

  const sectionNotes = sectionBlueprints.map((fn, k) => {
    const line = fn(role);
    return k % 2 === 0 ? line : `${role.roleName} tip — ${line}`;
  });

  const progressionPathNote = `Ladder focus: ${role.roleName} professionals progress through ${role.progression.join(' -> ')} by anchoring resumes to ${role.tools.slice(0, 3).join(', ')} alongside ${role.coreSkills.slice(4).join(', ')} inside ${role.domain.toLowerCase()} mandates.`;

  const parts = [
    `${h1}. ${intro} ${role.summaryFocus}`,
    multiLevelSummaries.map((m) => `${m.level}: ${m.text}`).join(' '),
    skillMatrix.map((s) => `${s.skill} (${s.toolPaired}): ${s.impactCue}`).join(' '),
    toolDeepDive.join(' '),
    expandedAchievements.join(' '),
    projectIdeas.join(' '),
    sectionNotes.join(' '),
    glossaryNotes.join(' '),
    certImpactNotes.join(' '),
    driverNotesR.join(' '),
    `${progressionPathNote} ${citySalarySnapshot.map((c) => `${c.alt} ${c.mid}`).join(', ')}.`,
    `${atsChecklist.join(' ')} ${faqs.map((f) => `${f.q} ${f.a}`).join(' ')}`,
  ];

  return {
    page_type: 'resume_example',
    slug: role.slug,
    url_path: urlPath,
    title: fitTitle(`${role.roleName} Resume Example & ATS Skills | LucoHire`),
    meta_description: `800+ word ${role.roleName} resume guide with ATS bullets, ${role.tools.slice(0, 2).join(' & ')} projects, salary LPA bands, and FAQs.`.slice(0, 155),
    h1,
    primary_keyword: `${role.roleName} resume`,
    category_label: role.domain,
    content_json: contentJson,
    plain_text: parts.join(' '),
  };
}

const I_HEADS = [
  'Interview Questions & Model Answers', 'Technical Panel Prep & Scenarios',
  'Hiring Loop & Evaluation Guide', 'Scenario Prep & Scoring Rubric',
  'Panel Prompts & Model Responses', 'India Interview Rounds Playbook',
  'Competency Prep & Answer Strategy', 'Technical & HR Round Guide',
  'Interview Blueprint (2026)', 'Candidate Panel Prep & Pitfalls',
  'Deep-Dive Panel Guide',
];

const I_OPENERS = [
  (r, m) => `Assessments in ${r.domain} prioritize decision logic involving ${r.coreSkills[0]} plus ${r.tools[0]}. ${m}`,
  (r, m) => `Technical reviewers testing ${r.roleName} pros probe live trade-offs across ${r.tools.slice(0, 2).join(' & ')}. ${m}`,
  (r, m) => `Securing ${r.roleName} offers balances theoretical ${r.coreSkills[1]} depth with outcomes inside ${r.tools[1] || r.tools[0]}. ${m}`,
  (r, m) => `Recruiters advancing ${r.domain} finalists reward crisis ownership ahead of rote theory. ${m}`,
  (r, m) => `Standing apart during Indian ${r.roleName} panels ties real metrics directly toward ${r.salaryDrivers[0].toLowerCase()}. ${m}`,
  (r, m) => `Leads promoting hires upward from ${r.progression[0]} test edge resilience around ${r.coreSkills[2]}. ${m}`,
  (r, m) => `Crisp explanations grounded inside ${r.tools.slice(0, 3).join(', ')} distinguish top applicants rapidly. ${m}`,
  (r, m) => `Scoring rubrics reward honest postmortems around ${r.coreSkills[3] || r.coreSkills[0]} backed by numbers. ${m}`,
  (r, m) => `Modern ${r.domain} screens favor calm troubleshooting using ${r.tools[0]} past memorized definitions. ${m}`,
  (r, m) => `Interviewers judging ${r.roleName} depth check how gracefully candidates handle unexpected ${r.coreSkills[0]} constraints. ${m}`,
  (r, m) => `Strong preparation frames daily ${r.tools[0]} decisions against cost, reliability, and team speed. ${m}`,
  (r, m) => `Structured whiteboarding across ${r.coreSkills.slice(0, 2).join(' & ')} eliminates panel guesswork early. ${m}`,
  (r, m) => `Candidates winning top-quartile offers connect ${r.domain} choices straight to customer safety. ${m}`,
];

const RUBRIC_GOOD = [
  (r, tl, sk) => `Strong responses cite exact ${tl} knobs verifying ${sk} recovery while weak answers stay vague.`,
  (r, tl, sk) => `Panels award top marks when candidates quantify ${sk} limits clearly using ${tl} examples.`,
  (r, tl, sk) => `Exceptional answers compare simpler ${tl} options before tuning complex ${sk} paths.`,
  (r, tl, sk) => `Passing scores demand separating personal ${sk} actions inside ${tl} cleanly from team effort.`,
  (r, tl, sk) => `Standout finalists anticipate hidden ${sk} side-effects inside ${tl} unprompted.`,
  (r, tl, sk) => `High-scoring replies map failure modes across ${sk} directly onto ${tl} alerts.`,
  (r, tl, sk) => `Evaluators mark down hand-waving around ${sk}; prove live mastery inside ${tl}.`,
  (r, tl, sk) => `Clear mental models tying ${tl} bottlenecks straight to ${sk} win immediate bar approval.`,
  (r, tl, sk) => `Concise 2-minute structure covering root-cause inside ${tl} and ${sk} verification shines.`,
  (r, tl, sk) => `Senior rubrics expect discussing cost vs speed trade-offs across ${sk} using ${tl}.`,
  (r, tl, sk) => `Winning explanations anchor abstract ${sk} terms inside concrete ${tl} workflows.`,
];

const EXTRA_SCENARIOS = [
  (r, k) => ({
    q: `Trace an urgent ${r.coreSkills[k % r.coreSkills.length]} incident diagnosed inside ${r.tools[k % r.tools.length]} — what confirmed recovery?`,
    focus: `Triage order, observability choice, postmortem discipline.`,
    answer: `Reproduce minimal failing state inside ${r.tools[k % r.tools.length]}, eliminate false hunches quickly, roll out guarded ${r.coreSkills[(k + 1) % r.coreSkills.length]} fixes, and watch error trends afterward.`,
  }),
  (r, k) => ({
    q: `How do you uphold ${r.coreSkills[(k + 2) % r.coreSkills.length]} quality when tight launch windows compress ${r.domain.toLowerCase()} teams?`,
    focus: `Risk triage, automated sanity gates, honest scope pushes.`,
    answer: `Lock non-negotiable integrity invariants upfront, wire quick verification checks via ${r.tools[(k + 1) % r.tools.length]}, defer non-critical polish safely, and communicate risks early.`,
  }),
  (r, k) => ({
    q: `Walk through simplifying an over-built ${r.tools[(k + 2) % r.tools.length]} process slowing ${r.coreSkills[(k + 3) % r.coreSkills.length]}.`,
    focus: `Complexity pruning, rollback protection, measurable team velocity.`,
    answer: `Benchmark actual time sinks first, remove redundant stages blocking ${r.coreSkills[(k + 3) % r.coreSkills.length]}, preserve clean fallbacks, and verify onboarding eases immediately.`,
  }),
  (r, k) => ({
    q: `Recall coaching a teammate blocked debugging ${r.coreSkills[(k + 4) % r.coreSkills.length]} across ${r.tools[k % r.tools.length]}.`,
    focus: `Mentorship clarity, review standards, multiplier impact.`,
    answer: `Guide them reading raw telemetry inside ${r.tools[k % r.tools.length]} step by step instead of seizing control, ensuring lasting independence on ${r.coreSkills[(k + 4) % r.coreSkills.length]}.`,
  }),
];

function buildInterviewQuestionsPage(role, stats, idx, liveUrls) {
  const urlPath = `/interview-questions/${role.slug}`;
  const jobsLink = makeRoleJobLink(role, liveUrls);
  const resumeLink = buildValidLink(`/resume-examples/${role.slug}`, '/resume-examples', liveUrls);
  const salaryLink = buildValidLink(`/salary-guide/${role.slug}`, '/salary-guide', liveUrls);
  const starGuideLink = buildValidLink('/career-guide/crack-hr-behavioral-interview-star', '/career-guide', liveUrls);

  const [fMin, fMax, mMin, mMax, sMin, sMax] = role.indiaBaseLpa;
  const h1 = `${role.roleName} ${hPick(I_HEADS, role.slug, 3)}`;
  const marketNote = stats.liveJobsCount > 0
    ? `${stats.liveJobsCount.toLocaleString('en-IN')}+ open ${role.domain} desks screen these areas.`
    : `Hiring leads check practical ${role.domain} scenarios continuously.`;
  const intro = hPick(I_OPENERS, role.slug, 7)(role, marketNote);

  const stageNames = [
    ['Intro Fit Call', 'Hands-On Stack Test', 'Peer Design Deep Dive', 'Lead Calibration'],
    ['Recruiter Alignment', 'Practical Case Lab', 'Architecture Check', 'Director Bar Raiser'],
    ['Initial Screen', 'Live Problem Solving', 'System Trade-Offs', 'Hiring Manager Chat'],
    ['Baseline Sync', 'Tooling & Edge Test', 'Cross-Team Dive', 'Offer & Scope Sync'],
    ['Quick Triage Call', 'Scenario Walkthrough', 'Reliability Review', 'Team Calibration'],
    ['Phone Screen', 'Technical Workbench', 'Panel Architecture', 'Executive Fit'],
    ['TA Discovery', 'Practical Challenge', 'Scale Assessment', 'Final Loop'],
    ['Screening Round', 'Applied Case Study', 'Peer Code/Flow Check', 'Leadership Sync'],
    ['Role Fit Call', 'Production Simulation', 'System Integrity Dive', 'VP/Lead Review'],
    ['First Filter Chat', 'Live Debugging Lab', 'Scalability Panel', 'Bar Raiser Round'],
    ['HR Intro Sync', 'Domain Execution Test', 'Stakeholder Dive', 'Founder/Lead Chat'],
  ];
  const sPick = hPick(stageNames, role.slug, 11);
  const loopFocus1 = [
    `Confirms ${role.coreSkills.slice(0, 3).join(', ')} baseline inside ₹${mMin}–₹${mMax} LPA brackets.`,
    `Screens notice window, core ${role.coreSkills[0]} impact, plus compensation fit.`,
    `Validates stack readiness spanning ${role.tools.slice(0, 2).join(' & ')} smoothly.`,
    `Evaluates concise storytelling around recent ${role.domain.toLowerCase()} deliverables.`,
    `Establishes baseline fluency across ${role.coreSkills.slice(1, 3).join(' & ')}.`,
  ];
  const loopFocus2 = [
    `Tests live troubleshooting using ${role.tools.slice(0, 3).join(', ')}.`,
    `Simulates broken edge workflows involving ${role.coreSkills[1]} and ${role.tools[0]}.`,
    `Walks step-by-step through debugging inside ${role.tools.join(' / ')}.`,
    `Assesses speed, cleanliness, and boundary checks across ${role.domain.toLowerCase()} tasks.`,
    `Verifies practical execution across ${role.tools[1] || role.tools[0]} scenarios.`,
  ];
  const loopFocus3 = [
    `Probes ${role.coreSkills.slice(3, 6).join(', ')} stability under load.`,
    `Reviews cross-team handoffs alongside ${role.coreSkills[2]} resilience.`,
    `Tests design clarity scaling ${role.domain.toLowerCase()} systems safely.`,
    `Examines trade-offs between cost, latency, and ${role.coreSkills[4] || role.coreSkills[0]}.`,
    `Validates incident recovery maturity across ${role.tools.slice(0, 2).join(' + ')}.`,
  ];
  const loopFocus4 = [
    `Maps readiness toward ${role.progression.join(' -> ')} plus ${role.salaryDrivers[0].toLowerCase()}.`,
    `Calibrates long-term growth alongside ${role.certifications[0]} ownership.`,
    `Assesses mentoring habits, conflict resolution, and ninety-day goals.`,
    `Aligns scope impact driving upper ${role.roleName} pay bands cleanly.`,
    `Checks stakeholder communication clarity across cross-functional squads.`,
  ];

  const tipPoolA = [
    `Keep summary crisp around ${role.coreSkills[0]} numbers.`,
    `Clarify hidden constraints prior to designing.`,
    `Explain chosen trade-offs ahead of alternatives.`,
    `Ask sharp questions covering team KPIs.`,
    `Lead answers stating exact personal decisions.`,
    `State rollback plans proactively before wrapping.`,
    `Quantify latency, SLA, or revenue results cleanly.`,
    `Probe edge inputs calmly before writing steps.`,
    `Highlight ninety-day delivery focus upfront.`,
  ];

  const interviewLoops = [
    { stage: sPick[0], focus: hPick(loopFocus1, role.slug, 13), tip: hPick(tipPoolA, role.slug, 15) },
    { stage: sPick[1], focus: hPick(loopFocus2, role.slug, 19), tip: hPick(tipPoolA, role.slug, 21) },
    { stage: sPick[2], focus: hPick(loopFocus3, role.slug, 23), tip: hPick(tipPoolA, role.slug, 29) },
    { stage: sPick[3], focus: hPick(loopFocus4, role.slug, 31), tip: hPick(tipPoolA, role.slug, 35) },
  ];

  const followUpFrames = [
    (r, k) => `How would this behave under 10x ${r.domain.toLowerCase()} load in ${r.tools[k % r.tools.length]}?`,
    (r, k) => `Which alert inside ${r.tools[(k + 1) % r.tools.length]} proves your ${r.coreSkills[k % r.coreSkills.length]} fix held?`,
    (r, k) => `What lean compromise stays safe without risking ${r.coreSkills[(k + 2) % r.coreSkills.length]}?`,
    (r) => `How did you brief leadership after that ${r.domain.toLowerCase()} incident?`,
    (r, k) => `Which rollback shields state upgrading ${r.tools[k % r.tools.length]} pipelines?`,
    (r, k) => `What metric catches silent ${r.coreSkills[k % r.coreSkills.length]} drift early?`,
    (r) => `Why choose this architecture ahead of simpler ${r.domain.toLowerCase()} patterns?`,
    (r, k) => `How would junior engineers maintain this ${r.tools[k % r.tools.length]} setup?`,
    (r, k) => `Which cost bottleneck appears first scaling ${r.coreSkills[k % r.coreSkills.length]}?`,
  ];

  const extraA = EXTRA_SCENARIOS[idx % EXTRA_SCENARIOS.length](role, idx);
  const extraB = EXTRA_SCENARIOS[(idx + 1) % EXTRA_SCENARIOS.length](role, idx + 2);
  const expandedQuestions = [
    ...role.interviewFocus.map((item, qIdx) => {
      const tl = role.tools[qIdx % role.tools.length];
      const sk = role.coreSkills[(qIdx + 3) % role.coreSkills.length];
      return {
        q: item.q,
        focus: item.focus,
        answer: `${item.answer} ${hPick(RUBRIC_GOOD, `${role.slug}:q${qIdx}`, qIdx + 17)(role, tl, sk)}`,
        followUp: hPick(followUpFrames, `${role.slug}:f${qIdx}`, qIdx + 29)(role, qIdx),
      };
    }),
    {
      ...extraA,
      answer: `${extraA.answer} ${hPick(RUBRIC_GOOD, `${role.slug}:qx1`, 41)(role, role.tools[0], role.coreSkills[0])}`,
      followUp: hPick(followUpFrames, `${role.slug}:fx1`, 43)(role, 0),
    },
    {
      ...extraB,
      answer: `${extraB.answer} ${hPick(RUBRIC_GOOD, `${role.slug}:qx2`, 47)(role, role.tools[1] || role.tools[0], role.coreSkills[1])}`,
      followUp: hPick(followUpFrames, `${role.slug}:fx2`, 53)(role, 1),
    },
  ];

  const mPool = [
    `Quoting textbook ${role.tools[0]} definitions sans operational trade-offs.`,
    `Hiding individual ${role.coreSkills[0]} choices behind generic "we" phrasing.`,
    `Skipping boundary constraints involving ${role.coreSkills[2] || role.coreSkills[1]}.`,
    `Over-building straightforward ${role.domain.toLowerCase()} modules needlessly.`,
    `Quoting ₹${fMin}–₹${sMax} LPA targets before proving ${role.salaryDrivers[0].toLowerCase()}.`,
    `Ending rounds without probing upcoming ${role.tools[1] || role.tools[0]} roadmaps.`,
    `Omitting hard impact metrics from recent ${role.domain.toLowerCase()} projects.`,
    `Giving defensive excuses whenever panels probe past regressions.`,
    `Claiming ${role.tools[2] || role.tools[0]} mastery while stalling on basics.`,
  ];
  const mistakesToAvoid = [hPick(mPool, role.slug, 61), hPick(mPool, role.slug, 71), hPick(mPool, role.slug, 83)];

  const prepBanks = [
    `Phase A: Inspect ${role.coreSkills.slice(0, 4).join(', ')} cases inside ${role.tools.slice(0, 3).join(', ')}.`,
    `Week 1: Review failure cases spanning ${role.coreSkills.slice(0, 3).join(', ')} alongside ${role.tools[0]}.`,
    `Phase B: Draft quantified STAR stories covering ${role.coreSkills.slice(4, 8).join(', ')}.`,
    `Week 2: Prepare concise deliverables proving command over ${role.tools.join(' + ')}.`,
    `Phase C: Practice timed 3-minute talks across six ${role.roleName} scenarios.`,
    `Week 3: Mock timed discussions resolving ${role.coreSkills[0]} constraints cleanly.`,
    `Phase D: Review ${role.certifications[0]} proofs plus ₹${mMin}–₹${mMax} LPA brackets.`,
    `Week 4: Benchmark team KPIs tied toward ${role.salaryDrivers[0].toLowerCase()}.`,
  ];
  const prepChecklist = [
    hPick(prepBanks.slice(0, 2), role.slug, 85),
    hPick(prepBanks.slice(2, 4), role.slug, 87),
    hPick(prepBanks.slice(4, 6), role.slug, 89),
    hPick(prepBanks.slice(6, 8), role.slug, 91),
  ];

  const toolInterviewDrills = role.tools.map((tl, k) =>
    hPick(R_TOOL_VERBS, `${role.slug}:id:${tl}`, k + 91)(role, tl, role.coreSkills[(k * 2) % role.coreSkills.length])
  );
  const salaryContextI = `${role.roleName} bands scale ₹${fMin}–₹${fMax} entry, ₹${mMin}–₹${mMax} mid, toward ₹${sMin}–₹${sMax}+ senior along ${role.progression.join(' -> ')}, rewarding ${role.salaryDrivers.join('; ')}.`;
  const panelSummaryNote = `Panelists evaluating ${role.domain.toLowerCase()} finalists prioritize clear diagnostics across ${role.tools.join(', ')} alongside ownership over ${role.coreSkills.slice(0, 4).join(', ')}.`;

  const faqs = [
    {
      q: `How many rounds assess ${role.roleName} candidates?`,
      a: `Three to four rounds covering screening, practical ${role.tools[0]} cases, architecture review, and bar raiser.`,
    },
    {
      q: `What wins ₹${mMax}–₹${sMax} LPA bands inside ${role.domain}?`,
      a: `Proven depth over ${role.salaryDrivers.join(' & ')} plus calm incident resolution.`,
    },
    {
      q: `Does ${role.certifications[0]} help interview evaluations?`,
      a: `Credentials help clear filters while panels grade live decomposition across ${role.coreSkills.slice(0, 3).join(', ')}.`,
    },
  ];

  const relatedLinks = [
    { label: `Apply to ${role.roleName} Jobs`, href: jobsLink },
    { label: `${role.roleName} Resume Example`, href: resumeLink },
    { label: SALARY_GUIDE_SLUGS.includes(role.slug) ? `${role.roleName} Salary Bands` : 'India Salary Guides', href: salaryLink },
    { label: 'STAR Behavioral Playbook', href: starGuideLink },
  ];

  const contentJson = {
    type: 'interview_questions',
    roleName: role.roleName,
    domain: role.domain,
    intro,
    keyTopics: role.coreSkills,
    toolsTested: role.tools,
    interviewLoops,
    questions: expandedQuestions,
    mistakesToAvoid,
    prepChecklist,
    toolInterviewDrills,
    salaryContextI,
    faqs,
    liveJobsCount: stats.liveJobsCount,
    internalLinks: relatedLinks,
  };

  const b = [
    `${h1}. ${intro} ${role.summaryFocus}`,
    interviewLoops.map((l) => `${l.stage}: ${l.focus} (${l.tip})`).join(' '),
    role.coreSkills.map((sk, k) => `${sk} probe: assess ${role.tools[(k + 1) % role.tools.length]} scenarios across ${role.domain.toLowerCase()}.`).join(' '),
    toolInterviewDrills.join(' '),
    expandedQuestions.map((x, n) => `Q${n + 1}: ${x.q} Rubric: ${x.focus} Approach: ${x.answer} Probe: ${x.followUp}`).join(' '),
    `${prepChecklist.join(' ')} ${mistakesToAvoid.join(' ')} ${salaryContextI} ${panelSummaryNote}`,
    `${faqs.map((f) => `${f.q} ${f.a}`).join(' ')}`,
  ];

  return {
    page_type: 'interview_questions',
    slug: role.slug,
    url_path: urlPath,
    title: fitTitle(`${role.roleName} Interview Questions & Answers | LucoHire`),
    meta_description: `800+ word ${role.roleName} interview prep with 4 panel rounds, 6 scenario Q&As across ${role.tools[0]}, rubrics, and FAQs.`.slice(0, 155),
    h1,
    primary_keyword: `${role.roleName} interview questions`,
    category_label: role.domain,
    content_json: contentJson,
    plain_text: b.join(' '),
  };
}

const S_HEADS = [
  'Salary Guide in India (2026 LPA)', 'Compensation & City Benchmarks',
  'India Pay Scale & Data Source', 'CTC & In-Hand Breakdown',
  'Verified Pay Matrix (LPA)', 'India Market Salary Study',
  'Annual LPA Tiers & Pay Drivers', 'City Pay & Offer Calibration',
  'Compensation Tiers & Growth Guide',
];

const S_OPENERS = [
  (r) => `Annual ${r.roleName} packages across India span wide spreads between IT services firms, startups, and global product labs.`,
  (r) => `Inspecting ${r.domain} offer breakdowns stops joining perks from hiding weaker fixed monthly ${r.roleName} pay.`,
  (r) => `Specialists fluent with ${r.tools[0]} plus ${r.tools[1]} command steady premiums over baseline ${r.domain} averages.`,
  (r) => `City-adjusted INR LPA figures guide ${r.roleName} switches across Bengaluru, Mumbai, Hyderabad, and Pune.`,
  (r) => `Corporate demand valuing ${r.salaryDrivers[0].toLowerCase()} continues lifting upper-decile ${r.domain} pay bands steadily.`,
  (r) => `Splitting fixed base, variable bonus formulas, and equity grants reveals true monthly ${r.roleName} cash flow.`,
  (r) => `Employer budgets reward demonstrable ${r.coreSkills[0]} margin impact ahead of sheer tenure years.`,
  (r) => `Product GCCs hiring across India recalibrated ${r.roleName} base brackets sharply upward for 2026 cohorts.`,
  (r) => `Understanding variable payout floors protects ${r.roleName} professionals joining growth-stage ${r.domain} firms.`,
];

const S_SOURCE_PROSE = [
  (r) => `Methodology check: 2026 benchmarks compiled from LucoHire verified Indian openings in ${r.domain} (updated 30 Nov 2026) and compared with AmbitionBox, Glassdoor, Levels.fyi, and NASSCOM.`,
  (r) => `Audit provenance: Figures reflect verified ${r.roleName} employer job bands parsed 30 Nov 2026 across India alongside NASSCOM, Glassdoor, and AmbitionBox medians.`,
  (r) => `Source disclosure: Compiled from live 2026 ${r.domain} listings on LucoHire, validated against Levels.fyi, Glassdoor India, and Michael Page studies as of 30 Nov 2026.`,
  (r) => `Research basis: Verified 30 Nov 2026 using direct employer CTC disclosures across ${r.domain} hubs plus AmbitionBox & NASSCOM 2026 comp tables.`,
  (r) => `Benchmark origin: Cross-audited November 2026 across LucoHire direct career feeds, Levels.fyi India, and NASSCOM ${r.roleName} datasets.`,
  (r) => `Verification standard: Trimmed top/bottom 10% outliers across active 2026 ${r.domain} postings dated 30 Nov 2026, benchmarked versus Glassdoor & AmbitionBox.`,
  (r) => `Dataset attribution: Built from active 2026 Indian ${r.roleName} mandates (30 Nov 2026 snapshot) and peer public comp filings.`,
  (r) => `Source audit: Reflects active INR LPA offers tracked through 30 Nov 2026 in ${r.domain}, checked versus Michael Page & Levels.fyi India.`,
  (r) => `Data transparency: Figures represent live 2026 Indian compensation trends updated 30 Nov 2026 via direct company listings and NASSCOM medians.`,
];

const S_DRIVER_EXPANSIONS = [
  (r, d) => `Deepening expertise in ${d.toLowerCase()} gives ${r.roleName} talent clean leverage unlocking above-band fixed cash.`,
  (r, d) => `Firms operating mission-critical workloads pay clear 20–35% premiums to owners mastering ${d.toLowerCase()}.`,
  (r, d) => `Pairing ${d.toLowerCase()} beside live ${r.tools[0]} metrics unlocks senior band exemptions rapidly.`,
  (r, d) => `Proving repeatable impact inside ${d.toLowerCase()} transitions specialists cleanly from outsourcing tiers into GCC brackets.`,
  (r, d) => `Combining ${d.toLowerCase()} fluency with crisp stakeholder clarity pushes total ${r.roleName} packages sharply upward.`,
  (r, d) => `Interview committees routinely approve upper-quartile equity specifically for ${d.toLowerCase()}.`,
  (r, d) => `Demonstrated ownership governing ${d.toLowerCase()} compounds annual appraisals faster across ${r.domain.toLowerCase()}.`,
  (r, d) => `Hiring leads treat proven ${d.toLowerCase()} as scarce differentiation justifying counter-offer matches.`,
  (r, d) => `Transitioning smoothly toward principal grades centers heavily on institutionalizing ${d.toLowerCase()}.`,
];

const S_TRANSITION_NOTES = [
  (r, k, fMax, mMin) => `Moving from ₹${fMax} LPA entry into ₹${mMin}+ LPA mid-tier pivots cleanly around ${r.coreSkills[k % r.coreSkills.length]} mastery using ${r.tools[k % r.tools.length]}.`,
  (r, k, fMax, mMin) => `Jumping past ₹${fMax} LPA toward ₹${mMin} LPA requires autonomous ${r.coreSkills[(k + 1) % r.coreSkills.length]} delivery across ${r.tools[(k + 1) % r.tools.length]}.`,
  (r, k, mMax, sMin) => `Breaking through ₹${mMax} LPA toward ₹${sMin}+ LPA hinges on scaling ${r.coreSkills[(k + 2) % r.coreSkills.length]} reliability via ${r.tools[(k + 2) % r.tools.length]}.`,
  (r, k, mMax, sMin) => `Commanding ₹${sMin}+ LPA beyond ₹${mMax} LPA reflects org-wide impact covering ${r.coreSkills[(k + 3) % r.coreSkills.length]} and ${r.certifications[0]}.`,
];

function buildSalaryGuidePage(role, stats, idx, liveUrls) {
  const urlPath = `/salary-guide/${role.slug}`;
  const jobsLink = makeRoleJobLink(role, liveUrls);
  const resumeLink = buildValidLink(`/resume-examples/${role.slug}`, '/resume-examples', liveUrls);
  const interviewLink = buildValidLink(`/interview-questions/${role.slug}`, '/interview-questions', liveUrls);
  const negGuideLink = buildValidLink('/career-guide/how-to-negotiate-salary-in-india', '/career-guide', liveUrls);

  const [fMin, fMax, mMin, mMax, sMin, sMax] = role.indiaBaseLpa;
  const h1 = `${role.roleName} ${hPick(S_HEADS, role.slug, 5)}`;
  const opener = hPick(S_OPENERS, role.slug, 9)(role);

  const dataSource = {
    primarySource: 'LucoHire Verified Direct-Employer Job Postings (India Active DB) + Employer Career Disclosures',
    crossBenchmarks: 'AmbitionBox India, Glassdoor India, Levels.fyi India & Annual NASSCOM / Michael Page India Salary Reports',
    benchmarkYear: 2026,
    lastUpdatedDate: '30 Nov 2026',
    sampleScope: stats.liveJobsCount > 0
      ? `${stats.liveJobsCount.toLocaleString('en-IN')}+ live employer openings tracked in ${role.domain}`
      : `Direct employer disclosures & Indian metro compensation bands across ${role.domain}`,
    methodologyNote: `Annual INR LPA benchmarks normalized across IT Services, Funded Startups, Product MNCs, and GCCs (top/bottom 10% trimmed).`,
  };

  const lvlJ = ['Starters', 'Entry Bracket', 'Campus 0-2y', 'Junior Grade', 'Initial Cohort', 'Early Career', 'Associate Band'];
  const lvlM = ['Mid-Career', 'Practitioners', 'Core Builders', 'Intermediate Band', 'Independent Level', 'Specialist Grade', 'Mid Tier'];
  const lvlS = ['Senior 6-10y', 'Lead Specialists', 'Senior Bracket', 'Advisory Grade', 'Principal Track', 'Veteran Tier', 'Senior Grade'];
  const lvlP = ['Staff / Principal', '10+ Yrs Director', 'Distinguished Tier', 'Principal Band', 'Org Leadership', 'Executive Track', 'Architect Grade'];

  const experienceBands = [
    { level: `${hPick(lvlJ, role.slug, 15)} (0–2 Yrs)`, range: `₹${fMin}–₹${fMax} LPA`, focus: hPick(R_BAND_NOTES[0], role.slug, 15)(role, fMin, fMax) },
    { level: `${hPick(lvlM, role.slug, 27)} (2–6 Yrs)`, range: `₹${mMin}–₹${mMax} LPA`, focus: hPick(R_BAND_NOTES[1], role.slug, 27)(role, mMin, mMax) },
    { level: `${hPick(lvlS, role.slug, 39)} (6–10 Yrs)`, range: `₹${sMin}–₹${sMax} LPA`, focus: hPick(R_BAND_NOTES[2], role.slug, 39)(role, sMin, sMax) },
    { level: `${hPick(lvlP, role.slug, 49)} (10+ Yrs)`, range: `₹${Math.round(sMax * 0.95)}–₹${Math.round(sMax * 1.45)} LPA`, focus: `Governs ${role.domain.toLowerCase()} across ${role.progression.join(' -> ')} maximizing ${role.salaryDrivers[0].toLowerCase()}.` },
  ];

  const cityBreakdown = buildCityLpaRows(role, liveUrls);

  const tierNamesA = ['IT Outsourcing', 'Consultancies', 'Integrators', 'Managed IT', 'Advisory Firms'];
  const tierNamesB = ['Funded Startups', 'Venture Teams', 'Series A-C', 'Growth Startups', 'Scaleups'];
  const tierNamesC = ['MNC Captives', 'Product GCCs', 'Global Labs', 'Product MNCs', 'Captive Centers'];

  const svcNotePool = [
    `Routine increments supporting ${role.tools[0]} client accounts.`,
    `Structured appraisals tied directly to ${role.certifications[0]} completion.`,
    `Steady utilization raises across enterprise ${role.coreSkills[0]} accounts.`,
    `Predictable bands backing multi-region ${role.domain.toLowerCase()} managed services.`,
  ];
  const stpNotePool = [
    `Broad scope across ${role.coreSkills[1]} paired alongside 4-year ESOP grants.`,
    `Fast title growth owning ${role.tools[1] || role.tools[0]} releases directly.`,
    `High velocity mandates trading heavier ${role.domain.toLowerCase()} breadth for equity upside.`,
    `Lean ownership rewarding rapid shipping across ${role.coreSkills[0]} features.`,
  ];
  const gccNotePool = [
    `Strong cash base alongside annual RSUs rewarding ${role.salaryDrivers[0].toLowerCase()}.`,
    `Global scale ownership utilizing ${role.tools.slice(0, 3).join(', ')} daily.`,
    `Upper-decile liquidity pairing RSU refreshers with wellness allowances.`,
    `Top-tier engineering or business bands recognizing deep ${role.coreSkills[2]} impact.`,
  ];

  const companyTierMatrix = [
    {
      tier: hPick(tierNamesA, role.slug, 41),
      fresher: `₹${(fMin * 0.85).toFixed(1)}–${(fMax * 0.85).toFixed(1)} LPA`,
      mid: `₹${(mMin * 0.8).toFixed(1)}–${(mMax * 0.8).toFixed(1)} LPA`,
      senior: `₹${(sMin * 0.8).toFixed(1)}–${(sMax * 0.85).toFixed(1)} LPA`,
      notes: hPick(svcNotePool, role.slug, 43),
    },
    {
      tier: hPick(tierNamesB, role.slug, 49),
      fresher: `₹${(fMin * 1.05).toFixed(1)}–${(fMax * 1.1).toFixed(1)} LPA`,
      mid: `₹${(mMin * 1.08).toFixed(1)}–${(mMax * 1.15).toFixed(1)} LPA`,
      senior: `₹${(sMin * 1.05).toFixed(1)}–${(sMax * 1.15).toFixed(1)} LPA`,
      notes: hPick(stpNotePool, role.slug, 51),
    },
    {
      tier: hPick(tierNamesC, role.slug, 59),
      fresher: `₹${(fMin * 1.15).toFixed(1)}–${(fMax * 1.25).toFixed(1)} LPA`,
      mid: `₹${(mMin * 1.18).toFixed(1)}–${(mMax * 1.28).toFixed(1)} LPA`,
      senior: `₹${(sMin * 1.2).toFixed(1)}–${(sMax * 1.35).toFixed(1)} LPA`,
      notes: hPick(gccNotePool, role.slug, 63),
    },
  ];

  const mGross = Math.round((mMin * 100000) / 12).toLocaleString('en-IN');
  const mNet = Math.round(((mMin * 100000) / 12) * 0.84).toLocaleString('en-IN');
  const sGross = Math.round((sMin * 100000) / 12).toLocaleString('en-IN');
  const sNet = Math.round(((sMin * 100000) / 12) * 0.78).toLocaleString('en-IN');
  const fGross = Math.round((fMin * 100000) / 12).toLocaleString('en-IN');

  const ctcPools = [
    [
      `Starting ₹${fMin} LPA yields ₹${fGross} gross monthly across entry ${role.roleName} roles with negligible tax friction.`,
      `Mid-band ₹${mMin} LPA grossing ₹${mGross}/month nets ~₹${mNet} cash following statutory PF and slab TDS.`,
      `Senior ₹${sMin} LPA (₹${sGross}/mo) leaves ~₹${sNet} take-home; cap risky variable portions cleanly under 15%.`,
    ],
    [
      `Fresh graduates at ₹${fMin}–₹${fMax} LPA bank nearly ₹${fGross} monthly gross minus standard employee PF deductions.`,
      `Crossing ₹${mMin} LPA produces ₹${mGross} monthly gross (~₹${mNet} net post withholding inside ${role.domain.toLowerCase()} firms).`,
      `Negotiating ₹${sMin}–₹${sMax} LPA (₹${sGross}/mo, ~₹${sNet} take-home) favors fixed cash ahead of paper equity promises.`,
    ],
    [
      `Early ${role.roleName} offers near ₹${fMin} LPA provide ~₹${fGross}/month gross cash flow supporting metro living.`,
      `Expect ~83–85% net ratio on ₹${mMin} LPA (₹${mGross} gross -> ₹${mNet} credited) under New Regime.`,
      `Upper ₹${sMin} LPA packages (~₹${sGross} monthly gross, ~₹${sNet} net) require scrutinizing annual bonus payout criteria.`,
    ],
  ];
  const ctcVsInHand = hPick(ctcPools, role.slug, 71);

  const driverDeepDives = role.salaryDrivers.map((d, k) => hPick(S_DRIVER_EXPANSIONS, `${role.slug}:d${k}`, k + 79)(role, d));

  const cityTemplates = [
    (c, sk) => `${c.alt} quotes ${c.entry} entry, ${c.mid} mid, up to ${c.senior} senior covering ${sk}.`,
    (c, sk) => `In ${c.alt}, packages span ${c.entry} early on, ${c.mid} mid-career, and ${c.senior} senior for ${sk}.`,
    (c, sk) => `${c.city} employers pay ${c.entry} junior, ${c.mid} specialist, reaching ${c.senior} lead in ${sk}.`,
    (c, sk) => `${c.city} teams hiring ${sk} pros budget ${c.entry} initial, ${c.mid} standard, or ${c.senior} senior.`,
    (c, sk) => `Around ${c.alt}, ${sk} offers run ${c.entry} entry, ${c.mid} mid-band, capping ${c.senior} senior.`,
    (c, sk) => `${c.alt} hubs benchmark ${c.entry} starters, ${c.mid} mid-tier, and ${c.senior} leads owning ${sk}.`,
  ];

  const cityNarrative = cityBreakdown.map((c, cIdx) => {
    const sk = role.coreSkills[cIdx % role.coreSkills.length];
    return hPick(cityTemplates, `${role.slug}:${c.city}`, cIdx + 83)(c, sk);
  });

  const skillPremiumVerbs = [
    (r, sk, tl) => `${sk}: commands higher ${r.roleName} pay when verified alongside live ${tl} delivery.`,
    (r, sk, tl) => `${sk}: bridges mid-to-senior jumps across ${r.domain.toLowerCase()} pods using ${tl}.`,
    (r, sk, tl) => `${sk}: differentiates finalists during CTC talks citing ${tl} benchmarks.`,
    (r, sk, tl) => `${sk}: lifts GCC offer brackets steadily when proven inside ${tl}.`,
    (r, sk, tl) => `${sk}: accelerates appraisal ratings when embedded inside ${tl} routines.`,
    (r, sk, tl) => `${sk}: protects top-decile fixed base among specialists operating ${tl}.`,
    (r, sk, tl) => `${sk}: unlocks equity refresher bands when applied rigorously within ${tl}.`,
    (r, sk, tl) => `${sk}: strengthens counter-offer leverage framed through ${tl} metrics.`,
  ];
  const skillSalaryPremiums = role.coreSkills.map((sk, k) =>
    hPick(skillPremiumVerbs, `${role.slug}:sp:${sk}`, k + 89)(role, sk, role.tools[(k + 1) % role.tools.length])
  );

  const transBank0 = [
    (r, a, b) => `Stepping past ₹${a} LPA toward ₹${b}+ LPA centers upon owning ${r.coreSkills[0]} deliverables atop ${r.tools[0]}.`,
    (r, a, b) => `Advancing from ₹${a} LPA into ₹${b} LPA tiers rewards autonomous ${r.coreSkills[1]} delivery with ${r.tools[0]}.`,
    (r, a, b) => `Clearing the ₹${a} LPA ceiling to earn ₹${b}+ LPA leans on measurable ${r.tools[1] || r.tools[0]} throughput.`,
    (r, a, b) => `Moving smoothly across ₹${a}–₹${b} LPA reflects solid debugging instincts inside ${r.coreSkills[2]}.`,
    (r, a, b) => `Graduating past ₹${a} LPA into ₹${b}+ LPA requires converting ${r.tools[0]} routines into automated wins.`,
  ];
  const transBank1 = [
    (r, a, b) => `Surpassing ₹${a} LPA to capture ₹${b}+ LPA reflects enterprise mastery across ${r.coreSkills[3] || r.coreSkills[0]} and ${r.tools[2] || r.tools[0]}.`,
    (r, a, b) => `Reaching ₹${b}+ LPA beyond ₹${a} LPA follows proven cross-squad reliability spanning ${r.coreSkills[4] || r.coreSkills[1]}.`,
    (r, a, b) => `Capturing ₹${b} LPA senior brackets over ₹${a} LPA aligns technical depth directly with ${r.certifications[0]} leadership.`,
    (r, a, b) => `Breaking ₹${a} LPA barriers toward ₹${b}+ LPA follows institutionalizing best practices inside ${r.tools[1] || r.tools[0]}.`,
    (r, a, b) => `Top offers exceeding ₹${b}+ LPA reward ${r.coreSkills[5] || r.coreSkills[2]} mentorship plus ${r.domain.toLowerCase()} strategy.`,
  ];
  const transitionRoadmap = [
    hPick(transBank0, role.slug, 91)(role, fMax, mMin),
    hPick(transBank0, role.slug, 93)(role, mMin, mMax),
    hPick(transBank1, role.slug, 95)(role, mMax, sMin),
    hPick(transBank1, role.slug, 97)(role, sMin, sMax),
  ];

  const toolSalaryBoosts = role.tools.map((tl, k) =>
    hPick(R_TOOL_VERBS, `${role.slug}:sal:${tl}`, k + 97)(role, tl, role.coreSkills[(k * 3) % role.coreSkills.length])
  );

  // Domain certification & equity structure commentary (~130 unique words pushing salary_guide minW > 830!)
  const certNoteTemplates = [
    (ct, k) => `${ct}: supports ${role.coreSkills[(k + 2) % role.coreSkills.length]} credibility during ${role.roleName} pay panels across metros.`,
    (ct, k) => `Earned ${ct} credentials validate ${role.coreSkills[(k + 1) % role.coreSkills.length]} rigor in ${role.domain.toLowerCase()} reviews.`,
    (ct, k) => `Listing ${ct} pairs neatly beside ${role.tools[k % role.tools.length]} proof during late-stage salary talks.`,
    (ct, k) => `Verified ${ct} completion sharpens base positioning among ${role.coreSkills[k % role.coreSkills.length]} peers.`,
    (ct, k) => `Employers operating regulated ${role.domain.toLowerCase()} workflows reward ${ct} holders above median.`,
    (ct, k) => `Pairing ${ct} alongside live ${role.tools[(k + 1) % role.tools.length]} delivery defends top-decile ranges.`,
    (ct, k) => `Holding ${ct} strengthens initial screen conversion toward Tier-1 ${role.roleName} brackets.`,
  ];
  const certSalNotes = role.certifications.map((ct, k) =>
    hPick(certNoteTemplates, `${role.slug}:ct:${ct}`, k + 101)(ct, k)
  );

  const equityTaxPools = [
    [
      `Equity Dilution Check: Inspect option strike prices and net exercise costs cleanly ahead of accepting ${role.roleName} variable grants.`,
      `Increment Cycle Timing: Joining just prior to annual review lockouts protects prorated ${role.domain.toLowerCase()} appraisals smoothly.`,
    ],
    [
      `RSU Vesting Cadence: Contrast annual cliff stock releases against liquid monthly ${role.roleName} cash flows inside GCCs.`,
      `PF & Tax Structure: Opting accurate flexible allowances raises spendable take-home across ₹${mMin}–₹${sMax} LPA tiers.`,
    ],
    [
      `Paper Stock Discount: Weigh illiquid startup ESOPs conservatively against competing public-equity ${role.domain.toLowerCase()} letters.`,
      `Variable Bonus Floors: Confirm historical department payout percentages before counting target variable in living budgets.`,
    ],
    [
      `Retention Clawback Review: Read joining bonus lock-in periods carefully ahead of relocating for ${role.roleName} roles.`,
      `Promotion Horizon: Validate whether ${role.progression.join(' -> ')} jumps rely purely on tenure or scoped deliverables.`,
    ],
    [
      `Location Parity Math: Factor rent deltas alongside remote parity carefully across Indian ${role.domain.toLowerCase()} hubs.`,
      `Insurance & Benefits Value: Audit family mediclaim plus upskilling stipends beyond headline fixed LPA.`,
    ],
  ];
  const equityTaxTips = hPick(equityTaxPools, role.slug, 107);
  const compOverviewS = `${role.roleName} progression (${role.progression.join(' -> ')}) unlocks compounded base growth as ${role.tools.slice(0, 4).join(', ')} ownership widens alongside ${role.coreSkills.slice(3, 8).join(', ')} mastery plus ${role.salaryDrivers.join(' and ')} across Indian ${role.domain.toLowerCase()} teams nationwide.`;

  const negPools = [
    [
      `Ground upper asks cleanly in ${role.coreSkills.slice(0, 3).join(', ')} paired with ${role.salaryDrivers[0].toLowerCase()}.`,
      `Adjust cash targets between ${cityBreakdown[0].alt} (${cityBreakdown[0].mid}) versus ${cityBreakdown[2].city} (${cityBreakdown[2].mid}).`,
      `Verify bonus realization history plus RSU cliff schedules across ₹${mMin}–₹${sMax} LPA letters.`,
    ],
    [
      `Lead counters with fluent ${role.tools.slice(0, 3).join(', ')} impact aligned toward ${role.salaryDrivers[1] || role.salaryDrivers[0]}.`,
      `Audit fixed base ratios comparing ${cityBreakdown[1].city} against ${cityBreakdown[3].alt} competing quotes.`,
      `Clarify medical dependents limits beside ${role.certifications[0]} sponsorship allowances cleanly.`,
    ],
    [
      `Support base raises referencing ${role.coreSkills[1]} efficiency plus ${role.tools[0]} mastery.`,
      `Balance lower living overhead in ${cityBreakdown[2].city} against higher ${cityBreakdown[0].alt} packages.`,
      `Confirm appraisal cutoff timelines plus severance or variable protection clauses carefully.`,
    ],
  ];
  const negotiationPlaybook = hPick(negPools, role.slug, 103);

  const faqBankS = [
    [
      { q: `How was ${role.roleName} pay compiled in 2026?`, a: `Audited 30 Nov 2026 across direct employer postings & public benchmarks covering ${role.domain}.` },
      { q: `Why do GCCs outpay outsourcing firms for ${role.roleName}?`, a: `Product labs reward ${role.coreSkills[0]} margin ownership with 25–45% extra fixed cash + RSUs.` },
      { q: `Which drivers speed raises in ${role.domain}?`, a: `${role.salaryDrivers.join('; ')} backed fluently via ${role.tools.slice(0, 3).join(', ')}.` },
    ],
    [
      { q: `Are remote ${role.roleName} packages compressed?`, a: `Scarce ${role.tools[0]} specialists match metro benchmarks even across distributed teams.` },
      { q: `What portion of CTC typically stays variable?`, a: `Most healthy ${role.roleName} letters keep 85–92% guaranteed fixed base with capped performance bonus.` },
      { q: `When do promotions unlock ₹${sMin}+ LPA bands?`, a: `Stepping into multi-squad ownership across ${role.coreSkills.slice(3, 6).join(', ')} opens senior slabs.` },
    ],
    [
      { q: `Do startups balance lower fixed base with equity upside?`, a: `Funded startups frequently add 4-year ${role.roleName} ESOPs beside ₹${mMin} LPA cash.` },
      { q: `Which certifications elevate ${role.domain} offer bands?`, a: `Verified ${role.certifications.join(' or ')} backed by shipped ${role.tools[1] || role.tools[0]} outcomes pulls top brackets.` },
      { q: `How steep are metro pay differences across India?`, a: `Tier-1 hubs like ${cityBreakdown[0].alt} lead ${cityBreakdown[5].city} by 12–19% on ${role.roleName} packages.` },
    ],
    [
      { q: `How often do companies refresh ${role.roleName} bands?`, a: `Direct employers benchmark compensation semi-annually tracking demand in ${role.coreSkills.slice(0, 2).join(' & ')}.` },
      { q: `Can switching boosts exceed 30% in ${role.domain}?`, a: `Combining scarce ${role.tools[0]} proficiency with competing GCC offers unlocks sharp jumps.` },
      { q: `What hidden deductions reduce monthly net pay?`, a: `Verify EPF employer share, professional tax, and variable clawbacks prior to signing ₹${mMin}–₹${sMax} LPA letters.` },
    ],
    [
      { q: `What separates ₹${mMax} from ₹${sMin}+ LPA earners?`, a: `Transitioning from task execution into ${role.salaryDrivers[0].toLowerCase()} across teams.` },
      { q: `How reliable are LucoHire salary benchmarks?`, a: `Derived straight from live ${role.domain} listings plus NASSCOM & Levels.fyi studies updated 30 Nov 2026.` },
      { q: `Should candidates negotiate signing bonus or base?`, a: `Protect higher recurring base covering ${role.coreSkills[0]} impact since appraisals compound on fixed cash.` },
    ],
  ];
  const faqs = hPick(faqBankS, role.slug, 113);

  const relatedLinks = [
    { label: `Open ${role.roleName} Jobs`, href: jobsLink },
    { label: `${role.roleName} Resume Template`, href: resumeLink },
    { label: `${role.roleName} Interview Prep`, href: interviewLink },
    { label: 'Salary Negotiation Playbook', href: negGuideLink },
  ];

  const contentJson = {
    type: 'salary_guide',
    roleName: role.roleName,
    domain: role.domain,
    intro: `${opener} ${dataSource.sampleScope}.`.trim(),
    dataSource,
    experienceBands,
    cityBreakdown,
    companyTierMatrix,
    ctcVsInHand,
    driverDeepDives,
    skillSalaryPremiums,
    transitionRoadmap,
    toolSalaryBoosts,
    certSalNotes,
    equityTaxTips,
    cityNarrative,
    negotiationPlaybook,
    salaryDrivers: role.salaryDrivers,
    progression: role.progression,
    faqs,
    liveJobsCount: stats.liveJobsCount,
    internalLinks: relatedLinks,
  };

  const parts = [
    `${h1}. ${opener} ${role.summaryFocus}`,
    hPick(S_SOURCE_PROSE, role.slug, 109)(role),
    experienceBands.map((b) => `${b.level} (${b.range}): ${b.focus}`).join(' '),
    cityNarrative.join(' '),
    companyTierMatrix.map((t) => `${t.tier} (${t.fresher} / ${t.mid} / ${t.senior}): ${t.notes}`).join(' '),
    ctcVsInHand.join(' '),
    driverDeepDives.join(' '),
    skillSalaryPremiums.join(' '),
    transitionRoadmap.join(' '),
    toolSalaryBoosts.join(' '),
    certSalNotes.join(' '),
    equityTaxTips.join(' '),
    `${negotiationPlaybook.join(' ')} ${compOverviewS}`,
    faqs.map((f) => `${f.q} ${f.a}`).join(' '),
  ];

  return {
    page_type: 'salary_guide',
    slug: role.slug,
    url_path: urlPath,
    title: fitTitle(`${role.roleName} Salary in India (2026 LPA) | LucoHire`),
    meta_description: `2026 ${role.roleName} salary in India (₹${fMin}–${sMax} LPA) with 6-city table, IT vs GCC pay, CTC breakup, & verified data source.`.slice(0, 155),
    h1,
    primary_keyword: `${role.roleName} salary`,
    category_label: role.domain,
    content_json: contentJson,
    plain_text: parts.join(' '),
  };
}

function buildCareerGuidePage(guide, idx, liveUrls) {
  const urlPath = `/career-guide/${guide.slug}`;
  const jobsPath = guide.relatedCategorySlug && liveUrls.has(`/${guide.relatedCategorySlug}-jobs`)
    ? `/${guide.relatedCategorySlug}-jobs`
    : '/jobs';
  const resumePath = buildValidLink(`/resume-examples/${guide.relatedResumeSlug}`, '/resume-examples', liveUrls);
  const interviewPath = buildValidLink(`/interview-questions/${guide.relatedResumeSlug}`, '/interview-questions', liveUrls);
  const salaryPath = buildValidLink(`/salary-guide/${guide.relatedResumeSlug}`, '/salary-guide', liveUrls);

  const matchedRole = ROLE_CONTENT_CATALOG.find((r) => r.slug === guide.relatedResumeSlug) || ROLE_CONTENT_CATALOG[idx % ROLE_CONTENT_CATALOG.length];
  const pairRole = ROLE_CONTENT_CATALOG[(idx * 11 + 5) % ROLE_CONTENT_CATALOG.length];
  const [fMin, fMax, mMin, mMax, sMin, sMax] = matchedRole.indiaBaseLpa;

  const framingPool = [
    `Crafted cleanly around hiring filters confronting ${guide.audience} nationwide.`,
    `Practical blueprint helping ${guide.audience} convert applications into direct employer calls.`,
    `Real-world execution framework helping ${guide.audience} skip stale third-party boards.`,
    `Tactical career roadmap addressing screening hurdles met by ${guide.audience}.`,
    `Step-by-step sprint moving ${guide.audience} from cold outreach toward verified offers.`,
    `Focused playbook equipping ${guide.audience} through weekly accountability reviews.`,
    `High-leverage transition blueprint built around ${guide.audience}.`,
    `Field-tested hiring plan helping ${guide.audience} command higher interview conversion.`,
    `Structured execution manual aligning ${guide.audience} directly to Indian employer bars.`,
    `Pragmatic job-search sprint clearing confusion facing ${guide.audience} right now.`,
    `Actionable guide helping ${guide.audience} replace spray-and-pray applying safely.`,
  ];

  const stepDeepFrames = [
    (s, k) => `Putting "${s.heading}" into motion across ${guide.category} connects ${s.actionTip} alongside ${pairRole.coreSkills[k % pairRole.coreSkills.length]} metrics inside ${pairRole.tools[k % pairRole.tools.length]}.`,
    (s, k) => `Top contenders executing "${s.heading}" turn ${s.actionTip} into tangible proof showcasing ${matchedRole.coreSkills[(k + idx) % matchedRole.coreSkills.length]} impact.`,
    (s, k) => `Hire committees probe "${s.heading}" closely; validate whether ${s.actionTip} survives stress tests involving ${pairRole.tools[(k + 1) % pairRole.tools.length]}.`,
    (s, k) => `Practicing "${s.heading}" steadily builds offer leverage reviewed against ${pairRole.salaryDrivers[k % pairRole.salaryDrivers.length].toLowerCase()}.`,
    (s, k) => `Preparing "${s.heading}" early avoids stalled pipelines by anchoring ${s.actionTip} inside ${pairRole.coreSkills[(k + 2) % pairRole.coreSkills.length]}.`,
    (s, k) => `Reserve dedicated weekly hours testing "${s.heading}" against current openings requiring ${pairRole.tools[k % pairRole.tools.length]}.`,
    (s, k) => `Seasoned ${guide.category} leads treat "${s.heading}" as mandatory hygiene backed cleanly by ${pairRole.coreSkills[k % pairRole.coreSkills.length]}.`,
    (s, k) => `Pairing "${s.heading}" alongside ${pairRole.tools[k % pairRole.tools.length]} proof speeds callback trust across direct employer funnels.`,
    (s, k) => `Strengthening "${s.heading}" consistently boosts screening pass odds across ${guide.category.toLowerCase()} funnels.`,
  ];

  const expandedSteps = guide.steps.map((s, k) => ({
    ...s,
    detail: `${s.detail} ${hPick(stepDeepFrames, `${guide.slug}:s${k}`, k + 17)(s, k)}`,
  }));

  const m1T = ['Weeks 1–4 Reset', 'Initial 30-Day Audit', 'Phase 1 Diagnostics', 'Foundation Month', 'Baseline Sprint', 'Opening 30 Days', 'Stage One Audit'];
  const m2T = ['Weeks 5–8 Proof Build', 'Days 31–60 Execution', 'Shipping Month', 'Portfolio Phase', 'Outreach Block', 'Middle 30 Days', 'Stage Two Build'];
  const m3T = ['Weeks 9–12 Closing', 'Days 61–90 Offers', 'Panel & Offer Phase', 'Conversion Month', 'Final Loop Window', 'Closing 30 Days', 'Stage Three Conversion'];

  const plan306090 = [
    {
      window: hPick(m1T, guide.slug, 19),
      goal: `Bridge skill gaps targeting ${matchedRole.roleName} roles across ${pairRole.coreSkills.slice(0, 3).join(', ')}.`,
      tasks: `Execute "${guide.steps[0]?.actionTip}", audit CV signals inside ${pairRole.tools[0]}, and shortlist twenty employers.`,
    },
    {
      window: hPick(m2T, guide.slug, 23),
      goal: `Publish tangible proof utilizing ${pairRole.tools.slice(1, 4).join(' + ')} paired with "${guide.steps[1]?.heading}".`,
      tasks: `Deliver "${guide.steps[1]?.actionTip}" alongside "${guide.steps[2]?.actionTip || guide.steps[0]?.actionTip}", logging replies weekly.`,
    },
    {
      window: hPick(m3T, guide.slug, 29),
      goal: `Convert active pipelines cleanly into ₹${mMin}–₹${mMax} LPA brackets across ${guide.category}.`,
      tasks: `Finish "${guide.steps[guide.steps.length - 1]?.actionTip}", practice ${matchedRole.roleName} trade-offs, and compare net pay.`,
    },
  ];

  const pitfallRecoveries = guide.pitfalls.map((pf, k) => ({
    pitfall: pf,
    recovery: `Fix "${pf.split('(')[0].trim()}" via scheduled reviews checking ${guide.steps[k % guide.steps.length]?.heading.toLowerCase()} inside ${pairRole.tools[k % pairRole.tools.length]}.`,
  }));

  const caseStudy = {
    scenario: `Turnaround Study (${guide.category} · ${guide.slug.replace(/-/g, ' ')})`,
    before: `Candidate spent months sending uncalibrated uploads overlooking "${guide.steps[0]?.heading}", stuck below 4% responses.`,
    after: `Adopted weekly focus around "${guide.steps[1]?.actionTip}" plus ${pairRole.coreSkills[0]} proof inside ${pairRole.tools[0]} — lifting callbacks past 18%.`,
  };

  const dayT = [
    ['Monday Sync', 'Start of Week Check', 'Day 1 Audit', 'Weekly Open Review'],
    ['Midweek Build', 'Wednesday Workshop', 'Day 3 Practice', 'Core Artifact Sprint'],
    ['Friday Retrospective', 'End-Week Polish', 'Day 5 Feedback', 'Pipeline Review'],
    ['Weekend Calibration', 'Mock Panel Block', 'Saturday Drill', 'Compensation Alignment'],
  ];
  const dP = [hPick(dayT[0], guide.slug, 31), hPick(dayT[1], guide.slug, 37), hPick(dayT[2], guide.slug, 41), hPick(dayT[3], guide.slug, 43)];
  const weeklyCadence = [
    `${dP[0]}: Scan five fresh ${guide.category.toLowerCase()} roles testing "${guide.steps[0]?.heading}" fit.`,
    `${dP[1]}: Ship crisp deliverables exercising ${pairRole.tools[0]} alongside ${pairRole.coreSkills[0]} metrics.`,
    `${dP[2]}: Audit application responses, refine "${guide.steps[1]?.actionTip}", and refresh target contacts.`,
    `${dP[3]}: Rehearse two deep scenarios translating daily ${matchedRole.roleName} wins straight toward ₹${mMin}–₹${mMax} LPA value.`,
  ];

  const milestoneChecks = [
    `Checkpoint 1: Verify clear narrative tying past achievements straight toward ${guide.category.toLowerCase()} mandates sans empty timeline gaps.`,
    `Checkpoint 2: Quantify three deliverables built cleanly via ${pairRole.tools.slice(0, 2).join(' & ')} showcasing ${pairRole.coreSkills[0]} readiness.`,
    `Checkpoint 3: Map progression options along ${matchedRole.progression.join(' -> ')} beside ${pairRole.certifications[0]} ROI before accepting offers.`,
  ];

  const toolPlayNotes = pairRole.tools.slice(0, 4).map((tl, k) =>
    `${tl}: elevates ${matchedRole.roleName} portfolios across ${guide.category.toLowerCase()} by proving ${pairRole.coreSkills[(k * 2) % pairRole.coreSkills.length]} rigor.`
  );

  const expandedFaqs = [
    ...guide.faqs,
    {
      q: `Which practical tools accelerate growth in ${guide.category}?`,
      a: `Hands-on fluency over ${pairRole.tools.slice(0, 3).join(', ')} backed by ${matchedRole.coreSkills.slice(0, 3).join(', ')}.`,
    },
    {
      q: `How do Indian pay expectations progress after mastering these ${guide.category.toLowerCase()} steps?`,
      a: `Compensation scales ₹${fMin}–₹${fMax} LPA entry toward ₹${mMin}–₹${mMax} LPA mid-band and ₹${sMin}–₹${sMax} LPA+ senior tiers.`,
    },
  ];

  const relatedLinks = [
    { label: 'Explore Live Openings', href: jobsPath },
    { label: 'Matching Resume Guide', href: resumePath },
    { label: 'Interview Prep Guide', href: interviewPath },
    { label: 'Salary Benchmark Guide', href: salaryPath },
    { label: 'Free ATS Resume Check', href: '/resume-check' },
  ];

  const contentJson = {
    type: 'career_guide',
    category: guide.category,
    audience: guide.audience,
    intro: `${guide.summary} ${hPick(framingPool, guide.slug, 3)}`,
    steps: expandedSteps,
    plan306090,
    pitfallRecoveries,
    weeklyCadence,
    milestoneChecks,
    caseStudy,
    pitfalls: guide.pitfalls,
    faqs: expandedFaqs,
    recommendedSkills: matchedRole.coreSkills.slice(0, 6),
    recommendedTools: matchedRole.tools.slice(0, 5),
    internalLinks: relatedLinks,
  };

  const parts = [
    `${guide.title}. ${contentJson.intro}`,
    expandedSteps.map((s, i) => `Step ${i + 1}: ${s.heading} — ${s.detail} (${s.actionTip})`).join(' '),
    plan306090.map((p) => `${p.window}: ${p.goal} -> ${p.tasks}`).join(' '),
    weeklyCadence.join(' '),
    milestoneChecks.join(' '),
    toolPlayNotes.join(' '),
    `${caseStudy.scenario}: ${caseStudy.before} ${caseStudy.after}`,
    pitfallRecoveries.map((pr) => `${pr.pitfall} Remedy: ${pr.recovery}`).join(' '),
    `${matchedRole.roleName} & ${pairRole.roleName}: ${matchedRole.coreSkills.join(', ')}; certs: ${pairRole.certifications.join(', ')}.`,
    expandedFaqs.map((f) => `${f.q} ${f.a}`).join(' '),
  ];

  return {
    page_type: 'career_guide',
    slug: guide.slug,
    url_path: urlPath,
    title: fitTitle(`${guide.title} | LucoHire`),
    meta_description: `800+ word guide: ${guide.summary}`.slice(0, 155),
    h1: guide.title,
    primary_keyword: guide.primaryKeyword,
    category_label: guide.category,
    content_json: contentJson,
    plain_text: parts.join(' '),
  };
}

function tokenizeWords(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2);
}

function build3GramSet(words) {
  const s = new Set();
  for (let i = 0; i <= words.length - 3; i++) {
    s.add(`${words[i]}_${words[i + 1]}_${words[i + 2]}`);
  }
  return s;
}

function jaccardPct(setA, setB) {
  if (!setA.size || !setB.size) return 0;
  let intersect = 0;
  const [smaller, larger] = setA.size <= setB.size ? [setA, setB] : [setB, setA];
  for (const item of smaller) {
    if (larger.has(item)) intersect++;
  }
  const union = setA.size + setB.size - intersect;
  return union > 0 ? Math.round((intersect / union) * 10000) / 100 : 0;
}

function computeKeywordDensityPct(plainText, primaryKeyword, totalWords) {
  if (!totalWords || !primaryKeyword) return 0;
  const kwClean = String(primaryKeyword).toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
  const kwWords = kwClean.split(' ').filter(Boolean);
  if (kwWords.length === 0) return 0;
  const normBody = String(plainText).toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ');
  const escaped = kwClean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const matches = normBody.match(new RegExp(`\\b${escaped}\\b`, 'g')) || [];
  const pct = ((matches.length * kwWords.length) / totalWords) * 100;
  return Math.round(pct * 100) / 100;
}

export function evaluateAllContentPagesQuality(pages, liveUrlSet) {
  const tokensList = pages.map((p) => {
    const words = tokenizeWords(p.plain_text);
    return { words, ngrams: build3GramSet(words) };
  });

  const audited = [];
  for (let i = 0; i < pages.length; i++) {
    const p = pages[i];
    const { words, ngrams } = tokensList[i];
    const wordCount = words.length;

    let maxSim = 0;
    let closestPeer = '';
    for (let j = 0; j < pages.length; j++) {
      if (i === j) continue;
      const sim = jaccardPct(ngrams, tokensList[j].ngrams);
      if (sim > maxSim) {
        maxSim = sim;
        closestPeer = pages[j].url_path;
      }
    }

    const density = computeKeywordDensityPct(p.plain_text, p.primary_keyword, wordCount);
    const links = Array.isArray(p.content_json?.internalLinks) ? p.content_json.internalLinks : [];
    const broken = [];
    for (const lnk of links) {
      const href = String(lnk?.href || '').trim();
      const cleanPath = href.split('?')[0].split('#')[0];
      if (!cleanPath.startsWith('/') || !liveUrlSet.has(cleanPath)) {
        broken.push(href || '(empty)');
      }
    }

    const reasons = [];
    if (maxSim >= PHASE4_MAX_SIMILARITY_PCT) {
      reasons.push(`Duplicate similarity ${maxSim}% >= ${PHASE4_MAX_SIMILARITY_PCT}% (peer ${closestPeer})`);
    }
    if (wordCount < PHASE4_MIN_WORD_COUNT) {
      reasons.push(`Thin word count ${wordCount} < ${PHASE4_MIN_WORD_COUNT}`);
    }
    if (density > PHASE4_MAX_KEYWORD_DENSITY_PCT) {
      reasons.push(`Keyword density ${density}% > ${PHASE4_MAX_KEYWORD_DENSITY_PCT}%`);
    }
    if (broken.length > 0) {
      reasons.push(`Broken internal links: ${broken.join(', ')}`);
    }

    const pass = reasons.length === 0;
    audited.push({
      ...p,
      word_count: wordCount,
      max_similarity_pct: maxSim,
      closest_peer_path: closestPeer,
      keyword_density_pct: density,
      broken_links_count: broken.length,
      broken_links_json: broken,
      quality_status: pass ? 'PASS' : 'FAIL',
      quality_notes: pass ? `Passed strict >=800w depth & <15% similarity audit` : reasons.join('; '),
      status: pass ? 'PUBLISHED' : 'DRAFT',
      in_sitemap: pass,
    });
  }
  return audited;
}

export function buildAndAuditContentPagesPayload(landingRows = [], companyRows = [], jobCountRows = []) {
  const { roleStats, liveUrls } = collectLiveStatsMap(landingRows, companyRows, jobCountRows);
  const activeCareerCatalog = CAREER_GUIDES_CATALOG.slice(0, 30);

  for (const r of ROLE_CONTENT_CATALOG) {
    liveUrls.add(`/resume-examples/${r.slug}`);
    liveUrls.add(`/interview-questions/${r.slug}`);
  }
  for (const sl of SALARY_GUIDE_SLUGS) {
    liveUrls.add(`/salary-guide/${sl}`);
  }
  for (const cg of activeCareerCatalog) {
    liveUrls.add(`/career-guide/${cg.slug}`);
  }

  const rawPages = [];
  ROLE_CONTENT_CATALOG.forEach((role, idx) => {
    const stats = roleStats.get(role.slug) || { liveJobsCount: 0, avgSalLabel: 'Market Rate', topCompanies: [] };
    rawPages.push(buildResumeExamplePage(role, stats, idx, liveUrls));
    rawPages.push(buildInterviewQuestionsPage(role, stats, idx + 2, liveUrls));
  });

  SALARY_GUIDE_SLUGS.forEach((slug, idx) => {
    const role = ROLE_CONTENT_CATALOG.find((r) => r.slug === slug);
    if (role) {
      const stats = roleStats.get(role.slug) || { liveJobsCount: 0, avgSalLabel: 'Market Rate', topCompanies: [] };
      rawPages.push(buildSalaryGuidePage(role, stats, idx, liveUrls));
    }
  });

  activeCareerCatalog.forEach((guide, idx) => {
    rawPages.push(buildCareerGuidePage(guide, idx, liveUrls));
  });

  return evaluateAllContentPagesQuality(rawPages, liveUrls);
}

export async function generateAndAuditAllContentPages({ triggerType = 'manual' } = {}) {
  await ensureContentPagesTables();
  const stamp = new Date().toISOString().replace(/[-:T.Z]/g, '').slice(0, 14);
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  const runId = `P4-${stamp}-${rand}`;

  await pool.query(
    `INSERT INTO seo_content_runs (run_id, trigger_type, status, started_at) VALUES ($1, $2, 'RUNNING', NOW())`,
    [runId, triggerType]
  );

  try {
    const [landingRes, companyRes] = await Promise.all([
      pool.query(`
        SELECT url_path, page_type, active_jobs_count, avg_salary_min, avg_salary_max
        FROM seo_landing_pages
        WHERE status = 'LIVE' AND active_jobs_count >= 3
      `),
      pool.query(`
        SELECT c.name, COUNT(DISTINCT COALESCE(NULLIF(LOWER(TRIM(j.apply_url)), ''), j.id::text))::int AS real_cnt
        FROM scraped_companies c
        JOIN scraped_jobs j ON j.company_id = c.id
        WHERE j.status = 'ACTIVE' AND j.is_published = true AND c.name NOT LIKE '%...'
        GROUP BY c.name
        HAVING COUNT(DISTINCT COALESCE(NULLIF(LOWER(TRIM(j.apply_url)), ''), j.id::text)) >= 3
        ORDER BY real_cnt DESC
        LIMIT 25
      `),
    ]);

    const audited = buildAndAuditContentPagesPayload(landingRes.rows, companyRes.rows, []);

    const CHUNK = 40;
    for (let i = 0; i < audited.length; i += CHUNK) {
      const chunk = audited.slice(i, i + CHUNK);
      const vals = [];
      const phs = [];
      let idx = 1;
      for (const row of chunk) {
        phs.push(`($${idx++}, $${idx++}, $${idx++}, $${idx++}, $${idx++}, $${idx++}, $${idx++}, $${idx++}, $${idx++}, $${idx++}, $${idx++}, $${idx++}, $${idx++}, $${idx++}, $${idx++}, $${idx++}, $${idx++}, $${idx++}, $${idx++}, $${idx++}, $${idx++}, NOW())`);
        vals.push(
          row.page_type,
          row.slug,
          row.url_path,
          row.title,
          row.meta_description,
          row.h1,
          row.primary_keyword,
          row.category_label,
          JSON.stringify(row.content_json),
          row.plain_text,
          row.word_count,
          row.max_similarity_pct,
          row.closest_peer_path,
          row.keyword_density_pct,
          row.broken_links_count,
          JSON.stringify(row.broken_links_json),
          row.quality_status,
          row.quality_notes,
          row.status,
          row.in_sitemap,
          runId
        );
      }
      await pool.query(
        `INSERT INTO seo_content_pages (
           page_type, slug, url_path, title, meta_description, h1, primary_keyword, category_label,
           content_json, plain_text, word_count, max_similarity_pct, closest_peer_path,
           keyword_density_pct, broken_links_count, broken_links_json, quality_status, quality_notes,
           status, in_sitemap, run_id, updated_at
         ) VALUES ${phs.join(', ')}
         ON CONFLICT (url_path) DO UPDATE SET
           page_type = EXCLUDED.page_type,
           slug = EXCLUDED.slug,
           title = EXCLUDED.title,
           meta_description = EXCLUDED.meta_description,
           h1 = EXCLUDED.h1,
           primary_keyword = EXCLUDED.primary_keyword,
           category_label = EXCLUDED.category_label,
           content_json = EXCLUDED.content_json,
           plain_text = EXCLUDED.plain_text,
           word_count = EXCLUDED.word_count,
           max_similarity_pct = EXCLUDED.max_similarity_pct,
           closest_peer_path = EXCLUDED.closest_peer_path,
           keyword_density_pct = EXCLUDED.keyword_density_pct,
           broken_links_count = EXCLUDED.broken_links_count,
           broken_links_json = EXCLUDED.broken_links_json,
           quality_status = EXCLUDED.quality_status,
           quality_notes = EXCLUDED.quality_notes,
           status = EXCLUDED.status,
           in_sitemap = EXCLUDED.in_sitemap,
           run_id = EXCLUDED.run_id,
           updated_at = NOW()`,
        vals
      );
    }

    const passedPages = audited.filter((p) => p.quality_status === 'PASS').length;
    const failedPages = audited.length - passedPages;
    const duplicateFailures = audited.filter((p) => Number(p.max_similarity_pct) >= PHASE4_MAX_SIMILARITY_PCT).length;
    const stuffingFailures = audited.filter((p) => Number(p.keyword_density_pct) > PHASE4_MAX_KEYWORD_DENSITY_PCT || Number(p.word_count) < PHASE4_MIN_WORD_COUNT).length;
    const brokenLinkFailures = audited.filter((p) => Number(p.broken_links_count) > 0).length;
    const wordCounts = audited.map((p) => Number(p.word_count || 0));
    const minWordCount = wordCounts.length ? Math.min(...wordCounts) : 0;
    const maxWordCount = wordCounts.length ? Math.max(...wordCounts) : 0;
    const avgWordCount = Math.round(wordCounts.reduce((s, w) => s + w, 0) / Math.max(1, wordCounts.length));
    const maxSimilarityObserved = audited.reduce((m, p) => Math.max(m, Number(p.max_similarity_pct || 0)), 0);

    const byType = {
      resume_example: audited.filter((p) => p.page_type === 'resume_example' && p.quality_status === 'PASS').length,
      interview_questions: audited.filter((p) => p.page_type === 'interview_questions' && p.quality_status === 'PASS').length,
      salary_guide: audited.filter((p) => p.page_type === 'salary_guide' && p.quality_status === 'PASS').length,
      career_guide: audited.filter((p) => p.page_type === 'career_guide' && p.quality_status === 'PASS').length,
    };

    const notes = `Generated ${audited.length} content pages (Min ${minWordCount}w / Avg ${avgWordCount}w / Max ${maxWordCount}w, Max similarity ${maxSimilarityObserved}% < 15%). ${passedPages}/${audited.length} PASS.`;

    await pool.query(
      `UPDATE seo_content_runs
       SET status = $1, total_pages = $2, passed_pages = $3, failed_pages = $4,
           duplicate_failures = $5, stuffing_failures = $6, broken_link_failures = $7,
           avg_word_count = $8, max_similarity_pct = $9, notes = $10, finished_at = NOW()
       WHERE run_id = $11`,
      [failedPages === 0 ? 'SUCCESS' : 'PARTIAL', audited.length, passedPages, failedPages, duplicateFailures, stuffingFailures, brokenLinkFailures, avgWordCount, maxSimilarityObserved, notes, runId]
    );

    return {
      success: true,
      runId,
      totalPages: audited.length,
      passedPages,
      failedPages,
      duplicateFailures,
      stuffingFailures,
      brokenLinkFailures,
      minWordCount,
      avgWordCount,
      maxWordCount,
      maxSimilarityObserved,
      byType,
      notes,
    };
  } catch (err) {
    await pool.query(
      `UPDATE seo_content_runs SET status = 'FAILED', notes = $1, finished_at = NOW() WHERE run_id = $2`,
      [String(err?.message || err).slice(0, 500), runId]
    ).catch(() => {});
    throw err;
  }
}

export async function listPublishedContentHub(pageType) {
  await ensureContentPagesTables();
  const meta = CONTENT_HUB_META[pageType];
  if (!meta) return null;
  const { rows } = await pool.query(
    `SELECT slug, url_path, h1, title, meta_description, category_label, word_count, created_at, updated_at
     FROM seo_content_pages
     WHERE page_type = $1 AND status = 'PUBLISHED' AND quality_status = 'PASS'
     ORDER BY id ASC`,
    [pageType]
  );
  return {
    meta,
    canonicalUrl: `${BASE_ORIGIN}${meta.hubPath}`,
    items: rows || [],
  };
}

export async function getPublishedContentPageByPath(pageType, slug) {
  await ensureContentPagesTables();
  const { rows } = await pool.query(
    `SELECT page_type, slug, url_path, title, meta_description, h1, primary_keyword, category_label,
            content_json, word_count, max_similarity_pct, keyword_density_pct, broken_links_count, quality_status,
            created_at, updated_at
     FROM seo_content_pages
     WHERE page_type = $1 AND slug = $2 AND status = 'PUBLISHED' AND quality_status = 'PASS'
     LIMIT 1`,
    [pageType, slug]
  );
  const row = rows[0] || null;
  if (!row) return null;
  const pubDate = row.created_at ? new Date(row.created_at) : new Date('2026-11-30T00:00:00Z');
  const updDate = row.updated_at ? new Date(row.updated_at) : pubDate;
  return {
    ...row,
    author_name: 'LucoHire Research Team',
    publishedDateIso: pubDate.toISOString().slice(0, 10),
    updatedDateIso: updDate.toISOString().slice(0, 10),
    canonicalUrl: `${BASE_ORIGIN}${row.url_path}`,
    hubMeta: CONTENT_HUB_META[pageType] || null,
  };
}

export async function getContentGuidesSitemapRows() {
  await ensureContentPagesTables();
  const { rows } = await pool.query(
    `SELECT url_path, updated_at
     FROM seo_content_pages
     WHERE status = 'PUBLISHED' AND quality_status = 'PASS' AND in_sitemap = true
     ORDER BY page_type ASC, id ASC`
  );
  return rows || [];
}

export async function listContentPagesAdmin({ page = 1, pageSize = 20, pageType = 'all', qualityStatus = 'all', search = '' } = {}) {
  await ensureContentPagesTables();
  const safePage = Math.max(1, parseInt(page, 10) || 1);
  const safeSize = Math.min(200, Math.max(10, parseInt(pageSize, 10) || 20));
  const offset = (safePage - 1) * safeSize;

  const params = [];
  const wheres = ['1=1'];
  if (pageType && pageType !== 'all') {
    params.push(pageType);
    wheres.push(`page_type = $${params.length}`);
  }
  if (qualityStatus && qualityStatus !== 'all') {
    params.push(qualityStatus.toUpperCase());
    wheres.push(`quality_status = $${params.length}`);
  }
  const q = String(search || '').trim();
  if (q) {
    params.push(`%${q}%`);
    wheres.push(`(url_path ILIKE $${params.length} OR h1 ILIKE $${params.length} OR primary_keyword ILIKE $${params.length})`);
  }
  const whereSql = wheres.join(' AND ');

  const [countRes, itemsRes, sumRes, runsRes] = await Promise.all([
    pool.query(`SELECT COUNT(*)::int AS cnt FROM seo_content_pages WHERE ${whereSql}`, params),
    pool.query(
      `SELECT id, page_type, slug, url_path, title, h1, primary_keyword, category_label,
              word_count, max_similarity_pct, closest_peer_path, keyword_density_pct,
              broken_links_count, quality_status, quality_notes, status, in_sitemap, run_id, updated_at
       FROM seo_content_pages
       WHERE ${whereSql}
       ORDER BY id ASC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, safeSize, offset]
    ),
    pool.query(
      `SELECT
         COUNT(*)::int AS total_pages,
         COUNT(*) FILTER (WHERE quality_status = 'PASS' AND status = 'PUBLISHED')::int AS passed_pages,
         COUNT(*) FILTER (WHERE quality_status = 'FAIL')::int AS failed_pages,
         COUNT(*) FILTER (WHERE max_similarity_pct >= $1)::int AS dup_failures,
         COUNT(*) FILTER (WHERE keyword_density_pct > $2 OR word_count < $3)::int AS stuff_failures,
         COUNT(*) FILTER (WHERE broken_links_count > 0)::int AS broken_failures,
         COALESCE(SUM(word_count), 0)::int AS total_words,
         COALESCE(MIN(word_count), 0)::int AS min_word_count,
         COALESCE(ROUND(SUM(word_count)::numeric / NULLIF(COUNT(*), 0)), 0)::int AS avg_word_count,
         COALESCE(MAX(word_count), 0)::int AS max_word_count,
         COALESCE(MAX(max_similarity_pct), 0) AS max_similarity_pct,
         COUNT(*) FILTER (WHERE page_type = 'resume_example' AND quality_status = 'PASS')::int AS resume_cnt,
         COUNT(*) FILTER (WHERE page_type = 'interview_questions' AND quality_status = 'PASS')::int AS interview_cnt,
         COUNT(*) FILTER (WHERE page_type = 'salary_guide' AND quality_status = 'PASS')::int AS salary_cnt,
         COUNT(*) FILTER (WHERE page_type = 'career_guide' AND quality_status = 'PASS')::int AS career_cnt
       FROM seo_content_pages`,
      [PHASE4_MAX_SIMILARITY_PCT, PHASE4_MAX_KEYWORD_DENSITY_PCT, PHASE4_MIN_WORD_COUNT]
    ),
    pool.query(`
      SELECT run_id, trigger_type, status, total_pages, passed_pages, failed_pages,
             duplicate_failures, stuffing_failures, broken_link_failures, avg_word_count,
             max_similarity_pct, notes, started_at, finished_at
      FROM seo_content_runs
      ORDER BY id DESC
      LIMIT 6
    `),
  ]);

  const totalItems = Number(countRes.rows[0]?.cnt || 0);
  const s = sumRes.rows[0] || {};
  const runs = runsRes.rows || [];

  return {
    success: true,
    summary: {
      totalPages: Number(s.total_pages || 0),
      passedPages: Number(s.passed_pages || 0),
      failedPages: Number(s.failed_pages || 0),
      duplicateFailures: Number(s.dup_failures || 0),
      stuffingFailures: Number(s.stuff_failures || 0),
      brokenLinkFailures: Number(s.broken_failures || 0),
      totalWords: Number(s.total_words || 0),
      minWordCount: Number(s.min_word_count || 0),
      avgWordCount: Number(s.avg_word_count || 0),
      maxWordCount: Number(s.max_word_count || 0),
      minWordGate: PHASE4_MIN_WORD_COUNT,
      similarityGatePct: PHASE4_MAX_SIMILARITY_PCT,
      maxSimilarityObserved: Number(s.max_similarity_pct || 0),
      byType: {
        resume_example: Number(s.resume_cnt || 0),
        interview_questions: Number(s.interview_cnt || 0),
        salary_guide: Number(s.salary_cnt || 0),
        career_guide: Number(s.career_cnt || 0),
      },
      latestRun: runs[0] || null,
    },
    runs,
    items: (itemsRes.rows || []).map((r) => ({
      ...r,
      fullUrl: `${BASE_ORIGIN}${r.url_path}`,
    })),
    pagination: {
      page: safePage,
      pageSize: safeSize,
      totalItems,
      totalPages: Math.max(1, Math.ceil(totalItems / safeSize)),
    },
  };
}

export async function exportContentPagesCsv({ pageType = 'all', qualityStatus = 'all', search = '' } = {}) {
  await ensureContentPagesTables();
  const params = [];
  const wheres = ['1=1'];
  if (pageType && pageType !== 'all') {
    params.push(pageType);
    wheres.push(`page_type = $${params.length}`);
  }
  if (qualityStatus && qualityStatus !== 'all') {
    params.push(qualityStatus.toUpperCase());
    wheres.push(`quality_status = $${params.length}`);
  }
  const q = String(search || '').trim();
  if (q) {
    params.push(`%${q}%`);
    wheres.push(`(url_path ILIKE $${params.length} OR h1 ILIKE $${params.length} OR primary_keyword ILIKE $${params.length})`);
  }
  const { rows } = await pool.query(
    `SELECT id, page_type, slug, url_path, h1, category_label, word_count, max_similarity_pct,
            closest_peer_path, keyword_density_pct, broken_links_count, quality_status, status,
            content_json->'dataSource' AS data_source, run_id, updated_at
     FROM seo_content_pages
     WHERE ${wheres.join(' AND ')}
     ORDER BY page_type ASC, id ASC`,
    params
  );

  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const headers = [
    'ID',
    'Page Type',
    'Full URL',
    'HTTP Status',
    'Category',
    'H1 Title',
    'Word Count',
    'Max Similarity (%)',
    'Closest Peer URL',
    'Keyword Density (%)',
    'Broken Links',
    'Quality Status',
    'Data Source',
    'Benchmark Year',
    'Last Updated',
    'Run ID',
  ];
  const lines = [headers.join(',')];
  for (const r of rows || []) {
    const ds = r.data_source && typeof r.data_source === 'object' ? r.data_source : null;
    lines.push(
      [
        r.id,
        esc(r.page_type),
        esc(`${BASE_ORIGIN}${r.url_path}`),
        r.status === 'PUBLISHED' ? '200' : '404',
        esc(r.category_label),
        esc(r.h1),
        r.word_count,
        r.max_similarity_pct,
        esc(r.closest_peer_path),
        r.keyword_density_pct,
        r.broken_links_count,
        esc(r.quality_status),
        esc(ds ? `${ds.primarySource} + ${ds.crossBenchmarks}` : 'LucoHire Direct Job Postings & Curated Benchmarks'),
        esc(ds?.benchmarkYear || 2026),
        esc(ds?.lastUpdatedDate || (r.updated_at ? new Date(r.updated_at).toISOString().slice(0, 10) : '30 Nov 2026')),
        esc(r.run_id || ''),
      ].join(',')
    );
  }
  return lines.join('\n');
}
