import { FREELANCERS_DATA, FreelancerItem } from './FreelancersView';
import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  getPublicPlans,
  PlanItem,
  fetchPublicScrapedJobs,
  ScrapedPublicJob,
  getSiteSettings,
  fetchPublicCandidates,
  fetchJobSuggestions,
  JobSuggestionItem
} from '../api';
import { JobItem, DEFAULT_JOBS } from './ResumeCheckView';
import { formatJobDescriptionHtml } from '../utils/richText';
import './ResumeCheckView.css';
import './LandingPage.css';

interface LandingPageProps {
  onOpenResumeCheck: (query?: string) => void;
  onOpenJobsSearch?: (query?: string) => void;
  onOpenRoleChooser: () => void;
  onOpenFreelancerSearch: () => void;
  currentUser?: any;
  onUpgradePlan?: (plan: any) => void;
  freelancersEnabled?: boolean;
  targetPricingTab?: 'freelancer' | 'recruiter' | 'candidate' | null;
}

export default function LandingPage({
  onOpenResumeCheck,
  onOpenJobsSearch,
  onOpenRoleChooser,
  onOpenFreelancerSearch,
  currentUser,
  onUpgradePlan,
  freelancersEnabled: propFreelancersEnabled,
  targetPricingTab,
}: LandingPageProps) {
  const [localFreelancersEnabled, setLocalFreelancersEnabled] = useState<boolean>(() => {
    const cached = typeof window !== 'undefined' ? localStorage.getItem('luco_freelancers_enabled') : null;
    return cached !== null ? cached === 'true' : true;
  });

  const freelancersEnabled = propFreelancersEnabled !== undefined ? propFreelancersEnabled : localFreelancersEnabled;
  const [jobSearchText, setJobSearchText] = useState('');
  const [heroSuggestions, setHeroSuggestions] = useState<JobSuggestionItem[]>([]);
  const [heroSelectedSuggestionIdx, setHeroSelectedSuggestionIdx] = useState<number>(-1);
  const [isHeroSuggestionsOpen, setIsHeroSuggestionsOpen] = useState(false);
  const heroSearchRef = useRef<HTMLDivElement>(null);
  const [scrapedJobs, setScrapedJobs] = useState<ScrapedPublicJob[]>([]);
  const [scrapedTotal, setScrapedTotal] = useState<number>(46527);
  const [realCandidates, setRealCandidates] = useState<any[]>([]);
  const [pricingTab, setPricingTab] = useState<'freelancer' | 'recruiter' | 'candidate'>(() =>
    freelancersEnabled ? 'freelancer' : 'candidate'
  );

  useEffect(() => {
    if (!freelancersEnabled && pricingTab === 'freelancer') {
      setPricingTab('candidate');
    } else if (freelancersEnabled && pricingTab === 'candidate') {
      setPricingTab('freelancer');
    }
  }, [freelancersEnabled]);

  useEffect(() => {
    if (targetPricingTab) {
      setPricingTab(targetPricingTab);
    }
  }, [targetPricingTab]);
  const [dbPlans, setDbPlans] = useState<PlanItem[]>([]);
  const [activeFrlFilter, setActiveFrlFilter] = useState('all');
  const [likedIds, setLikedIds] = useState<Set<number>>(new Set());
  const [selectedProfile, setSelectedProfile] = useState<any | null>(null);
  const [messageTarget, setMessageTarget] = useState<any | null>(null);
  const [messageSent, setMessageSent] = useState(false);

  // Inline jobs search state for home page
  const [hasSearchedJobs, setHasSearchedJobs] = useState(false);
  const [isSearchingJobs, setIsSearchingJobs] = useState(false);
  const [searchedJobsList, setSearchedJobsList] = useState<JobItem[]>([]);
  const [searchedTotalCount, setSearchedTotalCount] = useState<number>(0);
  const [expandedDescs, setExpandedDescs] = useState<Record<string, boolean>>({});
  const [appliedJobIds, setAppliedJobIds] = useState<Record<string, boolean>>({});

  const candidateSkills: string[] = useMemo(() => {
    let sk: string[] = [];
    if (Array.isArray(currentUser?.skills)) sk = currentUser.skills;
    else if (typeof currentUser?.skills === 'string') sk = currentUser.skills.split(',').map((s: string) => s.trim());
    else if (Array.isArray(currentUser?.profile?.skills)) sk = currentUser.profile.skills;

    try {
      const aiRaw = typeof window !== 'undefined'
        ? (window as any).latestAiAnalysis || JSON.parse(localStorage.getItem('luco_latest_ai_analysis') || 'null')
        : null;
      if (aiRaw?.candidate?.skills && Array.isArray(aiRaw.candidate.skills)) {
        sk = Array.from(new Set([...sk, ...aiRaw.candidate.skills]));
      }
    } catch (e) { }

    return sk.filter(Boolean);
  }, [currentUser]);

  const candidateRole = currentUser?.role || currentUser?.profile?.title || 'Professional';
  const hasCandidateResume = candidateSkills.length > 0 || !!currentUser?.profile?.resume_url;

  const evaluateJobMatch = (job: JobItem) => {
    if (!hasCandidateResume || candidateSkills.length === 0) {
      return {
        isFit: false,
        matchScore: 58,
        matchedSkills: [],
        missingSkills: ['Figma Variables', 'A/B Testing', 'System Design'],
        headline: "Wait — don't apply immediately",
        summary: 'Based on your resume and this role'
      };
    }

    const jobText = (job.title + ' ' + (job.description || '') + ' ' + (job.skills || []).join(' ')).toLowerCase();
    const jobWords = jobText.split(/\W+/).filter(Boolean);

    const matched = candidateSkills.filter(sk => {
      const sLower = sk.toLowerCase();
      return jobText.includes(sLower) || jobWords.includes(sLower);
    });

    const jobRequiredKeywords = (job.skills && job.skills.length > 0)
      ? job.skills
      : ['React', 'TypeScript', 'System Design', 'Git', 'APIs', 'Performance Optimization', 'Architecture', 'State Management'];

    const missing = jobRequiredKeywords.filter(req => {
      const rLower = req.toLowerCase();
      return !candidateSkills.some(sk => sk.toLowerCase().includes(rLower) || rLower.includes(sk.toLowerCase()));
    });

    const skillRatio = candidateSkills.length > 0 ? (matched.length / Math.min(candidateSkills.length, 5)) : 0.5;
    const titleMatch = candidateRole && job.title.toLowerCase().includes(candidateRole.toLowerCase().split(' ')[0]) ? 0.35 : 0;
    const rawScore = Math.min(96, Math.max(45, Math.round((skillRatio * 0.65 + titleMatch) * 100)));
    const isFit = rawScore >= 75;

    return {
      isFit,
      matchScore: rawScore,
      matchedSkills: matched,
      missingSkills: missing.length > 0 ? missing : ['ATS Keywords Alignment', 'Quantified Impact Bullets'],
      headline: isFit ? `Match Fit (${rawScore}%) — Verified Match` : "Wait — don't apply immediately",
      summary: isFit ? 'Your verified skills and experience fit this position' : 'Based on your resume and this role'
    };
  };

  const isUserPaid = Boolean(
    currentUser?.is_paid ||
    currentUser?.isPaid ||
    currentUser?.plan ||
    (typeof window !== 'undefined' && JSON.parse(localStorage.getItem('luco_user') || '{}')?.is_paid)
  );

  const handleApply = (job: JobItem) => {
    const match = evaluateJobMatch(job);

    if (!currentUser) {
      onOpenRoleChooser();
      return;
    }

    if (!isUserPaid) {
      const el = document.getElementById('pricingSection');
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }

    if (match.isFit) {
      setAppliedJobIds((prev) => ({ ...prev, [job.id]: true }));
      if (job.applyUrl) {
        window.open(job.applyUrl, '_blank', 'noopener,noreferrer');
      }
      return;
    }

    const confirmUpdate = window.confirm(
      `⚠️ AI Resume Check Warning:\nYour resume is missing key requirements for "${job.title}".\nMissing: ${match.missingSkills.slice(0, 3).join(', ')}.\n\nWe strongly recommend updating your resume first in Resume Analyzer to avoid recruiter rejection.\n\nClick OK to update your resume, or Cancel to apply anyway.`
    );
    if (confirmUpdate) {
      if (onOpenResumeCheck) onOpenResumeCheck(job.title);
    } else {
      setAppliedJobIds((prev) => ({ ...prev, [job.id]: true }));
      if (job.applyUrl) {
        window.open(job.applyUrl, '_blank', 'noopener,noreferrer');
      }
    }
  };

  const toggleExpandDesc = (id: string) => {
    setExpandedDescs((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleHeroSearch = async (queryText?: string) => {
    const q = (queryText !== undefined ? queryText : jobSearchText).trim();
    if (!q) {
      setHasSearchedJobs(false);
      setSearchedJobsList([]);
      setSearchedTotalCount(0);
      return;
    }

    setHasSearchedJobs(true);
    setIsSearchingJobs(true);

    try {
      const res = await fetchPublicScrapedJobs({
        search: q,
        limit: 20,
        offset: 0
      });

      if (res && res.jobs && Array.isArray(res.jobs) && res.jobs.length > 0) {
        const mapped: JobItem[] = res.jobs.map((j: ScrapedPublicJob, idx: number) => {
          const companyName = j.company || 'Tech Employer';
          const jobTitle = j.title || 'Role';
          const firstChar = (companyName || jobTitle).charAt(0).toUpperCase() || 'J';
          const colors = [
            { bg: '#FFF7ED', color: '#C2410C' },
            { bg: '#EFF6FF', color: '#1A73E8' },
            { bg: '#EFF6FF', color: '#0067B8' },
            { bg: '#FFFBEB', color: '#B45309' },
            { bg: '#F3E8FF', color: '#7E22CE' },
            { bg: '#ECFDF5', color: '#047857' }
          ];
          const c = colors[idx % colors.length];

          return {
            id: `scraped-${j.id || idx}`,
            title: jobTitle,
            company: companyName,
            meta: `${companyName} · ${j.work_mode || 'On-site'} · ${j.experience || '2+ yrs'} · Verified`,
            salary: j.salary || 'Competitive / ₹10–25L',
            logo: firstChar,
            logoBg: c.bg,
            logoColor: c.color,
            mode: j.work_mode || 'On-site',
            exp: j.experience || '2+ yrs',
            location: j.location || 'India',
            type: j.employment_type || 'Full-time',
            description: j.description || `${jobTitle} at ${companyName}. Official verified opening on company portal.`,
            applyUrl: j.apply_url || '',
            skills: Array.isArray(j.skills) ? j.skills : [],
            department: j.department || ''
          };
        });

        setSearchedJobsList(mapped);
        setSearchedTotalCount(res.totalCount || mapped.length);
      } else {
        // Data nahi hai to Not Found aayega
        setSearchedJobsList([]);
        setSearchedTotalCount(0);
      }
    } catch (e) {
      setSearchedJobsList([]);
      setSearchedTotalCount(0);
    } finally {
      setIsSearchingJobs(false);
      setTimeout(() => {
        const el = document.getElementById('homeJobsResultsSection');
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }, 100);
    }
  };

  // Live search as user types any text into input: results appear below, or Not Found if no data
  useEffect(() => {
    const q = jobSearchText.trim();
    if (!q) {
      setHasSearchedJobs(false);
      setSearchedJobsList([]);
      setSearchedTotalCount(0);
      return;
    }

    setHasSearchedJobs(true);
    setIsSearchingJobs(true);

    let isCancelled = false;
    const timer = setTimeout(() => {
      fetchPublicScrapedJobs({
        search: q,
        limit: 20,
        offset: 0
      })
        .then((res) => {
          if (isCancelled) return;
          if (res && res.jobs && Array.isArray(res.jobs) && res.jobs.length > 0) {
            const mapped: JobItem[] = res.jobs.map((j: ScrapedPublicJob, idx: number) => {
              const companyName = j.company || 'Tech Employer';
              const jobTitle = j.title || 'Role';
              const firstChar = (companyName || jobTitle).charAt(0).toUpperCase() || 'J';
              const colors = [
                { bg: '#FFF7ED', color: '#C2410C' },
                { bg: '#EFF6FF', color: '#1A73E8' },
                { bg: '#EFF6FF', color: '#0067B8' },
                { bg: '#FFFBEB', color: '#B45309' },
                { bg: '#F3E8FF', color: '#7E22CE' },
                { bg: '#ECFDF5', color: '#047857' }
              ];
              const c = colors[idx % colors.length];

              return {
                id: `scraped-${j.id || idx}`,
                title: jobTitle,
                company: companyName,
                meta: `${companyName} · ${j.work_mode || 'On-site'} · ${j.experience || '2+ yrs'} · Verified`,
                salary: j.salary || 'Competitive / ₹10–25L',
                logo: firstChar,
                logoBg: c.bg,
                logoColor: c.color,
                mode: j.work_mode || 'On-site',
                exp: j.experience || '2+ yrs',
                location: j.location || 'India',
                type: j.employment_type || 'Full-time',
                description: j.description || `${jobTitle} at ${companyName}. Official verified opening on company portal.`,
                applyUrl: j.apply_url || '',
                skills: Array.isArray(j.skills) ? j.skills : [],
                department: j.department || ''
              };
            });

            setSearchedJobsList(mapped);
            setSearchedTotalCount(res.totalCount || mapped.length);
          } else {
            // Data nahi hai to Not Found aayega
            setSearchedJobsList([]);
            setSearchedTotalCount(0);
          }
        })
        .catch(() => {
          if (!isCancelled) {
            setSearchedJobsList([]);
            setSearchedTotalCount(0);
          }
        })
        .finally(() => {
          if (!isCancelled) setIsSearchingJobs(false);
        });
    }, 220);

    return () => {
      isCancelled = true;
      clearTimeout(timer);
    };
  }, [jobSearchText]);

  // Debounced auto-suggestions fetch for hero search input
  useEffect(() => {
    const q = jobSearchText.trim();
    if (q.length < 2) {
      setHeroSuggestions([]);
      setIsHeroSuggestionsOpen(false);
      return;
    }

    let isCancelled = false;
    const timer = setTimeout(() => {
      fetchJobSuggestions(q).then((res) => {
        if (isCancelled) return;
        if (res && res.suggestions && res.suggestions.length > 0) {
          setHeroSuggestions(res.suggestions.slice(0, 8));
          setIsHeroSuggestionsOpen(true);
        } else {
          setHeroSuggestions([]);
          setIsHeroSuggestionsOpen(false);
        }
      }).catch(() => {});
    }, 180);

    return () => {
      isCancelled = true;
      clearTimeout(timer);
    };
  }, [jobSearchText]);

  useEffect(() => {
    setHeroSelectedSuggestionIdx(-1);
  }, [jobSearchText, heroSuggestions]);

  // Click outside to close hero suggestions
  useEffect(() => {
    const handleClickOutside = (evt: MouseEvent) => {
      if (heroSearchRef.current && !heroSearchRef.current.contains(evt.target as Node)) {
        setIsHeroSuggestionsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleHeroSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!isHeroSuggestionsOpen && heroSuggestions.length > 0) {
        setIsHeroSuggestionsOpen(true);
        setHeroSelectedSuggestionIdx(0);
      } else if (heroSuggestions.length > 0) {
        setHeroSelectedSuggestionIdx((prev) => (prev + 1) % heroSuggestions.length);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (heroSuggestions.length > 0) {
        setHeroSelectedSuggestionIdx((prev) => (prev <= 0 ? heroSuggestions.length - 1 : prev - 1));
      }
    } else if (e.key === 'Enter') {
      if (isHeroSuggestionsOpen && heroSelectedSuggestionIdx >= 0 && heroSelectedSuggestionIdx < heroSuggestions.length) {
        e.preventDefault();
        const chosen = heroSuggestions[heroSelectedSuggestionIdx];
        handleSelectHeroSuggestion(chosen.title);
      }
    } else if (e.key === 'Escape') {
      setIsHeroSuggestionsOpen(false);
      setHeroSelectedSuggestionIdx(-1);
    }
  };

  const handleSelectHeroSuggestion = (text: string) => {
    setJobSearchText(text);
    setIsHeroSuggestionsOpen(false);
    handleHeroSearch(text);
  };

  // Map authentic registered candidates from PostgreSQL database
  const mappedReal: any[] = realCandidates.map((c, idx) => {
    const portraits = ['women/68', 'men/52', 'women/54', 'men/32', 'women/44', 'men/75', 'women/33', 'men/46'];
    const rawSkills = Array.isArray(c.skills) ? c.skills : [];
    let skills = rawSkills.map((s: any) => {
      if (typeof s === 'string') return s.trim();
      if (s && typeof s === 'object') return (s.name || s.skill || s.title || '').trim();
      return '';
    }).filter(Boolean);

    if (skills.length === 0) {
      skills = [c.role || 'Freelancer', c.city || 'India'];
    }

    return {
      id: c.id,
      name: c.name || 'Verified Freelancer',
      role: c.role || 'Independent Professional',
      cat: c.cat || 'dev',
      city: c.city || 'India',
      rating: c.rating || 4.9,
      jobs: c.jobs || 50,
      exp: c.exp || 3,
      resp: c.resp || 98,
      start: 0,
      skills,
      rate: c.rate || '₹2,000',
      unit: c.unit || '/project',
      proj: c.proj || 2000,
      slots: c.slots || 3,
      ver: (c.ver || [1, 1, 1]) as [number, number, number],
      boost: Boolean(c.boost),
      img: portraits[idx % portraits.length],
      isRealCandidate: true,
      whatsapp: c.whatsapp,
      waOn: c.waOn !== false,
      about: c.about || `${c.name} is a verified professional based in ${c.city}.`,
      plan: c.plan,
      fullLocation: `${c.city}${c.state ? `, ${c.state}` : ''}`,
      fullDescription: c.about || `${c.name} is an experienced ${c.role} specializing in ${skills.join(', ')}.`,
    };
  });

  const sourceData = realCandidates.length > 0 ? [...mappedReal, ...FREELANCERS_DATA] : FREELANCERS_DATA;

  const displayedFreelancers = sourceData.filter((f) => {
    if (activeFrlFilter === 'all') return true;
    return f.cat === activeFrlFilter;
  });

  useEffect(() => {
    // Sync site settings (Freelancer toggle) immediately on mount
    const handleSync = () => {
      getSiteSettings().then((s) => {
        if (s && typeof s.freelancers_enabled === 'boolean') {
          setLocalFreelancersEnabled(s.freelancers_enabled);
        }
      }).catch(() => { });
    };
    handleSync();

    window.addEventListener('luco_settings_updated', handleSync);
    window.addEventListener('storage', handleSync);
    window.addEventListener('focus', handleSync);
    const onVisChange = () => { if (!document.hidden) handleSync(); };
    document.addEventListener('visibilitychange', onVisChange);
    const pollTimer = setInterval(handleSync, 2500);

    return () => {
      window.removeEventListener('luco_settings_updated', handleSync);
      window.removeEventListener('storage', handleSync);
      window.removeEventListener('focus', handleSync);
      document.removeEventListener('visibilitychange', onVisChange);
      clearInterval(pollTimer);
    };
  }, []);

  useEffect(() => {
    getPublicPlans().then((res) => {
      if (res?.plans && res.plans.length > 0) {
        setDbPlans(res.plans);
      }
    }).catch(() => { });

    // Fetch authentic registered candidates
    fetchPublicCandidates({ limit: 50 })
      .then((res) => {
        if (res?.candidates && res.candidates.length > 0) {
          setRealCandidates(res.candidates);
        }
      })
      .catch(() => { });

    // Fetch live scraped openings total count for stats (default me list nahi aayegi, jab type kare tabhi aayegi)
    fetchPublicScrapedJobs({ limit: 1 })
      .then((res) => {
        if (res?.totalCount) {
          setScrapedTotal(res.totalCount);
        }
      })
      .catch(() => { });
  }, []);

  useEffect(() => {
    if (window.location.hash) {
      const targetId = window.location.hash.replace('#', '');
      const el = document.getElementById(targetId);
      if (el) {
        setTimeout(() => el.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
        return;
      }
    }
    window.scrollTo(0, 0);
  }, []);

  const frlFilters = [
    { label: 'All', val: 'all' },
    { label: 'Design', val: 'design' },
    { label: 'Development', val: 'dev' },
    { label: 'Content', val: 'content' },
    { label: 'Video & Audio', val: 'video' },
    { label: 'Marketing', val: 'marketing' }
  ];

  const PRICING: Record<string, any> = {
    freelancer: {
      color: '#111827',
      tint: 'var(--lavender-50)',
      freeAmt: '₹0',
      freeUnit: '/forever',
      free: [
        'Create your full profile',
        'Show up in search & get notified of matching requirements',
        'Accept requirements & message clients',
        'Unlimited applications'
      ],
      premAmt: 'From ₹49',
      premUnit: '/month',
      prem: [
        'Verified badge — ID, payment & portfolio checked',
        'Profile boost — placed above unverified profiles',
        'Priority on new matching requirements'
      ],
      badge: 'WORTH IT',
      why: '<b>Free</b> gets you listed and matched. <b>Verified + Boosted</b> gets you picked first.',
      social: '2,300+ freelancers already verified or boosted',
      cta: 'Get Verified — from ₹49/month'
    },
    candidate: {
      color: '#111827',
      tint: 'var(--lavender-50)',
      freeAmt: '₹0',
      freeUnit: '/forever',
      free: [
        'Free ATS Resume Score & basic review',
        'Find & browse 45,000+ scraped live jobs',
        'Candidate profile creation',
        'Apply directly to company job links'
      ],
      premAmt: 'From ₹49',
      premUnit: '/month',
      prem: [
        'Verified Candidate badge on LucoHire',
        'Complete ATS Optimization & line-by-line rewrites',
        'Direct recruiter shortlisting priority',
        'AI job-ready syllabus & interview preparation'
      ],
      badge: 'RECOMMENDED',
      why: '<b>Free</b> gives you resume scan & job listings. <b>Verified + Job-Ready</b> gets your resume shortlisted.',
      social: '2,300+ candidates already verified or boosted',
      cta: 'Get Verified — from ₹49/month'
    },
    recruiter: {
      color: '#111827',
      tint: 'var(--lavender-50)',
      freeAmt: '₹0',
      freeUnit: '/forever',
      free: [
        'Post unlimited requirements',
        'Search & browse every profile',
        'Open full profiles, no limit',
        'Message your first 4 candidates per requirement'
      ],
      premAmt: '₹1,499',
      premUnit: '/month',
      prem: [
        'Unlimited messages to candidates',
        'AI-shortlisted top 5–6 matches per requirement',
        'Priority support'
      ],
      badge: 'WORTH IT',
      why: '<b>Free</b> lets you browse everyone. <b>Premium</b> tells you exactly who to message first.',
      social: '1,100+ businesses hiring on LucoHire',
      cta: 'Upgrade — ₹1,499/month'
    }
  };

  // Merge database plans dynamically if configured by admin for this tab
  const getMergedPricing = () => {
    const activeKey = pricingTab === 'recruiter' ? 'recruiter' : (freelancersEnabled ? 'freelancer' : 'candidate');
    const base = PRICING[activeKey] || PRICING.freelancer;
    const categoryPlans = dbPlans.filter((p) => (p.category === activeKey || (activeKey === 'candidate' && (p.category === 'freelancer' || p.category === 'resume'))) && p.is_active);
    if (categoryPlans.length === 0) return base;

    const freeDb = categoryPlans.find(
      (p) => p.price_amount === '₹0' || p.price_amount === '0' || p.name.toLowerCase().includes('free')
    ) || categoryPlans[0];

    const premDb = categoryPlans.find(
      (p) => p.id !== freeDb.id && (p.is_popular || !p.name.toLowerCase().includes('free'))
    ) || (categoryPlans.length > 1 ? categoryPlans[1] : null);

    return {
      ...base,
      freeAmt: freeDb.price_amount || base.freeAmt,
      freeUnit: freeDb.price_unit || base.freeUnit,
      free: Array.isArray(freeDb.features) && freeDb.features.length > 0 ? freeDb.features : base.free,
      premAmt: premDb?.price_amount || base.premAmt,
      premUnit: premDb?.price_unit || base.premUnit,
      prem: premDb && Array.isArray(premDb.features) && premDb.features.length > 0 ? premDb.features : base.prem,
      badge: premDb?.badge || base.badge,
      why: premDb?.why_text || freeDb.why_text || base.why,
      cta: premDb?.cta_text || base.cta,
    };
  };

  const currentPricing = getMergedPricing();
  const CHK = (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );

  const DEFAULT_CANDIDATE_PLANS: PlanItem[] = [
    {
      id: 6,
      name: 'Basic',
      category: 'candidate',
      price_amount: '₹499',
      price_unit: 'one-time',
      total_uses: 5,
      description: 'Essential ATS check & keyword optimization for focused job seekers.',
      features: [
        '5 Complete ATS Resume Scans / Checks',
        'Instant ATS Match Score & Percentage',
        'Missing Keywords & Skills Detection',
        'Formatting & Recruiter Readability Audit',
        'Downloadable Actionable PDF Report',
      ],
      cta_text: 'Get Basic — ₹499',
      badge: '',
      is_popular: false,
      is_active: true,
    },
    {
      id: 7,
      name: 'Standard',
      category: 'candidate',
      price_amount: '₹999',
      price_unit: 'one-time',
      total_uses: 15,
      description: 'Most popular for active applicants applying to multiple roles.',
      features: [
        '15 Complete ATS Resume Scans / Checks',
        'Role-Specific Keyword Gap Analysis',
        'Section-by-Section AI Improvement Tips',
        'Unlimited Job Description Comparisons',
        'Recruiter Priority Visibility on LucoHire',
        'WhatsApp Support for Resume Review',
      ],
      cta_text: 'Get Standard — ₹999',
      badge: 'MOST POPULAR',
      is_popular: true,
      is_active: true,
    },
    {
      id: 8,
      name: 'Premium',
      category: 'candidate',
      price_amount: '₹1,499',
      price_unit: 'one-time',
      total_uses: 30,
      description: 'Maximum attempts & direct interview readiness for serious job seekers.',
      features: [
        '30 Complete ATS Resume Scans / Checks',
        'Comprehensive Multi-Role ATS Tailoring',
        'Executive Summary & Pitch Builder',
        'Verified Candidate Badge on LucoHire',
        'Direct Recruiter DM & Shortlist Alerts',
        'Priority 1-on-1 Resume Optimization',
      ],
      cta_text: 'Get Premium — ₹1,499',
      badge: 'BEST VALUE',
      is_popular: false,
      is_active: true,
    },
  ];

  const candidatePlans = useMemo(() => {
    const fromDb = dbPlans.filter(p => p.category === 'candidate' && p.is_active);
    if (fromDb.length > 0) return fromDb;
    return DEFAULT_CANDIDATE_PLANS;
  }, [dbPlans]);

  return (
    <div className="landing-page-root">
      {/* HERO */}
      <section className="hero">
        <div className="hero-content">
          <h1>
            Your Next Job.<br />
            {freelancersEnabled ? (
              <>Or Your Next <span className="accent">Client.</span></>
            ) : (
              <>Or Your Next <span className="accent">Hire.</span></>
            )}
          </h1>
          <p className="sub">
            {freelancersEnabled
              ? "Job seekers: free resume check. Freelancers: get listed free. Recruiters: find & hire freelancers free. Ek hi platform, teeno ke liye."
              : "Job seekers: free resume check. Candidates: get listed free. Recruiters: find & hire top candidates free. Ek hi platform, dono ke liye."}
          </p>

          <div className="hero-btns">
            <button
              type="button"
              className="hero-btn primary"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (onOpenResumeCheck) onOpenResumeCheck('');
              }}
            >
              Why am I not getting hired?
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
                <path d="M5 12h14M13 6l6 6-6 6" />
              </svg>
            </button>

            {/* Prominent Search jobs bar ALWAYS visible on Home */}
            <div className="hero-prominent-search-wrap" ref={heroSearchRef} style={{ position: 'relative' }}>
              <form
                className="hero-prominent-search-bar"
                onSubmit={(e) => {
                  e.preventDefault();
                  setIsHeroSuggestionsOpen(false);
                  handleHeroSearch();
                }}
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#6B7280" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flex: 'none' }}>
                  <circle cx="11" cy="11" r="7" />
                  <path d="m20 20-3.5-3.5" />
                </svg>
                <input
                  type="text"
                  className="hero-prominent-search-input"
                  placeholder="Search jobs (e.g. React, Accountant, Python, Designer)..."
                  value={jobSearchText}
                  onChange={(e) => setJobSearchText(e.target.value)}
                  onFocus={() => {
                    if (heroSuggestions.length > 0) setIsHeroSuggestionsOpen(true);
                  }}
                  onKeyDown={handleHeroSearchKeyDown}
                />
                {Boolean(jobSearchText) && (
                  <button
                    type="button"
                    onClick={() => {
                      setJobSearchText('');
                      setHeroSuggestions([]);
                      setIsHeroSuggestionsOpen(false);
                      handleHeroSearch('');
                    }}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: '#9CA3AF',
                      fontSize: '15px',
                      cursor: 'pointer',
                      padding: '4px 8px',
                      display: 'flex',
                      alignItems: 'center'
                    }}
                    title="Clear search"
                    aria-label="Clear search"
                  >
                    ✕
                  </button>
                )}
                <button type="submit" className="hero-prominent-search-btn" aria-label="Search jobs">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M5 12h14M13 6l6 6-6 6" />
                  </svg>
                </button>
              </form>

              {/* HERO AUTO-SUGGESTIONS DROPDOWN WITH KEYBOARD KEYS NAVIGATION */}
              {isHeroSuggestionsOpen && heroSuggestions.length > 0 && (
                <div className="smart-suggestions-dropdown" style={{ top: 'calc(100% + 6px)' }}>
                  {heroSuggestions.map((item, idx) => {
                    const isSelected = idx === heroSelectedSuggestionIdx;
                    return (
                      <div
                        key={`hero-sug-${idx}`}
                        className={`suggestion-item ${isSelected ? 'selected' : ''}`}
                        onClick={() => handleSelectHeroSuggestion(item.title)}
                      >
                        <div className="suggestion-item-left">
                          <span className="suggestion-item-icon">
                            {item.type === 'company' ? '🏢' : item.type === 'location' ? '📍' : item.type === 'skill' ? '⚡' : '💼'}
                          </span>
                          <span className="suggestion-item-title">{item.title}</span>
                        </div>
                        {item.count ? <span className="suggestion-item-count">{item.count}</span> : null}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Freelance Marketplace CTA buttons (when enabled) */}
            {freelancersEnabled && (
              <>
                <div className="hero-cta-label">Freelance marketplace — hire, or get hired</div>
                <div className="hero-btn-row">
                  <button className="hero-btn secondary" onClick={onOpenFreelancerSearch}>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3">
                      <circle cx="11" cy="11" r="7" />
                      <line x1="21" y1="21" x2="16.65" y2="16.65" />
                    </svg>
                    Find Freelancer
                    <span className="hero-btn-sub">I'm hiring</span>
                  </button>
                  <button className="hero-btn secondary" onClick={onOpenRoleChooser}>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3">
                      <path d="M12 5v14M5 12h14" />
                    </svg>
                    Register as Freelancer
                    <span className="hero-btn-sub">I want work</span>
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </section>

      {/* VERIFIED JOBS SECTION ON HOME: ONLY WHEN USER TYPES SEARCH TEXT */}
      {Boolean(jobSearchText.trim()) && (
        <section id="homeJobsResultsSection" className="home-inline-jobs-section">
        <div className="luco-jobsearch-wrap">
          <div className="pg">
            {/* RESULTS COUNT & TOP VIEW ALL LINK */}
            <div className="cnt">
              <span>
                <b>{(searchedTotalCount > 0 ? searchedTotalCount : searchedJobsList.length).toLocaleString('en-IN')} verified jobs</b> {Boolean(jobSearchText.trim()) ? `found matching "${jobSearchText}"` : 'live on LucoHire'} {searchedJobsList.length > 0 && `(Showing 1–${Math.min(6, searchedJobsList.length)})`}
              </span>
              <button
                type="button"
                onClick={() => {
                  if (onOpenJobsSearch) onOpenJobsSearch(jobSearchText);
                  else if (onOpenResumeCheck) onOpenResumeCheck(jobSearchText);
                }}
                style={{
                  background: 'none',
                  border: 'none',
                  color: '#4F46E5',
                  fontWeight: 600,
                  fontSize: '13.5px',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  padding: '4px 8px'
                }}
              >
                View all ({searchedTotalCount > 0 ? searchedTotalCount.toLocaleString('en-IN') : '38,500+'}) jobs →
              </button>
            </div>

            {isSearchingJobs ? (
              <div style={{ textAlign: 'center', padding: '50px 20px', color: '#6B7280' }}>
                <div style={{ fontSize: '32px', marginBottom: '12px' }}>⏳</div>
                <div style={{ fontWeight: 600, fontSize: '15px' }}>Searching live verified jobs...</div>
              </div>
            ) : searchedJobsList.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '40px 20px', background: '#fff', borderRadius: '16px', border: '1px solid #E5E7EB' }}>
                <div style={{ fontSize: '32px', marginBottom: '8px' }}>🔍</div>
                <h4 style={{ margin: '0 0 8px', fontSize: '18px', color: '#111827', fontWeight: 700 }}>Not Found — No jobs found matching "{jobSearchText}"</h4>
                <p style={{ margin: '0 0 16px', fontSize: '14px', color: '#6B7280' }}>Data nahi mila. Try searching for another role or show all verified jobs.</p>
                <button
                  type="button"
                  style={{
                    padding: '8px 18px',
                    background: '#4F46E5',
                    color: '#fff',
                    border: 'none',
                    borderRadius: '8px',
                    fontWeight: 600,
                    cursor: 'pointer'
                  }}
                  onClick={() => {
                    setJobSearchText('');
                    handleHeroSearch('');
                  }}
                >
                  Show All Verified Jobs
                </button>
              </div>
            ) : (
              <div className="list">
                {searchedJobsList.slice(0, 6).map((job) => {
                  const isDescOpen = !!expandedDescs[job.id];
                  const isApplied = !!appliedJobIds[job.id];
                  const match = evaluateJobMatch(job);

                  return (
                    <article key={job.id} className="card">
                      {/* MAIN JOB INFO */}
                      <div className="main">
                        <div className="card-header-layout">
                          <div className="card-left-info">
                            <span
                              className="logo"
                              style={{
                                background: job.logoBg,
                                color: job.logoColor
                              }}
                            >
                              {job.logo}
                            </span>
                            <div className="info">
                              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                                <h3 style={{ margin: 0 }}>{job.title}</h3>
                                {match.isFit && (
                                  <span style={{
                                    background: '#ECFDF5',
                                    color: '#047857',
                                    fontSize: '11px',
                                    fontWeight: 700,
                                    padding: '2px 8px',
                                    borderRadius: '999px',
                                    border: '1px solid #A7F3D0'
                                  }}>
                                    ✓ {match.matchScore}% Match
                                  </span>
                                )}
                              </div>
                              <div className="co">{job.meta}</div>
                            </div>
                          </div>

                          <div className="card-right-action">
                            <div className="sal">{job.salary}</div>
                            <div className="btns">
                              <button
                                type="button"
                                className="apply"
                                onClick={() => handleApply(job)}
                              >
                                {isApplied ? 'Application Sent ✓' : 'Apply Now'}
                                {!isApplied && (
                                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                    <path d="M5 12h14M13 6l6 6-6 6" />
                                  </svg>
                                )}
                              </button>

                              <button
                                type="button"
                                className="desc"
                                onClick={() => toggleExpandDesc(job.id)}
                              >
                                {isDescOpen ? 'Hide description' : 'See full description'}
                              </button>
                            </div>
                          </div>
                        </div>

                        {isDescOpen && (
                          <div className="job-full-desc">
                            <div
                              className="job-desc-rich-body"
                              dangerouslySetInnerHTML={{ __html: formatJobDescriptionHtml(job.description) }}
                            />
                            <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1px solid #E5E7EB', fontSize: '12px', color: '#6B7280' }}>
                              <b>Location:</b> {job.location} | <b>Mode:</b> {job.mode} | <b>Type:</b> {job.type}
                            </div>
                          </div>
                        )}
                      </div>

                      {/* AI RESUME CHECK WARNING SECTION */}
                      <section className="ai">
                        <div className="head">
                          <span className="wi">
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                              <path d="M12 3l10 18H2z" />
                              <path d="M12 10v5M12 18h.01" />
                            </svg>
                          </span>
                          <span className="wt">
                            <small>AI Resume Check</small>
                            <b>{match.isFit ? `Match Fit (${match.matchScore}%) — Verified Match` : "Wait — don't apply immediately"}</b>
                          </span>
                        </div>

                        <div className="body">
                          <div className="h">{match.isFit ? "Here's why your resume is a strong fit" : "Here's what our AI found"}</div>
                          <div className="hs">{match.summary}</div>

                          {/* 4 CORE FINDINGS IN RESPONSIVE GRID */}
                          <ul className="findings-grid">
                            <li>
                              <span className="ii">
                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                  <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z" />
                                  <circle cx="12" cy="12" r="3" />
                                </svg>
                              </span>
                              <span>See yourself the way a recruiter would see your profile</span>
                            </li>

                            <li>
                              <span className="ii">
                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                  <circle cx="9" cy="8" r="3.5" />
                                  <path d="M2.5 20c0-3.5 3-6 6.5-6s6.5 2.5 6.5 6M16 4.5a3.5 3.5 0 0 1 0 7M18 14.5c2 .7 3.5 2.6 3.5 5.5" />
                                </svg>
                              </span>
                              <span>
                                {match.isFit
                                  ? `Matching competencies: ${match.matchedSkills.slice(0, 3).join(', ') || 'Core Tech Stack'}`
                                  : `Missing JD keywords: ${match.missingSkills.slice(0, 3).join(', ')}`}
                              </span>
                            </li>

                            <li>
                              <span className="ii">
                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                  <path d="M4 20h4L19 9l-4-4L4 16z" />
                                </svg>
                              </span>
                              <span>
                                {match.isFit
                                  ? 'Your experience and skill profile match recruiter shortlisting criteria'
                                  : 'See the changes you should make in your resume before applying'}
                              </span>
                            </li>

                            <li>
                              <span className="ii">
                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                  <path d="M3 17l6-6 4 4 8-8M15 7h6v6" />
                                </svg>
                              </span>
                              <span>Discover what could make you a much stronger candidate</span>
                            </li>
                          </ul>

                          {/* ACTION BAR: When resume has missing skills, direct button to Build / Update Resume! */}
                          {!match.isFit && (
                            <div style={{
                              marginTop: 14,
                              paddingTop: 12,
                              borderTop: '1px solid rgba(239, 68, 68, 0.2)',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              flexWrap: 'wrap',
                              gap: 10
                            }}>
                              <span style={{ fontSize: '13px', color: '#991B1B', fontWeight: 600 }}>
                                Missing keywords detected. Don't risk instant ATS rejection.
                              </span>
                              <button
                                type="button"
                                style={{
                                  background: '#4F46E5',
                                  color: '#FFFFFF',
                                  border: 'none',
                                  borderRadius: '8px',
                                  padding: '8px 16px',
                                  fontSize: '13px',
                                  fontWeight: 700,
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 6,
                                  boxShadow: '0 2px 8px rgba(79, 70, 229, 0.25)',
                                  transition: 'all 0.15s ease'
                                }}
                                onClick={() => {
                                  if (onOpenResumeCheck) onOpenResumeCheck(job.title);
                                }}
                              >
                                🛠️ Update Resume / Build My Resume →
                              </button>
                            </div>
                          )}
                        </div>
                      </section>
                    </article>
                  );
                })}
              </div>
            )}

            {/* VIEW ALL BUTTON (shown when > 4 jobs) */}
            {!isSearchingJobs && (searchedTotalCount > 4 || searchedJobsList.length > 4) && (
              <div style={{ textAlign: 'center', marginTop: '32px' }}>
                <button
                  type="button"
                  className="home-inline-view-all-btn"
                  style={{
                    background: '#4F46E5',
                    color: '#FFFFFF',
                    border: 'none',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '8px',
                    height: '46px',
                    padding: '0 28px',
                    borderRadius: '10px',
                    fontWeight: 700,
                    fontSize: '15px',
                    boxShadow: '0 4px 14px rgba(79, 70, 229, 0.35)',
                    cursor: 'pointer'
                  }}
                  onClick={() => {
                    if (onOpenJobsSearch) onOpenJobsSearch(jobSearchText);
                    else if (onOpenResumeCheck) onOpenResumeCheck(jobSearchText);
                  }}
                >
                  <span style={{ color: '#FFFFFF', fontWeight: 700 }}>
                    View all {(searchedTotalCount > 0 ? searchedTotalCount : searchedJobsList.length).toLocaleString('en-IN')} jobs
                  </span>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M5 12h14M13 6l6 6-6 6" />
                  </svg>
                </button>
              </div>
            )}
            </div>
          </div>
        </section>
      )}

      {/* FREELANCER CARDS */}
      {freelancersEnabled && (
        <div className="frl-section" id="freelancerSection">
          <div className="frl-head">
            <h3 className="sec-title">Freelancers on LucoHire</h3>
            <span className="frl-count">{scrapedTotal > 0 ? `${scrapedTotal}+ live` : '6,200+ live'}</span>
          </div>

          <div className="frl-filter-row" id="frlFilterRow">
            {frlFilters.map(f => (
              <button
                key={f.val}
                className={`frl-filter-chip ${activeFrlFilter === f.val ? 'on' : ''}`}
                onClick={() => setActiveFrlFilter(f.val)}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="frl-grid">
            {displayedFreelancers.slice(0, 6).map((d: any) => {
              const isLiked = likedIds.has(d.id);
              const verifyItems = ['ID Verified', 'Portfolio Verified', 'Payment Verified'].filter((_, k) => d.ver[k]);

              return (
                <div className="frl-wrap" key={d.id}>
                  {d.boost && (
                    <div className="frl-boost-tag">⚡ Boosted profile · Responds fast</div>
                  )}
                  <div className="frl-card">
                    <div className="frl-top">
                      <div className="frl-photo-wrap">
                        <img
                          src={`https://randomuser.me/api/portraits/${d.img}.jpg`}
                          alt={d.name}
                          onError={(e) => { (e.currentTarget as HTMLElement).style.display = 'none'; }}
                        />
                        <span className="frl-online"></span>
                      </div>
                      <div className="frl-info">
                        <div className="frl-name-row">
                          <div className="frl-name">{d.name}</div>
                          {d.ver.every(Boolean) && (
                            <svg width="14" height="14" viewBox="0 0 20 20" fill="none">
                              <circle cx="10" cy="10" r="10" fill="#4A3AE0" />
                              <path d="M6 10.2l2.4 2.4L14 7" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                            </svg>
                          )}
                        </div>
                        <div className="frl-role">{d.role}</div>
                        <div className="frl-loc-row">📍 {d.city} · 🌐 Remote</div>
                      </div>
                      <div className="frl-rating-col">
                        <div className="frl-rating"><span>★</span> {d.rating.toFixed(1)}</div>
                        <div className="frl-rating-lbl">{d.jobs} jobs</div>
                      </div>
                    </div>

                    <div className="frl-meta-row">
                      <div className="frl-meta-col">
                        <div className="frl-meta-num">{d.exp}+ Yrs</div>
                        <div className="frl-meta-lbl">Experience</div>
                      </div>
                      <div className="frl-meta-col">
                        <div className="frl-meta-num">{d.resp}%</div>
                        <div className="frl-meta-lbl">Response rate</div>
                      </div>
                      <div className="frl-meta-col">
                        <div className="frl-meta-num">{d.start === 0 ? 'Today' : d.start === 1 ? 'Tomorrow' : 'This week'}</div>
                        <div className="frl-meta-lbl">Can start</div>
                      </div>
                    </div>

                    <div className="frl-skills">
                      {d.skills.map((s: string, idx: number) => (
                        <span key={idx} className="frl-chip">{s}</span>
                      ))}
                    </div>

                    <div className="frl-boxes">
                      <div className="frl-box">
                        <div className="big">{d.rate}<span>{d.unit}</span></div>
                        <div className="box-lbl">Starting rate</div>
                      </div>
                      <div className="frl-box avail">
                        <div className="big">{d.slots} slots<span>open</span></div>
                        <div className="box-lbl">This month</div>
                      </div>
                    </div>

                    <div className="frl-verify-row">
                      {verifyItems.map((v: string, idx: number) => (
                        <div key={idx} className="frl-verify-item">✔ {v}</div>
                      ))}
                    </div>

                    <div className="frl-actions-row">
                      <button className="frl-btn-outline" onClick={() => setSelectedProfile(d)}>
                        View Profile
                      </button>
                      <button
                        className="frl-btn-primary"
                        onClick={() => {
                          setMessageTarget(d);
                          setMessageSent(false);
                        }}
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2">
                          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                        </svg>
                        Message
                      </button>
                      <button
                        className={`frl-btn-heart ${isLiked ? 'liked' : ''}`}
                        onClick={() => {
                          setLikedIds(prev => {
                            const next = new Set(prev);
                            if (next.has(d.id)) next.delete(d.id);
                            else next.add(d.id);
                            return next;
                          });
                        }}
                        style={{ color: isLiked ? '#E11D48' : undefined }}
                      >
                        {isLiked ? '♥' : '♡'}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}

            {/* View more */}
            <div className="frl-more-card">
              <div className="n">+{scrapedTotal > 6 ? scrapedTotal - 6 : 6197}</div>
              <div className="t">More freelancers waiting</div>
              <div className="d">Browse everyone, filtered by skill, rate, rating or location.</div>
              <button onClick={onOpenFreelancerSearch}>View All Freelancers →</button>
            </div>

          </div>
        </div>
      )}

      {/* HOW LUCOHIRE WORKS — PERSONA CARDS */}
      <div className="persona-section" id="howItWorksSection">
        <p className="eyebrow">How LucoHire Works</p>
        <h3 className="sec-title">One platform. Two sides. Real work, done fast.</h3>
        <p className="sec-lead">
          {freelancersEnabled
            ? "Whether you're here to hire freelancers online or find freelance jobs that pay — here's what you get."
            : "Whether you're here to hire top talent or find jobs that pay — here's what you get."}
        </p>

        <div className="persona-grid">
          <div className="persona-card seeker">
            <span className="persona-tag">FOR JOB SEEKERS</span>
            <h3>Free resume check, then a clear plan to get job-ready.</h3>
            <p>No more guessing why applications go unanswered. See your gaps, close them, and track your readiness for the role you actually want.</p>
            <div className="persona-list">
              <div className="persona-item"><span className="ic">✓</span>Instant ATS score with a fix-it list, not vague feedback</div>
              <div className="persona-item"><span className="ic">✓</span>A 5-step guided path: Batao → Padhaao → Practice → Test → Bata do</div>
              <div className="persona-item">
                <span className="ic">⚡</span>
                {freelancersEnabled
                  ? "List your skills too, and pick up freelance work while you search"
                  : "List your skills too, and get noticed by top recruiters while you search"}
              </div>
            </div>
          </div>

          <div className="persona-card freelancer">
            <span className="persona-tag">{freelancersEnabled ? "FOR FREELANCERS" : "FOR CANDIDATES"}</span>
            <h3>{freelancersEnabled ? "Find freelance jobs online and get hired faster." : "Find jobs online and get hired faster."}</h3>
            <p>
              {freelancersEnabled
                ? "Create your free profile, get discovered by verified clients, and start earning from home — no bidding wars, no fee to apply."
                : "Create your free profile, get discovered by top employers, and accelerate your career — no bidding wars, no fee to apply."}
            </p>
            <div className="persona-list">
              <div className="persona-item">
                <span className="ic">✓</span>
                {freelancersEnabled
                  ? "Get notified the instant a client posts work matching your skill"
                  : "Get notified the instant an employer posts work matching your skill"}
              </div>
              <div className="persona-item"><span className="ic">✓</span>A verified profile ranks higher and gets picked first</div>
              <div className="persona-item">
                <span className="ic">⚡</span>
                {freelancersEnabled
                  ? "List every skill you freelance in — design, writing, dev, more"
                  : "List every skill you have — design, writing, dev, more"}
              </div>
            </div>
          </div>

          <div className="persona-card recruiter">
            <span className="persona-tag">{freelancersEnabled ? "FOR CLIENTS & RECRUITERS" : "FOR RECRUITERS & EMPLOYERS"}</span>
            <h3>{freelancersEnabled ? "Hire freelancers online — fast, free and verified." : "Hire top candidates — fast, free and verified."}</h3>
            <p>
              {freelancersEnabled
                ? "Post a job for free and get matched with ID-verified freelancers across design, development, content, video and marketing."
                : "Post a job for free and get matched with ID-verified candidates across design, development, content, video and marketing."}
            </p>
            <div className="persona-list">
              <div className="persona-item">
                <span className="ic">✓</span>
                Message your first <b style={{ color: 'var(--green)' }}>4 {freelancersEnabled ? 'freelancers' : 'candidates'}</b> free on any requirement
              </div>
              <div className="persona-item">
                <span className="ic">✓</span>
                Every matching {freelancersEnabled ? 'freelancer' : 'candidate'} is notified the moment you post
              </div>
              <div className="persona-item"><span className="ic">⚡</span>Too many applicants? Let us shortlist the top 5–6 for you</div>
            </div>
          </div>
        </div>
      </div>

      <div className="divider"><div className="line"></div><div className="dot"></div><div className="line rev"></div></div>

      {/* YOUR PATH TO JOB-READY */}
      <div className="path2-section" id="oneFlowSection">
        <div className="center-head">
          <p className="eyebrow mobile-eyebrow">Your Path to Job-Ready</p>
          <span className="path2-badge desktop-badge"><span className="dot"></span>YOUR PATH TO JOB-READY</span>
          <h3 className="path2-title sec-title">One flow, start to finish.</h3>
          <p className="path2-lead sec-lead">So you're not jumping across 5 apps just to prep for one job.</p>
        </div>

        {/* Mobile View: Vertical list */}
        <div className="path2-list mobile-path-list">
          <div className="path2-step">
            <div className="path2-num">1</div>
            <div className="path2-body">
              <h4>Check karo and batao</h4>
              <p>We compare the job to your profile and name the exact gaps — not a generic syllabus everyone gets.</p>
            </div>
          </div>
          <div className="path2-step active">
            <div className="path2-num">2</div>
            <div className="path2-body">
              <h4>Padhaao <span className="path2-pill">IN PROGRESS</span></h4>
              <p>Bite-sized lessons on just those gaps — SQL joins, System Design basics, whatever's actually missing.</p>
            </div>
          </div>
          <div className="path2-step">
            <div className="path2-num">3</div>
            <div className="path2-body">
              <h4>Practice karao</h4>
              <p>Real interview-style questions and scenarios, not flashcards — until it actually sticks.</p>
            </div>
          </div>
          <div className="path2-step">
            <div className="path2-num">4</div>
            <div className="path2-body">
              <h4>Test karo</h4>
              <p>A timed test built like what recruiters actually screen for — no guessing your own score.</p>
            </div>
          </div>
          <div className="path2-step">
            <div className="path2-num">5</div>
            <div className="path2-body">
              <h4>Bata do — ready hoon ya nahi</h4>
              <p>One straight verdict: job-ready, or exactly what's left before you can say yes.</p>
            </div>
          </div>
        </div>

        {/* Desktop View: 5 cards in a row */}
        <div className="path-grid desktop-path-grid">
          <div className="path-card">
            <div className="path2-num">1</div>
            <h4>Check karo and batao</h4>
            <p>We compare the job to your profile and name the exact gaps — not a generic syllabus everyone gets.</p>
          </div>
          <div className="path-card active">
            <div className="path2-num">2</div>
            <h4>Padhaao</h4>
            <span className="path2-pill">IN PROGRESS</span>
            <p>Bite-sized lessons on just those gaps — SQL joins, System Design basics, whatever's actually missing.</p>
          </div>
          <div className="path-card">
            <div className="path2-num">3</div>
            <h4>Practice karao</h4>
            <p>Real interview-style questions and scenarios, not flashcards — until it actually sticks.</p>
          </div>
          <div className="path-card">
            <div className="path2-num">4</div>
            <h4>Test karo</h4>
            <p>A timed test built like what recruiters actually screen for — no guessing your own score.</p>
          </div>
          <div className="path-card">
            <div className="path2-num">5</div>
            <h4>Bata do — ready hoon ya nahi</h4>
            <p>One straight verdict: job-ready, or exactly what's left before you can say yes.</p>
          </div>
        </div>

        <div className="path2-progress">
          <div className="path2-target">🎯</div>
          <p>Example: a Senior UX Designer candidate reaches <b>68% ready</b> after Padhaao — 2 topics left before "go apply."</p>
          <div className="path2-bar"><span style={{ width: '68%' }}></span></div>
        </div>

        <div className="path-cta">
          <button
            type="button"
            className="hero-btn primary"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              if (onOpenResumeCheck) onOpenResumeCheck('');
            }}
          >
            Start My Resume Check
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
          </button>
        </div>
      </div>

      <div className="divider"><div className="line"></div><div className="dot"></div><div className="line rev"></div></div>

      {/* PRICING */}
      <div className="pricing-section" id="pricingSection">
        <p className="eyebrow">Pricing Plans</p>
        <h3 className="sec-title">Simple, transparent pricing</h3>

        <div className="price-tabs">
          <div
            className={`price-tab ${pricingTab !== 'recruiter' ? 'active' : ''}`}
            data-c={freelancersEnabled ? 'freelancer' : 'candidate'}
            onClick={() => setPricingTab(freelancersEnabled ? 'freelancer' : 'candidate')}
          >
            {freelancersEnabled ? 'Freelancer / Candidate' : 'Candidate'}
          </div>
          <div
            className={`price-tab ${pricingTab === 'recruiter' ? 'active' : ''}`}
            data-c="recruiter"
            onClick={() => setPricingTab('recruiter')}
          >
            Recruiter / Client
          </div>
        </div>

        {pricingTab !== 'recruiter' ? (
          <div className="pricing-grid-3">
            {candidatePlans.map((plan) => {
              const feats = Array.isArray(plan.features) ? plan.features : [];
              const isPopular = Boolean(plan.is_popular);
              return (
                <div key={plan.id} className={`pricing-card-3 ${isPopular ? 'popular-card' : ''}`}>
                  {plan.badge && (
                    <div className="pricing-card-badge">{plan.badge}</div>
                  )}
                  <div className="pricing-card-header">
                    <h4 className="pricing-card-title">{plan.name}</h4>
                    {plan.description && <p className="pricing-card-desc">{plan.description}</p>}
                  </div>

                  <div className="pricing-card-price-box">
                    <div className="pricing-card-price">
                      <span className="price-val">{plan.price_amount}</span>
                      <span className="price-dur">{plan.price_unit || 'one-time'}</span>
                    </div>
                    {/* USES BADGE */}
                    <div className="pricing-card-uses">
                      <span className="uses-target-icon">🎯</span>
                      <span className="uses-num">{plan.total_uses || 5}</span>
                      <span className="uses-lbl">Uses / Attempts Included</span>
                    </div>
                  </div>

                  <ul className="pricing-card-features">
                    {feats.map((feat, i) => (
                      <li key={i} className="pricing-card-feat-item">
                        <span className="feat-chk">✓</span>
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>

                  <div className="pricing-card-cta-box">
                    <button
                      type="button"
                      className={`pricing-card-btn ${isPopular ? 'btn-popular' : 'btn-standard'}`}
                      onClick={() => {
                        if (onUpgradePlan) {
                          onUpgradePlan({
                            ...plan,
                            price: plan.price_amount,
                            price_amount: plan.price_amount,
                            role: 'candidate',
                          });
                        } else {
                          const isLoggedIn = !!(currentUser || localStorage.getItem('token') || localStorage.getItem('luco_token'));
                          if (!isLoggedIn) {
                            onOpenRoleChooser();
                          }
                        }
                      }}
                    >
                      {plan.cta_text || `Choose ${plan.name} — ${plan.price_amount}`}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="price-card">
            <div className="price-cols">
              <div className="price-col free">
                <div className="price-col-lbl">Free</div>
                <div className="price-amt">{currentPricing.freeAmt}<span>{currentPricing.freeUnit}</span></div>
                {currentPricing.free.map((f: string, i: number) => (
                  <div key={i} className="price-feat" style={{ color: 'var(--green)' }}>
                    {CHK}<span style={{ color: 'var(--ink-soft)' }}>{f}</span>
                  </div>
                ))}
              </div>
              <div className="price-col premium" style={{ background: currentPricing.tint }}>
                <div className="premium-badge">{currentPricing.badge || 'WORTH IT'}</div>
                <div className="price-col-lbl" style={{ color: currentPricing.color }}>Paid</div>
                <div className="price-amt" style={{ color: currentPricing.color }}>
                  {currentPricing.premAmt}<span style={{ color: currentPricing.color, opacity: 0.7 }}>{currentPricing.premUnit}</span>
                </div>
                {currentPricing.prem.map((f: string, i: number) => (
                  <div key={i} className="price-feat" style={{ color: currentPricing.color }}>
                    {CHK}<span style={{ color: 'var(--ink-soft)' }}>{f}</span>
                  </div>
                ))}
              </div>
            </div>
            <div className="price-why" dangerouslySetInnerHTML={{ __html: currentPricing.why }}></div>
            <div className="price-social">
              <div className="avatars"><span></span><span></span><span></span></div>
              {currentPricing.social}
            </div>
            <div className="price-cta-row">
              <button
                className="price-cta"
                style={{ background: currentPricing.color }}
                onClick={() => {
                  if (onUpgradePlan) {
                    onUpgradePlan({ ...currentPricing, role: 'recruiter' });
                    return;
                  }
                  const isLoggedIn = !!(currentUser || localStorage.getItem('token') || localStorage.getItem('luco_token'));
                  if (!isLoggedIn) {
                    onOpenRoleChooser();
                  }
                }}
              >
                {currentPricing.cta}
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="divider"><div className="line"></div><div className="dot"></div><div className="line rev"></div></div>

      {/* TRUST */}
      <div className="trust-section" id="trustSection">
        <p className="eyebrow">Why LucoHire</p>
        <h3 className="sec-title trust-head">Built so both sides show up serious</h3>
        <div className="trust-row">
          <div className="trust-item"><div className="ti-num">98%</div><div className="ti-lbl">Requirements get a response</div></div>
          <div className="trust-item"><div className="ti-num">~12 min</div><div className="ti-lbl">{freelancersEnabled ? 'Avg. freelancer response time' : 'Avg. candidate response time'}</div></div>
          <div className="trust-item"><div className="ti-num">4.7★</div><div className="ti-lbl">{freelancersEnabled ? 'Avg. freelancer rating' : 'Avg. candidate rating'}</div></div>
        </div>
      </div>

      {/* FREELANCER FULL PROFILE MODAL */}
      {selectedProfile && (
        <div className="cr-preview-backdrop" onClick={() => setSelectedProfile(null)} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 1200, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
          <div className="cr-preview-modal" onClick={(e) => e.stopPropagation()} style={{ background: '#fff', borderRadius: '20px', width: '100%', maxWidth: '520px', maxHeight: '90vh', overflowY: 'auto', padding: '24px', position: 'relative', boxShadow: '0 20px 40px rgba(0,0,0,0.2)' }}>
            <button
              onClick={() => setSelectedProfile(null)}
              style={{ position: 'absolute', top: '18px', right: '18px', width: '32px', height: '32px', borderRadius: '50%', border: '1px solid #E5E7EB', background: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', fontSize: '16px', color: 'var(--ink-soft)' }}
            >
              ✕
            </button>

            <div style={{ display: 'flex', alignItems: 'center', gap: '16px', marginTop: '8px' }}>
              <img
                src={`https://randomuser.me/api/portraits/${selectedProfile.img}.jpg`}
                alt={selectedProfile.name}
                style={{ width: '68px', height: '68px', borderRadius: '50%', objectFit: 'cover', border: '2px solid var(--violet-700, #4A3AE0)' }}
              />
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 700, color: 'var(--ink)' }}>{selectedProfile.name}</h3>
                  <span style={{ color: 'var(--violet-700, #4A3AE0)', fontSize: '14px' }}>✓</span>
                </div>
                <p style={{ margin: '3px 0 0', fontSize: '13.5px', color: 'var(--ink-soft)' }}>{selectedProfile.role}</p>
                <p style={{ margin: '3px 0 0', fontSize: '12px', color: 'var(--ink-faint)' }}>📍 {selectedProfile.fullLocation || selectedProfile.city} · 🌐 Remote Available</p>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '10px', margin: '20px 0', background: 'var(--lavender-50, #F6F6F3)', padding: '14px', borderRadius: '14px', textAlign: 'center' }}>
              <div>
                <div style={{ fontSize: '15px', fontWeight: 800, color: 'var(--ink)' }}>★ {selectedProfile.rating.toFixed(1)}</div>
                <div style={{ fontSize: '11px', color: 'var(--ink-soft)', marginTop: '2px' }}>{selectedProfile.jobs} jobs completed</div>
              </div>
              <div>
                <div style={{ fontSize: '15px', fontWeight: 800, color: 'var(--ink)' }}>{selectedProfile.exp}+ Yrs</div>
                <div style={{ fontSize: '11px', color: 'var(--ink-soft)', marginTop: '2px' }}>Experience</div>
              </div>
              <div>
                <div style={{ fontSize: '15px', fontWeight: 800, color: 'var(--teal-deep, #1FA854)' }}>{selectedProfile.resp}%</div>
                <div style={{ fontSize: '11px', color: 'var(--ink-soft)', marginTop: '2px' }}>Response rate</div>
              </div>
            </div>

            <div style={{ marginBottom: '16px' }}>
              <h4 style={{ margin: '0 0 8px', fontSize: '13px', fontWeight: 700, color: 'var(--ink)' }}>About & Details</h4>
              <p style={{ margin: 0, fontSize: '13px', lineHeight: '1.6', color: 'var(--ink-soft)' }}>
                {selectedProfile.fullDescription || `Top-rated ${selectedProfile.role} with verified experience in delivering high impact projects for startups and businesses. Fast turnaround, clean communication, and reliable delivery.`}
              </p>
            </div>

            <div style={{ marginBottom: '18px' }}>
              <h4 style={{ margin: '0 0 8px', fontSize: '13px', fontWeight: 700, color: 'var(--ink)' }}>Top Skills & Department</h4>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                {selectedProfile.skills.map((s: string, idx: number) => (
                  <span key={idx} style={{ background: '#F4F5F7', border: '1px solid #E5E7EB', padding: '5px 12px', borderRadius: '99px', fontSize: '12px', fontWeight: 600, color: 'var(--ink)' }}>
                    {s}
                  </span>
                ))}
              </div>
            </div>

            <div style={{ display: 'flex', gap: '10px', marginBottom: '20px', padding: '12px 14px', background: '#FAFAFA', borderRadius: '12px', border: '1px solid #E5E7EB' }}>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: '11px', color: 'var(--ink-soft)' }}>Starting rate / Comp</div>
                <div style={{ fontSize: '16px', fontWeight: 800, color: 'var(--ink)', marginTop: '2px' }}>{selectedProfile.rate} <span style={{ fontSize: '12px', fontWeight: 500 }}>{selectedProfile.unit}</span></div>
              </div>
              <div style={{ flex: 1, borderLeft: '1px solid #E5E7EB', paddingLeft: '12px' }}>
                <div style={{ fontSize: '11px', color: 'var(--ink-soft)' }}>Availability</div>
                <div style={{ fontSize: '13.5px', fontWeight: 700, color: '#10B981', marginTop: '3px' }}>{selectedProfile.slots} slots open this month</div>
              </div>
            </div>

            <div style={{ display: 'flex', gap: '10px' }}>
              <button
                onClick={() => {
                  const p = selectedProfile;
                  setSelectedProfile(null);
                  setMessageTarget(p);
                  setMessageSent(false);
                }}
                style={{ flex: 1, background: 'var(--violet-700, #4A3AE0)', color: '#fff', padding: '12px', borderRadius: '10px', border: 'none', fontWeight: 700, fontSize: '13.5px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
              >
                💬 Message Freelancer
              </button>
              {selectedProfile.apply_url && (
                <a
                  href={selectedProfile.apply_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ background: '#10B981', color: '#fff', padding: '12px 16px', borderRadius: '10px', textDecoration: 'none', fontWeight: 700, fontSize: '13.5px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
                >
                  🚀 Apply Site
                </a>
              )}
              <button
                onClick={() => {
                  setLikedIds(prev => {
                    const next = new Set(prev);
                    if (next.has(selectedProfile.id)) next.delete(selectedProfile.id);
                    else next.add(selectedProfile.id);
                    return next;
                  });
                }}
                style={{ padding: '0 16px', borderRadius: '10px', border: '1px solid #E5E7EB', background: '#fff', fontSize: '18px', cursor: 'pointer', color: likedIds.has(selectedProfile.id) ? '#E11D48' : 'var(--ink)' }}
                title="Save to favorites"
              >
                {likedIds.has(selectedProfile.id) ? '♥' : '♡'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MESSAGE PANEL MODAL */}
      {messageTarget && (
        <div className="cr-preview-backdrop" onClick={() => setMessageTarget(null)} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 1200, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
          <div className="cr-preview-modal" onClick={(e) => e.stopPropagation()} style={{ background: '#fff', borderRadius: '20px', width: '100%', maxWidth: '480px', padding: '24px', position: 'relative', boxShadow: '0 20px 40px rgba(0,0,0,0.2)' }}>
            <button
              onClick={() => setMessageTarget(null)}
              style={{ position: 'absolute', top: '18px', right: '18px', width: '32px', height: '32px', borderRadius: '50%', border: '1px solid #E5E7EB', background: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', fontSize: '16px', color: 'var(--ink-soft)' }}
            >
              ✕
            </button>

            <h3 style={{ margin: '0 0 4px', fontSize: '17px', fontWeight: 700, color: 'var(--ink)' }}>Message {messageTarget.name}</h3>
            <p style={{ margin: '0 0 16px', fontSize: '13px', color: 'var(--ink-soft)' }}>Typically responds in ~{messageTarget.resp > 95 ? '15 minutes' : '1 hour'} · Direct contact</p>

            {messageSent ? (
              <div style={{ background: '#E5F5EB', color: '#16A34A', padding: '16px', borderRadius: '12px', textAlign: 'center', margin: '16px 0' }}>
                <div style={{ fontSize: '20px', marginBottom: '6px' }}>✓</div>
                <b style={{ fontSize: '14px' }}>Message delivered!</b>
                <p style={{ margin: '4px 0 0', fontSize: '12.5px' }}>{messageTarget.name} has been notified via LucoHire WhatsApp & Email notification.</p>
                <button
                  onClick={() => setMessageTarget(null)}
                  style={{ marginTop: '12px', background: '#16A34A', color: '#fff', border: 'none', borderRadius: '8px', padding: '8px 16px', fontSize: '12.5px', fontWeight: 600, cursor: 'pointer' }}
                >
                  Done
                </button>
              </div>
            ) : (
              <>
                <textarea
                  id="landingMsgText"
                  rows={4}
                  defaultValue={`Hi ${messageTarget.name}, I found your profile on LucoHire for ${messageTarget.role}. Are you available for a project this month?`}
                  style={{ width: '100%', padding: '12px', borderRadius: '10px', border: '1px solid #E5E7EB', fontSize: '13px', fontFamily: 'inherit', resize: 'none', outline: 'none', boxSizing: 'border-box', marginBottom: '14px' }}
                />

                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <button
                    onClick={() => {
                      const text = (document.getElementById('landingMsgText') as HTMLTextAreaElement)?.value;
                      window.open(`https://wa.me/?text=${encodeURIComponent(text || '')}`, '_blank');
                      setMessageSent(true);
                    }}
                    style={{ width: '100%', background: '#1FA854', color: '#fff', padding: '12px', borderRadius: '10px', border: 'none', fontWeight: 700, fontSize: '13.5px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
                  >
                    💬 Chat Directly on WhatsApp
                  </button>
                  <button
                    onClick={() => setMessageSent(true)}
                    style={{ width: '100%', background: 'var(--violet-700, #4A3AE0)', color: '#fff', padding: '12px', borderRadius: '10px', border: 'none', fontWeight: 700, fontSize: '13.5px', cursor: 'pointer' }}
                  >
                    Send via LucoHire Portal
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

    </div>
  );
}
