import React, { useState } from 'react';
import LucoLogo from './LucoLogo';
import { pageHref } from '../utils/sitePages';

export interface SiteFooterProps {
  freelancersEnabled: boolean;
  onLogoClick: () => void;
  onFindJobs: () => void;
  onCheckResume: () => void;
  onCreateProfile: () => void;
  onPricing: () => void;
  onCandidatePricing?: () => void;
  onRecruiterPricing?: () => void;
  onPostRequirement: () => void;
  onFindTalent: () => void;
}

/** Site-wide footer. Used on the home page and on every footer / service page so they always match. */
export default function SiteFooter({
  freelancersEnabled,
  onLogoClick,
  onFindJobs,
  onCheckResume,
  onCreateProfile,
  onPricing,
  onCandidatePricing,
  onRecruiterPricing,
  onPostRequirement,
  onFindTalent,
}: SiteFooterProps) {
  const [newsletterEmail, setNewsletterEmail] = useState('');
  const [newsletterSubscribed, setNewsletterSubscribed] = useState(false);

  const act = (fn: () => void) => (e: React.MouseEvent) => {
    e.preventDefault();
    fn();
  };

  return (
    <footer className="footer">
      <div className="footer-inner">
        <div className="footer-brand-side">
          <div
            className="logo"
            onClick={onLogoClick}
            style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}
          >
            <div style={{ width: '28px', height: '28px', borderRadius: '7px', background: '#FFFFFF', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 1px 3px rgba(0,0,0,0.1)', border: '1px solid #E5E7EB', flexShrink: 0 }}>
              <LucoLogo size={20} />
            </div>
            <div>
              <span className="luco">Luco</span>
              <span className="hire" style={{ color: 'var(--gold)' }}>Hire</span>
            </div>
          </div>
          <p className="ftag">
            {freelancersEnabled
              ? "India's AI-assisted freelance marketplace to hire verified freelancers online and find freelance jobs that actually pay — fair distribution, WhatsApp-first support."
              : "India's AI-assisted hiring & career platform to find top jobs, check ATS resumes, and hire verified candidates — WhatsApp-first support."}
          </p>

          <div className="footer-social">
            <a href="#facebook" aria-label="Facebook" onClick={(e) => e.preventDefault()}>f</a>
            <a href="#twitter" aria-label="Twitter" onClick={(e) => e.preventDefault()}>𝕏</a>
            <a href="#linkedin" aria-label="LinkedIn" onClick={(e) => e.preventDefault()}>in</a>
            <a href="#instagram" aria-label="Instagram" onClick={(e) => e.preventDefault()}>📷</a>
          </div>
        </div>

        <div className="footer-links-side">
          <div className="footer-cols">
            <div className="footer-col">
              <h5>{freelancersEnabled ? 'For Freelancers' : 'For Candidates'}</h5>
              <a href="#jobs" onClick={act(onFindJobs)}>
                {freelancersEnabled ? 'Find Freelance Jobs' : 'Find Jobs'}
              </a>
              {!freelancersEnabled && (
                <a href="#resume" onClick={act(onCheckResume)}>Check ATS Resume</a>
              )}
              <a href="#profile" onClick={act(onCreateProfile)}>Create Your Profile</a>
              <a href={pageHref('career-tips')}>{freelancersEnabled ? 'Freelancing Tips' : 'Career Tips'}</a>
              <a href="#pricing-candidate" onClick={act(onCandidatePricing || onPricing)}>
                {freelancersEnabled ? 'Freelancer Plans' : 'Candidate Plans'}
              </a>
              <a href={pageHref('help-center')}>Help Center</a>
            </div>
            <div className="footer-col">
              <h5>For Clients &amp; Recruiters</h5>
              <a href="#post" onClick={act(onPostRequirement)}>Post a Requirement</a>
              <a href="#find" onClick={act(onFindTalent)}>{freelancersEnabled ? 'Find Freelancers' : 'Find Candidates'}</a>
              <a href="#pricing-recruiter" onClick={act(onRecruiterPricing || onPricing)}>
                {freelancersEnabled ? 'Client Plans' : 'Recruiter Plans'}
              </a>
              <a href={pageHref('resources')}>Resources</a>
            </div>
            <div className="footer-col">
              <h5>Company</h5>
              <a href={pageHref('about-us')}>About Us</a>
              <a href={pageHref('privacy-policy')}>Privacy Policy</a>
              <a href={pageHref('terms-conditions')}>Terms &amp; Conditions</a>
              <a href={pageHref('contact-us')}>Contact Us</a>
              <a href={pageHref('refund-policy')}>Refund Policy</a>
            </div>
          </div>

          <div className="footer-news">
            <h5>Stay Updated</h5>
            <p>{freelancersEnabled ? 'Freelance job alerts & platform news — once a month.' : 'Job alerts & platform news — once a month.'}</p>
            {newsletterSubscribed ? (
              <p style={{ color: '#8CF0C2', fontWeight: 600, fontSize: '13px' }}>
                ✓ Subscribed! You will receive {freelancersEnabled ? 'freelance job alerts' : 'job alerts'}.
              </p>
            ) : (
              <form
                className="footer-news-row"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (newsletterEmail.trim()) setNewsletterSubscribed(true);
                }}
              >
                <input
                  type="email"
                  placeholder="you@email.com"
                  required
                  value={newsletterEmail}
                  onChange={(e) => setNewsletterEmail(e.target.value)}
                />
                <button type="submit">Subscribe →</button>
              </form>
            )}
          </div>
        </div>
      </div>

      <div className="bottom">
        <span>© {new Date().getFullYear()} LucoHire. All rights reserved.</span>
        <span className="secure">🔒 Secure &amp; verified</span>
      </div>
    </footer>
  );
}
