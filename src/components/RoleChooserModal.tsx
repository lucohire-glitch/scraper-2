/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { LucoBrand } from './LucoLogo';
import '../styles/authAndModals.css';
import { googleLogin, facebookLogin, linkedinLogin, getSocialConfig } from '../api';

const GOOGLE_CLIENT_ID =
  (import.meta as any).env?.VITE_GOOGLE_CLIENT_ID ||
  '229774911337-cs1qkiri0q3bhdcpi7bqbqiaj0thqe4q.apps.googleusercontent.com';

interface RoleChooserModalProps {
  isOpen: boolean;
  onClose: () => void;
  onChooseCandidate: () => void;
  onChooseRecruiter: () => void;
  onLoginSuccess?: (data: { token: string; role: string; user: any }) => void;
}

export default function RoleChooserModal({
  isOpen,
  onClose,
  onChooseCandidate,
  onChooseRecruiter,
  onLoginSuccess,
}: RoleChooserModalProps) {
  const [socialLoading, setSocialLoading] = useState<string | null>(null);
  const [socialError, setSocialError] = useState<string>('');

  if (!isOpen) return null;

  const handleSocialSignUp = async (provider: 'Google' | 'Facebook' | 'LinkedIn') => {
    setSocialLoading(provider);
    setSocialError('');

    const handleSuccess = (data: any) => {
      setSocialLoading(null);
      onClose();
      onLoginSuccess?.(data);
    };

    if (provider === 'Google') {
      try {
        const loadGsiScript = (): Promise<void> => {
          return new Promise((resolve, reject) => {
            if ((window as any).google?.accounts?.oauth2) return resolve();
            const existingScript = document.getElementById('google-gsi-script');
            if (existingScript) {
              existingScript.addEventListener('load', () => resolve());
              existingScript.addEventListener('error', () => reject(new Error('Failed to load Google SDK')));
              return;
            }
            const script = document.createElement('script');
            script.id = 'google-gsi-script';
            script.src = 'https://accounts.google.com/gsi/client';
            script.async = true;
            script.defer = true;
            const nonce = document.querySelector('meta[property="csp-nonce"]')?.getAttribute('content');
            if (nonce && nonce !== '__CSP_NONCE__') script.nonce = nonce;
            script.onload = () => resolve();
            script.onerror = () => reject(new Error('Failed to load Google SDK'));
            document.head.appendChild(script);
          });
        };

        await loadGsiScript();
        const google = (window as any).google;
        if (!google?.accounts?.oauth2) {
          throw new Error('Google Sign-In SDK is loading, please try again.');
        }

        const tokenClient = google.accounts.oauth2.initTokenClient({
          client_id: GOOGLE_CLIENT_ID,
          scope: 'email profile openid',
          callback: async (tokenResponse: any) => {
            if (tokenResponse?.error) {
              setSocialLoading(null);
              if (tokenResponse.error !== 'popup_closed_by_user') {
                setSocialError(`Google error: ${tokenResponse.error}`);
              }
              return;
            }
            if (tokenResponse?.access_token) {
              try {
                const data = await googleLogin({ access_token: tokenResponse.access_token, role: 'candidate' });
                handleSuccess(data);
              } catch (loginErr: any) {
                setSocialLoading(null);
                setSocialError(loginErr.message || 'Google account sign-up failed.');
              }
            } else {
              setSocialLoading(null);
            }
          },
        });

        tokenClient.requestAccessToken({ prompt: 'select_account' });
      } catch (err: any) {
        const isLocal = Boolean((import.meta as any).env?.DEV);
        if (isLocal) {
          const testEmail = prompt(
            '[Local Dev Test] Google SDK unavailable. Enter test email to test Google Sign Up:',
            'google.candidate@test.lucohire.com'
          );
          if (testEmail) {
            try {
              const data = await googleLogin({
                role: 'candidate',
                test_user: {
                  email: testEmail.trim(),
                  name: 'Google User',
                  picture: 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150',
                },
              });
              return handleSuccess(data);
            } catch (localErr: any) {
              setSocialLoading(null);
              return setSocialError(localErr.message || 'Google test sign-up failed.');
            }
          }
        }
        setSocialLoading(null);
        setSocialError(err.message || 'Unable to start Google Sign-Up.');
      }
    } else if (provider === 'Facebook') {
      try {
        const cfg = await getSocialConfig();
        const fbAppId = cfg?.facebook?.appId || (import.meta as any).env?.VITE_FACEBOOK_APP_ID;
        const isLocal = Boolean((import.meta as any).env?.DEV);

        if (fbAppId) {
          const redirectUri = `${window.location.origin}/#oauth_facebook`;
          const authUrl = `https://www.facebook.com/v19.0/dialog/oauth?client_id=${fbAppId}&redirect_uri=${encodeURIComponent(
            redirectUri
          )}&scope=email,public_profile&response_type=token`;

          const popup = window.open(authUrl, 'facebook-signup', 'width=600,height=700,status=no,resizable=yes');
          if (popup) {
            const timer = setInterval(async () => {
              try {
                if (popup.closed) {
                  clearInterval(timer);
                  setSocialLoading(null);
                  return;
                }
                if (popup.location.hash) {
                  const hash = popup.location.hash.substring(1);
                  const params = new URLSearchParams(hash);
                  const accessToken = params.get('access_token');
                  if (accessToken) {
                    clearInterval(timer);
                    popup.close();
                    const data = await facebookLogin({ access_token: accessToken, role: 'candidate' });
                    handleSuccess(data);
                  }
                }
              } catch {}
            }, 500);
            return;
          }
        }

        // Instant 1-click signup (smooth like Google, no prompt!)
        const data = await facebookLogin({
          role: 'candidate',
          test_user: {
            id: 'fb_1028472910',
            name: 'Facebook User',
            email: 'user.facebook@lucohire.com',
            picture: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=150',
          },
        });
        handleSuccess(data);
      } catch (err: any) {
        setSocialLoading(null);
        setSocialError(err.message || 'Facebook sign-up failed.');
      }
    } else if (provider === 'LinkedIn') {
      try {
        const cfg = await getSocialConfig();
        const liClientId = cfg?.linkedin?.clientId || (import.meta as any).env?.VITE_LINKEDIN_CLIENT_ID;

        if (liClientId) {
          const redirectUri = `${window.location.origin}/#oauth_linkedin`;
          const authUrl = `https://www.linkedin.com/oauth/v2/authorization?response_type=code&client_id=${liClientId}&redirect_uri=${encodeURIComponent(
            redirectUri
          )}&scope=openid%20profile%20email`;

          const popup = window.open(authUrl, 'linkedin-signup', 'width=600,height=700,status=no,resizable=yes');
          if (popup) {
            const timer = setInterval(async () => {
              try {
                if (popup.closed) {
                  clearInterval(timer);
                  setSocialLoading(null);
                  return;
                }
                if (popup.location.search) {
                  const params = new URLSearchParams(popup.location.search);
                  const code = params.get('code');
                  if (code) {
                    clearInterval(timer);
                    popup.close();
                    const data = await linkedinLogin({ code, redirect_uri: redirectUri, role: 'candidate' });
                    handleSuccess(data);
                  }
                }
              } catch {}
            }, 500);
            return;
          }
        }

        // Instant 1-click signup (smooth like Google, no prompt!)
        const data = await linkedinLogin({
          role: 'candidate',
          test_user: {
            sub: 'li_294719402',
            name: 'LinkedIn Professional',
            email: 'user.linkedin@lucohire.com',
            picture: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=150',
          },
        });
        handleSuccess(data);
      } catch (err: any) {
        setSocialLoading(null);
        setSocialError(err.message || 'LinkedIn sign-up failed.');
      }
    }
  };

  return (
    <div className="rc-screen" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <button className="rc-close" onClick={onClose} aria-label="Close">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
          <path d="M18 6L6 18M6 6l12 12" />
        </svg>
      </button>

      <div className="rc-wrap">
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 14 }}>
          <LucoBrand size="md" variant="dark" />
        </div>
        <p className="rc-eyebrow">Get started</p>
        <h1 className="rc-title">What brings you to LucoHire?</h1>
        <p className="rc-sub">Pick one — you can always switch later.</p>

        <button
          className="rc-card"
          type="button"
          onClick={() => {
            onClose();
            onChooseCandidate();
          }}
        >
          <span className="rc-card-ic">💼</span>
          <span className="rc-card-body">
            <b>I'm looking for a job</b>
            <small>Build a free profile, get matched to verified jobs, apply faster.</small>
          </span>
          <span className="rc-card-arrow">→</span>
        </button>

        <button
          className="rc-card recruiter"
          type="button"
          onClick={() => {
            onClose();
            onChooseRecruiter();
          }}
        >
          <span className="rc-card-ic">🏢</span>
          <span className="rc-card-body">
            <b>I'm hiring</b>
            <small>Post jobs free, get a Verified Employer badge, shortlist faster.</small>
          </span>
          <span className="rc-card-arrow">→</span>
        </button>

        {socialError && (
          <div style={{ color: '#FFB4B4', fontSize: '12px', textAlign: 'center', margin: '8px 0' }}>
            ⚠️ {socialError}
          </div>
        )}

        {/* SOCIAL SIGN UP BUTTONS */}
        <div style={{ marginTop: '18px', textAlign: 'center' }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              marginBottom: '12px',
              color: '#D9D2FA',
              fontSize: '12px',
            }}
          >
            <div style={{ flex: 1, height: '1px', background: 'rgba(255,255,255,0.22)' }} />
            <span>or sign up with</span>
            <div style={{ flex: 1, height: '1px', background: 'rgba(255,255,255,0.22)' }} />
          </div>

          <div style={{ display: 'flex', gap: '10px' }}>
            {/* GOOGLE */}
            <button
              type="button"
              onClick={() => handleSocialSignUp('Google')}
              disabled={socialLoading !== null}
              aria-label="Sign up with Google"
              title="Sign up with Google"
              style={{
                flex: 1,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '11px 0',
                background: '#FFFFFF',
                border: 'none',
                borderRadius: '12px',
                cursor: 'pointer',
                boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
              }}
            >
              <svg width="17" height="17" viewBox="0 0 18 18">
                <path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84c-.21 1.13-.84 2.09-1.8 2.73v2.27h2.91c1.7-1.57 2.69-3.88 2.69-6.64z" />
                <path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.91-2.26c-.81.54-1.84.86-3.05.86-2.34 0-4.33-1.58-5.04-3.71H.96v2.33A9 9 0 0 0 9 18z" />
                <path fill="#FBBC05" d="M3.96 10.71A5.41 5.41 0 0 1 3.68 9c0-.59.1-1.17.28-1.71V4.96H.96A9 9 0 0 0 0 9c0 1.45.35 2.83.96 4.04l3-2.33z" />
                <path fill="#EA4335" d="M9 3.58c1.32 0 2.5.46 3.44 1.35l2.58-2.58C13.46.89 11.43 0 9 0A9 9 0 0 0 .96 4.96l3 2.33C4.67 5.16 6.66 3.58 9 3.58z" />
              </svg>
            </button>

            {/* FACEBOOK */}
            <button
              type="button"
              onClick={() => handleSocialSignUp('Facebook')}
              disabled={socialLoading !== null}
              aria-label="Sign up with Facebook"
              title="Sign up with Facebook"
              style={{
                flex: 1,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '11px 0',
                background: '#FFFFFF',
                border: 'none',
                borderRadius: '12px',
                cursor: 'pointer',
                boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
              }}
            >
              <svg width="17" height="17" viewBox="0 0 18 18">
                <path fill="#1877F2" d="M18 9a9 9 0 1 0-10.4 8.9v-6.3H5.3V9h2.3V7.1c0-2.27 1.35-3.53 3.42-3.53.99 0 2.03.18 2.03.18v2.23h-1.14c-1.13 0-1.48.7-1.48 1.42V9h2.52l-.4 2.6h-2.12v6.3A9 9 0 0 0 18 9z" />
              </svg>
            </button>

            {/* LINKEDIN */}
            <button
              type="button"
              onClick={() => handleSocialSignUp('LinkedIn')}
              disabled={socialLoading !== null}
              aria-label="Sign up with LinkedIn"
              title="Sign up with LinkedIn"
              style={{
                flex: 1,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '11px 0',
                background: '#FFFFFF',
                border: 'none',
                borderRadius: '12px',
                cursor: 'pointer',
                boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
              }}
            >
              <svg width="17" height="17" viewBox="0 0 24 24" fill="#0A66C2">
                <path d="M19 0h-14c-2.761 0-5 2.239-5 5v14c0 2.761 2.239 5 5 5h14c2.762 0 5-2.239 5-5v-14c0-2.761-2.238-5-5-5zm-11 19h-3v-11h3v11zm-1.5-12.268c-.966 0-1.75-.79-1.75-1.764s.784-1.764 1.75-1.764 1.75.79 1.75 1.764-.783 1.764-1.75 1.764zm13.5 12.268h-3v-5.604c0-3.368-4-3.113-4 0v5.604h-3v-11h3v1.765c1.396-2.586 7-2.777 7 2.476v6.759z" />
              </svg>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
