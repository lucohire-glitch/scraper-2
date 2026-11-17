import React, { useEffect, useState } from 'react';
import LucoLogo from './LucoLogo';
import { fetchCreditBalance, UserCreditBalance } from '../api';

export interface SiteNavActions {
  goHome: () => void;
  goSection: (sectionId: string) => void;
  signIn: () => void;
  signUp: () => void;
  dashboard: () => void;
}

interface SiteHeaderProps {
  freelancersEnabled: boolean;
  currentUser: any;
  actions: SiteNavActions;
}

const icon = (children: React.ReactNode) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    {children}
  </svg>
);

/** Header for the footer / service pages. Same look (and same CSS classes) as the home page header. */
export default function SiteHeader({ freelancersEnabled, currentUser, actions }: SiteHeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [creditBalance, setCreditBalance] = useState<UserCreditBalance | null>(null);

  useEffect(() => {
    if (currentUser) {
      fetchCreditBalance().then((bal) => {
        if (bal && bal.success) setCreditBalance(bal);
      }).catch(() => {});
    }
  }, [currentUser]);

  // Lock page scroll while the mobile drawer is open + close on Escape
  useEffect(() => {
    document.body.style.overflow = menuOpen ? 'hidden' : '';
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenuOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  const go = (fn: () => void) => (e?: React.MouseEvent) => {
    e?.preventDefault();
    setMenuOpen(false);
    fn();
  };

  const Logo = ({ drawer = false }: { drawer?: boolean }) => (
    <div
      className="logo"
      onClick={go(actions.goHome)}
      style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}
    >
      <div style={{ width: '28px', height: '28px', borderRadius: '7px', background: '#FFFFFF', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 1px 3px rgba(0,0,0,0.1)', border: '1px solid #E5E7EB', flexShrink: 0 }}>
        <LucoLogo size={20} />
      </div>
      <div>
        <span className="luco" style={drawer ? { fontWeight: 800, fontSize: '18px', color: 'var(--ink)' } : undefined}>Luco</span>
        <span className="hire" style={drawer ? { fontWeight: 800, fontSize: '18px', color: 'var(--violet-700)' } : undefined}>Hire</span>
      </div>
    </div>
  );

  const authButtonBase: React.CSSProperties = {
    padding: '7px 15px', borderRadius: '8px', fontSize: '13.5px', fontWeight: 600, cursor: 'pointer',
  };

  return (
    <>
      <header className="header">
        <div className="header-inner">
          <div className="header-left">
            <button
              type="button"
              className="icon-btn mobile-menu-btn"
              aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              onClick={() => setMenuOpen((v) => !v)}
            >
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                {menuOpen ? (
                  <>
                    <line x1="18" y1="6" x2="6" y2="18" />
                    <line x1="6" y1="6" x2="18" y2="18" />
                  </>
                ) : (
                  <>
                    <line x1="3" y1="6" x2="21" y2="6" />
                    <line x1="3" y1="12" x2="21" y2="12" />
                    <line x1="3" y1="18" x2="21" y2="18" />
                  </>
                )}
              </svg>
            </button>
            <Logo />
          </div>

          <nav className="header-desktop-nav">
            {freelancersEnabled && (
              <a href="#freelancers" onClick={go(() => actions.goSection('freelancerSection'))}>Freelancers</a>
            )}
            <a href="#howItWorks" onClick={go(() => actions.goSection('howItWorksSection'))}>How it works</a>
            <a href="#oneFlow" onClick={go(() => actions.goSection('oneFlowSection'))}>Job-ready path</a>
            <a href="#pricing" onClick={go(() => actions.goSection('pricingSection'))}>Free vs Paid</a>
          </nav>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            {currentUser && creditBalance && (creditBalance.hasPlan || (creditBalance.credits_total ?? 0) > 0) && (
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
            {currentUser ? (
              <button
                type="button"
                onClick={go(actions.dashboard)}
                style={{ ...authButtonBase, display: 'flex', alignItems: 'center', gap: 8, background: '#F5F3FF', border: '1.5px solid #DDD6FE', color: '#181B24', borderRadius: 24, padding: '6px 14px 6px 8px' }}
                title="Open dashboard"
              >
                <span style={{ width: 26, height: 26, borderRadius: '50%', background: 'linear-gradient(135deg, #1B4FE0, #5B21D6)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: 12 }}>
                  {(currentUser.name || 'U')[0].toUpperCase()}
                </span>
                <span>{currentUser.name?.split(' ')[0] || 'Account'}</span>
              </button>
            ) : (
              <>
                <button type="button" onClick={go(actions.signIn)} style={{ ...authButtonBase, border: '1.5px solid #E5E7EB', background: '#FFFFFF', color: '#374151' }}>
                  Sign In
                </button>
                <button type="button" onClick={go(actions.signUp)} style={{ ...authButtonBase, border: 'none', background: 'var(--violet-700, #4A3AE0)', color: '#FFFFFF', boxShadow: '0 2px 8px rgba(74, 58, 224, 0.25)' }}>
                  Sign Up
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Mobile navigation drawer (hidden on desktop by the shared CSS) */}
      <div
        className={`mobile-drawer-overlay ${menuOpen ? 'open' : ''}`}
        onClick={() => setMenuOpen(false)}
        aria-hidden={!menuOpen}
      >
        <div className="mobile-drawer" onClick={(e) => e.stopPropagation()}>
          <div className="mobile-drawer-header">
            <Logo drawer />
            <button type="button" className="mobile-drawer-close" onClick={() => setMenuOpen(false)} aria-label="Close menu">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          </div>

          <div className="mobile-drawer-body">
            <div className="mobile-drawer-label">EXPLORE PLATFORM</div>
            <nav className="mobile-drawer-links">
              <a href="#home" className="mobile-nav-link" onClick={go(actions.goHome)}>
                <span className="nav-icon">{icon(<><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /><polyline points="9 22 9 12 15 12 15 22" /></>)}</span>
                <div className="nav-info"><span className="nav-title">Home</span><span className="nav-desc">Back to the main page</span></div>
                <span className="nav-arrow">›</span>
              </a>
              <a href="#howItWorks" className="mobile-nav-link" onClick={go(() => actions.goSection('howItWorksSection'))}>
                <span className="nav-icon">{icon(<><circle cx="12" cy="12" r="10" /><polyline points="12 6 12 12 16 14" /></>)}</span>
                <div className="nav-info"><span className="nav-title">How LucoHire Works</span><span className="nav-desc">For job seekers &amp; recruiters</span></div>
                <span className="nav-arrow">›</span>
              </a>
              <a href="#oneFlow" className="mobile-nav-link" onClick={go(() => actions.goSection('oneFlowSection'))}>
                <span className="nav-icon">{icon(<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />)}</span>
                <div className="nav-info"><span className="nav-title">Job-Ready Path</span><span className="nav-desc">5-step guided preparation flow</span></div>
                <span className="nav-arrow">›</span>
              </a>
              <a href="#pricing" className="mobile-nav-link" onClick={go(() => actions.goSection('pricingSection'))}>
                <span className="nav-icon">{icon(<><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z" /><line x1="7" y1="7" x2="7.01" y2="7" /></>)}</span>
                <div className="nav-info"><span className="nav-title">Free vs Paid</span><span className="nav-desc">Plans &amp; pricing</span></div>
                <span className="nav-arrow">›</span>
              </a>
            </nav>

            {!currentUser && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: '16px 4px 4px' }}>
                <button type="button" onClick={go(actions.signIn)} style={{ ...authButtonBase, padding: '12px 0', border: '1.5px solid #E5E7EB', background: '#fff', color: '#374151', fontSize: 15 }}>Sign In</button>
                <button type="button" onClick={go(actions.signUp)} style={{ ...authButtonBase, padding: '12px 0', border: 'none', background: 'var(--violet-700, #4A3AE0)', color: '#fff', fontSize: 15 }}>Sign Up Free</button>
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
