import React, { useState } from 'react';
import { Shield, KeyRound, Mail, Lock, CheckCircle2, AlertTriangle, Save, Send } from 'lucide-react';
import { adminUpdateCredentials, adminRequestForgotOtp, adminVerifyResetPassword } from '../api';

interface AdminSecurityManagerProps {
  adminUser: any;
  onAdminUpdated: (updatedUser: any) => void;
}

export default function AdminSecurityManager({ adminUser, onAdminUpdated }: AdminSecurityManagerProps) {
  const [name, setName] = useState(adminUser?.name || '');
  const [newEmail, setNewEmail] = useState(adminUser?.email || '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // OTP Forgot / Emergency Reset test right inside Security tab too
  const [otpSending, setOtpSending] = useState(false);
  const [otpRequested, setOtpRequested] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [otpNewPass, setOtpNewPass] = useState('');
  const [otpNotice, setOtpNotice] = useState('');

  const flash = (type: 'ok' | 'err', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 5000);
  };

  const handleSaveCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentPassword) {
      flash('err', 'Please enter your current password to confirm changes.');
      return;
    }
    if (newPassword && newPassword.length < 6) {
      flash('err', 'New password must be at least 6 characters.');
      return;
    }
    if (newPassword && newPassword !== confirmPassword) {
      flash('err', 'New passwords do not match.');
      return;
    }

    setSaving(true);
    try {
      const res = await adminUpdateCredentials({
        currentPassword,
        name: name.trim(),
        newEmail: newEmail.trim().toLowerCase(),
        newPassword: newPassword.trim() || undefined,
      });
      onAdminUpdated(res.user);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      flash('ok', res.message || 'Admin User ID & Password updated successfully!');
    } catch (err: any) {
      flash('err', err?.message || 'Failed to update admin credentials.');
    } finally {
      setSaving(false);
    }
  };

  const handleSendOtpToOfficialMail = async () => {
    setOtpSending(true);
    setOtpNotice('');
    try {
      const res = await adminRequestForgotOtp();
      setOtpRequested(true);
      setOtpNotice(res.message);
    } catch (err: any) {
      setOtpNotice(err?.message || 'Could not send OTP to lucohire@gmail.com');
    } finally {
      setOtpSending(false);
    }
  };

  const handleResetViaOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await adminVerifyResetPassword({
        otp: otpCode.trim(),
        newPassword: otpNewPass,
        newEmail: newEmail.trim().toLowerCase() || undefined,
      });
      setOtpCode('');
      setOtpNewPass('');
      setOtpRequested(false);
      flash('ok', res.message);
    } catch (err: any) {
      setOtpNotice(err?.message || 'OTP reset failed.');
    }
  };

  return (
    <div className="admin-plans-container">
      <div className="admin-plans-top-card">
        <div className="admin-plans-header-left">
          <div className="admin-panel-badge" style={{ color: '#4A3AE0', background: '#EEF2FF' }}>
            <Shield size={12} />
            Account &amp; Access Security
          </div>
          <h2>Change Admin User ID &amp; Password</h2>
          <p>Update your Admin login User ID (Email) or password anytime, or trigger an emergency recovery OTP to <b>lucohire@gmail.com</b>.</p>
        </div>
      </div>

      {notice && (
        <div
          style={{
            marginBottom: 16,
            padding: '12px 16px',
            borderRadius: 10,
            fontWeight: 600,
            fontSize: 13.5,
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            background: notice.type === 'ok' ? '#EAFBF1' : '#FEE2E2',
            color: notice.type === 'ok' ? '#15803D' : '#B91C1C',
          }}
        >
          {notice.type === 'ok' ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
          <span>{notice.text}</span>
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))', gap: 18, width: '100%', minWidth: 0 }}>
        {/* Direct Credentials Update */}
        <form onSubmit={handleSaveCredentials} style={{ background: '#fff', border: '1px solid #E2E8F0', borderRadius: 16, padding: 24, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <h3 style={{ margin: 0, fontSize: 16, color: '#0F172A', display: 'flex', alignItems: 'center', gap: 8 }}>
            <KeyRound size={18} color="#4A3AE0" /> Update User ID &amp; Password
          </h3>

          <div>
            <label className="admin-field-label">Admin Display Name</label>
            <input className="admin-field-input" value={name} onChange={(e) => setName(e.target.value)} required />
          </div>

          <div>
            <label className="admin-field-label">Admin User ID / Email *</label>
            <div style={{ position: 'relative' }}>
              <Mail size={15} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: '#64748B' }} />
              <input
                type="email"
                className="admin-field-input"
                style={{ paddingLeft: 36 }}
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                required
              />
            </div>
          </div>

          <div>
            <label className="admin-field-label">Current Password *</label>
            <div style={{ position: 'relative' }}>
              <Lock size={15} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: '#64748B' }} />
              <input
                type="password"
                className="admin-field-input"
                style={{ paddingLeft: 36 }}
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Enter current password to authorize"
                required
              />
            </div>
          </div>

          <div>
            <label className="admin-field-label">New Password (leave blank to keep current)</label>
            <input
              type="password"
              className="admin-field-input"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Minimum 6 characters"
            />
          </div>

          {newPassword && (
            <div>
              <label className="admin-field-label">Confirm New Password</label>
              <input
                type="password"
                className="admin-field-input"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Repeat new password"
                required
              />
            </div>
          )}

          <button
            type="submit"
            disabled={saving}
            style={{
              marginTop: 4, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8,
              padding: '12px 18px', borderRadius: 10, border: 'none', background: '#4A3AE0', color: '#fff',
              fontWeight: 700, fontSize: 14, cursor: 'pointer',
            }}
          >
            <Save size={15} />
            {saving ? 'Updating Credentials...' : 'Save Admin Credentials'}
          </button>
        </form>

        {/* OTP Recovery to lucohire@gmail.com */}
        <div style={{ background: '#fff', border: '1px solid #E2E8F0', borderRadius: 16, padding: 24, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <h3 style={{ margin: 0, fontSize: 16, color: '#0F172A', display: 'flex', alignItems: 'center', gap: 8 }}>
            <Mail size={18} color="#4A3AE0" /> OTP Reset via Official Email
          </h3>
          <p style={{ margin: 0, fontSize: 13.5, color: '#475569', lineHeight: 1.5 }}>
            Recovery OTP is always delivered exclusively to LucoHire official email: <b style={{ color: '#4A3AE0' }}>lucohire@gmail.com</b>. Also accessible on the Admin Sign-In screen via <i>"Forgot Password?"</i>.
          </p>

          <button
            type="button"
            onClick={handleSendOtpToOfficialMail}
            disabled={otpSending}
            style={{
              display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8,
              padding: '11px 16px', borderRadius: 10, border: '1.5px solid #4A3AE0', background: '#EEF2FF',
              color: '#4A3AE0', fontWeight: 700, fontSize: 13.5, cursor: 'pointer',
            }}
          >
            <Send size={14} />
            {otpSending ? 'Sending OTP to lucohire@gmail.com...' : 'Send Reset OTP to lucohire@gmail.com'}
          </button>

          {otpNotice && (
            <div style={{ padding: '10px 12px', borderRadius: 9, background: '#F8FAFC', border: '1px solid #CBD5E1', fontSize: 12.5, color: '#1E293B' }}>
              {otpNotice}
            </div>
          )}

          {otpRequested && (
            <form onSubmit={handleResetViaOtp} style={{ display: 'flex', flexDirection: 'column', gap: 10, paddingTop: 6, borderTop: '1px solid #E2E8F0' }}>
              <div>
                <label className="admin-field-label">6-Digit OTP from lucohire@gmail.com</label>
                <input className="admin-field-input" value={otpCode} onChange={(e) => setOtpCode(e.target.value)} placeholder="Enter 6-digit OTP" required />
              </div>
              <div>
                <label className="admin-field-label">New Password</label>
                <input type="password" className="admin-field-input" value={otpNewPass} onChange={(e) => setOtpNewPass(e.target.value)} placeholder="Minimum 6 characters" required />
              </div>
              <button
                type="submit"
                style={{
                  padding: '11px', borderRadius: 10, border: 'none', background: '#16A34A', color: '#fff',
                  fontWeight: 700, fontSize: 13.5, cursor: 'pointer',
                }}
              >
                Verify OTP &amp; Reset Password
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
