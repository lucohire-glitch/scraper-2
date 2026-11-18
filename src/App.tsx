/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef, useEffect } from 'react';
import LucoLogo from './components/LucoLogo';
import AuthModal from './components/AuthModal';
import LandingPage from './components/LandingPage';
import RoleChooserModal from './components/RoleChooserModal';
import CandidateRegistration from './components/CandidateRegistration';
import CandidateJobRegistration from './components/CandidateJobRegistration';
import RecruiterRegistration from './components/RecruiterRegistration';
import CandidateDashboard from './components/CandidateDashboard';
import EmployerDashboard from './components/EmployerDashboard';
import ResumeCheckView from './components/ResumeCheckView';
import ResumeAnalyzerView from './components/ResumeAnalyzerView';
import FreelancersView from './components/FreelancersView';
import AdminPortal from './components/AdminPortal';
import UpgradeSuccessModal from './components/UpgradeSuccessModal';
import PlanChoiceModal from './components/PlanChoiceModal';
import SitePageView from './components/SitePageView';
import SiteFooter from './components/SiteFooter';
import LiveStatsTopBar from './components/LiveStatsTopBar';
import { slugFromHash, pageHref } from './utils/sitePages';
import { logout, getCurrentUser, getUserRole, getSiteSettings, createPaymentOrder, verifyPaymentSignature, claimGuestPayment, loadRazorpayScript, toggleAutoRenewSubscription, fetchCreditBalance, UserCreditBalance } from './api';

const PENDING_PAID_KEY = 'luco_pending_paid_plan';

const SKILLS = [
  "Logo Design", "React Developer", "Video Editing", "Content Writing", "SEO Expert",
  "UI/UX Designer", "WordPress Developer", "Social Media Marketing", "Voice-over Artist",
  "Data Entry", "App Developer", "Python Developer", "Graphic Designer", "Photographer",
  "Translator", "Virtual Assistant", "Copywriter", "Illustrator", "3D Animator",
  "Digital Marketer", "Video Editor", "Brand Designer", "SaaS Content Writer"
];

const CHK = (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
    <path d="M20 6 9 17l-5-5" />
  </svg>
);

const PRICING = {
  freelancer: {
    color: 'var(--wa)',
    tint: 'var(--wa-tint)',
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
    why: '<b>Free</b> gets you listed and matched. <b>Verified + Boosted</b> gets you picked first.',
    social: '2,300+ freelancers already verified or boosted',
    cta: 'Get Verified — from ₹49/month'
  },
  recruiter: {
    color: 'var(--amber)',
    tint: 'var(--amber-tint)',
    freeAmt: '₹0',
    freeUnit: '/forever',
    free: [
      'Post unlimited requirements',
      'Search & browse every profile',
      'Open full profiles, no limit',
      'Message your first 4 freelancers per requirement'
    ],
    premAmt: '₹1,499',
    premUnit: '/month',
    prem: [
      'Unlimited messages to freelancers',
      'AI-shortlisted top 5–6 matches per requirement',
      'Priority support'
    ],
    why: '<b>Free</b> lets you browse everyone. <b>Premium</b> tells you exactly who to message first.',
    social: '1,100+ businesses hiring on LucoHire',
    cta: 'Upgrade ₹1,499/month'
  }
};

export default function App() {
  const [pricingTab, setPricingTab] = useState<'freelancer' | 'recruiter'>('freelancer');
  const [targetPricingTab, setTargetPricingTab] = useState<'candidate' | 'recruiter' | 'freelancer' | null>(null);
  const [activeFilter, setActiveFilter] = useState('all');
  const [searchInputVal, setSearchInputVal] = useState('');
  const [suggestVisible, setSuggestVisible] = useState(false);
  const [favorites, setFavorites] = useState<Record<string, boolean>>({});

  // Modals & Screen states
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isFreelancersViewOpen, setIsFreelancersViewOpen] = useState(false);
  const [isResumeCheckOpen, setIsResumeCheckOpen] = useState(false);
  const [isJobsSearchOpen, setIsJobsSearchOpen] = useState(false);
  const [jobsSearchQuery, setJobsSearchQuery] = useState('');
  const [resumeSearchQuery, setResumeSearchQuery] = useState('');
  const [isAdminOpen, setIsAdminOpen] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      const p = window.location.pathname.toLowerCase();
      const h = window.location.hash.toLowerCase();
      return p === '/admin' || p.startsWith('/admin/') || h === '#admin';
    }
    return false;
  });
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  // Footer / service pages (#/p/<slug>)
  const [sitePageSlug, setSitePageSlug] = useState<string | null>(() =>
    typeof window !== 'undefined' ? slugFromHash(window.location.hash) : null
  );
  useEffect(() => {
    const onHash = () => setSitePageSlug(slugFromHash(window.location.hash));
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  const [isRoleChooserOpen, setIsRoleChooserOpen] = useState(false);
  const [isCandidateRegOpen, setIsCandidateRegOpen] = useState(false);
  const [isRecruiterRegOpen, setIsRecruiterRegOpen] = useState(false);
  const [isProfileHomeOpen, setIsProfileHomeOpen] = useState(false);
  const [isEmployerDashboardOpen, setIsEmployerDashboardOpen] = useState(false);
  const [candidateData, setCandidateData] = useState<any>(null);
  const [currentUser, setCurrentUser] = useState<any>(() => getCurrentUser());
  const [userRole, setUserRole] = useState<string>(() => getUserRole());
  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);
  const [authToast, setAuthToast] = useState<string | null>(null);
  const [upgradeSuccessModal, setUpgradeSuccessModal] = useState<any>(null);
  const [freelancersEnabled, setFreelancersEnabled] = useState<boolean>(() => {
    const cached = typeof window !== 'undefined' ? localStorage.getItem('luco_freelancers_enabled') : null;
    return cached !== null ? cached === 'true' : true;
  });

  useEffect(() => {
    const syncSetting = () => {
      getSiteSettings().then((s) => {
        if (s && typeof s.freelancers_enabled === 'boolean') {
          setFreelancersEnabled(s.freelancers_enabled);
        }
      }).catch(() => { });
    };
    syncSetting();
    window.addEventListener('luco_settings_updated', syncSetting);
    window.addEventListener('storage', syncSetting);
    window.addEventListener('focus', syncSetting);
    const onVisChange = () => { if (!document.hidden) syncSetting(); };
    document.addEventListener('visibilitychange', onVisChange);
    const pollTimer = setInterval(syncSetting, 2500);

    return () => {
      window.removeEventListener('luco_settings_updated', syncSetting);
      window.removeEventListener('storage', syncSetting);
      window.removeEventListener('focus', syncSetting);
      document.removeEventListener('visibilitychange', onVisChange);
      clearInterval(pollTimer);
    };
  }, []);

  const [creditBalance, setCreditBalance] = useState<UserCreditBalance | null>(null);
  const [isUsesFinishedModalOpen, setIsUsesFinishedModalOpen] = useState(false);

  const loadCredits = () => {
    fetchCreditBalance()
      .then((bal) => {
        if (bal && bal.success) {
          setCreditBalance(bal);
        }
      })
      .catch(() => {});
  };

  useEffect(() => {
    loadCredits();
    const handleCreditExhausted = () => {
      setIsUsesFinishedModalOpen(true);
      loadCredits();
    };
    const handleCreditUpdated = () => {
      loadCredits();
    };
    window.addEventListener('luco_credits_exhausted', handleCreditExhausted);
    window.addEventListener('luco_credits_updated', handleCreditUpdated);
    return () => {
      window.removeEventListener('luco_credits_exhausted', handleCreditExhausted);
      window.removeEventListener('luco_credits_updated', handleCreditUpdated);
    };
  }, [currentUser]);

  const [isPaymentLoading, setIsPaymentLoading] = useState(false);
  const [pendingPlanToUpgrade, setPendingPlanToUpgrade] = useState<any>(null);

  // Pay-first flow for guests: choose (account / register) -> pay -> sign in / sign up -> plan auto-applied
  const [planChoice, setPlanChoice] = useState<any>(null);
  const [hasPendingPaid, setHasPendingPaid] = useState<boolean>(() => {
    try { return !!localStorage.getItem(PENDING_PAID_KEY); } catch { return false; }
  });
  const claimingRef = useRef(false);

  const handleUpgradePlan = async (plan: any, guestIntent?: 'signin' | 'register', guestEmail?: string) => {
    const isLoggedIn = !!(currentUser || localStorage.getItem('token') || localStorage.getItem('luco_token'));
    const isGuest = !isLoggedIn;

    // Guest: first ask "I have an account / I want to register"
    if (isGuest && !guestIntent) {
      setPlanChoice(plan);
      return;
    }

    try {
      setIsPaymentLoading(true);

      // 1. Ensure Razorpay checkout script is loaded
      const isLoaded = await loadRazorpayScript();
      if (!isLoaded) {
        alert('Could not load Razorpay Payment Gateway. Please check your internet connection.');
        setIsPaymentLoading(false);
        return;
      }

      // 2. Determine price and title
      let priceNum = 499;
      if (typeof plan?.price === 'number') {
        priceNum = plan.price;
      } else if (plan?.price_amount) {
        const match = String(plan.price_amount).match(/\d[\d,]*/);
        if (match) priceNum = Number(match[0].replace(/,/g, ''));
      } else if (plan?.premAmt) {
        const match = String(plan.premAmt).match(/\d[\d,]*/);
        if (match) priceNum = Number(match[0].replace(/,/g, ''));
      } else if (plan?.price) {
        const match = String(plan.price).match(/\d[\d,]*/);
        if (match) priceNum = Number(match[0].replace(/,/g, ''));
      }

      const planRole = plan?.category || plan?.role || userRole || (pricingTab === 'recruiter' ? 'recruiter' : 'candidate');
      const planTitle = plan?.name || (plan?.badge ? `Paid (${plan.badge})` : (planRole === 'recruiter' ? 'Recruiter Pro' : 'Candidate Plan'));

      // 3. Create order from backend
      const orderData = await createPaymentOrder({
        planId: plan?.id || 'verified',
        planName: planTitle,
        amount: priceNum,
        role: planRole,
        userEmail: currentUser?.email,
        guestEmail: isGuest ? guestEmail : undefined
      });

      // 4. Open Razorpay Checkout modal
      const options = {
        key: orderData.keyId,
        amount: orderData.amount,
        currency: orderData.currency || 'INR',
        name: 'LucoHire',
        description: `Upgrade to ${planTitle}`,
        order_id: orderData.orderId,
        prefill: {
          name: currentUser?.name || '',
          email: currentUser?.email || guestEmail || '',
          contact: currentUser?.mobile || ''
        },
        theme: {
          color: '#4F46E5'
        },
        handler: async (response: any) => {
          try {
            // 5. Verify payment signature on backend
            const verifyRes = await verifyPaymentSignature({
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
              planName: planTitle,
              planId: plan?.id
            });

            // Guest payment: remember proof of payment and send user to Sign In / Sign Up
            if (isGuest) {
              try {
                localStorage.setItem(PENDING_PAID_KEY, JSON.stringify({
                  razorpay_order_id: response.razorpay_order_id,
                  razorpay_payment_id: response.razorpay_payment_id,
                  razorpay_signature: response.razorpay_signature,
                  planName: planTitle,
                  guestEmail: guestEmail || '',
                  expiresAt: verifyRes?.expiresAt || null,
                }));
              } catch (e) { }
              setHasPendingPaid(true);
              setPlanChoice(null);
              triggerAuthToast('Payment successful! Ab sign in / sign up karein — plan aapke account me apply ho jayega.');
              if (guestIntent === 'register') {
                setIsRoleChooserOpen(true);
              } else {
                setIsAuthOpen(true);
              }
              return;
            }

            // 6. Update local state & storage
            localStorage.setItem('luco_plan_upgraded', 'true');
            localStorage.setItem('luco_is_premium', 'true');
            if (currentUser) {
              const updated = { ...currentUser, plan: planTitle, is_paid: true };
              setCurrentUser(updated);
              try {
                localStorage.setItem('user', JSON.stringify(updated));
                localStorage.setItem('luco_user', JSON.stringify(updated));
              } catch (e) { }
            }
            loadCredits();

            setUpgradeSuccessModal({
              planName: planTitle,
              paymentId: response.razorpay_payment_id,
              expiresAt: verifyRes?.expiresAt || new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
              autoRenew: true,
              userEmail: currentUser?.email || '',
            });
            triggerAuthToast('Payment successful! Plan upgraded.');
          } catch (verifyErr: any) {
            triggerAuthToast(verifyErr.message || 'Payment verification failed. Please contact support.');
          }
        },
        modal: {
          ondismiss: () => {
            setIsPaymentLoading(false);
          }
        }
      };

      const rzp = new (window as any).Razorpay(options);
      rzp.on('payment.failed', (failRes: any) => {
        setIsPaymentLoading(false);
        const reason = failRes.error?.description || 'Transaction cancelled';
        triggerAuthToast(`Payment: ${reason}`);
      });
      setPlanChoice(null);
      rzp.open();
    } catch (err: any) {
      console.error('Payment initiation error:', err);
      triggerAuthToast(err.message || 'Could not initiate payment. Please try again.');
    } finally {
      setIsPaymentLoading(false);
    }
  };

  const triggerAuthToast = (msg: string) => {
    setAuthToast(msg);
    setTimeout(() => setAuthToast(null), 3000);
  };

  // After Sign In / Sign Up: identify the guest payment and apply the plan to the account
  useEffect(() => {
    if (!currentUser || claimingRef.current) return;
    let token = '';
    let raw: string | null = null;
    try {
      token = localStorage.getItem('luco_token') || localStorage.getItem('token') || '';
      raw = localStorage.getItem(PENDING_PAID_KEY);
    } catch { }
    if (!token || !raw) return;

    let pending: any;
    try { pending = JSON.parse(raw); } catch {
      localStorage.removeItem(PENDING_PAID_KEY);
      setHasPendingPaid(false);
      return;
    }

    claimingRef.current = true;
    claimGuestPayment({
      razorpay_order_id: pending.razorpay_order_id,
      razorpay_payment_id: pending.razorpay_payment_id,
      razorpay_signature: pending.razorpay_signature,
    })
      .then((res: any) => {
        localStorage.removeItem(PENDING_PAID_KEY);
        setHasPendingPaid(false);
        localStorage.setItem('luco_plan_upgraded', 'true');
        localStorage.setItem('luco_is_premium', 'true');
        const updated = { ...currentUser, plan: res.plan, is_paid: true, plan_expires_at: res.expiresAt };
        setCurrentUser(updated);
        try {
          localStorage.setItem('user', JSON.stringify(updated));
          localStorage.setItem('luco_user', JSON.stringify(updated));
        } catch { }
        setUpgradeSuccessModal({
          planName: res.plan || pending.planName,
          paymentId: res.paymentId || pending.razorpay_payment_id,
          expiresAt: res.expiresAt || pending.expiresAt,
          autoRenew: true,
          userEmail: currentUser?.email || '',
        });
        triggerAuthToast('Payment identified! Plan aapke account me apply ho gaya.');
      })
      .catch((err: any) => {
        const msg = String(err?.message || '');
        // Permanent failures: stop retrying so the user is not blocked
        if (/already linked|not found|signature/i.test(msg)) {
          localStorage.removeItem(PENDING_PAID_KEY);
          setHasPendingPaid(false);
        }
        triggerAuthToast(msg || 'Could not apply plan. Please contact support with your payment ID.');
      })
      .finally(() => {
        claimingRef.current = false;
      });
  }, [currentUser]);

  const handleLoginSuccess = (data: { token: string; role: string; user: any }) => {
    setCurrentUser(data.user);
    setUserRole(data.role);
    setCandidateData(data.user);
    triggerAuthToast(`Welcome back, ${data.user?.name || 'User'}!`);

    if (pendingPlanToUpgrade) {
      const p = pendingPlanToUpgrade;
      setPendingPlanToUpgrade(null);
      setTimeout(() => {
        handleUpgradePlan(p);
      }, 500);
      return;
    }

    if (data.role === 'recruiter') {
      setIsEmployerDashboardOpen(true);
    } else {
      setIsProfileHomeOpen(true);
    }
  };

  const handleLogout = () => {
    logout();
    setCurrentUser(null);
    setUserRole('');
    setIsUserMenuOpen(false);
    setIsProfileHomeOpen(false);
    setIsEmployerDashboardOpen(false);
    triggerAuthToast('Signed out successfully');
  };

  const searchCardRef = useRef<HTMLDivElement>(null);

  // Sync body scroll when modal or mobile menu is open
  useEffect(() => {
    const isAnyOpen = isAuthOpen || isRoleChooserOpen || isCandidateRegOpen || isRecruiterRegOpen || isProfileHomeOpen || isMobileMenuOpen;
    document.body.style.overflow = isAnyOpen ? 'hidden' : '';
    return () => {
      document.body.style.overflow = '';
    };
  }, [isAuthOpen, isRoleChooserOpen, isCandidateRegOpen, isRecruiterRegOpen, isProfileHomeOpen, isMobileMenuOpen]);

  // Close mobile menu on resize to desktop (>=768px) or on Escape
  useEffect(() => {
    const handleResize = () => {
      if (window.innerWidth >= 768) {
        setIsMobileMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsMobileMenuOpen(false);
      }
    };
    window.addEventListener('resize', handleResize);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  // Close suggest on outside click
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (searchCardRef.current && !searchCardRef.current.contains(e.target as Node)) {
        setSuggestVisible(false);
      }
    }
    document.addEventListener('click', handleClickOutside);
    return () => document.removeEventListener('click', handleClickOutside);
  }, []);

  // Hash & Route listener for direct navigation
  useEffect(() => {
    const handleNavigation = () => {
      const h = window.location.hash.toLowerCase();
      const p = window.location.pathname.toLowerCase();
      if (p === '/admin' || p.startsWith('/admin/') || h === '#admin') {
        setIsAdminOpen(true);
      }
      if (h === '#signin' || h === '#auth' || h === '#login') {
        setIsAuthOpen(true);
      }
      if (h === '#freelancers-page' || h === '#find-freelancer' || h === '#find-freelancers') {
        setIsFreelancersViewOpen(true);
      }
      if (h === '#jobs' || h === '#jobsearch' || h === '#search-jobs') {
        setIsJobsSearchOpen(true);
      }
      if (h === '#resume-check' || h === '#resumecheck' || h === '#resume') {
        setIsResumeCheckOpen(true);
      }
    };
    handleNavigation();
    window.addEventListener('hashchange', handleNavigation);
    window.addEventListener('popstate', handleNavigation);
    return () => {
      window.removeEventListener('hashchange', handleNavigation);
      window.removeEventListener('popstate', handleNavigation);
    };
  }, []);

  const handleBackFromAdmin = () => {
    setIsAdminOpen(false);
    if (window.location.pathname === '/admin' || window.location.pathname.startsWith('/admin')) {
      window.history.pushState(null, '', '/');
    }
    if (window.location.hash === '#admin') {
      window.history.pushState(null, '', ' ');
    }
  };

  const performScroll = (id: string) => {
    let targetId = id;
    if (id === 'frlSection' || id === 'freelancers') targetId = 'freelancerSection';
    if (id === 'how' || id === 'howItWorks') targetId = 'howItWorksSection';
    if (id === 'pricing' || id === 'priceTabs') targetId = 'pricingSection';
    if (id === 'oneFlow') targetId = 'oneFlowSection';
    if (id === 'trust' || id === 'whyLucohire' || id === 'trustSection') targetId = 'trustSection';

    const el = document.getElementById(targetId) || document.getElementById(id);
    if (el) {
      const headerOffset = 76;
      const elementPosition = el.getBoundingClientRect().top;
      const offsetPosition = elementPosition + window.pageYOffset - headerOffset;

      window.scrollTo({
        top: Math.max(0, offsetPosition),
        behavior: 'smooth'
      });
    }
  };

  const scrollTo = (id: string) => {
    if (isResumeCheckOpen || isJobsSearchOpen) {
      setIsResumeCheckOpen(false);
      setIsJobsSearchOpen(false);
      setTimeout(() => {
        performScroll(id);
      }, 80);
      return;
    }
    performScroll(id);
  };

  const highlightMatch = (text: string, val: string) => {
    const idx = text.toLowerCase().indexOf(val.toLowerCase());
    if (idx === -1) return text;
    return (
      <>
        {text.slice(0, idx)}
        <b>{text.slice(idx, idx + val.length)}</b>
        {text.slice(idx + val.length)}
      </>
    );
  };

  const getFilteredSkills = () => {
    const val = searchInputVal.trim().toLowerCase();
    if (!val) return SKILLS.slice(0, 7);
    return SKILLS.filter((x) => x.toLowerCase().includes(val)).slice(0, 7);
  };

  const pickSuggest = (item: string) => {
    setSearchInputVal(item);
    setSuggestVisible(false);
  };

  const toggleFavorite = (id: string) => {
    setFavorites((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const currentPricing = PRICING[pricingTab];

  const planChoiceModalEl = (
    <PlanChoiceModal
      isOpen={!!planChoice}
      planName={planChoice?.name || (planChoice?.badge ? `Paid (${planChoice.badge})` : ((planChoice?.role || pricingTab) === 'recruiter' ? 'Recruiter Pro' : 'Freelancer Verified'))}
      priceLabel={planChoice?.premAmt ? `${planChoice.premAmt}${planChoice.premUnit || ''}` : (planChoice?.price ? String(planChoice.price) : undefined)}
      loading={isPaymentLoading}
      onChoose={(intent, email) => handleUpgradePlan(planChoice, intent, email)}
      onClose={() => setPlanChoice(null)}
    />
  );

  const pendingPaidBannerEl = (hasPendingPaid && !currentUser) ? (
    <div
      style={{
        position: 'fixed', left: 12, right: 12, bottom: 12, zIndex: 9999, maxWidth: 520, margin: '0 auto',
        background: '#181B24', color: '#fff', borderRadius: 14, padding: '12px 14px', display: 'flex',
        alignItems: 'center', gap: 10, fontSize: 13.5, boxShadow: '0 10px 30px rgba(0,0,0,0.3)'
      }}
    >
      <span style={{ flex: 1 }}>Payment received ✓ — sign in ya register karein, plan aapke account me apply ho jayega.</span>
      <button type="button" onClick={() => setIsAuthOpen(true)} style={{ border: 'none', borderRadius: 9, padding: '8px 12px', fontWeight: 600, cursor: 'pointer', background: '#fff', color: '#181B24' }}>Sign in</button>
      <button type="button" onClick={() => setIsRoleChooserOpen(true)} style={{ border: 'none', borderRadius: 9, padding: '8px 12px', fontWeight: 600, cursor: 'pointer', background: '#5B21D6', color: '#fff' }}>Register</button>
    </div>
  ) : null;

  // If Admin Portal is open (/admin or #admin)
  if (isAdminOpen) {
    return <AdminPortal onBackToSite={handleBackFromAdmin} />;
  }

  // Footer service pages (About, Privacy, Terms, ...) managed from Admin → Footer Pages
  if (sitePageSlug) {
    // Leave the page (back to the home page), then optionally run an action once home is rendered
    const leaveSitePage = (after?: () => void) => {
      history.pushState(null, '', window.location.pathname + window.location.search);
      setSitePageSlug(null);
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
      if (after) setTimeout(after, 150);
    };
    return (
      <SitePageView
        slug={sitePageSlug}
        freelancersEnabled={freelancersEnabled}
        currentUser={currentUser}
        navActions={{
          goHome: () => leaveSitePage(),
          goSection: (id) => leaveSitePage(() => scrollTo(id)),
          signIn: () => leaveSitePage(() => setIsAuthOpen(true)),
          signUp: () => leaveSitePage(() => setIsRoleChooserOpen(true)),
          dashboard: () => leaveSitePage(() => {
            setCandidateData(currentUser);
            if (userRole === 'recruiter') setIsEmployerDashboardOpen(true);
            else setIsProfileHomeOpen(true);
          }),
        }}
        footerActions={{
          onLogoClick: () => leaveSitePage(),
          onFindJobs: () => leaveSitePage(() => {
            if (!freelancersEnabled) setIsJobsSearchOpen(true);
            else setIsCandidateRegOpen(true);
          }),
          onCheckResume: () => leaveSitePage(() => setIsResumeCheckOpen(true)),
          onCreateProfile: () => leaveSitePage(() => setIsCandidateRegOpen(true)),
          onPricing: () => leaveSitePage(() => scrollTo('pricingSection')),
          onCandidatePricing: () => leaveSitePage(() => {
            setTargetPricingTab(freelancersEnabled ? 'freelancer' : 'candidate');
            setTimeout(() => performScroll('pricingSection'), 80);
          }),
          onRecruiterPricing: () => leaveSitePage(() => {
            setTargetPricingTab('recruiter');
            setTimeout(() => performScroll('pricingSection'), 80);
          }),
          onPostRequirement: () => leaveSitePage(() => {
            if (currentUser && userRole === 'recruiter') {
              setCandidateData(currentUser);
              setIsEmployerDashboardOpen(true);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            } else {
              setIsRecruiterRegOpen(true);
            }
          }),
          onFindTalent: () => leaveSitePage(() => {
            setIsFreelancersViewOpen(true);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }),
        }}
      />
    );
  }

  // If user clicked "Find Freelancer" / "Find Candidates", open the exact FreelancersView
  if (isFreelancersViewOpen) {
    return (
      <>
        <FreelancersView
          freelancersEnabled={freelancersEnabled}
          onBack={() => {
            setIsFreelancersViewOpen(false);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onOpenAuth={() => setIsAuthOpen(true)}
          onGoToSection={(sectionId) => {
            setIsFreelancersViewOpen(false);
            setTimeout(() => performScroll(sectionId), 80);
          }}
          onOpenRoleChooser={() => setIsRoleChooserOpen(true)}
        />
        <AuthModal
          isOpen={isAuthOpen}
          onClose={() => {
            setIsAuthOpen(false);
            if (window.location.hash === '#signin' || window.location.hash === '#auth') {
              history.replaceState(null, '', ' ');
            }
          }}
          onOpenRoleChooser={() => {
            setIsAuthOpen(false);
            setIsRoleChooserOpen(true);
          }}
          onLoginSuccess={handleLoginSuccess}
        />
        <RoleChooserModal
          isOpen={isRoleChooserOpen}
          onClose={() => setIsRoleChooserOpen(false)}
          onChooseCandidate={() => setIsCandidateRegOpen(true)}
          onChooseRecruiter={() => setIsRecruiterRegOpen(true)}
        />
        {freelancersEnabled ? (
          <CandidateRegistration
            isOpen={isCandidateRegOpen}
            onClose={() => setIsCandidateRegOpen(false)}
            onComplete={(data: any) => {
              setCandidateData(data);
              const u = getCurrentUser() || data;
              setCurrentUser(u);
              setUserRole('candidate');
              setIsCandidateRegOpen(false);
              triggerAuthToast('Profile created successfully!');
              if (pendingPlanToUpgrade) {
                const p = pendingPlanToUpgrade;
                setPendingPlanToUpgrade(null);
                setTimeout(() => {
                  handleUpgradePlan(p);
                }, 500);
              } else {
                setIsProfileHomeOpen(true);
              }
            }}
            onSwitchToRecruiter={() => {
              setIsCandidateRegOpen(false);
              setIsRecruiterRegOpen(true);
            }}
          />
        ) : (
          <CandidateJobRegistration
            isOpen={isCandidateRegOpen}
            onClose={() => setIsCandidateRegOpen(false)}
            onComplete={(data: any) => {
              setCandidateData(data);
              const u = getCurrentUser() || data;
              setCurrentUser(u);
              setUserRole('candidate');
              setIsCandidateRegOpen(false);
              triggerAuthToast('Profile created successfully!');
              if (pendingPlanToUpgrade) {
                const p = pendingPlanToUpgrade;
                setPendingPlanToUpgrade(null);
                setTimeout(() => {
                  handleUpgradePlan(p);
                }, 500);
              } else {
                setIsProfileHomeOpen(true);
              }
            }}
            onSwitchToRecruiter={() => {
              setIsCandidateRegOpen(false);
              setIsRecruiterRegOpen(true);
            }}
          />
        )}
        <RecruiterRegistration
          isOpen={isRecruiterRegOpen}
          onClose={() => setIsRecruiterRegOpen(false)}
          onComplete={(data: any) => {
            setCandidateData(data);
            const u = getCurrentUser() || data;
            setCurrentUser(u);
            setUserRole('recruiter');
            setIsRecruiterRegOpen(false);
            triggerAuthToast('Employer account created successfully!');
            if (pendingPlanToUpgrade) {
              const p = pendingPlanToUpgrade;
              setPendingPlanToUpgrade(null);
              setTimeout(() => {
                handleUpgradePlan(p);
              }, 500);
            } else {
              setIsEmployerDashboardOpen(true);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }
          }}
          onSwitchToCandidate={() => {
            setIsRecruiterRegOpen(false);
            setIsCandidateRegOpen(true);
          }}
        />
        <CandidateDashboard
          isOpen={isProfileHomeOpen}
          userData={candidateData || currentUser || {}}
          onClose={() => setIsProfileHomeOpen(false)}
          onOpenResumeCheck={() => {
            setIsProfileHomeOpen(false);
            setResumeSearchQuery('');
            setIsResumeCheckOpen(true);
            window.scrollTo({ top: 0, behavior: 'instant' });
          }}
          onOpenAuth={() => {
            setIsProfileHomeOpen(false);
            setIsAuthOpen(true);
          }}
          onLogout={handleLogout}
        />
        <EmployerDashboard
          isOpen={isEmployerDashboardOpen}
          userData={candidateData || currentUser || {}}
          onClose={() => setIsEmployerDashboardOpen(false)}
          onOpenAuth={() => {
            setIsEmployerDashboardOpen(false);
            setIsAuthOpen(true);
          }}
          onLogout={handleLogout}
        />

      </>
    );
  }

  // If user clicked "Why am I not getting hired?" or "Start My Resume Check", open the exact Resume Analyzer
  if (isResumeCheckOpen) {
    return (
      <>
        <LiveStatsTopBar />
        <ResumeAnalyzerView
          currentUser={currentUser}
          userRole={userRole}
          onLogout={handleLogout}
          onOpenProfile={() => setIsProfileHomeOpen(true)}
          onOpenEmployerDashboard={() => setIsEmployerDashboardOpen(true)}
          onBack={() => {
            setIsResumeCheckOpen(false);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onGoToFreelancers={() => {
            setIsResumeCheckOpen(false);
            setTimeout(() => {
              const el = document.getElementById('freelancerSection');
              if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }, 100);
          }}
          onOpenCandidateReg={() => setIsCandidateRegOpen(true)}
          onOpenJobsSearch={() => {
            setIsResumeCheckOpen(false);
            setIsJobsSearchOpen(true);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onOpenResumeAnalyzer={() => {
            setIsJobsSearchOpen(false);
            setIsResumeCheckOpen(true);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onOpenRoleChooser={() => setIsRoleChooserOpen(true)}
          onOpenAuth={() => setIsAuthOpen(true)}
          onGoToPricing={() => {
            setIsResumeCheckOpen(false);
            window.location.hash = 'pricingSection';
            setTimeout(() => {
              performScroll('pricingSection');
            }, 80);
          }}
          onUpgradePlan={handleUpgradePlan}
        />
        <AuthModal
          isOpen={isAuthOpen}
          onClose={() => {
            setIsAuthOpen(false);
            if (window.location.hash === '#signin' || window.location.hash === '#auth') {
              history.replaceState(null, '', ' ');
            }
          }}
          onOpenRoleChooser={() => {
            setIsAuthOpen(false);
            setIsRoleChooserOpen(true);
          }}
          onLoginSuccess={handleLoginSuccess}
        />
        <RoleChooserModal
          isOpen={isRoleChooserOpen}
          onClose={() => setIsRoleChooserOpen(false)}
          onChooseCandidate={() => setIsCandidateRegOpen(true)}
          onChooseRecruiter={() => setIsRecruiterRegOpen(true)}
        />
        {freelancersEnabled ? (
          <CandidateRegistration
            isOpen={isCandidateRegOpen}
            onClose={() => setIsCandidateRegOpen(false)}
            onComplete={(data: any) => {
              setCandidateData(data);
              const u = getCurrentUser() || data;
              setCurrentUser(u);
              setUserRole('candidate');
              setIsCandidateRegOpen(false);
              triggerAuthToast('Profile created successfully!');
              if (pendingPlanToUpgrade) {
                const p = pendingPlanToUpgrade;
                setPendingPlanToUpgrade(null);
                setTimeout(() => {
                  handleUpgradePlan(p);
                }, 500);
              } else {
                setIsProfileHomeOpen(true);
              }
            }}
            onSwitchToRecruiter={() => {
              setIsCandidateRegOpen(false);
              setIsRecruiterRegOpen(true);
            }}
          />
        ) : (
          <CandidateJobRegistration
            isOpen={isCandidateRegOpen}
            onClose={() => setIsCandidateRegOpen(false)}
            onComplete={(data: any) => {
              setCandidateData(data);
              const u = getCurrentUser() || data;
              setCurrentUser(u);
              setUserRole('candidate');
              setIsCandidateRegOpen(false);
              triggerAuthToast('Profile created successfully!');
              if (pendingPlanToUpgrade) {
                const p = pendingPlanToUpgrade;
                setPendingPlanToUpgrade(null);
                setTimeout(() => {
                  handleUpgradePlan(p);
                }, 500);
              } else {
                setIsProfileHomeOpen(true);
              }
            }}
            onSwitchToRecruiter={() => {
              setIsCandidateRegOpen(false);
              setIsRecruiterRegOpen(true);
            }}
          />
        )}
        <RecruiterRegistration
          isOpen={isRecruiterRegOpen}
          onClose={() => setIsRecruiterRegOpen(false)}
          onComplete={(data: any) => {
            setCandidateData(data);
            const u = getCurrentUser() || data;
            setCurrentUser(u);
            setUserRole('recruiter');
            setIsRecruiterRegOpen(false);
            triggerAuthToast('Employer account created successfully!');
            if (pendingPlanToUpgrade) {
              const p = pendingPlanToUpgrade;
              setPendingPlanToUpgrade(null);
              setTimeout(() => {
                handleUpgradePlan(p);
              }, 500);
            } else {
              setIsEmployerDashboardOpen(true);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }
          }}
          onSwitchToCandidate={() => {
            setIsRecruiterRegOpen(false);
            setIsCandidateRegOpen(true);
          }}
        />
        <CandidateDashboard
          isOpen={isProfileHomeOpen}
          userData={candidateData || currentUser || {}}
          onClose={() => setIsProfileHomeOpen(false)}
          onOpenResumeCheck={() => {
            setIsProfileHomeOpen(false);
            setResumeSearchQuery('');
            setIsResumeCheckOpen(true);
            window.scrollTo({ top: 0, behavior: 'instant' });
          }}
          onOpenAuth={() => {
            setIsProfileHomeOpen(false);
            setIsAuthOpen(true);
          }}
          onLogout={handleLogout}
        />
        <EmployerDashboard
          isOpen={isEmployerDashboardOpen}
          userData={candidateData || currentUser || {}}
          onClose={() => setIsEmployerDashboardOpen(false)}
          onOpenAuth={() => {
            setIsEmployerDashboardOpen(false);
            setIsAuthOpen(true);
          }}
          onLogout={handleLogout}
        />

        {/* PLAN UPGRADE SUCCESS MODAL */}
        {planChoiceModalEl}
        {pendingPaidBannerEl}
        <UpgradeSuccessModal
          isOpen={!!upgradeSuccessModal}
          planName={upgradeSuccessModal?.planName || 'LucoHire Plan'}
          paymentId={upgradeSuccessModal?.paymentId}
          expiresAt={upgradeSuccessModal?.expiresAt}
          initialAutoRenew={upgradeSuccessModal?.autoRenew ?? true}
          userEmail={upgradeSuccessModal?.userEmail || currentUser?.email}
          onClose={() => setUpgradeSuccessModal(null)}
          continueLabel="Continue to Report →"
          onContinue={() => setUpgradeSuccessModal(null)}
        />
      </>
    );
  }



  return (
    <div className="app landing-desktop-app">
      <LiveStatsTopBar />
      {/* HEADER */}
      <header className="header">
        <div className="header-inner">
          <div className="header-left">
            <button
              className="icon-btn mobile-menu-btn"
              aria-label={isMobileMenuOpen ? "Close navigation menu" : "Open navigation menu"}
              title={isMobileMenuOpen ? "Close navigation menu" : "Open navigation menu"}
              onClick={() => setIsMobileMenuOpen(prev => !prev)}
            >
              {isMobileMenuOpen ? (
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              ) : (
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                  <line x1="3" y1="6" x2="21" y2="6" />
                  <line x1="3" y1="12" x2="21" y2="12" />
                  <line x1="3" y1="18" x2="21" y2="18" />
                </svg>
              )}
            </button>
            <div
              className="logo"
              onClick={() => {
                setIsResumeCheckOpen(false);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}
            >
              <div style={{ width: '28px', height: '28px', borderRadius: '7px', background: '#FFFFFF', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 1px 3px rgba(0,0,0,0.1)', border: '1px solid #E5E7EB', flexShrink: 0 }}>
                <LucoLogo size={20} />
              </div>
              <div>
                <span className="luco">Luco</span>
                <span className="hire">Hire</span>
              </div>
            </div>
          </div>

          <nav className="header-desktop-nav">
            {freelancersEnabled && (
              <a href="#freelancers" onClick={(e) => { e.preventDefault(); scrollTo('freelancerSection'); }}>Freelancers</a>
            )}
            <a href="#howItWorks" onClick={(e) => { e.preventDefault(); scrollTo('howItWorksSection'); }}>How it works</a>
            <a href="#oneFlow" onClick={(e) => { e.preventDefault(); scrollTo('oneFlowSection'); }}>Job-ready path</a>
            <a href="#pricing" onClick={(e) => { e.preventDefault(); scrollTo('pricingSection'); }}>Free vs Paid</a>
          </nav>

          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            {currentUser ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                {userRole !== 'recruiter' && creditBalance && (creditBalance.hasPlan || (creditBalance.credits_total ?? 0) > 0) && (
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      background: (creditBalance.credits_remaining ?? 0) > 0 ? '#EEF2FF' : '#FEF2F2',
                      color: (creditBalance.credits_remaining ?? 0) > 0 ? '#4F46E5' : '#DC2626',
                      border: `1px solid ${(creditBalance.credits_remaining ?? 0) > 0 ? '#C7D2FE' : '#FCA5A5'}`,
                      borderRadius: '16px',
                      padding: '4px 10px',
                      fontSize: '12px',
                      fontWeight: 700,
                    }}
                    title="Your remaining scan & check attempts"
                  >
                    <span>🎯</span>
                    <span>{creditBalance.credits_remaining} attempts left</span>
                  </span>
                )}
                <div style={{ position: 'relative' }}>
                <button
                  type="button"
                  onClick={() => setIsUserMenuOpen(!isUserMenuOpen)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    background: '#F5F3FF',
                    border: '1.5px solid #DDD6FE',
                    padding: '6px 14px 6px 8px',
                    borderRadius: '24px',
                    cursor: 'pointer',
                    fontFamily: 'inherit',
                    transition: 'all 0.15s ease'
                  }}
                  title="My Account"
                >
                  <div style={{
                    width: '26px',
                    height: '26px',
                    borderRadius: '50%',
                    background: 'linear-gradient(135deg, #1B4FE0, #5B21D6)',
                    color: '#fff',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontWeight: 700,
                    fontSize: '12px'
                  }}>
                    {(currentUser.name || 'U')[0].toUpperCase()}
                  </div>
                  <span style={{ fontSize: '13.5px', fontWeight: 600, color: '#181B24' }}>
                    {currentUser.name?.split(' ')[0] || 'Account'}
                  </span>
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#6B7280" strokeWidth="2.5">
                    <polyline points="6 9 12 15 18 9" />
                  </svg>
                </button>

                {isUserMenuOpen && (
                  <>
                    <div
                      style={{ position: 'fixed', inset: 0, zIndex: 998 }}
                      onClick={() => setIsUserMenuOpen(false)}
                    />
                    <div style={{
                      position: 'absolute',
                      right: 0,
                      top: 'calc(100% + 8px)',
                      background: '#FFFFFF',
                      borderRadius: '12px',
                      boxShadow: '0 12px 30px rgba(0,0,0,0.15), 0 2px 8px rgba(0,0,0,0.06)',
                      border: '1px solid #E5E7EB',
                      width: '230px',
                      zIndex: 999,
                      padding: '8px'
                    }}>
                      <div style={{ padding: '8px 10px', borderBottom: '1px solid #F3F4F6', marginBottom: '4px' }}>
                        <div style={{ fontSize: '13.5px', fontWeight: 700, color: '#111827', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {currentUser.name}
                        </div>
                        <div style={{ fontSize: '11.5px', color: '#6B7280', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {currentUser.email}
                        </div>
                        <span style={{
                          display: 'inline-block',
                          marginTop: '4px',
                          fontSize: '10.5px',
                          fontWeight: 700,
                          textTransform: 'uppercase',
                          letterSpacing: '0.04em',
                          background: userRole === 'recruiter' ? '#FEF3C7' : '#EDE9FE',
                          color: userRole === 'recruiter' ? '#92400E' : '#5B21D6',
                          padding: '2px 7px',
                          borderRadius: '4px'
                        }}>
                          {userRole === 'recruiter' ? 'Recruiter' : (freelancersEnabled ? 'Freelancer' : 'Candidate')}
                        </span>
                      </div>

                      {creditBalance && (creditBalance.hasPlan || (creditBalance.credits_total ?? 0) > 0) && (
                        <div style={{ padding: '6px 10px', background: '#F8FAFC', borderRadius: '8px', margin: '4px 0 6px', border: '1px solid #E2E8F0', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                          <span style={{ fontSize: '11.5px', color: '#64748B', fontWeight: 600 }}>Attempts left:</span>
                          <span style={{ fontSize: '12px', fontWeight: 800, color: (creditBalance?.credits_remaining ?? 0) > 0 ? '#4F46E5' : '#DC2626' }}>
                            {creditBalance.credits_remaining} / {creditBalance.credits_total}
                          </span>
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          setIsUserMenuOpen(false);
                          if (userRole === 'recruiter') {
                            setCandidateData(currentUser);
                            setIsEmployerDashboardOpen(true);
                          } else {
                            setCandidateData(currentUser);
                            setIsProfileHomeOpen(true);
                          }
                        }}
                        style={{
                          width: '100%',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '8px',
                          padding: '9px 10px',
                          border: 'none',
                          background: 'transparent',
                          borderRadius: '8px',
                          fontSize: '13px',
                          fontWeight: 600,
                          color: '#374151',
                          cursor: 'pointer',
                          textAlign: 'left'
                        }}
                        onMouseEnter={(e) => (e.currentTarget.style.background = '#F3F4F6')}
                        onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                      >
                        <span>📊</span> Open Dashboard
                      </button>

                      <div style={{ height: '1px', background: '#F3F4F6', margin: '4px 0' }} />

                      <button
                        type="button"
                        onClick={handleLogout}
                        style={{
                          width: '100%',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '8px',
                          padding: '9px 10px',
                          border: 'none',
                          background: 'transparent',
                          borderRadius: '8px',
                          fontSize: '13px',
                          fontWeight: 600,
                          color: '#DC2626',
                          cursor: 'pointer',
                          textAlign: 'left'
                        }}
                        onMouseEnter={(e) => (e.currentTarget.style.background = '#FEE2E2')}
                        onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                      >
                        <span>🚪</span> Sign Out
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>
          ) : (
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <button
                  type="button"
                  onClick={() => setIsAuthOpen(true)}
                  style={{
                    padding: '7px 15px',
                    border: '1.5px solid #E5E7EB',
                    background: '#FFFFFF',
                    color: '#374151',
                    borderRadius: '8px',
                    fontSize: '13.5px',
                    fontWeight: 600,
                    cursor: 'pointer',
                    transition: 'all 0.15s ease'
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.borderColor = '#D1D5DB';
                    e.currentTarget.style.background = '#F9FAFB';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.borderColor = '#E5E7EB';
                    e.currentTarget.style.background = '#FFFFFF';
                  }}
                >
                  Sign In
                </button>

                <button
                  type="button"
                  onClick={() => setIsRoleChooserOpen(true)}
                  style={{
                    padding: '7px 15px',
                    border: 'none',
                    background: 'var(--violet-700, #4A3AE0)',
                    color: '#FFFFFF',
                    borderRadius: '8px',
                    fontSize: '13.5px',
                    fontWeight: 600,
                    cursor: 'pointer',
                    boxShadow: '0 2px 8px rgba(74, 58, 224, 0.25)',
                    transition: 'transform 0.15s ease, box-shadow 0.15s ease, filter 0.15s ease'
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.filter = 'brightness(1.06)';
                    e.currentTarget.style.transform = 'translateY(-1px)';
                    e.currentTarget.style.boxShadow = '0 18px 30px -10px rgba(74, 58, 224, 0.55)';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.filter = 'none';
                    e.currentTarget.style.transform = 'none';
                    e.currentTarget.style.boxShadow = '0 2px 8px rgba(74, 58, 224, 0.25)';
                  }}
                >
                  Sign Up
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* MOBILE NAVIGATION DRAWER */}
      <div
        className={`mobile-drawer-overlay ${isMobileMenuOpen ? 'open' : ''}`}
        onClick={() => setIsMobileMenuOpen(false)}
        aria-hidden={!isMobileMenuOpen}
      >
        <div
          className="mobile-drawer"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Drawer Header */}
          <div className="mobile-drawer-header">
            <div
              className="logo"
              onClick={() => {
                setIsMobileMenuOpen(false);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}
            >
              <div style={{ width: '28px', height: '28px', borderRadius: '7px', background: '#FFFFFF', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 1px 3px rgba(0,0,0,0.1)', border: '1px solid #E5E7EB', flexShrink: 0 }}>
                <LucoLogo size={20} />
              </div>
              <div>
                <span className="luco" style={{ fontWeight: 800, fontSize: '18px', color: 'var(--ink)' }}>Luco</span>
                <span className="hire" style={{ fontWeight: 800, fontSize: '18px', color: 'var(--violet-700)' }}>Hire</span>
              </div>
            </div>

            <button
              className="mobile-drawer-close"
              onClick={() => setIsMobileMenuOpen(false)}
              aria-label="Close menu"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          </div>

          {/* Drawer Scrollable Content */}
          <div className="mobile-drawer-body">
            {/* Featured Banner / Resume Checker */}
            <div
              className="mobile-drawer-banner"
              onClick={() => {
                setIsMobileMenuOpen(false);
                setResumeSearchQuery('');
                setIsResumeCheckOpen(true);
                window.scrollTo({ top: 0, behavior: 'instant' });
              }}
            >
              <div className="banner-tag">FREE AI TOOL</div>
              <div className="banner-title">Why am I not getting hired?</div>
              <div className="banner-sub">Get instant ATS score & fix-it list →</div>
            </div>

            {/* Navigation Links */}
            <div className="mobile-drawer-label">EXPLORE PLATFORM</div>
            <nav className="mobile-drawer-links">
              {freelancersEnabled && (
                <a
                  href="#freelancers"
                  className="mobile-nav-link"
                  onClick={(e) => {
                    e.preventDefault();
                    setIsMobileMenuOpen(false);
                    scrollTo('freelancerSection');
                  }}
                >
                  <span className="nav-icon">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                      <circle cx="9" cy="7" r="4" />
                      <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
                      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
                    </svg>
                  </span>
                  <div className="nav-info">
                    <span className="nav-title">Freelancers</span>
                    <span className="nav-desc">Browse 6,200+ verified talent</span>
                  </div>
                  <span className="nav-arrow">›</span>
                </a>
              )}

              <a
                href="#howItWorks"
                className="mobile-nav-link"
                onClick={(e) => {
                  e.preventDefault();
                  setIsMobileMenuOpen(false);
                  scrollTo('howItWorksSection');
                }}
              >
                <span className="nav-icon">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="10" />
                    <polyline points="12 6 12 12 16 14" />
                  </svg>
                </span>
                <div className="nav-info">
                  <span className="nav-title">How LucoHire Works</span>
                  <span className="nav-desc">For job seekers & recruiters</span>
                </div>
                <span className="nav-arrow">›</span>
              </a>

              <a
                href="#oneFlow"
                className="mobile-nav-link"
                onClick={(e) => {
                  e.preventDefault();
                  setIsMobileMenuOpen(false);
                  scrollTo('oneFlowSection');
                }}
              >
                <span className="nav-icon">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
                  </svg>
                </span>
                <div className="nav-info">
                  <span className="nav-title">Job-Ready Path</span>
                  <span className="nav-desc">5-step guided preparation flow</span>
                </div>
                <span className="nav-arrow">›</span>
              </a>

              <a
                href="#pricing"
                className="mobile-nav-link"
                onClick={(e) => {
                  e.preventDefault();
                  setIsMobileMenuOpen(false);
                  scrollTo('pricingSection');
                }}
              >
                <span className="nav-icon">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="2" y="5" width="20" height="14" rx="2" />
                    <line x1="2" y1="10" x2="22" y2="10" />
                  </svg>
                </span>
                <div className="nav-info">
                  <span className="nav-title">Free vs Paid</span>
                  <span className="nav-desc">Compare plans & pricing</span>
                </div>
                <span className="nav-arrow">›</span>
              </a>

              <a
                href="#trust"
                className="mobile-nav-link"
                onClick={(e) => {
                  e.preventDefault();
                  setIsMobileMenuOpen(false);
                  scrollTo('trustSection');
                }}
              >
                <span className="nav-icon">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                  </svg>
                </span>
                <div className="nav-info">
                  <span className="nav-title">Why LucoHire</span>
                  <span className="nav-desc">98% response rate, 4.7★ trust</span>
                </div>
                <span className="nav-arrow">›</span>
              </a>
            </nav>

            {/* Quick Action Buttons */}
            <div className="mobile-drawer-label">QUICK ACTIONS</div>
            <div className="mobile-drawer-btns">
              {freelancersEnabled ? (
                <>
                  <button
                    className="mobile-action-btn secondary"
                    onClick={() => {
                      setIsMobileMenuOpen(false);
                      setIsFreelancersViewOpen(true);
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                      <circle cx="11" cy="11" r="8" />
                      <line x1="21" y1="21" x2="16.65" y2="16.65" />
                    </svg>
                    Find Freelancer
                  </button>

                  <button
                    className="mobile-action-btn secondary"
                    onClick={() => {
                      setIsMobileMenuOpen(false);
                      setIsCandidateRegOpen(true);
                    }}
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                      <line x1="12" y1="5" x2="12" y2="19" />
                      <line x1="5" y1="12" x2="19" y2="12" />
                    </svg>
                    Register as Freelancer
                  </button>
                </>
              ) : (
                <>
                  <button
                    className="mobile-action-btn secondary"
                    onClick={() => {
                      setIsMobileMenuOpen(false);
                      setJobsSearchQuery('');
                      setIsJobsSearchOpen(true);
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                      <circle cx="11" cy="11" r="8" />
                      <line x1="21" y1="21" x2="16.65" y2="16.65" />
                    </svg>
                    Find Jobs
                  </button>

                  <button
                    className="mobile-action-btn secondary"
                    onClick={() => {
                      setIsMobileMenuOpen(false);
                      setIsCandidateRegOpen(true);
                    }}
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                      <line x1="12" y1="5" x2="12" y2="19" />
                      <line x1="5" y1="12" x2="19" y2="12" />
                    </svg>
                    Register as Candidate
                  </button>
                </>
              )}

              <button
                className="mobile-action-btn outline"
                onClick={() => {
                  setIsMobileMenuOpen(false);
                  setIsRecruiterRegOpen(true);
                }}
              >
                Post a Requirement (Hire)
              </button>
            </div>
          </div>

          {/* Drawer Footer Account Section */}
          <div className="mobile-drawer-footer">
            {currentUser ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', width: '100%' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '10px 12px', background: '#F5F3FF', borderRadius: '12px', border: '1px solid #DDD6FE' }}>
                  <div style={{
                    width: '34px',
                    height: '34px',
                    borderRadius: '50%',
                    background: 'linear-gradient(135deg, #1B4FE0, #5B21D6)',
                    color: '#fff',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontWeight: 700,
                    fontSize: '14px'
                  }}>
                    {(currentUser.name || 'U')[0].toUpperCase()}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: '14px', color: '#111827', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {currentUser.name}
                    </div>
                    <div style={{ fontSize: '11.5px', color: '#5B21D6', fontWeight: 600 }}>
                      {userRole === 'recruiter' ? 'Recruiter Account' : (freelancersEnabled ? 'Freelancer Account' : 'Candidate Account')}
                    </div>
                  </div>
                </div>

                <button
                  className="mobile-action-btn secondary"
                  onClick={() => {
                    setIsMobileMenuOpen(false);
                    if (userRole === 'recruiter') {
                      setCandidateData(currentUser);
                      setIsEmployerDashboardOpen(true);
                    } else {
                      setCandidateData(currentUser);
                      setIsProfileHomeOpen(true);
                    }
                  }}
                  style={{ width: '100%' }}
                >
                  Go to Dashboard
                </button>

                <button
                  className="mobile-action-btn outline"
                  onClick={() => {
                    setIsMobileMenuOpen(false);
                    handleLogout();
                  }}
                  style={{ width: '100%', borderColor: '#FCA5A5', color: '#DC2626' }}
                >
                  Sign Out
                </button>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', width: '100%' }}>
                <button
                  className="mobile-account-btn"
                  onClick={() => {
                    setIsMobileMenuOpen(false);
                    setIsAuthOpen(true);
                  }}
                >
                  <span className="account-avatar">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                      <circle cx="12" cy="8" r="4" />
                      <path d="M4 21c0-4 4-6 8-6s8 2 8 6" />
                    </svg>
                  </span>
                  <div className="account-meta">
                    <span className="account-title">Sign In</span>
                    <span className="account-sub">Access your jobs & profile</span>
                  </div>
                  <span className="account-arrow">→</span>
                </button>
                <button
                  className="mobile-action-btn outline"
                  onClick={() => {
                    setIsMobileMenuOpen(false);
                    setIsRoleChooserOpen(true);
                  }}
                  style={{ width: '100%' }}
                >
                  Create Account (Sign Up)
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* MAIN CONTENT AREA: JOBS SEARCH OR LANDING PAGE */}
      {isJobsSearchOpen ? (
        <ResumeCheckView
          initialSearch={jobsSearchQuery}
          currentUser={currentUser}
          userRole={userRole}
          onUpgradePlan={handleUpgradePlan}
          onLogout={handleLogout}
          onOpenProfile={() => setIsProfileHomeOpen(true)}
          onOpenEmployerDashboard={() => setIsEmployerDashboardOpen(true)}
          onBack={() => {
            setIsJobsSearchOpen(false);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onGoToFreelancers={() => {
            setIsJobsSearchOpen(false);
            setTimeout(() => {
              const el = document.getElementById('freelancerSection');
              if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }, 100);
          }}
          onOpenCandidateReg={() => setIsCandidateRegOpen(true)}
          onOpenJobsSearch={() => {
            setIsResumeCheckOpen(false);
            setIsJobsSearchOpen(true);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onOpenResumeAnalyzer={() => {
            setIsJobsSearchOpen(false);
            setIsResumeCheckOpen(true);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onOpenRoleChooser={() => setIsRoleChooserOpen(true)}
          onOpenAuth={() => setIsAuthOpen(true)}
          onGoToPricing={() => {
            setIsJobsSearchOpen(false);
            window.location.hash = 'pricingSection';
            setTimeout(() => {
              performScroll('pricingSection');
            }, 80);
          }}
        />
      ) : (
        <LandingPage
          freelancersEnabled={freelancersEnabled}
          onOpenResumeCheck={(q?: any) => {
            setIsResumeCheckOpen(true);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onOpenJobsSearch={(q?: any) => {
            const query = typeof q === 'string' ? q : '';
            setJobsSearchQuery(query);
            setIsJobsSearchOpen(true);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onOpenRoleChooser={() => setIsRoleChooserOpen(true)}
          onOpenFreelancerSearch={() => {
            setIsFreelancersViewOpen(true);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          currentUser={currentUser}
          onUpgradePlan={handleUpgradePlan}
          targetPricingTab={targetPricingTab}
        />
      )}

      {/* PLAN UPGRADE SUCCESS MODAL */}
      {planChoiceModalEl}
      {pendingPaidBannerEl}
      <UpgradeSuccessModal
        isOpen={!!upgradeSuccessModal}
        planName={upgradeSuccessModal?.planName || 'LucoHire Plan'}
        paymentId={upgradeSuccessModal?.paymentId}
        expiresAt={upgradeSuccessModal?.expiresAt}
        initialAutoRenew={upgradeSuccessModal?.autoRenew ?? true}
        userEmail={upgradeSuccessModal?.userEmail || currentUser?.email}
        onClose={() => setUpgradeSuccessModal(null)}
        continueLabel="Go to Resume Check →"
        onContinue={() => {
          setUpgradeSuccessModal(null);
          setIsResumeCheckOpen(true);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />

      {/* USES FINISHED / CREDITS EXHAUSTED MODAL */}
      {isUsesFinishedModalOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 99999,
            background: 'rgba(15, 23, 42, 0.65)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px'
          }}
          onClick={() => setIsUsesFinishedModalOpen(false)}
        >
          <div
            style={{
              background: '#FFFFFF',
              borderRadius: '20px',
              maxWidth: '460px',
              width: '100%',
              padding: '28px 24px',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
              textAlign: 'center',
              position: 'relative'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ width: '56px', height: '56px', borderRadius: '50%', background: '#FEF2F2', border: '2px solid #FEE2E2', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px', fontSize: '26px' }}>
              🎯
            </div>
            <h3 style={{ fontSize: '20px', fontWeight: 800, color: '#111827', margin: '0 0 8px' }}>
              Your uses are finished, please upgrade your plan.
            </h3>
            <p style={{ fontSize: '14px', color: '#6B7280', lineHeight: 1.5, margin: '0 0 20px' }}>
              Aapke plan ke attempts complete ho chuke hain (0 attempts left). Naye ATS Resume scans aur checks ke liye apna plan upgrade karein.
            </p>
            <div style={{ display: 'flex', gap: '10px', justifyContent: 'center' }}>
              <button
                type="button"
                onClick={() => setIsUsesFinishedModalOpen(false)}
                style={{
                  padding: '10px 18px',
                  borderRadius: '10px',
                  border: '1px solid #D1D5DB',
                  background: '#FFFFFF',
                  color: '#374151',
                  fontWeight: 600,
                  fontSize: '14px',
                  cursor: 'pointer'
                }}
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsUsesFinishedModalOpen(false);
                  setIsResumeCheckOpen(false);
                  setTimeout(() => {
                    const el = document.getElementById('pricingSection');
                    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }, 100);
                }}
                style={{
                  padding: '10px 22px',
                  borderRadius: '10px',
                  border: 'none',
                  background: 'var(--violet-700, #4F46E5)',
                  color: '#FFFFFF',
                  fontWeight: 700,
                  fontSize: '14px',
                  cursor: 'pointer',
                  boxShadow: '0 4px 12px rgba(79, 70, 229, 0.3)'
                }}
              >
                Upgrade Plan →
              </button>
            </div>
          </div>
        </div>
      )}



      {/* FOOTER */}
      <SiteFooter
        freelancersEnabled={freelancersEnabled}
        onLogoClick={() => {
          setIsResumeCheckOpen(false);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onFindJobs={() => {
          if (!freelancersEnabled) {
            setIsJobsSearchOpen(true);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          } else {
            setIsCandidateRegOpen(true);
          }
        }}
        onCheckResume={() => {
          setIsResumeCheckOpen(true);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onCreateProfile={() => setIsCandidateRegOpen(true)}
        onPricing={() => scrollTo('pricingSection')}
        onCandidatePricing={() => {
          setTargetPricingTab(freelancersEnabled ? 'freelancer' : 'candidate');
          scrollTo('pricingSection');
        }}
        onRecruiterPricing={() => {
          setTargetPricingTab('recruiter');
          scrollTo('pricingSection');
        }}
        onPostRequirement={() => {
          if (currentUser && userRole === 'recruiter') {
            setCandidateData(currentUser);
            setIsEmployerDashboardOpen(true);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          } else {
            setIsRecruiterRegOpen(true);
          }
        }}
        onFindTalent={() => {
          setIsFreelancersViewOpen(true);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />

      {/* AUTH & REGISTRATION MODALS (Linked to account & user actions) */}
      <AuthModal
        isOpen={isAuthOpen}
        onClose={() => setIsAuthOpen(false)}
        onOpenRoleChooser={() => setIsRoleChooserOpen(true)}
        onLoginSuccess={handleLoginSuccess}
      />

      <RoleChooserModal
        isOpen={isRoleChooserOpen}
        onClose={() => setIsRoleChooserOpen(false)}
        onChooseCandidate={() => setIsCandidateRegOpen(true)}
        onChooseRecruiter={() => setIsRecruiterRegOpen(true)}
      />

      {freelancersEnabled ? (
        <CandidateRegistration
          isOpen={isCandidateRegOpen}
          onClose={() => setIsCandidateRegOpen(false)}
          onComplete={(data: any) => {
            setCandidateData(data);
            const u = getCurrentUser() || data;
            setCurrentUser(u);
            setUserRole('candidate');
            setIsCandidateRegOpen(false);
            setIsProfileHomeOpen(true);
            triggerAuthToast('Profile created successfully!');
          }}
          onSwitchToRecruiter={() => {
            setIsCandidateRegOpen(false);
            setIsRecruiterRegOpen(true);
          }}
        />
      ) : (
        <CandidateJobRegistration
          isOpen={isCandidateRegOpen}
          onClose={() => setIsCandidateRegOpen(false)}
          onComplete={(data: any) => {
            setCandidateData(data);
            const u = getCurrentUser() || data;
            setCurrentUser(u);
            setUserRole('candidate');
            setIsCandidateRegOpen(false);
            setIsProfileHomeOpen(true);
            triggerAuthToast('Profile created successfully!');
          }}
          onSwitchToRecruiter={() => {
            setIsCandidateRegOpen(false);
            setIsRecruiterRegOpen(true);
          }}
        />
      )}

      <RecruiterRegistration
        isOpen={isRecruiterRegOpen}
        onClose={() => setIsRecruiterRegOpen(false)}
        onComplete={(data: any) => {
          setCandidateData(data);
          const u = getCurrentUser() || data;
          setCurrentUser(u);
          setUserRole('recruiter');
          setIsRecruiterRegOpen(false);
          setIsEmployerDashboardOpen(true);
          window.scrollTo({ top: 0, behavior: 'smooth' });
          triggerAuthToast('Employer account created successfully!');
        }}
        onSwitchToCandidate={() => {
          setIsRecruiterRegOpen(false);
          setIsCandidateRegOpen(true);
        }}
      />

      <CandidateDashboard
        isOpen={isProfileHomeOpen}
        userData={candidateData || currentUser || {}}
        onClose={() => setIsProfileHomeOpen(false)}
        onOpenResumeCheck={() => {
          setIsProfileHomeOpen(false);
          setResumeSearchQuery('');
          setIsResumeCheckOpen(true);
          window.scrollTo({ top: 0, behavior: 'instant' });
        }}
        onOpenAuth={() => {
          setIsProfileHomeOpen(false);
          setIsAuthOpen(true);
        }}
        onLogout={handleLogout}
      />

      <EmployerDashboard
        isOpen={isEmployerDashboardOpen}
        userData={candidateData || currentUser || {}}
        onClose={() => setIsEmployerDashboardOpen(false)}
        onOpenAuth={() => {
          setIsEmployerDashboardOpen(false);
          setIsAuthOpen(true);
        }}
        onLogout={handleLogout}
      />

      {/* Global Auth Status Toast Notification */}
      {authToast && (
        <div style={{
          position: 'fixed',
          bottom: '24px',
          right: '24px',
          background: '#181B24',
          color: '#FFFFFF',
          padding: '12px 22px',
          borderRadius: '12px',
          fontSize: '14px',
          fontWeight: 600,
          zIndex: 99999,
          boxShadow: '0 8px 24px rgba(0,0,0,0.35)',
          display: 'flex',
          alignItems: 'center',
          gap: '10px',
          border: '1px solid rgba(255,255,255,0.1)'
        }}>
          <span style={{ fontSize: '16px' }}>✨</span> {authToast}
        </div>
      )}

    </div>
  );
}
