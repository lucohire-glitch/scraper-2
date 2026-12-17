export interface LandingPageContent {
  heroTitleLine1: string;
  heroTitlePrefix: string;
  heroTitleAccent: string;
  heroSubtitle: string;
  heroPrimaryCta: string;
  heroSearchPlaceholder: string;

  howEyebrow: string;
  howTitle: string;
  howSubtitle: string;

  seekerTag: string;
  seekerTitle: string;
  seekerDesc: string;
  seekerPoint1: string;
  seekerPoint2: string;
  seekerPoint3: string;

  candidateTag: string;
  candidateTitle: string;
  candidateDesc: string;
  candidatePoint1: string;
  candidatePoint2: string;
  candidatePoint3: string;

  recruiterTag: string;
  recruiterTitle: string;
  recruiterDesc: string;
  recruiterPoint1Prefix: string;
  recruiterPoint1Highlight: string;
  recruiterPoint1Suffix: string;
  recruiterPoint2: string;
  recruiterPoint3: string;

  pathEyebrow: string;
  pathTitle: string;
  pathSubtitle: string;
  pathSteps: Array<{
    title: string;
    desc: string;
    badge?: string;
  }>;
  pathProgressNote: string;
  pathCta: string;

  pricingEyebrow: string;
  pricingTitle: string;

  trustEyebrow: string;
  trustTitle: string;
  trustStat1Num: string;
  trustStat1Label: string;
  trustStat2Num: string;
  trustStat2Label: string;
  trustStat3Num: string;
  trustStat3Label: string;
}

export const DEFAULT_LANDING_CONTENT: LandingPageContent = {
  heroTitleLine1: 'Your Next Job.',
  heroTitlePrefix: 'Or Your Next',
  heroTitleAccent: 'Hire.',
  heroSubtitle:
    'Job seekers: free resume check. Candidates: get listed free. Recruiters: find & hire top candidates free. Ek hi platform, dono ke liye.',
  heroPrimaryCta: 'Why am I not getting hired?',
  heroSearchPlaceholder: 'Search jobs (e.g. React, Accountant, Python, Designer)...',

  howEyebrow: 'How LucoHire Works',
  howTitle: 'One platform. Two sides. Real work, done fast.',
  howSubtitle: "Whether you're here to hire top talent or find jobs that pay — here's what you get.",

  seekerTag: 'FOR JOB SEEKERS',
  seekerTitle: 'Free resume check, then a clear plan to get job-ready.',
  seekerDesc:
    'No more guessing why applications go unanswered. See your gaps, close them, and track your readiness for the role you actually want.',
  seekerPoint1: 'Instant ATS score with a fix-it list, not vague feedback',
  seekerPoint2: 'A 5-step guided path: Batao -> Padhaao -> Practice -> Test -> Bata do',
  seekerPoint3: 'List your skills too, and get noticed by top recruiters while you search',

  candidateTag: 'FOR CANDIDATES',
  candidateTitle: 'Find jobs online and get hired faster.',
  candidateDesc:
    'Create your free profile, get discovered by top employers, and accelerate your career — no bidding wars, no fee to apply.',
  candidatePoint1: 'Get notified the instant an employer posts work matching your skill',
  candidatePoint2: 'A verified profile ranks higher and gets picked first',
  candidatePoint3: 'List every skill you have — design, writing, dev, more',

  recruiterTag: 'FOR RECRUITERS & EMPLOYERS',
  recruiterTitle: 'Hire top candidates — fast, free and verified.',
  recruiterDesc:
    'Post a job for free and get matched with ID-verified candidates across design, development, content, video and marketing.',
  recruiterPoint1Prefix: 'Message your first',
  recruiterPoint1Highlight: '4 candidates',
  recruiterPoint1Suffix: 'free on any requirement',
  recruiterPoint2: 'Every matching candidate is notified the moment you post',
  recruiterPoint3: 'Too many applicants? Let us shortlist the top 5–6 for you',

  pathEyebrow: 'YOUR PATH TO JOB-READY',
  pathTitle: 'One flow, start to finish.',
  pathSubtitle: "So you're not jumping across 5 apps just to prep for one job.",
  pathSteps: [
    {
      title: 'Check karo and batao',
      desc: 'We compare the job to your profile and name the exact gaps — not a generic syllabus everyone gets.',
    },
    {
      title: 'Padhaao',
      desc: "Bite-sized lessons on just those gaps — SQL joins, System Design basics, whatever's actually missing.",
      badge: 'IN PROGRESS',
    },
    {
      title: 'Practice karao',
      desc: 'Real interview-style questions and scenarios, not flashcards — until it actually sticks.',
    },
    {
      title: 'Test karo',
      desc: 'A timed test built like what recruiters actually screen for — no guessing your own score.',
    },
    {
      title: 'Bata do — ready hoon ya nahi',
      desc: "One straight verdict: job-ready, or exactly what's left before you can say yes.",
    },
  ],
  pathProgressNote:
    'Example: a Senior UX Designer candidate reaches 68% ready after Padhaao — 2 topics left before "go apply."',
  pathCta: 'Start My Resume Check',

  pricingEyebrow: 'Pricing Plans',
  pricingTitle: 'Simple, transparent pricing',

  trustEyebrow: 'Why LucoHire',
  trustTitle: 'Built so both sides show up serious',
  trustStat1Num: '98%',
  trustStat1Label: 'Requirements get a response',
  trustStat2Num: '~12 min',
  trustStat2Label: 'Avg. candidate response time',
  trustStat3Num: '4.7★',
  trustStat3Label: 'Avg. candidate rating',
};

export function mergeLandingContent(remote: Partial<LandingPageContent> | null | undefined): LandingPageContent {
  if (!remote || typeof remote !== 'object') return DEFAULT_LANDING_CONTENT;
  const mergedSteps = Array.isArray(remote.pathSteps) && remote.pathSteps.length === 5
    ? remote.pathSteps.map((s, idx) => ({
        ...DEFAULT_LANDING_CONTENT.pathSteps[idx],
        ...(s || {}),
      }))
    : DEFAULT_LANDING_CONTENT.pathSteps;

  return {
    ...DEFAULT_LANDING_CONTENT,
    ...remote,
    pathSteps: mergedSteps,
  };
}
