import { load as cheerioLoad } from 'cheerio';
import { pool } from '../config/db.js';

const BASE_ORIGIN = 'https://lucohire.com';
let _phase7TablesReady = null;

/**
 * Returns ISO week string like "2026-W49".
 */
export function getIsoWeekKey(date = new Date()) {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

function countWords(text) {
  return String(text || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
}

function makeRunId(prefix = 'P7') {
  const stamp = new Date().toISOString().replace(/[-:T.Z]/g, '').slice(0, 14);
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `${prefix}-${stamp}-${rand}`;
}

/**
 * Ensures Phase 7 tables (weekly distribution drafts, Google Alerts brand monitoring, and run logs) exist.
 */
export async function ensurePhase7Tables() {
  if (_phase7TablesReady) return _phase7TablesReady;
  _phase7TablesReady = pool
    .query(`
      CREATE TABLE IF NOT EXISTS seo_distribution_drafts (
        id SERIAL PRIMARY KEY,
        week_key VARCHAR(16) NOT NULL,
        run_id VARCHAR(64) NOT NULL,
        source_page_id INT,
        source_url_path VARCHAR(220) NOT NULL,
        source_page_type VARCHAR(32) NOT NULL,
        source_title VARCHAR(220) NOT NULL,
        linkedin_draft TEXT NOT NULL,
        linkedin_word_count INT DEFAULT 0,
        instagram_draft TEXT NOT NULL,
        instagram_word_count INT DEFAULT 0,
        quora_question VARCHAR(320) NOT NULL,
        quora_answer TEXT NOT NULL,
        medium_title VARCHAR(260) NOT NULL,
        medium_article TEXT NOT NULL,
        medium_word_count INT DEFAULT 0,
        status VARCHAR(24) NOT NULL DEFAULT 'DRAFT',
        owner_notes TEXT DEFAULT '',
        posted_urls_json JSONB NOT NULL DEFAULT '{}'::jsonb,
        approved_at TIMESTAMPTZ,
        posted_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW(),
        UNIQUE (week_key, source_url_path)
      );
      CREATE INDEX IF NOT EXISTS idx_seo_dist_week_status ON seo_distribution_drafts (week_key, status);

      CREATE TABLE IF NOT EXISTS seo_brand_alerts (
        id SERIAL PRIMARY KEY,
        alert_query VARCHAR(140) NOT NULL UNIQUE,
        google_alerts_url VARCHAR(320) NOT NULL,
        rss_feed_url VARCHAR(400) DEFAULT '',
        status VARCHAR(24) NOT NULL DEFAULT 'CONFIGURED',
        mentions_count INT DEFAULT 0,
        latest_mentions_json JSONB NOT NULL DEFAULT '[]'::jsonb,
        last_checked_at TIMESTAMPTZ,
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS seo_distribution_runs (
        id SERIAL PRIMARY KEY,
        run_id VARCHAR(64) NOT NULL UNIQUE,
        week_key VARCHAR(16) NOT NULL,
        trigger_type VARCHAR(32) NOT NULL DEFAULT 'manual',
        drafts_created INT DEFAULT 0,
        status VARCHAR(24) NOT NULL DEFAULT 'SUCCESS',
        notes TEXT DEFAULT '',
        created_at TIMESTAMPTZ DEFAULT NOW()
      );
    `)
    .catch((err) => {
      _phase7TablesReady = null;
      throw err;
    });
  return _phase7TablesReady;
}

export async function seedDefaultBrandAlerts() {
  await ensurePhase7Tables();
  const defaults = [
    {
      query: '"LucoHire"',
      url: 'https://www.google.com/alerts#1:0',
      notes: 'Exact brand mention monitoring across news, blogs, and web.',
    },
    {
      query: '"lucohire.com"',
      url: 'https://www.google.com/alerts#1:0',
      notes: 'Tracks domain citations, directories, and external backlink references.',
    },
    {
      query: '"LucoHire jobs"',
      url: 'https://www.google.com/alerts#1:0',
      notes: 'Tracks job-seeker discussions and employer portal reviews.',
    },
    {
      query: '"LucoHire ATS resume"',
      url: 'https://www.google.com/alerts#1:0',
      notes: 'Tracks mentions of free ATS resume checker & score reviews.',
    },
  ];

  for (const a of defaults) {
    await pool.query(
      `INSERT INTO seo_brand_alerts (alert_query, google_alerts_url, status, latest_mentions_json)
       VALUES ($1, $2, 'CONFIGURED', $3::jsonb)
       ON CONFLICT (alert_query) DO NOTHING`,
      [a.query, a.url, JSON.stringify([{ title: `Alert rule ready: ${a.notes}`, link: a.url, published: 'Manual Google Alerts RSS optional' }])]
    );
  }
}

function extractHighlights(page) {
  const cj = page.content_json || {};
  const type = page.page_type;
  const fullUrl = `${BASE_ORIGIN}${page.url_path}`;

  if (type === 'resume_example') {
    const skills = (cj.coreSkills || []).slice(0, 5);
    const tools = (cj.tools || []).slice(0, 4);
    const bullets = (cj.achievements || []).slice(0, 3);
    const checklist = (cj.atsChecklist || []).slice(0, 3);
    return {
      roleLabel: cj.roleName || page.h1,
      hook: `Applying for ${cj.roleName || 'tech'} roles in India and still getting filtered out by ATS? Here is what hiring teams actually screen for in under 8 seconds:`,
      points: [
        skills.length ? `Core skills to anchor above the fold: ${skills.join(', ')}.` : '',
        tools.length ? `Must-have tool stack recruiters search: ${tools.join(', ')}.` : '',
        bullets[0] ? `Quantified bullet benchmark: ${bullets[0]}` : '',
        checklist[0] || '',
      ].filter(Boolean),
      extraContext: cj.liveJobsCount > 0
        ? `LucoHire currently tracks ${Number(cj.liveJobsCount).toLocaleString('en-IN')}+ verified active openings across ${cj.domain || 'this specialty'} (${cj.avgSalLabel || 'competitive INR LPA'}).`
        : `Pair single-column ATS formatting with quantified business outcomes before applying directly on company career portals.`,
      cta: `Read the full ${cj.roleName || ''} resume breakdown & run your free ATS check: ${fullUrl}`,
      igTakeaways: [
        `Prioritize ${skills.slice(0, 3).join(', ')} in Skills.`,
        bullets[0] ? bullets[0].split(',')[0] + '.' : 'Quantify every experience bullet.',
        `Test your PDF free on LucoHire before applying.`,
      ],
      quoraQ: `What makes a ${cj.roleName || 'tech'} resume pass ATS screening in India in 2026?`,
      quoraA: `Most ${cj.roleName || 'candidates'} get rejected because they use multi-column templates or list vague responsibilities instead of measurable outcomes.\n\nFocus on three fixes:\n1. Put exact stack keywords upfront: ${skills.join(', ')} plus tools like ${tools.join(', ')}.\n2. Quantify deliverables: "${bullets[0] || 'Measure latency, revenue, or delivery improvements with numbers.'}"\n3. Export a clean single-column text-selectable PDF and check missing JD keywords before submitting.\n\nWe compiled real verified resume bullets and ATS checklists for ${cj.roleName || 'this role'} here: ${fullUrl}`,
      mediumSections: [
        { heading: 'Why Standard Resumes Fail ATS Screening', body: `${cj.intro || ''} Listing generic job descriptions no longer survives automated applicant tracking filters in India.` },
        { heading: 'Core Skills & Tool Stack Recruiters Search First', body: `Top hiring panels look immediately for:\n- ${skills.join('\n- ')}\n\nHands-on tools frequently verified: ${tools.join(', ')}.` },
        { heading: 'Quantified Achievement Bullet Examples', body: bullets.map((b) => `- ${b}`).join('\n') },
        { heading: 'Quick Pre-Apply ATS Checklist', body: checklist.map((c) => `- ${c}`).join('\n') },
      ],
    };
  }

  if (type === 'interview_questions') {
    const topics = (cj.keyTopics || []).slice(0, 4);
    const qs = (cj.questions || []).slice(0, 3);
    const mistakes = (cj.mistakesToAvoid || []).slice(0, 3);
    return {
      roleLabel: cj.roleName || page.h1,
      hook: `Preparing for ${cj.roleName || 'technical'} interviews in India? Panels skip textbook definitions and go straight to production trade-offs:`,
      points: [
        topics.length ? `Most tested competencies: ${topics.join(', ')}.` : '',
        qs[0] ? `Top panel question: "${qs[0].q}" (${qs[0].focus})` : '',
        qs[1] ? `Scenario check: "${qs[1].q}"` : '',
        mistakes[0] ? `Avoid this mistake: ${mistakes[0]}` : '',
      ].filter(Boolean),
      extraContext: `Structuring answers with concrete architecture constraints, metrics, and clear edge-case handling separates top-quartile candidates immediately.`,
      cta: `Get all interview questions, evaluation focus & model answers: ${fullUrl}`,
      igTakeaways: [
        `Master trade-offs around ${topics.slice(0, 2).join(' & ')}.`,
        `Prep for: ${qs[0]?.q?.slice(0, 55) || 'real scenario debugging'}.`,
        `Avoid vague team claims—own metrics clearly.`,
      ],
      quoraQ: `What kind of real-world interview questions are asked for ${cj.roleName || 'this'} roles in India?`,
      quoraA: `Hiring panels in India increasingly probe practical decision-making over memorized theory.\n\nKey questions candidates should prepare for ${cj.roleName || 'this role'}:\n${qs.map((x, idx) => `${idx + 1}. ${x.q} — Focus: ${x.focus} Approach: ${x.answer}`).join('\n')}\n\nCommon pitfall: ${mistakes[0] || 'Giving unquantified generic answers.'}\n\nFull role preparation guide with live job openings: ${fullUrl}`,
      mediumSections: [
        { heading: 'What Indian Hiring Panels Evaluate Today', body: cj.intro || page.meta_description },
        { heading: 'High-Frequency Questions & Winning Approaches', body: qs.map((x, i) => `### ${i + 1}. ${x.q}\n**Evaluation Focus:** ${x.focus}\n${x.answer}`).join('\n\n') },
        { heading: 'Mistakes That Cost Candidates Offers', body: mistakes.map((m) => `- ${m}`).join('\n') },
      ],
    };
  }

  if (type === 'salary_guide') {
    const bands = cj.experienceBands || [];
    const cities = (cj.cityBreakdown || []).slice(0, 4);
    const drivers = (cj.salaryDrivers || []).slice(0, 3);
    return {
      roleLabel: cj.roleName || page.h1,
      hook: `How much do ${cj.roleName || 'professionals'} actually earn in India right now? Here is the real INR LPA benchmark across cities and experience bands:`,
      points: [
        ...bands.map((b) => `${b.level}: ${b.range} — ${b.focus}`),
        cities[0] && cities[1] ? `City spread: ${cities[0].city} mid-level ${cities[0].mid} vs ${cities[1].city} ${cities[1].mid}.` : '',
      ].filter(Boolean),
      extraContext: `Top pay accelerators right now include ${drivers.join(', ')}. Verify fixed base versus variable bonuses before signing any Indian CTC offer.`,
      cta: `See the full city-by-city INR LPA breakdown & live open jobs: ${fullUrl}`,
      igTakeaways: [
        bands[0] ? `Fresher: ${bands[0].range}` : 'Entry benchmarks verified.',
        bands[1] ? `Mid-Level: ${bands[1].range}` : 'Mid-band metro spreads.',
        bands[2] ? `Senior: ${bands[2].range}` : 'Check city LPA table.',
      ],
      quoraQ: `What is the realistic ${cj.roleName || ''} salary in India across Bengaluru, Hyderabad, and Pune?`,
      quoraA: `Actual cash compensation in India varies widely between product startups, GCCs, and consulting firms:\n\n${bands.map((b) => `- ${b.level}: ${b.range}`).join('\n')}\n\nTop metro mid-level ranges:\n${cities.map((c) => `- ${c.city}: ${c.mid} (Senior: ${c.senior})`).join('\n')}\n\nKey pay drivers: ${drivers.join('; ')}.\n\nFull city salary matrix & live employer jobs: ${fullUrl}`,
      mediumSections: [
        { heading: 'Experience-Wise INR LPA Compensation', body: bands.map((b) => `- **${b.level}:** ${b.range} (${b.focus})`).join('\n') },
        { heading: 'Metro City Compensation Comparison', body: cities.map((c) => `- **${c.city}:** Entry ${c.entry} | Mid ${c.mid} | Senior ${c.senior}`).join('\n') },
        { heading: 'Top Accelerators & Offer Negotiation', body: drivers.map((d) => `- ${d}`).join('\n') },
      ],
    };
  }

  // career_guide
  const steps = (cj.steps || []).slice(0, 4);
  const pitfalls = (cj.pitfalls || []).slice(0, 3);
  const faqs = (cj.faqs || []).slice(0, 3);
  return {
    roleLabel: page.category_label || 'Career Growth',
    hook: `${page.h1}: Most job seekers work hard in the wrong order. Use this step-by-step India playbook instead:`,
    points: steps.map((s, i) => `Step ${i + 1} — ${s.heading}: ${s.actionTip || s.detail}`),
    extraContext: `${cj.intro || page.meta_description} Built for ${cj.audience || 'Indian job seekers'} aiming for direct employer shortlists.`,
    cta: `Read the full playbook with FAQ & pitfalls checklist: ${fullUrl}`,
    igTakeaways: steps.slice(0, 3).map((s) => `${s.heading}.`),
    quoraQ: `${page.h1} — What practical steps actually work in India?`,
    quoraA: `${cj.intro || ''}\n\nRecommended step-by-step blueprint:\n${steps.map((s, i) => `${i + 1}. ${s.heading}: ${s.detail} (${s.actionTip})`).join('\n')}\n\nAvoid these common mistakes:\n${pitfalls.map((p) => `- ${p}`).join('\n')}\n\nComplete guide & direct job links: ${fullUrl}`,
    mediumSections: [
      { heading: 'Who This Playbook Helps Most', body: `${cj.intro || ''} Target audience: ${cj.audience || 'Indian professionals'}.` },
      { heading: 'Step-by-Step Execution Plan', body: steps.map((s, i) => `### Step ${i + 1}: ${s.heading}\n${s.detail}\n*Action Tip:* ${s.actionTip}`).join('\n\n') },
      { heading: 'Common Pitfalls & FAQs', body: `${pitfalls.map((p) => `- ${p}`).join('\n')}\n\n${faqs.map((f) => `**Q: ${f.q}**\n${f.a}`).join('\n\n')}` },
    ],
  };
}

function clampWordRange(text, minWords, maxWords, fillerSentences) {
  let out = String(text || '').replace(/\s+\n/g, '\n').trim();
  let words = countWords(out);

  for (const extra of fillerSentences) {
    if (words >= minWords) break;
    if (extra) {
      out = `${out}\n\n${extra}`;
      words = countWords(out);
    }
  }

  if (words > maxWords) {
    const tokens = out.split(/\s+/);
    out = tokens.slice(0, maxWords).join(' ').replace(/[,;:\-]+$/, '') + '...';
  }
  return { text: out, words: countWords(out) };
}

function buildAllChannelDrafts(page) {
  const h = extractHighlights(page);
  const fullUrl = `${BASE_ORIGIN}${page.url_path}`;

  // 1. LinkedIn (~200 words: strict 175-225 band)
  const liRaw = [
    h.hook,
    '',
    h.points.map((p) => `-> ${p}`).join('\n'),
    '',
    h.extraContext,
    '',
    h.cta,
    '',
    '#LucoHire #CareerIndia #JobSearch #HiringIndia #ATSResume',
  ].join('\n');

  const liFinal = clampWordRange(liRaw, 180, 220, [
    `Key takeaway for candidates this week: skip spray-and-pray applications on stale portals. Focus on verified direct company career openings, align 8–10 real skills directly with the role description, and quantify measurable outcomes across latency, quality, cost savings, or revenue impact.`,
    `Explore verified direct employer openings, salary benchmarks, and our free 6-second ATS resume analyzer directly on LucoHire (${fullUrl}). Save this post for your next application sprint!`,
  ]);

  // 2. Instagram (~50 words: strict 42-58 band)
  const igRaw = [
    `${page.h1.split(':')[0]}`,
    ...h.igTakeaways.slice(0, 2).map((t) => `- ${t}`),
    `Full free guide on LucoHire (link in bio): ${page.url_path}`,
    '#LucoHire #JobsIndia #ResumeTips',
  ].join('\n');

  const igFinal = clampWordRange(igRaw, 42, 56, [
    'Benchmark real skills, salary LPA ranges, and verified direct company openings in minutes.',
  ]);

  // 3. Quora Q&A
  const quoraQuestion = h.quoraQ;
  const quoraAnswer = h.quoraA;

  // 4. Medium Markdown Article (850–1,080 original words + Canonical URL)
  const mediumTitle = `${page.h1}: A Field Guide for India's 2026 Hiring Market`;
  const roleLabel = h.roleLabel || page.category_label || page.h1;
  const cj = page.content_json || {};
  const liveJobsNote = cj.liveJobsCount > 0
    ? `LucoHire currently indexes ${Number(cj.liveJobsCount).toLocaleString('en-IN')}+ verified active openings across ${cj.domain || roleLabel} teams in India (${cj.avgSalLabel || 'market-aligned INR LPA bands'}).`
    : `Across verified direct employer portals indexed by LucoHire in 2026, hiring panels filter applications faster than ever using structured ATS rubrics.`;

  const extraDepthBlock = page.page_type === 'resume_example'
    ? `Recruiters reviewing ${roleLabel} profiles prioritize ${(cj.coreSkills || []).slice(0, 6).join(', ') || 'verified core execution skills'} backed by hands-on production usage of ${(cj.tools || []).slice(0, 5).join(', ') || 'industry-standard tooling'}. Rather than listing responsibilities copied from old job descriptions, winning candidates frame every role using measurable delivery deltas:\n\n${(cj.achievements || []).map((b, idx) => `${idx + 1}. **Production Benchmark #${idx + 1}:** ${b}`).join('\n')}\n\nBefore submitting to direct career portals, verify these formatting safeguards:\n${(cj.atsChecklist || []).map((c) => `- ${c}`).join('\n')}`
    : page.page_type === 'salary_guide'
      ? `When evaluating ${roleLabel} offers in India, total cost-to-company (CTC) numbers often mask wide gaps between guaranteed fixed base and retention-linked variables. Across verified 2026 employer brackets:\n\n${(cj.experienceBands || []).map((b) => `- **${b.level}:** ${b.range} — Focus area: ${b.focus}`).join('\n')}\n\nMetro hub spreads also shape realistic negotiation ceilings:\n${(cj.cityBreakdown || []).slice(0, 5).map((c) => `- **${c.city}:** Entry ${c.entry} | Mid-Level ${c.mid} | Senior ${c.senior}`).join('\n')}\n\nPrimary compensation multipliers observed across top-quartile offers: ${(cj.salaryDrivers || []).join('; ')}.`
      : page.page_type === 'interview_questions'
        ? `Indian engineering and product panels evaluate ${roleLabel} candidates less on textbook recall and more on real failure-mode reasoning across ${(cj.keyTopics || []).join(', ') || 'core production systems'}.\n\n${(cj.questions || []).slice(0, 4).map((q, idx) => `### Scenario ${idx + 1}: ${q.q}\n- **What Panels Test:** ${q.focus}\n- **Strong Response Framework:** ${q.answer}`).join('\n\n')}\n\nFrequent disqualification triggers:\n${(cj.mistakesToAvoid || []).map((m) => `- ${m}`).join('\n')}`
        : `Most ${roleLabel} job seekers invest 80% of their weekly effort into blind one-click applications instead of structured high-intent outreach.\n\n${(cj.steps || []).map((s, idx) => `### Phase ${idx + 1}: ${s.heading}\n${s.detail}\n- **Immediate Execution Step:** ${s.actionTip}`).join('\n\n')}\n\nPitfalls that silently stall callbacks:\n${(cj.pitfalls || []).map((p) => `- ${p}`).join('\n')}\n\n${(cj.faqs || []).slice(0, 2).map((f) => `**FAQ — ${f.q}**\n${f.a}`).join('\n\n')}`;

  const mediumParts = [
    `# ${mediumTitle}`,
    '',
    `> **Canonical URL:** ${fullUrl} (Published first on LucoHire; always configure this exact URL in Medium Story Settings → Advanced Settings → Customize Canonical Link before hitting Publish.)`,
    '',
    `## 1. Why Strong ${roleLabel} Candidates Get Screened Out in 2026`,
    `${liveJobsNote} Yet even experienced professionals regularly hear nothing back after applying to high-fit roles across Bengaluru, Hyderabad, Pune, Delhi NCR, and Mumbai. The disconnect rarely comes down to capability alone. It happens because automated Applicant Tracking Systems (ATS) parse skills rigidly while human recruiters spend less than eight seconds scanning each shortlist card.`,
    '',
    `Instead of treating every portal submission like a lottery ticket, top-performing candidates treat job search distribution like an engineering feedback loop: align signal density to verified employer demand, benchmark compensation expectations transparently, and prove impact through concrete production metrics rather than generic buzzwords.`,
    '',
    `## 2. Before vs. After: Rebuilding Signal Quality Without Keyword Stuffing`,
    `- **Weak Generic Framing:** "Responsible for collaborating with cross-functional teams on ${roleLabel} projects and improving overall efficiency and stakeholder satisfaction." Hiring managers skip sentences like this because any applicant can claim them without proof.`,
    `- **High-Signal Evidence Framing:** ${h.points.join(' ')} Every claim pairs a searchable skill or benchmark with an observable constraint, timeframe, or business metric.`,
    '',
    `Notice the structural shift: recruiters do not reward adjectives ("passionate", "dynamic", "synergistic"); they reward concrete noun-verb-metric triplets grounded in real systems and measurable outcomes.`,
    '',
    `## 3. The 8-Second Recruiter & Hiring-Manager Evaluation Rubric`,
    `Across both product startups and Global Capability Centres (GCCs) hiring in India right now, shortlisting conversations consistently hinge on four quick checks:`,
    `- **Role-Fit Clarity Above the Fold:** Does the first third of the profile immediately confirm ${roleLabel} scope, seniority, and primary domain alignment without forcing the reader to hunt?`,
    `- **Auditable Tooling & Stack Proof:** Are core tools named inside real deliverables rather than dumped inside an unverified comma-separated footer?`,
    `- **Scope & Ownership Differentiation:** Is it crystal clear what the candidate personally architected, debugged, measured, or closed versus what a wider 12-person department shipped?`,
    `- **Comp & Location Realism:** Are expected base cash versus variable ESOP/bonus components calibrated against live metro benchmarks so late-stage offer negotiations never collapse?`,
    '',
    `## 4. Deep Tactical Blueprint for ${roleLabel}`,
    extraDepthBlock,
    '',
    `## 5. A Practical 7-Day Execution Sprint Before Your Next Application Batch`,
    `To turn these benchmarks into interviews over the next seven days, run a disciplined weekly cadence rather than mass-applying every evening:`,
    `1. **Days 1–2 (Audit & Calibration):** Rewrite your top three impact statements using concrete scope, baseline, and outcome numbers. Run your clean single-column PDF through an ATS keyword gap check against three target Indian job descriptions.`,
    `2. **Days 3–4 (Targeted Direct Portal Applications):** Prioritize verified direct company career pages over third-party aggregator reposts so your application enters the employer ATS cleanly without stale scraping delays.`,
    `3. **Days 5–6 (Interview Trade-Off Drills & Salary Anchoring):** Practice explaining architectural trade-offs, incident post-mortems, and cross-team prioritization aloud in 90-second structured answers, and verify your fixed-base target against metro LPA bands.`,
    `4. **Day 7 (Pipeline Review):** Track shortlist conversion rate per channel (direct career page vs. referral vs. recruiter screen) and refine your positioning headline for the next weekly sprint.`,
    '',
    ...h.mediumSections.map((sec) => `### Benchmark Summary: ${sec.heading}\n${sec.body}`),
    '',
    '---',
    `**Canonical URL:** [${fullUrl}](${fullUrl})`,
    '',
    `Explore live verified company openings, free ATS resume scoring, and transparent 2026 India salary guides at **[LucoHire](${fullUrl})**.`,
  ];

  let mediumArticle = mediumParts.join('\n');
  const closingBenchmarks = [
    `Additional hiring insight for Indian professionals targeting ${roleLabel} roles: maintain strict consistency between the role title in your header, your portfolio/GitHub case studies, and your LinkedIn Experience bullets. Discrepancies in dates, stack versions, or ownership level frequently trigger manual hold flags during background and technical panel calibration.`,
    `Finally, remember that external content distribution is a compounding asset: whether you share this playbook on Medium with its canonical link pointing back to ${fullUrl}, publish a concise takeaway thread on LinkedIn, or answer candidate questions on Quora, every helpful benchmark builds long-term search trust and direct candidate discovery.`,
  ];
  for (const extraPara of closingBenchmarks) {
    if (countWords(mediumArticle) >= 870) break;
    mediumArticle = `${mediumArticle}\n\n${extraPara}`;
  }

  return {
    linkedinDraft: liFinal.text,
    linkedinWordCount: liFinal.words,
    instagramDraft: igFinal.text,
    instagramWordCount: igFinal.words,
    quoraQuestion,
    quoraAnswer,
    mediumTitle,
    mediumArticle,
    mediumWordCount: countWords(mediumArticle),
  };
}

/**
 * Generates up to `targetCount` (default 5) weekly multi-channel distribution drafts for the current ISO week.
 * Zero paid AI APIs and ZERO auto-posting — all created in DRAFT awaiting owner approval.
 */
export async function generateWeeklyDistributionDrafts({
  triggerType = 'manual',
  targetCount = 5,
  addMore = false,
} = {}) {
  await ensurePhase7Tables();
  await seedDefaultBrandAlerts();

  const weekKey = getIsoWeekKey();
  const runId = makeRunId('P7');

  const existingRes = await pool.query(
    `SELECT source_url_path, source_page_type FROM seo_distribution_drafts WHERE week_key = $1`,
    [weekKey]
  );
  const existingPathsThisWeek = new Set((existingRes.rows || []).map((r) => r.source_url_path));
  const extractRoleKey = (urlOrSlug) => {
    const seg = String(urlOrSlug || '').split('/').filter(Boolean).pop() || '';
    return seg.toLowerCase().trim();
  };
  const existingRolesThisWeek = new Set((existingRes.rows || []).map((r) => extractRoleKey(r.source_url_path)));

  if (!addMore && existingPathsThisWeek.size >= targetCount) {
    const notes = `Week ${weekKey} already has ${existingPathsThisWeek.size} weekly drafts ready for approval (zero duplicates created).`;
    await pool.query(
      `INSERT INTO seo_distribution_runs (run_id, week_key, trigger_type, drafts_created, status, notes)
       VALUES ($1, $2, $3, 0, 'SUCCESS', $4)`,
      [runId, weekKey, triggerType, notes]
    );
    return {
      success: true,
      runId,
      weekKey,
      draftsCreated: 0,
      currentWeekDrafts: existingPathsThisWeek.size,
      notes,
    };
  }

  // Pull previously used paths so we rotate fresh content week over week across all 4 pillars with ZERO same-week role repeats
  const [recentRes, pagesRes] = await Promise.all([
    pool.query(`SELECT source_url_path FROM seo_distribution_drafts ORDER BY id DESC LIMIT 40`),
    pool.query(`
      SELECT id, page_type, slug, url_path, title, meta_description, h1, category_label, content_json
      FROM seo_content_pages
      WHERE status = 'PUBLISHED' AND quality_status = 'PASS'
      ORDER BY id ASC
    `),
  ]);

  const recentlyUsed = new Set((recentRes.rows || []).map((r) => r.source_url_path));
  const recentlyUsedRoles = new Set((recentRes.rows || []).map((r) => extractRoleKey(r.source_url_path)));
  const allPages = pagesRes.rows || [];
  const buckets = {
    resume_example: [],
    interview_questions: [],
    salary_guide: [],
    career_guide: [],
  };

  for (const p of allPages) {
    if (existingPathsThisWeek.has(p.url_path)) continue;
    if (buckets[p.page_type]) buckets[p.page_type].push(p);
  }

  // Sort fresh unused paths and unused role slugs ahead of previously used ones
  for (const k of Object.keys(buckets)) {
    buckets[k].sort((a, b) => {
      const aScore = (recentlyUsed.has(a.url_path) ? 2 : 0) + (recentlyUsedRoles.has(extractRoleKey(a.slug || a.url_path)) ? 1 : 0);
      const bScore = (recentlyUsed.has(b.url_path) ? 2 : 0) + (recentlyUsedRoles.has(extractRoleKey(b.slug || b.url_path)) ? 1 : 0);
      return aScore - bScore || Number(a.id) - Number(b.id);
    });
  }

  const order = ['resume_example', 'salary_guide', 'interview_questions', 'career_guide', 'resume_example'];
  const needed = addMore ? targetCount : Math.max(0, targetCount - existingPathsThisWeek.size);
  const selected = [];
  const usedInPick = new Set();
  const usedRoleSlugs = new Set(existingRolesThisWeek);

  let safety = 0;
  while (selected.length < needed && safety < 120) {
    const typeKey = order[safety % order.length];
    const nextPage = (buckets[typeKey] || []).find((p) => {
      const rKey = extractRoleKey(p.slug || p.url_path);
      return !usedInPick.has(p.url_path) && !usedRoleSlugs.has(rKey);
    });
    if (nextPage) {
      usedInPick.add(nextPage.url_path);
      usedRoleSlugs.add(extractRoleKey(nextPage.slug || nextPage.url_path));
      selected.push(nextPage);
    }
    safety++;
  }

  // Emergency fallback only if all slugs across DB are exhausted
  if (selected.length < needed) {
    for (const typeKey of order) {
      if (selected.length >= needed) break;
      const fallbackPage = (buckets[typeKey] || []).find((p) => !usedInPick.has(p.url_path));
      if (fallbackPage) {
        usedInPick.add(fallbackPage.url_path);
        selected.push(fallbackPage);
      }
    }
  }

  let created = 0;
  for (const page of selected) {
    const built = buildAllChannelDrafts(page);
    const ins = await pool.query(
      `INSERT INTO seo_distribution_drafts
        (week_key, run_id, source_page_id, source_url_path, source_page_type, source_title,
         linkedin_draft, linkedin_word_count, instagram_draft, instagram_word_count,
         quora_question, quora_answer, medium_title, medium_article, medium_word_count, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,'DRAFT')
       ON CONFLICT (week_key, source_url_path) DO NOTHING`,
      [
        weekKey,
        runId,
        page.id,
        page.url_path,
        page.page_type,
        page.h1,
        built.linkedinDraft,
        built.linkedinWordCount,
        built.instagramDraft,
        built.instagramWordCount,
        built.quoraQuestion,
        built.quoraAnswer,
        built.mediumTitle,
        built.mediumArticle,
        built.mediumWordCount,
      ]
    );
    created += Number(ins.rowCount || 0);
  }

  const totalWeekRes = await pool.query(
    `SELECT COUNT(*)::int AS cnt FROM seo_distribution_drafts WHERE week_key = $1`,
    [weekKey]
  );
  const currentWeekDrafts = Number(totalWeekRes.rows[0]?.cnt || 0);
  const notes = `Generated ${created} multi-channel drafts for ${weekKey} (LinkedIn ~200w, Instagram ~50w, Quora Q&A, Medium article). Manual approval required — zero auto-posting.`;

  await pool.query(
    `INSERT INTO seo_distribution_runs (run_id, week_key, trigger_type, drafts_created, status, notes)
     VALUES ($1, $2, $3, $4, 'SUCCESS', $5)`,
    [runId, weekKey, triggerType, created, notes]
  );

  return {
    success: true,
    runId,
    weekKey,
    draftsCreated: created,
    currentWeekDrafts,
    notes,
  };
}

export async function listDistributionDashboardAdmin({
  week = 'all',
  status = 'all',
  search = '',
  page = 1,
  pageSize = 10,
} = {}) {
  await ensurePhase7Tables();
  await seedDefaultBrandAlerts();

  const currentWeek = getIsoWeekKey();
  const safePage = Math.max(1, parseInt(page, 10) || 1);
  const safeSize = Math.min(50, Math.max(5, parseInt(pageSize, 10) || 10));
  const offset = (safePage - 1) * safeSize;

  const params = [];
  const wheres = ['1=1'];
  if (week && week !== 'all') {
    params.push(week);
    wheres.push(`week_key = $${params.length}`);
  }
  if (status && status !== 'all') {
    params.push(status.toUpperCase());
    wheres.push(`status = $${params.length}`);
  }
  const q = String(search || '').trim();
  if (q) {
    params.push(`%${q}%`);
    wheres.push(`(source_title ILIKE $${params.length} OR source_url_path ILIKE $${params.length} OR quora_question ILIKE $${params.length})`);
  }
  const whereSql = wheres.join(' AND ');

  const [countRes, draftsRes, sumRes, weeksRes, alertsRes, runsRes] = await Promise.all([
    pool.query(`SELECT COUNT(*)::int AS cnt FROM seo_distribution_drafts WHERE ${whereSql}`, params),
    pool.query(
      `SELECT *
       FROM seo_distribution_drafts
       WHERE ${whereSql}
       ORDER BY id DESC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, safeSize, offset]
    ),
    pool.query(
      `SELECT
        COUNT(*) FILTER (WHERE week_key = $1)::int AS current_week_drafts,
        COUNT(*)::int AS total_drafts,
        COUNT(*) FILTER (WHERE status = 'DRAFT')::int AS pending_draft_count,
        COUNT(*) FILTER (WHERE status = 'APPROVED')::int AS approved_count,
        COUNT(*) FILTER (WHERE status = 'POSTED')::int AS posted_count,
        COUNT(*) FILTER (WHERE status = 'REJECTED')::int AS rejected_count
       FROM seo_distribution_drafts`,
      [currentWeek]
    ),
    pool.query(`SELECT DISTINCT week_key FROM seo_distribution_drafts ORDER BY week_key DESC`),
    pool.query(`SELECT * FROM seo_brand_alerts ORDER BY id ASC`),
    pool.query(`SELECT * FROM seo_distribution_runs ORDER BY id DESC LIMIT 8`),
  ]);

  const s = sumRes.rows[0] || {};
  const alerts = alertsRes.rows || [];
  const totalItems = Number(countRes.rows[0]?.cnt || 0);

  // Build Next Week Rotation Plan preview (5 distinct roles across pillars)
  const nextWeekDate = new Date(Date.now() + 7 * 86400000);
  const nextWeekKey = getIsoWeekKey(nextWeekDate);
  const usedRecentRes = await pool.query(`SELECT source_url_path FROM seo_distribution_drafts ORDER BY id DESC LIMIT 60`);
  const usedPathsSet = new Set((usedRecentRes.rows || []).map((r) => r.source_url_path));
  const usedSlugsSet = new Set((usedRecentRes.rows || []).map((r) => String(r.source_url_path || '').split('/').pop()?.toLowerCase() || ''));
  const candidatePoolRes = await pool.query(
    `SELECT page_type, slug, url_path, h1
     FROM seo_content_pages
     WHERE status = 'PUBLISHED' AND quality_status = 'PASS'
     ORDER BY id ASC`
  );
  const planOrder = ['resume_example', 'salary_guide', 'interview_questions', 'career_guide', 'salary_guide'];
  const nextWeekPlan = [];
  const pickedPlanSlugs = new Set();
  for (const pillar of planOrder) {
    const cand = (candidatePoolRes.rows || []).find((p) => {
      const slugKey = String(p.slug || '').toLowerCase();
      return p.page_type === pillar && !usedPathsSet.has(p.url_path) && !usedSlugsSet.has(slugKey) && !pickedPlanSlugs.has(slugKey);
    }) || (candidatePoolRes.rows || []).find((p) => {
      const slugKey = String(p.slug || '').toLowerCase();
      return p.page_type === pillar && !usedPathsSet.has(p.url_path) && !pickedPlanSlugs.has(slugKey);
    });
    if (cand) {
      pickedPlanSlugs.add(String(cand.slug || '').toLowerCase());
      nextWeekPlan.push({
        weekKey: nextWeekKey,
        pillar: cand.page_type,
        slug: cand.slug,
        title: cand.h1,
        urlPath: cand.url_path,
      });
    }
  }

  const lastAlertSync = alerts.reduce((latest, a) => {
    const t = a.last_checked_at ? new Date(a.last_checked_at).toISOString() : '';
    return t > latest ? t : latest;
  }, '');

  const postedCount = Number(s.posted_count || 0);
  const phaseStatus = postedCount > 0 ? 'Done (Live)' : 'Technical Fixes Done (0 Live Posted Links)';

  return {
    success: true,
    phaseStatus,
    currentWeek,
    nextWeekKey,
    nextWeekPlan,
    scheduleInfo: {
      cronExpression: '0 4 * * 1',
      description: 'Generates 5 weekly drafts every Monday 04:00 UTC via node-cron · Manual Approval Only (Zero Auto-Posting)',
    },
    summary: {
      currentWeekDrafts: Number(s.current_week_drafts || 0),
      weeklyTarget: 5,
      totalDrafts: Number(s.total_drafts || 0),
      pendingDraftCount: Number(s.pending_draft_count || 0),
      approvedCount: Number(s.approved_count || 0),
      postedCount,
      rejectedCount: Number(s.rejected_count || 0),
      activeBrandAlerts: alerts.length,
      lastAlertSync: lastAlertSync || null,
    },
    availableWeeks: (weeksRes.rows || []).map((w) => w.week_key),
    drafts: draftsRes.rows || [],
    brandAlerts: alerts,
    runs: runsRes.rows || [],
    pagination: {
      page: safePage,
      pageSize: safeSize,
      totalItems,
      totalPages: Math.max(1, Math.ceil(totalItems / safeSize)),
    },
  };
}

export async function updateDistributionDraft(id, updates = {}) {
  await ensurePhase7Tables();
  const rowId = parseInt(id, 10);
  if (!rowId) throw new Error('Valid draft ID required');

  const fields = [];
  const params = [];

  if (updates.status !== undefined) {
    const st = String(updates.status).toUpperCase();
    if (!['DRAFT', 'APPROVED', 'POSTED', 'REJECTED'].includes(st)) {
      throw new Error('Invalid status');
    }
    params.push(st);
    fields.push(`status = $${params.length}`);
    if (st === 'APPROVED') fields.push(`approved_at = NOW()`);
    if (st === 'POSTED') fields.push(`posted_at = NOW()`);
  }
  if (updates.linkedinDraft !== undefined) {
    const txt = String(updates.linkedinDraft);
    params.push(txt);
    fields.push(`linkedin_draft = $${params.length}`);
    params.push(countWords(txt));
    fields.push(`linkedin_word_count = $${params.length}`);
  }
  if (updates.instagramDraft !== undefined) {
    const txt = String(updates.instagramDraft);
    params.push(txt);
    fields.push(`instagram_draft = $${params.length}`);
    params.push(countWords(txt));
    fields.push(`instagram_word_count = $${params.length}`);
  }
  if (updates.quoraQuestion !== undefined) {
    params.push(String(updates.quoraQuestion));
    fields.push(`quora_question = $${params.length}`);
  }
  if (updates.quoraAnswer !== undefined) {
    params.push(String(updates.quoraAnswer));
    fields.push(`quora_answer = $${params.length}`);
  }
  if (updates.mediumArticle !== undefined) {
    const txt = String(updates.mediumArticle);
    params.push(txt);
    fields.push(`medium_article = $${params.length}`);
    params.push(countWords(txt));
    fields.push(`medium_word_count = $${params.length}`);
  }
  if (updates.ownerNotes !== undefined) {
    params.push(String(updates.ownerNotes || ''));
    fields.push(`owner_notes = $${params.length}`);
  }
  if (updates.postedUrls !== undefined) {
    params.push(JSON.stringify(updates.postedUrls || {}));
    fields.push(`posted_urls_json = $${params.length}::jsonb`);
  }

  if (fields.length === 0) throw new Error('No update fields provided');
  params.push(rowId);

  const { rows } = await pool.query(
    `UPDATE seo_distribution_drafts
     SET ${fields.join(', ')}, updated_at = NOW()
     WHERE id = $${params.length}
     RETURNING *`,
    params
  );
  if (!rows[0]) throw new Error('Draft not found');
  return { success: true, draft: rows[0] };
}

export async function updateBrandAlert(id, { status, rssFeedUrl } = {}) {
  await ensurePhase7Tables();
  const rowId = parseInt(id, 10);
  if (!rowId) throw new Error('Valid alert ID required');

  const fields = [];
  const params = [];
  if (status !== undefined) {
    params.push(String(status).toUpperCase());
    fields.push(`status = $${params.length}`);
  }
  if (rssFeedUrl !== undefined) {
    params.push(String(rssFeedUrl || '').trim());
    fields.push(`rss_feed_url = $${params.length}`);
  }
  if (fields.length === 0) throw new Error('No fields provided');

  params.push(rowId);
  const { rows } = await pool.query(
    `UPDATE seo_brand_alerts
     SET ${fields.join(', ')}, updated_at = NOW()
     WHERE id = $${params.length}
     RETURNING *`,
    params
  );
  if (!rows[0]) throw new Error('Brand alert not found');
  return { success: true, alert: rows[0] };
}

/**
 * Fetches & parses Google Alerts Atom/RSS feeds OR falls back to live Google News RSS for each configured brand query.
 */
export async function syncBrandAlertsRss() {
  await ensurePhase7Tables();
  await seedDefaultBrandAlerts();
  const { rows } = await pool.query(`SELECT * FROM seo_brand_alerts ORDER BY id ASC`);
  let totalMentions = 0;
  let feedsChecked = 0;
  const syncedAt = new Date().toISOString();

  for (const alert of rows || []) {
    const cleanQuery = String(alert.alert_query || '').trim();
    const customFeed = String(alert.rss_feed_url || '').trim();
    const feedUrl = customFeed.length > 10
      ? customFeed
      : `https://news.google.com/rss/search?q=${encodeURIComponent(cleanQuery)}&hl=en-IN&gl=IN&ceid=IN:en`;

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10000);
      const resp = await fetch(feedUrl, {
        signal: controller.signal,
        headers: { 'User-Agent': 'LucoHireBrandMonitor/1.0 (+https://lucohire.com)' },
      });
      clearTimeout(timer);
      if (!resp.ok) continue;
      feedsChecked++;

      const xml = await resp.text();
      const $ = cheerioLoad(xml, { xmlMode: true });
      const mentions = [];
      $('entry, item').each((_idx, el) => {
        if (mentions.length >= 10) return;
        const title = $(el).find('title').first().text().replace(/<[^>]+>/g, '').trim();
        const link = $(el).find('link').attr('href') || $(el).find('link').text().trim();
        const published = $(el).find('published, pubDate, updated').first().text().trim();
        if (title || link) mentions.push({ title, link, published });
      });

      totalMentions += mentions.length;
      const storedMentions = mentions.length > 0
        ? mentions
        : [{ title: `Live RSS synced cleanly (${cleanQuery}) — 0 new external press mentions at this check`, link: feedUrl, published: syncedAt }];

      await pool.query(
        `UPDATE seo_brand_alerts
         SET status = 'ACTIVE', rss_feed_url = $1, mentions_count = $2, latest_mentions_json = $3::jsonb, last_checked_at = NOW(), updated_at = NOW()
         WHERE id = $4`,
        [feedUrl, mentions.length, JSON.stringify(storedMentions), alert.id]
      );
    } catch {}
  }

  return {
    success: true,
    lastSyncTime: syncedAt,
    feedsChecked,
    totalAlerts: (rows || []).length,
    totalMentions,
  };
}
