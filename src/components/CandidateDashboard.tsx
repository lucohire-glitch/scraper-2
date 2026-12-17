import React, { useState, useEffect, useRef } from 'react';
import './CandidateDashboard.css';
import { LucoBrand } from './LucoLogo';
import { loadSecondaryFonts } from '../utils/editorFonts';
import { getPublicPlans, PlanItem, fetchUserSubscriptions, SubscriptionItem, UserSubscriptionResponse, createPaymentOrder, verifyPaymentSignature, loadRazorpayScript, getRazorpayKeyId, toggleAutoRenewSubscription, getMyAdminMessages, markAdminMessageRead } from '../api';

interface CandidateDashboardProps {
  isOpen: boolean;
  userData?: any;
  onClose: () => void;
  onOpenResumeCheck?: () => void;
  onOpenAuth?: () => void;
  onLogout?: () => void;
}

export default function CandidateDashboard({ isOpen, userData, onClose, onOpenResumeCheck, onOpenAuth, onLogout }: CandidateDashboardProps) {
  const [currentView, setCurrentView] = useState<'dashboard' | 'leads' | 'jobs' | 'resume' | 'signup'>('dashboard');
  const [userSubscription, setUserSubscription] = useState<UserSubscriptionResponse | null>(null);
  const [isLoadingSub, setIsLoadingSub] = useState(false);
  const [selectedReceipt, setSelectedReceipt] = useState<SubscriptionItem | null>(null);
  const [isUpgradingPlan, setIsUpgradingPlan] = useState(false);
  const [isTogglingAutoRenew, setIsTogglingAutoRenew] = useState(false);
  const [confirmCancelAutoRenewModal, setConfirmCancelAutoRenewModal] = useState(false);
  const [autoRenewNotice, setAutoRenewNotice] = useState<string | null>(null);
  const [adminPlans, setAdminPlans] = useState<PlanItem[]>([]);
  const [adminMessages, setAdminMessages] = useState<any[]>([]);

  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  const [openManagePanel, setOpenManagePanel] = useState<string | null>(null);
  const [openQuotePanel, setOpenQuotePanel] = useState<string | null>(null);
  const [resumeConverted, setResumeConverted] = useState(false);
  const [pct, setPct] = useState(0);

  // Point 15: Topbar notifications and profile dropdown state
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);
  const [unreadNotifications, setUnreadNotifications] = useState(2);

  let storedUser: any = null;
  try {
    const raw = typeof window !== 'undefined' ? (localStorage.getItem('luco_user') || localStorage.getItem('user')) : null;
    if (raw) storedUser = JSON.parse(raw);
  } catch(e) {}

  const currentEmail = userData?.email || storedUser?.email || (typeof window !== 'undefined' ? (localStorage.getItem('lucohire_user_email') || localStorage.getItem('luco_email')) : null);

  const isUserPaid = !!(
    userSubscription?.isPaid ||
    userData?.is_paid ||
    storedUser?.is_paid ||
    (userData?.plan && userData.plan.toLowerCase() !== 'free' && userData.plan.toLowerCase() !== 'none') ||
    (storedUser?.plan && storedUser.plan.toLowerCase() !== 'free' && storedUser.plan.toLowerCase() !== 'none') ||
    (userSubscription?.payments && userSubscription.payments.some((p: any) => {
      const s = String(p.status || '').toLowerCase();
      return s === 'paid' || s === 'captured' || s === 'completed';
    }))
  );

  let activePlanName = userSubscription?.activePlan || userData?.plan || storedUser?.plan || (isUserPaid ? 'LucoHire Pro' : 'Free Starter');
  if (activePlanName === 'Paid (RECOMMENDED)' || activePlanName === 'Paid') {
    activePlanName = 'LucoHire Pro';
  }

  // Load User Subscription & Payment History from Backend
  useEffect(() => {
    if (isOpen) loadSecondaryFonts();
  }, [isOpen]);

  useEffect(() => {
    getPublicPlans('candidate').then(res => {
      if (res && res.plans && res.plans.length > 0) {
        setAdminPlans(res.plans);
      }
    }).catch(() => {});
    if (isOpen) {
      getMyAdminMessages().then((res) => {
        if (Array.isArray(res?.messages)) setAdminMessages(res.messages);
      }).catch(() => {});
    }
  }, [isOpen]);

  useEffect(() => {
    const emailToQuery = currentEmail;
    setIsLoadingSub(true);
    fetchUserSubscriptions(emailToQuery || undefined)
      .then(res => {
        if (res) {
          setUserSubscription(res);
          if (res.isPaid && storedUser && !storedUser.is_paid) {
            try {
              const updated = { ...storedUser, is_paid: true, plan: res.activePlan || 'LucoHire Pro' };
              localStorage.setItem('luco_user', JSON.stringify(updated));
            } catch (e) {}
          }
        }
      })
      .catch(err => console.warn('Could not load user subscription:', err))
      .finally(() => setIsLoadingSub(false));
  }, [isOpen, userData, currentEmail]);

  // Handle toggling auto-subscription
  const handleToggleAutoRenew = async (enable: boolean) => {
    try {
      setIsTogglingAutoRenew(true);
      const email = userData?.email || storedUser?.email || currentEmail;
      const res = await toggleAutoRenewSubscription(enable, email);
      setAutoRenewNotice(res.message);
      const updated = await fetchUserSubscriptions(email);
      if (updated) setUserSubscription(updated);
      setTimeout(() => setAutoRenewNotice(null), 5000);
    } catch (err: any) {
      alert(err.message || 'Failed to update auto-subscription');
    } finally {
      setIsTogglingAutoRenew(false);
    }
  };

  // Handle in-dashboard plan upgrade via Razorpay
  const handleUpgradeToPro = async (planName = 'LucoHire Pro', amount = 49) => {
    try {
      setIsUpgradingPlan(true);
      const isLoaded = await loadRazorpayScript();
      if (!isLoaded) {
        alert('Payment gateway failed to load. Please check your internet connection.');
        return;
      }

      const orderData = await createPaymentOrder({
        planName,
        amount,
        role: 'candidate',
        userEmail: userData?.email || storedUser?.email || localStorage.getItem('lucohire_user_email') || ''
      });

      const keyId = await getRazorpayKeyId();

      const options = {
        key: keyId,
        amount: orderData.amount,
        currency: orderData.currency || 'INR',
        name: 'LucoHire',
        description: `Subscription: ${planName}`,
        order_id: orderData.orderId,
        handler: async (response: any) => {
          try {
            await verifyPaymentSignature({
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
              planName,
            });
            // Update local storage immediately
            try {
              const raw = localStorage.getItem('luco_user');
              const usr = raw ? JSON.parse(raw) : {};
              usr.is_paid = true;
              usr.plan = planName;
              localStorage.setItem('luco_user', JSON.stringify(usr));
              localStorage.setItem('user', JSON.stringify(usr));
            } catch(e) {}
            // Reload subscriptions
            const updated = await fetchUserSubscriptions(userData?.email || storedUser?.email);
            setUserSubscription(updated);
            alert(`🎉 Congratulations! Your plan "${planName}" has been activated successfully.`);
          } catch (err: any) {
            alert('Payment verification failed: ' + err.message);
          }
        },
        prefill: {
          name: userData?.name || storedUser?.name || 'LucoHire User',
          email: userData?.email || storedUser?.email || '',
          contact: userData?.mobile || userData?.phone || '',
        },
        theme: {
          color: '#4A3AE0',
        },
      };

      const rzp = new (window as any).Razorpay(options);
      rzp.open();
    } catch (err: any) {
      alert('Could not start checkout: ' + err.message);
    } finally {
      setIsUpgradingPlan(false);
    }
  };

  const [notifications, setNotifications] = useState([
    {
      id: 'n1',
      sender: 'Priya Malhotra',
      avatar: 'P',
      title: 'New project inquiry for Logo + basic brand kit',
      desc: 'Offered ₹12,000 · Needed within 10 days',
      time: '12 min ago',
      unread: true,
      action: 'lead',
      leadId: 'q1'
    },
    {
      id: 'n2',
      sender: 'Simran Kaur',
      avatar: 'S',
      title: 'Simran viewed your ₹27,000 quote',
      desc: 'Waiting on client review for Booking App UI redesign.',
      time: '1 hour ago',
      unread: true,
      action: 'lead',
      leadId: 'q3'
    },
    {
      id: 'n3',
      sender: 'Nimbus Foods',
      avatar: 'N',
      title: '₹18,000 Payment released & advance paid',
      desc: 'Packaging design for 4 SKUs confirmed and paid.',
      time: '3 days ago',
      unread: false,
      action: 'lead',
      leadId: 'q4'
    },
    {
      id: 'n4',
      sender: 'LucoHire System',
      avatar: '⚡',
      title: 'Profile views jumped +18% this week',
      desc: '128 recruiters browsed your profile in Noida & remote.',
      time: '5 days ago',
      unread: false,
      action: 'profile'
    }
  ]);

  const markAllNotificationsRead = () => {
    setNotifications(prev => prev.map(n => ({ ...n, unread: false })));
    setUnreadNotifications(0);
  };

  const handleNotificationClick = (item: any) => {
    setNotifications(prev => prev.map(n => n.id === item.id ? { ...n, unread: false } : n));
    setUnreadNotifications(prev => Math.max(0, prev - (item.unread ? 1 : 0)));
    setIsNotificationsOpen(false);
    if (item.action === 'lead') {
      setCurrentView('leads');
      const foundLead = ALL_LEADS.find(l => l.id === item.leadId);
      if (foundLead) {
        setSelectedProject(foundLead);
      }
    } else if (item.action === 'profile') {
      setIsProfileModalOpen(true);
    }
  };

  const [skills, setSkills] = useState([
    { id: 1, name: 'Figma UI Design', level: 'Expert', exp: '3-5 yrs', price: '8000', type: 'Per project' },
    { id: 2, name: 'Logo Design', level: 'Expert', exp: '3-5 yrs', price: '3000', type: 'Per project' },
    { id: 3, name: 'Brand Identity', level: 'Intermediate', exp: '1-3 yrs', price: '12000', type: 'Per project' }
  ]);
  const [entries, setEntries] = useState([
    { id: 1, type: 'Education', title: 'B.Des', org: 'Design Studio Noida', dur: '2018–2022' },
    { id: 2, type: 'Work experience', title: 'UI Designer', org: 'Freelance', dur: '2022 - Present' }
  ]);
  const [certs, setCerts] = useState([
    { id: 1, type: 'Behance', val: 'behance.net/rahulkumar' }
  ]);
  const [langs, setLangs] = useState([
    { id: 1, name: 'Hindi', level: 'Expert' },
    { id: 2, name: 'English', level: 'Fluent' }
  ]);
  const [availDays, setAvailDays] = useState(['Mon', 'Tue', 'Wed', 'Thu', 'Fri']);
  const [langSelect, setLangSelect] = useState('Hindi');
  const [langLevel, setLangLevel] = useState('Basic');
  const [skillFilter, setSkillFilter] = useState('All skills');
  const [statusFilter, setStatusFilter] = useState('All · 6');
  const skillFilterRef = useRef<HTMLDivElement>(null);
  const scrollSkillFilter = (dir: 'left' | 'right') => {
    if (skillFilterRef.current) {
      skillFilterRef.current.scrollBy({ left: dir === 'right' ? 100 : -100, behavior: 'smooth' });
    }
  };
  const [sentQuotes, setSentQuotes] = useState<string[]>([]);
  const [selectedProject, setSelectedProject] = useState<any>(null);

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => setPct(72), 120);
    }
  }, [isOpen]);

  
  const ALL_LEADS = [
    {
      id: 'q1',
      chips: ['🎯 Logo Design', '🎯 Brand Identity'],
      avatar: 'P',
      name: 'Priya Malhotra',
      time: '12 min ago',
      brief: 'Needs a logo + basic brand kit for a new D2C skincare label, launching next month.',
      budget: '💰 Offered ₹12,000',
      timeline: '⏱ needed within 10 days',
      status: 'New',
      statusClass: 'new'
    },
    {
      id: 'q2',
      chips: ['🎯 Figma UI Design'],
      avatar: 'A',
      name: 'Arjun Studios',
      time: '2 hr ago',
      brief: 'Looking for ongoing Figma support, roughly 10 hrs/week for an internal dashboard product.',
      budget: '💰 Offered ₹8,000/project',
      timeline: '⏱ needed within 5 days',
      status: 'New',
      statusClass: 'new'
    },
    {
      id: 'q3',
      chips: ['🎯 Figma UI Design'],
      avatar: 'S',
      name: 'Simran Kaur',
      time: 'Yesterday',
      brief: 'Wants a full UI redesign for a booking app — sent over a Notion doc with references.',
      budget: '💰 Offered ₹25,000',
      timeline: '⏱ needed within 15 days',
      status: 'Replied',
      statusClass: 'replied',
      extraQuote: "You quoted: ₹27,000 - 12 days — waiting on Simran's reply"
    },
    {
      id: 'q4',
      chips: ['🎯 Logo Design'],
      avatar: 'N',
      name: 'Nimbus Foods',
      time: '3 days ago',
      brief: 'Packaging design for 4 SKUs — confirmed and advance paid.',
      budget: '💰 Agreed ₹18,000 - paid',
      timeline: '',
      status: 'Won',
      statusClass: 'won'
    },
    {
      id: 'q5',
      chips: ['🎯 Brand Identity'],
      avatar: 'R',
      name: 'Rohan Mehra',
      time: '4 days ago',
      brief: 'Brand identity and guideline doc for an EV startup looking to raise seed capital.',
      budget: '💰 Offered ₹30,000',
      timeline: '⏱ needed within 20 days',
      status: 'Replied',
      statusClass: 'replied',
      extraQuote: "You quoted: ₹30,000 - 18 days — negotiation in progress"
    },
    {
      id: 'q6',
      chips: ['🎯 Figma UI Design', '🎯 Logo Design'],
      avatar: 'K',
      name: 'Kavita Verma',
      time: '5 days ago',
      brief: 'Landing page design in Figma + matching vector logo icon.',
      budget: '💰 Offered ₹15,000',
      timeline: '⏱ needed within 7 days',
      status: 'Replied',
      statusClass: 'replied',
      extraQuote: "You quoted: ₹16,000 - 6 days — client reviewing mockup samples"
    }
  ];

  const filteredLeads = ALL_LEADS.filter(lead => {
    if (skillFilter !== 'All skills') {
      const matchSkill = lead.chips.some(c => c.toLowerCase().includes(skillFilter.toLowerCase()));
      if (!matchSkill) return false;
    }
    if (statusFilter.startsWith('New') && lead.status !== 'New') return false;
    if (statusFilter.startsWith('Replied') && lead.status !== 'Replied') return false;
    if (statusFilter.startsWith('Won') && lead.status !== 'Won') return false;
    return true;
  });

  if (!isOpen) return null;

  const toggleManage = (panelId: string) => {
    setOpenManagePanel(prev => prev === panelId ? null : panelId);
  };

  const toggleQuote = (e: React.MouseEvent, panelId: string) => {
    e.stopPropagation();
    setOpenQuotePanel(prev => prev === panelId ? null : panelId);
  };

  const closeIframeView = () => {
    setCurrentView('dashboard');
  };

  const upgradePlan = adminPlans.find(p => p.category === 'freelancer' && p.price_amount !== '₹0' && p.price_amount !== '0') ||
    adminPlans.find(p => p.is_popular) ||
    adminPlans[1];

  const planTitle = upgradePlan?.name || 'LucoHire Pro';
  const planPriceText = upgradePlan?.price_amount || '₹49';
  const planUnitText = upgradePlan?.price_unit || '/month';
  const planNumericAmount = parseInt(planPriceText.replace(/\D/g, ''), 10) || 49;
  const planBadgeText = upgradePlan?.badge || 'RECOMMENDED';
  const planDescText = upgradePlan?.description || 'Move to the top of category search and clear your WhatsApp lead cap for the month.';
  const planFeaturesList = (upgradePlan?.features && upgradePlan.features.length > 0)
    ? upgradePlan.features
    : [
        'Verified badge — ID, payment & portfolio checked',
        'Profile boost — placed above unverified profiles',
        'Priority on new matching requirements',
        'Unlimited WhatsApp leads, no monthly cap'
      ];
  const planCtaText = upgradePlan?.cta_text || `👑 Upgrade to ${planTitle} — ${planPriceText}`;

  return (
    <div className="candidate-dashboard-container candidate-view" style={{ position: 'fixed', inset: 0, zIndex: 1000, overflowY: 'auto' }}>
      {currentView === 'dashboard' && (
        <div className="app-view active screen">
          <div className="topbar">
            <div>
              <div style={{ marginBottom: 6 }}>
                <LucoBrand size="sm" onClick={onClose} />
              </div>
              <p className="greeting-eyebrow">LucoHire Candidate Hub</p>
              <p className="greeting">Namaste, {userData?.name?.split(' ')[0] || 'Candidate'}</p>
            </div>
            <div className="topbar-actions" style={{ position: 'relative' }}>
              <button
                type="button"
                className={`icon-btn ${isNotificationsOpen ? 'active' : ''}`}
                aria-label="Notifications"
                onClick={() => {
                  setIsNotificationsOpen(prev => !prev);
                  setIsProfileMenuOpen(false);
                }}
                title="Notifications"
              >
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#5B6168" strokeWidth="1.8">
                  <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.7 21a2 2 0 0 1-3.4 0" />
                </svg>
                {unreadNotifications > 0 && <span className="dot"></span>}
              </button>

              <button
                type="button"
                className={`avatar-chip ${isProfileMenuOpen ? 'ring-active' : ''}`}
                onClick={() => {
                  setIsProfileMenuOpen(prev => !prev);
                  setIsNotificationsOpen(false);
                }}
                title="Account & Profile Menu"
                aria-label="Account Profile"
              >
                {(userData?.name || 'R')[0].toUpperCase()}
              </button>

              {/* Notifications Dropdown */}
              {isNotificationsOpen && (
                <>
                  <div className="popover-backdrop" onClick={() => setIsNotificationsOpen(false)} />
                  <div className="notifications-popover">
                    <div className="notif-head">
                      <div className="notif-title-row">
                        <h4>Notifications</h4>
                        {unreadNotifications > 0 && (
                          <span className="notif-count-pill">{unreadNotifications} new</span>
                        )}
                      </div>
                      {unreadNotifications > 0 && (
                        <button className="notif-mark-read" onClick={markAllNotificationsRead}>Mark all read</button>
                      )}
                    </div>

                    <div className="notif-list">
                      {notifications.map(n => (
                        <div
                          key={n.id}
                          className={`notif-item ${n.unread ? 'unread' : ''}`}
                          onClick={() => handleNotificationClick(n)}
                        >
                          <div className="notif-avatar">{n.avatar}</div>
                          <div className="notif-body">
                            <div className="notif-top">
                              <span className="notif-sender">{n.sender}</span>
                              <span className="notif-time">{n.time}</span>
                            </div>
                            <p className="notif-title">{n.title}</p>
                            <p className="notif-desc">{n.desc}</p>
                          </div>
                          {n.unread && <span className="notif-unread-dot" />}
                        </div>
                      ))}
                    </div>

                    <div className="notif-footer">
                      <button
                        className="notif-footer-btn"
                        onClick={() => {
                          setIsNotificationsOpen(false);
                          setCurrentView('leads');
                        }}
                      >
                        View all leads & updates →
                      </button>
                    </div>
                  </div>
                </>
              )}

              {/* Profile Menu Dropdown */}
              {isProfileMenuOpen && (
                <>
                  <div className="popover-backdrop" onClick={() => setIsProfileMenuOpen(false)} />
                  <div className="profile-menu-popover">
                    <div className="prof-menu-header">
                      <div className="prof-menu-avatar">
                        {(userData?.name || 'R')[0].toUpperCase()}
                      </div>
                      <div className="prof-menu-meta">
                        <h4>{userData?.name || 'Rahul Kumar'}</h4>
                        <p>UI Designer & Brand Specialist</p>
                        <span className="prof-status-tag">🟢 Available Now · Noida</span>
                      </div>
                    </div>

                    <div className="prof-menu-links">
                      <button
                        className="prof-menu-item"
                        onClick={() => {
                          setIsProfileMenuOpen(false);
                          setIsProfileModalOpen(true);
                        }}
                      >
                        <span className="prof-icon">👁️</span>
                        <div>
                          <div className="prof-item-title">Preview Public Profile</div>
                          <div className="prof-item-sub">How clients and recruiters see your card</div>
                        </div>
                      </button>

                      <button
                        className="prof-menu-item"
                        onClick={() => {
                          setIsProfileMenuOpen(false);
                          setCurrentView('dashboard');
                          setOpenManagePanel('skills');
                          const el = document.querySelector('.manage-list');
                          if (el) el.scrollIntoView({ behavior: 'smooth' });
                        }}
                      >
                        <span className="prof-icon">✏️</span>
                        <div>
                          <div className="prof-item-title">Edit Skills & Pricing</div>
                          <div className="prof-item-sub">Update rates, experience, and certifications</div>
                        </div>
                      </button>

                      <button
                        className="prof-menu-item"
                        onClick={() => {
                          setIsProfileMenuOpen(false);
                          onOpenResumeCheck?.();
                        }}
                      >
                        <span className="prof-icon">📄</span>
                        <div>
                          <div className="prof-item-title">Resume Journey</div>
                          <div className="prof-item-sub">AI keyword checks & instant optimization</div>
                        </div>
                      </button>

                      <button
                        className="prof-menu-item"
                        onClick={() => {
                          setIsProfileMenuOpen(false);
                          onClose?.();
                        }}
                      >
                        <span className="prof-icon">🏠</span>
                        <div>
                          <div className="prof-item-title">Back to LucoHire Home</div>
                          <div className="prof-item-sub">Return to homepage search & browse</div>
                        </div>
                      </button>
                    </div>

                    <div className="prof-menu-footer">
                      <button
                        className="prof-signout-btn"
                        onClick={() => {
                          setIsProfileMenuOpen(false);
                          if (onLogout) {
                            onLogout();
                          } else {
                            onOpenAuth?.();
                          }
                        }}
                      >
                        🚪 Sign Out
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>

          {adminMessages.length > 0 && (
            <section style={{ marginBottom: 16 }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {adminMessages.map((msg) => (
                  <div
                    key={msg.id}
                    style={{
                      padding: '14px 16px',
                      borderRadius: 14,
                      border: msg.is_objectionable ? '1.5px solid #FCA5A5' : '1.5px solid #C7D2FE',
                      background: msg.is_objectionable ? '#FEF2F2' : '#EEF2FF',
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                    }}
                  >
                    <div style={{ flex: 1, minWidth: 220 }}>
                      <div style={{ fontSize: 12.5, fontWeight: 800, color: msg.is_objectionable ? '#991B1B' : '#312E81' }}>
                        {msg.is_objectionable ? '⚠️ Action Required (Admin Notice): ' : '📩 LucoHire Admin Notice: '}
                        {msg.subject}
                        {msg.flagged_field ? ` · (${msg.flagged_field})` : ''}
                      </div>
                      <div style={{ fontSize: 13, color: '#1E293B', marginTop: 4 }}>{msg.message}</div>
                    </div>
                    {!msg.is_read && (
                      <button
                        type="button"
                        onClick={async () => {
                          await markAdminMessageRead(msg.id);
                          setAdminMessages((prev) => prev.map((m) => (m.id === msg.id ? { ...m, is_read: true } : m)));
                        }}
                        style={{
                          padding: '6px 12px',
                          borderRadius: 8,
                          border: 'none',
                          background: msg.is_objectionable ? '#DC2626' : '#4A3AE0',
                          color: '#FFFFFF',
                          fontSize: 12,
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        Acknowledge
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}

          <section>
            <div className="strength-card">
              <div className="ring" style={{ '--pct': pct } as React.CSSProperties}>
                <div className="ring-inner">{pct}%</div>
              </div>
              <div className="strength-copy">
                <p className="headline">Your profile is 72% complete</p>
                <p className="sub">Add a <b>voice intro</b> and finish <b>ID verification</b> — complete profiles get replies 4.5x more often.</p>
              </div>
            </div>
          </section>

          <section>
            <div className="section-head">
              <p className="section-title">Your profile</p>
              <a className="section-link" href="#preview" onClick={(e) => { e.preventDefault(); setIsProfileModalOpen(true); }}>Preview as client</a>
            </div>

            <div className="candidate-card">
              <div className="cand-head-row">
                <div className="photo-wrap">
                  <div className="cand-photo">{(userData?.name || 'RK').substring(0, 2).toUpperCase()}</div>
                  <span className="avail-badge-photo">Available Now</span>
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="cand-name-row">
                    <span className="cand-name">{userData?.name || 'Rahul Kumar'}</span>
                    <span className="verified-tick" title="Identity verified">
                      <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3"><polyline points="20 6 9 17 4 12" /></svg>
                    </span>
                  </div>
                  <p className="cand-title">UI Designer & Brand Specialist</p>
                  <p className="cand-meta">
                    <span>📍 Noida, Uttar Pradesh</span><span className="sep"></span>
                    <span>🌐 Remote OK</span>
                  </p>
                </div>
                <div className="strength-chip">
                  <div className="pct">72%</div>
                  <div className="cap">Profile Strength</div>
                  <div className="bar"><span style={{ width: '72%' }}></span></div>
                </div>
              </div>

              <div className="cand-stats">
                <div className="cand-stat"><div className="num">3–5 yrs</div><div className="lbl">Experience</div></div>
                <div className="cand-stat"><div className="num">Full-time</div><div className="lbl">Availability</div></div>
                <div className="cand-stat"><div className="num">Today</div><div className="lbl">Available to start</div></div>
              </div>

              <div className="cand-block">
                <p className="lbl">Top Skills</p>
                <div className="skill-row">
                  <span className="skill-pill">Figma UI Design <span className="price">₹8,000/project</span></span>
                  <span className="skill-pill">Logo Design <span className="price">₹3,000/project</span></span>
                  <span className="skill-pill">Brand Identity <span className="price">₹12,000/project</span></span>
                </div>
              </div>

              <div className="cand-block">
                <div className="highlight-row">
                  <div className="highlight-box green"><span className="ic">💰</span><div><b>₹3,000</b><span>Starting price</span></div></div>
                  <div className="highlight-box amber"><span className="ic">🗣️</span><div><b>Hindi, English</b><span>2 Languages</span></div></div>
                </div>
              </div>

              <div className="cand-block" style={{ marginBottom: 0 }}>
                <div className="verify-list">
                  <div className="verify-item"><span className="dot"><svg width="8" height="8" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3.5"><polyline points="20 6 9 17 4 12" /></svg></span> Resume Verified</div>
                  <div className="verify-item"><span className="dot"><svg width="8" height="8" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3.5"><polyline points="20 6 9 17 4 12" /></svg></span> Mobile Verified</div>
                  <div className="verify-item"><span className="dot"><svg width="8" height="8" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3.5"><polyline points="20 6 9 17 4 12" /></svg></span> Email Verified</div>
                </div>
                <p style={{ fontSize: '11px', color: 'var(--ink-faint)', marginTop: '11px' }}>Profile updated: 2 days ago</p>
              </div>

              <div className="cand-actions" style={{ marginTop: '16px' }}>
                <button className="btn btn-ghost" onClick={() => setIsProfileModalOpen(true)}>👁️ View Profile</button>
                <button className="btn btn-whatsapp">💬 WhatsApp</button>
                <button className="btn btn-call" title="Call">📞</button>
              </div>
            </div>
          </section>

          <section>
            <div className="metrics-row">
              <div className="metric-card">
                <div className="num">128</div>
                <div className="lbl">Profile views this week</div>
                <div className="delta">↑ 18%</div>
              </div>
              <div className="metric-card">
                <div className="num">6</div>
                <div className="lbl">WhatsApp leads this week</div>
                <div className="delta">↑ 2</div>
              </div>
              <div className="metric-card">
                <div className="num">92%</div>
                <div className="lbl">Response rate</div>
                <div className="delta">Steady</div>
              </div>
            </div>
          </section>

          {/* Chosen Career Path & Syllabus */}
          {(userData?.profile?.selected_path || localStorage.getItem('luco_selected_path')) && (() => {
            let pathData = userData?.profile?.selected_path;
            if (!pathData) {
              try {
                const raw = localStorage.getItem('luco_selected_path');
                if (raw) pathData = JSON.parse(raw);
              } catch {}
            }
            if (!pathData) return null;

            const syllabusList = Array.isArray(pathData.syllabus) ? pathData.syllabus : [];

            return (
              <section>
                <div className="section-head">
                  <p className="section-title">My Career Path &amp; Syllabus</p>
                  {pathData.badge && (
                    <span style={{ fontSize: 11, fontWeight: 700, padding: '3px 8px', borderRadius: 999, background: '#ECFDF5', color: '#059669', border: '1px solid #A7F3D0' }}>
                      {pathData.badge}
                    </span>
                  )}
                </div>
                <div className="plan-card" style={{ background: '#FFFFFF', border: '1.5px solid #10B981', boxShadow: '0 4px 14px rgba(16, 185, 129, 0.08)' }}>
                  <div className="plan-top">
                    <div>
                      <div className="plan-badge" style={{ background: '#059669', color: '#fff' }}>Target Path</div>
                      <div className="plan-name" style={{ fontSize: 17, marginTop: 4 }}>{pathData.title}</div>
                    </div>
                  </div>
                  {pathData.sub && <p className="plan-desc" style={{ marginBottom: 10 }}>{pathData.sub}</p>}

                  {syllabusList.length > 0 && (
                    <div style={{ marginTop: 8, marginBottom: 12 }}>
                      <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--ink)', marginBottom: 6 }}>
                        Personalized Learning Syllabus:
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                        {syllabusList.map((skill: string, idx: number) => (
                          <span
                            key={idx}
                            style={{
                              fontSize: 11.5,
                              fontWeight: 600,
                              padding: '4px 10px',
                              borderRadius: 6,
                              background: '#F0FDF4',
                              color: '#047857',
                              border: '1px solid #BBF7D0'
                            }}
                          >
                            ✓ {skill}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="plan-current" style={{ borderTop: '1px solid #F1F5F9', paddingTop: 10, marginTop: 10 }}>
                    <span>Status: <b>Active Learning Path</b></span>
                    <span><b>{syllabusList.length}</b> Skills to Master</span>
                  </div>
                </div>
              </section>
            );
          })()}

                    {/* DYNAMIC USER SUBSCRIPTION & RAZORPAY TRANSACTION HISTORY */}
          <section id="userSubscriptionSection">
            <div className="section-head">
              <p className="section-title">My Subscription &amp; Plans</p>
              {isUserPaid && (
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    padding: '3px 10px',
                    borderRadius: 999,
                    background: 'var(--lavender-50, #F7F6FF)',
                    color: 'var(--violet-700, #4A3AE0)',
                    border: '1px solid var(--violet-200, #D8D2FA)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5
                  }}
                >
                  👑 Active Subscriber
                </span>
              )}
            </div>

            {/* CURRENT ACTIVE PLAN HIGHLIGHT CARD */}
            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '14px 20px',
              background: isUserPaid ? '#EEF2FF' : '#F9FAFB',
              border: isUserPaid ? '1.5px solid #C7D2FE' : '1px solid #E5E7EB',
              borderRadius: '14px',
              marginBottom: 16
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <span style={{ fontSize: 24 }}>{isUserPaid ? '👑' : '⚪'}</span>
                <div>
                  <div style={{ fontSize: 11, fontWeight: 700, color: isUserPaid ? '#4338CA' : '#6B7280', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                    {isUserPaid ? 'Current Active Subscription' : 'Current Account Tier'}
                  </div>
                  <div style={{ fontSize: 16, fontWeight: 800, color: isUserPaid ? '#1E1B4B' : '#374151', display: 'flex', alignItems: 'center', gap: 8, marginTop: 2 }}>
                    {activePlanName}
                    {isUserPaid ? (
                      <span style={{ color: '#16A34A', fontSize: 12, fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                        ✓ Verified &amp; Active
                      </span>
                    ) : (
                      <span style={{ color: '#9CA3AF', fontSize: 12, fontWeight: 500 }}>
                        (Free Starter · Not Subscribed)
                      </span>
                    )}
                  </div>
                </div>
              </div>
              <div style={{
                padding: '5px 14px',
                borderRadius: 999,
                background: isUserPaid ? '#DCFCE7' : '#F3F4F6',
                color: isUserPaid ? '#15803D' : '#6B7280',
                fontWeight: 700,
                fontSize: 12,
                border: isUserPaid ? '1px solid #86EFAC' : '1px solid #E5E7EB'
              }}>
                {isUserPaid ? '● Active Now' : 'Free Account'}
              </div>
            </div>

            {isUserPaid ? (
              /* ACTIVE SUBSCRIBER CARD - MATCHES LUCOHIRE DEEP INDIGO GRADIENT THEME */
              <div className="plan-card">
                <div className="plan-top">
                  <div>
                    <div
                      className="plan-badge"
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                        background: 'rgba(255, 255, 255, 0.16)',
                        border: '1px solid rgba(255, 255, 255, 0.25)',
                        color: '#FFFFFF',
                        padding: '3px 10px',
                        borderRadius: 999,
                        fontSize: 11,
                        fontWeight: 700,
                        letterSpacing: '0.04em',
                        textTransform: 'uppercase'
                      }}
                    >
                      👑 Active Pro Plan · Verified
                    </div>
                    <div
                      className="plan-name"
                      style={{
                        fontFamily: "'Space Grotesk', 'Fraunces', sans-serif",
                        fontSize: 22,
                        fontWeight: 800,
                        color: '#FFFFFF',
                        marginTop: 8
                      }}
                    >
                      {activePlanName}
                    </div>
                  </div>
                  <div className="plan-price">
                    <div className="amt" style={{ color: '#FFFFFF', fontSize: 24, fontWeight: 800 }}>
                      ₹{userSubscription?.latestPayment?.amount ? ((userSubscription.latestPayment.amount) / 100).toLocaleString('en-IN') : '49'}
                    </div>
                    <div className="per" style={{ color: '#D8D2FA', fontSize: 11.5 }}>
                      Active Subscription · Razorpay Verified
                    </div>
                  </div>
                </div>

                <p className="plan-desc" style={{ color: '#E2DFF5', fontSize: 13, maxWidth: '100%', margin: '10px 0 14px' }}>
                  Your premium access is unlocked. Your profile is boosted at the top of category searches and verified by recruiters.
                </p>

                {/* Glassmorphic Razorpay Reference Box */}
                {userSubscription?.latestPayment && (
                  <div
                    style={{
                      background: 'rgba(255, 255, 255, 0.08)',
                      border: '1px solid rgba(255, 255, 255, 0.15)',
                      borderRadius: 12,
                      padding: '12px 16px',
                      margin: '14px 0',
                      fontSize: 12.5,
                      color: '#FFFFFF',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 6
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ color: '#C0BCDE' }}>Payment Reference:</span>
                      <code style={{ color: '#FFFFFF', fontWeight: 700, fontFamily: 'monospace', fontSize: 12 }}>
                        {userSubscription.latestPayment.razorpay_payment_id || userSubscription.latestPayment.razorpay_order_id}
                      </code>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ color: '#C0BCDE' }}>Payment Status:</span>
                      <span
                        style={{
                          fontWeight: 700,
                          fontSize: 11,
                          padding: '2px 8px',
                          borderRadius: 999,
                          background: 'rgba(34, 197, 94, 0.25)',
                          color: '#86EFAC',
                          border: '1px solid rgba(134, 239, 172, 0.4)'
                        }}
                      >
                        ✓ {(userSubscription.latestPayment.status || 'captured').toUpperCase()} (VERIFIED)
                      </span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ color: '#C0BCDE' }}>Purchased On:</span>
                      <span style={{ color: '#FFFFFF', fontWeight: 600 }}>
                        {new Date(userSubscription.latestPayment.created_at || Date.now()).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                      </span>
                    </div>
                  </div>
                )}

                {/* AUTO-SUBSCRIPTION & PLAN EXPIRY CARD */}
                {(() => {
                  const expiryDateStr = userSubscription?.planExpiresAt
                    ? new Date(userSubscription.planExpiresAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
                    : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
                  const daysRemaining = userSubscription?.daysRemaining !== undefined ? userSubscription.daysRemaining : 30;
                  const isAutoRenewOn = userSubscription?.autoRenew !== false;

                  return (
                    <div
                      style={{
                        background: 'rgba(255, 255, 255, 0.12)',
                        border: '1px solid rgba(255, 255, 255, 0.22)',
                        borderRadius: 14,
                        padding: '14px 18px',
                        margin: '14px 0',
                        color: '#FFFFFF'
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span style={{ fontSize: 16 }}>{isAutoRenewOn ? '🔄' : '⏸️'}</span>
                          <span style={{ fontWeight: 800, fontSize: 13, letterSpacing: '0.02em' }}>
                            Auto-Subscription Status
                          </span>
                        </div>
                        <span
                          style={{
                            fontSize: 11,
                            fontWeight: 700,
                            padding: '2px 9px',
                            borderRadius: 999,
                            background: isAutoRenewOn ? 'rgba(34, 197, 94, 0.3)' : 'rgba(245, 158, 11, 0.3)',
                            color: isAutoRenewOn ? '#86EFAC' : '#FDE68A',
                            border: isAutoRenewOn ? '1px solid rgba(134, 239, 172, 0.5)' : '1px solid rgba(253, 230, 138, 0.5)'
                          }}
                        >
                          {isAutoRenewOn ? '● Auto-Renew: ON' : '○ Auto-Renew: OFF'}
                        </span>
                      </div>

                      <div style={{ fontSize: 12.5, color: '#E2DFF5', lineHeight: 1.45, marginBottom: 12 }}>
                        {isAutoRenewOn ? (
                          <>
                            Plan expire hone par <b>{expiryDateStr}</b> ({daysRemaining} din bache hain) ko auto-renew ho jayega taaki aapki profile visibility aur WhatsApp leads continue rahein.
                          </>
                        ) : (
                          <>
                            Aapne auto-subscription remove kar diya hai. Aapka plan <b>{expiryDateStr}</b> ({daysRemaining} din bache hain) ko expire ho jayega aur automatically charge nahi hoga.
                          </>
                        )}
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderTop: '1px solid rgba(255, 255, 255, 0.12)', paddingTop: 10 }}>
                        <span style={{ fontSize: 11.5, color: '#C0BCDE' }}>
                          {isAutoRenewOn ? 'Auto-renew nahi chahte?' : 'Dubara chalu karna chahte hain?'}
                        </span>
                        {isAutoRenewOn ? (
                          <button
                            type="button"
                            onClick={() => setConfirmCancelAutoRenewModal(true)}
                            disabled={isTogglingAutoRenew}
                            style={{
                              background: 'rgba(239, 68, 68, 0.25)',
                              border: '1px solid rgba(248, 113, 113, 0.45)',
                              color: '#FCA5A5',
                              borderRadius: 8,
                              padding: '5px 12px',
                              fontSize: 12,
                              fontWeight: 700,
                              cursor: 'pointer',
                              transition: 'all 0.15s ease'
                            }}
                          >
                            ✕ Remove Auto-Subscription
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleToggleAutoRenew(true)}
                            disabled={isTogglingAutoRenew}
                            style={{
                              background: 'rgba(34, 197, 94, 0.3)',
                              border: '1px solid rgba(134, 239, 172, 0.5)',
                              color: '#86EFAC',
                              borderRadius: 8,
                              padding: '5px 12px',
                              fontSize: 12,
                              fontWeight: 700,
                              cursor: 'pointer',
                              transition: 'all 0.15s ease'
                            }}
                          >
                            ✓ Turn On Auto-Subscription
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })()}

                {autoRenewNotice && (
                  <div
                    style={{
                      background: 'rgba(255, 255, 255, 0.15)',
                      border: '1px solid rgba(255, 255, 255, 0.3)',
                      borderRadius: 10,
                      padding: '8px 14px',
                      fontSize: 12.5,
                      color: '#FFFFFF',
                      margin: '10px 0',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8
                    }}
                  >
                    <span>ℹ️</span>
                    <span>{autoRenewNotice}</span>
                  </div>
                )}

                <div className="plan-feats">
                  <div className="plan-feat">
                    <span className="check">
                      <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3">
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                    </span>
                    Unlimited WhatsApp client leads, zero monthly cap
                  </div>
                  <div className="plan-feat">
                    <span className="check">
                      <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3">
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                    </span>
                    Priority search placement across all categories
                  </div>
                  <div className="plan-feat">
                    <span className="check">
                      <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3">
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                    </span>
                    Official Verified badge on your profile card
                  </div>
                  <div className="plan-feat">
                    <span className="check">
                      <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3">
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                    </span>
                    Full AI Resume Check intelligence &amp; match analytics
                  </div>
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 18 }}>
                  {/* Current Active Plan: Repurchase is DISABLED */}
                  <button
                    type="button"
                    disabled={true}
                    style={{
                      flex: '1 1 200px',
                      margin: 0,
                      background: 'rgba(255, 255, 255, 0.15)',
                      color: '#FFFFFF',
                      border: '1px solid rgba(255, 255, 255, 0.35)',
                      borderRadius: 'var(--radius-sm, 10px)',
                      padding: '12px 18px',
                      fontWeight: 700,
                      fontSize: 13,
                      cursor: 'not-allowed',
                      opacity: 0.9,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 6
                    }}
                  >
                    ✓ Currently Active (Cannot Repurchase)
                  </button>

                  {/* Upgrade to Next Tier CTA */}
                  <button
                    type="button"
                    style={{
                      flex: '1 1 200px',
                      margin: 0,
                      background: 'linear-gradient(135deg, #10B981, #059669)',
                      color: '#FFFFFF',
                      border: 'none',
                      borderRadius: 'var(--radius-sm, 10px)',
                      padding: '12px 18px',
                      fontWeight: 800,
                      fontSize: 13,
                      cursor: 'pointer',
                      transition: 'all 0.15s ease',
                      boxShadow: '0 4px 14px rgba(16, 185, 129, 0.35)'
                    }}
                    onClick={() => handleUpgradeToPro('LucoHire Pro Annual', 149)}
                  >
                    ⚡ Upgrade to Pro Annual — ₹149/year
                  </button>

                  {userSubscription?.latestPayment && (
                    <button
                      type="button"
                      className="plan-cta"
                      style={{ flex: '1 1 100%', margin: 0, cursor: 'pointer', background: 'rgba(255, 255, 255, 0.12)', border: '1px solid rgba(255, 255, 255, 0.25)' }}
                      onClick={() => setSelectedReceipt(userSubscription.latestPayment)}
                    >
                      🧾 View Payment Receipt
                    </button>
                  )}
                </div>
              </div>
            ) : (
              /* DYNAMIC ADMIN PLAN UPGRADE CARD (SAVED FROM ADMIN PANEL) */
              (() => {
                const upgradePlan = adminPlans.find(p => p.category === 'freelancer' && p.price_amount !== '₹0' && p.price_amount !== '0') ||
                  adminPlans.find(p => p.is_popular) ||
                  adminPlans[1];

                const planTitle = upgradePlan?.name || 'LucoHire Pro';
                const planPriceText = upgradePlan?.price_amount || '₹49';
                const planUnitText = upgradePlan?.price_unit || '/month';
                const planNumericAmount = parseInt(planPriceText.replace(/\D/g, ''), 10) || 49;
                const planBadgeText = upgradePlan?.badge || 'RECOMMENDED';
                const planDescText = upgradePlan?.description || 'Move to the top of category search and clear your WhatsApp lead cap for the month.';
                const planFeaturesList = (upgradePlan?.features && upgradePlan.features.length > 0)
                  ? upgradePlan.features
                  : [
                      'Verified badge — ID, payment & portfolio checked',
                      'Profile boost — placed above unverified profiles',
                      'Priority on new matching requirements',
                      'Unlimited WhatsApp leads, no monthly cap'
                    ];
                const planCtaText = upgradePlan?.cta_text || `👑 Upgrade to ${planTitle} — ${planPriceText}`;

                return (
                  <div className="plan-card" style={{ background: '#FFFFFF', border: '1.5px solid var(--violet-200, #D8D2FA)', boxShadow: '0 4px 18px rgba(74, 58, 224, 0.06)' }}>
                    <div className="plan-top">
                      <div>
                        <div className="plan-badge" style={{ background: 'var(--violet-600, #4A3AE0)', color: '#FFFFFF', border: 'none' }}>
                          {planBadgeText}
                        </div>
                        <div className="plan-name" style={{ color: 'var(--ink, #1F2937)', marginTop: 6, fontSize: 20, fontWeight: 800 }}>
                          {planTitle}
                        </div>
                      </div>
                      <div className="plan-price">
                        <div className="amt" style={{ color: 'var(--violet-700, #4A3AE0)', fontSize: 24, fontWeight: 800 }}>{planPriceText}</div>
                        <div className="per" style={{ color: '#6B7280' }}>{planUnitText}</div>
                      </div>
                    </div>
                    <p className="plan-desc" style={{ color: '#4B5563', fontSize: 13, margin: '8px 0 14px' }}>
                      {planDescText}
                    </p>

                    <div className="plan-feats">
                      {planFeaturesList.map((f: string, i: number) => (
                        <div key={i} className="plan-feat">
                          <span className="check" style={{ background: 'var(--violet-600, #4A3AE0)' }}>
                            <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3">
                              <polyline points="20 6 9 17 4 12" />
                            </svg>
                          </span>
                          {f}
                        </div>
                      ))}
                    </div>

                    <div className="plan-current" style={{ borderTop: '1px solid #F3F4F6', paddingTop: 10, marginTop: 12 }}>
                      <span>Current Status: <b style={{ color: '#6B7280' }}>Free User (Not Subscribed)</b></span>
                      <span><b>Upgrade to unlock Pro &amp; Verified Badge</b></span>
                    </div>

                    <button
                      type="button"
                      className="plan-cta"
                      onClick={() => handleUpgradeToPro(planTitle, planNumericAmount)}
                      disabled={isUpgradingPlan}
                      style={{ marginTop: 14 }}
                    >
                      {isUpgradingPlan ? 'Connecting to Razorpay...' : planCtaText}
                    </button>
                  </div>
                );
              })()
            )}

            {/* PAYMENT RECEIPTS & TRANSACTION HISTORY LIST */}
            {userSubscription?.payments && userSubscription.payments.length > 0 && (
              <div style={{ marginTop: 26 }}>
                <div className="section-head" style={{ marginBottom: 12 }}>
                  <p className="section-title">Order &amp; Payment Receipts ({userSubscription.payments.length})</p>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {userSubscription.payments.map((p) => {
                    const isSuccess = p.status === 'captured';
                    return (
                      <div
                        key={p.id}
                        style={{
                          background: '#FFFFFF',
                          border: '1px solid var(--line, #ECEAF9)',
                          borderRadius: 14,
                          padding: '14px 18px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 14,
                          boxShadow: '0 2px 8px rgba(28, 23, 51, 0.03)',
                          flexWrap: 'wrap'
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                          <div
                            style={{
                              width: 38,
                              height: 38,
                              borderRadius: 10,
                              background: isSuccess ? 'var(--lavender-50, #F7F6FF)' : '#FFFBEB',
                              color: isSuccess ? 'var(--violet-700, #4A3AE0)' : '#D97706',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontWeight: 700,
                              fontSize: 16,
                              flexShrink: 0
                            }}
                          >
                            ₹
                          </div>
                          <div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                              <span style={{ fontWeight: 700, fontSize: 13.5, color: 'var(--ink, #1C1733)' }}>
                                {p.plan_name}
                              </span>
                              <span
                                style={{
                                  fontSize: 10.5,
                                  fontWeight: 700,
                                  padding: '2px 8px',
                                  borderRadius: 999,
                                  background: isSuccess ? '#DCFCE7' : '#FEF3C7',
                                  color: isSuccess ? '#15803D' : '#B45309'
                                }}
                              >
                                {isSuccess ? 'PAID' : p.status.toUpperCase()}
                              </span>
                            </div>
                            <div style={{ fontSize: 12, color: 'var(--ink-soft, #75708F)', marginTop: 3 }}>
                              Ref: <code style={{ fontFamily: 'monospace', color: 'var(--ink, #1C1733)' }}>{p.razorpay_payment_id || p.razorpay_order_id}</code> · {new Date(p.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                            </div>
                          </div>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                          <span style={{ fontWeight: 800, fontSize: 16, color: 'var(--ink, #1C1733)' }}>
                            ₹{((p.amount || 0) / 100).toLocaleString('en-IN')}
                          </span>
                          <button
                            type="button"
                            onClick={() => setSelectedReceipt(p)}
                            style={{
                              background: 'var(--lavender-50, #F7F6FF)',
                              border: '1px solid var(--violet-200, #D8D2FA)',
                              color: 'var(--violet-700, #4A3AE0)',
                              fontSize: 12,
                              fontWeight: 700,
                              padding: '7px 14px',
                              borderRadius: 8,
                              cursor: 'pointer',
                              transition: 'all 0.15s ease'
                            }}
                          >
                            View Receipt
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </section>

          <section>
            <div className="section-head">
              <p className="section-title">Edit profile card</p>
              <button className="btn btn-primary" style={{ flex: 'none', padding: '8px 16px', fontSize: '12px' }}>Edit</button>
            </div>
            <div className="manage-list">

              <div className={`manage-item ${openManagePanel === 'skills' ? 'open' : ''}`}>
                <div className="manage-row" onClick={() => toggleManage('skills')}>
                  <div className="m-icon"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#5B6168" strokeWidth="1.8"><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" /></svg></div>
                  <div className="m-body"><div className="m-title">Skills & pricing</div><div className="m-sub">{skills.length} skill{skills.length !== 1 ? 's' : ''} added</div></div>
                  <span className="status-pill done">Complete</span>
                  <svg className="chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#9BA0A6" strokeWidth="1.8"><polyline points="6 9 12 15 18 9" /></svg>
                </div>
                <div className="manage-panel">
                  <div className="manage-panel-inner">
                    {skills.map(skill => (
                      <div className="skill-card" key={skill.id}>
                        <div className="skill-card-head">
                          {skill.name ? <b>{skill.name}</b> : <input type="text" placeholder="Skill name" style={{ border: 'none', background: 'transparent', fontWeight: 600, fontSize: '13px', color: 'var(--ink)' }} onChange={(e) => {
                            setSkills(skills.map(s => s.id === skill.id ? { ...s, name: e.target.value } : s));
                          }} />}
                          <button className="remove-skill" onClick={(e) => { e.stopPropagation(); setSkills(skills.filter(s => s.id !== skill.id)); }}>✕</button>
                        </div>
                        <div className="skill-grid">
                          <div className="field">
                            <label>Skill level</label>
                            <select value={skill.level} onChange={(e) => setSkills(skills.map(s => s.id === skill.id ? { ...s, level: e.target.value } : s))}>
                              <option>Expert</option><option>Fluent</option><option>Intermediate</option><option>Basic</option>
                            </select>
                          </div>
                          <div className="field">
                            <label>Experience</label>
                            <select value={skill.exp} onChange={(e) => setSkills(skills.map(s => s.id === skill.id ? { ...s, exp: e.target.value } : s))}>
                              <option>1-3 yrs</option><option>3-5 yrs</option><option>5+ yrs</option>
                            </select>
                          </div>
                          <div className="field">
                            <label>Starting price</label>
                            <div className="rate-input">
                              <span>₹</span>
                              <input type="text" value={skill.price} onChange={(e) => setSkills(skills.map(s => s.id === skill.id ? { ...s, price: e.target.value } : s))} />
                            </div>
                          </div>
                          <div className="field">
                            <label>Price type</label>
                            <select value={skill.type} onChange={(e) => setSkills(skills.map(s => s.id === skill.id ? { ...s, type: e.target.value } : s))}>
                              <option>Per project</option><option>Per hour</option><option>Per month</option>
                            </select>
                          </div>
                        </div>
                      </div>
                    ))}

                    <button className="add-skill-btn" onClick={(e) => { e.stopPropagation(); setSkills([...skills, { id: Date.now(), name: '', level: 'Expert', exp: '3-5 yrs', price: '', type: 'Per project' }]); }}>+ Add another skill</button>
                  </div>
                </div>
              </div>

              <div className={`manage-item ${openManagePanel === 'edu' ? 'open' : ''}`}>
                <div className="manage-row" onClick={() => toggleManage('edu')}>
                  <div className="m-icon"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#5B6168" strokeWidth="1.8"><path d="M22 10 12 4 2 10l10 6 10-6Z" /><path d="M6 12v5c0 1.5 3 3 6 3s6-1.5 6-3v-5" /></svg></div>
                  <div className="m-body"><div className="m-title">Education & work experience</div><div className="m-sub">{entries.length > 0 ? entries.slice(0, 2).map(e => e.title || 'Entry').join(', ') : 'Add education or experience'}</div></div>
                  <span className="status-pill done">Complete</span>
                  <svg className="chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#9BA0A6" strokeWidth="1.8"><polyline points="6 9 12 15 18 9" /></svg>
                </div>
                <div className="manage-panel">
                  <div className="manage-panel-inner">
                    {entries.map(entry => (
                      <div className="entry-card" key={entry.id}>
                        <div className="entry-grid">
                          <div className="field wide" style={{ display: 'flex', flexDirection: 'row', alignItems: 'center', gap: '8px' }}>
                            <select style={{ flex: 1 }} value={entry.type} onChange={(e) => setEntries(entries.map(ent => ent.id === entry.id ? { ...ent, type: e.target.value } : ent))}>
                              <option>Education</option><option>Work experience</option>
                            </select>
                            <button className="remove-skill" onClick={(e) => { e.stopPropagation(); setEntries(entries.filter(ent => ent.id !== entry.id)); }}>✕</button>
                          </div>
                          <div className="field">
                            <input type="text" placeholder="Degree / Role" value={entry.title} onChange={(e) => setEntries(entries.map(ent => ent.id === entry.id ? { ...ent, title: e.target.value } : ent))} />
                          </div>
                          <div className="field">
                            <input type="text" placeholder="Institution / Company" value={entry.org} onChange={(e) => setEntries(entries.map(ent => ent.id === entry.id ? { ...ent, org: e.target.value } : ent))} />
                          </div>
                          <div className="field wide">
                            <input type="text" placeholder="Year or duration" value={entry.dur} onChange={(e) => setEntries(entries.map(ent => ent.id === entry.id ? { ...ent, dur: e.target.value } : ent))} />
                          </div>
                        </div>
                      </div>
                    ))}
                    <button className="add-skill-btn" onClick={(e) => { e.stopPropagation(); setEntries([...entries, { id: Date.now(), type: 'Education', title: '', org: '', dur: '' }]); }}>+ Add another entry</button>
                  </div>
                </div>
              </div>

              <div className={`manage-item ${openManagePanel === 'certs' ? 'open' : ''}`}>
                <div className="manage-row" onClick={() => toggleManage('certs')}>
                  <div className="m-icon"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#5B6168" strokeWidth="1.8"><circle cx="12" cy="8" r="5" /><path d="M20 21a8 8 0 0 0-16 0" /></svg></div>
                  <div className="m-body"><div className="m-title">Certifications & portfolio</div><div className="m-sub">{certs.length} link{certs.length !== 1 ? 's' : ''} added {certs.some(c => c.type === 'Behance') ? '· Behance connected' : ''}</div></div>
                  <span className="status-pill pending">Add more</span>
                  <svg className="chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#9BA0A6" strokeWidth="1.8"><polyline points="6 9 12 15 18 9" /></svg>
                </div>
                <div className="manage-panel">
                  <div className="manage-panel-inner">
                    {certs.map(cert => (
                      <div key={cert.id} style={{ marginBottom: '12px' }}>
                        <div className="field wide" style={{ display: 'flex', flexDirection: 'row', alignItems: 'center', gap: '8px', marginBottom: '10px' }}>
                          <select style={{ flex: 1 }} value={cert.type} onChange={(e) => setCerts(certs.map(c => c.id === cert.id ? { ...c, type: e.target.value } : c))}>
                            <option>Behance</option><option>Dribbble</option><option>Github</option>
                          </select>
                          <button className="remove-skill" onClick={(e) => { e.stopPropagation(); setCerts(certs.filter(c => c.id !== cert.id)); }}>✕</button>
                        </div>
                        <div className="field wide">
                          <input type="text" value={cert.val} placeholder="https://" onChange={(e) => setCerts(certs.map(c => c.id === cert.id ? { ...c, val: e.target.value } : c))} />
                        </div>
                      </div>
                    ))}

                    <div className="mp-line" style={{ marginTop: '4px' }}>Adding 2 more portfolio links or a certification usually lifts profile strength by another 6–8%.</div>
                    <button className="add-skill-btn" onClick={(e) => { e.stopPropagation(); setCerts([...certs, { id: Date.now(), type: 'Behance', val: '' }]); }}>+ Add certification or link</button>
                  </div>
                </div>
              </div>

              <div className={`manage-item ${openManagePanel === 'langs' ? 'open' : ''}`}>
                <div className="manage-row" onClick={() => toggleManage('langs')}>
                  <div className="m-icon"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#5B6168" strokeWidth="1.8"><path d="M5 8h14M5 12h14M5 16h9" /></svg></div>
                  <div className="m-body"><div className="m-title">Languages</div><div className="m-sub">{langs.length > 0 ? langs.map(l => l.name).join(', ') : 'Add a language'}</div></div>
                  <span className="status-pill done">Complete</span>
                  <svg className="chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#9BA0A6" strokeWidth="1.8"><polyline points="6 9 12 15 18 9" /></svg>
                </div>
                <div className="manage-panel">
                  <div className="manage-panel-inner">
                    <div className="skill-grid" style={{ marginBottom: '10px' }}>
                      <select value={langSelect} onChange={e => setLangSelect(e.target.value)}><option>Hindi</option><option>English</option><option>Bengali</option><option>Marathi</option></select>
                      <select value={langLevel} onChange={e => setLangLevel(e.target.value)}><option>Basic</option><option>Fluent</option><option>Expert</option></select>
                    </div>
                    <div className="tag-box" id="langTagBox">
                      {langs.map(l => (
                        <span className="tag" key={l.id}>{l.name} · {l.level} <button onClick={(e) => { e.stopPropagation(); setLangs(langs.filter(lang => lang.id !== l.id)); }}>✕</button></span>
                      ))}
                    </div>
                    <button className="add-skill-btn" style={{ marginTop: '11px' }} onClick={(e) => {
                      e.stopPropagation();
                      if (langSelect && langLevel) {
                        setLangs([...langs, { id: Date.now(), name: langSelect, level: langLevel }]);
                        setLangSelect('Hindi'); setLangLevel('Basic');
                      }
                    }}>+ Add another language</button>
                  </div>
                </div>
              </div>

              <div className={`manage-item ${openManagePanel === 'avail' ? 'open' : ''}`}>
                <div className="manage-row" onClick={() => toggleManage('avail')}>
                  <div className="m-icon"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#5B6168" strokeWidth="1.8"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 3" /></svg></div>
                  <div className="m-body"><div className="m-title">Availability & work preferences</div><div className="m-sub">Full-time · available now</div></div>
                  <span className="status-pill done">Complete</span>
                  <svg className="chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#9BA0A6" strokeWidth="1.8"><polyline points="6 9 12 15 18 9" /></svg>
                </div>
                <div className="manage-panel">
                  <div className="manage-panel-inner">
                    <div className="skill-grid" style={{ marginBottom: '10px' }}>
                      <select defaultValue="Full-time"><option>Full-time</option><option>Part-time</option><option>Weekends only</option></select>
                      <select defaultValue="Available now"><option>Available now</option><option>Within 1 week</option><option>Within 1 month</option></select>
                    </div>
                    <div className="info-card" style={{ marginBottom: '10px' }}>
                      <div className="info-card-head"><b style={{ fontSize: '12.5px' }}>Availability calendar</b></div>
                      <div className="day-pills">
                        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(day => (
                          <div
                            key={day}
                            className={`day-pill ${availDays.includes(day) ? 'active' : ''}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (availDays.includes(day)) {
                                setAvailDays(availDays.filter(d => d !== day));
                              } else {
                                setAvailDays([...availDays, day]);
                              }
                            }}
                            style={{ cursor: 'pointer' }}
                          >{day}</div>
                        ))}
                      </div>
                      <div className="time-row">
                        <select defaultValue="10:00 AM"><option>9:00 AM</option><option>10:00 AM</option><option>11:00 AM</option></select>
                        <span className="to">to</span>
                        <select defaultValue="6:00 PM"><option>5:00 PM</option><option>6:00 PM</option><option>7:00 PM</option></select>
                      </div>
                    </div>
                    <div className="mp-line" style={{ marginBottom: 0 }}>Preferred project size: ₹3,000 – ₹15,000</div>
                  </div>
                </div>
              </div>

              <div className={`manage-item ${openManagePanel === 'intro' ? 'open' : ''}`}>
                <div className="manage-row" onClick={() => toggleManage('intro')}>
                  <div className="m-icon"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#5B6168" strokeWidth="1.8"><path d="M12 1a4 4 0 0 0-4 4v6a4 4 0 0 0 8 0V5a4 4 0 0 0-4-4Z" /><path d="M19 10v1a7 7 0 0 1-14 0v-1M12 18v4" /></svg></div>
                  <div className="m-body"><div className="m-title">Voice & video intro</div><div className="m-sub">Adds about 8% to your profile strength</div></div>
                  <span className="status-pill pending">Not added</span>
                  <svg className="chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#9BA0A6" strokeWidth="1.8"><polyline points="6 9 12 15 18 9" /></svg>
                </div>
                <div className="manage-panel">
                  <div className="manage-panel-inner">
                    <div className="skill-grid">
                      <div className="upload-box"><div>🎙️</div><p>7s Voice intro</p><p className="small">Hold to record</p></div>
                      <div className="upload-box"><div>🎥</div><p>15s Video intro</p><p className="small">Tap to upload</p></div>
                    </div>
                    <div className="mp-line" style={{ marginTop: '10px' }}>Clients reply about 40% more often when a voice or video intro is added.</div>
                  </div>
                </div>
              </div>

              <div className={`manage-item ${openManagePanel === 'resume' ? 'open' : ''}`}>
                <div className="manage-row" onClick={() => toggleManage('resume')}>
                  <div className="m-icon"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#5B6168" strokeWidth="1.8"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" /><path d="M14 2v6h6" /></svg></div>
                  <div className="m-body"><div className="m-title">Resume</div><div className="m-sub">rahul_kumar_resume.pdf</div></div>
                  <span className="status-pill done">Uploaded</span>
                  <svg className="chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#9BA0A6" strokeWidth="1.8"><polyline points="6 9 12 15 18 9" /></svg>
                </div>
                <div className="manage-panel">
                  <div className="manage-panel-inner">
                    <div className="upload-box done" onClick={(e) => e.stopPropagation()}>
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M14 3v5a1 1 0 0 0 1 1h5" /><path d="M6 21h12a1 1 0 0 0 1-1V7l-5-5H6a1 1 0 0 0-1 1v17a1 1 0 0 0 1 1z" /></svg>
                      <p>rahul_kumar_resume.pdf</p>
                      <p className="small">Tap to replace</p>
                    </div>
                    <div className="mp-line" style={{ marginTop: '10px', marginBottom: 0 }}>Want to know how this resume actually performs? <a className="mp-link" onClick={(e) => { e.stopPropagation(); onOpenResumeCheck?.(); }}>Open Resume Journey →</a></div>
                  </div>
                </div>
              </div>

              <div className={`manage-item ${openManagePanel === 'idverify' ? 'open' : ''}`}>
                <div className="manage-row" onClick={() => toggleManage('idverify')}>
                  <div className="m-icon"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#5B6168" strokeWidth="1.8"><path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z" /></svg></div>
                  <div className="m-body"><div className="m-title">ID verification</div><div className="m-sub">Adds about 12% and the verified tick</div></div>
                  <span className="status-pill pending">Pending</span>
                  <svg className="chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#9BA0A6" strokeWidth="1.8"><polyline points="6 9 12 15 18 9" /></svg>
                </div>
                <div className="manage-panel">
                  <div className="manage-panel-inner">
                    <div className="field">
                      <label>Government ID number</label>
                      <div className="verify-row">
                        <input type="text" placeholder="Aadhaar / PAN number" />
                        <button className="mp-btn" onClick={(e) => e.stopPropagation()}>Verify</button>
                      </div>
                    </div>
                    <div className="upload-box" onClick={(e) => e.stopPropagation()}>
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z" /></svg>
                      <p>Upload ID photo</p>
                      <p className="small">Aadhaar, PAN, or Passport</p>
                    </div>
                    <div className="mp-line" style={{ marginTop: '10px', marginBottom: 0 }}>Verify to get the blue tick and a <b>12% strength boost</b> — verified profiles get replies 4.5x more often.</div>
                  </div>
                </div>
              </div>

            </div>
            <div className="footer-space"></div>
          </section>

          <section>
            <button className="btn btn-primary" style={{ width: '100%' }} onClick={() => setResumeConverted(true)}>
              {resumeConverted ? '✓ Converted to resume' : '📝 Convert my details into resume'}
            </button>
            {resumeConverted && (
              <div style={{ display: 'flex', gap: '10px', marginTop: '10px' }}>
                <button className="btn btn-ghost" style={{ flex: 1 }}>⬇️ Download</button>
                <button className="btn btn-ghost" style={{ flex: 1 }}>🔗 Share</button>
              </div>
            )}
            <div className="footer-space"></div>
          </section>
        </div>
      )}

      {currentView === 'leads' && (
        <div className="app-view active screen">
          <div className="topbar">
            <div>
              <p className="greeting-eyebrow">Wednesday, 6 May</p>
              <p className="greeting">Your leads</p>
            </div>
            <div className="topbar-actions" style={{ position: 'relative' }}>
              <button
                type="button"
                className={`icon-btn ${isNotificationsOpen ? 'active' : ''}`}
                aria-label="Notifications"
                onClick={() => {
                  setIsNotificationsOpen(prev => !prev);
                  setIsProfileMenuOpen(false);
                }}
                title="Notifications"
              >
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#5B6168" strokeWidth="1.8">
                  <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.7 21a2 2 0 0 1-3.4 0" />
                </svg>
                {unreadNotifications > 0 && <span className="dot"></span>}
              </button>

              <button
                type="button"
                className={`avatar-chip ${isProfileMenuOpen ? 'ring-active' : ''}`}
                onClick={() => {
                  setIsProfileMenuOpen(prev => !prev);
                  setIsNotificationsOpen(false);
                }}
                title="Account & Profile Menu"
                aria-label="Account Profile"
              >
                {(userData?.name || 'R')[0].toUpperCase()}
              </button>

              {/* Notifications Dropdown */}
              {isNotificationsOpen && (
                <>
                  <div className="popover-backdrop" onClick={() => setIsNotificationsOpen(false)} />
                  <div className="notifications-popover">
                    <div className="notif-head">
                      <div className="notif-title-row">
                        <h4>Notifications</h4>
                        {unreadNotifications > 0 && (
                          <span className="notif-count-pill">{unreadNotifications} new</span>
                        )}
                      </div>
                      {unreadNotifications > 0 && (
                        <button className="notif-mark-read" onClick={markAllNotificationsRead}>Mark all read</button>
                      )}
                    </div>

                    <div className="notif-list">
                      {notifications.map(n => (
                        <div
                          key={n.id}
                          className={`notif-item ${n.unread ? 'unread' : ''}`}
                          onClick={() => handleNotificationClick(n)}
                        >
                          <div className="notif-avatar">{n.avatar}</div>
                          <div className="notif-body">
                            <div className="notif-top">
                              <span className="notif-sender">{n.sender}</span>
                              <span className="notif-time">{n.time}</span>
                            </div>
                            <p className="notif-title">{n.title}</p>
                            <p className="notif-desc">{n.desc}</p>
                          </div>
                          {n.unread && <span className="notif-unread-dot" />}
                        </div>
                      ))}
                    </div>

                    <div className="notif-footer">
                      <button
                        className="notif-footer-btn"
                        onClick={() => {
                          setIsNotificationsOpen(false);
                          setCurrentView('leads');
                        }}
                      >
                        View all leads & updates →
                      </button>
                    </div>
                  </div>
                </>
              )}

              {/* Profile Menu Dropdown */}
              {isProfileMenuOpen && (
                <>
                  <div className="popover-backdrop" onClick={() => setIsProfileMenuOpen(false)} />
                  <div className="profile-menu-popover">
                    <div className="prof-menu-header">
                      <div className="prof-menu-avatar">
                        {(userData?.name || 'R')[0].toUpperCase()}
                      </div>
                      <div className="prof-menu-meta">
                        <h4>{userData?.name || 'Rahul Kumar'}</h4>
                        <p>UI Designer & Brand Specialist</p>
                        <span className="prof-status-tag">🟢 Available Now · Noida</span>
                      </div>
                    </div>

                    <div className="prof-menu-links">
                      <button
                        className="prof-menu-item"
                        onClick={() => {
                          setIsProfileMenuOpen(false);
                          setIsProfileModalOpen(true);
                        }}
                      >
                        <span className="prof-icon">👁️</span>
                        <div>
                          <div className="prof-item-title">Preview Public Profile</div>
                          <div className="prof-item-sub">How clients and recruiters see your card</div>
                        </div>
                      </button>

                      <button
                        className="prof-menu-item"
                        onClick={() => {
                          setIsProfileMenuOpen(false);
                          setCurrentView('dashboard');
                          setOpenManagePanel('skills');
                          const el = document.querySelector('.manage-list');
                          if (el) el.scrollIntoView({ behavior: 'smooth' });
                        }}
                      >
                        <span className="prof-icon">✏️</span>
                        <div>
                          <div className="prof-item-title">Edit Skills & Pricing</div>
                          <div className="prof-item-sub">Update rates, experience, and certifications</div>
                        </div>
                      </button>

                      <button
                        className="prof-menu-item"
                        onClick={() => {
                          setIsProfileMenuOpen(false);
                          onOpenResumeCheck?.();
                        }}
                      >
                        <span className="prof-icon">📄</span>
                        <div>
                          <div className="prof-item-title">Resume Journey</div>
                          <div className="prof-item-sub">AI keyword checks & instant optimization</div>
                        </div>
                      </button>

                      <button
                        className="prof-menu-item"
                        onClick={() => {
                          setIsProfileMenuOpen(false);
                          onClose?.();
                        }}
                      >
                        <span className="prof-icon">🏠</span>
                        <div>
                          <div className="prof-item-title">Back to LucoHire Home</div>
                          <div className="prof-item-sub">Return to homepage search & browse</div>
                        </div>
                      </button>
                    </div>

                    <div className="prof-menu-footer">
                      <button
                        className="prof-signout-btn"
                        onClick={() => {
                          setIsProfileMenuOpen(false);
                          onOpenAuth?.();
                        }}
                      >
                        🚪 Sign Out / Switch Account
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>

          <section>
            <div className="leads-hero">
              <div className="lh-top">
                <div>
                  <div className="lh-num">6</div>
                  <div className="lh-lbl">WhatsApp leads this week</div>
                </div>
                <div className="lh-cap">2 of 3 used on Free</div>
              </div>
              <div className="lh-progress">
                <div className="lh-progress-track"><div className="lh-progress-fill" style={{ width: '67%' }}></div></div>
                <div className="lh-progress-note">1 lead left this week · resets in 3 days · <a href="#pro" style={{ color: '#fff', fontWeight: 700, textDecoration: 'underline' }}>go unlimited</a></div>
              </div>
              <div className="lh-mini-stats">
                <div className="lh-mini-stat"><div className="v">92%</div><div className="k">Response rate</div></div>
                <div className="lh-mini-stat"><div className="v">1</div><div className="k">Won this week</div></div>
                <div className="lh-mini-stat"><div className="v">12m</div><div className="k">Avg. reply time</div></div>
              </div>
              <div className="lh-by-skill">
                <span className="lh-skill-chip"><b>3</b> Figma UI Design</span>
                <span className="lh-skill-chip"><b>2</b> Logo Design</span>
                <span className="lh-skill-chip"><b>1</b> Brand Identity</span>
              </div>
            </div>
          </section>

          <div className="leads-sticky-filters">
            <p className="filter-label">Filter by skill — you're registered for 3</p>
            <div className="filter-group-container">
              <div className="lead-filters" ref={skillFilterRef}>
                {['All skills', 'Figma UI Design', 'Logo Design', 'Brand Identity'].map(f => (
                  <div key={f} className={`skill-filter ${skillFilter === f ? 'active' : ''}`} onClick={() => setSkillFilter(f)}>{f}</div>
                ))}
              </div>
            </div>
            <p className="filter-label" style={{ marginTop: '12px' }}>Filter by status</p>
            <div className="lead-filters">
              {['All · 6', 'New · 2', 'Replied · 3', 'Won · 1'].map(f => (
                <div key={f} className={`lead-filter ${statusFilter === f ? 'active' : ''}`} onClick={() => setStatusFilter(f)}>{f}</div>
              ))}
            </div>
          </div>

          <section style={{ marginTop: '14px' }}>
            {filteredLeads.length === 0 ? (
              <div style={{ padding: '32px 16px', textAlign: 'center', background: '#F8F9FA', borderRadius: '12px', color: 'var(--ink-soft)' }}>
                <p style={{ fontWeight: 600, fontSize: '14px', margin: 0 }}>No leads match this filter</p>
                <button 
                  onClick={() => { setSkillFilter('All skills'); setStatusFilter('All · 6'); }} 
                  style={{ marginTop: '10px', fontSize: '13px', color: 'var(--teal)', fontWeight: 600, border: 'none', background: 'none', cursor: 'pointer' }}
                >
                  Reset filters
                </button>
              </div>
            ) : filteredLeads.map((lead) => (
              <div className="lead-card" key={lead.id} style={{ marginBottom: '14px' }}>
                <div className="lead-match-row">
                  {lead.chips.map(c => <span key={c} className="lead-match-chip">{c}</span>)}
                </div>
                <div className="lead-top">
                  <div className="lead-avatar">{lead.avatar}</div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="lead-name-row"><span className="lead-name">{lead.name}</span><span className="lead-time">{lead.time}</span></div>
                    <p className="lead-brief">{lead.brief}</p>
                  </div>
                </div>
                <div className="lead-meta-row">
                  <span className="lead-budget">{lead.budget}</span>
                  {lead.timeline && <span className="lead-timeline">{lead.timeline}</span>}
                  <span className={`lead-status ${lead.statusClass}`}>{lead.status}</span>
                </div>

                {lead.extraQuote && (
                  <div style={{ fontSize: '13px', color: 'var(--ink-light)', marginBottom: '14px', padding: '10px', background: '#F8F9FA', borderRadius: '8px' }}>
                    {lead.extraQuote}
                  </div>
                )}

                <div className="lead-actions">
                  <button className="btn btn-whatsapp" onClick={() => window.open(`https://wa.me/?text=${encodeURIComponent(`Hi ${lead.name}, I am interested in your project on LucoHire: "${lead.brief}"`)}`, '_blank')}>💬 Chat</button>
                  <button className="btn btn-quote" onClick={(e) => toggleQuote(e, lead.id)}>💰 Send my quote</button>
                  <button className="btn btn-call" title="Request a call" onClick={() => alert(`Call request registered for ${lead.name}. LucoHire WhatsApp will connect you shortly.`)}>📞</button>
                </div>
                <button className="btn btn-ghost" style={{ width: '100%', marginTop: '8px' }} onClick={() => setSelectedProject(lead)}>View project</button>

                {sentQuotes.includes(lead.id) && (
                  <div style={{ marginTop: '12px', background: '#eaf8f0', color: '#16a34a', padding: '10px 14px', borderRadius: '8px', fontSize: '12.5px', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '6px' }}>
                    ✓ Quote sent — {lead.name.split(' ')[0]} will see it on WhatsApp
                  </div>
                )}

                <div className={`quote-panel ${openQuotePanel === lead.id ? 'open' : ''}`}>
                  <div className="quote-inner">
                    <div className="quote-fields">
                      <div className="quote-field">
                        <label>Your price</label>
                        <input type="text" placeholder="₹ 14,000" />
                      </div>
                      <div className="quote-field">
                        <label>Your timeline</label>
                        <select>
                          <option>Same as asked — 10 days</option>
                          <option>7 days</option>
                          <option>14 days</option>
                          <option>Custom</option>
                        </select>
                      </div>
                    </div>
                    <div className="quote-note">
                      <textarea placeholder="Optional note — e.g. what's included, or why the price differs"></textarea>
                    </div>
                    <div className="quote-submit-row">
                      <span className="quote-accept-link">Accept as-is instead</span>
                      <button className="btn btn-primary" onClick={() => {
                        setOpenQuotePanel(null);
                        if (!sentQuotes.includes(lead.id)) {
                          setSentQuotes([...sentQuotes, lead.id]);
                        }
                      }}>Send quote</button>
                    </div>
                  </div>
                </div>
              </div>
            ))}
            <div className="footer-space"></div>
          </section>
        </div>
      )}


      {/* USER PAYMENT RECEIPT MODAL */}
      {selectedReceipt && (
        <div
          className="profile-modal open"
          onClick={() => setSelectedReceipt(null)}
          style={{ zIndex: 1300 }}
        >
          <div
            className="profile-modal-sheet"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: '440px', padding: 22 }}
          >
            <div className="profile-modal-close" onClick={() => setSelectedReceipt(null)}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"><path d="M6 6l12 12M18 6L6 18" /></svg>
            </div>
            
            <div style={{ textAlign: 'center', marginBottom: 16 }}>
              <div style={{ width: 44, height: 44, borderRadius: '50%', background: '#DCFCE7', color: '#16A34A', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 8px', fontSize: 20 }}>
                ✓
              </div>
              <h3 style={{ margin: 0, fontSize: 18, fontWeight: 800, color: '#1C1733' }}>
                Payment Receipt
              </h3>
              <p style={{ margin: '4px 0 0', fontSize: 12, color: '#75708F' }}>
                Official Transaction Summary · Secured by Razorpay
              </p>
            </div>

            <div style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: 12, padding: 14, marginBottom: 14 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8, fontSize: 13 }}>
                <span style={{ color: '#64748B' }}>Plan Name:</span>
                <span style={{ fontWeight: 700, color: '#0F172A' }}>{selectedReceipt.plan_name}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8, fontSize: 13 }}>
                <span style={{ color: '#64748B' }}>Amount Paid:</span>
                <span style={{ fontWeight: 800, color: '#16A34A', fontSize: 16 }}>
                  ₹{((selectedReceipt.amount || 0) / 100).toLocaleString('en-IN')} {selectedReceipt.currency || 'INR'}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                <span style={{ color: '#64748B' }}>Payment Status:</span>
                <span style={{ fontWeight: 700, color: selectedReceipt.status === 'captured' ? '#15803D' : '#B45309', background: selectedReceipt.status === 'captured' ? '#DCFCE7' : '#FEF3C7', padding: '1px 8px', borderRadius: 999, fontSize: 11 }}>
                  {selectedReceipt.status === 'captured' ? 'SUCCESS / CAPTURED' : selectedReceipt.status.toUpperCase()}
                </span>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12, color: '#334155', marginBottom: 18 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748B' }}>Transaction ID:</span>
                <span style={{ fontFamily: 'monospace', fontWeight: 600 }}>#{selectedReceipt.id}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748B' }}>Razorpay Payment ID:</span>
                <span style={{ fontFamily: 'monospace', fontWeight: 700, color: '#4A3AE0' }}>{selectedReceipt.razorpay_payment_id || '—'}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748B' }}>Razorpay Order ID:</span>
                <span style={{ fontFamily: 'monospace', fontWeight: 600 }}>{selectedReceipt.razorpay_order_id}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748B' }}>Date &amp; Time:</span>
                <span>{new Date(selectedReceipt.created_at).toLocaleString('en-IN')}</span>
              </div>
            </div>

            <button
              type="button"
              className="btn btn-primary"
              style={{ width: '100%', padding: '10px', fontSize: 13, fontWeight: 700 }}
              onClick={() => window.print()}
            >
              Print / Save Receipt
            </button>
          </div>
        </div>
      )}

      {(currentView === 'dashboard' || currentView === 'leads') && (
        <div className="bottom-nav">
          <div className={`nav-item ${currentView === 'dashboard' ? 'active' : ''}`} onClick={() => {
            setCurrentView('dashboard');
            const container = document.querySelector('.candidate-dashboard-container');
            if (container) container.scrollTo({ top: 0, behavior: 'smooth' });
          }}>
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9"><rect x="3" y="3" width="7" height="9" rx="1.5" /><rect x="14" y="3" width="7" height="5" rx="1.5" /><rect x="14" y="12" width="7" height="9" rx="1.5" /><rect x="3" y="16" width="7" height="5" rx="1.5" /></svg>
            Dashboard{currentView === 'dashboard' && <span className="nav-dot"></span>}
          </div>
          <div className={`nav-item ${currentView === 'leads' ? 'active' : ''}`} onClick={() => {
            setCurrentView('leads');
            const container = document.querySelector('.candidate-dashboard-container');
            if (container) container.scrollTo({ top: 0, behavior: 'smooth' });
          }}>
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9"><path d="M21 11.5a8.4 8.4 0 0 1-8.5 8.4H12a8.7 8.7 0 0 1-4-1L3 20l1.2-3.6a8.3 8.3 0 0 1-1.2-4.4A8.4 8.4 0 0 1 11.5 3h.5a8.4 8.4 0 0 1 8.4 8Z" /></svg>
            Leads{currentView === 'leads' && <span className="nav-dot"></span>}
          </div>
          <div className="nav-item" onClick={() => onOpenResumeCheck?.()}>
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" /><path d="M14 2v6h6" /><path d="M9 13h6M9 17h6" /></svg>
            Resume Journey
          </div>
          <div className="nav-item" onClick={() => {
            const sec = document.getElementById('userSubscriptionSection');
            if (sec) sec.scrollIntoView({ behavior: 'smooth' });
          }}>
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9"><rect x="2" y="5" width="20" height="14" rx="2" /><line x1="2" y1="10" x2="22" y2="10" /></svg>
            My Plan
          </div>
        </div>
      )}

      
      {/* Project Details Modal (Bug 9) */}
      {selectedProject && (
        <div className="profile-modal open" onClick={() => setSelectedProject(null)} style={{ zIndex: 1200 }}>
          <div className="profile-modal-sheet" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '440px' }}>
            <div className="profile-modal-close" onClick={() => setSelectedProject(null)}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"><path d="M6 6l12 12M18 6L6 18" /></svg>
            </div>
            <p className="profile-modal-tag">Project requirement details</p>
            
            <div style={{ marginTop: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '12px' }}>
                <div className="lead-avatar" style={{ width: '42px', height: '42px', fontSize: '16px' }}>{selectedProject.avatar}</div>
                <div>
                  <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 700, color: 'var(--ink)' }}>{selectedProject.name}</h3>
                  <span style={{ fontSize: '12px', color: 'var(--ink-soft)' }}>Posted {selectedProject.time}</span>
                </div>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '14px' }}>
                {selectedProject.chips.map((c: string) => <span key={c} className="lead-match-chip">{c}</span>)}
              </div>

              <div style={{ background: '#F8F9FA', borderRadius: '12px', padding: '14px', marginBottom: '14px' }}>
                <h4 style={{ margin: '0 0 6px 0', fontSize: '13px', fontWeight: 700, color: 'var(--ink)' }}>Project Brief</h4>
                <p style={{ margin: 0, fontSize: '13px', lineHeight: '1.5', color: 'var(--ink-light)' }}>{selectedProject.brief}</p>
              </div>

              <div style={{ display: 'flex', gap: '10px', marginBottom: '16px' }}>
                <div style={{ flex: 1, padding: '10px 12px', background: 'var(--teal-wash)', borderRadius: '10px' }}>
                  <div style={{ fontSize: '11px', color: 'var(--teal-deep)', fontWeight: 600 }}>Budget</div>
                  <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--teal-deep)', marginTop: '2px' }}>{selectedProject.budget}</div>
                </div>
                {selectedProject.timeline && (
                  <div style={{ flex: 1, padding: '10px 12px', background: '#F8F9FA', borderRadius: '10px' }}>
                    <div style={{ fontSize: '11px', color: 'var(--ink-soft)', fontWeight: 600 }}>Timeline</div>
                    <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--ink)', marginTop: '2px' }}>{selectedProject.timeline}</div>
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <button 
                  className="btn btn-whatsapp" 
                  style={{ width: '100%', justifyContent: 'center', padding: '12px' }}
                  onClick={() => {
                    window.open(`https://wa.me/?text=${encodeURIComponent(`Hi ${selectedProject.name}, I saw your project on LucoHire: "${selectedProject.brief}". I'd like to discuss the scope and timeline.`)}`, '_blank');
                  }}
                >
                  💬 Chat on WhatsApp
                </button>
                <button 
                  className="btn btn-quote" 
                  style={{ width: '100%', justifyContent: 'center', padding: '12px' }}
                  onClick={(e) => {
                    toggleQuote(e, selectedProject.id);
                    setSelectedProject(null);
                  }}
                >
                  💰 Send customized quote
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* View Profile Modal */}
      <div className={`profile-modal ${isProfileModalOpen ? 'open' : ''}`} onClick={() => setIsProfileModalOpen(false)}>
        <div className="profile-modal-sheet" onClick={(e) => e.stopPropagation()}>
          <div className="profile-modal-close" onClick={() => setIsProfileModalOpen(false)}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </div>
          <p className="profile-modal-tag">Your profile — as clients see it</p>

          <div className="candidate-card">
            <div className="cand-head-row">
              <div className="photo-wrap">
                <div className="cand-photo">{(userData?.name || 'RK').substring(0, 2).toUpperCase()}</div>
                <span className="avail-badge-photo">Available Now</span>
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="cand-name-row">
                  <span className="cand-name">{userData?.name || 'Rahul Kumar'}</span>
                  <span className="verified-tick" title="Identity verified">
                    <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3"><polyline points="20 6 9 17 4 12" /></svg>
                  </span>
                </div>
                <p className="cand-title">UI Designer & Brand Specialist</p>
                <p className="cand-meta">
                  <span>📍 Noida, Uttar Pradesh</span><span className="sep"></span>
                  <span>🌐 Remote OK</span>
                </p>
              </div>
              <div className="strength-chip">
                <div className="pct">72%</div>
                <div className="cap">Profile Strength</div>
                <div className="bar"><span style={{ width: '72%' }}></span></div>
              </div>
            </div>

            <div className="cand-stats">
              <div className="cand-stat"><div className="num">3–5 yrs</div><div className="lbl">Experience</div></div>
              <div className="cand-stat"><div className="num">Full-time</div><div className="lbl">Availability</div></div>
              <div className="cand-stat"><div className="num">Today</div><div className="lbl">Available to start</div></div>
            </div>

            <div className="cand-block">
              <p className="lbl">About</p>
              <p className="about-text">Helps early-stage brands look credible, fast — 80+ logo and UI projects delivered for founders and small teams across India.</p>
            </div>

            <div className="cand-block">
              <p className="lbl">Top Skills</p>
              <div className="skill-row">
                <span className="skill-pill">Figma UI Design <span className="price">₹8,000/project</span></span>
                <span className="skill-pill">Logo Design <span className="price">₹3,000/project</span></span>
                <span className="skill-pill">Brand Identity <span className="price">₹12,000/project</span></span>
              </div>
            </div>

            <div className="cand-block">
              <div className="highlight-row">
                <div className="highlight-box green"><span className="ic">💰</span><div><b>₹3,000</b><span>Starting price</span></div></div>
                <div className="highlight-box amber"><span className="ic">🗣️</span><div><b>Hindi, English</b><span>2 Languages</span></div></div>
              </div>
            </div>

            <div className="cand-block" style={{ marginBottom: 0 }}>
              <div className="verify-list">
                <div className="verify-item"><span className="dot"><svg width="8" height="8" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3.5"><polyline points="20 6 9 17 4 12" /></svg></span> Resume Verified</div>
                <div className="verify-item"><span className="dot"><svg width="8" height="8" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3.5"><polyline points="20 6 9 17 4 12" /></svg></span> Mobile Verified</div>
                <div className="verify-item"><span className="dot"><svg width="8" height="8" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3.5"><polyline points="20 6 9 17 4 12" /></svg></span> Email Verified</div>
              </div>
              <p style={{ fontSize: '11px', color: 'var(--ink-faint)', marginTop: '11px' }}>Profile updated: 2 days ago</p>
            </div>

            <div className="cand-actions" style={{ marginTop: '16px' }}>
              <button className="btn btn-whatsapp">💬 WhatsApp</button>
              <button className="btn btn-call" title="Call">📞</button>
            </div>
          </div>
        </div>
      </div>

      {/* CONFIRM CANCEL AUTO-RENEW MODAL */}
      {confirmCancelAutoRenewModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0, 0, 0, 0.65)',
            backdropFilter: 'blur(5px)',
            zIndex: 99999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 20
          }}
          onClick={() => setConfirmCancelAutoRenewModal(false)}
        >
          <div
            style={{
              background: '#FFFFFF',
              borderRadius: 20,
              maxWidth: 440,
              width: '100%',
              padding: '28px 24px',
              textAlign: 'center',
              boxShadow: '0 20px 40px rgba(0,0,0,0.3)'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ fontSize: 38, marginBottom: 10 }}>⚠️</div>
            <h3 style={{ fontSize: 18, fontWeight: 800, color: '#111827', margin: '0 0 8px' }}>
              Remove Auto-Subscription?
            </h3>
            <p style={{ fontSize: '13.5px', color: '#4B5563', lineHeight: 1.5, margin: '0 0 20px' }}>
              Aapka Pro plan expire hone tak puri tarah se active rahega aur saare benefits milenge. Lekin plan expire hone par yeh automatically renew nahi hoga.
            </p>
            <div style={{ display: 'flex', gap: 10 }}>
              <button
                type="button"
                onClick={() => setConfirmCancelAutoRenewModal(false)}
                style={{
                  flex: 1,
                  padding: '10px 14px',
                  borderRadius: 10,
                  border: '1px solid #D1D5DB',
                  background: '#F3F4F6',
                  color: '#374151',
                  fontWeight: 600,
                  fontSize: 13,
                  cursor: 'pointer'
                }}
              >
                Keep Auto-Renew
              </button>
              <button
                type="button"
                disabled={isTogglingAutoRenew}
                onClick={() => {
                  setConfirmCancelAutoRenewModal(false);
                  handleToggleAutoRenew(false);
                }}
                style={{
                  flex: 1,
                  padding: '10px 14px',
                  borderRadius: 10,
                  border: 'none',
                  background: '#DC2626',
                  color: '#FFFFFF',
                  fontWeight: 700,
                  fontSize: 13,
                  cursor: 'pointer'
                }}
              >
                {isTogglingAutoRenew ? 'Removing...' : 'Yes, Remove'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}