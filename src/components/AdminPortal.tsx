import React, { useState, useEffect, useMemo } from 'react';
import {
  adminGetStatus,
  adminLogin,
  adminRegister,
  adminGetStats,
  adminGetUsers,
  adminDeleteUser,
  adminGetPlans,
  adminCreatePlan,
  adminUpdatePlan,
  adminDeletePlan,
  PlanItem,
  adminGetCareerPaths,
  adminCreateCareerPath,
  adminUpdateCareerPath,
  adminDeleteCareerPath,
  CareerPathItem,
  adminGetResumeSkills,
  adminCreateResumeSkill,
  adminUpdateResumeSkill,
  adminDeleteResumeSkill,
  ResumeSkillItem,
  adminLogout,
  getAdminUser,
  isAdminAuthenticated,
  getSiteSettings,
  updateSiteSettings,
  fetchAdminSubscriptions,
  SubscriptionItem,
  getAdminLiveStatsSettings,
  updateAdminLiveStatsSettings,
  LiveStatsAdminSettings,
  getAdminOtpSettings,
  updateAdminOtpSettings,
  adminRequestForgotOtp,
  adminVerifyResetPassword,
} from '../api';
import LucoLogo, { LucoBrand } from './LucoLogo';
import { SUPPORTED_COUNTRIES } from '../utils/countryPricing';
import './AdminPortal.css';
import {
  Shield,
  ShieldCheck,
  Users,
  UserCheck,
  Briefcase,
  Search,
  Trash2,
  LogOut,
  RefreshCw,
  ExternalLink,
  Eye,
  EyeOff,
  AlertTriangle,
  CheckCircle2,
  Lock,
  Mail,
  User,
  Phone,
  Building,
  MapPin,
  Calendar,
  Menu,
  X,
  LayoutDashboard,
  ArrowLeft,
  TrendingUp,
  Activity,
  Clock,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  PieChart,
  BarChart3,
  Sparkles,
  UserPlus,
  Tag,
  Plus,
  Edit2,
  Check,
  Globe,
  Sliders,
  Settings,
  CreditCard,
  Receipt,
  Download,
  Copy,
  Terminal,
  KeyRound,
  LayoutTemplate,
  Filter,
  RotateCcw,
} from 'lucide-react';
import AdminScraperView from './AdminScraperView';
import AdminPortalScraperV2View from './AdminPortalScraperV2View';
import AdminPagesManager from './AdminPagesManager';
import AdminContactManager from './AdminContactManager';
import AdminPromptsManager from './AdminPromptsManager';
import AdminLandingContentManager from './AdminLandingContentManager';
import AdminSecurityManager from './AdminSecurityManager';
import AdminSeoHealthView from './AdminSeoHealthView';
import AdminGrowthOsView from './AdminGrowthOsView';
import AdminUserProfileModal from './AdminUserProfileModal';

interface AdminPortalProps {
  onBackToSite: () => void;
}

export default function AdminPortal({ onBackToSite }: AdminPortalProps) {
  // Authentication states
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => isAdminAuthenticated());
  const [adminUser, setAdminUser] = useState<any>(() => getAdminUser());
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [hasExistingAdmin, setHasExistingAdmin] = useState<boolean>(true);
  const [isCheckingSetup, setIsCheckingSetup] = useState<boolean>(true);

  // Auth form states
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [forgotOtpOpen, setForgotOtpOpen] = useState(false);
  const [forgotOtpSent, setForgotOtpSent] = useState(false);
  const [forgotOtpCode, setForgotOtpCode] = useState('');
  const [forgotNewPassword, setForgotNewPassword] = useState('');
  const [forgotNewEmail, setForgotNewEmail] = useState('');
  const [forgotLoading, setForgotLoading] = useState(false);
  const [forgotStatus, setForgotStatus] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Dashboard & Users list states
  const [activeTab, setActiveTab] = useState<'dashboard' | 'all' | 'candidates' | 'recruiters' | 'plans' | 'paths' | 'scraper' | 'portal_scraper_v2' | 'seohealth' | 'growth_os' | 'settings' | 'subscriptions' | 'pages' | 'contact' | 'livestats' | 'otpsettings' | 'prompts' | 'landing' | 'security'>('dashboard');
  
  // Sign Up OTP Control Settings (Candidate & Recruiter)
  const [candidateOtpMode, setCandidateOtpMode] = useState<'email' | 'mobile' | 'both' | 'none'>('email');
  const [recruiterOtpMode, setRecruiterOtpMode] = useState<'email' | 'mobile' | 'both' | 'none'>('email');
  const [isSavingOtp, setIsSavingOtp] = useState(false);
  const [otpSaveMsg, setOtpSaveMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Live Stats Bar Configuration state (Separate Jobs & Visitors Real vs Demo controls)
  const [jobsMode, setJobsMode] = useState<'real' | 'demo'>('real');
  const [visitorsMode, setVisitorsMode] = useState<'real' | 'demo'>('real');
  const liveStatsMode: 'real' | 'demo' = jobsMode === 'demo' || visitorsMode === 'demo' ? 'demo' : 'real';
  const [demoJobsCount, setDemoJobsCount] = useState<number | string>(38500);
  const [demoJobsMin, setDemoJobsMin] = useState<number | string>(38200);
  const [demoJobsMax, setDemoJobsMax] = useState<number | string>(38900);
  const [demoJobsUseRange, setDemoJobsUseRange] = useState<boolean>(true);
  const [demoVisitorsCount, setDemoVisitorsCount] = useState<number | string>(142);
  const [demoVisitorsMin, setDemoVisitorsMin] = useState<number | string>(120);
  const [demoVisitorsMax, setDemoVisitorsMax] = useState<number | string>(250);
  const [demoUseRange, setDemoUseRange] = useState<boolean>(true);
  const [realPreview, setRealPreview] = useState<{ jobs: number; jobs_formatted: string; visitors: number; visitors_formatted: string }>({
    jobs: 17939,
    jobs_formatted: '17,939',
    visitors: 1,
    visitors_formatted: '1',
  });
  const [isSavingLiveStats, setIsSavingLiveStats] = useState(false);
  const [liveStatsSaveMsg, setLiveStatsSaveMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (isAuthenticated) {
      getAdminLiveStatsSettings()
        .then(res => {
          if (res && res.success && res.config) {
            const legacyMode = res.config.mode || 'real';
            setJobsMode(res.config.jobs_mode || legacyMode);
            setVisitorsMode(res.config.visitors_mode || legacyMode);
            setDemoJobsCount(res.config.demo_jobs_count ?? 38500);
            setDemoJobsMin(res.config.demo_jobs_min ?? 38200);
            setDemoJobsMax(res.config.demo_jobs_max ?? 38900);
            setDemoJobsUseRange(res.config.demo_jobs_use_range ?? true);
            setDemoVisitorsCount(res.config.demo_visitors_count ?? 142);
            setDemoVisitorsMin(res.config.demo_visitors_min ?? 120);
            setDemoVisitorsMax(res.config.demo_visitors_max ?? 250);
            setDemoUseRange(res.config.demo_use_range ?? true);
            if (res.real_preview) {
              setRealPreview(res.real_preview);
            }
          }
        })
        .catch(err => console.warn('Failed to load live stats settings:', err));

      getAdminOtpSettings()
        .then(res => {
          if (res && res.success) {
            if (res.candidate_otp_mode) setCandidateOtpMode(res.candidate_otp_mode);
            if (res.recruiter_otp_mode) setRecruiterOtpMode(res.recruiter_otp_mode);
          }
        })
        .catch(err => console.warn('Failed to load OTP settings:', err));

      fetch('/api/payment/key')
        .then(r => r.json())
        .then(d => {
          if (d?.keyId) {
            const mode: 'LIVE' | 'TEST' = d.mode === 'LIVE' || String(d.keyId).startsWith('rzp_live_') ? 'LIVE' : 'TEST';
            const keyMasked = d.keyMasked || `${String(d.keyId).slice(0, 12)}...${String(d.keyId).slice(-4)}`;
            setRazorpayKeyStatus({ mode, keyMasked });
          }
        })
        .catch(() => {});
    }
  }, [isAuthenticated]);

  const handleSaveOtpSettings = async () => {
    setIsSavingOtp(true);
    setOtpSaveMsg(null);
    try {
      const res = await updateAdminOtpSettings({
        candidate_otp_mode: candidateOtpMode,
        recruiter_otp_mode: recruiterOtpMode,
      });
      if (res && res.success) {
        setOtpSaveMsg({ type: 'success', text: res.message || 'OTP settings saved successfully in database!' });
        setTimeout(() => setOtpSaveMsg(null), 4000);
      } else {
        setOtpSaveMsg({ type: 'error', text: 'Failed to save OTP settings' });
      }
    } catch (err: any) {
      setOtpSaveMsg({ type: 'error', text: err.message || 'Error saving OTP settings' });
    } finally {
      setIsSavingOtp(false);
    }
  };

  const handleSaveLiveStats = async () => {
    setIsSavingLiveStats(true);
    setLiveStatsSaveMsg(null);
    try {
      const res = await updateAdminLiveStatsSettings({
        mode: jobsMode === 'demo' || visitorsMode === 'demo' ? 'demo' : 'real',
        jobs_mode: jobsMode,
        visitors_mode: visitorsMode,
        demo_jobs_count: Number(demoJobsCount) || 38500,
        demo_jobs_min: Number(demoJobsMin) || 38200,
        demo_jobs_max: Number(demoJobsMax) || 38900,
        demo_jobs_use_range: demoJobsUseRange,
        demo_visitors_count: Number(demoVisitorsCount) || 142,
        demo_visitors_min: Number(demoVisitorsMin) || 120,
        demo_visitors_max: Number(demoVisitorsMax) || 250,
        demo_use_range: demoUseRange,
      });
      if (res && res.success) {
        if (res.real_preview) setRealPreview(res.real_preview);
        setLiveStatsSaveMsg({ type: 'success', text: 'Live stats bar settings successfully saved to database!' });
        setTimeout(() => setLiveStatsSaveMsg(null), 4000);
      } else {
        setLiveStatsSaveMsg({ type: 'error', text: 'Failed to save settings' });
      }
    } catch (err: any) {
      setLiveStatsSaveMsg({ type: 'error', text: err.message || 'Error saving settings' });
    } finally {
      setIsSavingLiveStats(false);
    }
  };
  // Subscriptions & Payment state
  const [subscriptions, setSubscriptions] = useState<SubscriptionItem[]>([]);
  const [isLoadingSubscriptions, setIsLoadingSubscriptions] = useState(false);
  const [razorpayKeyStatus, setRazorpayKeyStatus] = useState<{ mode: 'LIVE' | 'TEST'; keyMasked: string } | null>(null);
  const [subFilter, setSubFilter] = useState<'all' | 'captured' | 'created' | 'failed'>('all');
  const [subSearch, setSubSearch] = useState('');
  const [subPeriod, setSubPeriod] = useState<'all' | 'today' | 'week' | 'month' | 'custom'>('all');
  const [subDateFrom, setSubDateFrom] = useState('');
  const [subDateTo, setSubDateTo] = useState('');
  const [subRoleFilter, setSubRoleFilter] = useState('all');
  const [subFieldFilter, setSubFieldFilter] = useState('all');
  const [subLocationFilter, setSubLocationFilter] = useState('all');
  const [subPage, setSubPage] = useState<number>(1);
  const [subPageSize, setSubPageSize] = useState<number>(10);
  const [selectedReceipt, setSelectedReceipt] = useState<SubscriptionItem | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const subMeta = useMemo(() => {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const weekAgo = now.getTime() - 7 * 86400000;
    const monthAgo = now.getTime() - 30 * 86400000;
    const fieldsSet = new Set<string>();
    const locationsSet = new Set<string>();
    let todayPaid = 0;
    let weekPaid = 0;
    let monthPaid = 0;

    for (const s of subscriptions) {
      const f = (s.user_field || s.plan_name || '').trim();
      if (f) fieldsSet.add(f);
      const loc = [s.user_city, s.user_state].filter(Boolean).join(', ');
      if (loc) locationsSet.add(loc);
      if (s.status === 'captured' && s.created_at) {
        const ts = new Date(s.created_at).getTime();
        if (ts >= startOfToday) todayPaid++;
        if (ts >= weekAgo) weekPaid++;
        if (ts >= monthAgo) monthPaid++;
      }
    }

    return {
      todayPaid,
      weekPaid,
      monthPaid,
      fields: Array.from(fieldsSet).sort(),
      locations: Array.from(locationsSet).sort(),
    };
  }, [subscriptions]);

  const filteredSubscriptions = useMemo(() => {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const weekAgo = now.getTime() - 7 * 86400000;
    const monthAgo = now.getTime() - 30 * 86400000;
    const q = subSearch.toLowerCase().trim();

    return subscriptions.filter((s) => {
      if (subFilter !== 'all' && s.status !== subFilter) return false;
      if (subRoleFilter !== 'all' && (s.user_role || 'user') !== subRoleFilter) return false;

      const fieldVal = (s.user_field || s.plan_name || '').trim();
      if (subFieldFilter !== 'all' && fieldVal !== subFieldFilter) return false;

      const locVal = [s.user_city, s.user_state].filter(Boolean).join(', ');
      if (subLocationFilter !== 'all' && locVal !== subLocationFilter) return false;

      if (subPeriod !== 'all' && s.created_at) {
        const ts = new Date(s.created_at).getTime();
        if (subPeriod === 'today' && ts < startOfToday) return false;
        if (subPeriod === 'week' && ts < weekAgo) return false;
        if (subPeriod === 'month' && ts < monthAgo) return false;
        if (subPeriod === 'custom') {
          const dayStr = new Date(s.created_at).toISOString().slice(0, 10);
          if (subDateFrom && dayStr < subDateFrom) return false;
          if (subDateTo && dayStr > subDateTo) return false;
        }
      }

      if (q) {
        const match =
          (s.user_name && s.user_name.toLowerCase().includes(q)) ||
          (s.user_email && s.user_email.toLowerCase().includes(q)) ||
          (s.user_mobile && s.user_mobile.includes(q)) ||
          (s.plan_name && s.plan_name.toLowerCase().includes(q)) ||
          (fieldVal && fieldVal.toLowerCase().includes(q)) ||
          (locVal && locVal.toLowerCase().includes(q)) ||
          (s.razorpay_payment_id && s.razorpay_payment_id.toLowerCase().includes(q)) ||
          (s.razorpay_order_id && s.razorpay_order_id.toLowerCase().includes(q));
        if (!match) return false;
      }

      return true;
    });
  }, [subscriptions, subFilter, subSearch, subPeriod, subDateFrom, subDateTo, subRoleFilter, subFieldFilter, subLocationFilter]);
  // Auto-fetch subscriptions when tab is opened
  useEffect(() => {
    if (isAuthenticated && activeTab === 'subscriptions') {
      setIsLoadingSubscriptions(true);
      fetchAdminSubscriptions()
        .then(subs => {
          if (Array.isArray(subs)) setSubscriptions(subs);
        })
        .catch(err => console.warn('Error loading subscriptions:', err))
        .finally(() => setIsLoadingSubscriptions(false));
    }
  }, [activeTab, isAuthenticated]);


  const [freelancersEnabled, setFreelancersEnabled] = useState<boolean>(() => {
    const cached = typeof window !== 'undefined' ? localStorage.getItem('luco_freelancers_enabled') : null;
    return cached !== null ? cached === 'true' : true;
  });
  const [isSavingSettings, setIsSavingSettings] = useState(false);
  const [settingsSaveMsg, setSettingsSaveMsg] = useState<string | null>(null);
  const [users, setUsers] = useState<any[]>([]);
  const [stats, setStats] = useState<any>({
    totalCandidates: 0,
    totalRecruiters: 0,
    totalUsers: 0,
    totalAdmins: 0,
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [userPlanFilter, setUserPlanFilter] = useState<'all' | 'paid' | 'free'>('all');
  const [userVerifyFilter, setUserVerifyFilter] = useState<'all' | 'verified' | 'pending' | 'flagged'>('all');
  const [userLocationFilter, setUserLocationFilter] = useState('all');
  const [userDateFrom, setUserDateFrom] = useState('');
  const [userDateTo, setUserDateTo] = useState('');
  const [selectedUserProfile, setSelectedUserProfile] = useState<{ id: number | string; role: 'candidate' | 'recruiter'; name?: string; email?: string } | null>(null);
  const [isLoadingData, setIsLoadingData] = useState(false);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);

  // Pagination states
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(10);
  const [chartTimeRange, setChartTimeRange] = useState<'7d' | '14d'>('7d');
  const [hoveredPoint, setHoveredPoint] = useState<any | null>(null);

  // Delete modal states
  const [userToDelete, setUserToDelete] = useState<any | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Plan Management states (Freelancer and Recruiter Plans CRUD)
  const [plans, setPlans] = useState<PlanItem[]>([]);
  const [isLoadingPlans, setIsLoadingPlans] = useState<boolean>(false);
  const [planCategoryFilter, setPlanCategoryFilter] = useState<'all' | 'candidate' | 'freelancer' | 'recruiter'>('all');
  const [isPlanModalOpen, setIsPlanModalOpen] = useState<boolean>(false);
  const [editingPlan, setEditingPlan] = useState<PlanItem | null>(null);
  const [isSavingPlan, setIsSavingPlan] = useState<boolean>(false);
  const [planToDelete, setPlanToDelete] = useState<PlanItem | null>(null);
  const [isDeletingPlan, setIsDeletingPlan] = useState<boolean>(false);

  const initialPlanForm = {
    name: '',
    category: 'candidate' as 'candidate' | 'freelancer' | 'recruiter',
    price_amount: '',
    price_unit: 'one-time',
    total_uses: 5,
    cv_limit: 0,
    is_custom: false,
    is_boost_plan: false,
    country_prices: {} as Record<string, { amount: number; currency: string; symbol?: string }>,
    badge: '',
    description: '',
    why_text: '',
    featuresText: '',
    cta_text: '',
    is_popular: false,
    is_active: true,
    sort_order: 1,
  };
  const [planForm, setPlanForm] = useState(initialPlanForm);

  const loadPlans = async () => {
    setIsLoadingPlans(true);
    try {
      const res = await adminGetPlans();
      if (res?.plans) {
        setPlans(res.plans);
      }
    } catch (err: any) {
      console.error('Failed to load plans:', err);
    } finally {
      setIsLoadingPlans(false);
    }
  };

  const handleOpenAddPlan = (defaultCat: 'candidate' | 'freelancer' | 'recruiter' = 'candidate') => {
    setEditingPlan(null);
    setPlanForm({
      name: '',
      category: defaultCat,
      price_amount: defaultCat === 'candidate' ? '₹499' : (defaultCat === 'freelancer' ? '₹49' : '₹1,499'),
      price_unit: defaultCat === 'candidate' ? 'one-time' : '/month',
      total_uses: defaultCat === 'recruiter' ? 0 : 5,
      cv_limit: defaultCat === 'recruiter' ? 50 : 0,
      is_custom: false,
      is_boost_plan: false,
      country_prices: {},
      badge: '',
      description: '',
      why_text: '',
      featuresText: '',
      cta_text: '',
      is_popular: false,
      is_active: true,
      sort_order: (plans.filter(p => p.category === defaultCat).length + 1),
    });
    setIsPlanModalOpen(true);
  };

  const handleOpenEditPlan = (plan: PlanItem) => {
    setEditingPlan(plan);
    const feats = Array.isArray(plan.features) ? plan.features.join('\n') : '';
    setPlanForm({
      name: plan.name || '',
      category: (plan.category as any) || 'candidate',
      price_amount: plan.price_amount || '',
      price_unit: plan.price_unit || 'one-time',
      total_uses: plan.total_uses !== undefined ? plan.total_uses : (plan.category === 'recruiter' ? 0 : 5),
      cv_limit: Number(plan.cv_limit) || 0,
      is_custom: Boolean(plan.is_custom),
      is_boost_plan: Boolean(plan.is_boost_plan),
      country_prices: (plan.country_prices && typeof plan.country_prices === 'object') ? { ...plan.country_prices } : {},
      badge: plan.badge || '',
      description: plan.description || '',
      why_text: plan.why_text || '',
      featuresText: feats,
      cta_text: plan.cta_text || '',
      is_popular: Boolean(plan.is_popular),
      is_active: plan.is_active !== undefined ? Boolean(plan.is_active) : true,
      sort_order: Number(plan.sort_order) || 1,
    });
    setIsPlanModalOpen(true);
  };

  const handleQuickAdjustUses = async (plan: PlanItem, delta: number) => {
    const newUses = Math.max(0, (plan.total_uses ?? 5) + delta);
    try {
      await adminUpdatePlan(plan.id, { total_uses: newUses });
      setPlans(prev => prev.map(p => p.id === plan.id ? { ...p, total_uses: newUses } : p));
      showToast(`Updated "${plan.name}" uses to ${newUses}`);
    } catch (err: any) {
      showToast(`Failed to update uses: ${err.message || 'Error'}`);
    }
  };

  const handleQuickAdjustCvLimit = async (plan: PlanItem, delta: number) => {
    const newCvLimit = Math.max(0, Number(plan.cv_limit || 0) + delta);
    try {
      await adminUpdatePlan(plan.id, { cv_limit: newCvLimit });
      setPlans(prev => prev.map(p => p.id === plan.id ? { ...p, cv_limit: newCvLimit } : p));
      showToast(`Updated "${plan.name}" CV view limit to ${newCvLimit}`);
    } catch (err: any) {
      showToast(`Failed to update CV limit: ${err.message || 'Error'}`);
    }
  };

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!planForm.name.trim()) {
      showToast('Please enter a plan name.');
      return;
    }
    if (!planForm.price_amount.trim()) {
      showToast('Please enter price amount (e.g. ₹49 or ₹1,499).');
      return;
    }

    setIsSavingPlan(true);
    try {
      const featuresArray = planForm.featuresText
        .split('\n')
        .map((f) => f.trim())
        .filter(Boolean);

      const cleanedCountryPrices: Record<string, { amount: number; currency: string; symbol?: string }> = {};
      Object.entries(planForm.country_prices || {}).forEach(([code, entry]) => {
        if (entry && Number(entry.amount) >= 0 && !Number.isNaN(Number(entry.amount))) {
          cleanedCountryPrices[code] = {
            amount: Number(entry.amount),
            currency: entry.currency,
            symbol: entry.symbol,
          };
        }
      });

      const payload = {
        name: planForm.name.trim(),
        category: planForm.category,
        price_amount: planForm.price_amount.trim(),
        price_unit: planForm.price_unit.trim() || 'one-time',
        total_uses: planForm.category === 'recruiter' || planForm.is_boost_plan
          ? Math.max(0, Number(planForm.total_uses) || 0)
          : Math.max(1, Number(planForm.total_uses) || 5),
        cv_limit: Math.max(0, Number(planForm.cv_limit) || 0),
        is_custom: Boolean(planForm.is_custom),
        is_boost_plan: Boolean(planForm.is_boost_plan),
        country_prices: cleanedCountryPrices,
        badge: planForm.badge.trim(),
        description: planForm.description.trim(),
        why_text: planForm.why_text.trim(),
        features: featuresArray,
        cta_text: planForm.cta_text.trim(),
        is_popular: planForm.is_popular,
        is_active: planForm.is_active,
        sort_order: Number(planForm.sort_order) || 1,
      };

      if (editingPlan) {
        const res = await adminUpdatePlan(editingPlan.id, payload);
        showToast(res.message || 'Plan updated successfully!');
      } else {
        const res = await adminCreatePlan(payload);
        showToast(res.message || 'Plan created successfully!');
      }

      setIsPlanModalOpen(false);
      setEditingPlan(null);
      await loadPlans();
    } catch (err: any) {
      showToast(err.message || 'Failed to save plan.');
    } finally {
      setIsSavingPlan(false);
    }
  };

  const handleConfirmDeletePlan = async () => {
    if (!planToDelete) return;
    setIsDeletingPlan(true);
    try {
      await adminDeletePlan(planToDelete.id);
      showToast(`Plan "${planToDelete.name}" deleted successfully.`);
      setPlanToDelete(null);
      await loadPlans();
    } catch (err: any) {
      showToast(err.message || 'Failed to delete plan.');
    } finally {
      setIsDeletingPlan(false);
    }
  };

  const handleTogglePlanActive = async (plan: PlanItem) => {
    try {
      await adminUpdatePlan(plan.id, { is_active: !plan.is_active });
      showToast(`Plan "${plan.name}" is now ${!plan.is_active ? 'Active' : 'Hidden'}.`);
      await loadPlans();
    } catch (err: any) {
      showToast(err.message || 'Failed to update plan status.');
    }
  };

  // Career Paths Management states (Resume Check View Path options CRUD)
  const [careerPaths, setCareerPaths] = useState<CareerPathItem[]>([]);
  const [isLoadingCareerPaths, setIsLoadingCareerPaths] = useState<boolean>(false);
  const [isCareerPathModalOpen, setIsCareerPathModalOpen] = useState<boolean>(false);
  const [editingCareerPath, setEditingCareerPath] = useState<CareerPathItem | null>(null);
  const [isSavingCareerPath, setIsSavingCareerPath] = useState<boolean>(false);
  const [careerPathToDelete, setCareerPathToDelete] = useState<CareerPathItem | null>(null);
  const [isDeletingCareerPath, setIsDeletingCareerPath] = useState<boolean>(false);

  const initialCareerPathForm = {
    custom_id: '',
    title: '',
    sub: '',
    badge: 'Fast Track',
    recommended: false,
    syllabusText: '',
    kya: '',
    one_liner: '',
    lessons: 3,
    jobs: 12000,
    is_active: true,
    sort_order: 1,
  };
  const [careerPathForm, setCareerPathForm] = useState(initialCareerPathForm);

  const loadCareerPaths = async () => {
    setIsLoadingCareerPaths(true);
    try {
      const res = await adminGetCareerPaths();
      if (res?.paths) {
        setCareerPaths(res.paths);
      }
    } catch (err: any) {
      console.error('Failed to load career paths:', err);
    } finally {
      setIsLoadingCareerPaths(false);
    }
  };

  const handleOpenAddCareerPath = () => {
    setEditingCareerPath(null);
    setCareerPathForm({
      custom_id: `p${careerPaths.length + 1}`,
      title: '',
      sub: '',
      badge: 'Fast Track',
      recommended: false,
      syllabusText: '',
      kya: '',
      one_liner: '',
      lessons: 3,
      jobs: 12000,
      is_active: true,
      sort_order: careerPaths.length + 1,
    });
    setIsCareerPathModalOpen(true);
  };

  const handleOpenEditCareerPath = (path: CareerPathItem) => {
    setEditingCareerPath(path);
    const syllabusLines = Array.isArray(path.syllabus)
      ? path.syllabus.join('\n')
      : typeof path.syllabus === 'string'
      ? (() => { try { return JSON.parse(path.syllabus).join('\n'); } catch { return path.syllabus; } })()
      : '';
    setCareerPathForm({
      custom_id: path.custom_id || path.path_key || String(path.id),
      title: path.title || '',
      sub: path.sub || '',
      badge: path.badge || '',
      recommended: Boolean(path.recommended),
      syllabusText: syllabusLines,
      kya: path.kya || '',
      one_liner: path.one_liner || '',
      lessons: Number(path.lessons) || 0,
      jobs: Number(path.jobs) || 0,
      is_active: path.is_active !== undefined ? Boolean(path.is_active) : true,
      sort_order: Number(path.sort_order) || 1,
    });
    setIsCareerPathModalOpen(true);
  };

  const handleSaveCareerPath = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!careerPathForm.title.trim()) {
      showToast('Please enter a career path title.');
      return;
    }

    setIsSavingCareerPath(true);
    try {
      const syllabusArray = careerPathForm.syllabusText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);

      const payload = {
        custom_id: careerPathForm.custom_id.trim() || undefined,
        title: careerPathForm.title.trim(),
        sub: careerPathForm.sub.trim(),
        badge: careerPathForm.badge.trim(),
        recommended: careerPathForm.recommended,
        syllabus: syllabusArray,
        kya: careerPathForm.kya.trim(),
        one_liner: careerPathForm.one_liner.trim(),
        lessons: Number(careerPathForm.lessons) || 0,
        jobs: Number(careerPathForm.jobs) || 0,
        is_active: careerPathForm.is_active,
        sort_order: Number(careerPathForm.sort_order) || 1,
      };

      if (editingCareerPath) {
        const res = await adminUpdateCareerPath(editingCareerPath.id, payload);
        showToast(res.message || 'Career path updated successfully!');
      } else {
        const res = await adminCreateCareerPath(payload);
        showToast(res.message || 'Career path created successfully!');
      }

      setIsCareerPathModalOpen(false);
      setEditingCareerPath(null);
      await loadCareerPaths();
    } catch (err: any) {
      showToast(err.message || 'Failed to save career path.');
    } finally {
      setIsSavingCareerPath(false);
    }
  };

  const handleConfirmDeleteCareerPath = async () => {
    if (!careerPathToDelete) return;
    setIsDeletingCareerPath(true);
    try {
      await adminDeleteCareerPath(careerPathToDelete.id);
      showToast(`Career path "${careerPathToDelete.title}" deleted.`);
      setCareerPathToDelete(null);
      await loadCareerPaths();
    } catch (err: any) {
      showToast(err.message || 'Failed to delete career path.');
    } finally {
      setIsDeletingCareerPath(false);
    }
  };

  const handleToggleCareerPathActive = async (path: CareerPathItem) => {
    try {
      await adminUpdateCareerPath(path.id, { is_active: !path.is_active });
      showToast(`Career path "${path.title}" is now ${!path.is_active ? 'Active' : 'Hidden'}.`);
      await loadCareerPaths();
    } catch (err: any) {
      showToast(err.message || 'Failed to update path status.');
    }
  };

  // Sub-tabs under Career & Skills Intelligence: 'paths' | 'rising' | 'keywords'
  const [resumeSubTab, setResumeSubTab] = useState<'paths' | 'rising' | 'keywords'>('paths');

  // Resume Skills & JD Keywords Management states
  const [resumeSkills, setResumeSkills] = useState<ResumeSkillItem[]>([]);
  const [isLoadingResumeSkills, setIsLoadingResumeSkills] = useState<boolean>(false);
  const [isResumeSkillModalOpen, setIsResumeSkillModalOpen] = useState<boolean>(false);
  const [editingResumeSkill, setEditingResumeSkill] = useState<ResumeSkillItem | null>(null);
  const [isSavingResumeSkill, setIsSavingResumeSkill] = useState<boolean>(false);
  const [resumeSkillToDelete, setResumeSkillToDelete] = useState<ResumeSkillItem | null>(null);
  const [isDeletingResumeSkill, setIsDeletingResumeSkill] = useState<boolean>(false);

  const initialResumeSkillForm = {
    category: 'rising' as 'rising' | 'keyword',
    skill_name: '',
    trend: '+40%',
    jobs: '6,000 jobs',
    salary: '15-20 LPA',
    learn_time: '1 day',
    note: '',
    is_active: true,
    sort_order: 1,
  };
  const [resumeSkillForm, setResumeSkillForm] = useState(initialResumeSkillForm);

  const loadResumeSkills = async () => {
    setIsLoadingResumeSkills(true);
    try {
      const res = await adminGetResumeSkills();
      if (res?.skills) {
        setResumeSkills(res.skills);
      }
    } catch (err: any) {
      console.error('Failed to load resume skills:', err);
    } finally {
      setIsLoadingResumeSkills(false);
    }
  };

  const handleOpenAddResumeSkill = (category: 'rising' | 'keyword' = 'rising') => {
    setEditingResumeSkill(null);
    setResumeSkillForm({
      category,
      skill_name: '',
      trend: category === 'rising' ? '+40%' : '+50%',
      jobs: category === 'rising' ? '5,000 jobs' : '',
      salary: category === 'rising' ? '14-20 LPA' : '',
      learn_time: '1 day',
      note: '',
      is_active: true,
      sort_order: (resumeSkills.filter((s) => s.category === category).length + 1),
    });
    setIsResumeSkillModalOpen(true);
  };

  const handleOpenEditResumeSkill = (skill: ResumeSkillItem) => {
    setEditingResumeSkill(skill);
    setResumeSkillForm({
      category: skill.category as 'rising' | 'keyword',
      skill_name: skill.skill_name || '',
      trend: skill.trend || '',
      jobs: skill.jobs || '',
      salary: skill.salary || '',
      learn_time: skill.learn_time || '1 day',
      note: skill.note || '',
      is_active: skill.is_active !== undefined ? Boolean(skill.is_active) : true,
      sort_order: Number(skill.sort_order) || 1,
    });
    setIsResumeSkillModalOpen(true);
  };

  const handleSaveResumeSkill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resumeSkillForm.skill_name.trim()) {
      showToast('Please enter a skill or keyword name.');
      return;
    }

    setIsSavingResumeSkill(true);
    try {
      const payload = {
        category: resumeSkillForm.category,
        skill_name: resumeSkillForm.skill_name.trim(),
        trend: resumeSkillForm.trend.trim(),
        jobs: resumeSkillForm.jobs.trim(),
        salary: resumeSkillForm.salary.trim(),
        learn_time: resumeSkillForm.learn_time.trim(),
        note: resumeSkillForm.note.trim(),
        is_active: resumeSkillForm.is_active,
        sort_order: Number(resumeSkillForm.sort_order) || 1,
      };

      if (editingResumeSkill) {
        const res = await adminUpdateResumeSkill(editingResumeSkill.id, payload);
        showToast(res.message || 'Updated successfully!');
      } else {
        const res = await adminCreateResumeSkill(payload);
        showToast(res.message || 'Added successfully!');
      }

      setIsResumeSkillModalOpen(false);
      setEditingResumeSkill(null);
      await loadResumeSkills();
    } catch (err: any) {
      showToast(err.message || 'Failed to save skill.');
    } finally {
      setIsSavingResumeSkill(false);
    }
  };

  const handleConfirmDeleteResumeSkill = async () => {
    if (!resumeSkillToDelete) return;
    setIsDeletingResumeSkill(true);
    try {
      await adminDeleteResumeSkill(resumeSkillToDelete.id);
      showToast(`"${resumeSkillToDelete.skill_name}" deleted.`);
      setResumeSkillToDelete(null);
      await loadResumeSkills();
    } catch (err: any) {
      showToast(err.message || 'Failed to delete skill.');
    } finally {
      setIsDeletingResumeSkill(false);
    }
  };

  const handleToggleResumeSkillActive = async (skill: ResumeSkillItem) => {
    try {
      await adminUpdateResumeSkill(skill.id, { is_active: !skill.is_active });
      showToast(`"${skill.skill_name}" is now ${!skill.is_active ? 'Active' : 'Hidden'}.`);
      await loadResumeSkills();
    } catch (err: any) {
      showToast(err.message || 'Failed to update skill status.');
    }
  };

  // Toast state
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  // Check setup status on load: whether an admin already exists
  useEffect(() => {
    const checkSetup = async () => {
      try {
        const res = await adminGetStatus();
        setHasExistingAdmin(res.hasAdmin);
        if (!res.hasAdmin) {
          setAuthMode('register');
        } else {
          setAuthMode('login');
        }
      } catch (err: any) {
        console.warn('Admin status check warning:', err.message);
      } finally {
        setIsCheckingSetup(false);
      }
    };
    checkSetup();
  }, []);

  // Fetch users, stats, and plans when authenticated
  const loadDashboardData = async () => {
    if (!isAuthenticated) return;
    setIsLoadingData(true);
    try {
      const [usersRes, statsRes, plansRes, pathsRes, skillsRes, subsRes] = await Promise.all([
        adminGetUsers(),
        adminGetStats().catch(() => null),
        adminGetPlans().catch(() => null),
        adminGetCareerPaths().catch(() => null),
        adminGetResumeSkills().catch(() => null),
        fetchAdminSubscriptions().catch(() => []),
      ]);

      if (usersRes?.users) {
        setUsers(usersRes.users);
      }
      if (plansRes?.plans) {
        setPlans(plansRes.plans);
      }
      if (pathsRes?.paths) {
        setCareerPaths(pathsRes.paths);
      }
      if (Array.isArray(subsRes)) {
        setSubscriptions(subsRes);
      }
      if (skillsRes?.skills) {
        setResumeSkills(skillsRes.skills);
      }
      if (statsRes) {
        setStats(statsRes);
      } else if (usersRes?.users) {
        const candidates = usersRes.users.filter((u: any) => u.role === 'candidate').length;
        const recruiters = usersRes.users.filter((u: any) => u.role === 'recruiter').length;
        setStats({
          totalCandidates: candidates,
          totalRecruiters: recruiters,
          totalUsers: usersRes.users.length,
          totalAdmins: 1,
        });
      }
    } catch (err: any) {
      console.error('Failed to load admin data:', err);
      if (err.message?.includes('denied') || err.message?.includes('authenticated')) {
        handleLogout();
        showToast('Session expired. Please log in again.');
      }
    } finally {
      setIsLoadingData(false);
    }
  };

  useEffect(() => {
    if (isAuthenticated) {
      loadDashboardData();
    }
  }, [isAuthenticated]);

  // Auth submission (Login or First-time only Register)
  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);

    if (authMode === 'register') {
      if (!name.trim()) {
        setAuthError('Please enter your full name.');
        return;
      }
      if (password.length < 6) {
        setAuthError('Password must be at least 6 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setAuthError('Passwords do not match.');
        return;
      }
    }

    setAuthLoading(true);
    try {
      if (authMode === 'register') {
        const res = await adminRegister({
          name: name.trim(),
          email: email.trim().toLowerCase(),
          password,
        });
        setAdminUser(res.user);
        setIsAuthenticated(true);
        setHasExistingAdmin(true);
        showToast('Primary administrator account created successfully!');
      } else {
        const res = await adminLogin(email.trim().toLowerCase(), password);
        setAdminUser(res.user);
        setIsAuthenticated(true);
        showToast(`Welcome back, ${res.user?.name || 'Admin'}!`);
      }
    } catch (err: any) {
      setAuthError(err.message || 'Authentication failed. Please verify your credentials.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = () => {
    adminLogout();
    setIsAuthenticated(false);
    setAdminUser(null);
    setAuthMode('login');
    showToast('Admin logged out successfully.');
  };

  const handleRequestForgotOtp = async () => {
    setForgotLoading(true);
    setForgotStatus(null);
    try {
      const res = await adminRequestForgotOtp();
      setForgotOtpSent(true);
      setForgotStatus({ type: 'ok', text: res.message || `OTP sent to ${res.destination}` });
    } catch (err: any) {
      setForgotStatus({ type: 'err', text: err?.message || 'Failed to request reset OTP' });
    } finally {
      setForgotLoading(false);
    }
  };

  const handleVerifyForgotReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!forgotOtpCode.trim() || forgotNewPassword.length < 6) {
      setForgotStatus({ type: 'err', text: 'Enter the 6-digit OTP and a password (min 6 chars).' });
      return;
    }
    setForgotLoading(true);
    setForgotStatus(null);
    try {
      const res = await adminVerifyResetPassword({
        otp: forgotOtpCode.trim(),
        newPassword: forgotNewPassword,
        newEmail: forgotNewEmail.trim() || undefined,
      });
      setForgotOtpOpen(false);
      setForgotOtpSent(false);
      setForgotOtpCode('');
      setForgotNewPassword('');
      if (res.email) setEmail(res.email);
      showToast(res.message || 'Admin password updated! Please sign in.');
    } catch (err: any) {
      setForgotStatus({ type: 'err', text: err?.message || 'Invalid OTP or reset failed' });
    } finally {
      setForgotLoading(false);
    }
  };

  // Delete operation
  const confirmDelete = async () => {
    if (!userToDelete) return;
    setIsDeleting(true);
    try {
      await adminDeleteUser(userToDelete.role, userToDelete.id);
      setUsers((prev) => prev.filter((u) => !(u.id === userToDelete.id && u.role === userToDelete.role)));
      setStats((prev: any) => ({
        ...prev,
        totalUsers: Math.max(0, prev.totalUsers - 1),
        totalCandidates: userToDelete.role === 'candidate' ? Math.max(0, prev.totalCandidates - 1) : prev.totalCandidates,
        totalRecruiters: userToDelete.role === 'recruiter' ? Math.max(0, prev.totalRecruiters - 1) : prev.totalRecruiters,
      }));
      showToast(`${userToDelete.role === 'candidate' ? 'Candidate' : 'Recruiter'} "${userToDelete.name}" deleted successfully.`);
      setUserToDelete(null);
    } catch (err: any) {
      showToast(err.message || 'Failed to delete user.');
    } finally {
      setIsDeleting(false);
    }
  };

  const userLocations = useMemo(() => {
    const locs = new Set<string>();
    users.forEach((u) => {
      const l = [u.city, u.state].filter(Boolean).join(', ');
      if (l) locs.add(l);
    });
    return Array.from(locs).sort();
  }, [users]);

  // Filtered users list based on active tab, search query, and dynamic filters
  const filteredUsers = useMemo(() => {
    let list = users;
    if (activeTab === 'candidates') {
      list = list.filter((u) => u.role === 'candidate');
    } else if (activeTab === 'recruiters') {
      list = list.filter((u) => u.role === 'recruiter');
    }

    if (userPlanFilter === 'paid') {
      list = list.filter((u) => {
        const planStr = String(u.plan || '').toLowerCase();
        return Boolean(planStr && planStr !== 'free' && !planStr.includes('free'));
      });
    } else if (userPlanFilter === 'free') {
      list = list.filter((u) => {
        const planStr = String(u.plan || '').toLowerCase();
        return !planStr || planStr === 'free' || planStr.includes('free');
      });
    }

    if (userVerifyFilter !== 'all') {
      list = list.filter((u) => (u.verification_status || 'pending') === userVerifyFilter);
    }

    if (userLocationFilter !== 'all') {
      list = list.filter((u) => [u.city, u.state].filter(Boolean).join(', ') === userLocationFilter);
    }

    if (userDateFrom || userDateTo) {
      list = list.filter((u) => {
        if (!u.created_at) return false;
        const dStr = new Date(u.created_at).toISOString().slice(0, 10);
        if (userDateFrom && dStr < userDateFrom) return false;
        if (userDateTo && dStr > userDateTo) return false;
        return true;
      });
    }

    if (!searchQuery.trim()) return list;

    const query = searchQuery.trim().toLowerCase();
    return list.filter((u) => {
      const name = (u.name || '').toLowerCase();
      const email = (u.email || '').toLowerCase();
      const mobile = (u.mobile || '').toLowerCase();
      const title = (u.title || '').toLowerCase();
      const company = (u.company || '').toLowerCase();
      const city = (u.city || '').toLowerCase();
      const role = (u.role || '').toLowerCase();

      return (
        name.includes(query) ||
        email.includes(query) ||
        mobile.includes(query) ||
        title.includes(query) ||
        company.includes(query) ||
        city.includes(query) ||
        role.includes(query)
      );
    });
  }, [users, activeTab, searchQuery, userPlanFilter, userVerifyFilter, userLocationFilter, userDateFrom, userDateTo]);

  // Reset pagination when filter or search changes
  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, activeTab, pageSize, userPlanFilter, userVerifyFilter, userLocationFilter, userDateFrom, userDateTo]);

  // Pagination calculations
  const totalPages = Math.max(1, Math.ceil(filteredUsers.length / pageSize));
  const paginatedUsers = useMemo(() => {
    const startIndex = (currentPage - 1) * pageSize;
    return filteredUsers.slice(startIndex, startIndex + pageSize);
  }, [filteredUsers, currentPage, pageSize]);

  // Format date helper
  const formatDate = (dateStr: string) => {
    if (!dateStr) return 'N/A';
    try {
      const d = new Date(dateStr);
      return d.toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });
    } catch {
      return dateStr;
    }
  };

  // Format relative time helper for activity feed
  const formatRelativeTime = (dateStr?: string) => {
    if (!dateStr) return 'Just now';
    try {
      const diffMs = Date.now() - new Date(dateStr).getTime();
      const diffSec = Math.max(0, Math.floor(diffMs / 1000));
      if (diffSec < 60) return 'Just now';
      const diffMin = Math.floor(diffSec / 60);
      if (diffMin < 60) return `${diffMin}m ago`;
      const diffHr = Math.floor(diffMin / 60);
      if (diffHr < 24) return `${diffHr}h ago`;
      const diffDays = Math.floor(diffHr / 24);
      if (diffDays < 7) return `${diffDays}d ago`;
      return formatDate(dateStr);
    } catch {
      return 'Recently';
    }
  };

  // Dynamic Chart Data aggregated by day for the last 7 or 14 days
  const chartData = useMemo(() => {
    const dayCount = chartTimeRange === '7d' ? 7 : 14;
    const days: { label: string; dateKey: string; total: number; candidates: number; recruiters: number }[] = [];
    const now = new Date();

    for (let i = dayCount - 1; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(d.getDate() - i);
      const dateKey = d.toISOString().split('T')[0];
      const label = d.toLocaleDateString('en-IN', {
        weekday: dayCount <= 7 ? 'short' : undefined,
        day: 'numeric',
        month: 'short',
      });
      days.push({ label, dateKey, total: 0, candidates: 0, recruiters: 0 });
    }

    users.forEach((u) => {
      if (!u.created_at) return;
      try {
        const uDate = new Date(u.created_at).toISOString().split('T')[0];
        const match = days.find((d) => d.dateKey === uDate);
        if (match) {
          match.total += 1;
          if (u.role === 'candidate') match.candidates += 1;
          if (u.role === 'recruiter') match.recruiters += 1;
        }
      } catch {
        // ignore invalid dates
      }
    });

    return days;
  }, [users, chartTimeRange]);

  const maxChartValue = useMemo(() => {
    return Math.max(...chartData.map((d) => d.total), 4);
  }, [chartData]);

  // Recent 5 registered users
  const recentUsers = useMemo(() => {
    return [...users]
      .sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime())
      .slice(0, 5);
  }, [users]);

  // Real-time activity feed derived from users and admin activity
  const recentActivities = useMemo(() => {
    const list: any[] = [];
    const sorted = [...users].sort(
      (a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()
    );

    sorted.slice(0, 6).forEach((u) => {
      list.push({
        id: `user-${u.role}-${u.id}`,
        type: u.role,
        title: `${u.name || 'New user'} registered`,
        subtitle:
          u.role === 'candidate'
            ? `Joined as ${freelancersEnabled ? 'Freelancer' : 'Candidate'} (${u.title || 'Job Seeker'})`
            : `Joined as Employer (${u.company || 'Recruiter'})`,
        time: u.created_at,
        icon: u.role === 'candidate' ? UserCheck : Briefcase,
        badge: u.role === 'candidate' ? 'Candidate' : 'Recruiter',
        badgeClass: u.role === 'candidate' ? 'candidate' : 'recruiter',
      });
    });

    // Add admin session entry
    list.unshift({
      id: 'admin-live-session',
      type: 'admin',
      title: 'Admin Session Active',
      subtitle: `Authenticated as ${adminUser?.name || 'Super Admin'}`,
      time: new Date().toISOString(),
      icon: Shield,
      badge: 'Admin',
      badgeClass: 'admin',
    });

    return list.slice(0, 6);
  }, [users, adminUser]);

  // ==========================================
  // RENDER: LOGIN / FIRST-TIME REGISTER
  // ==========================================
  if (!isAuthenticated) {
    return (
      <div className="admin-portal-wrapper">
        <div className="admin-auth-screen">
          <div className="admin-auth-box">
            <div className="admin-auth-header">
              {/* Exact Unified LucoHire Brand Header */}
              <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 12 }}>
                <LucoBrand size="lg" onClick={onBackToSite} />
              </div>

              <div>
                <span className="admin-badge-pill">
                  <Shield size={11} />
                  Admin Console
                </span>
              </div>

              <h1 className="admin-auth-heading">
                {!hasExistingAdmin && authMode === 'register'
                  ? 'First-Time Admin Setup'
                  : 'Administrator Sign In'}
              </h1>
              <p className="admin-auth-subheading">
                {!hasExistingAdmin && authMode === 'register'
                  ? 'No administrator exists yet. Create the primary admin account.'
                  : 'Enter your credentials to access the LucoHire admin panel.'}
              </p>
            </div>

            {!hasExistingAdmin && !isCheckingSetup && (
              <div className="admin-notice-banner">
                <AlertTriangle size={17} style={{ flexShrink: 0, marginTop: 1 }} />
                <div>
                  <strong>First-Time Setup Mode</strong>
                  <div>Once this primary account is registered, registration is closed.</div>
                </div>
              </div>
            )}

            {authError && (
              <div className="admin-error-banner">
                <AlertTriangle size={16} style={{ flexShrink: 0 }} />
                <span>{authError}</span>
              </div>
            )}

            <form onSubmit={handleAuthSubmit}>
              {!hasExistingAdmin && authMode === 'register' && (
                <div className="admin-field-group">
                  <label className="admin-field-label">Full Name</label>
                  <div className="admin-field-control">
                    <User size={16} className="admin-field-icon" />
                    <input
                      type="text"
                      className="admin-field-input"
                      placeholder="e.g. Master Admin"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      required
                    />
                  </div>
                </div>
              )}

              <div className="admin-field-group">
                <label className="admin-field-label">Admin Email</label>
                <div className="admin-field-control">
                  <Mail size={16} className="admin-field-icon" />
                  <input
                    type="email"
                    className="admin-field-input"
                    placeholder="admin@lucohire.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div className="admin-field-group">
                <label className="admin-field-label">Password</label>
                <div className="admin-field-control">
                  <Lock size={16} className="admin-field-icon" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    className="admin-field-input"
                    placeholder="••••••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                  <button
                    type="button"
                    className="admin-eye-btn"
                    onClick={() => setShowPassword(!showPassword)}
                    tabIndex={-1}
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              {!hasExistingAdmin && authMode === 'register' && (
                <div className="admin-field-group">
                  <label className="admin-field-label">Confirm Password</label>
                  <div className="admin-field-control">
                    <Lock size={16} className="admin-field-icon" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      className="admin-field-input"
                      placeholder="••••••••••••"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      required
                    />
                  </div>
                </div>
              )}

              <button type="submit" className="admin-submit-btn" disabled={authLoading}>
                {authLoading ? (
                  <>
                    <RefreshCw size={16} className="animate-spin" />
                    Processing...
                  </>
                ) : !hasExistingAdmin && authMode === 'register' ? (
                  'Create Primary Admin'
                ) : (
                  'Sign In to Dashboard'
                )}
              </button>
            </form>

            {hasExistingAdmin && (
              <div style={{ marginTop: 12, textAlign: 'center' }}>
                <button
                  type="button"
                  onClick={() => { setForgotOtpOpen((prev) => !prev); setForgotStatus(null); }}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: '#4F46E5',
                    fontSize: 13,
                    fontWeight: 700,
                    cursor: 'pointer',
                    textDecoration: 'underline',
                  }}
                >
                  {forgotOtpOpen ? 'Hide Forgot Password' : 'Forgot Admin Password? (OTP to lucohire@gmail.com)'}
                </button>
              </div>
            )}

            {forgotOtpOpen && (
              <div style={{ marginTop: 14, padding: 14, borderRadius: 10, background: '#F8FAFC', border: '1px solid #CBD5E1', textAlign: 'left' }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: '#0F172A', marginBottom: 6, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <KeyRound size={15} color="#4F46E5" /> Admin Emergency Password Reset
                </div>
                <p style={{ fontSize: 12, color: '#475569', margin: '0 0 10px' }}>
                  OTP is dispatched exclusively to the official LucoHire recovery mailbox: <b>lucohire@gmail.com</b>.
                </p>
                {forgotStatus && (
                  <div style={{
                    padding: '8px 10px',
                    borderRadius: 6,
                    fontSize: 12,
                    fontWeight: 600,
                    marginBottom: 10,
                    background: forgotStatus.type === 'ok' ? '#ECFDF5' : '#FEF2F2',
                    color: forgotStatus.type === 'ok' ? '#065F46' : '#991B1B',
                    border: `1px solid ${forgotStatus.type === 'ok' ? '#A7F3D0' : '#FECACA'}`,
                  }}>
                    {forgotStatus.text}
                  </div>
                )}
                {!forgotOtpSent ? (
                  <button
                    type="button"
                    onClick={handleRequestForgotOtp}
                    disabled={forgotLoading}
                    style={{
                      width: '100%',
                      padding: '10px 14px',
                      borderRadius: 8,
                      border: 'none',
                      background: '#4F46E5',
                      color: '#FFFFFF',
                      fontWeight: 700,
                      fontSize: 13,
                      cursor: 'pointer',
                    }}
                  >
                    {forgotLoading ? 'Sending OTP...' : 'Send 6-Digit OTP to lucohire@gmail.com'}
                  </button>
                ) : (
                  <form onSubmit={handleVerifyForgotReset} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <input
                      type="text"
                      placeholder="Enter 6-digit OTP"
                      className="admin-field-input"
                      style={{ paddingLeft: 12 }}
                      value={forgotOtpCode}
                      onChange={(e) => setForgotOtpCode(e.target.value)}
                      required
                    />
                    <input
                      type="password"
                      placeholder="New Admin Password (min 6 chars)"
                      className="admin-field-input"
                      style={{ paddingLeft: 12 }}
                      value={forgotNewPassword}
                      onChange={(e) => setForgotNewPassword(e.target.value)}
                      required
                    />
                    <input
                      type="email"
                      placeholder="Optional: New Admin Login Email"
                      className="admin-field-input"
                      style={{ paddingLeft: 12 }}
                      value={forgotNewEmail}
                      onChange={(e) => setForgotNewEmail(e.target.value)}
                    />
                    <button
                      type="submit"
                      disabled={forgotLoading}
                      style={{
                        padding: '10px 14px',
                        borderRadius: 8,
                        border: 'none',
                        background: '#4F46E5',
                        color: '#FFFFFF',
                        fontWeight: 700,
                        fontSize: 13,
                        cursor: 'pointer',
                      }}
                    >
                      {forgotLoading ? 'Verifying & Resetting...' : 'Verify OTP & Reset Password'}
                    </button>
                  </form>
                )}
              </div>
            )}

            <button type="button" className="admin-return-link" onClick={onBackToSite}>
              <ArrowLeft size={14} />
              Return to LucoHire Website
            </button>
          </div>
        </div>

        {toastMessage && (
          <div className="admin-toast">
            <CheckCircle2 size={18} color="#16A34A" />
            <span>{toastMessage}</span>
          </div>
        )}
      </div>
    );
  }

  // ==========================================
  // RENDER: AUTHENTICATED ADMIN DASHBOARD
  // ==========================================
  const candidateCount = stats.totalCandidates || users.filter((u) => u.role === 'candidate').length;
  const recruiterCount = stats.totalRecruiters || users.filter((u) => u.role === 'recruiter').length;
  const totalUserCount = stats.totalUsers || users.length;

  const renderLiveStatsCard = () => (
    <div className="admin-card-panel" style={{ marginBottom: 24, border: '1px solid #E2E8F0', background: '#FFFFFF', borderRadius: 16, padding: '24px 26px', boxShadow: '0 4px 12px rgba(15, 23, 42, 0.04)' }}>
      <div className="admin-panel-header" style={{ marginBottom: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <div className="admin-panel-badge" style={{ background: '#ECFDF5', color: '#059669', borderColor: '#A7F3D0' }}>
            <Activity size={12} />
            TOP LIVE BAR ENGINE
          </div>
          <h2 className="admin-panel-title" style={{ fontSize: 18, margin: '4px 0 2px' }}>Live Jobs &amp; Live Visitors Display Bar</h2>
          <p className="admin-panel-subtitle" style={{ fontSize: 13, color: '#64748B' }}>
            Website ke top par dikhne wale <b>Live Jobs</b> aur <b>Live Visitors</b> ke liye alag-alag Real/Demo control (Demo number har 2 second me auto change hota hai).
          </p>
        </div>

        {/* Live Preview pill */}
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 6 }}>
          <div style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 10,
            background: '#0F172A',
            color: '#F8FAFC',
            padding: '7px 14px',
            borderRadius: 999,
            fontSize: 12,
            fontWeight: 500,
            border: '1px solid #334155'
          }}>
            <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#22C55E', boxShadow: '0 0 8px #22C55E' }} />
            <span>Top Bar Preview:</span>
            <span style={{ color: '#38BDF8', fontWeight: 700 }}>
              Live Jobs: {jobsMode === 'real' ? realPreview.jobs_formatted : (demoJobsUseRange ? `${Number(demoJobsMin).toLocaleString()}–${Number(demoJobsMax).toLocaleString()}` : Number(demoJobsCount || 0).toLocaleString())}
            </span>
            <span style={{ color: '#64748B' }}>|</span>
            <span style={{ color: '#38BDF8', fontWeight: 700 }}>
              Live Visitors: {visitorsMode === 'real' ? realPreview.visitors_formatted : (demoUseRange ? `${demoVisitorsMin}–${demoVisitorsMax}` : demoVisitorsCount)}
            </span>
          </div>
          <span style={{ fontSize: 11, color: '#64748B' }}>
            Jobs: <b style={{ color: jobsMode === 'real' ? '#16A34A' : '#4F46E5' }}>{jobsMode.toUpperCase()}</b> · Visitors: <b style={{ color: visitorsMode === 'real' ? '#16A34A' : '#4F46E5' }}>{visitorsMode.toUpperCase()}</b>
          </span>
        </div>
      </div>

      {/* Separate Demo / Real Control Cards: 1) Live Jobs, 2) Live Visitors */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16, marginBottom: 20 }}>
        {/* BOX 1: LIVE JOBS SETTING */}
        <div style={{ background: '#F8FAFC', padding: 18, borderRadius: 12, border: '1px solid #E2E8F0' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, gap: 8 }}>
            <div>
              <h3 style={{ margin: 0, fontSize: 14.5, fontWeight: 700, color: '#0F172A' }}>1. Live Jobs Setting</h3>
              <span style={{ fontSize: 11.5, color: '#64748B' }}>Real database jobs ({realPreview.jobs_formatted}) ya Demo jobs</span>
            </div>
            <span style={{
              fontSize: 10.5, fontWeight: 700, padding: '3px 8px', borderRadius: 999,
              background: jobsMode === 'real' ? '#DCFCE7' : '#E0E7FF',
              color: jobsMode === 'real' ? '#15803D' : '#4338CA'
            }}>
              {jobsMode === 'real' ? 'REAL DB' : 'DEMO (2s LIVE)'}
            </span>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 14 }}>
            <button
              type="button"
              onClick={() => setJobsMode('real')}
              style={{
                padding: '10px 12px', borderRadius: 9, cursor: 'pointer', textAlign: 'left',
                border: jobsMode === 'real' ? '2px solid #16A34A' : '1px solid #CBD5E1',
                background: jobsMode === 'real' ? '#F0FDF4' : '#FFFFFF',
              }}
            >
              <div style={{ fontWeight: 700, fontSize: 13, color: '#0F172A' }}>Real Jobs Count</div>
              <div style={{ fontSize: 11, color: '#475569' }}>DB: {realPreview.jobs_formatted} active</div>
            </button>
            <button
              type="button"
              onClick={() => setJobsMode('demo')}
              style={{
                padding: '10px 12px', borderRadius: 9, cursor: 'pointer', textAlign: 'left',
                border: jobsMode === 'demo' ? '2px solid #4F46E5' : '1px solid #CBD5E1',
                background: jobsMode === 'demo' ? '#EEF2FF' : '#FFFFFF',
              }}
            >
              <div style={{ fontWeight: 700, fontSize: 13, color: '#0F172A' }}>Demo Jobs</div>
              <div style={{ fontSize: 11, color: '#475569' }}>Changes every 2s</div>
            </button>
          </div>

          {jobsMode === 'demo' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, paddingTop: 6, borderTop: '1px dashed #CBD5E1' }}>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  onClick={() => setDemoJobsUseRange(true)}
                  style={{
                    flex: 1, padding: '7px 10px', borderRadius: 6, fontSize: 12, fontWeight: 600, cursor: 'pointer',
                    border: demoJobsUseRange ? '1.5px solid #4F46E5' : '1px solid #CBD5E1',
                    background: demoJobsUseRange ? '#EEF2FF' : '#fff',
                    color: demoJobsUseRange ? '#4338CA' : '#475569',
                  }}
                >
                  Auto Range (Min–Max)
                </button>
                <button
                  type="button"
                  onClick={() => setDemoJobsUseRange(false)}
                  style={{
                    flex: 1, padding: '7px 10px', borderRadius: 6, fontSize: 12, fontWeight: 600, cursor: 'pointer',
                    border: !demoJobsUseRange ? '1.5px solid #4F46E5' : '1px solid #CBD5E1',
                    background: !demoJobsUseRange ? '#EEF2FF' : '#fff',
                    color: !demoJobsUseRange ? '#4338CA' : '#475569',
                  }}
                >
                  Base Number (±Live)
                </button>
              </div>
              {demoJobsUseRange ? (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <div>
                    <label style={{ display: 'block', fontSize: 11.5, fontWeight: 600, color: '#1E293B', marginBottom: 4 }}>Min Jobs</label>
                    <input
                      type="number"
                      value={demoJobsMin}
                      onChange={(e) => setDemoJobsMin(e.target.value)}
                      placeholder="38200"
                      style={{ width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid #CBD5E1', fontSize: 13, background: '#fff', boxSizing: 'border-box' }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: 11.5, fontWeight: 600, color: '#1E293B', marginBottom: 4 }}>Max Jobs</label>
                    <input
                      type="number"
                      value={demoJobsMax}
                      onChange={(e) => setDemoJobsMax(e.target.value)}
                      placeholder="38900"
                      style={{ width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid #CBD5E1', fontSize: 13, background: '#fff', boxSizing: 'border-box' }}
                    />
                  </div>
                </div>
              ) : (
                <div>
                  <label style={{ display: 'block', fontSize: 11.5, fontWeight: 600, color: '#1E293B', marginBottom: 4 }}>Demo Live Jobs Base</label>
                  <input
                    type="number"
                    value={demoJobsCount}
                    onChange={(e) => setDemoJobsCount(e.target.value)}
                    placeholder="e.g. 38500"
                    style={{ width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid #CBD5E1', fontSize: 13, background: '#fff', boxSizing: 'border-box' }}
                  />
                </div>
              )}
            </div>
          )}
        </div>

        {/* BOX 2: LIVE VISITORS SETTING */}
        <div style={{ background: '#F8FAFC', padding: 18, borderRadius: 12, border: '1px solid #E2E8F0' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, gap: 8 }}>
            <div>
              <h3 style={{ margin: 0, fontSize: 14.5, fontWeight: 700, color: '#0F172A' }}>2. Live Visitors Setting</h3>
              <span style={{ fontSize: 11.5, color: '#64748B' }}>Real active visitors ({realPreview.visitors_formatted}) ya Demo visitors</span>
            </div>
            <span style={{
              fontSize: 10.5, fontWeight: 700, padding: '3px 8px', borderRadius: 999,
              background: visitorsMode === 'real' ? '#DCFCE7' : '#E0E7FF',
              color: visitorsMode === 'real' ? '#15803D' : '#4338CA'
            }}>
              {visitorsMode === 'real' ? 'REAL DB' : 'DEMO (2s LIVE)'}
            </span>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 14 }}>
            <button
              type="button"
              onClick={() => setVisitorsMode('real')}
              style={{
                padding: '10px 12px', borderRadius: 9, cursor: 'pointer', textAlign: 'left',
                border: visitorsMode === 'real' ? '2px solid #16A34A' : '1px solid #CBD5E1',
                background: visitorsMode === 'real' ? '#F0FDF4' : '#FFFFFF',
              }}
            >
              <div style={{ fontWeight: 700, fontSize: 13, color: '#0F172A' }}>Real Visitors</div>
              <div style={{ fontSize: 11, color: '#475569' }}>Live: {realPreview.visitors_formatted} active</div>
            </button>
            <button
              type="button"
              onClick={() => setVisitorsMode('demo')}
              style={{
                padding: '10px 12px', borderRadius: 9, cursor: 'pointer', textAlign: 'left',
                border: visitorsMode === 'demo' ? '2px solid #4F46E5' : '1px solid #CBD5E1',
                background: visitorsMode === 'demo' ? '#EEF2FF' : '#FFFFFF',
              }}
            >
              <div style={{ fontWeight: 700, fontSize: 13, color: '#0F172A' }}>Demo Visitors</div>
              <div style={{ fontSize: 11, color: '#475569' }}>Changes every 2s</div>
            </button>
          </div>

          {visitorsMode === 'demo' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, paddingTop: 6, borderTop: '1px dashed #CBD5E1' }}>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  onClick={() => setDemoUseRange(true)}
                  style={{
                    flex: 1, padding: '7px 10px', borderRadius: 6, fontSize: 12, fontWeight: 600, cursor: 'pointer',
                    border: demoUseRange ? '1.5px solid #4F46E5' : '1px solid #CBD5E1',
                    background: demoUseRange ? '#EEF2FF' : '#fff',
                    color: demoUseRange ? '#4338CA' : '#475569',
                  }}
                >
                  Auto Range (Min–Max)
                </button>
                <button
                  type="button"
                  onClick={() => setDemoUseRange(false)}
                  style={{
                    flex: 1, padding: '7px 10px', borderRadius: 6, fontSize: 12, fontWeight: 600, cursor: 'pointer',
                    border: !demoUseRange ? '1.5px solid #4F46E5' : '1px solid #CBD5E1',
                    background: !demoUseRange ? '#EEF2FF' : '#fff',
                    color: !demoUseRange ? '#4338CA' : '#475569',
                  }}
                >
                  Base Number (±Live)
                </button>
              </div>
              {demoUseRange ? (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <div>
                    <label style={{ display: 'block', fontSize: 11.5, fontWeight: 600, color: '#1E293B', marginBottom: 4 }}>Min Visitors</label>
                    <input
                      type="number"
                      value={demoVisitorsMin}
                      onChange={(e) => setDemoVisitorsMin(e.target.value)}
                      placeholder="120"
                      style={{ width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid #CBD5E1', fontSize: 13, background: '#fff', boxSizing: 'border-box' }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: 11.5, fontWeight: 600, color: '#1E293B', marginBottom: 4 }}>Max Visitors</label>
                    <input
                      type="number"
                      value={demoVisitorsMax}
                      onChange={(e) => setDemoVisitorsMax(e.target.value)}
                      placeholder="250"
                      style={{ width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid #CBD5E1', fontSize: 13, background: '#fff', boxSizing: 'border-box' }}
                    />
                  </div>
                </div>
              ) : (
                <div>
                  <label style={{ display: 'block', fontSize: 11.5, fontWeight: 600, color: '#1E293B', marginBottom: 4 }}>Demo Visitors Base</label>
                  <input
                    type="number"
                    value={demoVisitorsCount}
                    onChange={(e) => setDemoVisitorsCount(e.target.value)}
                    placeholder="e.g. 142"
                    style={{ width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid #CBD5E1', fontSize: 13, background: '#fff', boxSizing: 'border-box' }}
                  />
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Action & Save Section */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, paddingTop: 4 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <button
            type="button"
            onClick={handleSaveLiveStats}
            disabled={isSavingLiveStats}
            style={{
              background: 'linear-gradient(135deg, #1A52F5 0%, #4F46E5 100%)',
              color: '#fff',
              fontWeight: 700,
              fontSize: 13.5,
              padding: '10px 22px',
              borderRadius: 8,
              border: 'none',
              cursor: isSavingLiveStats ? 'not-allowed' : 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              boxShadow: '0 2px 8px rgba(79, 70, 229, 0.25)',
              transition: 'all 0.15s ease'
            }}
          >
            {isSavingLiveStats ? <RefreshCw size={15} className="spin" /> : <Check size={16} />}
            {isSavingLiveStats ? 'Saving to Database...' : 'Save Live Bar Settings'}
          </button>

          {liveStatsSaveMsg && (
            <span style={{
              fontSize: 13,
              fontWeight: 600,
              color: liveStatsSaveMsg.type === 'success' ? '#15803D' : '#DC2626',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4
            }}>
              {liveStatsSaveMsg.type === 'success' ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
              {liveStatsSaveMsg.text}
            </span>
          )}
        </div>

        <span style={{ fontSize: 11.5, color: '#64748B' }}>
          ✓ Jobs aur Visitors dono alag-alag control hote hain · Demo numbers har 2 second me live badalte hain.
        </span>
      </div>
    </div>
  );

  const renderOtpSettingsCard = () => (
    <div className="admin-card-panel" style={{ marginBottom: 24, border: '1px solid #E2E8F0', background: '#FFFFFF', borderRadius: 16, padding: '24px 26px', boxShadow: '0 4px 12px rgba(15, 23, 42, 0.04)' }}>
      <div className="admin-panel-header" style={{ marginBottom: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <div className="admin-panel-badge" style={{ background: '#EEF2FF', color: '#4F46E5', borderColor: '#C7D2FE' }}>
            <ShieldCheck size={12} />
            SIGN UP OTP ENGINE
          </div>
          <h2 className="admin-panel-title" style={{ fontSize: 18, margin: '4px 0 2px' }}>Sign Up OTP Control Settings</h2>
          <p className="admin-panel-subtitle" style={{ fontSize: 13, color: '#64748B' }}>
            Candidate aur Recruiter sign up ke liye alag-alag setting: <b>Email OTP / Mobile OTP / Mail + Mobile Both / OTP Band</b>.
          </p>
        </div>

        {/* Current status badges */}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <div style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: 8, padding: '6px 12px', fontSize: 12 }}>
            <span style={{ color: '#64748B' }}>Candidate OTP: </span>
            <b style={{ color: candidateOtpMode === 'none' ? '#DC2626' : '#2563EB' }}>
              {candidateOtpMode === 'email' ? '📧 Email OTP' : candidateOtpMode === 'mobile' ? '📱 Mobile OTP' : candidateOtpMode === 'both' ? '🔐 Mail + Mobile Both' : '🚫 OTP Band'}
            </b>
          </div>
          <div style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: 8, padding: '6px 12px', fontSize: 12 }}>
            <span style={{ color: '#64748B' }}>Recruiter OTP: </span>
            <b style={{ color: recruiterOtpMode === 'none' ? '#DC2626' : '#2563EB' }}>
              {recruiterOtpMode === 'email' ? '📧 Email OTP' : recruiterOtpMode === 'mobile' ? '📱 Mobile OTP' : recruiterOtpMode === 'both' ? '🔐 Mail + Mobile Both' : '🚫 OTP Band'}
            </b>
          </div>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16, marginBottom: 20 }}>
        {/* CANDIDATE OTP BOX */}
        <div style={{ background: '#F8FAFC', padding: 18, borderRadius: 12, border: '1px solid #E2E8F0' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
            <span style={{ fontSize: 18 }}>💼</span>
            <div>
              <h3 style={{ margin: 0, fontSize: 14, fontWeight: 700, color: '#1E293B' }}>Candidate Sign Up OTP Setting</h3>
              <span style={{ fontSize: 11.5, color: '#64748B' }}>Freelancer / job seeker registration</span>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 12 }}>
            {/* Email OTP Option */}
            <label
              onClick={() => setCandidateOtpMode('email')}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                padding: '10px 14px',
                borderRadius: 9,
                cursor: 'pointer',
                border: candidateOtpMode === 'email' ? '2px solid #4F46E5' : '1px solid #CBD5E1',
                background: candidateOtpMode === 'email' ? '#EEF2FF' : '#FFFFFF',
                transition: 'all 0.15s ease',
              }}
            >
              <input type="radio" checked={candidateOtpMode === 'email'} onChange={() => setCandidateOtpMode('email')} style={{ accentColor: '#4F46E5' }} />
              <div style={{ flex: 1 }}>
                <span style={{ fontSize: 13, fontWeight: 600, color: '#1E293B' }}>📧 Email OTP</span>
                <span style={{ display: 'block', fontSize: 11, color: '#64748B' }}>Candidate ko Email par OTP verify karna padega</span>
              </div>
            </label>

            {/* Mobile OTP Option */}
            <label
              onClick={() => setCandidateOtpMode('mobile')}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                padding: '10px 14px',
                borderRadius: 9,
                cursor: 'pointer',
                border: candidateOtpMode === 'mobile' ? '2px solid #4F46E5' : '1px solid #CBD5E1',
                background: candidateOtpMode === 'mobile' ? '#EEF2FF' : '#FFFFFF',
                transition: 'all 0.15s ease',
              }}
            >
              <input type="radio" checked={candidateOtpMode === 'mobile'} onChange={() => setCandidateOtpMode('mobile')} style={{ accentColor: '#4F46E5' }} />
              <div style={{ flex: 1 }}>
                <span style={{ fontSize: 13, fontWeight: 600, color: '#1E293B' }}>📱 Mobile OTP</span>
                <span style={{ display: 'block', fontSize: 11, color: '#64748B' }}>Candidate ko 10-digit mobile number par OTP verify karna hoga</span>
              </div>
            </label>

            {/* Both Mail & Mobile Mandatory Option */}
            <label
              onClick={() => setCandidateOtpMode('both')}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                padding: '10px 14px',
                borderRadius: 9,
                cursor: 'pointer',
                border: candidateOtpMode === 'both' ? '2px solid #4F46E5' : '1px solid #CBD5E1',
                background: candidateOtpMode === 'both' ? '#EEF2FF' : '#FFFFFF',
                transition: 'all 0.15s ease',
              }}
            >
              <input type="radio" checked={candidateOtpMode === 'both'} onChange={() => setCandidateOtpMode('both')} style={{ accentColor: '#4F46E5' }} />
              <div style={{ flex: 1 }}>
                <span style={{ fontSize: 13, fontWeight: 600, color: '#1E293B' }}>🔐 Mail &amp; Mobile OTP (Both Mandatory)</span>
                <span style={{ display: 'block', fontSize: 11, color: '#64748B' }}>Candidate ko Email aur Mobile dono par OTP verify karna compulsory hoga</span>
              </div>
            </label>

            {/* OTP Band Option */}
            <label
              onClick={() => setCandidateOtpMode('none')}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                padding: '10px 14px',
                borderRadius: 9,
                cursor: 'pointer',
                border: candidateOtpMode === 'none' ? '2px solid #DC2626' : '1px solid #CBD5E1',
                background: candidateOtpMode === 'none' ? '#FEF2F2' : '#FFFFFF',
                transition: 'all 0.15s ease',
              }}
            >
              <input type="radio" checked={candidateOtpMode === 'none'} onChange={() => setCandidateOtpMode('none')} style={{ accentColor: '#DC2626' }} />
              <div style={{ flex: 1 }}>
                <span style={{ fontSize: 13, fontWeight: 600, color: '#1E293B' }}>🚫 OTP Band (Direct Sign Up)</span>
                <span style={{ display: 'block', fontSize: 11, color: '#64748B' }}>Bina kisi OTP ke turant account ban jayega</span>
              </div>
            </label>
          </div>
        </div>

        {/* RECRUITER OTP BOX */}
        <div style={{ background: '#F8FAFC', padding: 18, borderRadius: 12, border: '1px solid #E2E8F0' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
            <span style={{ fontSize: 18 }}>🏢</span>
            <div>
              <h3 style={{ margin: 0, fontSize: 14, fontWeight: 700, color: '#1E293B' }}>Recruiter Sign Up OTP Setting</h3>
              <span style={{ fontSize: 11.5, color: '#64748B' }}>Company / employer registration</span>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 12 }}>
            {/* Email OTP Option */}
            <label
              onClick={() => setRecruiterOtpMode('email')}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                padding: '10px 14px',
                borderRadius: 9,
                cursor: 'pointer',
                border: recruiterOtpMode === 'email' ? '2px solid #4F46E5' : '1px solid #CBD5E1',
                background: recruiterOtpMode === 'email' ? '#EEF2FF' : '#FFFFFF',
                transition: 'all 0.15s ease',
              }}
            >
              <input type="radio" checked={recruiterOtpMode === 'email'} onChange={() => setRecruiterOtpMode('email')} style={{ accentColor: '#4F46E5' }} />
              <div style={{ flex: 1 }}>
                <span style={{ fontSize: 13, fontWeight: 600, color: '#1E293B' }}>📧 Work Email OTP</span>
                <span style={{ display: 'block', fontSize: 11, color: '#64748B' }}>Recruiter ko Work Email par OTP verify karna padega</span>
              </div>
            </label>

            {/* Mobile OTP Option */}
            <label
              onClick={() => setRecruiterOtpMode('mobile')}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                padding: '10px 14px',
                borderRadius: 9,
                cursor: 'pointer',
                border: recruiterOtpMode === 'mobile' ? '2px solid #4F46E5' : '1px solid #CBD5E1',
                background: recruiterOtpMode === 'mobile' ? '#EEF2FF' : '#FFFFFF',
                transition: 'all 0.15s ease',
              }}
            >
              <input type="radio" checked={recruiterOtpMode === 'mobile'} onChange={() => setRecruiterOtpMode('mobile')} style={{ accentColor: '#4F46E5' }} />
              <div style={{ flex: 1 }}>
                <span style={{ fontSize: 13, fontWeight: 600, color: '#1E293B' }}>📱 Mobile OTP</span>
                <span style={{ display: 'block', fontSize: 11, color: '#64748B' }}>Recruiter ko Mobile number par OTP verify karna hoga</span>
              </div>
            </label>

            {/* Both Mail & Mobile Mandatory Option */}
            <label
              onClick={() => setRecruiterOtpMode('both')}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                padding: '10px 14px',
                borderRadius: 9,
                cursor: 'pointer',
                border: recruiterOtpMode === 'both' ? '2px solid #4F46E5' : '1px solid #CBD5E1',
                background: recruiterOtpMode === 'both' ? '#EEF2FF' : '#FFFFFF',
                transition: 'all 0.15s ease',
              }}
            >
              <input type="radio" checked={recruiterOtpMode === 'both'} onChange={() => setRecruiterOtpMode('both')} style={{ accentColor: '#4F46E5' }} />
              <div style={{ flex: 1 }}>
                <span style={{ fontSize: 13, fontWeight: 600, color: '#1E293B' }}>🔐 Mail &amp; Mobile OTP (Both Mandatory)</span>
                <span style={{ display: 'block', fontSize: 11, color: '#64748B' }}>Recruiter ko Work Email aur Mobile dono par OTP verify karna compulsory hoga</span>
              </div>
            </label>

            {/* OTP Band Option */}
            <label
              onClick={() => setRecruiterOtpMode('none')}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                padding: '10px 14px',
                borderRadius: 9,
                cursor: 'pointer',
                border: recruiterOtpMode === 'none' ? '2px solid #DC2626' : '1px solid #CBD5E1',
                background: recruiterOtpMode === 'none' ? '#FEF2F2' : '#FFFFFF',
                transition: 'all 0.15s ease',
              }}
            >
              <input type="radio" checked={recruiterOtpMode === 'none'} onChange={() => setRecruiterOtpMode('none')} style={{ accentColor: '#DC2626' }} />
              <div style={{ flex: 1 }}>
                <span style={{ fontSize: 13, fontWeight: 600, color: '#1E293B' }}>🚫 OTP Band (Direct Sign Up)</span>
                <span style={{ display: 'block', fontSize: 11, color: '#64748B' }}>Bina kisi OTP ke turant account ban jayega</span>
              </div>
            </label>
          </div>
        </div>
      </div>

      {/* Save Button Row */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
        <button
          type="button"
          disabled={isSavingOtp}
          onClick={handleSaveOtpSettings}
          className="admin-btn admin-btn-primary"
          style={{
            background: 'linear-gradient(135deg, #4F46E5 0%, #7C3AED 100%)',
            color: '#FFFFFF',
            border: 'none',
            borderRadius: 10,
            padding: '11px 24px',
            fontWeight: 600,
            fontSize: 13.5,
            cursor: isSavingOtp ? 'wait' : 'pointer',
            boxShadow: '0 4px 14px rgba(79, 70, 229, 0.25)',
          }}
        >
          {isSavingOtp ? 'Saving Settings...' : '✓ Save OTP Settings'}
        </button>

        {otpSaveMsg && (
          <div style={{
            fontSize: 13,
            fontWeight: 600,
            color: otpSaveMsg.type === 'success' ? '#16A34A' : '#DC2626',
            background: otpSaveMsg.type === 'success' ? '#F0FDF4' : '#FEF2F2',
            padding: '8px 14px',
            borderRadius: 8,
            border: `1px solid ${otpSaveMsg.type === 'success' ? '#BBF7D0' : '#FECACA'}`
          }}>
            {otpSaveMsg.text}
          </div>
        )}

        <span style={{ fontSize: 11.5, color: '#64748B' }}>
          ✓ Saved in PostgreSQL database (<code>site_settings</code>). Naya sign up usi setting se chalega.
        </span>
      </div>
    </div>
  );

  return (
    <div className="admin-portal-wrapper">
      {/* Sidebar Navigation */}
      <aside className={`admin-sidebar ${isMobileSidebarOpen ? 'open' : ''}`}>
        <div className="admin-sidebar-header">
          <div className="admin-sidebar-brand">
            {/* Exact Unified LucoHire Brand Header */}
            <LucoBrand size="md" onClick={onBackToSite} />

            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span className="admin-sidebar-tag">
                <span className="admin-live-dot" />
                Live Admin
              </span>
              <button
                type="button"
                className="admin-sidebar-close-btn"
                onClick={() => setIsMobileSidebarOpen(false)}
                aria-label="Close menu"
                title="Close Navigation"
              >
                <X size={18} />
              </button>
            </div>
          </div>
        </div>

        <nav className="admin-sidebar-nav">
          {/* Quick Freelancers Toggle in Sidebar (Always visible on mobile & desktop) */}
          <div className="admin-sidebar-quick-switch">
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ fontSize: 13, fontWeight: 600, color: '#334155' }}>
                Freelancers
              </span>
              <span style={{
                fontSize: 10,
                fontWeight: 700,
                padding: '2px 6px',
                borderRadius: 4,
                background: freelancersEnabled ? '#DCFCE7' : '#F1F5F9',
                color: freelancersEnabled ? '#15803D' : '#64748B'
              }}>
                {freelancersEnabled ? 'ON' : 'OFF'}
              </span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={freelancersEnabled}
              onClick={async () => {
                const next = !freelancersEnabled;
                setFreelancersEnabled(next);
                await updateSiteSettings({ freelancers_enabled: next });
              }}
              style={{
                width: 36,
                height: 20,
                borderRadius: 999,
                background: freelancersEnabled ? '#4F46E5' : '#CBD5E1',
                border: 'none',
                cursor: 'pointer',
                position: 'relative',
                padding: 2,
                display: 'flex',
                alignItems: 'center',
                outline: 'none',
                transition: 'background-color 0.2s ease',
                flexShrink: 0
              }}
              title="Toggle Freelancers on Home Page"
            >
              <span
                style={{
                  width: 16,
                  height: 16,
                  borderRadius: '50%',
                  background: '#FFFFFF',
                  boxShadow: '0 1px 3px rgba(0,0,0,0.25)',
                  transform: freelancersEnabled ? 'translateX(16px)' : 'translateX(0)',
                  transition: 'transform 0.2s cubic-bezier(0.4, 0, 0.2, 1)'
                }}
              />
            </button>
          </div>

          <div className="admin-menu-section-label">Platform Navigation</div>

          <button
            type="button"
            className={`admin-nav-item ${activeTab === 'dashboard' ? 'active' : ''}`}
            onClick={() => {
              setActiveTab('dashboard');
              setIsMobileSidebarOpen(false);
            }}
          >
            <div className="admin-nav-left">
              <span className="admin-nav-icon-badge overview">
                <LayoutDashboard size={15} />
              </span>
              <span>Overview</span>
            </div>
          </button>

          <button
            type="button"
            className={`admin-nav-item ${activeTab === 'all' ? 'active' : ''}`}
            onClick={() => {
              setActiveTab('all');
              setIsMobileSidebarOpen(false);
            }}
          >
            <div className="admin-nav-left">
              <span className="admin-nav-icon-badge all">
                <Users size={15} />
              </span>
              <span>All Users</span>
            </div>
            <span className="admin-nav-count">{totalUserCount}</span>
          </button>

          <button
            type="button"
            className={`admin-nav-item ${activeTab === 'candidates' ? 'active' : ''}`}
            onClick={() => {
              setActiveTab('candidates');
              setIsMobileSidebarOpen(false);
            }}
          >
            <div className="admin-nav-left">
              <span className="admin-nav-icon-badge candidates">
                <UserCheck size={15} />
              </span>
              <span>Candidates</span>
            </div>
            <span className="admin-nav-count">{candidateCount}</span>
          </button>

          <button
            type="button"
            className={`admin-nav-item ${activeTab === 'recruiters' ? 'active' : ''}`}
            onClick={() => {
              setActiveTab('recruiters');
              setIsMobileSidebarOpen(false);
            }}
          >
            <div className="admin-nav-left">
              <span className="admin-nav-icon-badge recruiters">
                <Briefcase size={15} />
              </span>
              <span>Recruiters</span>
            </div>
            <span className="admin-nav-count">{recruiterCount}</span>
          </button>

          <div className="admin-menu-section-label" style={{ marginTop: 14 }}>Monetization</div>

          <button
            type="button"
            className={`admin-nav-item ${activeTab === 'plans' ? 'active' : ''}`}
            onClick={() => {
              setActiveTab('plans');
              setIsMobileSidebarOpen(false);
            }}
          >
            <div className="admin-nav-left">
              <span className="admin-nav-icon-badge" style={{ background: 'var(--lavender-50)', color: 'var(--violet-700)' }}>
                <Tag size={15} />
              </span>
              <span>Plans &amp; Pricing</span>
            </div>
            <span className="admin-nav-count">{plans.length}</span>
          </button>

          <button
            type="button"
            className={`admin-nav-item ${activeTab === 'subscriptions' ? 'active' : ''}`}
            onClick={() => {
              setActiveTab('subscriptions');
              setIsMobileSidebarOpen(false);
            }}
          >
            <div className="admin-nav-left">
              <span className="admin-nav-icon-badge" style={{ background: '#EFF6FF', color: '#2563EB' }}>
                <CreditCard size={15} />
              </span>
              <span>Subscriptions</span>
            </div>
            <span className="admin-nav-count" style={{ background: '#EAFBF1', color: '#16A34A', fontWeight: 700 }}>
              {subscriptions.filter(s => s.status === 'captured').length}
            </span>
          </button>

          <button
            type="button"
            className={`admin-nav-item ${activeTab === 'paths' ? 'active' : ''}`}
            onClick={() => {
              setActiveTab('paths');
              setIsMobileSidebarOpen(false);
            }}
          >
            <div className="admin-nav-left">
              <span className="admin-nav-icon-badge" style={{ background: 'var(--lavender-50)', color: 'var(--violet-700)' }}>
                <Sparkles size={15} />
              </span>
              <span>Career Paths</span>
            </div>
            <span className="admin-nav-count">{careerPaths.length}</span>
          </button>

          <div className="admin-menu-section-label" style={{ marginTop: 14 }}>Website Content</div>

          <button
            type="button"
            className={`admin-nav-item ${activeTab === 'landing' ? 'active' : ''}`}
            onClick={() => {
              setActiveTab('landing');
              setIsMobileSidebarOpen(false);
            }}
          >
            <div className="admin-nav-left">
              <span className="admin-nav-icon-badge" style={{ background: '#EEF2FF', color: '#4F46E5' }}>
                <LayoutTemplate size={15} />
              </span>
              <span>Landing Page CMS</span>
            </div>
            <span className="admin-nav-count" style={{ background: '#EEF2FF', color: '#4F46E5', fontSize: 10, fontWeight: 700 }}>EDIT</span>
          </button>

          <button
            type="button"
            className={`admin-nav-item ${activeTab === 'pages' ? 'active' : ''}`}
            onClick={() => {
              setActiveTab('pages');
              setIsMobileSidebarOpen(false);
            }}
          >
            <div className="admin-nav-left">
              <span className="admin-nav-icon-badge" style={{ background: 'var(--lavender-50)', color: 'var(--violet-700)' }}>
                <Settings size={15} />
              </span>
              <span>Footer Pages</span>
            </div>
            <span className="admin-nav-count">8</span>
          </button>

          <button
            type="button"
            className={`admin-nav-item ${activeTab === 'contact' ? 'active' : ''}`}
            onClick={() => {
              setActiveTab('contact');
              setIsMobileSidebarOpen(false);
            }}
          >
            <div className="admin-nav-left">
              <span className="admin-nav-icon-badge" style={{ background: 'var(--lavender-50)', color: 'var(--violet-700)' }}>
                <Mail size={15} />
              </span>
              <span>Contact Page</span>
            </div>
          </button>

          <div className="admin-menu-section-label" style={{ marginTop: 14 }}>Automation</div>

          <button
            type="button"
            className={`admin-nav-item ${activeTab === 'scraper' ? 'active' : ''}`}
            onClick={() => {
              setActiveTab('scraper');
              setIsMobileSidebarOpen(false);
            }}
          >
            <div className="admin-nav-left">
              <span className="admin-nav-icon-badge" style={{ background: 'var(--lavender-50)', color: 'var(--violet-700)' }}>
                <Globe size={15} />
              </span>
              <span>Job Scraper v2</span>
            </div>
            <span className="admin-nav-count" style={{ background: '#EAFBF1', color: '#16A34A', fontSize: 10, fontWeight: 700 }}>LIVE</span>
          </button>

          <button
            type="button"
            className={`admin-nav-item ${activeTab === 'portal_scraper_v2' ? 'active' : ''}`}
            onClick={() => {
              setActiveTab('portal_scraper_v2');
              setIsMobileSidebarOpen(false);
            }}
          >
            <div className="admin-nav-left">
              <span className="admin-nav-icon-badge" style={{ background: '#EEF2FF', color: '#4F46E5' }}>
                <Globe size={15} />
              </span>
              <span>2-Stage Portal Scraper</span>
            </div>
            <span className="admin-nav-count" style={{ background: '#EEF2FF', color: '#4F46E5', fontSize: 10, fontWeight: 700 }}>NEW</span>
          </button>

          <button
            type="button"
            className={`admin-nav-item ${activeTab === 'seohealth' ? 'active' : ''}`}
            onClick={() => {
              setActiveTab('seohealth');
              setIsMobileSidebarOpen(false);
            }}
          >
            <div className="admin-nav-left">
              <span className="admin-nav-icon-badge" style={{ background: '#EEF2FF', color: '#4A3AE0' }}>
                <TrendingUp size={15} />
              </span>
              <span>SEO Health</span>
            </div>
            <span className="admin-nav-count" style={{ background: '#EEF2FF', color: '#4A3AE0', fontSize: 10, fontWeight: 700 }}>6 TABS</span>
          </button>

          <button
            type="button"
            className={`admin-nav-item ${activeTab === 'growth_os' ? 'active' : ''}`}
            onClick={() => {
              setActiveTab('growth_os');
              setIsMobileSidebarOpen(false);
            }}
          >
            <div className="admin-nav-left">
              <span className="admin-nav-icon-badge" style={{ background: '#ECFDF5', color: '#047857' }}>
                <Sparkles size={15} />
              </span>
              <span>Growth OS</span>
            </div>
            <span className="admin-nav-count" style={{ background: '#ECFDF5', color: '#047857', fontSize: 10, fontWeight: 700 }}>SEO OS</span>
          </button>

          <button
            type="button"
            className={`admin-nav-item ${activeTab === 'livestats' ? 'active' : ''}`}
            onClick={() => {
              setActiveTab('livestats');
              setIsMobileSidebarOpen(false);
            }}
          >
            <div className="admin-nav-left">
              <span className="admin-nav-icon-badge" style={{ background: 'var(--lavender-50)', color: 'var(--violet-700)' }}>
                <Activity size={15} />
              </span>
              <span>Live Bar Settings</span>
            </div>
            <span className="admin-nav-count" style={{ background: liveStatsMode === 'real' ? '#EAFBF1' : '#FEF3C7', color: liveStatsMode === 'real' ? '#16A34A' : '#D97706', fontSize: 10, fontWeight: 700 }}>
              {liveStatsMode.toUpperCase()}
            </span>
          </button>

          <button
            type="button"
            className={`admin-nav-item ${activeTab === 'otpsettings' ? 'active' : ''}`}
            onClick={() => {
              setActiveTab('otpsettings');
              setIsMobileSidebarOpen(false);
            }}
          >
            <div className="admin-nav-left">
              <span className="admin-nav-icon-badge" style={{ background: '#EEF2FF', color: '#4F46E5' }}>
                <ShieldCheck size={15} />
              </span>
              <span>Sign Up OTP Settings</span>
            </div>
            <span className="admin-nav-count" style={{ background: '#EEF2FF', color: '#4F46E5', fontSize: 10, fontWeight: 700 }}>
              CONTROL
            </span>
          </button>

          <button
            type="button"
            className={`admin-nav-item ${activeTab === 'prompts' ? 'active' : ''}`}
            onClick={() => {
              setActiveTab('prompts');
              setIsMobileSidebarOpen(false);
            }}
          >
            <div className="admin-nav-left">
              <span className="admin-nav-icon-badge" style={{ background: '#EEF2FF', color: '#4F46E5' }}>
                <Terminal size={15} />
              </span>
              <span>AI Prompts</span>
            </div>
            <span className="admin-nav-count" style={{ background: '#F5F3FF', color: '#6D28D9', fontSize: 10, fontWeight: 700 }}>
              DB
            </span>
          </button>

          <button
            type="button"
            className={`admin-nav-item ${activeTab === 'security' ? 'active' : ''}`}
            onClick={() => {
              setActiveTab('security');
              setIsMobileSidebarOpen(false);
            }}
          >
            <div className="admin-nav-left">
              <span className="admin-nav-icon-badge" style={{ background: '#EEF2FF', color: '#4F46E5' }}>
                <KeyRound size={15} />
              </span>
              <span>Admin Security &amp; ID</span>
            </div>
            <span className="admin-nav-count" style={{ background: '#FEF2F2', color: '#B91C1C', fontSize: 10, fontWeight: 700 }}>
              AUTH
            </span>
          </button>
        </nav>

        {/* Sidebar Platform Live Status Mini-Card */}
        <div className="admin-sidebar-status-card">
          <div className="admin-status-card-header">
            <span className="admin-status-card-title">User Distribution</span>
            <span className="admin-status-card-badge">
              <span className="admin-live-dot" />
              100% Active
            </span>
          </div>

          <div className="admin-progress-bar-wrap" title={`Candidates: ${candidateCount}, Recruiters: ${recruiterCount}`}>
            <div
              className="admin-progress-fill-candidate"
              style={{
                width: `${totalUserCount > 0 ? (candidateCount / totalUserCount) * 100 : 50}%`
              }}
            />
            <div
              className="admin-progress-fill-recruiter"
              style={{
                width: `${totalUserCount > 0 ? (recruiterCount / totalUserCount) * 100 : 50}%`
              }}
            />
          </div>

          <div className="admin-status-stats-row">
            <div
              className="admin-status-stat-item"
              onClick={() => setActiveTab('candidates')}
              style={{ cursor: 'pointer' }}
              title="Filter Candidates"
            >
              <span className="admin-legend-dot candidate" />
              <span>{candidateCount} {freelancersEnabled ? 'Freelancers' : 'Candidates'}</span>
            </div>
            <div
              className="admin-status-stat-item"
              onClick={() => setActiveTab('recruiters')}
              style={{ cursor: 'pointer' }}
              title="Filter Recruiters"
            >
              <span className="admin-legend-dot recruiter" />
              <span>{recruiterCount} Recruiters</span>
            </div>
          </div>
        </div>

        <div className="admin-sidebar-footer">
          <div className="admin-profile-card">
            <div className="admin-avatar-wrap">
              <div className="admin-avatar">
                {(adminUser?.name || 'A')[0].toUpperCase()}
              </div>
              <span className="admin-avatar-status-dot" />
            </div>
            <div className="admin-profile-info">
              <div className="admin-profile-name">{adminUser?.name || 'Administrator'}</div>
              <div className="admin-profile-email">{adminUser?.email || 'admin@lucohire.com'}</div>
            </div>
          </div>

          <div className="admin-sidebar-actions">
            <button
              type="button"
              className="admin-footer-btn"
              onClick={onBackToSite}
              title="Return to Main Website"
            >
              <ExternalLink size={13} />
              <span>Live Site</span>
            </button>
            <button
              type="button"
              className="admin-footer-btn logout"
              onClick={handleLogout}
              title="Sign Out of Admin"
            >
              <LogOut size={13} />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Drawer Backdrop */}
      {isMobileSidebarOpen && (
        <div
          className="admin-sidebar-backdrop"
          onClick={() => setIsMobileSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Main Content Area */}
      <main className="admin-main-area">
        {/* Top Header Bar */}
        {activeTab !== 'scraper' && (
        <header className="admin-topbar">
          <div className="admin-topbar-left">
            <button
              type="button"
              className="admin-mobile-toggle"
              onClick={() => setIsMobileSidebarOpen(!isMobileSidebarOpen)}
            >
              {isMobileSidebarOpen ? <X size={20} /> : <Menu size={20} />}
            </button>
            <h1 className="admin-page-heading">
              {activeTab === 'dashboard'
                ? 'System Overview'
                : activeTab === 'candidates'
                ? 'Candidates'
                : activeTab === 'recruiters'
                ? 'Recruiters'
                : activeTab === 'plans'
                ? 'Plans & Pricing Management'
                : activeTab === 'paths'
                ? 'Career Paths Management'
                : activeTab === 'subscriptions'
                ? 'Subscriptions & Orders (Razorpay)'
                : activeTab === 'pages'
                ? 'Footer Pages'
                : activeTab === 'contact'
                ? 'Contact Page'
                : activeTab === 'livestats'
                ? 'Live Bar Settings (Live Jobs & Live Visitors)'
                : activeTab === 'otpsettings'
                ? 'Sign Up OTP Control Settings (Candidate & Recruiter)'
                : activeTab === 'prompts'
                ? 'AI Prompts Table'
                : activeTab === 'landing'
                ? 'Landing Page CMS (Live Editable)'
                : activeTab === 'security'
                ? 'Admin Credentials & Security'
                : activeTab === 'portal_scraper_v2'
                ? '2-Stage Portal Scraper (Dedicated Server)'
                : activeTab === 'seohealth'
                ? 'SEO Health & Google Indexing'
                : activeTab === 'growth_os'
                ? 'Growth OS — Keywords & Programmatic Pages'
                : 'All Registered Users'}
            </h1>
          </div>

          <div className="admin-topbar-right">
            {/* COMPACT SWITCH BOX: Freelancers Toggle */}
            <div
              className="admin-topbar-freelancer-switch"
              title="Toggle Freelancers on Home Page"
            >
              <span className="admin-switch-title">
                Freelancers
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={freelancersEnabled}
                onClick={async () => {
                  const next = !freelancersEnabled;
                  setFreelancersEnabled(next);
                  await updateSiteSettings({ freelancers_enabled: next });
                }}
                style={{
                  width: 36,
                  height: 20,
                  borderRadius: 999,
                  background: freelancersEnabled ? '#4F46E5' : '#CBD5E1',
                  border: 'none',
                  cursor: 'pointer',
                  position: 'relative',
                  padding: 2,
                  display: 'flex',
                  alignItems: 'center',
                  outline: 'none',
                  transition: 'background-color 0.2s ease',
                  flexShrink: 0
                }}
              >
                <span
                  style={{
                    width: 16,
                    height: 16,
                    borderRadius: '50%',
                    background: '#FFFFFF',
                    boxShadow: '0 1px 3px rgba(0,0,0,0.25)',
                    transform: freelancersEnabled ? 'translateX(16px)' : 'translateX(0)',
                    transition: 'transform 0.2s cubic-bezier(0.4, 0, 0.2, 1)'
                  }}
                />
              </button>
            </div>

            <button
              type="button"
              className="admin-refresh-btn"
              onClick={loadDashboardData}
              disabled={isLoadingData}
              title="Refresh Data"
            >
              <RefreshCw size={13} className={isLoadingData ? 'animate-spin' : ''} />
              <span className="admin-btn-label">{isLoadingData ? 'Refreshing...' : 'Refresh'}</span>
            </button>

            <button 
              type="button" 
              className="admin-view-site-btn" 
              onClick={onBackToSite}
              title="Return to Main Website"
            >
              <ArrowLeft size={13} />
              <span className="admin-btn-label">Back to Site</span>
            </button>
          </div>
        </header>
        )}

        {/* Body Content */}
        <div className={`admin-content-body ${activeTab === 'scraper' || activeTab === 'portal_scraper_v2' || activeTab === 'seohealth' || activeTab === 'growth_os' ? 'admin-content-body-scraper' : ''}`}>
          {/* Key Metric Stats Cards */}
          {activeTab !== 'scraper' && activeTab !== 'portal_scraper_v2' && activeTab !== 'seohealth' && activeTab !== 'growth_os' && (
          <div className="admin-stats-grid">
            <button type="button" className="admin-stat-card" style={{ cursor: 'pointer', textAlign: 'left', border: 'none' }} onClick={() => setActiveTab('all')}>
              <div className="admin-stat-icon-wrapper total">
                <Users size={22} />
              </div>
              <div className="admin-stat-info">
                <span className="admin-stat-label">Total Signups</span>
                <span className="admin-stat-value">{totalUserCount}</span>
              </div>
            </button>

            <button type="button" className="admin-stat-card" style={{ cursor: 'pointer', textAlign: 'left', border: 'none' }} onClick={() => setActiveTab('candidates')}>
              <div className="admin-stat-icon-wrapper candidates">
                <UserCheck size={22} />
              </div>
              <div className="admin-stat-info">
                <span className="admin-stat-label">Candidates</span>
                <span className="admin-stat-value">{candidateCount}</span>
              </div>
            </button>

            <button type="button" className="admin-stat-card" style={{ cursor: 'pointer', textAlign: 'left', border: 'none' }} onClick={() => setActiveTab('recruiters')}>
              <div className="admin-stat-icon-wrapper recruiters">
                <Briefcase size={22} />
              </div>
              <div className="admin-stat-info">
                <span className="admin-stat-label">Recruiters</span>
                <span className="admin-stat-value">{recruiterCount}</span>
              </div>
            </button>

            <button type="button" className="admin-stat-card" style={{ cursor: 'pointer', textAlign: 'left', border: 'none' }} onClick={() => setActiveTab('security')}>
              <div className="admin-stat-icon-wrapper admins">
                <Shield size={22} />
              </div>
              <div className="admin-stat-info">
                <span className="admin-stat-label">Admins</span>
                <span className="admin-stat-value">{stats.totalAdmins || 1}</span>
              </div>
            </button>
          </div>
          )}

          {/* ========================================================
              VIEW 1: SYSTEM OVERVIEW (GRAPH + RECENT DATA + ACTIVITY)
              ======================================================== */}
          {activeTab === 'dashboard' ? (
            <div className="admin-overview-container">
              {renderLiveStatsCard()}
              {renderOtpSettingsCard()}
              {/* Analytics & Visual Graphs Row */}
              <div className="admin-analytics-grid">
                {/* Visual Registration Trends Graph */}
                <div className="admin-card-panel admin-graph-card">
                  <div className="admin-panel-header">
                    <div>
                      <div className="admin-panel-badge">
                        <TrendingUp size={12} />
                        Analytics Growth
                      </div>
                      <h2 className="admin-panel-title">User Registration Trends</h2>
                      <p className="admin-panel-subtitle">Daily user onboarding across Candidates & Recruiters</p>
                    </div>

                    <div className="admin-chart-controls">
                      <button
                        type="button"
                        className={`admin-chart-btn ${chartTimeRange === '7d' ? 'active' : ''}`}
                        onClick={() => setChartTimeRange('7d')}
                      >
                        Last 7 Days
                      </button>
                      <button
                        type="button"
                        className={`admin-chart-btn ${chartTimeRange === '14d' ? 'active' : ''}`}
                        onClick={() => setChartTimeRange('14d')}
                      >
                        Last 14 Days
                      </button>
                    </div>
                  </div>

                  {/* SVG Line / Area Graph */}
                  <div className="admin-chart-wrapper">
                    <svg
                      viewBox="0 0 540 180"
                      className="admin-growth-svg"
                      preserveAspectRatio="none"
                      onMouseLeave={() => setHoveredPoint(null)}
                    >
                      <defs>
                        <linearGradient id="lucoAreaGradient" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#1A52F5" stopOpacity="0.35" />
                          <stop offset="60%" stopColor="#6E02E6" stopOpacity="0.12" />
                          <stop offset="100%" stopColor="#6E02E6" stopOpacity="0" />
                        </linearGradient>
                        <linearGradient id="lucoLineGradient" x1="0" y1="0" x2="1" y2="0">
                          <stop offset="0%" stopColor="#0080FF" />
                          <stop offset="50%" stopColor="#1A52F5" />
                          <stop offset="100%" stopColor="#6E02E6" />
                        </linearGradient>
                      </defs>

                      {/* Horizontal Grid lines */}
                      {[0, 1, 2, 3].map((gridIndex) => {
                        const yPos = 20 + gridIndex * 40;
                        const labelVal = Math.round(maxChartValue * (1 - gridIndex / 3));
                        return (
                          <g key={gridIndex} pointerEvents="none">
                            <line
                              x1="45"
                              y1={yPos}
                              x2="520"
                              y2={yPos}
                              stroke="#ECEAF9"
                              strokeDasharray="4 4"
                              strokeWidth="1"
                            />
                            <text
                              x="38"
                              y={yPos + 4}
                              textAnchor="end"
                              fill="#9AA0B4"
                              fontSize="10"
                              fontFamily="Space Grotesk, sans-serif"
                            >
                              {labelVal}
                            </text>
                          </g>
                        );
                      })}

                      {/* Area Fill and Stroke Paths */}
                      {chartData.length > 1 && (
                        <g pointerEvents="none">
                          {/* Shaded Area */}
                          <path
                            d={`
                              M ${45},140
                              ${chartData
                                .map((pt, idx) => {
                                  const x = 45 + (idx / (chartData.length - 1)) * 475;
                                  const y = 140 - (pt.total / maxChartValue) * 120;
                                  return `L ${x.toFixed(1)},${y.toFixed(1)}`;
                                })
                                .join(' ')}
                              L ${520},140 Z
                            `}
                            fill="url(#lucoAreaGradient)"
                          />

                          {/* Line Stroke */}
                          <path
                            d={`
                              M ${chartData
                                .map((pt, idx) => {
                                  const x = 45 + (idx / (chartData.length - 1)) * 475;
                                  const y = 140 - (pt.total / maxChartValue) * 120;
                                  return `${idx === 0 ? '' : 'L'} ${x.toFixed(1)},${y.toFixed(1)}`;
                                })
                                .join(' ')}
                            `}
                            fill="none"
                            stroke="url(#lucoLineGradient)"
                            strokeWidth="3"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </g>
                      )}

                      {/* Hover Guideline (Vertical) */}
                      {hoveredPoint && chartData.length > 1 && (() => {
                        const hoverIdx = chartData.findIndex((d) => d.dateKey === hoveredPoint.dateKey);
                        if (hoverIdx < 0) return null;
                        const hoverX = 45 + (hoverIdx / (chartData.length - 1)) * 475;
                        return (
                          <line
                            x1={hoverX}
                            y1={15}
                            x2={hoverX}
                            y2={145}
                            stroke="rgba(110, 2, 230, 0.4)"
                            strokeDasharray="3 3"
                            strokeWidth="1.5"
                            pointerEvents="none"
                          />
                        );
                      })()}

                      {/* Visible Data Point Markers & Labels (pointerEvents="none" avoids boundary flutter) */}
                      {chartData.map((pt, idx) => {
                        const x = 45 + (idx / (chartData.length - 1)) * 475;
                        const y = 140 - (pt.total / maxChartValue) * 120;
                        const isHovered = hoveredPoint?.dateKey === pt.dateKey;
                        return (
                          <g key={`marker-${pt.dateKey}`} pointerEvents="none">
                            <circle
                              cx={x}
                              cy={y}
                              r={isHovered ? 6.5 : 4}
                              fill={isHovered ? '#6E02E6' : '#FFFFFF'}
                              stroke={isHovered ? '#FFFFFF' : '#1A52F5'}
                              strokeWidth={isHovered ? 2.5 : 2}
                              className="admin-chart-dot"
                            />
                            {/* X-axis date labels */}
                            <text
                              x={x}
                              y="165"
                              textAnchor="middle"
                              fill={isHovered ? '#1C1733' : '#75708F'}
                              fontWeight={isHovered ? '700' : '500'}
                              fontSize="9.5"
                              fontFamily="Space Grotesk, sans-serif"
                            >
                              {pt.label}
                            </text>
                          </g>
                        );
                      })}

                      {/* Smooth Full-Height Column Hit Areas (no flickering) */}
                      {chartData.map((pt, idx) => {
                        const stepWidth = 475 / Math.max(1, chartData.length - 1);
                        const xCenter = 45 + idx * stepWidth;
                        const rectX = Math.max(20, xCenter - stepWidth / 2);
                        const rectWidth = stepWidth;
                        return (
                          <rect
                            key={`hit-${pt.dateKey}`}
                            x={rectX}
                            y={10}
                            width={rectWidth}
                            height={160}
                            fill="transparent"
                            style={{ cursor: 'pointer' }}
                            onMouseEnter={() => setHoveredPoint(pt)}
                          />
                        );
                      })}
                    </svg>

                    {/* Hover Tooltip Box */}
                    {hoveredPoint && (
                      <div className="admin-chart-hover-tooltip">
                        <div className="tooltip-title">{hoveredPoint.label}</div>
                        <div className="tooltip-stat">
                          <strong>{hoveredPoint.total}</strong> Total Signups
                        </div>
                        <div className="tooltip-detail">
                          <span className="dot-candidate" /> {hoveredPoint.candidates} Candidates
                          <span className="dot-recruiter" style={{ marginLeft: 8 }} /> {hoveredPoint.recruiters} Recruiters
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Graph Footer Summary */}
                  <div className="admin-chart-legend-bar">
                    <div className="admin-legend-item">
                      <span className="legend-indicator total" />
                      <span>Total Signups ({totalUserCount})</span>
                    </div>
                    <div className="admin-legend-item">
                      <span className="legend-indicator candidates" />
                      <span>Candidates ({candidateCount})</span>
                    </div>
                    <div className="admin-legend-item">
                      <span className="legend-indicator recruiters" />
                      <span>Recruiters ({recruiterCount})</span>
                    </div>
                  </div>
                </div>

                {/* Role Ratio & System Breakdown Card */}
                <div className="admin-card-panel admin-donut-card">
                  <div className="admin-panel-header">
                    <div>
                      <div className="admin-panel-badge donut">
                        <PieChart size={12} />
                        Distribution
                      </div>
                      <h2 className="admin-panel-title">Platform Composition</h2>
                      <p className="admin-panel-subtitle">Candidate vs Recruiter breakdown</p>
                    </div>
                  </div>

                  {/* Circular / Donut SVG Chart */}
                  <div className="admin-donut-wrapper">
                    <svg viewBox="0 0 120 120" className="admin-donut-svg">
                      {/* Background Track */}
                      <circle
                        cx="60"
                        cy="60"
                        r="45"
                        fill="transparent"
                        stroke="#F1EFFC"
                        strokeWidth="12"
                      />
                      {/* Candidates Arc (Green) */}
                      <circle
                        cx="60"
                        cy="60"
                        r="45"
                        fill="transparent"
                        stroke="#16A34A"
                        strokeWidth="12"
                        strokeDasharray={`${totalUserCount > 0 ? (candidateCount / totalUserCount) * 282.7 : 141.35} 282.7`}
                        strokeDashoffset="70.68"
                        strokeLinecap="round"
                      />
                      {/* Recruiters Arc (Amber) */}
                      <circle
                        cx="60"
                        cy="60"
                        r="45"
                        fill="transparent"
                        stroke="#B9791A"
                        strokeWidth="12"
                        strokeDasharray={`${totalUserCount > 0 ? (recruiterCount / totalUserCount) * 282.7 : 141.35} 282.7`}
                        strokeDashoffset={`${70.68 - (totalUserCount > 0 ? (candidateCount / totalUserCount) * 282.7 : 141.35)}`}
                        strokeLinecap="round"
                      />
                    </svg>
                    <div className="admin-donut-center-text">
                      <span className="donut-center-num">{totalUserCount}</span>
                      <span className="donut-center-label">Active Users</span>
                    </div>
                  </div>

                  {/* Distribution Metric Rows */}
                  <div className="admin-donut-breakdown-list">
                    <div
                      className="admin-donut-row"
                      onClick={() => setActiveTab('candidates')}
                      style={{ cursor: 'pointer' }}
                      title="Filter Candidates"
                    >
                      <div className="admin-donut-row-left">
                        <span className="donut-color-dot candidate" />
                        <div>
                          <div className="donut-row-name">Freelancer Candidates</div>
                          <div className="donut-row-sub">Job seekers & profiles</div>
                        </div>
                      </div>
                      <div className="admin-donut-row-right">
                        <span className="donut-row-count">{candidateCount}</span>
                        <span className="donut-row-pct">
                          {totalUserCount > 0 ? Math.round((candidateCount / totalUserCount) * 100) : 50}%
                        </span>
                      </div>
                    </div>

                    <div
                      className="admin-donut-row"
                      onClick={() => setActiveTab('recruiters')}
                      style={{ cursor: 'pointer' }}
                      title="Filter Recruiters"
                    >
                      <div className="admin-donut-row-left">
                        <span className="donut-color-dot recruiter" />
                        <div>
                          <div className="donut-row-name">Employer Recruiters</div>
                          <div className="donut-row-sub">Companies hiring talent</div>
                        </div>
                      </div>
                      <div className="admin-donut-row-right">
                        <span className="donut-row-count">{recruiterCount}</span>
                        <span className="donut-row-pct">
                          {totalUserCount > 0 ? Math.round((recruiterCount / totalUserCount) * 100) : 50}%
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Lower Row: Recent Data Table + Live Activity Feed */}
              <div className="admin-overview-bottom-grid">
                {/* RECENT DATA SECTION (Last 5 Signups) */}
                <div className="admin-card-panel admin-recent-signups-card">
                  <div className="admin-panel-header">
                    <div>
                      <div className="admin-panel-badge recent">
                        <UserPlus size={12} />
                        Recent Registrations
                      </div>
                      <h2 className="admin-panel-title">Latest Onboarded Users</h2>
                      <p className="admin-panel-subtitle">Newest profiles added to LucoHire</p>
                    </div>

                    <button
                      type="button"
                      className="admin-view-all-link"
                      onClick={() => setActiveTab('all')}
                    >
                      <span>View All ({totalUserCount})</span>
                      <ArrowRight size={13} />
                    </button>
                  </div>

                  <div className="admin-table-responsive">
                    {recentUsers.length === 0 ? (
                      <div className="admin-empty-state-compact">
                        <Users size={22} color="var(--ink-soft)" />
                        <p>No recent user registrations found.</p>
                      </div>
                    ) : (
                      <table className="admin-users-table compact">
                        <thead>
                          <tr>
                            <th>User</th>
                            <th>Role</th>
                            <th>Contact</th>
                            <th>Registered</th>
                            <th style={{ textAlign: 'center' }}>Delete</th>
                          </tr>
                        </thead>
                        <tbody>
                          {recentUsers.map((user) => {
                            const isCandidate = user.role === 'candidate';
                            return (
                              <tr key={`recent-${user.role}-${user.id}`}>
                                <td>
                                  <div className="admin-user-cell">
                                    <div className={`admin-user-avatar ${isCandidate ? 'candidate' : 'recruiter'}`}>
                                      {(user.name || 'U')[0].toUpperCase()}
                                    </div>
                                    <div>
                                      <div className="admin-user-name">{user.name || 'Unknown User'}</div>
                                      <div className="admin-user-email">{user.email}</div>
                                    </div>
                                  </div>
                                </td>
                                <td>
                                  <span className={`admin-role-badge ${isCandidate ? 'candidate' : 'recruiter'}`}>
                                    {isCandidate ? <UserCheck size={11} /> : <Briefcase size={11} />}
                                    {isCandidate ? 'Candidate' : 'Recruiter'}
                                  </span>
                                </td>
                                <td>
                                  {user.mobile ? (
                                    <span style={{ fontSize: 12, color: 'var(--ink)' }}>{user.mobile}</span>
                                  ) : (
                                    <span style={{ color: 'var(--ink-soft)' }}>—</span>
                                  )}
                                </td>
                                <td>
                                  <span className="admin-relative-time" title={user.created_at}>
                                    <Clock size={11} />
                                    {formatRelativeTime(user.created_at)}
                                  </span>
                                </td>
                                <td style={{ textAlign: 'center' }}>
                                  <button
                                    type="button"
                                    className="admin-delete-btn"
                                    title={`Delete ${user.name}`}
                                    onClick={() => setUserToDelete(user)}
                                  >
                                    <Trash2 size={13} />
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    )}
                  </div>
                </div>

                {/* RECENT ACTIVITY STREAM */}
                <div className="admin-card-panel admin-activity-card">
                  <div className="admin-panel-header">
                    <div>
                      <div className="admin-panel-badge activity">
                        <Activity size={12} />
                        Live Feed
                      </div>
                      <h2 className="admin-panel-title">Platform Activity</h2>
                      <p className="admin-panel-subtitle">Real-time system & user events</p>
                    </div>

                    <div className="admin-live-pulse-badge">
                      <span className="admin-live-dot" />
                      Live Stream
                    </div>
                  </div>

                  <div className="admin-activity-timeline">
                    {recentActivities.map((act) => {
                      const IconComponent = act.icon;
                      return (
                        <div className="admin-activity-item" key={act.id}>
                          <div className={`admin-activity-icon-wrap ${act.badgeClass}`}>
                            <IconComponent size={14} />
                          </div>
                          <div className="admin-activity-content">
                            <div className="admin-activity-top-row">
                              <span className="admin-activity-title">{act.title}</span>
                              <span className="admin-activity-time">{formatRelativeTime(act.time)}</span>
                            </div>
                            <div className="admin-activity-sub">{act.subtitle}</div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          ) : activeTab === 'livestats' ? (
            <div className="admin-overview-container">
              {renderLiveStatsCard()}
            </div>
          ) : activeTab === 'otpsettings' ? (
            <div className="admin-overview-container">
              {renderOtpSettingsCard()}
            </div>
          ) : activeTab === 'prompts' ? (
            <AdminPromptsManager />
          ) : activeTab === 'landing' ? (
            <AdminLandingContentManager />
          ) : activeTab === 'security' ? (
            <AdminSecurityManager
              adminUser={adminUser}
              onAdminUpdated={(updated) => setAdminUser(updated)}
            />
          ) : activeTab === 'pages' ? (
            <AdminPagesManager />
          ) : activeTab === 'contact' ? (
            <AdminContactManager />
          ) : activeTab === 'plans' ? (
            /* ========================================================
               VIEW: PLANS & PRICING MANAGEMENT (ADMIN CRUD)
               ======================================================== */
            <div className="admin-plans-container">
              {/* Top Action Card */}
              <div className="admin-plans-top-card">
                <div className="admin-plans-header-left">
                  <div className="admin-panel-badge" style={{ color: 'var(--violet-700)', background: 'var(--lavender-50)' }}>
                    <Tag size={12} />
                    Monetization &amp; Pricing
                  </div>
                  <h2>Plans &amp; Pricing Management</h2>
                  <p>Configure pricing, billing time periods (/forever, /month, /year), badges, and features for Freelancer and Recruiter / Client plans.</p>
                </div>

                <div className="admin-plans-actions-row">
                  {/* Category Filter Pills */}
                  <div className="admin-plan-cat-pills">
                    <button
                      type="button"
                      className={`admin-plan-cat-pill ${planCategoryFilter === 'all' ? 'active' : ''}`}
                      onClick={() => setPlanCategoryFilter('all')}
                    >
                      All Plans ({plans.length})
                    </button>
                    <button
                      type="button"
                      className={`admin-plan-cat-pill ${planCategoryFilter === 'candidate' ? 'active' : ''}`}
                      onClick={() => setPlanCategoryFilter('candidate')}
                    >
                      🎯 Candidate / Landing ({plans.filter(p => p.category === 'candidate').length})
                    </button>
                    <button
                      type="button"
                      className={`admin-plan-cat-pill ${planCategoryFilter === 'freelancer' ? 'active' : ''}`}
                      onClick={() => setPlanCategoryFilter('freelancer')}
                    >
                      Freelancer ({plans.filter(p => p.category === 'freelancer').length})
                    </button>
                    <button
                      type="button"
                      className={`admin-plan-cat-pill ${planCategoryFilter === 'recruiter' ? 'active' : ''}`}
                      onClick={() => setPlanCategoryFilter('recruiter')}
                    >
                      Recruiter / Client ({plans.filter(p => p.category === 'recruiter').length})
                    </button>
                  </div>

                  {/* Add Plan Button */}
                  <button
                    type="button"
                    className="admin-add-plan-btn"
                    onClick={() => handleOpenAddPlan(planCategoryFilter === 'all' ? 'candidate' : (planCategoryFilter as any))}
                  >
                    <Plus size={16} />
                    <span>Add New Plan</span>
                  </button>
                </div>
              </div>

              {/* Plans Cards Grid */}
              {isLoadingPlans ? (
                <div style={{ textAlign: 'center', padding: 40, color: 'var(--ink-soft)' }}>
                  <RefreshCw size={24} className="animate-spin" style={{ margin: '0 auto 10px' }} />
                  <div>Loading pricing plans...</div>
                </div>
              ) : (
                <div className="admin-plans-grid">
                  {plans
                    .filter(p => planCategoryFilter === 'all' || p.category === planCategoryFilter)
                    .map((p) => {
                      const feats = Array.isArray(p.features) ? p.features : [];
                      return (
                        <div key={p.id} className={`admin-plan-card ${p.is_popular ? 'popular' : ''}`}>
                          {p.badge && <span className="admin-plan-badge-tag">{p.badge}</span>}

                          <div className="admin-plan-header-row">
                            <span className={`admin-plan-cat-tag ${p.category === 'candidate' ? 'candidate' : (p.category === 'freelancer' ? 'freelancer' : 'recruiter')}`}
                              style={p.category === 'candidate' ? { background: '#EEF2FF', color: '#4F46E5', border: '1px solid #C7D2FE' } : undefined}
                            >
                              {p.category === 'candidate' ? '🎯 Candidate (Landing)' : (p.category === 'freelancer' ? 'Freelancer' : 'Recruiter / Client')}
                            </span>

                            <button
                              type="button"
                              className={`admin-plan-status-pill ${p.is_active ? 'active' : 'hidden'}`}
                              onClick={() => handleTogglePlanActive(p)}
                              title="Click to toggle Active / Hidden"
                            >
                              <span className="admin-live-dot" style={{ background: p.is_active ? '#16A34A' : '#9CA3AF' }} />
                              {p.is_active ? 'Active on Site' : 'Hidden'}
                            </button>
                          </div>

                          <h3 className="admin-plan-title">{p.name}</h3>

                          <div className="admin-plan-price-row">
                            <span className="admin-plan-price-amt">{p.price_amount}</span>
                            <span className="admin-plan-price-time">{p.price_unit}</span>
                          </div>

                          {/* Custom Plan / Job Boost / Country Prices Badges */}
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                            {p.is_custom && (
                              <span style={{ fontSize: 10.5, fontWeight: 700, padding: '2px 8px', borderRadius: 99, background: '#EDE9FE', color: '#5B21B6', border: '1px solid #C4B5FD' }}>
                                Custom Plan Box
                              </span>
                            )}
                            {p.is_boost_plan && (
                              <span style={{ fontSize: 10.5, fontWeight: 700, padding: '2px 8px', borderRadius: 99, background: '#FEF3C7', color: '#92400E', border: '1px solid #FDE68A' }}>
                                Job Boost Plan
                              </span>
                            )}
                            {p.country_prices && Object.keys(p.country_prices).length > 0 && (
                              <span style={{ fontSize: 10.5, fontWeight: 700, padding: '2px 8px', borderRadius: 99, background: '#ECFDF5', color: '#065F46', border: '1px solid #A7F3D0' }}>
                                🌐 {Object.keys(p.country_prices).length} Country Prices
                              </span>
                            )}
                          </div>

                          {/* Quick Uses / CV View Limit Controller on Card */}
                          {p.category === 'recruiter' ? (
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 12px', background: '#EEF2FF', borderRadius: 8, margin: '10px 0', border: '1px solid #C7D2FE' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                <span style={{ fontSize: 12.5, fontWeight: 700, color: '#312E81' }}>📄 CV View Quota:</span>
                                <span style={{ fontSize: 13.5, fontWeight: 800, color: '#4338CA' }}>{p.cv_limit ?? 0} CVs</span>
                              </div>
                              <div style={{ display: 'flex', gap: 4 }}>
                                <button
                                  type="button"
                                  style={{ width: 28, height: 26, borderRadius: 5, border: '1px solid #C7D2FE', background: '#FFFFFF', cursor: 'pointer', fontWeight: 800, fontSize: 12, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#312E81' }}
                                  onClick={(e) => { e.stopPropagation(); handleQuickAdjustCvLimit(p, -10); }}
                                  title="Decrease CV limit by 10"
                                >-10</button>
                                <button
                                  type="button"
                                  style={{ width: 28, height: 26, borderRadius: 5, border: '1px solid #C7D2FE', background: '#FFFFFF', cursor: 'pointer', fontWeight: 800, fontSize: 12, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#312E81' }}
                                  onClick={(e) => { e.stopPropagation(); handleQuickAdjustCvLimit(p, 10); }}
                                  title="Increase CV limit by 10"
                                >+10</button>
                              </div>
                            </div>
                          ) : (
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 12px', background: '#F8FAFC', borderRadius: 8, margin: '10px 0', border: '1px solid #E2E8F0' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                <span style={{ fontSize: 12.5, fontWeight: 700, color: '#334155' }}>🎯 Allowed Uses:</span>
                                <span style={{ fontSize: 13.5, fontWeight: 800, color: '#4F46E5' }}>{p.total_uses ?? 5} attempts</span>
                              </div>
                              <div style={{ display: 'flex', gap: 4 }}>
                                <button
                                  type="button"
                                  style={{ width: 26, height: 26, borderRadius: 5, border: '1px solid #CBD5E1', background: '#FFFFFF', cursor: 'pointer', fontWeight: 800, fontSize: 13, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#334155' }}
                                  onClick={(e) => { e.stopPropagation(); handleQuickAdjustUses(p, -1); }}
                                  title="Decrease uses by 1"
                                >-</button>
                                <button
                                  type="button"
                                  style={{ width: 26, height: 26, borderRadius: 5, border: '1px solid #CBD5E1', background: '#FFFFFF', cursor: 'pointer', fontWeight: 800, fontSize: 13, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#334155' }}
                                  onClick={(e) => { e.stopPropagation(); handleQuickAdjustUses(p, 1); }}
                                  title="Increase uses by 1"
                                >+</button>
                              </div>
                            </div>
                          )}

                          {p.description && (
                            <div className="admin-plan-desc">{p.description}</div>
                          )}

                          <div className="admin-plan-features-box">
                            <ul className="admin-plan-features-list">
                              {feats.slice(0, 5).map((f, i) => (
                                <li key={i} className="admin-plan-feature-item">
                                  <span className="admin-plan-feature-icon">✓</span>
                                  <span>{f}</span>
                                </li>
                              ))}
                              {feats.length > 5 && (
                                <li style={{ fontSize: 11.5, color: 'var(--ink-soft)', fontStyle: 'italic' }}>
                                  +{feats.length - 5} more features
                                </li>
                              )}
                            </ul>
                          </div>

                          {p.why_text && (
                            <div style={{ fontSize: 12, color: 'var(--ink-soft)', marginBottom: 14, fontStyle: 'italic' }}>
                              "{p.why_text.replace(/<[^>]+>/g, '')}"
                            </div>
                          )}

                          <div className="admin-plan-card-footer">
                            <span style={{ fontSize: 11, color: 'var(--ink-soft)', fontWeight: 600 }}>
                              CTA: {p.cta_text || 'Select'}
                            </span>

                            <div style={{ display: 'flex', gap: 6 }}>
                              <button
                                type="button"
                                className="admin-plan-action-btn"
                                onClick={() => handleOpenEditPlan(p)}
                                title="Edit Plan Details, Price &amp; Time"
                              >
                                <Edit2 size={13} />
                                <span>Edit</span>
                              </button>
                              <button
                                type="button"
                                className="admin-plan-action-btn delete"
                                onClick={() => setPlanToDelete(p)}
                                title="Delete Plan"
                              >
                                <Trash2 size={13} />
                                <span>Delete</span>
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                </div>
              )}
            </div>
          ) : activeTab === 'paths' ? (
            /* ========================================================
               VIEW: CAREER PATHS & RESUME SKILLS INTELLIGENCE (ADMIN CRUD)
               ======================================================== */
            <div className="admin-plans-container">
              {/* Top Action Card */}
              <div className="admin-plans-top-card">
                <div className="admin-plans-header-left">
                  <div className="admin-panel-badge" style={{ color: 'var(--violet-700)', background: 'var(--lavender-50)', borderColor: 'var(--violet-200)' }}>
                    <Sparkles size={12} />
                    Resume Journey &amp; Skills Intelligence
                  </div>
                  <h2>Career Paths &amp; Skills Intelligence</h2>
                  <p>Manage candidate career goals, trending skills on the rise, and JD match missing keywords rendered on the Resume Check page.</p>
                </div>

                <div className="admin-plans-actions-row">
                  {/* Sub-tab Switcher: Paths / Skills on the Rise / JD Missing Keywords */}
                  <div className="admin-plan-cat-pills">
                    <button
                      type="button"
                      className={`admin-plan-cat-pill ${resumeSubTab === 'paths' ? 'active' : ''}`}
                      onClick={() => setResumeSubTab('paths')}
                    >
                      Career Paths ({careerPaths.length})
                    </button>
                    <button
                      type="button"
                      className={`admin-plan-cat-pill ${resumeSubTab === 'rising' ? 'active' : ''}`}
                      onClick={() => setResumeSubTab('rising')}
                    >
                      Skills on the Rise ({resumeSkills.filter((s) => s.category === 'rising').length})
                    </button>
                    <button
                      type="button"
                      className={`admin-plan-cat-pill ${resumeSubTab === 'keywords' ? 'active' : ''}`}
                      onClick={() => setResumeSubTab('keywords')}
                    >
                      JD Missing Keywords ({resumeSkills.filter((s) => s.category === 'keyword').length})
                    </button>
                  </div>

                  {resumeSubTab === 'paths' ? (
                    <button
                      type="button"
                      className="admin-add-plan-btn"
                      onClick={handleOpenAddCareerPath}
                    >
                      <Plus size={16} />
                      <span>Add New Path</span>
                    </button>
                  ) : resumeSubTab === 'rising' ? (
                    <button
                      type="button"
                      className="admin-add-plan-btn"
                      onClick={() => handleOpenAddResumeSkill('rising')}
                    >
                      <Plus size={16} />
                      <span>Add Rising Skill</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="admin-add-plan-btn"
                      onClick={() => handleOpenAddResumeSkill('keyword')}
                    >
                      <Plus size={16} />
                      <span>Add Missing Keyword</span>
                    </button>
                  )}
                </div>
              </div>

              {resumeSubTab === 'paths' ? (
                isLoadingCareerPaths ? (
                  <div className="admin-empty-state">
                    <RefreshCw size={28} className="animate-spin" color="var(--violet-700)" />
                    <p style={{ marginTop: 12 }}>Loading career paths...</p>
                  </div>
                ) : careerPaths.length === 0 ? (
                  <div className="admin-empty-state">
                    <div className="admin-empty-icon" style={{ background: 'var(--lavender-50)', color: 'var(--violet-700)' }}>
                      <Sparkles size={26} />
                    </div>
                    <h3>No Career Paths Found</h3>
                    <p>Click "Add New Path" to create candidate career options.</p>
                  </div>
                ) : (
                  <div className="admin-plans-grid">
                    {careerPaths
                      .sort((a, b) => (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0))
                      .map((path) => {
                        const syllabusList = Array.isArray(path.syllabus)
                          ? path.syllabus
                          : typeof path.syllabus === 'string'
                          ? (() => { try { return JSON.parse(path.syllabus); } catch { return []; } })()
                          : [];

                        return (
                          <div
                            key={path.id}
                            className={`admin-plan-card ${path.recommended ? 'popular' : ''}`}
                            style={{
                              opacity: path.is_active ? 1 : 0.65,
                            }}
                          >
                            {path.badge && (
                              <div
                                className="admin-plan-badge-tag"
                                style={{ background: path.recommended ? 'var(--violet-700)' : 'var(--ink)' }}
                              >
                                {path.badge}
                              </div>
                            )}

                            <div className="admin-plan-header-row">
                              <span
                                className="admin-plan-cat-tag"
                                style={{ background: 'var(--lavender-50)', color: 'var(--violet-700)', border: '1px solid var(--violet-200)' }}
                              >
                                ID: {path.custom_id || path.path_key || String(path.id)}
                              </span>

                              <button
                                type="button"
                                className={`admin-plan-status-pill ${path.is_active ? 'active' : 'hidden'}`}
                                onClick={() => handleToggleCareerPathActive(path)}
                                title="Click to toggle Active / Hidden"
                              >
                                <span
                                  style={{
                                    width: 6,
                                    height: 6,
                                    borderRadius: '50%',
                                    background: path.is_active ? '#16A34A' : '#9CA3AF',
                                  }}
                                />
                                {path.is_active ? 'Active' : 'Hidden'}
                              </button>
                            </div>

                            <h3 className="admin-plan-title" style={{ fontSize: 18, marginBottom: 4 }}>
                              {path.title}
                            </h3>
                            {path.sub && (
                              <p style={{ fontSize: 12.5, color: 'var(--ink-soft)', margin: '0 0 10px 0' }}>
                                {path.sub}
                              </p>
                            )}

                            {path.one_liner && (
                              <div
                                style={{
                                  fontSize: 12,
                                  fontWeight: 600,
                                  color: 'var(--violet-700)',
                                  background: 'var(--lavender-50)',
                                  padding: '6px 10px',
                                  borderRadius: 8,
                                  marginBottom: 14,
                                  border: '1px solid var(--violet-200)',
                                }}
                              >
                                {path.one_liner}
                              </div>
                            )}

                            <div className="admin-plan-features-box" style={{ marginBottom: 14 }}>
                              <div className="admin-plan-features-label">
                                Syllabus Skills ({syllabusList.length}):
                              </div>
                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                                {syllabusList.map((skill: string, idx: number) => (
                                  <span
                                    key={idx}
                                    style={{
                                      fontSize: 11.5,
                                      fontWeight: 600,
                                      padding: '3px 8px',
                                      borderRadius: 6,
                                      background: '#F1F5F9',
                                      color: '#334155',
                                      border: '1px solid #E2E8F0',
                                    }}
                                  >
                                    ✓ {skill}
                                  </span>
                                ))}
                              </div>
                            </div>

                            {path.kya && (
                              <div style={{ fontSize: 11.5, color: 'var(--ink-soft)', marginBottom: 14 }}>
                                <b>Outcomes:</b> {path.kya}
                              </div>
                            )}

                            <div
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                fontSize: 12,
                                color: 'var(--ink-soft)',
                                fontWeight: 600,
                                marginBottom: 16,
                                paddingTop: 10,
                                borderTop: '1px dashed var(--line)',
                              }}
                            >
                              <span>📚 {path.lessons || 0} Lessons</span>
                              <span>💼 +{(Number(path.jobs) || 0).toLocaleString('en-IN')} Jobs</span>
                            </div>

                            <div className="admin-plan-card-footer" style={{ marginTop: 'auto' }}>
                              <span style={{ fontSize: 11, color: 'var(--ink-soft)' }}>
                                Order: #{path.sort_order || 1}
                              </span>

                              <div style={{ display: 'flex', gap: 6 }}>
                                <button
                                  type="button"
                                  className="admin-plan-action-btn"
                                  onClick={() => handleOpenEditCareerPath(path)}
                                  title="Edit Career Path"
                                >
                                  <Edit2 size={13} />
                                  <span>Edit</span>
                                </button>
                                <button
                                  type="button"
                                  className="admin-plan-action-btn delete"
                                  onClick={() => setCareerPathToDelete(path)}
                                  title="Delete Career Path"
                                >
                                  <Trash2 size={13} />
                                  <span>Delete</span>
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                  </div>
                )
              ) : resumeSubTab === 'rising' ? (
                /* VIEW: SKILLS ON THE RISE */
                isLoadingResumeSkills ? (
                  <div className="admin-empty-state">
                    <RefreshCw size={28} className="animate-spin" color="var(--violet-700)" />
                    <p style={{ marginTop: 12 }}>Loading trending skills...</p>
                  </div>
                ) : resumeSkills.filter((s) => s.category === 'rising').length === 0 ? (
                  <div className="admin-empty-state">
                    <div className="admin-empty-icon" style={{ background: 'var(--lavender-50)', color: 'var(--violet-700)' }}>
                      <TrendingUp size={26} />
                    </div>
                    <h3>No Trending Skills Found</h3>
                    <p>Click "Add Rising Skill" to introduce a new industry skill.</p>
                  </div>
                ) : (
                  <div className="admin-plans-grid">
                    {resumeSkills
                      .filter((s) => s.category === 'rising')
                      .sort((a, b) => (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0))
                      .map((item) => (
                        <div
                          key={item.id}
                          className="admin-plan-card"
                          style={{ opacity: item.is_active ? 1 : 0.65 }}
                        >
                          <div className="admin-plan-header-row">
                            <span
                              className="admin-plan-cat-tag"
                              style={{ background: 'var(--lavender-50)', color: 'var(--violet-700)', border: '1px solid var(--violet-200)' }}
                            >
                              📈 Trend: {item.trend || '+0%'}
                            </span>

                            <button
                              type="button"
                              className={`admin-plan-status-pill ${item.is_active ? 'active' : 'hidden'}`}
                              onClick={() => handleToggleResumeSkillActive(item)}
                              title="Click to toggle Active / Hidden"
                            >
                              <span
                                style={{
                                  width: 6,
                                  height: 6,
                                  borderRadius: '50%',
                                  background: item.is_active ? '#16A34A' : '#9CA3AF',
                                }}
                              />
                              {item.is_active ? 'Active' : 'Hidden'}
                            </button>
                          </div>

                          <h3 className="admin-plan-title" style={{ fontSize: 18, marginBottom: 8 }}>
                            {item.skill_name}
                          </h3>

                          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 14 }}>
                            <div style={{ fontSize: 12.5, color: 'var(--ink)' }}>
                              💼 <b>Jobs:</b> {item.jobs || 'N/A'}
                            </div>
                            <div style={{ fontSize: 12.5, color: 'var(--ink)' }}>
                              💰 <b>Salary:</b> {item.salary || 'N/A'}
                            </div>
                            <div style={{ fontSize: 12.5, color: 'var(--ink)' }}>
                              ⏱ <b>Learn Time:</b> {item.learn_time || '1 day'}
                            </div>
                          </div>

                          {item.note && (
                            <div style={{ fontSize: 12, color: 'var(--ink-soft)', fontStyle: 'italic', marginBottom: 14 }}>
                              "{item.note}"
                            </div>
                          )}

                          <div className="admin-plan-card-footer" style={{ marginTop: 'auto' }}>
                            <span style={{ fontSize: 11, color: 'var(--ink-soft)' }}>
                              Order: #{item.sort_order || 1}
                            </span>

                            <div style={{ display: 'flex', gap: 6 }}>
                              <button
                                type="button"
                                className="admin-plan-action-btn"
                                onClick={() => handleOpenEditResumeSkill(item)}
                                title="Edit Skill"
                              >
                                <Edit2 size={13} />
                                <span>Edit</span>
                              </button>
                              <button
                                type="button"
                                className="admin-plan-action-btn delete"
                                onClick={() => setResumeSkillToDelete(item)}
                                title="Delete Skill"
                              >
                                <Trash2 size={13} />
                                <span>Delete</span>
                              </button>
                            </div>
                          </div>
                        </div>
                      ))}
                  </div>
                )
              ) : (
                /* VIEW: JD MATCH MISSING KEYWORDS */
                isLoadingResumeSkills ? (
                  <div className="admin-empty-state">
                    <RefreshCw size={28} className="animate-spin" color="var(--violet-700)" />
                    <p style={{ marginTop: 12 }}>Loading keywords...</p>
                  </div>
                ) : resumeSkills.filter((s) => s.category === 'keyword').length === 0 ? (
                  <div className="admin-empty-state">
                    <div className="admin-empty-icon" style={{ background: 'var(--lavender-50)', color: 'var(--violet-700)' }}>
                      <Tag size={26} />
                    </div>
                    <h3>No Missing Keywords Found</h3>
                    <p>Click "Add Missing Keyword" to introduce resume target keywords.</p>
                  </div>
                ) : (
                  <div className="admin-plans-grid">
                    {resumeSkills
                      .filter((s) => s.category === 'keyword')
                      .sort((a, b) => (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0))
                      .map((item) => (
                        <div
                          key={item.id}
                          className="admin-plan-card"
                          style={{ opacity: item.is_active ? 1 : 0.65 }}
                        >
                          <div className="admin-plan-header-row">
                            <span
                              className="admin-plan-cat-tag"
                              style={{ background: 'var(--lavender-50)', color: 'var(--violet-700)', border: '1px solid var(--violet-200)' }}
                            >
                              🏷 Keyword
                            </span>

                            <button
                              type="button"
                              className={`admin-plan-status-pill ${item.is_active ? 'active' : 'hidden'}`}
                              onClick={() => handleToggleResumeSkillActive(item)}
                              title="Click to toggle Active / Hidden"
                            >
                              <span
                                style={{
                                  width: 6,
                                  height: 6,
                                  borderRadius: '50%',
                                  background: item.is_active ? '#16A34A' : '#9CA3AF',
                                }}
                              />
                              {item.is_active ? 'Active' : 'Hidden'}
                            </button>
                          </div>

                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '8px 0 12px' }}>
                            <span
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 6,
                                padding: '6px 14px',
                                borderRadius: 99,
                                background: 'var(--red-tint, #FBEAE8)',
                                color: 'var(--red, #C0392B)',
                                border: '1px solid rgba(192, 57, 43, 0.2)',
                                fontWeight: 700,
                                fontSize: 13,
                              }}
                            >
                              + {item.skill_name}
                            </span>
                          </div>

                          {item.note && (
                            <div style={{ fontSize: 12, color: 'var(--ink-soft)', marginBottom: 14 }}>
                              <b>Context:</b> {item.note}
                            </div>
                          )}

                          <div className="admin-plan-card-footer" style={{ marginTop: 'auto' }}>
                            <span style={{ fontSize: 11, color: 'var(--ink-soft)' }}>
                              Order: #{item.sort_order || 1}
                            </span>

                            <div style={{ display: 'flex', gap: 6 }}>
                              <button
                                type="button"
                                className="admin-plan-action-btn"
                                onClick={() => handleOpenEditResumeSkill(item)}
                                title="Edit Keyword"
                              >
                                <Edit2 size={13} />
                                <span>Edit</span>
                              </button>
                              <button
                                type="button"
                                className="admin-plan-action-btn delete"
                                onClick={() => setResumeSkillToDelete(item)}
                                title="Delete Keyword"
                              >
                                <Trash2 size={13} />
                                <span>Delete</span>
                              </button>
                            </div>
                          </div>
                        </div>
                      ))}
                  </div>
                )
              )}
            </div>
          ) : activeTab === 'subscriptions' ? (
            /* ========================================================
               VIEW: SUBSCRIPTIONS & PAYMENT TRANSACTIONS (RAZORPAY)
               ======================================================== */
            <div className="admin-plans-container" style={{ padding: '0 2px' }}>
              {razorpayKeyStatus && (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, marginBottom: 12, padding: '10px 14px', borderRadius: 12, border: `1px solid ${razorpayKeyStatus.mode === 'LIVE' ? '#86EFAC' : '#FCA5A5'}`, background: razorpayKeyStatus.mode === 'LIVE' ? '#F0FDF4' : '#FEF2F2', fontSize: 12.5 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, color: razorpayKeyStatus.mode === 'LIVE' ? '#166534' : '#991B1B' }}>
                    <span style={{ padding: '2px 8px', borderRadius: 999, background: razorpayKeyStatus.mode === 'LIVE' ? '#16A34A' : '#DC2626', color: '#FFFFFF', fontSize: 11, fontWeight: 800 }}>
                      RAZORPAY {razorpayKeyStatus.mode} KEY
                    </span>
                    <span>Active Key: <code>{razorpayKeyStatus.keyMasked}</code></span>
                  </div>
                  <span style={{ color: '#475569', fontWeight: 600 }}>
                    {razorpayKeyStatus.mode === 'LIVE'
                      ? 'LIVE production gateway active (Test payments ≤ ₹1 are excluded from live revenue)'
                      : 'TEST key active — excluded from live revenue'}
                  </span>
                </div>
              )}
              {/* Summary Stats Cards (reflect active filters) */}
              <div className="admin-stats-grid" style={{ marginBottom: 12 }}>
                <div className="admin-stat-card">
                  <div className="admin-stat-icon-wrapper candidates" style={{ background: '#EAFBF1', color: '#16A34A' }}>
                    <TrendingUp size={22} />
                  </div>
                  <div className="admin-stat-info">
                    <span className="admin-stat-label">Filtered Revenue (INR)</span>
                    <span className="admin-stat-value" style={{ color: '#16A34A' }}>
                      ₹{(filteredSubscriptions.filter(s => s.status === 'captured').reduce((acc, s) => acc + (s.amount || 0), 0) / 100).toLocaleString('en-IN')}
                    </span>
                  </div>
                </div>

                <div className="admin-stat-card">
                  <div className="admin-stat-icon-wrapper total" style={{ background: '#EFF6FF', color: '#2563EB' }}>
                    <CheckCircle2 size={22} />
                  </div>
                  <div className="admin-stat-info">
                    <span className="admin-stat-label">Paid Subscriptions</span>
                    <span className="admin-stat-value">
                      {filteredSubscriptions.filter(s => s.status === 'captured').length}
                    </span>
                  </div>
                </div>

                <div className="admin-stat-card">
                  <div className="admin-stat-icon-wrapper recruiters" style={{ background: '#FFFBEB', color: '#D97706' }}>
                    <Clock size={22} />
                  </div>
                  <div className="admin-stat-info">
                    <span className="admin-stat-label">Pending / Incomplete</span>
                    <span className="admin-stat-value">
                      {filteredSubscriptions.filter(s => s.status === 'created').length}
                    </span>
                  </div>
                </div>

                <div className="admin-stat-card">
                  <div className="admin-stat-icon-wrapper admins" style={{ background: '#F5F3FF', color: 'var(--violet-700)' }}>
                    <CreditCard size={22} />
                  </div>
                  <div className="admin-stat-info">
                    <span className="admin-stat-label">Matched Orders</span>
                    <span className="admin-stat-value">
                      {filteredSubscriptions.length}
                    </span>
                  </div>
                </div>
              </div>

              {/* Day / Week / Month Quick Breakdown Strip */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 14, padding: '10px 14px', background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: 12, fontSize: 12.5 }}>
                <span style={{ fontWeight: 700, color: '#334155' }}>Paid Sales Breakdown:</span>
                <button type="button" onClick={() => { setSubPeriod('today'); setSubPage(1); }} style={{ padding: '4px 10px', borderRadius: 999, border: subPeriod === 'today' ? '1.5px solid #4F46E5' : '1px solid #CBD5E1', background: subPeriod === 'today' ? '#EEF2FF' : '#fff', color: '#1E293B', fontWeight: 600, cursor: 'pointer' }}>
                  Today (Day): <b>{subMeta.todayPaid}</b>
                </button>
                <button type="button" onClick={() => { setSubPeriod('week'); setSubPage(1); }} style={{ padding: '4px 10px', borderRadius: 999, border: subPeriod === 'week' ? '1.5px solid #4F46E5' : '1px solid #CBD5E1', background: subPeriod === 'week' ? '#EEF2FF' : '#fff', color: '#1E293B', fontWeight: 600, cursor: 'pointer' }}>
                  This Week (7d): <b>{subMeta.weekPaid}</b>
                </button>
                <button type="button" onClick={() => { setSubPeriod('month'); setSubPage(1); }} style={{ padding: '4px 10px', borderRadius: 999, border: subPeriod === 'month' ? '1.5px solid #4F46E5' : '1px solid #CBD5E1', background: subPeriod === 'month' ? '#EEF2FF' : '#fff', color: '#1E293B', fontWeight: 600, cursor: 'pointer' }}>
                  This Month (30d): <b>{subMeta.monthPaid}</b>
                </button>
                <button type="button" onClick={() => { setSubPeriod('all'); setSubDateFrom(''); setSubDateTo(''); setSubPage(1); }} style={{ padding: '4px 10px', borderRadius: 999, border: subPeriod === 'all' ? '1.5px solid #4F46E5' : '1px solid #CBD5E1', background: subPeriod === 'all' ? '#EEF2FF' : '#fff', color: '#1E293B', fontWeight: 600, cursor: 'pointer' }}>
                  All Time: <b>{subscriptions.filter(s => s.status === 'captured').length}</b>
                </button>
              </div>

              {/* Transactions Table Container */}
              <div className="admin-table-container">
                {/* Toolbar */}
                <div className="admin-table-toolbar" style={{ flexWrap: 'wrap', gap: 10 }}>
                  <div className="admin-search-box">
                    <Search size={14} className="admin-search-icon" />
                    <input
                      type="text"
                      className="admin-search-input"
                      placeholder="Search by name, email, phone, field, location, pay_id..."
                      value={subSearch}
                      onChange={(e) => {
                        setSubSearch(e.target.value);
                        setSubPage(1);
                      }}
                    />
                  </div>

                  <div className="admin-filter-tabs">
                    <button
                      type="button"
                      className={`admin-tab-btn ${subFilter === 'all' ? 'active' : ''}`}
                      onClick={() => {
                        setSubFilter('all');
                        setSubPage(1);
                      }}
                    >
                      All ({subscriptions.length})
                    </button>
                    <button
                      type="button"
                      className={`admin-tab-btn ${subFilter === 'captured' ? 'active' : ''}`}
                      onClick={() => {
                        setSubFilter('captured');
                        setSubPage(1);
                      }}
                    >
                      Paid ({subscriptions.filter(s => s.status === 'captured').length})
                    </button>
                    <button
                      type="button"
                      className={`admin-tab-btn ${subFilter === 'created' ? 'active' : ''}`}
                      onClick={() => {
                        setSubFilter('created');
                        setSubPage(1);
                      }}
                    >
                      Pending ({subscriptions.filter(s => s.status === 'created').length})
                    </button>
                    <button
                      type="button"
                      className={`admin-tab-btn ${subFilter === 'failed' ? 'active' : ''}`}
                      onClick={() => {
                        setSubFilter('failed');
                        setSubPage(1);
                      }}
                    >
                      Failed ({subscriptions.filter(s => s.status === 'failed').length})
                    </button>
                  </div>

                  <button
                    type="button"
                    className="admin-add-plan-btn"
                    style={{ background: '#FFFFFF', color: '#1C1733', border: '1px solid #ECEAF9', boxShadow: 'none' }}
                    onClick={() => {
                      if (filteredSubscriptions.length === 0) return;
                      const headers = ['ID', 'Customer Name', 'Email', 'Mobile', 'Role', 'Field', 'Location', 'Plan Name', 'Amount (INR)', 'Status', 'Razorpay Payment ID', 'Razorpay Order ID', 'Receipt', 'Date'];
                      const rows = filteredSubscriptions.map(s => [
                        s.id,
                        `"${(s.user_name || '').replace(/"/g, '""')}"`,
                        s.user_email || '',
                        s.user_mobile || '',
                        s.user_role || '',
                        `"${(s.user_field || '').replace(/"/g, '""')}"`,
                        `"${[s.user_city, s.user_state].filter(Boolean).join(', ').replace(/"/g, '""')}"`,
                        `"${(s.plan_name || '').replace(/"/g, '""')}"`,
                        (s.amount / 100).toFixed(2),
                        s.status,
                        s.razorpay_payment_id || '',
                        s.razorpay_order_id || '',
                        s.receipt || '',
                        s.created_at ? new Date(s.created_at).toLocaleString() : ''
                      ]);
                      const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
                      const link = document.createElement('a');
                      link.setAttribute('href', encodeURI(csvContent));
                      link.setAttribute('download', `lucohire_subscriptions_${Date.now()}.csv`);
                      document.body.appendChild(link);
                      link.click();
                      document.body.removeChild(link);
                    }}
                    title="Export filtered subscriptions list to CSV"
                  >
                    <Download size={14} />
                    <span>Export CSV ({filteredSubscriptions.length})</span>
                  </button>
                </div>

                {/* Dynamic Field, Location, Role & Date Range Filters */}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, padding: '10px 16px', background: '#FAF9FE', borderBottom: '1px solid #ECEAF9', alignItems: 'center' }}>
                  <select
                    value={subRoleFilter}
                    onChange={(e) => { setSubRoleFilter(e.target.value); setSubPage(1); }}
                    style={{ padding: '7px 10px', borderRadius: 8, border: '1px solid #CBD5E1', fontSize: 12.5, background: '#fff' }}
                  >
                    <option value="all">All Roles</option>
                    <option value="candidate">Candidates</option>
                    <option value="recruiter">Recruiters</option>
                    <option value="user">Guest / Other</option>
                  </select>

                  <select
                    value={subFieldFilter}
                    onChange={(e) => { setSubFieldFilter(e.target.value); setSubPage(1); }}
                    style={{ padding: '7px 10px', borderRadius: 8, border: '1px solid #CBD5E1', fontSize: 12.5, background: '#fff', maxWidth: 200 }}
                  >
                    <option value="all">All Fields / Plans</option>
                    {subMeta.fields.map((f) => (
                      <option key={f} value={f}>{f}</option>
                    ))}
                  </select>

                  <select
                    value={subLocationFilter}
                    onChange={(e) => { setSubLocationFilter(e.target.value); setSubPage(1); }}
                    style={{ padding: '7px 10px', borderRadius: 8, border: '1px solid #CBD5E1', fontSize: 12.5, background: '#fff', maxWidth: 200 }}
                  >
                    <option value="all">All Locations</option>
                    {subMeta.locations.map((loc) => (
                      <option key={loc} value={loc}>{loc}</option>
                    ))}
                  </select>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#475569' }}>
                    <span>From:</span>
                    <input
                      type="date"
                      value={subDateFrom}
                      onChange={(e) => { setSubDateFrom(e.target.value); setSubPeriod('custom'); setSubPage(1); }}
                      style={{ padding: '6px 8px', borderRadius: 8, border: '1px solid #CBD5E1', fontSize: 12, background: '#fff' }}
                    />
                    <span>To:</span>
                    <input
                      type="date"
                      value={subDateTo}
                      onChange={(e) => { setSubDateTo(e.target.value); setSubPeriod('custom'); setSubPage(1); }}
                      style={{ padding: '6px 8px', borderRadius: 8, border: '1px solid #CBD5E1', fontSize: 12, background: '#fff' }}
                    />
                  </div>

                  {(subFilter !== 'all' || subPeriod !== 'all' || subRoleFilter !== 'all' || subFieldFilter !== 'all' || subLocationFilter !== 'all' || subSearch) && (
                    <button
                      type="button"
                      onClick={() => {
                        setSubFilter('all');
                        setSubPeriod('all');
                        setSubDateFrom('');
                        setSubDateTo('');
                        setSubRoleFilter('all');
                        setSubFieldFilter('all');
                        setSubLocationFilter('all');
                        setSubSearch('');
                        setSubPage(1);
                      }}
                      style={{ padding: '6px 12px', borderRadius: 8, border: '1px solid #FCA5A5', background: '#FEF2F2', color: '#DC2626', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}
                    >
                      Reset Filters
                    </button>
                  )}
                </div>

                {/* Subscriptions Table */}
                {(() => {
                  const filtered = filteredSubscriptions;

                  if (filtered.length === 0) {
                    return (
                      <div className="admin-empty-state">
                        <div className="admin-empty-icon" style={{ background: '#EFF6FF', color: '#2563EB' }}>
                          <CreditCard size={26} />
                        </div>
                        <h3>No Subscriptions or Transactions Found</h3>
                        <p>{subSearch || subPeriod !== 'all' || subRoleFilter !== 'all' || subFieldFilter !== 'all' || subLocationFilter !== 'all' ? 'No payments match your active filter criteria.' : 'When users purchase plans via Razorpay, their orders and payment receipts will appear here in real-time.'}</p>
                      </div>
                    );
                  }

                  const totalSubPages = Math.ceil(filtered.length / subPageSize) || 1;
                  const currentSubPage = Math.min(subPage, totalSubPages);
                  const paginatedSubs = filtered.slice((currentSubPage - 1) * subPageSize, currentSubPage * subPageSize);

                  return (
                    <>
                      <div className="admin-table-responsive">
                        <table className="admin-users-table" style={{ minWidth: 850 }}>
                          <thead>
                            <tr>
                              <th>Customer & Role</th>
                              <th>Contact Info</th>
                              <th>Plan Purchased</th>
                              <th>Amount</th>
                              <th>Razorpay Payment ID</th>
                              <th>Order ID</th>
                              <th>Status</th>
                              <th>Date & Time</th>
                              <th style={{ textAlign: 'center' }}>Receipt</th>
                            </tr>
                          </thead>
                          <tbody>
                            {paginatedSubs.map((sub) => {
                            const isPaid = sub.status === 'captured';
                            const isCreated = sub.status === 'created';
                            return (
                              <tr key={sub.id}>
                                {/* Customer & Role */}
                                <td>
                                  <div className="admin-user-cell">
                                    <div className={`admin-user-avatar ${sub.user_role === 'recruiter' ? 'recruiter' : 'candidate'}`}>
                                      {(sub.user_name || 'U').charAt(0).toUpperCase()}
                                    </div>
                                    <div>
                                      <div style={{ fontWeight: 700, color: '#1C1733' }}>
                                        {sub.user_name || 'Customer'}
                                      </div>
                                      <span
                                        style={{
                                          fontSize: 10.5,
                                          fontWeight: 700,
                                          padding: '1px 6px',
                                          borderRadius: 4,
                                          background: sub.user_role === 'recruiter' ? '#EFF6FF' : '#F0FDF4',
                                          color: sub.user_role === 'recruiter' ? '#1D4ED8' : '#15803D',
                                          display: 'inline-block',
                                          marginTop: 2,
                                        }}
                                      >
                                        {sub.user_role === 'recruiter' ? 'Recruiter' : 'Candidate'}
                                      </span>
                                    </div>
                                  </div>
                                </td>

                                {/* Contact Info */}
                                <td>
                                  <div style={{ fontSize: 13, color: '#1C1733' }}>
                                    {sub.user_email ? (
                                      <a href={`mailto:${sub.user_email}`} style={{ color: 'var(--violet-700)', textDecoration: 'none' }}>
                                        {sub.user_email}
                                      </a>
                                    ) : (
                                      <span style={{ color: '#9AA0B4' }}>—</span>
                                    )}
                                  </div>
                                  {sub.user_mobile && (
                                    <div style={{ fontSize: 11.5, color: '#75708F', marginTop: 2 }}>
                                      📞 {sub.user_mobile}
                                    </div>
                                  )}
                                </td>

                                {/* Plan Name */}
                                <td>
                                  <span
                                    style={{
                                      display: 'inline-block',
                                      fontWeight: 700,
                                      fontSize: 12.5,
                                      color: '#1C1733',
                                      background: '#F8FAFC',
                                      padding: '3px 8px',
                                      borderRadius: 6,
                                      border: '1px solid #E2E8F0',
                                    }}
                                  >
                                    {sub.plan_name || 'LucoHire Plan'}
                                  </span>
                                </td>

                                {/* Amount */}
                                <td>
                                  <div style={{ fontWeight: 800, fontSize: 14, color: isPaid ? '#16A34A' : '#1C1733' }}>
                                    ₹{((sub.amount || 0) / 100).toLocaleString('en-IN')}
                                  </div>
                                  <span style={{ fontSize: 10.5, color: '#9AA0B4', textTransform: 'uppercase' }}>
                                    {sub.currency || 'INR'}
                                  </span>
                                </td>

                                {/* Razorpay Payment ID */}
                                <td>
                                  {sub.razorpay_payment_id ? (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        navigator.clipboard.writeText(sub.razorpay_payment_id || '');
                                        setCopiedId(sub.razorpay_payment_id);
                                        setTimeout(() => setCopiedId(null), 1500);
                                      }}
                                      style={{
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        gap: 5,
                                        fontFamily: 'monospace',
                                        fontSize: 11.5,
                                        padding: '3px 8px',
                                        borderRadius: 6,
                                        background: '#F1F5F9',
                                        border: '1px solid #CBD5E1',
                                        color: '#334155',
                                        cursor: 'pointer',
                                      }}
                                      title="Click to copy payment ID"
                                    >
                                      {copiedId === sub.razorpay_payment_id ? '✓ Copied' : sub.razorpay_payment_id}
                                    </button>
                                  ) : (
                                    <span style={{ fontSize: 11.5, color: '#9AA0B4', fontStyle: 'italic' }}>Pending checkout</span>
                                  )}
                                </td>

                                {/* Razorpay Order ID */}
                                <td>
                                  <span style={{ fontFamily: 'monospace', fontSize: 11.5, color: '#64748B' }}>
                                    {sub.razorpay_order_id || '—'}
                                  </span>
                                </td>

                                {/* Status */}
                                <td>
                                  <span
                                    style={{
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: 5,
                                      fontSize: 11,
                                      fontWeight: 700,
                                      padding: '3px 8px',
                                      borderRadius: 999,
                                      background: isPaid ? '#DCFCE7' : isCreated ? '#FEF3C7' : '#FEE2E2',
                                      color: isPaid ? '#15803D' : isCreated ? '#B45309' : '#B91C1C',
                                    }}
                                  >
                                    <span
                                      style={{
                                        width: 6,
                                        height: 6,
                                        borderRadius: '50%',
                                        background: isPaid ? '#16A34A' : isCreated ? '#D97706' : '#DC2626',
                                      }}
                                    />
                                    {isPaid ? 'Paid' : isCreated ? 'Pending' : 'Failed'}
                                  </span>
                                </td>

                                {/* Date */}
                                <td>
                                  <span className="admin-date-badge">
                                    <Calendar size={11} color="var(--ink-soft)" />
                                    {sub.created_at ? new Date(sub.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—'}
                                  </span>
                                </td>

                                {/* Action: View Receipt */}
                                <td style={{ textAlign: 'center' }}>
                                  <button
                                    type="button"
                                    onClick={() => setSelectedReceipt(sub)}
                                    style={{
                                      padding: '4px 10px',
                                      borderRadius: 6,
                                      background: 'var(--lavender-50)',
                                      color: 'var(--violet-700)',
                                      border: '1px solid var(--violet-200)',
                                      fontSize: 11.5,
                                      fontWeight: 700,
                                      cursor: 'pointer',
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: 4,
                                    }}
                                    title="View full transaction receipt & payment details"
                                  >
                                    <Receipt size={12} />
                                    <span>Receipt</span>
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    {/* PAGINATION TOOLBAR FOR SUBSCRIPTIONS */}
                    {filtered.length > 0 && (
                      <div className="admin-pagination-toolbar">
                        <div className="admin-pagination-info">
                          Showing {(currentSubPage - 1) * subPageSize + 1} to{' '}
                          {Math.min(currentSubPage * subPageSize, filtered.length)} of {filtered.length} transactions
                        </div>

                        <div className="admin-pagination-controls">
                          {/* Rows per page selector */}
                          <div className="admin-rows-selector">
                            <span>Rows per page:</span>
                            <select
                              value={subPageSize}
                              onChange={(e) => {
                                setSubPageSize(Number(e.target.value));
                                setSubPage(1);
                              }}
                              className="admin-pagesize-select"
                            >
                              <option value={5}>5</option>
                              <option value={10}>10</option>
                              <option value={25}>25</option>
                              <option value={50}>50</option>
                            </select>
                          </div>

                          {/* Prev Page */}
                          <button
                            type="button"
                            className="admin-page-nav-btn"
                            disabled={currentSubPage === 1}
                            onClick={() => setSubPage((p) => Math.max(1, p - 1))}
                            title="Previous Page"
                          >
                            <ChevronLeft size={15} />
                          </button>

                          {/* Page Numbers */}
                          <div className="admin-page-numbers">
                            {Array.from({ length: totalSubPages }, (_, i) => i + 1).map((num) => (
                              <button
                                key={num}
                                type="button"
                                className={`admin-page-num-btn ${currentSubPage === num ? 'active' : ''}`}
                                onClick={() => setSubPage(num)}
                              >
                                {num}
                              </button>
                            ))}
                          </div>

                          {/* Next Page */}
                          <button
                            type="button"
                            className="admin-page-nav-btn"
                            disabled={currentSubPage === totalSubPages}
                            onClick={() => setSubPage((p) => Math.min(totalSubPages, p + 1))}
                            title="Next Page"
                          >
                            <ChevronRight size={15} />
                          </button>
                        </div>
                      </div>
                    )}
                  </>
                );
                })()}
              </div>

              {/* Transaction Receipt Modal */}
              {selectedReceipt && (
                <div className="admin-modal-backdrop" onClick={() => setSelectedReceipt(null)}>
                  <div
                    className="admin-modal-card"
                    style={{ maxWidth: 480, padding: 24, borderRadius: 18 }}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid #ECEAF9', paddingBottom: 14, marginBottom: 16 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <div style={{ width: 38, height: 38, borderRadius: 10, background: '#EAFBF1', color: '#16A34A', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                          <Receipt size={20} />
                        </div>
                        <div>
                          <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: '#1C1733' }}>Razorpay Payment Receipt</h3>
                          <span style={{ fontSize: 11, color: '#75708F' }}>Transaction #{selectedReceipt.id} · Verified Checkout</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedReceipt(null)}
                        style={{ background: 'none', border: 'none', color: '#75708F', cursor: 'pointer', padding: 4 }}
                      >
                        <X size={18} />
                      </button>
                    </div>

                    <div style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: 12, padding: 14, marginBottom: 16 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                        <span style={{ fontSize: 12, color: '#64748B', fontWeight: 600 }}>Plan Purchased:</span>
                        <span style={{ fontSize: 13, fontWeight: 700, color: '#0F172A' }}>{selectedReceipt.plan_name}</span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                        <span style={{ fontSize: 12, color: '#64748B', fontWeight: 600 }}>Total Paid:</span>
                        <span style={{ fontSize: 18, fontWeight: 800, color: selectedReceipt.status === 'captured' ? '#16A34A' : '#0F172A' }}>
                          ₹{((selectedReceipt.amount || 0) / 100).toLocaleString('en-IN')} {selectedReceipt.currency || 'INR'}
                        </span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span style={{ fontSize: 12, color: '#64748B', fontWeight: 600 }}>Payment Status:</span>
                        <span style={{
                          fontSize: 11,
                          fontWeight: 700,
                          padding: '2px 8px',
                          borderRadius: 999,
                          background: selectedReceipt.status === 'captured' ? '#DCFCE7' : '#FEF3C7',
                          color: selectedReceipt.status === 'captured' ? '#15803D' : '#B45309',
                        }}>
                          {selectedReceipt.status === 'captured' ? 'SUCCESS / CAPTURED' : selectedReceipt.status.toUpperCase()}
                        </span>
                      </div>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 12.5, color: '#334155', marginBottom: 18 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span style={{ color: '#64748B' }}>Customer Name:</span>
                        <span style={{ fontWeight: 600 }}>{selectedReceipt.user_name || 'Customer'}</span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span style={{ color: '#64748B' }}>Customer Email:</span>
                        <span style={{ fontWeight: 600 }}>{selectedReceipt.user_email || '—'}</span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span style={{ color: '#64748B' }}>Customer Mobile:</span>
                        <span style={{ fontWeight: 600 }}>{selectedReceipt.user_mobile || '—'}</span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span style={{ color: '#64748B' }}>User Role:</span>
                        <span style={{ fontWeight: 600, textTransform: 'capitalize' }}>{selectedReceipt.user_role || 'User'}</span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span style={{ color: '#64748B' }}>Razorpay Payment ID:</span>
                        <span style={{ fontFamily: 'monospace', fontWeight: 600, color: 'var(--violet-700)' }}>
                          {selectedReceipt.razorpay_payment_id || 'Not Yet Captured'}
                        </span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span style={{ color: '#64748B' }}>Razorpay Order ID:</span>
                        <span style={{ fontFamily: 'monospace', fontWeight: 600 }}>{selectedReceipt.razorpay_order_id}</span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span style={{ color: '#64748B' }}>Receipt Number:</span>
                        <span style={{ fontFamily: 'monospace', fontWeight: 600 }}>{selectedReceipt.receipt || '—'}</span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span style={{ color: '#64748B' }}>Payment Timestamp:</span>
                        <span style={{ fontWeight: 600 }}>{selectedReceipt.created_at ? new Date(selectedReceipt.created_at).toLocaleString() : '—'}</span>
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: 10 }}>
                      <button
                        type="button"
                        onClick={() => window.print()}
                        style={{
                          flex: 1,
                          padding: '10px 14px',
                          borderRadius: 10,
                          background: 'var(--violet-700)',
                          color: '#FFFFFF',
                          border: 'none',
                          fontWeight: 700,
                          fontSize: 13,
                          cursor: 'pointer',
                        }}
                      >
                        Print Receipt
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedReceipt(null)}
                        style={{
                          padding: '10px 18px',
                          borderRadius: 10,
                          background: '#F1F5F9',
                          color: '#334155',
                          border: '1px solid #CBD5E1',
                          fontWeight: 600,
                          fontSize: 13,
                          cursor: 'pointer',
                        }}
                      >
                        Close
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          ) : activeTab === 'scraper' ? (
            /* ========================================================
               VIEW: UNIVERSAL JOB SCRAPING ENGINE V2
               ======================================================== */
            <div className="admin-plans-container" style={{ padding: 0 }}>
              <AdminScraperView
                onToggleMobileSidebar={() => setIsMobileSidebarOpen((prev) => !prev)}
                isMobileSidebarOpen={isMobileSidebarOpen}
              />
            </div>
          ) : activeTab === 'portal_scraper_v2' ? (
            <div className="admin-plans-container" style={{ padding: 0 }}>
              <AdminPortalScraperV2View onOpenJobScraperV2={() => setActiveTab('scraper')} />
            </div>
          ) : activeTab === 'seohealth' ? (
            /* ========================================================
               VIEW: SEO HEALTH & GOOGLE INDEXING (6 TABS)
               ======================================================== */
            <div className="admin-plans-container" style={{ padding: '4px 0', width: '100%', maxWidth: '100%', minWidth: 0, boxSizing: 'border-box', overflowX: 'hidden' }}>
              <AdminSeoHealthView />
            </div>
          ) : activeTab === 'growth_os' ? (
            /* ========================================================
               VIEW: GROWTH OS - KEYWORD DISCOVERY (PHASE 2)
               ======================================================== */
            <div className="admin-plans-container" style={{ padding: '4px 0', width: '100%', maxWidth: '100%', minWidth: 0, boxSizing: 'border-box', overflowX: 'hidden' }}>
              <AdminGrowthOsView />
            </div>
          ) : (
            /* ========================================================
               VIEW 2: USER MANAGEMENT TABLE WITH FULL PAGINATION
               ======================================================== */
            <div className="admin-table-container">
              {/* Table Toolbar */}
              <div className="admin-table-toolbar">
                <div className="admin-search-box">
                  <Search size={14} className="admin-search-icon" />
                  <input
                    type="text"
                    className="admin-search-input"
                    placeholder="Search by name, email, phone, city..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                  />
                </div>

                <div className="admin-filter-tabs">
                  <button
                    type="button"
                    className={`admin-tab-btn ${activeTab === 'all' ? 'active' : ''}`}
                    onClick={() => setActiveTab('all')}
                  >
                    All ({totalUserCount})
                  </button>
                  <button
                    type="button"
                    className={`admin-tab-btn ${activeTab === 'candidates' ? 'active' : ''}`}
                    onClick={() => setActiveTab('candidates')}
                  >
                    Candidates ({candidateCount})
                  </button>
                  <button
                    type="button"
                    className={`admin-tab-btn ${activeTab === 'recruiters' ? 'active' : ''}`}
                    onClick={() => setActiveTab('recruiters')}
                  >
                    Recruiters ({recruiterCount})
                  </button>
                </div>

                <div className="admin-count-indicator">
                  Showing {filteredUsers.length} of {users.length} users
                </div>
              </div>

              {/* Dynamic Filters Bar */}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, padding: '10px 18px 14px', borderBottom: '1px solid #E2E8F0', background: '#F8FAFC', alignItems: 'center' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12, fontWeight: 700, color: '#475569' }}>
                  <Filter size={13} /> Filters:
                </span>
                <select
                  value={userPlanFilter}
                  onChange={(e) => setUserPlanFilter(e.target.value as any)}
                  style={{ padding: '6px 10px', borderRadius: 8, border: '1px solid #CBD5E1', fontSize: 12.5, fontWeight: 600, background: '#FFFFFF' }}
                >
                  <option value="all">Plan: All Users</option>
                  <option value="paid">Paid Subscribers</option>
                  <option value="free">Free Users</option>
                </select>
                <select
                  value={userVerifyFilter}
                  onChange={(e) => setUserVerifyFilter(e.target.value as any)}
                  style={{ padding: '6px 10px', borderRadius: 8, border: '1px solid #CBD5E1', fontSize: 12.5, fontWeight: 600, background: '#FFFFFF' }}
                >
                  <option value="all">Doc Status: All</option>
                  <option value="verified">Verified</option>
                  <option value="pending">Pending Verification</option>
                  <option value="flagged">Objectionable / Flagged</option>
                </select>
                <select
                  value={userLocationFilter}
                  onChange={(e) => setUserLocationFilter(e.target.value)}
                  style={{ padding: '6px 10px', borderRadius: 8, border: '1px solid #CBD5E1', fontSize: 12.5, fontWeight: 600, background: '#FFFFFF', maxWidth: 190 }}
                >
                  <option value="all">Location: All</option>
                  {userLocations.map((loc) => (
                    <option key={loc} value={loc}>{loc}</option>
                  ))}
                </select>
                <input
                  type="date"
                  value={userDateFrom}
                  onChange={(e) => setUserDateFrom(e.target.value)}
                  title="Registered From"
                  style={{ padding: '5px 8px', borderRadius: 8, border: '1px solid #CBD5E1', fontSize: 12, background: '#FFFFFF' }}
                />
                <input
                  type="date"
                  value={userDateTo}
                  onChange={(e) => setUserDateTo(e.target.value)}
                  title="Registered To"
                  style={{ padding: '5px 8px', borderRadius: 8, border: '1px solid #CBD5E1', fontSize: 12, background: '#FFFFFF' }}
                />
                {(userPlanFilter !== 'all' || userVerifyFilter !== 'all' || userLocationFilter !== 'all' || userDateFrom || userDateTo || searchQuery) && (
                  <button
                    type="button"
                    onClick={() => {
                      setUserPlanFilter('all');
                      setUserVerifyFilter('all');
                      setUserLocationFilter('all');
                      setUserDateFrom('');
                      setUserDateTo('');
                      setSearchQuery('');
                    }}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '6px 10px', borderRadius: 8, border: '1px solid #CBD5E1', background: '#FFFFFF', fontSize: 12, fontWeight: 700, color: '#4F46E5', cursor: 'pointer' }}
                  >
                    <RotateCcw size={12} /> Reset
                  </button>
                )}
              </div>

              {/* Table */}
              <div className="admin-table-responsive">
                {paginatedUsers.length === 0 ? (
                  <div className="admin-empty-state">
                    <div className="admin-empty-icon">
                      <Users size={26} />
                    </div>
                    <h3>No Users Found</h3>
                    <p>
                      {searchQuery
                        ? 'No user matched your search term.'
                        : 'No users have registered under this role yet.'}
                    </p>
                  </div>
                ) : (
                  <table className="admin-users-table">
                    <thead>
                      <tr>
                        <th>User</th>
                        <th>Role</th>
                        <th>Contact / Mobile</th>
                        <th>Profession / Company</th>
                        <th>Location</th>
                        <th>Verification</th>
                        <th>Registered On</th>
                        <th style={{ textAlign: 'center' }}>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {paginatedUsers.map((user) => {
                        const isCandidate = user.role === 'candidate';
                        const vStatus = user.verification_status || 'pending';
                        return (
                          <tr key={`${user.role}-${user.id}`}>
                            {/* User Name & Email */}
                            <td>
                              <div className="admin-user-cell">
                                <div className={`admin-user-avatar ${isCandidate ? 'candidate' : 'recruiter'}`}>
                                  {(user.name || 'U')[0].toUpperCase()}
                                </div>
                                <div>
                                  <div className="admin-user-name">{user.name || 'Unknown User'}</div>
                                  <div className="admin-user-email">{user.email}</div>
                                </div>
                              </div>
                            </td>

                            {/* Role Badge */}
                            <td>
                              <span className={`admin-role-badge ${isCandidate ? 'candidate' : 'recruiter'}`}>
                                {isCandidate ? <UserCheck size={11} /> : <Briefcase size={11} />}
                                {isCandidate ? 'Candidate' : 'Recruiter'}
                              </span>
                            </td>

                            {/* Mobile */}
                            <td>
                              {user.mobile ? (
                                <a href={`tel:${user.mobile}`} className="admin-phone-link">
                                  <Phone size={12} />
                                  {user.mobile}
                                </a>
                              ) : (
                                <span style={{ color: 'var(--ink-soft, #75708F)' }}>—</span>
                              )}
                            </td>

                            {/* Profession / Headline or Company */}
                            <td>
                              <div style={{ fontWeight: 600, color: 'var(--ink, #1C1733)' }}>
                                {user.company || user.title || (isCandidate ? (freelancersEnabled ? 'Freelancer' : 'Candidate') : 'Employer')}
                              </div>
                              {user.company && user.title && (
                                <div style={{ fontSize: 12, color: 'var(--ink-soft, #75708F)' }}>{user.title}</div>
                              )}
                            </td>

                            {/* Location */}
                            <td>
                              {user.city || user.state ? (
                                <span
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 4,
                                    color: 'var(--ink-soft, #75708F)',
                                  }}
                                >
                                  <MapPin size={12} color="var(--ink-soft, #75708F)" />
                                  {[user.city, user.state].filter(Boolean).join(', ')}
                                </span>
                              ) : (
                                <span style={{ color: 'var(--ink-soft, #75708F)' }}>—</span>
                              )}
                            </td>

                            {/* Verification Status */}
                            <td>
                              <span
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 4,
                                  padding: '3px 9px',
                                  borderRadius: 99,
                                  fontSize: 11.5,
                                  fontWeight: 700,
                                  background: vStatus === 'verified' ? '#ECFDF5' : vStatus === 'flagged' ? '#FEF2F2' : '#F1F5F9',
                                  color: vStatus === 'verified' ? '#047857' : vStatus === 'flagged' ? '#B91C1C' : '#475569',
                                }}
                              >
                                {vStatus === 'verified' ? 'Verified' : vStatus === 'flagged' ? 'Flagged' : 'Pending'}
                              </span>
                            </td>

                            {/* Created Date */}
                            <td>
                              <span className="admin-date-badge">
                                <Calendar size={12} color="var(--ink-soft, #75708F)" />
                                {formatDate(user.created_at)}
                              </span>
                            </td>

                            {/* Actions: View Profile & Delete */}
                            <td style={{ textAlign: 'center' }}>
                              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                                <button
                                  type="button"
                                  onClick={() => setSelectedUserProfile({ id: user.id, role: user.role, name: user.name, email: user.email })}
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 4,
                                    padding: '5px 10px',
                                    borderRadius: 7,
                                    border: '1px solid #C7D2FE',
                                    background: '#EEF2FF',
                                    color: '#4338CA',
                                    fontSize: 12,
                                    fontWeight: 700,
                                    cursor: 'pointer',
                                  }}
                                  title={`View full profile, activity, docs & message ${user.name || 'User'}`}
                                >
                                  <Eye size={13} /> View Profile
                                </button>
                                <button
                                  type="button"
                                  className="admin-delete-btn"
                                  title={`Delete ${user.name || 'User'}`}
                                  onClick={() => setUserToDelete(user)}
                                >
                                  <Trash2 size={15} />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>

              {/* PAGINATION TOOLBAR */}
              {filteredUsers.length > 0 && (
                <div className="admin-pagination-toolbar">
                  <div className="admin-pagination-info">
                    Showing {(currentPage - 1) * pageSize + 1} to{' '}
                    {Math.min(currentPage * pageSize, filteredUsers.length)} of {filteredUsers.length} users
                  </div>

                  <div className="admin-pagination-controls">
                    {/* Rows per page selector */}
                    <div className="admin-rows-selector">
                      <span>Rows per page:</span>
                      <select
                        value={pageSize}
                        onChange={(e) => setPageSize(Number(e.target.value))}
                        className="admin-pagesize-select"
                      >
                        <option value={5}>5</option>
                        <option value={10}>10</option>
                        <option value={25}>25</option>
                      </select>
                    </div>

                    {/* Prev Page */}
                    <button
                      type="button"
                      className="admin-page-nav-btn"
                      disabled={currentPage === 1}
                      onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                      title="Previous Page"
                    >
                      <ChevronLeft size={15} />
                    </button>

                    {/* Page Numbers */}
                    <div className="admin-page-numbers">
                      {Array.from({ length: totalPages }, (_, i) => i + 1).map((num) => (
                        <button
                          key={num}
                          type="button"
                          className={`admin-page-num-btn ${currentPage === num ? 'active' : ''}`}
                          onClick={() => setCurrentPage(num)}
                        >
                          {num}
                        </button>
                      ))}
                    </div>

                    {/* Next Page */}
                    <button
                      type="button"
                      className="admin-page-nav-btn"
                      disabled={currentPage === totalPages}
                      onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                      title="Next Page"
                    >
                      <ChevronRight size={15} />
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </main>

      {/* Plan Add / Edit Modal */}
      {isPlanModalOpen && (
        <div className="admin-modal-backdrop" onClick={() => !isSavingPlan && setIsPlanModalOpen(false)}>
          <div className="admin-modal-card admin-plan-form-modal" onClick={(e) => e.stopPropagation()}>
            <div className="admin-plan-modal-header">
              <div>
                <h3>{editingPlan ? `Edit Plan: ${editingPlan.name}` : 'Add New Pricing Plan'}</h3>
                <p style={{ margin: '4px 0 0', fontSize: 12.5, color: 'var(--ink-soft)' }}>
                  Set pricing amount, time period (/forever, /month, /year), badges, and feature highlights.
                </p>
              </div>
              <button
                type="button"
                className="admin-plan-modal-close"
                onClick={() => setIsPlanModalOpen(false)}
                disabled={isSavingPlan}
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSavePlan} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="admin-form-row-2col">
                <div className="admin-field-group">
                  <label className="admin-field-label">Target Plan Category *</label>
                  <select
                    className="admin-field-input"
                    value={planForm.category}
                    onChange={(e) => setPlanForm({ ...planForm, category: e.target.value as any })}
                    style={{ background: '#FFFFFF', cursor: 'pointer' }}
                    required
                  >
                    <option value="candidate">🎯 Candidate Plan (Landing Page: 499 / 999 / 1499)</option>
                    <option value="freelancer">Freelancer Plan</option>
                    <option value="recruiter">Recruiter / Client Plan</option>
                  </select>
                </div>

                <div className="admin-field-group">
                  <label className="admin-field-label">Plan Display Name *</label>
                  <input
                    type="text"
                    className="admin-field-input"
                    placeholder="e.g. Basic, Standard, Premium"
                    value={planForm.name}
                    onChange={(e) => setPlanForm({ ...planForm, name: e.target.value })}
                    required
                  />
                </div>
              </div>

              <div className="admin-form-row-2col">
                <div className="admin-field-group">
                  <label className="admin-field-label">Price Amount (with symbol) *</label>
                  <input
                    type="text"
                    className="admin-field-input"
                    placeholder="e.g. ₹499, ₹999, ₹1,499"
                    value={planForm.price_amount}
                    onChange={(e) => setPlanForm({ ...planForm, price_amount: e.target.value })}
                    required
                  />
                </div>

                <div className="admin-field-group">
                  <label className="admin-field-label">Price Time / Billing Cycle *</label>
                  <input
                    type="text"
                    className="admin-field-input"
                    placeholder="e.g. /forever, /month, /year, one-time"
                    value={planForm.price_unit}
                    onChange={(e) => setPlanForm({ ...planForm, price_unit: e.target.value })}
                    required
                  />
                  <div className="admin-time-unit-pills">
                    {['one-time', '/month', '/year', '/forever'].map((unit) => (
                      <span
                        key={unit}
                        className="admin-time-unit-pill"
                        onClick={() => setPlanForm({ ...planForm, price_unit: unit })}
                        title={`Set time to ${unit}`}
                      >
                        {unit}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              <div className="admin-form-row-2col">
                <div className="admin-field-group">
                  <label className="admin-field-label">🎯 Number of Uses / Attempts</label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <button
                      type="button"
                      style={{ width: 34, height: 38, borderRadius: 6, border: '1px solid #CBD5E1', background: '#F1F5F9', cursor: 'pointer', fontWeight: 800, fontSize: 16 }}
                      onClick={() => setPlanForm({ ...planForm, total_uses: Math.max(0, (Number(planForm.total_uses) || 0) - 1) })}
                    >-</button>
                    <input
                      type="number"
                      min={0}
                      className="admin-field-input"
                      style={{ width: 90, textAlign: 'center', fontWeight: 700, fontSize: 15 }}
                      value={planForm.total_uses}
                      onChange={(e) => setPlanForm({ ...planForm, total_uses: Math.max(0, parseInt(e.target.value) || 0) })}
                    />
                    <button
                      type="button"
                      style={{ width: 34, height: 38, borderRadius: 6, border: '1px solid #CBD5E1', background: '#F1F5F9', cursor: 'pointer', fontWeight: 800, fontSize: 16 }}
                      onClick={() => setPlanForm({ ...planForm, total_uses: (Number(planForm.total_uses) || 0) + 1 })}
                    >+</button>
                    <span style={{ fontSize: 12, color: 'var(--ink-soft)' }}>Candidate scans</span>
                  </div>
                </div>

                <div className="admin-field-group">
                  <label className="admin-field-label">📄 Recruiter CV View Limit (Quota)</label>
                  <input
                    type="number"
                    min={0}
                    className="admin-field-input"
                    placeholder="e.g. 50, 200, 1000"
                    value={planForm.cv_limit}
                    onChange={(e) => setPlanForm({ ...planForm, cv_limit: Math.max(0, parseInt(e.target.value) || 0) })}
                  />
                </div>
              </div>

              <div className="admin-form-row-2col">
                <div className="admin-field-group">
                  <label className="admin-field-label">Badge Tag (Optional)</label>
                  <input
                    type="text"
                    className="admin-field-input"
                    placeholder="e.g. WORTH IT, POPULAR, RECOMMENDED"
                    value={planForm.badge}
                    onChange={(e) => setPlanForm({ ...planForm, badge: e.target.value })}
                  />
                </div>

                <div className="admin-field-group">
                  <label className="admin-field-label">Button CTA Text</label>
                  <input
                    type="text"
                    className="admin-field-input"
                    placeholder="e.g. Upgrade — ₹1,499/month"
                    value={planForm.cta_text}
                    onChange={(e) => setPlanForm({ ...planForm, cta_text: e.target.value })}
                  />
                </div>
              </div>

              <div className="admin-field-group" style={{ background: '#F8FAFC', border: '1px solid #CBD5E1', borderRadius: 10, padding: 12 }}>
                <label className="admin-field-label" style={{ marginBottom: 8 }}>🌐 Country-Wise Dynamic Prices (Override Default INR)</label>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 8 }}>
                  {SUPPORTED_COUNTRIES.filter((c) => c.code !== 'IN').map((c) => {
                    const currentVal = planForm.country_prices?.[c.code]?.amount;
                    return (
                      <div key={c.code} style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                        <span style={{ fontSize: 11, fontWeight: 700, color: '#334155' }}>{c.flag} {c.name} ({c.currency})</span>
                        <input
                          type="number"
                          min={0}
                          placeholder={`Auto (${c.symbol})`}
                          className="admin-field-input"
                          style={{ padding: '6px 8px', fontSize: 12.5 }}
                          value={currentVal === undefined ? '' : currentVal}
                          onChange={(e) => {
                            const nextMap = { ...(planForm.country_prices || {}) };
                            if (e.target.value === '') {
                              delete nextMap[c.code];
                            } else {
                              nextMap[c.code] = {
                                amount: Math.max(0, Number(e.target.value) || 0),
                                currency: c.currency,
                                symbol: c.symbol,
                              };
                            }
                            setPlanForm({ ...planForm, country_prices: nextMap });
                          }}
                        />
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="admin-field-group">
                <label className="admin-field-label">Short Description</label>
                <input
                  type="text"
                  className="admin-field-input"
                  placeholder="e.g. Unlimited messages &amp; AI-shortlisted candidates"
                  value={planForm.description}
                  onChange={(e) => setPlanForm({ ...planForm, description: e.target.value })}
                />
              </div>

              <div className="admin-field-group">
                <label className="admin-field-label">Why / Highlights Text</label>
                <input
                  type="text"
                  className="admin-field-input"
                  placeholder="e.g. Free lets you browse everyone. Premium tells you exactly who to message first."
                  value={planForm.why_text}
                  onChange={(e) => setPlanForm({ ...planForm, why_text: e.target.value })}
                />
              </div>

              <div className="admin-field-group">
                <label className="admin-field-label">Features List (1 per line)</label>
                <textarea
                  className="admin-form-textarea"
                  rows={4}
                  placeholder={"Unlimited applications\nPriority on new matching requirements\nVerified ID badge"}
                  value={planForm.featuresText}
                  onChange={(e) => setPlanForm({ ...planForm, featuresText: e.target.value })}
                />
              </div>

              <div className="admin-form-row-2col" style={{ alignItems: 'center' }}>
                <label className="admin-plan-toggle-row">
                  <input
                    type="checkbox"
                    className="admin-plan-toggle-checkbox"
                    checked={planForm.is_popular}
                    onChange={(e) => setPlanForm({ ...planForm, is_popular: e.target.checked })}
                  />
                  <span>Highlight as Featured / Popular</span>
                </label>

                <label className="admin-plan-toggle-row">
                  <input
                    type="checkbox"
                    className="admin-plan-toggle-checkbox"
                    checked={planForm.is_active}
                    onChange={(e) => setPlanForm({ ...planForm, is_active: e.target.checked })}
                  />
                  <span>Active &amp; Published on Website</span>
                </label>
              </div>

              <div className="admin-form-row-2col" style={{ alignItems: 'center', marginTop: 6 }}>
                <label className="admin-plan-toggle-row">
                  <input
                    type="checkbox"
                    className="admin-plan-toggle-checkbox"
                    checked={planForm.is_custom}
                    onChange={(e) => setPlanForm({ ...planForm, is_custom: e.target.checked })}
                  />
                  <span>Custom Plan Box (4th Recruiter Card)</span>
                </label>

                <label className="admin-plan-toggle-row">
                  <input
                    type="checkbox"
                    className="admin-plan-toggle-checkbox"
                    checked={planForm.is_boost_plan}
                    onChange={(e) => setPlanForm({ ...planForm, is_boost_plan: e.target.checked })}
                  />
                  <span>Job Boost Subscription Plan</span>
                </label>
              </div>

              <div className="admin-modal-actions" style={{ marginTop: 12 }}>
                <button
                  type="button"
                  className="admin-btn-cancel"
                  onClick={() => setIsPlanModalOpen(false)}
                  disabled={isSavingPlan}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="admin-add-plan-btn"
                  style={{ flex: 1, justifyContent: 'center' }}
                  disabled={isSavingPlan}
                >
                  {isSavingPlan ? (
                    <>
                      <RefreshCw size={14} className="animate-spin" />
                      Saving Plan...
                    </>
                  ) : (
                    <>
                      <Check size={15} />
                      {editingPlan ? 'Update Plan' : 'Create Plan'}
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Career Path Add/Edit Modal */}
      {isCareerPathModalOpen && (
        <div className="admin-modal-backdrop" onClick={() => !isSavingCareerPath && setIsCareerPathModalOpen(false)}>
          <div
            className="admin-modal-card admin-plan-form-modal"
            style={{ maxWidth: 620 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="admin-plan-modal-header">
              <div>
                <h3>{editingCareerPath ? 'Edit Career Path' : 'Add New Career Path'}</h3>
                <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--ink-soft)' }}>
                  Configure title, badge, syllabus skills, and outcomes for the Resume page.
                </p>
              </div>
              <button
                type="button"
                className="admin-plan-modal-close"
                onClick={() => setIsCareerPathModalOpen(false)}
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveCareerPath} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="admin-form-row-2col">
                <div className="admin-field-group">
                  <label className="admin-field-label">Path Title *</label>
                  <input
                    type="text"
                    required
                    className="admin-modal-input"
                    placeholder="e.g. Abhi 3-6 LPA job chahiye"
                    value={careerPathForm.title}
                    onChange={(e) => setCareerPathForm({ ...careerPathForm, title: e.target.value })}
                  />
                </div>
                <div className="admin-field-group">
                  <label className="admin-field-label">Badge Tag</label>
                  <input
                    type="text"
                    className="admin-modal-input"
                    placeholder="e.g. Fast Track, Most Popular"
                    value={careerPathForm.badge}
                    onChange={(e) => setCareerPathForm({ ...careerPathForm, badge: e.target.value })}
                  />
                </div>
              </div>

              <div className="admin-form-row-2col">
                <div className="admin-field-group">
                  <label className="admin-field-label">Subtitle / Target Timeline</label>
                  <input
                    type="text"
                    className="admin-modal-input"
                    placeholder="e.g. 0-30 din me calls badhani hai"
                    value={careerPathForm.sub}
                    onChange={(e) => setCareerPathForm({ ...careerPathForm, sub: e.target.value })}
                  />
                </div>

                <div className="admin-field-group">
                  <label className="admin-field-label">One-Liner Hook</label>
                  <input
                    type="text"
                    className="admin-modal-input"
                    placeholder="e.g. TypeScript + Next.js + Tailwind → 3x calls"
                    value={careerPathForm.one_liner}
                    onChange={(e) => setCareerPathForm({ ...careerPathForm, one_liner: e.target.value })}
                  />
                </div>
              </div>

              <div className="admin-field-group">
                <label className="admin-field-label">Syllabus Skills (1 per line)</label>
                <textarea
                  className="admin-form-textarea"
                  rows={4}
                  placeholder={"TypeScript (6 hrs)\nNext.js (1 day)\nTailwind (4 hrs)"}
                  value={careerPathForm.syllabusText}
                  onChange={(e) => setCareerPathForm({ ...careerPathForm, syllabusText: e.target.value })}
                />
                <span className="admin-field-hint">Candidates can toggle these skills when building their personalized roadmap.</span>
              </div>

              <div className="admin-field-group">
                <label className="admin-field-label">Expected Outcomes / kya milega</label>
                <input
                  type="text"
                  className="admin-modal-input"
                  placeholder="e.g. +12,700 jobs unlock · Resume score 64→82 · Expected calls 3x"
                  value={careerPathForm.kya}
                  onChange={(e) => setCareerPathForm({ ...careerPathForm, kya: e.target.value })}
                />
              </div>

              <div className="admin-form-row-3col">
                <div className="admin-field-group">
                  <label className="admin-field-label">Lessons Count</label>
                  <input
                    type="number"
                    min="1"
                    className="admin-modal-input"
                    value={careerPathForm.lessons}
                    onChange={(e) => setCareerPathForm({ ...careerPathForm, lessons: parseInt(e.target.value) || 0 })}
                  />
                </div>
                <div className="admin-field-group">
                  <label className="admin-field-label">Jobs Unlock Count</label>
                  <input
                    type="number"
                    min="0"
                    className="admin-modal-input"
                    value={careerPathForm.jobs}
                    onChange={(e) => setCareerPathForm({ ...careerPathForm, jobs: parseInt(e.target.value) || 0 })}
                  />
                </div>
                <div className="admin-field-group">
                  <label className="admin-field-label">Sort Order</label>
                  <input
                    type="number"
                    min="1"
                    className="admin-modal-input"
                    value={careerPathForm.sort_order}
                    onChange={(e) => setCareerPathForm({ ...careerPathForm, sort_order: parseInt(e.target.value) || 1 })}
                  />
                </div>
              </div>

              <div className="admin-form-row-2col" style={{ alignItems: 'center' }}>
                <label className="admin-plan-toggle-row">
                  <input
                    type="checkbox"
                    className="admin-plan-toggle-checkbox"
                    checked={careerPathForm.recommended}
                    onChange={(e) => setCareerPathForm({ ...careerPathForm, recommended: e.target.checked })}
                  />
                  <span>Recommend as "Matches resume"</span>
                </label>

                <label className="admin-plan-toggle-row">
                  <input
                    type="checkbox"
                    className="admin-plan-toggle-checkbox"
                    checked={careerPathForm.is_active}
                    onChange={(e) => setCareerPathForm({ ...careerPathForm, is_active: e.target.checked })}
                  />
                  <span>Active &amp; Published</span>
                </label>
              </div>

              <div className="admin-modal-actions" style={{ marginTop: 14 }}>
                <button
                  type="button"
                  className="admin-btn-cancel"
                  onClick={() => setIsCareerPathModalOpen(false)}
                  disabled={isSavingCareerPath}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="admin-add-plan-btn"
                  style={{ flex: 1, justifyContent: 'center' }}
                  disabled={isSavingCareerPath}
                >
                  {isSavingCareerPath ? (
                    <>
                      <RefreshCw size={14} className="animate-spin" />
                      Saving Path...
                    </>
                  ) : (
                    <>
                      <Check size={15} />
                      {editingCareerPath ? 'Update Career Path' : 'Create Career Path'}
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Career Path Delete Confirmation Modal */}
      {careerPathToDelete && (
        <div className="admin-modal-backdrop" onClick={() => !isDeletingCareerPath && setCareerPathToDelete(null)}>
          <div className="admin-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="admin-modal-warning-icon">
              <AlertTriangle size={24} />
            </div>
            <h3>Delete Career Path?</h3>
            <p>
              Are you sure you want to delete <b>"{careerPathToDelete.title}"</b>? It will be removed from the Resume "Choose your path" selection.
            </p>

            <div className="admin-modal-user-preview">
              <div><b>Title:</b> {careerPathToDelete.title}</div>
              <div><b>Badge:</b> {careerPathToDelete.badge || '—'}</div>
              <div><b>Lessons:</b> {careerPathToDelete.lessons} Lessons</div>
            </div>

            <div className="admin-modal-actions">
              <button
                type="button"
                className="admin-btn-cancel"
                onClick={() => setCareerPathToDelete(null)}
                disabled={isDeletingCareerPath}
              >
                Cancel
              </button>
              <button
                type="button"
                className="admin-btn-delete-confirm"
                onClick={handleConfirmDeleteCareerPath}
                disabled={isDeletingCareerPath}
              >
                {isDeletingCareerPath ? (
                  <>
                    <RefreshCw size={14} className="animate-spin" />
                    Deleting...
                  </>
                ) : (
                  <>
                    <Trash2 size={14} />
                    Yes, Delete Path
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Plan Delete Confirmation Modal */}
      {planToDelete && (
        <div className="admin-modal-backdrop" onClick={() => !isDeletingPlan && setPlanToDelete(null)}>
          <div className="admin-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="admin-modal-warning-icon">
              <AlertTriangle size={24} />
            </div>
            <h3>Delete Pricing Plan?</h3>
            <p>
              Are you sure you want to permanently delete <b>"{planToDelete.name}"</b>? It will no longer appear on the website pricing section.
            </p>

            <div className="admin-modal-user-preview">
              <div><b>Plan:</b> {planToDelete.name}</div>
              <div><b>Category:</b> {planToDelete.category === 'freelancer' ? 'Freelancer' : 'Recruiter / Client'}</div>
              <div><b>Price &amp; Time:</b> {planToDelete.price_amount} {planToDelete.price_unit}</div>
            </div>

            <div className="admin-modal-actions">
              <button
                type="button"
                className="admin-btn-cancel"
                onClick={() => setPlanToDelete(null)}
                disabled={isDeletingPlan}
              >
                Cancel
              </button>
              <button
                type="button"
                className="admin-btn-delete-confirm"
                onClick={handleConfirmDeletePlan}
                disabled={isDeletingPlan}
              >
                {isDeletingPlan ? (
                  <>
                    <RefreshCw size={14} className="animate-spin" />
                    Deleting...
                  </>
                ) : (
                  <>
                    <Trash2 size={14} />
                    Yes, Delete Plan
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Resume Skill & JD Missing Keyword Add/Edit Modal */}
      {isResumeSkillModalOpen && (
        <div
          className="admin-modal-backdrop"
          onClick={() => !isSavingResumeSkill && setIsResumeSkillModalOpen(false)}
        >
          <div
            className="admin-modal-card admin-plan-form-modal"
            style={{ maxWidth: 580 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="admin-plan-modal-header">
              <div>
                <h3>
                  {editingResumeSkill
                    ? `Edit ${resumeSkillForm.category === 'rising' ? 'Rising Skill' : 'Missing Keyword'}`
                    : `Add ${resumeSkillForm.category === 'rising' ? 'Rising Skill' : 'Missing Keyword'}`}
                </h3>
                <p style={{ margin: '4px 0 0', fontSize: 12.5, color: 'var(--ink-soft)' }}>
                  This will reflect dynamically in the Resume Check View under {resumeSkillForm.category === 'rising' ? '"Skills on the rise"' : '"JD match deep-dive"'}
                </p>
              </div>
              <button
                type="button"
                className="admin-modal-close-btn"
                onClick={() => setIsResumeSkillModalOpen(false)}
                disabled={isSavingResumeSkill}
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveResumeSkill} className="admin-plan-modal-body">
              <div className="admin-form-row-2col">
                <div className="admin-field-group">
                  <label className="admin-field-label">Category *</label>
                  <select
                    className="admin-modal-input"
                    value={resumeSkillForm.category}
                    onChange={(e) => setResumeSkillForm({ ...resumeSkillForm, category: e.target.value as 'rising' | 'keyword' })}
                  >
                    <option value="rising">Skills on the Rise (Trending)</option>
                    <option value="keyword">JD Missing Keyword (Deep-dive)</option>
                  </select>
                </div>
                <div className="admin-field-group">
                  <label className="admin-field-label">Skill / Keyword Name *</label>
                  <input
                    type="text"
                    required
                    className="admin-modal-input"
                    placeholder="e.g. Next.js 14, Figma Variables, etc."
                    value={resumeSkillForm.skill_name}
                    onChange={(e) => setResumeSkillForm({ ...resumeSkillForm, skill_name: e.target.value })}
                  />
                </div>
              </div>

              {resumeSkillForm.category === 'rising' ? (
                <>
                  <div className="admin-form-row-3col">
                    <div className="admin-field-group">
                      <label className="admin-field-label">Growth Trend</label>
                      <input
                        type="text"
                        className="admin-modal-input"
                        placeholder="e.g. +40%"
                        value={resumeSkillForm.trend}
                        onChange={(e) => setResumeSkillForm({ ...resumeSkillForm, trend: e.target.value })}
                      />
                    </div>
                    <div className="admin-field-group">
                      <label className="admin-field-label">Jobs Unlocked</label>
                      <input
                        type="text"
                        className="admin-modal-input"
                        placeholder="e.g. 6,000 jobs"
                        value={resumeSkillForm.jobs}
                        onChange={(e) => setResumeSkillForm({ ...resumeSkillForm, jobs: e.target.value })}
                      />
                    </div>
                    <div className="admin-field-group">
                      <label className="admin-field-label">Salary Bracket</label>
                      <input
                        type="text"
                        className="admin-modal-input"
                        placeholder="e.g. 15-20 LPA"
                        value={resumeSkillForm.salary}
                        onChange={(e) => setResumeSkillForm({ ...resumeSkillForm, salary: e.target.value })}
                      />
                    </div>
                  </div>

                  <div className="admin-form-row-2col">
                    <div className="admin-field-group">
                      <label className="admin-field-label">Learn Time</label>
                      <input
                        type="text"
                        className="admin-modal-input"
                        placeholder="e.g. 1 day, 3 days"
                        value={resumeSkillForm.learn_time}
                        onChange={(e) => setResumeSkillForm({ ...resumeSkillForm, learn_time: e.target.value })}
                      />
                    </div>
                    <div className="admin-field-group">
                      <label className="admin-field-label">Sort Order</label>
                      <input
                        type="number"
                        min="1"
                        className="admin-modal-input"
                        value={resumeSkillForm.sort_order}
                        onChange={(e) => setResumeSkillForm({ ...resumeSkillForm, sort_order: parseInt(e.target.value) || 1 })}
                      />
                    </div>
                  </div>
                </>
              ) : (
                <div className="admin-form-row-2col">
                  <div className="admin-field-group">
                    <label className="admin-field-label">Importance / Impact Badge</label>
                    <input
                      type="text"
                      className="admin-modal-input"
                      placeholder="e.g. +50% ATS or High Impact"
                      value={resumeSkillForm.trend}
                      onChange={(e) => setResumeSkillForm({ ...resumeSkillForm, trend: e.target.value })}
                    />
                  </div>
                  <div className="admin-field-group">
                    <label className="admin-field-label">Sort Order</label>
                    <input
                      type="number"
                      min="1"
                      className="admin-modal-input"
                      value={resumeSkillForm.sort_order}
                      onChange={(e) => setResumeSkillForm({ ...resumeSkillForm, sort_order: parseInt(e.target.value) || 1 })}
                    />
                  </div>
                </div>
              )}

              <div className="admin-field-group">
                <label className="admin-field-label">Short Note / Description</label>
                <input
                  type="text"
                  className="admin-modal-input"
                  placeholder="e.g. Recommended for modern front-end roles"
                  value={resumeSkillForm.note}
                  onChange={(e) => setResumeSkillForm({ ...resumeSkillForm, note: e.target.value })}
                />
              </div>

              <div className="admin-form-row-2col" style={{ alignItems: 'center' }}>
                <label className="admin-plan-toggle-row">
                  <input
                    type="checkbox"
                    className="admin-plan-toggle-checkbox"
                    checked={resumeSkillForm.is_active}
                    onChange={(e) => setResumeSkillForm({ ...resumeSkillForm, is_active: e.target.checked })}
                  />
                  <span>Active &amp; Visible on Resume Check Page</span>
                </label>
              </div>

              <div className="admin-modal-actions" style={{ marginTop: 14 }}>
                <button
                  type="button"
                  className="admin-btn-cancel"
                  onClick={() => setIsResumeSkillModalOpen(false)}
                  disabled={isSavingResumeSkill}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="admin-add-plan-btn"
                  style={{ flex: 1, justifyContent: 'center' }}
                  disabled={isSavingResumeSkill}
                >
                  {isSavingResumeSkill ? (
                    <>
                      <RefreshCw size={14} className="animate-spin" />
                      Saving...
                    </>
                  ) : (
                    <>
                      <Check size={15} />
                      {editingResumeSkill ? 'Update Item' : 'Add to Resume Check'}
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Resume Skill Delete Confirmation Modal */}
      {resumeSkillToDelete && (
        <div
          className="admin-modal-backdrop"
          onClick={() => !isDeletingResumeSkill && setResumeSkillToDelete(null)}
        >
          <div className="admin-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="admin-modal-warning-icon">
              <AlertTriangle size={24} />
            </div>
            <h3>
              Delete {resumeSkillToDelete.category === 'rising' ? 'Rising Skill' : 'Missing Keyword'}?
            </h3>
            <p>
              Are you sure you want to delete <b>"{resumeSkillToDelete.skill_name}"</b>? It will no longer show in the Resume Check View.
            </p>

            <div className="admin-modal-user-preview">
              <div><b>Name:</b> {resumeSkillToDelete.skill_name}</div>
              <div><b>Category:</b> {resumeSkillToDelete.category === 'rising' ? 'Skills on the Rise' : 'JD Missing Keyword'}</div>
              <div><b>Trend / Badge:</b> {resumeSkillToDelete.trend || '—'}</div>
            </div>

            <div className="admin-modal-actions">
              <button
                type="button"
                className="admin-btn-cancel"
                onClick={() => setResumeSkillToDelete(null)}
                disabled={isDeletingResumeSkill}
              >
                Cancel
              </button>
              <button
                type="button"
                className="admin-btn-delete-confirm"
                onClick={handleConfirmDeleteResumeSkill}
                disabled={isDeletingResumeSkill}
              >
                {isDeletingResumeSkill ? (
                  <>
                    <RefreshCw size={14} className="animate-spin" />
                    Deleting...
                  </>
                ) : (
                  <>
                    <Trash2 size={14} />
                    Yes, Delete Item
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {userToDelete && (
        <div className="admin-modal-backdrop" onClick={() => !isDeleting && setUserToDelete(null)}>
          <div className="admin-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="admin-modal-warning-icon">
              <AlertTriangle size={24} />
            </div>
            <h3>Confirm User Deletion</h3>
            <p>
              Are you sure you want to permanently delete this user? Their account, profile, and all
              associated data will be removed from the database.
            </p>

            <div className="admin-modal-user-preview">
              <div>
                <b>Name:</b> {userToDelete.name}
              </div>
              <div>
                <b>Email:</b> {userToDelete.email}
              </div>
              <div>
                <b>Role:</b> {userToDelete.role === 'candidate' ? 'Candidate (Freelancer)' : 'Recruiter (Employer)'}
              </div>
            </div>

            <div className="admin-modal-actions">
              <button
                type="button"
                className="admin-btn-cancel"
                onClick={() => setUserToDelete(null)}
                disabled={isDeleting}
              >
                Cancel
              </button>
              <button
                type="button"
                className="admin-btn-delete-confirm"
                onClick={confirmDelete}
                disabled={isDeleting}
              >
                {isDeleting ? (
                  <>
                    <RefreshCw size={14} className="animate-spin" />
                    Deleting...
                  </>
                ) : (
                  <>
                    <Trash2 size={14} />
                    Yes, Delete User
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Full User Profile, Activity, Verification & Messaging Modal */}
      {selectedUserProfile && (
        <AdminUserProfileModal
          targetUser={selectedUserProfile}
          onClose={() => setSelectedUserProfile(null)}
          onUserUpdated={(updated) => {
            setUsers((prev) =>
              prev.map((u) =>
                u.id === updated.id && u.role === updated.role
                  ? { ...u, verification_status: updated.verification_status, doc_verifications: updated.doc_verifications }
                  : u
              )
            );
          }}
        />
      )}

      {/* Toast Notification */}
      {toastMessage && (
        <div className="admin-toast">
          <CheckCircle2 size={17} color="#16A34A" />
          <span>{toastMessage}</span>
        </div>
      )}
    </div>
  );
}
