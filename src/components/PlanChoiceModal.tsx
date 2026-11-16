import React, { useState } from 'react';

interface PlanChoiceModalProps {
  isOpen: boolean;
  planName: string;
  priceLabel?: string;
  loading?: boolean;
  onChoose: (intent: 'signin' | 'register', email: string) => void;
  onClose: () => void;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function PlanChoiceModal({ isOpen, planName, priceLabel, loading, onChoose, onClose }: PlanChoiceModalProps) {
  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState('');

  if (!isOpen) return null;

  const choose = (intent: 'signin' | 'register') => {
    const clean = email.trim().toLowerCase();
    if (!EMAIL_RE.test(clean)) {
      setEmailError('Valid email daalein — isse aapka payment identify hoga.');
      return;
    }
    setEmailError('');
    onChoose(intent, clean);
  };

  const btnBase: React.CSSProperties = {
    width: '100%',
    padding: '14px 16px',
    borderRadius: 12,
    fontSize: 15,
    fontWeight: 600,
    cursor: loading ? 'progress' : 'pointer',
    fontFamily: "'Inter', sans-serif",
    textAlign: 'left',
    display: 'flex',
    flexDirection: 'column',
    gap: 2,
  };

  return (
    <div
      onClick={(e) => { if (e.target === e.currentTarget && !loading) onClose(); }}
      style={{
        position: 'fixed', inset: 0, background: 'rgba(24,27,36,0.55)', zIndex: 10000,
        display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16,
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Choose how to continue"
        style={{
          background: '#fff', borderRadius: 18, width: '100%', maxWidth: 420, padding: 24,
          boxShadow: '0 20px 60px rgba(0,0,0,0.25)', position: 'relative', fontFamily: "'Inter', sans-serif",
        }}
      >
        <button
          type="button"
          onClick={onClose}
          disabled={loading}
          aria-label="Close"
          style={{ position: 'absolute', top: 12, right: 14, border: 'none', background: 'none', fontSize: 22, cursor: 'pointer', color: '#767B8A' }}
        >
          ×
        </button>
        <h2 style={{ margin: '0 0 4px', fontSize: 20, color: '#181B24' }}>Continue with {planName}</h2>
        {priceLabel && <p style={{ margin: '0 0 6px', fontSize: 14, color: '#5B21D6', fontWeight: 600 }}>{priceLabel}</p>}
        <p style={{ margin: '0 0 18px', fontSize: 13.5, color: '#767B8A', lineHeight: 1.5 }}>
          Pehle secure payment hoga, phir aap sign in / sign up karenge aur plan aapke account me automatically apply ho jayega.
        </p>

        <label htmlFor="plan-choice-email" style={{ fontSize: 12.5, fontWeight: 600, color: '#181B24', display: 'block', marginBottom: 6 }}>
          Your email (payment receipt & plan activation)
        </label>
        <input
          id="plan-choice-email"
          type="email"
          autoComplete="email"
          value={email}
          disabled={loading}
          onChange={(e) => { setEmail(e.target.value); if (emailError) setEmailError(''); }}
          placeholder="e.g. rahul@email.com"
          style={{
            width: '100%', boxSizing: 'border-box', padding: '12px 14px', borderRadius: 11, fontSize: 15,
            border: emailError ? '1.4px solid #B3492F' : '1.4px solid #E6E3F7', background: '#FBFAFE',
            outline: 'none', marginBottom: emailError ? 4 : 14, fontFamily: "'Inter', sans-serif",
          }}
        />
        {emailError && <p style={{ margin: '0 0 12px', fontSize: 12, color: '#B3492F' }}>{emailError}</p>}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <button
            type="button"
            disabled={loading}
            onClick={() => choose('signin')}
            style={{ ...btnBase, border: '1.4px solid #E6E3F7', background: '#FBFAFE', color: '#181B24' }}
          >
            I already have an account
            <span style={{ fontSize: 12, fontWeight: 400, color: '#767B8A' }}>Pay now, then sign in to apply the plan</span>
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => choose('register')}
            style={{ ...btnBase, border: 'none', background: 'linear-gradient(135deg, #1B4FE0 0%, #5B21D6 100%)', color: '#fff' }}
          >
            I want to register
            <span style={{ fontSize: 12, fontWeight: 400, color: 'rgba(255,255,255,0.85)' }}>Pay now, then create your account</span>
          </button>
        </div>
        {loading && <p style={{ margin: '14px 0 0', fontSize: 12.5, color: '#767B8A', textAlign: 'center' }}>Opening payment gateway…</p>}
      </div>
    </div>
  );
}
