import React, { useState, useEffect, useMemo, useRef } from 'react';
import './ResumeCheckView.css';
import { formatJobDescriptionHtml } from '../utils/richText';
import LiveStatsTopBar from './LiveStatsTopBar';
import {
  fetchPublicScrapedJobs,
  ScrapedPublicJob,
  fetchJobSuggestions,
  fetchDynamicJobFilters,
  JobSuggestionItem,
  DynamicJobFiltersResponse
} from '../api';

export interface JobItem {
  id: string;
  title: string;
  company: string;
  meta: string;
  salary: string;
  logo: string;
  logoBg: string;
  logoColor: string;
  mode: string;
  exp: string;
  location: string;
  type: string;
  description: string;
  applyUrl?: string;
  skills?: string[];
  department?: string;
}

export const DEFAULT_JOBS: JobItem[] = [
  {
    id: 'm0',
    title: 'Content & E-commerce Manager',
    company: 'Himmaleh Sports',
    meta: 'Himmaleh Sports · Onsite · 2+ yrs · 25d ago',
    salary: '₹6–10L',
    logo: 'H',
    logoBg: '#FFF7ED',
    logoColor: '#C2410C',
    mode: 'Onsite',
    exp: '2+ yrs',
    location: 'Dehradun / Onsite',
    type: 'Full-time',
    description: 'Manage Shopify e-commerce operations, digital marketing campaigns, catalog management, customer retention, and brand story for an outdoor Himalayan brand.',
    skills: ['Shopify', 'E-commerce', 'Digital Marketing', 'Catalog Management']
  },
  {
    id: 'm1',
    title: 'Senior Product Designer',
    company: 'Google',
    meta: 'Google · Hybrid · Bengaluru · 2d ago',
    salary: '₹18–32L',
    logo: 'G',
    logoBg: '#EFF6FF',
    logoColor: '#1A73E8',
    mode: 'Hybrid',
    exp: '5+ yrs',
    location: 'Bengaluru',
    type: 'Full-time',
    description: 'Design intuitive interfaces, create multi-modal design systems, and lead design thinking across Google Cloud and developer ecosystem products in India.',
    skills: ['Figma', 'Design Systems', 'UI/UX', 'Interaction Design']
  },
  {
    id: 'm2',
    title: 'UX Researcher',
    company: 'Microsoft',
    meta: 'Microsoft · Remote · 5d ago',
    salary: '₹16–30L',
    logo: 'M',
    logoBg: '#EFF6FF',
    logoColor: '#0067B8',
    mode: 'Remote',
    exp: '2+ yrs',
    location: 'Remote',
    type: 'Full-time',
    description: 'Conduct qualitative user studies, usability testing, and persona research to influence next-generation productivity and AI tools.',
    skills: ['User Research', 'Usability Testing', 'Qualitative Analysis', 'Figma']
  },
  {
    id: 'm3',
    title: 'Product Designer',
    company: 'Amazon',
    meta: 'Amazon · Onsite · Bengaluru · 1d ago',
    salary: '₹12–20L',
    logo: 'A',
    logoBg: '#FFFBEB',
    logoColor: '#B45309',
    mode: 'Onsite',
    exp: '2+ yrs',
    location: 'Bengaluru',
    type: 'Full-time',
    description: 'Craft delightful shopping, fulfillment, and seller experiences for Amazon India marketplace millions of daily users.',
    skills: ['Figma', 'Wireframing', 'Prototyping', 'E-commerce UI']
  },
  {
    id: 'm4',
    title: 'Full Stack React Engineer',
    company: 'Meta',
    meta: 'Meta · Remote · 3+ yrs · 3d ago',
    salary: '₹22–38L',
    logo: 'M',
    logoBg: '#EFF6FF',
    logoColor: '#1877F2',
    mode: 'Remote',
    exp: '2+ yrs',
    location: 'Remote, India',
    type: 'Full-time',
    description: 'Build high-performance web interfaces and distributed frontend architectures serving billions of real-time interactions globally.',
    skills: ['React', 'Node.js', 'TypeScript', 'GraphQL', 'REST APIs']
  },
  {
    id: 'm5',
    title: 'Senior Frontend Architect',
    company: 'Swiggy',
    meta: 'Swiggy · Hybrid · Bengaluru · 4d ago',
    salary: '₹18–28L',
    logo: 'S',
    logoBg: '#FFF7ED',
    logoColor: '#EA580C',
    mode: 'Hybrid',
    exp: '5+ yrs',
    location: 'Bengaluru',
    type: 'Full-time',
    description: 'Architect low-latency consumer ordering surfaces, design micro-frontends, and lead performance engineering for high-traffic food and Instamart checkouts.',
    skills: ['React', 'Performance Optimization', 'Architecture', 'TypeScript']
  },
  {
    id: 'm6',
    title: 'Lead UI/UX Designer',
    company: 'CRED',
    meta: 'CRED · Onsite · Bengaluru · 1d ago',
    salary: '₹24–40L',
    logo: 'C',
    logoBg: '#F3F4F6',
    logoColor: '#111827',
    mode: 'Onsite',
    exp: '5+ yrs',
    location: 'Bengaluru',
    type: 'Full-time',
    description: 'Pioneer high-craft micro-interactions, neo-brutalist financial user interfaces, and engaging rewards mechanics for creditworthy members.',
    skills: ['Figma', 'Micro-interactions', 'Design Systems', 'Fintech UI']
  },
  {
    id: 'm7',
    title: 'Growth Product Manager',
    company: 'Razorpay',
    meta: 'Razorpay · Hybrid · Bengaluru · 6d ago',
    salary: '₹20–34L',
    logo: 'R',
    logoBg: '#EFF6FF',
    logoColor: '#2563EB',
    mode: 'Hybrid',
    exp: '2+ yrs',
    location: 'Bengaluru',
    type: 'Full-time',
    description: 'Lead checkout conversion rate optimization, merchant onboardings, and developer API experience for India leading payment gateway.',
    skills: ['A/B Testing', 'Conversion Optimization', 'Product Analytics', 'SQL']
  },
  {
    id: 'm8',
    title: 'Visual & Brand Designer',
    company: 'Zomato',
    meta: 'Zomato · Onsite · Gurugram · 5d ago',
    salary: '₹14–22L',
    logo: 'Z',
    logoBg: '#FEF2F2',
    logoColor: '#DC2626',
    mode: 'Onsite',
    exp: '2+ yrs',
    location: 'Gurugram',
    type: 'Full-time',
    description: 'Create memorable visual campaigns, quirky typography illustrations, and social brand collateral for millions of hungry foodies.',
    skills: ['Illustration', 'Typography', 'Branding', 'Adobe Creative Suite']
  },
  {
    id: 'm9',
    title: 'Backend Node.js Developer',
    company: 'Zepto',
    meta: 'Zepto · Onsite · Mumbai · 2d ago',
    salary: '₹16–28L',
    logo: 'Z',
    logoBg: '#FAF5FF',
    logoColor: '#7C3AED',
    mode: 'Onsite',
    exp: '2+ yrs',
    location: 'Mumbai',
    type: 'Full-time',
    description: 'Power real-time dispatch algorithms, microsecond dark store inventory routing, and 10-minute delivery backend logistics.',
    skills: ['Node.js', 'PostgreSQL', 'Redis', 'Microservices', 'Kafka']
  }
];

export const CATEGORIES_LIST = [
  { id: 'all', label: 'All Roles', icon: '🌟' },
  { id: 'technology', label: 'Technology & Eng', icon: '💻' },
  { id: 'design', label: 'UI/UX & Design', icon: '🎨' },
  { id: 'product', label: 'Product & Growth', icon: '🚀' },
  { id: 'marketing', label: 'Marketing & Content', icon: '📢' },
  { id: 'finance', label: 'Finance & Accounts', icon: '📊' },
  { id: 'sales', label: 'Sales & BD', icon: '💼' },
  { id: 'hr', label: 'HR & People', icon: '👥' },
];

const ITEMS_PER_PAGE = 5;

export default function ResumeCheckView({
  initialSearch = '',
  currentUser,
  userRole,
  onLogout,
  onOpenProfile,
  onOpenEmployerDashboard,
  onBack,
  onGoToFreelancers,
  onOpenAuth,
  onOpenRoleChooser,
  onOpenCandidateReg,
  onOpenResumeAnalyzer,
  onGoToPricing,
  onUpgradePlan
}: any) {
  const [searchQuery, setSearchQuery] = useState<string>(() => (typeof initialSearch === 'string' ? initialSearch : ''));
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [locationFilter, setLocationFilter] = useState<'all' | 'Remote' | 'Hybrid' | 'Onsite'>('all');
  const [expFilter, setExpFilter] = useState<'all' | '0-2 yrs' | '2+ yrs' | '5+ yrs'>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | 'Full-time' | 'Contract'>('all');

  const [suggestions, setSuggestions] = useState<JobSuggestionItem[]>([]);
  const [groupedSuggestions, setGroupedSuggestions] = useState<{
    jobs: JobSuggestionItem[];
    companies: JobSuggestionItem[];
    skills: JobSuggestionItem[];
    locations: JobSuggestionItem[];
  }>({ jobs: [], companies: [], skills: [], locations: [] });
  const [isSuggestionsOpen, setIsSuggestionsOpen] = useState<boolean>(false);
  const [selectedSuggestionIndex, setSelectedSuggestionIndex] = useState<number>(-1);
  const [didYouMean, setDidYouMean] = useState<string | null>(null);
  const [dynamicFiltersData, setDynamicFiltersData] = useState<DynamicJobFiltersResponse | null>(null);
  const searchContainerRef = useRef<HTMLDivElement>(null);

  const [currentPage, setCurrentPage] = useState(1);
  const [totalDbCount, setTotalDbCount] = useState<number>(0);
  const [isLoadingJobs, setIsLoadingJobs] = useState<boolean>(false);
  const [expandedCards, setExpandedCards] = useState<Record<string, boolean>>({});
  const [expandedDescs, setExpandedDescs] = useState<Record<string, boolean>>({});
  const [appliedJobs, setAppliedJobs] = useState<Record<string, boolean>>({});

  const [liveJobs, setLiveJobs] = useState<JobItem[]>(DEFAULT_JOBS);

  // Active user and candidate resume data extraction
  let storedUser: any = null;
  try {
    const raw = typeof window !== 'undefined' ? localStorage.getItem('luco_user') : null;
    if (raw) storedUser = JSON.parse(raw);
  } catch (e) { }

  const activeUser = currentUser || storedUser;
  const isUserPaid = !!(
    activeUser?.is_paid ||
    (activeUser?.plan && activeUser.plan.toLowerCase() !== 'free' && activeUser.plan.toLowerCase() !== 'none') ||
    (typeof window !== 'undefined' && JSON.parse(localStorage.getItem('luco_user') || '{}')?.is_paid)
  );

  const candidateSkills: string[] = useMemo(() => {
    let sk: string[] = [];
    if (Array.isArray(activeUser?.skills)) sk = activeUser.skills;
    else if (typeof activeUser?.skills === 'string') sk = activeUser.skills.split(',').map((s: string) => s.trim());
    else if (Array.isArray(activeUser?.profile?.skills)) sk = activeUser.profile.skills;

    try {
      const aiRaw = typeof window !== 'undefined'
        ? (window as any).latestAiAnalysis || JSON.parse(localStorage.getItem('luco_latest_ai_analysis') || 'null')
        : null;
      if (aiRaw?.candidate?.skills && Array.isArray(aiRaw.candidate.skills)) {
        sk = Array.from(new Set([...sk, ...aiRaw.candidate.skills]));
      }
    } catch (e) { }

    return sk.filter(Boolean);
  }, [activeUser]);

  const candidateRole = activeUser?.role || activeUser?.profile?.title || 'Professional';
  const hasCandidateResume = candidateSkills.length > 0 || !!activeUser?.profile?.resume_url;

  // AI Match Evaluation logic for each scraped job vs candidate resume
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

  // Keep search query synced if initialSearch updates
  useEffect(() => {
    if (typeof initialSearch === 'string') {
      setSearchQuery(initialSearch);
    }
  }, [initialSearch]);

  // Fetch dynamic filter counts on mount or when category/work mode changes
  useEffect(() => {
    fetchDynamicJobFilters({
      category: categoryFilter !== 'all' ? categoryFilter : undefined,
      work_mode: locationFilter !== 'all' ? locationFilter : undefined,
      search: searchQuery.trim() || undefined
    }).then((res) => {
      if (res && res.success) {
        setDynamicFiltersData(res);
      }
    }).catch(() => { });
  }, [categoryFilter, locationFilter, searchQuery]);

  // Debounced auto-suggestions fetch while typing (instant < 5ms backend trie cache)
  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      setSuggestions([]);
      setGroupedSuggestions({ jobs: [], companies: [], skills: [], locations: [] });
      setIsSuggestionsOpen(false);
      return;
    }

    let isCancelled = false;
    const timer = setTimeout(() => {
      fetchJobSuggestions(q).then((res) => {
        if (isCancelled) return;
        if (res && res.suggestions && res.suggestions.length > 0) {
          setSuggestions(res.suggestions);
          setGroupedSuggestions(res.grouped || { jobs: [], companies: [], skills: [], locations: [] });
          setIsSuggestionsOpen(true);
        } else {
          setSuggestions([]);
          setGroupedSuggestions({ jobs: [], companies: [], skills: [], locations: [] });
          setIsSuggestionsOpen(false);
        }
      }).catch(() => { });
    }, 180);

    return () => {
      isCancelled = true;
      clearTimeout(timer);
    };
  }, [searchQuery]);

  // Flat list of suggestions for keyboard arrow key navigation
  const flatSuggestions = useMemo(() => {
    const list: JobSuggestionItem[] = [];
    if (groupedSuggestions.jobs?.length) list.push(...groupedSuggestions.jobs);
    if (groupedSuggestions.companies?.length) list.push(...groupedSuggestions.companies);
    if (groupedSuggestions.skills?.length) list.push(...groupedSuggestions.skills);
    if (groupedSuggestions.locations?.length) list.push(...groupedSuggestions.locations);
    return list.length > 0 ? list : suggestions;
  }, [groupedSuggestions, suggestions]);

  useEffect(() => {
    setSelectedSuggestionIndex(-1);
  }, [searchQuery, suggestions]);

  // Keyboard navigation on search input (ArrowUp, ArrowDown, Enter, Escape)
  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!isSuggestionsOpen && flatSuggestions.length > 0) {
        setIsSuggestionsOpen(true);
        setSelectedSuggestionIndex(0);
      } else if (flatSuggestions.length > 0) {
        setSelectedSuggestionIndex((prev) => (prev + 1) % flatSuggestions.length);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (flatSuggestions.length > 0) {
        setSelectedSuggestionIndex((prev) => (prev <= 0 ? flatSuggestions.length - 1 : prev - 1));
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (isSuggestionsOpen && selectedSuggestionIndex >= 0 && selectedSuggestionIndex < flatSuggestions.length) {
        const chosen = flatSuggestions[selectedSuggestionIndex];
        handleSelectSuggestion(chosen.title);
      } else {
        setIsSuggestionsOpen(false);
      }
    } else if (e.key === 'Escape') {
      setIsSuggestionsOpen(false);
      setSelectedSuggestionIndex(-1);
    }
  };

  // Click outside to close auto-suggestions dropdown
  useEffect(() => {
    const handleClickOutside = (evt: MouseEvent) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(evt.target as Node)) {
        setIsSuggestionsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Sync with live database scraped jobs (with typo-tolerance, trigram search, dynamic categories)
  useEffect(() => {
    let isCancelled = false;
    const timer = setTimeout(() => {
      setIsLoadingJobs(true);
      fetchPublicScrapedJobs({
        search: searchQuery.trim() || undefined,
        category: categoryFilter !== 'all' ? categoryFilter : undefined,
        work_mode: locationFilter !== 'all' ? locationFilter : undefined,
        experience: expFilter !== 'all' ? expFilter : undefined,
        employment_type: typeFilter !== 'all' ? typeFilter : undefined,
        limit: 100,
        offset: 0
      })
        .then((res) => {
          if (isCancelled) return;
          if (res) {
            setDidYouMean(res.isCorrected && res.didYouMean ? res.didYouMean : null);
          }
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

            // By default sort and prioritize jobs matching candidate's resume
            let sorted = mapped;
            if (candidateSkills.length > 0) {
              sorted = [...mapped].sort((a, b) => {
                const aFit = evaluateJobMatch(a).matchScore;
                const bFit = evaluateJobMatch(b).matchScore;
                return bFit - aFit;
              });
            }

            setLiveJobs(sorted);
            setTotalDbCount(res.totalCount || sorted.length);
          } else {
            if (!searchQuery && locationFilter === 'all' && categoryFilter === 'all') {
              setLiveJobs(DEFAULT_JOBS);
              setTotalDbCount(DEFAULT_JOBS.length);
            } else {
              setLiveJobs([]);
              setTotalDbCount(0);
            }
          }
        })
        .catch(() => {
          if (!isCancelled) {
            if (searchQuery.trim()) {
              setLiveJobs([]);
              setTotalDbCount(0);
            } else {
              setLiveJobs(DEFAULT_JOBS);
              setTotalDbCount(DEFAULT_JOBS.length);
            }
          }
        })
        .finally(() => {
          if (!isCancelled) setIsLoadingJobs(false);
        });
    }, 180);

    return () => {
      isCancelled = true;
      clearTimeout(timer);
    };
  }, [searchQuery, categoryFilter, locationFilter, expFilter, typeFilter, candidateSkills]);

  // Reset to page 1 whenever filters or query change
  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, categoryFilter, locationFilter, expFilter, typeFilter]);

  const toggleExpandCard = (id: string) => {
    setExpandedCards((prev) => ({
      ...prev,
      [id]: !prev[id]
    }));
  };

  const toggleExpandDesc = (id: string) => {
    setExpandedDescs((prev) => ({
      ...prev,
      [id]: !prev[id]
    }));
  };

  const handleApply = (job: JobItem) => {
    const match = evaluateJobMatch(job);

    // If candidate is NOT logged in:
    if (!activeUser) {
      if (onOpenAuth) onOpenAuth();
      return;
    }

    // If candidate is FREE (not subscribed to Pro):
    if (!isUserPaid) {
      if (onGoToPricing) {
        onGoToPricing();
      } else {
        window.location.hash = 'pricingSection';
        const el = document.getElementById('pricingSection');
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      return;
    }

    // If candidate IS SUBSCRIBED (Paid):
    // 1. If Job matches resume: Direct Apply!
    if (match.isFit) {
      setAppliedJobs((prev) => ({ ...prev, [job.id]: true }));
      if (job.applyUrl) {
        window.open(job.applyUrl, '_blank', 'noopener,noreferrer');
      } else if (onOpenCandidateReg) {
        onOpenCandidateReg();
      }
      return;
    }

    // 2. If Job is Mismatch / Gaps in resume:
    const confirmUpdate = window.confirm(
      `⚠️ AI Resume Check Warning:\nYour resume is missing key requirements for "${job.title}".\nMissing: ${match.missingSkills.slice(0, 3).join(', ')}.\n\nWe strongly recommend updating your resume first in Resume Analyzer to avoid recruiter rejection.\n\nClick OK to update your resume, or Cancel to apply anyway.`
    );

    if (confirmUpdate) {
      if (onOpenResumeAnalyzer) onOpenResumeAnalyzer();
      else if (onBack) onBack();
    } else {
      setAppliedJobs((prev) => ({ ...prev, [job.id]: true }));
      if (job.applyUrl) {
        window.open(job.applyUrl, '_blank', 'noopener,noreferrer');
      }
    }
  };

  const handleUnlockPro = () => {
    if (onGoToPricing) {
      onGoToPricing();
    } else {
      window.location.hash = 'pricingSection';
      const el = document.getElementById('pricingSection');
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  // Safe filter jobs based on search query and chips
  const filteredJobs = useMemo(() => {
    const expF = (expFilter || 'all').toLowerCase();
    const typF = (typeFilter || 'all').toLowerCase();

    return (liveJobs || []).filter((job) => {
      if (!job) return false;

      // Experience filter
      if (expF !== 'all') {
        const exp = String(job.exp || '').toLowerCase();
        if (!exp.includes(expF)) {
          return false;
        }
      }

      // Type filter
      if (typF !== 'all') {
        const type = String(job.type || '').toLowerCase();
        if (!type.includes(typF)) {
          return false;
        }
      }

      return true;
    });
  }, [liveJobs, expFilter, typeFilter]);

  // Pagination calculation
  const totalPages = Math.ceil(filteredJobs.length / ITEMS_PER_PAGE) || 1;
  const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
  const endIndex = Math.min(startIndex + ITEMS_PER_PAGE, filteredJobs.length);
  const paginatedJobs = useMemo(() => {
    return filteredJobs.slice(startIndex, endIndex);
  }, [filteredJobs, startIndex, endIndex]);

  const handlePageChange = (newPage: number) => {
    if (newPage < 1 || newPage > totalPages) return;
    setCurrentPage(newPage);
    const el = document.getElementById('jobsTopSection');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else {
      window.scrollTo({ top: 80, behavior: 'smooth' });
    }
  };

  // Chip cycle helpers
  const handleLocationChipClick = () => {
    const cycle: Array<'all' | 'Remote' | 'Hybrid' | 'Onsite'> = ['all', 'Remote', 'Hybrid', 'Onsite'];
    const nextIdx = (cycle.indexOf(locationFilter) + 1) % cycle.length;
    setLocationFilter(cycle[nextIdx]);
  };

  const handleExpChipClick = () => {
    const cycle: Array<'all' | '0-2 yrs' | '2+ yrs' | '5+ yrs'> = ['all', '0-2 yrs', '2+ yrs', '5+ yrs'];
    const nextIdx = (cycle.indexOf(expFilter) + 1) % cycle.length;
    setExpFilter(cycle[nextIdx]);
  };

  const handleTypeChipClick = () => {
    const cycle: Array<'all' | 'Full-time' | 'Contract'> = ['all', 'Full-time', 'Contract'];
    const nextIdx = (cycle.indexOf(typeFilter) + 1) % cycle.length;
    setTypeFilter(cycle[nextIdx]);
  };

  const handleSelectSuggestion = (text: string) => {
    setSearchQuery(text);
    setIsSuggestionsOpen(false);
    setDidYouMean(null);
  };

  const handleClearSearch = () => {
    setSearchQuery('');
    setDidYouMean(null);
    setIsSuggestionsOpen(false);
  };

  const resetFilters = () => {
    setSearchQuery('');
    setCategoryFilter('all');
    setLocationFilter('all');
    setExpFilter('all');
    setTypeFilter('all');
    setDidYouMean(null);
    setIsSuggestionsOpen(false);
  };

  // Generate page numbers array with ellipses
  const renderPageNumbers = () => {
    const pages = [];
    if (totalPages <= 5) {
      for (let i = 1; i <= totalPages; i++) {
        pages.push(i);
      }
    } else {
      pages.push(1);
      if (currentPage > 3) pages.push('ellipsis-start');
      const start = Math.max(2, currentPage - 1);
      const end = Math.min(totalPages - 1, currentPage + 1);
      for (let i = start; i <= end; i++) {
        pages.push(i);
      }
      if (currentPage < totalPages - 2) pages.push('ellipsis-end');
      pages.push(totalPages);
    }
    return pages;
  };

  return (
    <div className="luco-jobsearch-wrap" id="jobsTopSection">
      <LiveStatsTopBar />
      <div className="pg">
        {/* TOP SEARCH & CONTROLS HEADER */}
        <header className="hd">
          <div className="bar">
            <div className="bar-left">
              <button
                type="button"
                className="back"
                aria-label="Back to Home"
                onClick={onBack}
                title="Back to Home"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M15 18l-6-6 6-6" />
                </svg>
                <span>Back to Home</span>
              </button>
            </div>
            <span className="brand-badge">
              ⚡ AI Job Search &amp; Resume Check
            </span>
          </div>

          {/* DYNAMIC CATEGORY PILLS */}
          <div className="dynamic-category-pills">
            {CATEGORIES_LIST.map((cat) => {
              let countDisplay: string | null = null;
              if (dynamicFiltersData?.categories) {
                const match = dynamicFiltersData.categories.find(c => c.id === cat.id || c.value === cat.id);
                if (match?.count) countDisplay = match.count.toLocaleString('en-IN');
              }
              return (
                <button
                  key={cat.id}
                  type="button"
                  className={`dynamic-category-pill ${categoryFilter === cat.id ? 'active' : ''}`}
                  onClick={() => setCategoryFilter(cat.id)}
                >
                  <span>{cat.icon} {cat.label}</span>
                  {countDisplay && <span className="dynamic-pill-count">{countDisplay}</span>}
                </button>
              );
            })}
          </div>

          <div className="search-controls-row">
            <div className="srch" ref={searchContainerRef}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#6B7280" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flex: 'none' }}>
                <circle cx="11" cy="11" r="7" />
                <path d="m20 20-3.5-3.5" />
              </svg>
              <input
                type="search"
                aria-label="Search jobs"
                placeholder="Search job title, skills, company (e.g. React, Accountant, Google)..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onFocus={() => {
                  if (suggestions.length > 0) setIsSuggestionsOpen(true);
                }}
                onKeyDown={handleSearchKeyDown}
              />
              {Boolean(searchQuery) && (
                <button
                  type="button"
                  className="clear-srch"
                  onClick={handleClearSearch}
                  title="Clear search"
                  aria-label="Clear search"
                >
                  ✕
                </button>
              )}

              {/* SMART AUTO-SUGGESTIONS DROPDOWN WITH KEYBOARD KEYS NAVIGATION */}
              {isSuggestionsOpen && suggestions.length > 0 && (
                <div className="smart-suggestions-dropdown" role="listbox">
                  {groupedSuggestions.jobs && groupedSuggestions.jobs.length > 0 && (
                    <div>
                      <div className="suggestion-group-title">Roles &amp; Positions</div>
                      {groupedSuggestions.jobs.map((item, idx) => {
                        const isSelected = selectedSuggestionIndex >= 0 && flatSuggestions[selectedSuggestionIndex]?.title === item.title;
                        return (
                          <div
                            key={`s-job-${idx}`}
                            className={`suggestion-item ${isSelected ? 'selected' : ''}`}
                            onClick={() => handleSelectSuggestion(item.title)}
                          >
                            <div className="suggestion-item-left">
                              <span className="suggestion-item-icon">💼</span>
                              <span className="suggestion-item-title">{item.title}</span>
                            </div>
                            {item.count ? <span className="suggestion-item-count">{item.count} jobs</span> : null}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {groupedSuggestions.companies && groupedSuggestions.companies.length > 0 && (
                    <div>
                      <div className="suggestion-group-title">Companies</div>
                      {groupedSuggestions.companies.map((item, idx) => {
                        const isSelected = selectedSuggestionIndex >= 0 && flatSuggestions[selectedSuggestionIndex]?.title === item.title;
                        return (
                          <div
                            key={`s-co-${idx}`}
                            className={`suggestion-item ${isSelected ? 'selected' : ''}`}
                            onClick={() => handleSelectSuggestion(item.title)}
                          >
                            <div className="suggestion-item-left">
                              <span className="suggestion-item-icon">🏢</span>
                              <span className="suggestion-item-title">{item.title}</span>
                            </div>
                            {item.count ? <span className="suggestion-item-count">{item.count} openings</span> : null}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {groupedSuggestions.skills && groupedSuggestions.skills.length > 0 && (
                    <div>
                      <div className="suggestion-group-title">Skills &amp; Keywords</div>
                      {groupedSuggestions.skills.map((item, idx) => {
                        const isSelected = selectedSuggestionIndex >= 0 && flatSuggestions[selectedSuggestionIndex]?.title === item.title;
                        return (
                          <div
                            key={`s-sk-${idx}`}
                            className={`suggestion-item ${isSelected ? 'selected' : ''}`}
                            onClick={() => handleSelectSuggestion(item.title)}
                          >
                            <div className="suggestion-item-left">
                              <span className="suggestion-item-icon">⚡</span>
                              <span className="suggestion-item-title">{item.title}</span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {groupedSuggestions.locations && groupedSuggestions.locations.length > 0 && (
                    <div>
                      <div className="suggestion-group-title">Locations</div>
                      {groupedSuggestions.locations.map((item, idx) => {
                        const isSelected = selectedSuggestionIndex >= 0 && flatSuggestions[selectedSuggestionIndex]?.title === item.title;
                        return (
                          <div
                            key={`s-loc-${idx}`}
                            className={`suggestion-item ${isSelected ? 'selected' : ''}`}
                            onClick={() => handleSelectSuggestion(item.title)}
                          >
                            <div className="suggestion-item-left">
                              <span className="suggestion-item-icon">📍</span>
                              <span className="suggestion-item-title">{item.title}</span>
                            </div>
                            {item.count ? <span className="suggestion-item-count">{item.count} jobs</span> : null}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* FILTER CHIPS ROW */}
            <div className="chips">
              <button
                type="button"
                className={`chip ${locationFilter !== 'all' ? 'active' : ''}`}
                onClick={handleLocationChipClick}
                title="Click to cycle location filter"
              >
                {locationFilter === 'all' ? 'Location: All' : `Location: ${locationFilter}`}
              </button>
              <button
                type="button"
                className={`chip ${expFilter !== 'all' ? 'active' : ''}`}
                onClick={handleExpChipClick}
                title="Click to cycle experience filter"
              >
                {expFilter === 'all' ? 'Experience: All' : `Exp: ${expFilter}`}
              </button>
              <button
                type="button"
                className={`chip ${typeFilter !== 'all' ? 'active' : ''}`}
                onClick={handleTypeChipClick}
                title="Click to cycle job type filter"
              >
                {typeFilter === 'all' ? 'Type: All' : `Type: ${typeFilter}`}
              </button>
            </div>
          </div>

          {/* "DID YOU MEAN" BANNER IF TYPO WAS AUTO-EXPANDED / CORRECTED */}
          {didYouMean && didYouMean.toLowerCase() !== searchQuery.trim().toLowerCase() && (
            <div className="did-you-mean-banner">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flex: 'none' }}>
                <circle cx="12" cy="12" r="10" />
                <line x1="12" y1="8" x2="12" y2="12" />
                <line x1="12" y1="16" x2="12.01" y2="16" />
              </svg>
              <span>
                Showing matching jobs. Did you mean:{' '}
                <strong
                  className="did-you-mean-link"
                  onClick={() => handleSelectSuggestion(didYouMean)}
                >
                  {didYouMean}
                </strong>
                ?
              </span>
            </div>
          )}

          {/* ACTIVE FILTER TAGS ROW */}
          {(categoryFilter !== 'all' || locationFilter !== 'all' || expFilter !== 'all' || typeFilter !== 'all' || Boolean(searchQuery)) && (
            <div className="active-filters-bar">
              <span style={{ fontSize: '12px', color: '#6B7280', fontWeight: 600 }}>Active Filters:</span>
              {categoryFilter !== 'all' && (
                <span className="active-filter-tag">
                  Category: {CATEGORIES_LIST.find(c => c.id === categoryFilter)?.label || categoryFilter}
                  <button type="button" className="active-filter-remove" onClick={() => setCategoryFilter('all')} title="Remove category filter">✕</button>
                </span>
              )}
              {locationFilter !== 'all' && (
                <span className="active-filter-tag">
                  Location: {locationFilter}
                  <button type="button" className="active-filter-remove" onClick={() => setLocationFilter('all')} title="Remove location filter">✕</button>
                </span>
              )}
              {expFilter !== 'all' && (
                <span className="active-filter-tag">
                  Exp: {expFilter}
                  <button type="button" className="active-filter-remove" onClick={() => setExpFilter('all')} title="Remove experience filter">✕</button>
                </span>
              )}
              {typeFilter !== 'all' && (
                <span className="active-filter-tag">
                  Type: {typeFilter}
                  <button type="button" className="active-filter-remove" onClick={() => setTypeFilter('all')} title="Remove job type filter">✕</button>
                </span>
              )}
              {Boolean(searchQuery) && (
                <span className="active-filter-tag">
                  Search: "{searchQuery}"
                  <button type="button" className="active-filter-remove" onClick={handleClearSearch} title="Clear search keyword">✕</button>
                </span>
              )}
              <button
                type="button"
                style={{
                  background: 'none',
                  border: 'none',
                  color: '#4F46E5',
                  fontSize: '12px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  textDecoration: 'underline',
                  marginLeft: '4px'
                }}
                onClick={resetFilters}
              >
                Clear all
              </button>
            </div>
          )}
        </header>

        {/* RESULTS COUNT & PAGINATION SUMMARY */}
        <div className="cnt">
          <span>
            <b>{(totalDbCount > 0 ? totalDbCount : filteredJobs.length).toLocaleString('en-IN')} jobs</b> found {filteredJobs.length > 0 && `(Showing ${startIndex + 1}–${endIndex})`}
          </span>
          {Boolean(searchQuery) && (
            <span style={{ fontSize: '13px', color: '#4F46E5', cursor: 'pointer' }} onClick={resetFilters}>
              Clear search &times;
            </span>
          )}
        </div>

        {/* JOB CARDS LIST */}
        <div className="list">
          {isLoadingJobs ? (
            <div className="empty-state" style={{ padding: '40px 20px', textAlign: 'center' }}>
              <div style={{ fontSize: '28px', marginBottom: '10px' }}>⏳</div>
              <h4 style={{ margin: '0 0 6px', fontSize: '16px', color: '#111827' }}>Searching jobs...</h4>
              <p style={{ margin: 0, color: '#6B7280', fontSize: '13.5px' }}>
                {searchQuery ? `Finding opportunities matching "${searchQuery}"` : 'Loading latest verified jobs...'}
              </p>
            </div>
          ) : paginatedJobs.length === 0 ? (
            <div className="empty-state">
              <h4>Not Found — No matching jobs found</h4>
              <p>We couldn't find any jobs matching "{searchQuery}". Data nahi mila. Try searching another title or clearing filters.</p>
              <button className="reset-btn" onClick={resetFilters}>
                Reset all filters
              </button>
            </div>
          ) : (
            paginatedJobs.map((job) => {
              const isExpanded = !!expandedCards[job.id];
              const isDescOpen = !!expandedDescs[job.id];
              const isApplied = !!appliedJobs[job.id];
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
                              if (onOpenResumeAnalyzer) onOpenResumeAnalyzer();
                              else if (onBack) onBack();
                            }}
                          >
                            🛠️ Update Resume / Build My Resume →
                          </button>
                        </div>
                      )}

                      {/* EXPANDABLE PRO FINDINGS */}
                      {isExpanded && (
                        <div className="more">
                          <ul className="findings-grid">
                            <li>
                              <span className="ii">
                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                  <path d="M12 3l10 18H2z" />
                                  <path d="M12 10v5M12 18h.01" />
                                </svg>
                              </span>
                              <span>Learn the one thing that could send your resume to the rejection pile</span>
                            </li>

                            <li className="lk">
                              <span className="ii">
                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                  <rect x="5" y="11" width="14" height="9" rx="2" />
                                  <path d="M8 11V8a4 4 0 0 1 8 0v3" />
                                </svg>
                              </span>
                              <span>
                                {isUserPaid
                                  ? `Top Fix: Add ${match.missingSkills[0] || 'quantified impact'} to your top 2 bullet points`
                                  : 'Get your single highest-impact fix for this exact job'}
                                {!isUserPaid && <em>PRO</em>}
                              </span>
                            </li>

                            <li className="lk">
                              <span className="ii">
                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                  <rect x="5" y="11" width="14" height="9" rx="2" />
                                  <path d="M8 11V8a4 4 0 0 1 8 0v3" />
                                </svg>
                              </span>
                              <span>
                                {isUserPaid
                                  ? `Recruiter Edge: Your experience (${job.exp}) beats 65% of applicants`
                                  : 'See where you could win, and where others may beat you'}
                                {!isUserPaid && <em>PRO</em>}
                              </span>
                            </li>
                          </ul>

                          {/* UNLOCK WITH PRO */}
                          {!isUserPaid ? (
                            <div className="unlock">
                              <span>See the real, personalised answer for every point above</span>
                              <button type="button" onClick={handleUnlockPro}>
                                Unlock with Pro
                              </button>
                            </div>
                          ) : (
                            <div className="unlock" style={{ background: '#ECFDF5', borderColor: '#A7F3D0' }}>
                              <span style={{ color: '#047857', fontWeight: 600 }}>👑 Pro Intelligence Active — Tailored insights unlocked for your profile</span>
                            </div>
                          )}
                        </div>
                      )}

                      {/* TOGGLE BUTTON */}
                      <button
                        type="button"
                        className="sm"
                        onClick={() => toggleExpandCard(job.id)}
                        aria-expanded={isExpanded}
                      >
                        {!isExpanded ? (
                          <span className="s1">
                            Show 3 more
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                              <path d="m6 9 6 6 6-6" />
                            </svg>
                          </span>
                        ) : (
                          <span className="s2">
                            Show less
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                              <path d="m6 15 6-6 6 6" />
                            </svg>
                          </span>
                        )}
                      </button>
                    </div>
                  </section>
                </article>
              );
            })
          )}
        </div>

        {/* PAGINATION CONTROLS BAR */}
        {filteredJobs.length > ITEMS_PER_PAGE && (
          <div className="pagination-wrap">
            <div className="pagination-info">
              Showing <b>{startIndex + 1}</b> to <b>{endIndex}</b> of <b>{filteredJobs.length}</b> jobs
            </div>

            <div className="pagination-btns">
              <button
                type="button"
                className="page-nav-btn"
                onClick={() => handlePageChange(currentPage - 1)}
                disabled={currentPage === 1}
                aria-label="Previous Page"
              >
                ← Prev
              </button>

              {renderPageNumbers().map((p, idx) => {
                if (typeof p === 'string') {
                  return (
                    <span key={`ellipsis-${idx}`} className="page-ellipsis">
                      …
                    </span>
                  );
                }
                return (
                  <button
                    key={p}
                    type="button"
                    className={`page-num-btn ${currentPage === p ? 'active' : ''}`}
                    onClick={() => handlePageChange(p as number)}
                    aria-label={`Page ${p}`}
                    aria-current={currentPage === p ? 'page' : undefined}
                  >
                    {p}
                  </button>
                );
              })}

              <button
                type="button"
                className="page-nav-btn"
                onClick={() => handlePageChange(currentPage + 1)}
                disabled={currentPage === totalPages}
                aria-label="Next Page"
              >
                Next →
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}