import React, { useEffect, useState } from 'react';
import { LucoBrand } from './LucoLogo';
import { SUPPORTED_COUNTRIES, getCountryMeta, resolvePlanPrice } from '../utils/countryPricing';

interface PlanChoiceModalProps {
  isOpen: boolean;
  planName: string;
  priceLabel?: string;
  plan?: any;
  initialCountry?: string;
  loading?: boolean;
  onChoose: (
    intent: 'signin' | 'register',
    email: string,
    paymentMeta?: { countryCode: string; dialCode: string; mobile: string; currency: string; amount: number }
  ) => void;
  onRegisterFirst?: () => void;
  onSignInFirst?: () => void;
  onClose: () => void;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function PlanChoiceModal({
  isOpen,
  planName,
  priceLabel,
  plan,
  initialCountry = 'IN',
  loading,
  onChoose,
  onRegisterFirst,
  onSignInFirst,
  onClose
}: PlanChoiceModalProps) {
  const [email, setEmail] = useState('');
  const [countryCode, setCountryCode] = useState(initialCountry || 'IN');
  const [mobile, setMobile] = useState('');
  const [emailError, setEmailError] = useState('');

  useEffect(() => {
    if (isOpen && initialCountry) setCountryCode(initialCountry);
  }, [isOpen, initialCountry]);

  if (!isOpen) return null;

  const countryMeta = getCountryMeta(countryCode);
  const resolved = plan
    ? resolvePlanPrice(plan, countryCode)
    : { amount: 0, currency: countryMeta.currency, symbol: countryMeta.symbol, display: priceLabel || '', isCustomCountryPrice: false };
  const effectiveDisplayPrice = resolved.display || priceLabel || '';

  const handlePayNow = () => {
    const clean = email.trim().toLowerCase();
    if (!EMAIL_RE.test(clean)) {
      setEmailError('Please enter a valid email to receive payment receipt & activate your plan.');
      return;
    }
    setEmailError('');
    onChoose('register', clean, {
      countryCode,
      dialCode: countryMeta.dialCode,
      mobile: mobile.trim(),
      currency: resolved.currency,
      amount: resolved.amount,
    });
  };

  return (
    <div
      onClick={(e) => { if (e.target === e.currentTarget && !loading) onClose(); }}
      style={{
        position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.72)', zIndex: 10000,
        display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16,
        backdropFilter: 'blur(4px)',
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Checkout details and Pay button"
        style={{
          background: '#fff', borderRadius: 20, width: '100%', maxWidth: 460, padding: '26px 24px',
          boxShadow: '0 25px 60px rgba(0,0,0,0.34)', position: 'relative', fontFamily: "'Inter', sans-serif",
        }}
      >
        <button
          type="button"
          onClick={onClose}
          disabled={loading}
          aria-label="Close"
          style={{ position: 'absolute', top: 14, right: 16, border: 'none', background: 'none', fontSize: 24, cursor: 'pointer', color: '#64748B' }}
        >
          ×
        </button>

        <div style={{ marginBottom: 14 }}>
          <LucoBrand size="sm" />
        </div>

        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 10, background: '#F5F3FF', border: '1px solid #DDD6FE', borderRadius: 12, padding: '12px 14px' }}>
          <div>
            <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: '#4A3AE0' }}>
              Selected Plan
            </div>
            <h2 style={{ margin: '2px 0 0', fontSize: 18, fontWeight: 800, color: '#111827' }}>
              {planName}
            </h2>
          </div>
          {effectiveDisplayPrice && (
            <div style={{ textAlign: 'right' }}>
              <div style={{ fontSize: 20, fontWeight: 900, color: '#4A3AE0' }}>{effectiveDisplayPrice}</div>
              <div style={{ fontSize: 11, color: '#64748B', fontWeight: 600 }}>{resolved.currency}</div>
            </div>
          )}
        </div>

        <p style={{ margin: '0 0 14px', fontSize: 13, color: '#475569', lineHeight: 1.5 }}>
          Select your country, enter your email &amp; mobile number, and click <b>Pay Now</b> to complete checkout safely via Razorpay.
        </p>

        {/* Pay Now Section */}
        <div style={{ background: '#F8FAFC', border: '1.5px solid #CBD5E1', borderRadius: 14, padding: '16px', marginBottom: 14 }}>
          <label htmlFor="plan-choice-country" style={{ fontSize: 12.5, fontWeight: 700, color: '#1E293B', display: 'block', marginBottom: 5 }}>
            Country &amp; Currency
          </label>
          <select
            id="plan-choice-country"
            value={countryCode}
            disabled={loading}
            onChange={(e) => setCountryCode(e.target.value)}
            style={{
              width: '100%', boxSizing: 'border-box', padding: '10px 12px', borderRadius: 10, fontSize: 14,
              border: '1.5px solid #CBD5E1', background: '#FFFFFF', marginBottom: 10, fontWeight: 600, color: '#0F172A',
            }}
          >
            {SUPPORTED_COUNTRIES.map((c) => {
              const pPrice = plan ? resolvePlanPrice(plan, c.code).display : c.symbol;
              return (
                <option key={c.code} value={c.code}>
                  {c.flag} {c.name} ({c.dialCode}) — {c.currency}{plan ? ` • ${pPrice}` : ''}
                </option>
              );
            })}
          </select>

          <label htmlFor="plan-choice-email" style={{ fontSize: 12.5, fontWeight: 700, color: '#1E293B', display: 'block', marginBottom: 5 }}>
            Email Address (for receipt &amp; activation) *
          </label>
          <input
            id="plan-choice-email"
            type="email"
            autoComplete="email"
            value={email}
            disabled={loading}
            onChange={(e) => { setEmail(e.target.value); if (emailError) setEmailError(''); }}
            placeholder="e.g. yourname@gmail.com"
            style={{
              width: '100%', boxSizing: 'border-box', padding: '10px 12px', borderRadius: 10, fontSize: 14,
              border: emailError ? '1.5px solid #EF4444' : '1.5px solid #CBD5E1', background: '#FFFFFF',
              outline: 'none', marginBottom: emailError ? 4 : 10, fontFamily: "'Inter', sans-serif",
            }}
          />
          {emailError && <p style={{ margin: '0 0 8px', fontSize: 12, color: '#EF4444', fontWeight: 600 }}>{emailError}</p>}

          <label htmlFor="plan-choice-mobile" style={{ fontSize: 12.5, fontWeight: 700, color: '#1E293B', display: 'block', marginBottom: 5 }}>
            Mobile Number ({countryMeta.dialCode})
          </label>
          <div style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
            <div style={{ padding: '10px 12px', borderRadius: 10, border: '1.5px solid #CBD5E1', background: '#F1F5F9', fontWeight: 700, fontSize: 13.5, color: '#1E293B', whiteSpace: 'nowrap' }}>
              {countryMeta.flag} {countryMeta.dialCode}
            </div>
            <input
              id="plan-choice-mobile"
              type="tel"
              value={mobile}
              disabled={loading}
              onChange={(e) => setMobile(e.target.value)}
              placeholder="Phone number"
              style={{
                flex: 1, minWidth: 0, boxSizing: 'border-box', padding: '10px 12px', borderRadius: 10, fontSize: 14,
                border: '1.5px solid #CBD5E1', background: '#FFFFFF', outline: 'none', fontFamily: "'Inter', sans-serif",
              }}
            />
          </div>

          <button
            type="button"
            id="luco-pay-now-btn"
            disabled={loading}
            onClick={handlePayNow}
            style={{
              width: '100%',
              padding: '15px 18px',
              borderRadius: 12,
              fontSize: 16,
              fontWeight: 800,
              letterSpacing: '0.01em',
              cursor: loading ? 'progress' : 'pointer',
              background: '#4A3AE0',
              color: '#FFFFFF',
              border: '2px solid #3730A3',
              boxShadow: '0 8px 22px rgba(74, 58, 224, 0.38)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
            }}
          >
            {loading ? 'Opening Secure Razorpay Checkout...' : `🔒 Pay ${effectiveDisplayPrice || 'Now'} — Complete Payment`}
          </button>
          <div style={{ textAlign: 'center', fontSize: 11.5, color: '#475569', fontWeight: 600, marginTop: 8 }}>
            Instant activation • UPI, Cards, NetBanking &amp; International Cards accepted
          </div>
        </div>

        {/* Alternative options: Register or Sign In */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '14px 0 10px', color: '#94A3B8', fontSize: 12 }}>
          <div style={{ flex: 1, height: 1, background: '#E2E8F0' }} />
          <span>YA FIR</span>
          <div style={{ flex: 1, height: 1, background: '#E2E8F0' }} />
        </div>

        <div style={{ display: 'flex', gap: 10 }}>
          {onRegisterFirst && (
            <button
              type="button"
              disabled={loading}
              onClick={onRegisterFirst}
              style={{
                flex: 1,
                padding: '10px 8px',
                borderRadius: 10,
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
                background: '#FFFFFF',
                color: '#334155',
                border: '1.5px solid #E2E8F0',
                textAlign: 'center',
              }}
            >
              📝 Create Free Account First
            </button>
          )}

          {onSignInFirst && (
            <button
              type="button"
              disabled={loading}
              onClick={onSignInFirst}
              style={{
                flex: 1,
                padding: '10px 8px',
                borderRadius: 10,
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
                background: '#FFFFFF',
                color: '#334155',
                border: '1.5px solid #E2E8F0',
                textAlign: 'center',
              }}
            >
              🔐 Already registered? Sign in
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
