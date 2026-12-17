import React, { useEffect, useState } from 'react';
import './ResumeAnalyzerView.css';
import { jsPDF } from 'jspdf';
import { getPublicPlans, getCurrentUser, getUserRole, logout, fetchCreditBalance, UserCreditBalance, BuiltResumeData } from '../api';
import { LucoBrand } from './LucoLogo';
import ResumeBuilderModal from './ResumeBuilderModal';
import { generateAtsPdfBlob, buildStructuredAtsDataFromAnalysis } from '../utils/atsResumePdf';
import { loadSecondaryFonts } from '../utils/editorFonts';
import { initResumeAnalyzerRuntime } from '../utils/resumeAnalyzerRuntime';

export default function ResumeAnalyzerView({
  currentUser: propUser,
  userRole: propRole,
  onLogout,
  onOpenProfile,
  onOpenEmployerDashboard,
  onBack,
  onGoToFreelancers,
  onOpenAuth,
  onOpenRoleChooser,
  onOpenCandidateReg,
  onGoToPricing,
  onUpgradePlan
}: any) {
  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);
  const [isBuilderOpen, setIsBuilderOpen] = useState(false);
  const [builderInitialTab, setBuilderInitialTab] = useState<'details' | 'upload' | 'templates'>('details');
  const [isUnlockModalOpen, setIsUnlockModalOpen] = useState(false);
  const [candidatePlans, setCandidatePlans] = useState<any[]>([]);
  const [resumePlanPrice, setResumePlanPrice] = useState('₹499');
  const [creditBalance, setCreditBalance] = useState<UserCreditBalance | null>(null);

  const loadCredits = () => {
    fetchCreditBalance().then(bal => {
      if (bal && bal.success) {
        setCreditBalance(bal);
      }
    }).catch(() => {});
  };

  useEffect(() => {
    loadCredits();
    const handleCreditUpdate = (e: any) => {
      if (e?.detail?.credits_remaining !== undefined) {
        setCreditBalance(prev => prev ? {
          ...prev,
          credits_remaining: e.detail.credits_remaining,
          credits_total: e.detail.credits_total ?? prev.credits_total,
        } : {
          success: true,
          hasPlan: true,
          plan: 'Active Plan',
          credits_remaining: e.detail.credits_remaining,
          credits_total: e.detail.credits_total ?? 0,
          credits_used: 0,
        });
      } else {
        loadCredits();
      }
    };
    window.addEventListener('luco_credits_updated', handleCreditUpdate);
    window.addEventListener('luco_credits_exhausted', loadCredits);
    return () => {
      window.removeEventListener('luco_credits_updated', handleCreditUpdate);
      window.removeEventListener('luco_credits_exhausted', loadCredits);
    };
  }, []);

  useEffect(() => {
    getPublicPlans('candidate').then(res => {
      const plansList = res?.plans?.filter((x: any) => x.is_active) || [];
      if (plansList.length > 0) {
        setCandidatePlans(plansList);
        if (plansList[0]?.price_amount) setResumePlanPrice(plansList[0].price_amount);
      }
    }).catch(() => { });
  }, []);
  const user = propUser || (typeof window !== 'undefined' ? getCurrentUser() : null);
  const role = propRole || (typeof window !== 'undefined' ? getUserRole() : '');

  useEffect(() => {
    window.scrollTo(0, 0);
    (window as any).jsPDF = jsPDF;
    (window as any).lucoGenerateAtsPdfBlob = generateAtsPdfBlob;
    (window as any).lucoBuildStructuredAtsData = buildStructuredAtsDataFromAnalysis;
    (window as any).lucoCurrentUser = user;
    (window as any).lucoUserRole = role;
    (window as any).lucoOpenResumeBuilder = (tab?: 'details' | 'upload' | 'templates') => {
      setBuilderInitialTab(tab || 'details');
      setIsBuilderOpen(true);
    };
    (window as any).lucoGoToPricing = () => {
      if (onGoToPricing) {
        onGoToPricing();
      } else {
        window.location.hash = 'pricingSection';
        const el = document.getElementById('pricingSection');
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    };
    (window as any).lucoOpenAuth = () => {
      if (onOpenAuth) onOpenAuth();
    };

    (window as any).handleLockClick = () => {
      setIsUnlockModalOpen(true);
    };

    loadSecondaryFonts();
    const cleanupRuntime = initResumeAnalyzerRuntime();

    // Clean stale flags on mount
    localStorage.removeItem('luco_plan_upgraded');
    localStorage.removeItem('luco_is_premium');

    return () => {
      document.body.classList.remove('report-unlocked', 'report-locked', 'is-paid-unlocked', 'preview-mode');
      cleanupRuntime();
    };
  }, []);

  return (
    <div className="resume-check-container" style={{ background: '#fff', width: '100%', minHeight: '100vh' }}>
      <div className="app">

        {/*  ================= UPLOAD VIEW =================  */}
        <section className="view" id="uploadView">
          <header className="header" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', padding: '16px 20px', borderBottom: '1px solid var(--line)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <button
                type="button"
                onClick={onBack || (() => window.history.back())}
                className="header-back-btn"
                aria-label="Back"
                style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '14.5px', fontWeight: 600, color: 'var(--ink)', cursor: 'pointer', background: 'none', border: 'none', padding: '6px 8px', borderRadius: '8px' }}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M19 12H5M12 19l-7-7 7-7" />
                </svg>
                <span>Back</span>
              </button>
              <LucoBrand size="sm" onClick={onBack} />
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              {user && creditBalance && (creditBalance.hasPlan || (creditBalance.credits_total ?? 0) > 0) && (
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
                  title="Remaining scan attempts"
                >
                  <span>🎯</span>
                  <span>{creditBalance.credits_remaining} attempts left</span>
                </span>
              )}
              {user ? (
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
                      {(user.name || 'U')[0].toUpperCase()}
                    </div>
                    <span style={{ fontSize: '13.5px', fontWeight: 600, color: '#181B24' }}>
                      {user.name?.split(' ')[0] || 'Account'}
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
                            {user.name}
                          </div>
                          <div style={{ fontSize: '11.5px', color: '#6B7280', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {user.email}
                          </div>
                          <span style={{
                            display: 'inline-block',
                            marginTop: '4px',
                            fontSize: '10.5px',
                            fontWeight: 700,
                            textTransform: 'uppercase',
                            letterSpacing: '0.04em',
                            background: role === 'recruiter' ? '#FEF3C7' : '#EDE9FE',
                            color: role === 'recruiter' ? '#92400E' : '#5B21D6',
                            padding: '2px 7px',
                            borderRadius: '4px'
                          }}>
                            {role === 'recruiter' ? 'Recruiter' : 'Candidate'}
                          </span>
                        </div>

                        {creditBalance && (creditBalance.hasPlan || (creditBalance.credits_total ?? 0) > 0) && (
                          <div style={{ padding: '6px 10px', background: '#F8FAFC', borderRadius: '6px', margin: '4px 0 6px', border: '1px solid #E2E8F0', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                            <span style={{ fontSize: '11.5px', color: '#64748B', fontWeight: 600 }}>Attempts left:</span>
                            <span style={{ fontSize: '12px', fontWeight: 800, color: (creditBalance.credits_remaining ?? 0) > 0 ? '#4F46E5' : '#DC2626' }}>
                              {creditBalance.credits_remaining} / {creditBalance.credits_total}
                            </span>
                          </div>
                        )}

                        <button
                          type="button"
                          onClick={() => {
                            setIsUserMenuOpen(false);
                            if (role === 'recruiter') {
                              if (onOpenEmployerDashboard) onOpenEmployerDashboard();
                            } else {
                              if (onOpenProfile) onOpenProfile();
                            }
                          }}
                          style={{
                            width: '100%',
                            textAlign: 'left',
                            padding: '8px 10px',
                            fontSize: '13px',
                            fontWeight: 500,
                            color: '#374151',
                            borderRadius: '6px',
                            background: 'none',
                            border: 'none',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '8px'
                          }}
                          onMouseEnter={(e) => (e.currentTarget.style.background = '#F3F4F6')}
                          onMouseLeave={(e) => (e.currentTarget.style.background = 'none')}
                        >
                          <span>👤</span>
                          <span>My Dashboard</span>
                        </button>

                        <div style={{ height: '1px', background: '#F3F4F6', margin: '4px 0' }} />

                        <button
                          type="button"
                          onClick={() => {
                            setIsUserMenuOpen(false);
                            if (onLogout) onLogout();
                            else {
                              logout();
                              window.location.reload();
                            }
                          }}
                          style={{
                            width: '100%',
                            textAlign: 'left',
                            padding: '8px 10px',
                            fontSize: '13px',
                            fontWeight: 500,
                            color: '#DC2626',
                            borderRadius: '6px',
                            background: 'none',
                            border: 'none',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '8px'
                          }}
                          onMouseEnter={(e) => (e.currentTarget.style.background = '#FEE2E2')}
                          onMouseLeave={(e) => (e.currentTarget.style.background = 'none')}
                        >
                          <span>🚪</span>
                          <span>Log Out</span>
                        </button>
                      </div>
                    </>
                  )}
                </div>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={onOpenAuth}
                    style={{ fontSize: '14px', fontWeight: 600, color: 'var(--ink)', background: 'none', border: 'none', cursor: 'pointer', padding: '6px 8px' }}
                  >
                    Login
                  </button>
                  <span style={{ color: 'var(--line)', userSelect: 'none' }}>/</span>
                  <button
                    type="button"
                    onClick={onOpenRoleChooser || onOpenAuth}
                    style={{ fontSize: '14px', fontWeight: 600, color: 'var(--brand-700)', background: 'none', border: 'none', cursor: 'pointer', padding: '6px 8px' }}
                  >
                    Signup
                  </button>
                </>
              )}
            </div>
          </header>
          <main>
            <div className="no-resume" id="noResumeState">
              <div className="no-resume-icon"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" /><path d="M14 2v6h6" /><path d="M12 18v-6M9 15l3-3 3 3" /></svg></div>
              <div className="no-resume-title">Koi resume file nahi mili</div>
              <div className="no-resume-sub" id="noResumeSub">Tumhare LucoHire profile me abhi resume attach nahi hai. Signup me apna resume upload karo, phir yahan wapas aake check karo.</div>
              <a className="no-resume-cta" id="noResumeCta" href="signup.html">Signup pe jao →</a>
            </div>

            <div className="upload-heading-wrap" style={{ marginBottom: '14px' }}>
              <p className="up-label" style={{ margin: 0 }}>Upload your resume to see where you stand</p>
            </div>

            <div id="uploadFlow">
              <div className="upload-col-left">
                <div className="dropzone" id="dropzone" tabIndex={0} role="button" aria-label="Upload resume">
                  <input type="file" id="fileInput" accept=".pdf,.doc,.docx,.png,.jpg,.jpeg,.webp" hidden />

                  <div id="dropzoneDefaultContent" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: '10px' }}>
                    <div className="dz-icon"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 16V4M12 4l-4 4M12 4l4 4" /><path d="M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" /></svg></div>
                    <p className="dz-title">Drag and drop your resume here</p>
                    <p className="dz-sub">or <span className="dz-browse">browse files</span></p>
                    <p className="dz-hint">PDF, Word, or Resume Image (PNG/JPG/WEBP) · up to 10MB</p>
                  </div>

                  <div className="filecard" id="fileCard" style={{ width: '100%', maxWidth: '360px', margin: 'auto' }}>
                    <div className="filecard-icon"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><path d="M14 2v6h6" /></svg></div>
                    <div className="filecard-info"><div className="filecard-name" id="fileName"></div><div className="filecard-size" id="fileSize"></div></div>
                    <button className="filecard-remove" id="removeBtn" aria-label="Remove file">×</button>
                  </div>
                </div>
                <p className="dz-error-msg" id="errorMsg"></p>

                <button type="button" className="jd-toggle" id="jdToggle"><span className="ic">+</span>Make my resume as per Job Description</button>
                <div className="jd-box" id="jdBox" hidden>
                  <div className="jd-tabs">
                    <button type="button" className="jd-tab active" data-jd="text">Job description text</button>
                    <button type="button" className="jd-tab" data-jd="url">Job posting link</button>
                  </div>
                  <textarea id="jdText" className="jd-textarea" placeholder="Paste the job description text here…"></textarea>
                  <input id="jdUrl" className="jd-input" type="url" placeholder="Paste the job posting URL here…" hidden />
                  <p className="jd-note"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"><circle cx="12" cy="12" r="10" /><path d="M12 16v-4M12 8h.01" /></svg>Totally optional. Add it to get a match score for this exact role — skip it and we'll still analyze your resume against the wider market.</p>
                </div>
              </div>

              <div className="upload-col-divider">
                <span>OR</span>
              </div>
              <div className="or-divider or-divider-mobile" style={{ width: '100%' }}><span>OR</span></div>

              <div className="upload-col-right">
                <div
                  className="dropzone"
                  id="buildResumeCard"
                  tabIndex={0}
                  role="button"
                  aria-label="Open ATS Resume Builder"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setIsBuilderOpen(true);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setIsBuilderOpen(true);
                    }
                  }}
                >
                  <div className="dz-icon">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                      <path d="M14 2v6h6" />
                      <path d="M12 18v-6M9 15l3-3 3 3" />
                    </svg>
                  </div>
                  <p className="dz-title">Don't have a resume?</p>
                  <p className="dz-sub">or <span className="dz-browse" id="buildResumeBtn">build my resume</span></p>
                  <p className="dz-hint">Build from scratch or rebuild your existing resume</p>
                </div>
              </div>

              <div className="upload-col-bottom" style={{ gridColumn: '1 / -1', width: '100%', marginTop: '24px' }}>
                {creditBalance && (creditBalance.hasPlan || (creditBalance.credits_total ?? 0) > 0) && (
                  <div
                    style={{
                      marginBottom: '12px',
                      padding: '10px 14px',
                      borderRadius: '10px',
                      background: (creditBalance.credits_remaining ?? 0) > 0 ? '#EEF2FF' : '#FEF2F2',
                      border: `1px solid ${(creditBalance.credits_remaining ?? 0) > 0 ? '#C7D2FE' : '#FCA5A5'}`,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      fontSize: '13px',
                      flexWrap: 'wrap',
                      gap: '8px'
                    }}
                  >
                    <span style={{ fontWeight: 600, color: (creditBalance.credits_remaining ?? 0) > 0 ? '#3730A3' : '#991B1B' }}>
                      🎯 <b>{creditBalance.credits_remaining} attempts remaining</b> {(creditBalance.credits_total ?? 0) > 0 ? `(out of ${creditBalance.credits_total})` : ''}
                    </span>
                    {(creditBalance.credits_remaining ?? 0) <= 0 ? (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span style={{ fontSize: '12px', color: '#DC2626', fontWeight: 600 }}>Your uses are finished, please upgrade your plan.</span>
                        <button
                          type="button"
                          onClick={(e) => { e.preventDefault(); if (onGoToPricing) onGoToPricing(); else (window as any).lucoGoToPricing?.(); }}
                          style={{ border: 'none', background: '#DC2626', color: '#fff', borderRadius: '6px', padding: '5px 12px', fontSize: '12px', fontWeight: 700, cursor: 'pointer' }}
                        >
                          Upgrade Plan
                        </button>
                      </div>
                    ) : (
                      <span style={{ fontSize: '11.5px', color: '#6366F1' }}>Auto-decreases on each scan</span>
                    )}
                  </div>
                )}
                <button className="cta" id="analyzeBtn" disabled>Analyze my resume</button>
                <p className="trust"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>Private and secure — your resume is never shared</p>
              </div>
            </div>
          </main>
        </section>

        <div className="sheet-overlay" id="shareOverlay" onClick={() => { if ((event as any).target === (event as any).currentTarget) (window as any).closeShare() }}>
          <div className="sheet">
            <div className="sheet-handle"></div>
            <div className="sheet-title" id="sheetTitle">Share your score</div>
            <canvas id="cardCanvas" width="600" height="780" style={{ 'display': 'none' }}></canvas>
            <img id="cardPreview" className="card-preview" alt="LucoHire resume score card" />
            <div className="share-options" id="shareOptions"></div>
            <button className="sheet-close" onClick={() => { (window as any).closeShare() }}>Close</button>
          </div>
        </div>

        {/*  ================= RESULTS VIEW (always visible below the upload box) =================  */}

        {/* Loader */}
        <div id="themeLoader" style={{ display: 'none', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '60px 20px', gap: '20px', minHeight: '50vh' }}>
          <div style={{ width: '45px', height: '45px', border: '4px solid var(--tint)', borderTop: '4px solid var(--brand-700)', borderRadius: '50%', animation: 'spin 1s linear infinite' }}></div>
          <div id="loaderText" style={{ color: 'var(--brand-900)', fontWeight: 'bold', fontSize: '16px' }}>Analyzing...</div>
        </div>

        <section className="view" id="resultsView" style={{ display: 'block' }}>
          <div className="score-strip">
            <div className="score-ring-sm"><svg viewBox="0 0 52 52"><circle className="trk" cx="26" cy="26" r="22" /><circle className="fil" id="miniRing" cx="26" cy="26" r="22" strokeDasharray="138" strokeDashoffset="138" /></svg><div className="score-num-sm" id="miniRingNum">0</div></div>
            <div><div className="score-txt-title">Resume score: 0 / 100<span className="score-tag">Upload resume</span></div><div className="score-txt-sub">Upload your resume to run live ATS analysis</div></div>
          </div>

          <div className="score-percentile">Upload your resume above to generate your live ATS score and skill benchmark.</div>

          <div className="jd-action-bar" id="jdActionBar" hidden>
            <div>
              <div style={{ fontWeight: 800, fontSize: 14.5, color: '#1E1B4B' }}>
                ✓ Your ATS Resume Analysis &amp; Upgraded Draft Are Ready
              </div>
              <div style={{ fontSize: 12.5, color: '#475569', marginTop: 2 }}>
                Download your strict single-column ATS PDF or share it directly with recruiters &amp; social apps.
              </div>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              <button
                type="button"
                className="share-btn primary"
                style={{ padding: '10px 16px', flex: 'none' }}
                onClick={() => document.getElementById('downloadAtsBtn')?.click()}
              >
                ⬇ Download ATS PDF
              </button>
              <button
                type="button"
                className="share-btn"
                style={{ padding: '10px 16px', flex: 'none' }}
                onClick={() => document.getElementById('shareResumeBtn')?.click()}
              >
                ↗ Share PDF
              </button>
            </div>
          </div>

          <div className="locked-hook-banner" id="lockedScoreHookBanner">
            <div className="lhb-left">
              <div className="lhb-title" id="lhbTitle">Aapke resume me quick improvements aur missing JD keywords mile hain</div>
              <div className="lhb-sub" id="lhbSub">Har section ka 1-line solution niche visible hai — complete detailed report aur rewritten fixes dekhne ke liye View Full Report dabayein.</div>
              <div className="lhb-pills" id="lhbPills">
                <span className="lhb-pill">Bullet Rewrites Ready</span>
                <span className="lhb-pill">Missing JD Keywords</span>
                <span className="lhb-pill">ATS PDF Ready</span>
              </div>
            </div>
            <button
              type="button"
              id="viewFullReportBtn"
              className="lhb-btn view-full-report-btn"
              onClick={() => setIsUnlockModalOpen(true)}
            >
              View Full Report →
            </button>
          </div>

          <div className="unlocked-banner" id="unlockedBanner" style={{ display: 'none' }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3"><polyline points="20 6 9 17 4 12" /></svg>
            Full report unlocked — everything below is yours
          </div>

          <div className="paywall-card" id="paywallCard" hidden>
            <div className="paywall-icon"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="1.8"><rect x="4" y="10" width="16" height="10" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></svg></div>
            <h3>Unlock your full resume report</h3>
            <p>You've seen the headline. Here's everything behind it — the exact fixes, the recruiter's real verdict, and a resume ready to send.</p>
            <ul className="paywall-list">
              <li><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"><polyline points="20 6 9 17 4 12" /></svg>Every weak bullet, rewritten line-by-line</li>
              <li><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"><polyline points="20 6 9 17 4 12" /></svg>The recruiter's full 6-second scan, not just the verdict</li>
              <li><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"><polyline points="20 6 9 17 4 12" /></svg>Missing JD keywords + ATS parsing fixes</li>
              <li><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"><polyline points="20 6 9 17 4 12" /></svg>Skills to drop, skills to learn, salary-boosting roadmap</li>
              <li><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"><polyline points="20 6 9 17 4 12" /></svg>A rewritten, ATS-optimised resume — ready to send today</li>
            </ul>
            <button className="paywall-cta" onClick={() => (window as any).handleLockClick && (window as any).handleLockClick()}>Unlock full report — {resumePlanPrice}</button>
            <p className="paywall-trust">One-time · or included free with the Job-Ready plan</p>
          </div>

          {/* SECTION 1: OVERVIEW */}
          <div className="section" id="secOverview" data-tab="overview">
            <div className="section-head">
              <div className="sec-icon"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1"><circle cx="12" cy="12" r="10" /><path d="M12 16v-4M12 8h.01" /></svg></div>
              <div className="section-head-text"><h2>Resume overview</h2><p id="overviewSecSub">Overall verdict, benchmark ranking aur sabse bada improvement risk</p></div>
            </div>
            <div className="ai-locked-hint" id="aiHint-overview" onClick={() => (window as any).handleLockClick && (window as any).handleLockClick()}>
              <span className="ai-hint-tag">✦ AI Found</span>
              <div className="ai-hint-text" id="aiHintText-overview">AI scan summary ready — unlock full report for benchmark percentile &amp; risk breakdown.</div>
              <span className="ai-hint-cta">Unlock →</span>
            </div>
            <div className="locked-premium">
              <div className="lock-badge" onClick={() => (window as any).handleLockClick && (window as any).handleLockClick()}>
                <div className="lock-badge-inner"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="4" y="10" width="16" height="10" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></svg><span id="lockCta-overview">Unlock full score &amp; risk breakdown →</span></div>
                <div className="lock-badge-sub">Instant full report + rewritten ATS resume PDF</div>
              </div>
              <div className="verdict-box" style={{ 'background': 'var(--tint)', 'border': '1px solid var(--line)' }}>
                <div className="verdict-icon" style={{ 'background': 'var(--amber-tint)', 'color': 'var(--amber)' }}>⚠</div>
                <div><div id="overviewVerdictText" style={{ 'fontWeight': '700', 'fontSize': '14px', 'color': 'var(--ink)' }}>Borderline — 6 me se 6 recruiter 6 sec ke baad skip kar sakte hain</div><div id="overviewVerdictSubText" style={{ 'fontSize': '11.5px', 'color': 'var(--ink-soft)', 'marginTop': '2px' }}>Wajah aur pura breakdown → Recruiter tab</div></div>
              </div>

              <div className="mini-grid" style={{ 'marginTop': '12px' }}>
                <div className="mini-stat-card">
                  <div className="msc-label">Benchmark</div>
                  <div className="msc-value" id="benchValText">Top 35%</div>
                  <div className="msc-sub" id="benchSubText">2-4 yr UI/UX resumes ke beech</div>
                </div>
                <div className="mini-stat-card">
                  <div className="msc-label">Your edge</div>
                  <div className="msc-value" id="edgeValText">Stable tenure</div>
                  <div className="msc-sub" id="edgeSubText">1.8 yr avg, koi gap nahi — isko aur highlight karo</div>
                </div>
              </div>

              <div className="stat-row" style={{ 'marginTop': '4px' }}>
                <div className="stat-cell"><div className="stat-num" style={{ 'color': 'var(--red)' }}>3</div><div className="stat-lbl">skills to drop</div></div>
                <div className="stat-cell"><div className="stat-num" style={{ 'color': 'var(--green)' }}>4</div><div className="stat-lbl">skills rising</div></div>
                <div className="stat-cell"><div className="stat-num">3</div><div className="stat-lbl">quick wins</div></div>
                <div className="stat-cell"><div className="stat-num" style={{ 'color': 'var(--brand-700)' }}>12.7k+</div><div className="stat-lbl">jobs unlock</div></div>
              </div>

              <div className="mini-label" style={{ 'marginTop': '18px' }}>Sabse bada risk abhi</div>
              <div className="hub-link" onClick={() => { (window as any).applyTab('fixes') }} style={{ 'cursor': 'pointer' }}>
                <div className="hl-icon"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1"><circle cx="11" cy="11" r="8" /><path d="m21 21-4.35-4.35" /></svg></div>
                <div className="hl-text"><div className="hl-title">4 JD keywords missing — sabse bada rejection risk</div><div className="hl-sub">Unlock to see exactly which ones</div></div>
                <svg className="hl-arrow" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="9 18 15 12 9 6" /></svg>
              </div>

              <div className="mini-label" style={{ 'marginTop': '16px' }}>Dekho</div>
              <div style={{ 'display': 'flex', 'flexDirection': 'column', 'gap': '8px' }}>
                <div className="hub-link" onClick={() => { (window as any).applyTab('fixes') }} style={{ 'cursor': 'pointer' }}>
                  <div className="hl-icon">✍</div>
                  <div className="hl-text"><div className="hl-title">Fixes</div><div className="hl-sub">Line-by-line rewrites, ATS risk, missing keywords</div></div>
                  <svg className="hl-arrow" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="9 18 15 12 9 6" /></svg>
                </div>
                <div className="hub-link" onClick={() => { (window as any).applyTab('recruiter') }} style={{ 'cursor': 'pointer' }}>
                  <div className="hl-icon">👁</div>
                  <div className="hl-text"><div className="hl-title">Recruiter view</div><div className="hl-sub">6-sec scan, ownership language, likely interview Qs</div></div>
                  <svg className="hl-arrow" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="9 18 15 12 9 6" /></svg>
                </div>
                <div className="hub-link" onClick={() => { (window as any).applyTab('skills') }} style={{ 'cursor': 'pointer' }}>
                  <div className="hl-icon">📈</div>
                  <div className="hl-text"><div className="hl-title">Skills &amp; roadmap</div><div className="hl-sub">Drop, rising, salary, paths, quick wins</div></div>
                  <svg className="hl-arrow" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="9 18 15 12 9 6" /></svg>
                </div>
              </div>
            </div>
          </div>

          {/* SECTION 2: RECRUITER 6-SEC SCAN */}
          <div className="section" id="secRecruiterScan" data-tab="recruiter">
            <div className="dark-card" style={{ 'background': 'linear-gradient(160deg, var(--brand-900) 0%, var(--brand-700) 100%)' }}>
              <div className="section-head">
                <div className="sec-icon" style={{ 'background': 'rgba(255,255,255,.12)', 'color': '#fff' }}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8Z" /><circle cx="12" cy="12" r="3" /></svg></div>
                <div className="section-head-text"><h2>Recruiter&apos;s 6-second scan</h2><p id="recruiterSecSub">Yeh wahi verdict hai jo ek real recruiter 6 second me deta hai — resume properly padhne se pehle</p></div>
              </div>
              <div className="ai-locked-hint" id="aiHint-recruiter" onClick={() => (window as any).handleLockClick && (window as any).handleLockClick()}>
                <span className="ai-hint-tag">✦ AI Found</span>
                <div className="ai-hint-text" id="aiHintText-recruiter">Recruiter first-impression verdict ready — unlock to inspect ownership &amp; relevance scores.</div>
                <span className="ai-hint-cta">Unlock →</span>
              </div>

              <div className="locked-premium">
                <div className="lock-badge" onClick={() => (window as any).handleLockClick && (window as any).handleLockClick()}>
                  <div className="lock-badge-inner"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="4" y="10" width="16" height="10" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></svg><span id="lockCta-recruiter">Unlock recruiter 6-sec eye scan →</span></div>
                  <div className="lock-badge-sub">Instant full report + rewritten ATS resume PDF</div>
                </div>
                <div className="verdict-box">
                  <div className="verdict-icon" style={{ 'background': 'var(--amber-tint)', 'color': 'var(--amber)' }}>⚠</div>
                  <div><div style={{ 'fontWeight': '700', 'fontSize': '14px', 'color': '#fff' }}>Borderline — 6 me se 6 recruiter 6 sec ke baad skip kar sakte hain</div><div style={{ 'fontSize': '11.5px', 'color': 'rgba(255,255,255,.6)', 'marginTop': '2px' }}>Reason: pehli nazar me impact numbers nahi dikhte</div></div>
                </div>

                <div className="mini-label on-dark" style={{ 'marginTop': '16px' }}>👁 Nazar is order me jaati hai</div>
                <div style={{ 'display': 'flex', 'flexDirection': 'column', 'gap': '8px' }}>
                  <div className="scan-row scan-order-item">1. Job title + company (top) — clear ✓</div>
                  <div className="scan-row scan-order-item">2. Last role ka pehla bullet — &quot;responsible for&quot; se shuru hota hai, weak ⚠</div>
                  <div className="scan-row scan-order-item">3. Numbers / impact — miss ho jaate hain, kahin highlight nahi ✗</div>
                </div>

                <div style={{ 'marginTop': '16px' }}>
                  <div style={{ 'display': 'flex', 'justifyContent': 'space-between', 'fontSize': '12px', 'color': 'rgba(255,255,255,.75)', 'marginBottom': '5px' }}><span>Ownership language (drove, led, built)</span><b className="gauge-pct" style={{ 'color': '#fff' }}>35%</b></div>
                  <div className="bar-track"><div className="bar-fill gauge-bar" style={{ 'width': '35%', 'background': 'var(--amber)' }}></div></div>
                  <div style={{ 'fontSize': '11px', 'color': 'rgba(255,255,255,.5)', 'marginTop': '4px' }}>7 me se sirf 2-3 bullets strong language use karte hain, baaki &quot;responsible for / worked on&quot; jaisa weak hai</div>
                </div>
                <div style={{ 'marginTop': '14px' }}>
                  <div style={{ 'display': 'flex', 'justifyContent': 'space-between', 'fontSize': '12px', 'color': 'rgba(255,255,255,.75)', 'marginBottom': '5px' }}><span>Relevance to target role</span><b className="gauge-pct" style={{ 'color': '#fff' }}>72%</b></div>
                  <div className="bar-track"><div className="bar-fill gauge-bar" style={{ 'width': '72%', 'background': 'var(--green)' }}></div></div>
                  <div style={{ 'fontSize': '11px', 'color': 'rgba(255,255,255,.5)', 'marginTop': '4px' }}>Baaki 28% content (purani internship, unrelated tools) filler lag raha hai</div>
                </div>
                <div className="pattern-box" style={{ 'marginTop': '14px' }}>
                  <div style={{ 'display': 'flex', 'justifyContent': 'space-between', 'fontSize': '12px', 'color': 'rgba(255,255,255,.75)', 'marginBottom': '5px' }}><span>Career pattern</span><b className="pattern-head" style={{ 'color': '#fff' }}>Stable ✓</b></div>
                  <div className="pattern-sub" style={{ 'fontSize': '11px', 'color': 'rgba(255,255,255,.5)' }}>Average tenure 1.8 yrs, koi unexplained gap nahi — job-hopping red flag nahi hai</div>
                </div>
              </div>
            </div>
          </div>

          {/* SECTION 3: YEH MAT LIKHO, YEH LIKHO (FIXES) */}
          <div className="section" id="secAnalysis" data-tab="fixes">
            <div className="section-head">
              <div className="sec-icon"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1"><path d="M12 20h9" /><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" /></svg></div>
              <div className="section-head-text"><h2>Yeh mat likho, yeh likho</h2><p id="analysisSecSub">Line-by-line fixes — wording aur structure, dono. Ye exact wahi cheezein hain jo abhi tumhara ATS score aur recruiter ka pehla impression, dono kaat rahi hain.</p></div>
            </div>
            <div className="ai-locked-hint" id="aiHint-fixes" onClick={() => (window as any).handleLockClick && (window as any).handleLockClick()}>
              <span className="ai-hint-tag">✦ AI Found</span>
              <div className="ai-hint-text" id="aiHintText-fixes">Exact resume bullet rewrites ready — unlock to view before &amp; after fixes.</div>
              <span className="ai-hint-cta">Unlock →</span>
            </div>
            <div className="locked-premium">
              <div className="lock-badge" onClick={() => (window as any).handleLockClick && (window as any).handleLockClick()}>
                <div className="lock-badge-inner"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="4" y="10" width="16" height="10" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></svg><span id="lockCta-fixes">Unlock all bullet rewrites →</span></div>
                <div className="lock-badge-sub">Instant full report + rewritten ATS resume PDF</div>
              </div>
              <div id="fixList"></div>
            </div>
          </div>

          {/* SECTION 4: JD MATCH DEEP-DIVE */}
          <div className="section" id="secJDMatch" data-tab="fixes">
            <div className="section-head">
              <div className="sec-icon"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1"><circle cx="11" cy="11" r="8" /><path d="m21 21-4.35-4.35" /></svg></div>
              <div className="section-head-text"><h2>JD match deep-dive</h2><p id="jdSecSub">Tumne jo job description upload ki, uske against exact match — generic nahi, isi job ke liye</p></div>
            </div>
            <div className="ai-locked-hint" id="aiHint-jd" onClick={() => (window as any).handleLockClick && (window as any).handleLockClick()}>
              <span className="ai-hint-tag">✦ AI Found</span>
              <div className="ai-hint-text" id="aiHintText-jd">Missing JD keywords &amp; live job scraper matches detected — unlock to see full breakdown.</div>
              <span className="ai-hint-cta">Unlock →</span>
            </div>

            <div className="locked-premium">
              <div className="lock-badge" onClick={() => (window as any).handleLockClick && (window as any).handleLockClick()}>
                <div className="lock-badge-inner"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="4" y="10" width="16" height="10" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></svg><span id="lockCta-jd">Unlock missing keywords &amp; live jobs →</span></div>
                <div className="lock-badge-sub">Instant full report + rewritten ATS resume PDF</div>
              </div>
              <div style={{ 'display': 'flex', 'alignItems': 'center', 'gap': '14px', 'background': 'var(--tint)', 'border': '1px solid var(--line)', 'borderRadius': '16px', 'padding': '14px', 'marginTop': '16px' }}>
                <div className="score-ring-sm"><svg viewBox="0 0 52 52"><circle className="trk" cx="26" cy="26" r="22" /><circle className="fil" cx="26" cy="26" r="22" strokeDasharray="138" strokeDashoffset="55" style={{ 'stroke': 'var(--amber)' }} /></svg><div className="score-num-sm">60%</div></div>
                <div style={{ 'fontSize': '12px', 'color': 'var(--ink-soft)', 'lineHeight': '1.5' }}><b style={{ 'color': 'var(--ink)' }}>18 of 30</b> JD keywords match. Baaki 12 missing — inhe (genuinely) add karne se match 85%+ ja sakta hai.</div>
              </div>

              <div style={{ 'marginTop': '16px' }}>
                <div className="mini-label">Missing keywords (add karo agar genuinely aata hai)</div>
                <div id="missingKeywordsContainer" style={{ 'display': 'flex', 'flexWrap': 'wrap', 'gap': '7px' }}>
                  <span className="kw-chip miss">Figma Variables</span>
                  <span className="kw-chip miss">Design Systems</span>
                  <span className="kw-chip miss">A/B Testing</span>
                  <span className="kw-chip miss">Accessibility (WCAG)</span>
                </div>
              </div>

              <div style={{ 'marginTop': '18px' }}>
                <div style={{ 'display': 'flex', 'justifyContent': 'space-between', 'alignItems': 'center', 'marginBottom': '8px' }}>
                  <div className="mini-label" style={{ 'margin': 0 }}>Matching Active Scraped Jobs (Database)</div>
                  <span id="scraperJobsMatchBadge" style={{ 'fontSize': '11px', 'fontWeight': 700, 'color': 'var(--brand-700)', 'background': 'var(--brand-100)', 'padding': '2px 8px', 'borderRadius': '12px' }}>Live Market Match</span>
                </div>
                <div id="scraperJobsContainer" style={{ 'display': 'flex', 'flexDirection': 'column', 'gap': '10px' }}>
                  <div style={{ 'padding': '12px', 'background': 'var(--tint)', 'borderRadius': '12px', 'border': '1px solid var(--line)', 'fontSize': '12.5px', 'color': 'var(--ink-soft)' }}>
                    Upload your resume and click Analyze to view real matching jobs and identified gaps from our live job scraper.
                  </div>
                </div>
              </div>

              <div style={{ 'marginTop': '16px' }}>
                <div className="mini-label">ATS parsing simulation — jo bot literally padh paata hai</div>
                <div id="atsParsingSimulationContainer" style={{ 'display': 'flex', 'flexDirection': 'column', 'gap': '7px' }}>
                  <div className="parse-row ok"><span>✓</span> Work experience, dates, job titles — clean parse</div>
                  <div className="parse-row bad"><span>✗</span> Skills 2-column table me hain — ATS ignore kar deta hai, plain list me convert karo</div>
                  <div className="parse-row bad"><span>✗</span> Contact info header/footer me hai — kai ATS parsers isko skip kar dete hain</div>
                </div>
              </div>

              <div style={{ 'marginTop': '16px' }}>
                <div className="mini-label">Quantification audit — number missing bullets</div>
                <div id="quantificationAuditContainer">
                  <div className="fix-card" style={{ 'marginTop': '0' }}>
                    <span className="fix-tag">No impact number</span>
                    <div className="fix-line fix-before">Improved onboarding flow for new users</div>
                    <div className="fix-line fix-after">Redesigned onboarding flow, cutting drop-off from [X]% to [Y]%</div>
                    <div className="fix-why">Bina number ke, recruiter impact ka andaza nahi laga paata — exact % add karo</div>
                  </div>
                  <div className="fix-card">
                    <span className="fix-tag">No impact number</span>
                    <div className="fix-line fix-before">Worked closely with engineering team on new features</div>
                    <div className="fix-line fix-after">Partnered with a 4-person eng team to ship [X] features across [Y] sprints</div>
                    <div className="fix-why">Team size / scope specify karo — &quot;worked closely&quot; kuch nahi batata</div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <p className="sub-note" data-tab="skills" style={{ 'margin': '16px 16px 2px' }}>Yeh teen sections sirf <b>diagnosis</b> ke liye hain. Jo skill &quot;+ Add to plan&quot; karoge wo neeche &quot;Choose your path&quot; me syllabus ka hissa ban jaayegi — actual seekhna agle step, <b>Padhaao</b>, me hoga.</p>

          {/* SECTION 5: SKILLS TO DROP */}
          <div className="section" id="secDrop" data-tab="skills">
            <div className="section-head">
              <div className="sec-icon warn"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1"><polyline points="23 18 13.5 8.5 8.5 13.5 1 6" /><polyline points="17 18 23 18 23 12" /></svg></div>
              <div className="section-head-text"><h2>Skills to drop</h2><p id="dropSecSub">Not showing up in job listings anymore — hatao toh calls badhengi</p></div>
            </div>
            <div className="ai-locked-hint" id="aiHint-drop" onClick={() => (window as any).handleLockClick && (window as any).handleLockClick()}>
              <span className="ai-hint-tag">✦ AI Found</span>
              <div className="ai-hint-text" id="aiHintText-drop">Low-demand or outdated skills flagged — unlock to see which ones to remove.</div>
              <span className="ai-hint-cta">Unlock →</span>
            </div>
            <div className="locked-premium">
              <div className="lock-badge" onClick={() => (window as any).handleLockClick && (window as any).handleLockClick()}>
                <div className="lock-badge-inner"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="4" y="10" width="16" height="10" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></svg><span id="lockCta-drop">Unlock skills-to-drop replacement guide →</span></div>
                <div className="lock-badge-sub">Instant full report + rewritten ATS resume PDF</div>
              </div>
              <div id="outdatedList"></div>
            </div>
          </div>

          {/* SECTION 6: FADING SKILLS */}
          <div className="section" id="secFading" data-tab="skills">
            <div className="section-head">
              <div className="section-head-text"><h2>Fading skills</h2><p id="fadingSecSub">Abhi hai, par demand gir rahi hai</p></div>
            </div>
            <div className="ai-locked-hint" id="aiHint-fading" onClick={() => (window as any).handleLockClick && (window as any).handleLockClick()}>
              <span className="ai-hint-tag">✦ AI Found</span>
              <div className="ai-hint-text" id="aiHintText-fading">Declining-demand skills spotted in your profile — unlock to see modern replacements.</div>
              <span className="ai-hint-cta">Unlock →</span>
            </div>
            <div className="locked-premium">
              <div className="lock-badge" onClick={() => (window as any).handleLockClick && (window as any).handleLockClick()}>
                <div className="lock-badge-inner"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="4" y="10" width="16" height="10" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></svg><span id="lockCta-fading">Unlock modern skill upgrades →</span></div>
                <div className="lock-badge-sub">Instant full report + rewritten ATS resume PDF</div>
              </div>
              <div id="fadingList"></div>
            </div>
          </div>

          {/* SECTION 7: SKILLS ON THE RISE */}
          <div className="section" id="secRising" data-tab="skills">
            <div className="section-head">
              <div className="sec-icon"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1"><polyline points="23 6 13.5 15.5 8.5 10.5 1 18" /><polyline points="17 6 23 6 23 12" /></svg></div>
              <div className="section-head-text"><h2>Skills on the rise</h2><p id="risingSecSub">Ab seekhoge toh 2 saal aage rahoge — inn hi skills ki wajah se naye job postings me salary range upar shift hui hai</p></div>
            </div>
            <div className="ai-locked-hint" id="aiHint-rising" onClick={() => (window as any).handleLockClick && (window as any).handleLockClick()}>
              <span className="ai-hint-tag">✦ AI Found</span>
              <div className="ai-hint-text" id="aiHintText-rising">High-growth skills identified for your role — unlock to see full demand &amp; salary lift.</div>
              <span className="ai-hint-cta">Unlock →</span>
            </div>
            <div className="locked-premium">
              <div className="lock-badge" onClick={() => (window as any).handleLockClick && (window as any).handleLockClick()}>
                <div className="lock-badge-inner"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="4" y="10" width="16" height="10" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></svg><span id="lockCta-rising">Unlock high-demand skills →</span></div>
                <div className="lock-badge-sub">Instant full report + rewritten ATS resume PDF</div>
              </div>
              <div id="risingList"></div>
            </div>
          </div>

          {/* SECTION 8: FOR A HIGHER SALARY */}
          <div className="section" id="secSalary" data-tab="skills">
            <div className="section-head">
              <div className="sec-icon" style={{ 'fontWeight': '800', 'fontSize': '15px' }}>₹</div>
              <div className="section-head-text"><h2>For a higher salary</h2><p id="salarySecSub">15 LPA+ ka filter — inn 3 cheezon ki wajah se hi shortlist rukti hai, baaki sab theek hone ke baad bhi</p></div>
            </div>
            <div className="ai-locked-hint" id="aiHint-salary" onClick={() => (window as any).handleLockClick && (window as any).handleLockClick()}>
              <span className="ai-hint-tag">✦ AI Found</span>
              <div className="ai-hint-text" id="aiHintText-salary">Top compensation accelerators identified — unlock to see exact pay-band skills.</div>
              <span className="ai-hint-cta">Unlock →</span>
            </div>
            <div className="locked-premium">
              <div className="lock-badge" onClick={() => (window as any).handleLockClick && (window as any).handleLockClick()}>
                <div className="lock-badge-inner"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="4" y="10" width="16" height="10" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></svg><span id="lockCta-salary">Unlock salary-boosting resume lines →</span></div>
                <div className="lock-badge-sub">Instant full report + rewritten ATS resume PDF</div>
              </div>
              <div id="salaryList"></div>
            </div>
          </div>

          {/* SECTION 9: ATS REALITY CHECK */}
          <div className="section" id="secATS" data-tab="fixes">
            <div className="fear-card">
              <div className="fear-eyebrow"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3"><path d="M12 9v4M12 17h.01" /><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" /></svg>Reality check</div>
              <div className="fear-title">Human tumhara resume dekhta hi nahi — jab tak ATS pehle &quot;haan&quot; na bole</div>
              <div className="ai-locked-hint" id="aiHint-ats" onClick={() => (window as any).handleLockClick && (window as any).handleLockClick()}>
                <span className="ai-hint-tag">✦ AI Found</span>
                <div className="ai-hint-text" id="aiHintText-ats">ATS filter screening diagnostic ready — unlock to inspect gap flags &amp; exact score impact.</div>
                <span className="ai-hint-cta">Unlock →</span>
              </div>
              <div className="locked-premium">
                <div className="lock-badge" onClick={() => (window as any).handleLockClick && (window as any).handleLockClick()}>
                  <div className="lock-badge-inner"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="4" y="10" width="16" height="10" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></svg><span id="lockCta-ats">Unlock exact ATS filter blockers →</span></div>
                  <div className="lock-badge-sub">Instant full report + rewritten ATS resume PDF</div>
                </div>
                <div className="fear-body">Top product companies aur bade startups apna pehla shortlist ek software (ATS) se karte hain, human se nahi. Formatting ya keyword match weak hai toh resume seedha reject queue me chala jaata hai — kisi recruiter ne aankh tak nahi maari. Manual review sirf unhi resumes pe hota hai jo ye pehla filter paar kar lete hain.</div>
                <div className="fear-stat" id="realityCheckScoreText">Tumhara resume score abhi <b>0/100</b> hai — resume upload karke live ATS analysis check karo, phir exact blockers aur score impact dikhega.</div>
                <div className="fear-gap-note">Career break liya hai? Wo tumhare against nahi jaata — jab tak resume usse clearly explain kare. ATS khaali employment gaps ko bhi flag karta hai, isliye &quot;Yeh mat likho, yeh likho&quot; section me ek exact example diya gaya hai gap explain karne ka.</div>
                <a className="fear-cta" href="#secAnalysis">Dekho exact fixes neeche ↓</a>
              </div>
            </div>
          </div>

          {/* SECTION 10: STAYING RELEVANT THROUGH 2030 */}
          <div className="section" id="secRoadmap" data-tab="skills">
            <div className="section-head">
              <div className="sec-icon"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1"><circle cx="6" cy="19" r="3" /><circle cx="18" cy="5" r="3" /><path d="M9 19h6a4 4 0 0 0 4-4V9a4 4 0 0 0-4-4H9" /></svg></div>
              <div className="section-head-text"><h2>Staying relevant through 2030</h2><p id="roadmapSecSub">Future-proof roadmap — har saal jo naya seekhna padega, taaki AI ya juniors overtake na kar paayein</p></div>
            </div>
            <div className="ai-locked-hint" id="aiHint-roadmap" onClick={() => (window as any).handleLockClick && (window as any).handleLockClick()}>
              <span className="ai-hint-tag">✦ AI Found</span>
              <div className="ai-hint-text" id="aiHintText-roadmap">Multi-year upskilling timeline prepared — unlock to view year-by-year milestones.</div>
              <span className="ai-hint-cta">Unlock →</span>
            </div>
            <div className="locked-premium">
              <div className="lock-badge" onClick={() => (window as any).handleLockClick && (window as any).handleLockClick()}>
                <div className="lock-badge-inner"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="4" y="10" width="16" height="10" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></svg><span id="lockCta-roadmap">Unlock full 2026–2030 roadmap →</span></div>
                <div className="lock-badge-sub">Instant full report + rewritten ATS resume PDF</div>
              </div>
              <div className="timeline" id="timelineList"></div>
            </div>
          </div>

          {/* SECTION 11: LEADERSHIP SIGNAL CHECK */}
          <div className="section exp-hidden" id="secLeadership" data-tab="skills">
            <div className="section-head">
              <div className="sec-icon"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M23 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></svg></div>
              <div className="section-head-text"><h2>Leadership signal check</h2><p id="leadershipSecSub">Senior ya leadership role target kar rahe ho? Ye 4 cheezein abhi resume me missing lag rahi hain</p></div>
            </div>
            <div className="ai-locked-hint" id="aiHint-leadership" onClick={() => (window as any).handleLockClick && (window as any).handleLockClick()}>
              <span className="ai-hint-tag">✦ AI Found</span>
              <div className="ai-hint-text" id="aiHintText-leadership">Senior-track leadership signals audited — unlock to view missing ownership indicators.</div>
              <span className="ai-hint-cta">Unlock →</span>
            </div>
            <div className="locked-premium">
              <div className="lock-badge" onClick={() => (window as any).handleLockClick && (window as any).handleLockClick()}>
                <div className="lock-badge-inner"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="4" y="10" width="16" height="10" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></svg><span id="lockCta-leadership">Unlock senior leadership wording →</span></div>
                <div className="lock-badge-sub">Instant full report + rewritten ATS resume PDF</div>
              </div>
              <div className="leadership-list">
                <div className="lead-check-item"><span className="lci-icon">–</span><div><b>Team size</b> — &quot;led a team of X engineers&quot; jaisi line kahin nahi hai</div></div>
                <div className="lead-check-item"><span className="lci-icon">–</span><div><b>Mentoring</b> — juniors ko mentor karne ka koi mention nahi</div></div>
                <div className="lead-check-item"><span className="lci-icon">–</span><div><b>Business impact</b> — revenue, cost ya retention jaisa business-level number missing hai</div></div>
                <div className="lead-check-item"><span className="lci-icon">–</span><div><b>Architecture decisions</b> — system-level decisions ka ownership nahi likha</div></div>
              </div>
              <p className="leadership-note">Sirf senior/leadership-track ke liye relevant hai — isliye ye tabhi dikh raha hai jab &quot;2+ yrs experience&quot; selected ho. &quot;Fresher / 0-1 yr&quot; pe switch karoge toh ye section apne aap hide ho jaayega.</p>
            </div>
          </div>

          {/* SECTION 12: CHOOSE YOUR PATH */}
          <div className="section" id="secPaths" style={{ 'marginBottom': '20px' }} data-tab="skills">
            <div className="section-head">
              <div className="sec-icon"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1"><line x1="6" y1="3" x2="6" y2="15" /><circle cx="18" cy="6" r="3" /><circle cx="6" cy="18" r="3" /><path d="M18 9a9 9 0 0 1-9 9" /></svg></div>
              <div className="section-head-text"><h2>Choose your path</h2><p id="pathsSecSub">Jo select karoge, wahi tumhara syllabus banega</p></div>
            </div>
            <div className="ai-locked-hint" id="aiHint-paths" onClick={() => (window as any).handleLockClick && (window as any).handleLockClick()}>
              <span className="ai-hint-tag">✦ AI Found</span>
              <div className="ai-hint-text" id="aiHintText-paths">Custom career specialization tracks ready — unlock to pick your upskilling path.</div>
              <span className="ai-hint-cta">Unlock →</span>
            </div>
            <div className="locked-premium">
              <div className="lock-badge" onClick={() => (window as any).handleLockClick && (window as any).handleLockClick()}>
                <div className="lock-badge-inner"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="4" y="10" width="16" height="10" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></svg><span id="lockCta-paths">Unlock personalized career tracks →</span></div>
                <div className="lock-badge-sub">Instant full report + rewritten ATS resume PDF</div>
              </div>
              <div id="pathList"></div>
            </div>
          </div>

          {/* SECTION 13: 3 QUICK WINS */}
          <div className="section flush" id="secWins" data-tab="skills">
            <div className="dark-card">
              <div className="section-head">
                <div className="sec-icon"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" /></svg></div>
                <div className="section-head-text"><h2 id="winsTitle">3 quick wins for the next 30 days</h2><p id="winsSub">Ek path select karo upar se — usi ke hisab se yahan exact 3 wins dikhengi</p></div>
              </div>
              <div className="ai-locked-hint" id="aiHint-wins" onClick={() => (window as any).handleLockClick && (window as any).handleLockClick()}>
                <span className="ai-hint-tag">✦ AI Found</span>
                <div className="ai-hint-text" id="aiHintText-wins">High-impact 30-day action items mapped — unlock to view exact next steps.</div>
                <span className="ai-hint-cta">Unlock →</span>
              </div>
              <div className="locked-premium">
                <div className="lock-badge" onClick={() => (window as any).handleLockClick && (window as any).handleLockClick()}>
                  <div className="lock-badge-inner"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="4" y="10" width="16" height="10" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></svg><span id="lockCta-wins">Unlock 30-day quick wins &amp; bullets →</span></div>
                  <div className="lock-badge-sub">Instant full report + rewritten ATS resume PDF</div>
                </div>
                <div className="wins-empty" id="winsEmpty">Abhi tak koi path select nahi kiya. <b>&quot;Choose your path&quot;</b> me se ek pe tap karo, iske 3 wins turant yahan aa jaayenge.</div>
                <div className="wins-fresher-note" id="winsFresherNote" hidden>Fresher ho? Inhe personal ya college project ke against likho, job experience ke against nahi.</div>
                <div id="winList"></div>
              </div>
            </div>
          </div>

          {/* SECTION 14: WHAT HAPPENS AFTER YOU APPLY */}
          <div className="section" id="secNextSteps" data-tab="recruiter">
            <div className="section-head">
              <div className="sec-icon"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1"><path d="M22 2 11 13" /><path d="M22 2 15 22l-4-9-9-4 20-7Z" /></svg></div>
              <div className="section-head-text"><h2>What happens after you apply</h2><p id="nextStepsSecSub">Is resume ke saath is exact JD pe apply karoge toh kya hoga — aur interview tak pahunche toh kya poocha jaayega</p></div>
            </div>
            <div className="ai-locked-hint" id="aiHint-nextsteps" onClick={() => (window as any).handleLockClick && (window as any).handleLockClick()}>
              <span className="ai-hint-tag">✦ AI Found</span>
              <div className="ai-hint-text" id="aiHintText-nextsteps">Top rejection risks &amp; likely interview questions predicted — unlock to inspect them.</div>
              <span className="ai-hint-cta">Unlock →</span>
            </div>

            <div className="locked-premium">
              <div className="lock-badge" onClick={() => (window as any).handleLockClick && (window as any).handleLockClick()}>
                <div className="lock-badge-inner"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="4" y="10" width="16" height="10" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></svg><span id="lockCta-nextsteps">Unlock rejection risks &amp; interview Qs →</span></div>
                <div className="lock-badge-sub">Instant full report + rewritten ATS resume PDF</div>
              </div>
              <div style={{ 'background': 'var(--tint)', 'border': '1px solid var(--line)', 'borderRadius': '16px', 'padding': '14px', 'marginBottom': '14px' }}>
                <div className="mini-label" style={{ 'marginBottom': '10px' }}>Top 3 rejection reasons (agar reject hua toh)</div>
                <div id="rejectionReasonsContainer" style={{ 'display': 'flex', 'flexDirection': 'column', 'gap': '10px' }}>
                  <div>
                    <div style={{ 'display': 'flex', 'justifyContent': 'space-between', 'fontSize': '12.5px', 'marginBottom': '4px' }}><span>Missing keywords (Figma Variables, A/B Testing)</span><b style={{ 'color': 'var(--red)' }}>42%</b></div>
                    <div className="bar-track light"><div className="bar-fill" style={{ 'width': '42%', 'background': 'var(--red)' }}></div></div>
                  </div>
                  <div>
                    <div style={{ 'display': 'flex', 'justifyContent': 'space-between', 'fontSize': '12.5px', 'marginBottom': '4px' }}><span>No quantified impact in bullets</span><b style={{ 'color': 'var(--amber)' }}>33%</b></div>
                    <div className="bar-track light"><div className="bar-fill" style={{ 'width': '33%', 'background': 'var(--amber)' }}></div></div>
                  </div>
                  <div>
                    <div style={{ 'display': 'flex', 'justifyContent': 'space-between', 'fontSize': '12.5px', 'marginBottom': '4px' }}><span>ATS parsing issue (table format)</span><b style={{ 'color': 'var(--ink-soft)' }}>25%</b></div>
                    <div className="bar-track light"><div className="bar-fill" style={{ 'width': '25%', 'background': 'var(--ink-soft)' }}></div></div>
                  </div>
                </div>
              </div>

              <div className="mini-label">Interview me yeh 5 poocha jaayega (resume ke claims se)</div>
              <div id="interviewQuestionsContainer">
                <div className="skill-row"><div><div className="skill-name">&quot;Improved onboarding flow&quot; — exact numbers batao?</div><div className="skill-meta">Kyunki bullet me impact quantified nahi hai</div></div></div>
                <div className="skill-row"><div><div className="skill-name">Design system kaise maintain kiya, kitne components?</div><div className="skill-meta">JD me &quot;Design Systems&quot; explicitly maanga gaya hai</div></div></div>
                <div className="skill-row"><div><div className="skill-name">Kabhi A/B test run kiya? Result kya tha?</div><div className="skill-meta">Resume me mention nahi, par role ke liye critical hai</div></div></div>
                <div className="skill-row"><div><div className="skill-name">Eng team ke saath kaam karne ka process kya tha?</div><div className="skill-meta">&quot;Worked closely with engineering&quot; ka follow-up</div></div></div>
                <div className="skill-row" style={{ 'borderBottom': 'none' }}><div><div className="skill-name">1.8 yrs me role switch kyun kiya?</div><div className="skill-meta">Tenure pattern se predictable follow-up</div></div></div>
              </div>
            </div>
          </div>

          {/* SECTION 15: YOUR REWRITTEN ATS-OPTIMISED RESUME */}
          <div className="section" id="secDownload" style={{ 'marginBottom': '100px' }}>
            <div className="section-head">
              <div className="sec-icon"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1"><path d="M12 15V3M12 15l-4-4M12 15l4-4" /><path d="M4 17v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" /></svg></div>
              <div className="section-head-text"><h2>Your rewritten, ATS-optimised resume</h2><p id="downloadSecSub">Every fix above, already applied — download it and send it today</p></div>
            </div>
            <div className="ai-locked-hint" id="aiHint-download" onClick={() => (window as any).handleLockClick && (window as any).handleLockClick()}>
              <span className="ai-hint-tag">✦ AI Found</span>
              <div className="ai-hint-text" id="aiHintText-download">ATS-rebuilt resume draft generated with keyword &amp; bullet upgrades — unlock to download.</div>
              <span className="ai-hint-cta">Unlock →</span>
            </div>
            <div className="locked-premium" style={{ 'marginTop': '14px' }}>
              <div className="lock-badge" onClick={() => (window as any).handleLockClick && (window as any).handleLockClick()}>
                <div className="lock-badge-inner"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="4" y="10" width="16" height="10" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></svg><span id="lockCta-download">Unlock &amp; Download ATS Resume PDF →</span></div>
                <div className="lock-badge-sub">Instant full report + rewritten ATS resume PDF</div>
              </div>
              <div className="share-row-stack">
                <button type="button" className="share-btn full" id="downloadAtsBtn">⬇ Download ATS-friendly resume</button>
                <div className="share-row" style={{ 'marginTop': '10px' }}>
                  <button type="button" className="share-btn" id="shareResumeBtn">↗ Share resume</button>
                </div>
                <div className="luco-dual-ai-btns">
                  <button
                    type="button"
                    className="share-btn full"
                    onClick={() => {
                      setBuilderInitialTab('details');
                      setIsBuilderOpen(true);
                    }}
                  >
                    Make my ATS Friendly Resume as per LucoHire AI
                  </button>
                  <button
                    type="button"
                    className="share-btn full"
                    onClick={() => {
                      setBuilderInitialTab('templates');
                      setIsBuilderOpen(true);
                    }}
                  >
                    Make my resume as per LucoHire AI
                  </button>
                </div>
              </div>
            </div>
            <button type="button" className="share-btn primary" style={{ 'width': '100%', 'marginTop': '10px' }} id="shareBtn">↗ Share score card</button>
          </div>

          {/* SUMMARY STICKY BAR */}
          <div className="summary-bar" id="summaryBar" hidden>
            <p className="summary-text" id="summaryText"></p>
            <button
              type="button"
              className="cta"
              id="startBtn"
              style={{ 'marginTop': '0', background: '#4A3AE0' }}
              onClick={(e) => { e.preventDefault(); setIsUnlockModalOpen(true); }}
            >
              View Full Report →
            </button>
          </div>
        </section>

      </div>

      {/* Unlock Full Report Popup Modal (Triggered ONLY from View Full Report) */}
      {isUnlockModalOpen && (
        <div
          onClick={(e) => { if (e.target === e.currentTarget) setIsUnlockModalOpen(false); }}
          style={{
            position: 'fixed', inset: 0, background: 'rgba(15, 23, 42, 0.72)', zIndex: 10000,
            display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16, backdropFilter: 'blur(4px)',
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Unlock Full Report"
            style={{
              background: '#FFFFFF', borderRadius: 20, width: '100%', maxWidth: 680, padding: '26px 24px',
              boxShadow: '0 25px 60px rgba(0,0,0,0.35)', position: 'relative', maxHeight: '90vh', overflowY: 'auto',
            }}
          >
            <button
              type="button"
              onClick={() => setIsUnlockModalOpen(false)}
              aria-label="Close unlock popup"
              style={{ position: 'absolute', top: 14, right: 16, border: 'none', background: 'none', fontSize: 24, cursor: 'pointer', color: '#64748B' }}
            >
              ×
            </button>
            <LucoBrand size="sm" />
            <h2 style={{ margin: '10px 0 6px', fontSize: 21, fontWeight: 800, color: '#0F172A' }}>
              Unlock Your Complete Full Report
            </h2>
            <p style={{ margin: '0 0 18px', fontSize: 13.5, color: '#475569', lineHeight: 1.5 }}>
              Every blurred section below — full line-by-line bullet rewrites, recruiter eye scan, missing keywords, interview questions &amp; ATS resume PDF — unlocks immediately.
            </p>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(185px, 1fr))', gap: 12 }}>
              {(candidatePlans.length > 0 ? candidatePlans : [
                { id: 6, name: 'Basic', price_amount: '₹499', total_uses: 5, features: ['5 Full ATS Scans', 'Bullet Rewrites', 'Missing Keywords'] },
                { id: 7, name: 'Standard', price_amount: '₹999', total_uses: 15, is_popular: true, badge: 'POPULAR', features: ['15 Full ATS Scans', 'All JD Matches', 'Recruiter Priority'] },
                { id: 8, name: 'Premium', price_amount: '₹1,499', total_uses: 30, badge: 'BEST VALUE', features: ['30 Full ATS Scans', 'Direct Recruiter DM', 'Interview Prep'] },
              ]).map((p: any) => (
                <div
                  key={p.id || p.name}
                  style={{
                    borderRadius: 14,
                    padding: 16,
                    border: p.is_popular ? '2px solid #4A3AE0' : '1.5px solid #E2E8F0',
                    background: p.is_popular ? '#F8F9FF' : '#FFFFFF',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    gap: 10,
                  }}
                >
                  <div>
                    {p.badge && (
                      <span style={{ display: 'inline-block', fontSize: 10, fontWeight: 800, padding: '2px 8px', borderRadius: 99, background: '#4A3AE0', color: '#FFFFFF', marginBottom: 6 }}>
                        {p.badge}
                      </span>
                    )}
                    <div style={{ fontWeight: 800, fontSize: 16, color: '#0F172A' }}>{p.name}</div>
                    <div style={{ fontSize: 22, fontWeight: 900, color: '#4A3AE0', margin: '4px 0' }}>{p.price_amount}</div>
                    <div style={{ fontSize: 12, fontWeight: 700, color: '#475569', marginBottom: 8 }}>
                      🎯 {p.total_uses || 5} Full Report Scans
                    </div>
                    <ul style={{ margin: 0, padding: '0 0 0 16px', fontSize: 12, color: '#334155', lineHeight: 1.55 }}>
                      {(Array.isArray(p.features) ? p.features.slice(0, 3) : []).map((f: string, idx: number) => (
                        <li key={idx}>{f}</li>
                      ))}
                    </ul>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setIsUnlockModalOpen(false);
                      if (onUpgradePlan) {
                        onUpgradePlan({ ...p, price: p.price_amount, role: 'candidate' });
                      } else if (onGoToPricing) {
                        onGoToPricing();
                      }
                    }}
                    style={{
                      width: '100%',
                      padding: '10px 12px',
                      borderRadius: 10,
                      border: 'none',
                      background: '#4A3AE0',
                      color: '#FFFFFF',
                      fontWeight: 700,
                      fontSize: 13,
                      cursor: 'pointer',
                    }}
                  >
                    Unlock — {p.price_amount} →
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      <ResumeBuilderModal
        isOpen={isBuilderOpen}
        onClose={() => setIsBuilderOpen(false)}
        currentUser={user}
        initialMode={builderInitialTab}
        onUseInAnalyzer={(builtResume: BuiltResumeData, pdfFile: File) => {
          setIsBuilderOpen(false);
          if ((window as any).lucoLoadBuiltResume) {
            (window as any).lucoLoadBuiltResume(builtResume, pdfFile, true);
          }
        }}
      />
    </div>
  );
}