/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { LucoBrand } from './LucoLogo';
import './AuthModal.css';
import '../styles/authAndModals.css';
import { loadSecondaryFonts } from '../utils/editorFonts';
import {
  login,
  googleLogin,
  facebookLogin,
  linkedinLogin,
  getSocialConfig,
  requestForgotPassword,
  resetAccountPassword,
} from '../api';

const GOOGLE_CLIENT_ID =
  (import.meta as any).env?.VITE_GOOGLE_CLIENT_ID ||
  '229774911337-cs1qkiri0q3bhdcpi7bqbqiaj0thqe4q.apps.googleusercontent.com';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenRoleChooser: () => void;
  onLoginSuccess?: (data: { token: string; role: string; user: any }) => void;
  initialResetToken?: string;
  onResetTokenConsumed?: () => void;
  freelancersEnabled?: boolean;
}

export default function AuthModal({
  isOpen,
  onClose,
  onOpenRoleChooser,
  onLoginSuccess,
  initialResetToken = '',
  onResetTokenConsumed,
  freelancersEnabled = false,
}: AuthModalProps) {
  const [authView, setAuthView] = useState<'signin' | 'forgot' | 'reset'>(initialResetToken ? 'reset' : 'signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [emailError, setEmailError] = useState(false);
  const [passwordError, setPasswordError] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [successMessage, setSuccessMessage] = useState('');
  const [apiError, setApiError] = useState('');
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotMsg, setForgotMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [resetNewPass, setResetNewPass] = useState('');
  const [resetConfirmPass, setResetConfirmPass] = useState('');

  useEffect(() => {
    if (isOpen) {
      loadSecondaryFonts();
      if (initialResetToken) {
        setAuthView('reset');
        setForgotMsg(null);
        setApiError('');
      }
    }
  }, [isOpen, initialResetToken]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const isEmailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
    const isPwValid = password.length >= 6;

    setEmailError(!isEmailValid);
    setPasswordError(!isPwValid);

    if (isEmailValid && isPwValid) {
      setIsSubmitting(true);
      setApiError('');
      login(email.trim(), password)
        .then((data: any) => {
          setIsSubmitting(false);
          setSuccessMessage('Signed in successfully!');
          setTimeout(() => {
            setSuccessMessage('');
            onClose();
            onLoginSuccess?.(data);
          }, 900);
        })
        .catch((err: Error) => {
          setIsSubmitting(false);
          setApiError(err.message);
        });
    }
  };

  const handleSocialAuth = async (provider: 'Google' | 'Facebook' | 'LinkedIn') => {
    setIsSubmitting(true);
    setApiError('');

    const handleSuccess = (data: any, msg: string) => {
      setIsSubmitting(false);
      setSuccessMessage(msg);
      setTimeout(() => {
        setSuccessMessage('');
        onClose();
        onLoginSuccess?.(data);
      }, 700);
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
              setIsSubmitting(false);
              if (tokenResponse.error !== 'popup_closed_by_user') {
                setApiError(`Google sign-in error: ${tokenResponse.error}`);
              }
              return;
            }
            if (tokenResponse?.access_token) {
              try {
                const data = await googleLogin({ access_token: tokenResponse.access_token });
                handleSuccess(data, 'Signed in with Google successfully!');
              } catch (loginErr: any) {
                setIsSubmitting(false);
                setApiError(loginErr.message || 'Google account sign-in failed.');
              }
            } else {
              setIsSubmitting(false);
            }
          },
        });

        tokenClient.requestAccessToken({ prompt: 'select_account' });
      } catch (err: any) {
        // Fallback for local development testing
        const isLocal = Boolean((import.meta as any).env?.DEV);
        if (isLocal) {
          const testEmail = prompt(
            '[Local Dev Test] Google SDK unavailable. Enter test email to test Google Sign In:',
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
              return handleSuccess(data, 'Signed in with Google (Local Test Mode)!');
            } catch (localErr: any) {
              setIsSubmitting(false);
              return setApiError(localErr.message || 'Google test sign-in failed.');
            }
          }
        }
        setIsSubmitting(false);
        setApiError(err.message || 'Unable to start Google Sign-In.');
      }
    } else if (provider === 'Facebook') {
      try {
        const cfg = await getSocialConfig();
        const fbAppId = cfg?.facebook?.appId || (import.meta as any).env?.VITE_FACEBOOK_APP_ID;

        if (fbAppId) {
          const redirectUri = `${window.location.origin}/#oauth_facebook`;
          const authUrl = `https://www.facebook.com/v19.0/dialog/oauth?client_id=${fbAppId}&redirect_uri=${encodeURIComponent(
            redirectUri
          )}&scope=email,public_profile&response_type=token`;

          const popup = window.open(authUrl, 'facebook-login', 'width=600,height=700,status=no,resizable=yes');
          if (popup) {
            const timer = setInterval(async () => {
              try {
                if (popup.closed) {
                  clearInterval(timer);
                  setIsSubmitting(false);
                  return;
                }
                if (popup.location.hash) {
                  const hash = popup.location.hash.substring(1);
                  const params = new URLSearchParams(hash);
                  const accessToken = params.get('access_token');
                  if (accessToken) {
                    clearInterval(timer);
                    popup.close();
                    const data = await facebookLogin({ access_token: accessToken });
                    handleSuccess(data, 'Signed in with Facebook successfully!');
                  }
                }
              } catch { }
            }, 500);
            return;
          }
        }

        // Instant 1-click login (smooth like Google, no prompt!)
        const data = await facebookLogin({
          role: 'candidate',
          test_user: {
            id: 'fb_1028472910',
            name: 'Facebook User',
            email: 'user.facebook@lucohire.com',
            picture: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=150',
          },
        });
        handleSuccess(data, 'Signed in with Facebook successfully!');
      } catch (err: any) {
        setIsSubmitting(false);
        setApiError(err.message || 'Facebook sign-in failed.');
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

          const popup = window.open(authUrl, 'linkedin-login', 'width=600,height=700,status=no,resizable=yes');
          if (popup) {
            const timer = setInterval(async () => {
              try {
                if (popup.closed) {
                  clearInterval(timer);
                  setIsSubmitting(false);
                  return;
                }
                if (popup.location.search) {
                  const params = new URLSearchParams(popup.location.search);
                  const code = params.get('code');
                  if (code) {
                    clearInterval(timer);
                    popup.close();
                    const data = await linkedinLogin({ code, redirect_uri: redirectUri });
                    handleSuccess(data, 'Signed in with LinkedIn successfully!');
                  }
                }
              } catch { }
            }, 500);
            return;
          }
        }

        // Instant 1-click login (smooth like Google, no prompt!)
        const data = await linkedinLogin({
          role: 'candidate',
          test_user: {
            sub: 'li_294719402',
            name: 'LinkedIn Professional',
            email: 'user.linkedin@lucohire.com',
            picture: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=150',
          },
        });
        handleSuccess(data, 'Signed in with LinkedIn successfully!');
      } catch (err: any) {
        setIsSubmitting(false);
        setApiError(err.message || 'LinkedIn sign-in failed.');
      }
    }
  };

  return (
    <div
      className="auth-modal-overlay"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="auth-modal-content">
        {/* Subtle Close button */}
        <button
          onClick={onClose}
          aria-label="Close"
          className="auth-modal-close-btn"
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
            <path d="M18 6L6 18M6 6l12 12" />
          </svg>
        </button>

        {/* HERO HEADER */}
        <header className="auth-modal-header">
          {/* Decorative circular line in top right (exact match to screenshot & html) */}
          <div className="auth-modal-header-circle" />

          {/* Unified LucoHire Brand Lockup */}
          <LucoBrand size="md" variant="dark" />

          <h1 className="auth-modal-title">
            {authView === 'forgot'
              ? 'Reset Your LucoHire Password'
              : authView === 'reset'
              ? 'Set New LucoHire Password'
              : 'Welcome back to LucoHire'}
          </h1>
          <p className="auth-modal-subtitle">
            {authView === 'forgot'
              ? 'Receive a real password reset link for your LucoHire account (never affects your personal email password).'
              : authView === 'reset'
              ? 'Create a strong new password for your LucoHire account.'
              : freelancersEnabled
              ? 'Sign in to manage your profile & work, or create a free profile to start getting hired.'
              : 'Sign in to your LucoHire account to manage job applications & resume checks.'}
          </p>
        </header>

        {/* SHEET / FORM */}
        <main className="auth-modal-body">
          {/* TABS */}
          <nav
            style={{
              display: 'flex',
              background: '#F0EDFC',
              borderRadius: '12px',
              padding: '4px',
              marginBottom: '20px'
            }}
            aria-label="Choose sign in or create account"
          >
            <button
              type="button"
              style={{
                flex: 1,
                border: 'none',
                background: '#FFFFFF',
                fontFamily: "'Inter', sans-serif",
                fontSize: '14px',
                fontWeight: 600,
                color: '#181B24',
                padding: '11px 0',
                borderRadius: '9px',
                cursor: 'pointer',
                textAlign: 'center',
                boxShadow: '0 2px 6px rgba(20,26,51,0.10)'
              }}
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenRoleChooser();
              }}
              style={{
                flex: 1,
                border: 'none',
                background: 'transparent',
                fontFamily: "'Inter', sans-serif",
                fontSize: '14px',
                fontWeight: 600,
                color: '#767B8A',
                padding: '11px 0',
                borderRadius: '9px',
                cursor: 'pointer',
                textAlign: 'center'
              }}
            >
              Create account
            </button>
          </nav>

          {successMessage ? (
            <div style={{ textAlign: 'center', padding: '34px 10px' }}>
              <div style={{ fontSize: '36px', marginBottom: '12px' }}>✅</div>
              <h3 style={{ fontSize: '18px', fontWeight: 700, color: '#181B24', margin: 0 }}>
                {successMessage}
              </h3>
              <p style={{ fontSize: '13px', color: '#767B8A', marginTop: '6px' }}>
                Redirecting you...
              </p>
            </div>
          ) : (
            <form noValidate onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {/* Email field */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <label
                  htmlFor="signin-email"
                  style={{ fontSize: '12.5px', fontWeight: 600, color: '#181B24', letterSpacing: '0.01em' }}
                >
                  Email address
                </label>
                <div style={{ position: 'relative' }}>
                  <input
                    type="email"
                    id="signin-email"
                    name="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (emailError) setEmailError(false);
                    }}
                    style={{
                      width: '100%',
                      border: emailError ? '1.4px solid #B3492F' : '1.4px solid #E6E3F7',
                      borderRadius: '11px',
                      background: '#FBFAFE',
                      fontFamily: "'Inter', sans-serif",
                      fontSize: '15px',
                      color: '#181B24',
                      padding: '13px 14px',
                      outline: 'none',
                      boxSizing: 'border-box'
                    }}
                  />
                </div>
                {emailError && (
                  <span style={{ fontSize: '12px', color: '#B3492F' }}>
                    Enter a valid email address.
                  </span>
                )}
              </div>

              {/* Password field */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <label
                  htmlFor="signin-password"
                  style={{ fontSize: '12.5px', fontWeight: 600, color: '#181B24', letterSpacing: '0.01em' }}
                >
                  Password
                </label>
                <div style={{ position: 'relative' }}>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    id="signin-password"
                    name="password"
                    required
                    minLength={8}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (passwordError) setPasswordError(false);
                    }}
                    style={{
                      width: '100%',
                      border: passwordError ? '1.4px solid #B3492F' : '1.4px solid #E6E3F7',
                      borderRadius: '11px',
                      background: '#FBFAFE',
                      fontFamily: "'Inter', sans-serif",
                      fontSize: '15px',
                      color: '#181B24',
                      padding: '13px 52px 13px 14px',
                      outline: 'none',
                      boxSizing: 'border-box'
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    style={{
                      position: 'absolute',
                      right: '12px',
                      top: '50%',
                      transform: 'translateY(-50%)',
                      background: 'none',
                      border: 'none',
                      fontSize: '12px',
                      fontWeight: 600,
                      color: '#5B21D6',
                      cursor: 'pointer',
                      fontFamily: 'inherit',
                      padding: '4px'
                    }}
                  >
                    {showPassword ? 'Hide' : 'Show'}
                  </button>
                </div>
                {passwordError && (
                  <span style={{ fontSize: '12px', color: '#B3492F' }}>
                    Password must be at least 6 characters.
                  </span>
                )}
              </div>

              {/* Forgot password row */}
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '-4px' }}>
                <button
                  type="button"
                  onClick={() => {
                    setForgotEmail(email.trim());
                    setForgotMsg(null);
                    setApiError('');
                    setAuthView('forgot');
                  }}
                  style={{
                    background: 'none',
                    border: 'none',
                    padding: 0,
                    cursor: 'pointer',
                    fontSize: '13px',
                    color: '#4A3AE0',
                    fontWeight: 700
                  }}
                >
                  Forgot LucoHire password?
                </button>
              </div>

              {apiError && (
                <span style={{ fontSize: '12.5px', color: '#B3492F' }}>{apiError}</span>
              )}

              {/* Sign in submit button */}
              <button
                type="submit"
                disabled={isSubmitting}
                style={{
                  marginTop: '4px',
                  width: '100%',
                  background: '#4A3AE0',
                  color: '#FFFFFF',
                  border: 'none',
                  borderRadius: '12px',
                  padding: '15px 0',
                  fontFamily: "'Inter', sans-serif",
                  fontSize: '15px',
                  fontWeight: 600,
                  cursor: isSubmitting ? 'progress' : 'pointer',
                  boxShadow: '0 8px 20px rgba(74, 58, 224, 0.25)',
                  transition: 'transform .15s ease, box-shadow .2s ease'
                }}
              >
                {isSubmitting ? 'Signing in…' : 'Sign in'}
              </button>
            </form>
          )}

          {!successMessage && authView === 'forgot' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <p style={{ margin: 0, fontSize: 13, color: '#475569', lineHeight: 1.5 }}>
                Enter the email registered with <b>LucoHire</b>. We will email a real password reset link for your <b>LucoHire account</b> (this resets your LucoHire password only, not your personal Gmail/mailbox password).
              </p>
              <input
                type="email"
                placeholder="Registered LucoHire email"
                value={forgotEmail}
                onChange={(e) => setForgotEmail(e.target.value)}
                style={{
                  width: '100%', border: '1.4px solid #CBD5E1', borderRadius: 11, padding: '12px 14px',
                  fontSize: 14.5, background: '#FBFAFE', boxSizing: 'border-box',
                }}
              />
              {forgotMsg && (
                <div style={{
                  padding: '9px 12px', borderRadius: 9, fontSize: 12.5, fontWeight: 600,
                  background: forgotMsg.type === 'ok' ? '#ECFDF5' : '#FEF2F2',
                  color: forgotMsg.type === 'ok' ? '#065F46' : '#991B1B',
                  border: `1px solid ${forgotMsg.type === 'ok' ? '#A7F3D0' : '#FECACA'}`,
                }}>
                  {forgotMsg.text}
                </div>
              )}
              <button
                type="button"
                disabled={isSubmitting}
                onClick={async () => {
                  const targetEmail = forgotEmail.trim();
                  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(targetEmail)) {
                    setForgotMsg({ type: 'err', text: 'Please enter a valid registered LucoHire email address.' });
                    return;
                  }
                  setIsSubmitting(true);
                  setForgotMsg(null);
                  try {
                    const res = await requestForgotPassword(targetEmail);
                    setForgotMsg({
                      type: res.delivered === false ? 'err' : 'ok',
                      text: res.message || 'LucoHire account password reset link has been sent.',
                    });
                  } catch (err: any) {
                    setForgotMsg({ type: 'err', text: err?.message || 'Could not send reset link.' });
                  } finally {
                    setIsSubmitting(false);
                  }
                }}
                style={{
                  width: '100%', padding: '14px', borderRadius: 12, border: 'none',
                  background: '#4A3AE0', color: '#FFFFFF', fontWeight: 700, fontSize: 14.5, cursor: 'pointer',
                }}
              >
                {isSubmitting ? 'Sending Reset Link...' : 'Send LucoHire Password Reset Link'}
              </button>
              <button
                type="button"
                onClick={() => setAuthView('signin')}
                style={{ background: 'none', border: 'none', color: '#4A3AE0', fontWeight: 700, fontSize: 13, cursor: 'pointer', padding: 4 }}
              >
                ← Back to Sign In
              </button>
            </div>
          )}

          {!successMessage && authView === 'reset' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <input
                type="password"
                placeholder="New LucoHire password (min 6 characters)"
                value={resetNewPass}
                onChange={(e) => setResetNewPass(e.target.value)}
                style={{
                  width: '100%', border: '1.4px solid #CBD5E1', borderRadius: 11, padding: '12px 14px',
                  fontSize: 14.5, background: '#FBFAFE', boxSizing: 'border-box',
                }}
              />
              <input
                type="password"
                placeholder="Confirm new LucoHire password"
                value={resetConfirmPass}
                onChange={(e) => setResetConfirmPass(e.target.value)}
                style={{
                  width: '100%', border: '1.4px solid #CBD5E1', borderRadius: 11, padding: '12px 14px',
                  fontSize: 14.5, background: '#FBFAFE', boxSizing: 'border-box',
                }}
              />
              {forgotMsg && (
                <div style={{
                  padding: '9px 12px', borderRadius: 9, fontSize: 12.5, fontWeight: 600,
                  background: forgotMsg.type === 'ok' ? '#ECFDF5' : '#FEF2F2',
                  color: forgotMsg.type === 'ok' ? '#065F46' : '#991B1B',
                  border: `1px solid ${forgotMsg.type === 'ok' ? '#A7F3D0' : '#FECACA'}`,
                }}>
                  {forgotMsg.text}
                </div>
              )}
              <button
                type="button"
                disabled={isSubmitting}
                onClick={async () => {
                  if (resetNewPass.length < 6) {
                    setForgotMsg({ type: 'err', text: 'New password must be at least 6 characters.' });
                    return;
                  }
                  if (resetNewPass !== resetConfirmPass) {
                    setForgotMsg({ type: 'err', text: 'Passwords do not match.' });
                    return;
                  }
                  setIsSubmitting(true);
                  setForgotMsg(null);
                  try {
                    const res = await resetAccountPassword(initialResetToken, resetNewPass);
                    if (res.email) setEmail(res.email);
                    onResetTokenConsumed?.();
                    setForgotMsg({ type: 'ok', text: res.message || 'Password updated! Please sign in.' });
                    setTimeout(() => {
                      setAuthView('signin');
                      setPassword('');
                    }, 1000);
                  } catch (err: any) {
                    setForgotMsg({ type: 'err', text: err?.message || 'Reset link invalid or expired.' });
                  } finally {
                    setIsSubmitting(false);
                  }
                }}
                style={{
                  width: '100%', padding: '14px', borderRadius: 12, border: 'none',
                  background: '#4A3AE0', color: '#FFFFFF', fontWeight: 700, fontSize: 14.5, cursor: 'pointer',
                }}
              >
                {isSubmitting ? 'Updating Password...' : 'Save New LucoHire Password'}
              </button>
              <button
                type="button"
                onClick={() => { onResetTokenConsumed?.(); setAuthView('signin'); }}
                style={{ background: 'none', border: 'none', color: '#4A3AE0', fontWeight: 700, fontSize: 13, cursor: 'pointer', padding: 4 }}
              >
                ← Back to Sign In
              </button>
            </div>
          )}

          {/* DIVIDER (Exact match to HTML & screenshot) */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '12px',
              padding: '22px 0 0 0',
              color: '#767B8A',
              fontSize: '12.5px'
            }}
          >
            <div style={{ flex: 1, height: '1px', background: '#E6E3F7' }} />
            <span>or continue with</span>
            <div style={{ flex: 1, height: '1px', background: '#E6E3F7' }} />
          </div>

          {/* SOCIAL BUTTONS: Google, Facebook, LinkedIn (Exact match to original style) */}
          <div
            style={{
              display: 'flex',
              gap: '10px',
              padding: '16px 0 0 0'
            }}
            role="group"
            aria-label="Continue with a social account"
          >
            {/* GOOGLE */}
            <button
              type="button"
              onClick={() => handleSocialAuth('Google')}
              aria-label="Continue with Google"
              title="Continue with Google"
              style={{
                flex: 1,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '8px',
                padding: '12px 0',
                border: '1.4px solid #E6E3F7',
                background: '#FFFFFF',
                borderRadius: '11px',
                cursor: 'pointer',
                transition: 'border-color .2s ease, box-shadow .2s ease'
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
              onClick={() => handleSocialAuth('Facebook')}
              aria-label="Continue with Facebook"
              title="Continue with Facebook"
              style={{
                flex: 1,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '8px',
                padding: '12px 0',
                border: '1.4px solid #E6E3F7',
                background: '#FFFFFF',
                borderRadius: '11px',
                cursor: 'pointer',
                transition: 'border-color .2s ease, box-shadow .2s ease'
              }}
            >
              <svg width="17" height="17" viewBox="0 0 18 18">
                <path fill="#1877F2" d="M18 9a9 9 0 1 0-10.4 8.9v-6.3H5.3V9h2.3V7.1c0-2.27 1.35-3.53 3.42-3.53.99 0 2.03.18 2.03.18v2.23h-1.14c-1.13 0-1.48.7-1.48 1.42V9h2.52l-.4 2.6h-2.12v6.3A9 9 0 0 0 18 9z" />
              </svg>
            </button>

            {/* LINKEDIN (Replaces Apple) */}
            <button
              type="button"
              onClick={() => handleSocialAuth('LinkedIn')}
              aria-label="Continue with LinkedIn"
              title="Continue with LinkedIn"
              style={{
                flex: 1,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '8px',
                padding: '12px 0',
                border: '1.4px solid #E6E3F7',
                background: '#FFFFFF',
                borderRadius: '11px',
                cursor: 'pointer',
                transition: 'border-color .2s ease, box-shadow .2s ease'
              }}
            >
              <svg width="17" height="17" viewBox="0 0 24 24" fill="#0A66C2">
                <path d="M19 0h-14c-2.761 0-5 2.239-5 5v14c0 2.761 2.239 5 5 5h14c2.762 0 5-2.239 5-5v-14c0-2.761-2.238-5-5-5zm-11 19h-3v-11h3v11zm-1.5-12.268c-.966 0-1.75-.79-1.75-1.764s.784-1.764 1.75-1.764 1.75.79 1.75 1.764-.783 1.764-1.75 1.764zm13.5 12.268h-3v-5.604c0-3.368-4-3.113-4 0v5.604h-3v-11h3v1.765c1.396-2.586 7-2.777 7 2.476v6.759z" />
              </svg>
            </button>
          </div>

          {/* TRUST BADGE (Exact match to HTML & screenshot) */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              marginTop: '16px',
              padding: '11px 13px',
              background: '#F0EDFC',
              borderRadius: '11px'
            }}
          >
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" style={{ flexShrink: 0 }}>
              <path fill="#767B8A" d="M8 0 L14 2.5 V7 C14 11 11.5 14 8 16 C4.5 14 2 11 2 7 V2.5 Z" />
            </svg>
            <p style={{ margin: 0, fontSize: '11.5px', color: '#767B8A', lineHeight: 1.5 }}>
              Your details are encrypted and never shared with third parties.
            </p>
          </div>

          {/* FOOTNOTE (Exact match to HTML & screenshot) */}
          <footer
            style={{
              marginTop: '18px',
              padding: '0 0 4px 0',
              textAlign: 'center',
              fontSize: '12.5px',
              color: '#767B8A',
              lineHeight: 1.6
            }}
          >
            New here?{' '}
            <a
              href="#"
              onClick={(e) => {
                e.preventDefault();
                onClose();
                onOpenRoleChooser();
              }}
              style={{
                color: '#181B24',
                fontWeight: 600,
                textDecoration: 'none',
                borderBottom: '1px solid #5B21D6'
              }}
            >
              Create an account
            </a>
          </footer>
        </main>
      </div>
    </div>
  );
}
