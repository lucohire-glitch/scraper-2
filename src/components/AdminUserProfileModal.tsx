import React, { useEffect, useState } from 'react';
import {
  X,
  User,
  Activity,
  ShieldCheck,
  MessageSquare,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Send,
  Clock,
  FileText,
  ExternalLink,
  RefreshCw,
} from 'lucide-react';
import { adminGetUserProfile, adminVerifyUserDocument, adminSendUserMessage } from '../api';

interface AdminUserProfileModalProps {
  targetUser: { id: number | string; role: 'candidate' | 'recruiter'; name?: string; email?: string } | null;
  onClose: () => void;
  onUserUpdated: (updatedFields: { id: number | string; role: string; verification_status: string; doc_verifications: any }) => void;
}

const DEFAULT_DOC_ITEMS = [
  { key: 'resume_file', label: 'Uploaded Resume / CV Document' },
  { key: 'profile_photo', label: 'Profile Photo / Avatar' },
  { key: 'identity_doc', label: 'Identity / Company Verification Details' },
  { key: 'portfolio_links', label: 'Portfolio / LinkedIn / GitHub Links' },
];

export default function AdminUserProfileModal({ targetUser, onClose, onUserUpdated }: AdminUserProfileModalProps) {
  const [tab, setTab] = useState<'profile' | 'activity' | 'verify' | 'message'>('profile');
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<any>(null);
  const [msgSubject, setMsgSubject] = useState('LucoHire Verification Notice');
  const [msgBody, setMsgBody] = useState('');
  const [flaggedField, setFlaggedField] = useState('');
  const [isObjectionable, setIsObjectionable] = useState(false);
  const [sendingMsg, setSendingMsg] = useState(false);
  const [verifyingKey, setVerifyingKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ text: string; whatsappUrl?: string | null } | null>(null);

  useEffect(() => {
    if (!targetUser) return;
    setTab('profile');
    setFeedback(null);
    setLoading(true);
    adminGetUserProfile(targetUser.role, targetUser.id)
      .then((res) => setData(res))
      .catch((err) => setFeedback({ text: err?.message || 'Failed to load profile details.' }))
      .finally(() => setLoading(false));
  }, [targetUser]);

  if (!targetUser) return null;

  const user = data?.user || targetUser;
  const profile = user?.profile || {};
  const docVerifs = user?.doc_verifications || {};

  const handleVerifyDoc = async (docKey: string, status: 'verified' | 'rejected' | 'objectionable') => {
    setVerifyingKey(docKey);
    try {
      const note = status === 'objectionable' ? 'Flagged by Admin — replacement requested' : status === 'verified' ? 'Verified by Admin' : 'Rejected by Admin';
      const res = await adminVerifyUserDocument(targetUser.role, targetUser.id, { docKey, status, note });
      setData((prev: any) =>
        prev
          ? {
              ...prev,
              user: { ...prev.user, verification_status: res.verification_status, doc_verifications: res.doc_verifications },
            }
          : prev
      );
      onUserUpdated({
        id: targetUser.id,
        role: targetUser.role,
        verification_status: res.verification_status,
        doc_verifications: res.doc_verifications,
      });

      if (status === 'objectionable') {
        const docLabel = DEFAULT_DOC_ITEMS.find((d) => d.key === docKey)?.label || docKey;
        setFlaggedField(docLabel);
        setIsObjectionable(true);
        setMsgSubject(`Action Required: Update Your ${docLabel}`);
        setMsgBody(
          `Your uploaded item (${docLabel}) on LucoHire contains objectionable or unclear content and could not be verified. Kindly upload another valid copy at the earliest.`
        );
        setTab('message');
      } else {
        setFeedback({ text: res.message });
      }
    } catch (err: any) {
      setFeedback({ text: err?.message || 'Verification update failed.' });
    } finally {
      setVerifyingKey(null);
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!msgBody.trim()) return;
    setSendingMsg(true);
    try {
      const res = await adminSendUserMessage(targetUser.role, targetUser.id, {
        subject: msgSubject.trim(),
        message: msgBody.trim(),
        flaggedField: flaggedField || undefined,
        isObjectionable,
        sendEmailFlag: true,
      });
      setData((prev: any) =>
        prev
          ? {
              ...prev,
              admin_messages: [res.savedMessage, ...(prev.admin_messages || [])],
              user: isObjectionable ? { ...prev.user, verification_status: 'objectionable' } : prev.user,
            }
          : prev
      );
      setMsgBody('');
      setIsObjectionable(false);
      setFeedback({ text: res.message, whatsappUrl: res.whatsappUrl });
    } catch (err: any) {
      setFeedback({ text: err?.message || 'Failed to send message.' });
    } finally {
      setSendingMsg(false);
    }
  };

  const renderStatusPill = (st?: string) => {
    const val = (st || 'pending').toLowerCase();
    const map: Record<string, { bg: string; fg: string; label: string }> = {
      verified: { bg: '#DCFCE7', fg: '#15803D', label: 'Verified ✓' },
      objectionable: { bg: '#FEE2E2', fg: '#B91C1C', label: 'Objectionable ⚠' },
      rejected: { bg: '#FEF2F2', fg: '#DC2626', label: 'Rejected ✕' },
      pending: { bg: '#FEF3C7', fg: '#B45309', label: 'Pending Review' },
    };
    const cfg = map[val] || map.pending;
    return (
      <span style={{ fontSize: 11, fontWeight: 700, padding: '3px 9px', borderRadius: 999, background: cfg.bg, color: cfg.fg }}>
        {cfg.label}
      </span>
    );
  };

  return (
    <div className="admin-modal-backdrop" onClick={onClose}>
      <div
        className="admin-modal-card"
        style={{ maxWidth: 820, width: '96%', maxHeight: '90vh', overflow: 'hidden', display: 'flex', flexDirection: 'column', padding: 0, borderRadius: 18 }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div style={{ padding: '18px 22px', borderBottom: '1px solid #E2E8F0', display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: '#F8FAFC' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div style={{ width: 42, height: 42, borderRadius: '50%', background: '#4A3AE0', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: 17 }}>
              {(user.name || 'U')[0].toUpperCase()}
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <h3 style={{ margin: 0, fontSize: 17, color: '#0F172A' }}>{user.name || 'User Profile'}</h3>
                <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 6, background: '#EEF2FF', color: '#4A3AE0', textTransform: 'uppercase' }}>
                  {targetUser.role}
                </span>
                {renderStatusPill(user.verification_status)}
              </div>
              <div style={{ fontSize: 12.5, color: '#64748B', marginTop: 2 }}>
                {user.email} {user.mobile ? `· ${user.mobile}` : ''} {user.city ? `· ${user.city}${user.state ? `, ${user.state}` : ''}` : ''}
              </div>
            </div>
          </div>
          <button type="button" onClick={onClose} style={{ background: '#fff', border: '1px solid #CBD5E1', borderRadius: 8, width: 34, height: 34, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
            <X size={16} />
          </button>
        </div>

        {/* Sub-Tabs */}
        <div style={{ display: 'flex', gap: 6, padding: '10px 22px', borderBottom: '1px solid #E2E8F0', background: '#fff', flexWrap: 'wrap' }}>
          {[
            { id: 'profile', label: 'Profile & Uploads', icon: User },
            { id: 'activity', label: `Live & Activity (${data?.activity_logs?.length || 0})`, icon: Activity },
            { id: 'verify', label: 'View & Verify Docs', icon: ShieldCheck },
            { id: 'message', label: `Send Message (${data?.admin_messages?.length || 0})`, icon: MessageSquare },
          ].map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id as any)}
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: 6, padding: '7px 14px', borderRadius: 9,
                  border: active ? '1.5px solid #4A3AE0' : '1px solid #E2E8F0',
                  background: active ? '#EEF2FF' : '#F8FAFC',
                  color: active ? '#4A3AE0' : '#475569',
                  fontWeight: 700, fontSize: 12.5, cursor: 'pointer',
                }}
              >
                <Icon size={14} />
                {t.label}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div style={{ padding: 22, overflowY: 'auto', flex: 1 }}>
          {feedback && (
            <div style={{ marginBottom: 14, padding: '10px 14px', borderRadius: 10, background: '#EEF2FF', border: '1px solid #C7D2FE', fontSize: 13, color: '#3730A3', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
              <span>{feedback.text}</span>
              {feedback.whatsappUrl && (
                <a href={feedback.whatsappUrl} target="_blank" rel="noopener noreferrer" style={{ background: '#16A34A', color: '#fff', padding: '5px 12px', borderRadius: 8, textDecoration: 'none', fontWeight: 700, fontSize: 12 }}>
                  Send on WhatsApp ↗
                </a>
              )}
            </div>
          )}

          {loading ? (
            <div style={{ textAlign: 'center', padding: 40, color: '#64748B' }}>
              <RefreshCw size={24} className="animate-spin" style={{ margin: '0 auto 8px' }} />
              Loading full candidate dossier...
            </div>
          ) : tab === 'profile' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
                <div style={{ background: '#F8FAFC', padding: 12, borderRadius: 10, border: '1px solid #E2E8F0' }}>
                  <div style={{ fontSize: 11, color: '#64748B', fontWeight: 700 }}>REGISTERED ON</div>
                  <div style={{ fontSize: 13.5, fontWeight: 700, marginTop: 3 }}>{user.created_at ? new Date(user.created_at).toLocaleString('en-IN') : '—'}</div>
                </div>
                <div style={{ background: '#F8FAFC', padding: 12, borderRadius: 10, border: '1px solid #E2E8F0' }}>
                  <div style={{ fontSize: 11, color: '#64748B', fontWeight: 700 }}>LAST LIVE ON SITE</div>
                  <div style={{ fontSize: 13.5, fontWeight: 700, marginTop: 3, color: '#15803D' }}>{user.last_active_at ? new Date(user.last_active_at).toLocaleString('en-IN') : 'Just joined'}</div>
                </div>
                <div style={{ background: '#F8FAFC', padding: 12, borderRadius: 10, border: '1px solid #E2E8F0' }}>
                  <div style={{ fontSize: 11, color: '#64748B', fontWeight: 700 }}>SUBSCRIPTION / CREDITS</div>
                  <div style={{ fontSize: 13.5, fontWeight: 700, marginTop: 3 }}>
                    {user.is_paid ? `Paid (${user.plan || 'Pro'})` : 'Free'} · {user.credits_remaining ?? 0} uses
                  </div>
                </div>
              </div>

              {/* Uploaded / Parsed Details */}
              <div style={{ background: '#fff', border: '1px solid #E2E8F0', borderRadius: 12, padding: 16 }}>
                <h4 style={{ margin: '0 0 10px', fontSize: 14, color: '#0F172A', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <FileText size={15} color="#4A3AE0" /> Submitted Profile &amp; Resume Data
                </h4>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10, fontSize: 13 }}>
                  <div><b>Title / Role:</b> {user.title || user.role_title || profile.title || '—'}</div>
                  <div><b>Company:</b> {user.company || profile.company || '—'}</div>
                  <div><b>Experience:</b> {profile.experience || profile.resume_data?.candidate?.experience_years || '—'}</div>
                  <div><b>Education:</b> {profile.education || '—'}</div>
                  <div><b>Location:</b> {[user.city, user.state].filter(Boolean).join(', ') || '—'}</div>
                  <div><b>Uploaded Resume:</b> {profile.resumeFileName || profile.resume_name || (profile.resume_data ? 'Analyzed on Portal' : 'Not uploaded')}</div>
                </div>
                {profile.about && (
                  <p style={{ margin: '10px 0 0', fontSize: 12.5, color: '#475569', background: '#F8FAFC', padding: 10, borderRadius: 8 }}>
                    {profile.about}
                  </p>
                )}
                {Array.isArray(profile.skills) && profile.skills.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
                    {profile.skills.map((sk: any, idx: number) => (
                      <span key={idx} style={{ background: '#EEF2FF', color: '#4A3AE0', fontSize: 11.5, fontWeight: 600, padding: '3px 9px', borderRadius: 999 }}>
                        {typeof sk === 'string' ? sk : sk?.name || sk?.skill || ''}
                      </span>
                    ))}
                  </div>
                )}
                {(profile.links?.linkedin || profile.links?.github || profile.links?.portfolio) && (
                  <div style={{ display: 'flex', gap: 12, marginTop: 10, fontSize: 12.5 }}>
                    {profile.links?.linkedin && (
                      <a href={profile.links.linkedin} target="_blank" rel="noopener noreferrer" style={{ color: '#4A3AE0', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        LinkedIn <ExternalLink size={12} />
                      </a>
                    )}
                    {profile.links?.github && (
                      <a href={profile.links.github} target="_blank" rel="noopener noreferrer" style={{ color: '#4A3AE0', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        GitHub <ExternalLink size={12} />
                      </a>
                    )}
                    {profile.links?.portfolio && (
                      <a href={profile.links.portfolio} target="_blank" rel="noopener noreferrer" style={{ color: '#4A3AE0', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        Portfolio <ExternalLink size={12} />
                      </a>
                    )}
                  </div>
                )}
              </div>

              {/* Last Analyzed AI Resume Report */}
              {profile.resume_data && (
                <div style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: 12, padding: 14 }}>
                  <b style={{ fontSize: 13 }}>Latest ATS Resume Analysis:</b>{' '}
                  <span style={{ color: '#4A3AE0', fontWeight: 800 }}>{profile.resume_data?.score?.overall || '—'}/100</span>{' '}
                  <span>({profile.resume_data?.score?.tag || 'Evaluated'})</span>
                  {profile.resume_data?.recruiter_scan?.verdict && (
                    <div style={{ fontSize: 12.5, color: '#475569', marginTop: 4 }}>{profile.resume_data.recruiter_scan.verdict}</div>
                  )}
                </div>
              )}
            </div>
          ) : tab === 'activity' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ fontSize: 13, color: '#475569' }}>
                Chronological trace of signups, logins, resume scans, job posts &amp; payments:
              </div>
              {(!data?.activity_logs || data.activity_logs.length === 0) && (!data?.usage_logs || data.usage_logs.length === 0) && (!data?.payments || data.payments.length === 0) ? (
                <div style={{ textAlign: 'center', padding: 30, color: '#64748B', background: '#F8FAFC', borderRadius: 12 }}>
                  No activity events recorded yet for this account (joined {user.created_at ? new Date(user.created_at).toLocaleDateString('en-IN') : 'recently'}).
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {(data?.activity_logs || []).map((ev: any) => (
                    <div key={`act-${ev.id}`} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', borderRadius: 10, border: '1px solid #E2E8F0', background: '#fff' }}>
                      <div>
                        <b style={{ fontSize: 13, color: '#0F172A', textTransform: 'capitalize' }}>{String(ev.event_type).replace(/_/g, ' ')}</b>
                        <div style={{ fontSize: 12, color: '#64748B' }}>{JSON.stringify(ev.details || {})}</div>
                      </div>
                      <span style={{ fontSize: 11.5, color: '#64748B', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        <Clock size={12} /> {new Date(ev.created_at).toLocaleString('en-IN')}
                      </span>
                    </div>
                  ))}
                  {(data?.usage_logs || []).map((ul: any) => (
                    <div key={`use-${ul.id}`} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', borderRadius: 10, border: '1px solid #E2E8F0', background: '#F8FAFC' }}>
                      <div>
                        <b style={{ fontSize: 13, color: '#4A3AE0' }}>Scan Usage: {ul.action_type}</b>
                        <div style={{ fontSize: 12, color: '#64748B' }}>Credits {ul.credits_before} → {ul.credits_after}</div>
                      </div>
                      <span style={{ fontSize: 11.5, color: '#64748B' }}>{new Date(ul.created_at).toLocaleString('en-IN')}</span>
                    </div>
                  ))}
                  {(data?.payments || []).map((p: any) => (
                    <div key={`pay-${p.id}`} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', borderRadius: 10, border: '1px solid #D1FAE5', background: '#ECFDF5' }}>
                      <div>
                        <b style={{ fontSize: 13, color: '#065F46' }}>Payment: {p.plan_name} ({p.status})</b>
                        <div style={{ fontSize: 12, color: '#047857' }}>₹{((p.amount || 0) / 100).toLocaleString('en-IN')} · {p.razorpay_payment_id || p.razorpay_order_id}</div>
                      </div>
                      <span style={{ fontSize: 11.5, color: '#047857' }}>{new Date(p.created_at).toLocaleString('en-IN')}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : tab === 'verify' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ fontSize: 13, color: '#475569' }}>
                Review and verify uploaded documents. Clicking <b>Flag Objectionable</b> immediately opens a pre-filled warning message for the user.
              </div>
              {DEFAULT_DOC_ITEMS.map((doc) => {
                const state = docVerifs[doc.key];
                const isBusy = verifyingKey === doc.key;
                let previewInfo = 'Submitted on profile';
                if (doc.key === 'resume_file') previewInfo = profile.resumeFileName || profile.resume_name || (profile.resume_data ? 'Resume analyzed' : 'No file uploaded');
                if (doc.key === 'profile_photo') previewInfo = profile.avatar || profile.hasPhoto ? 'Photo attached / Avatar URL present' : 'No photo uploaded';
                if (doc.key === 'identity_doc') previewInfo = user.company ? `${user.company} · ${user.email}` : `${user.email} · ${user.mobile || 'No mobile'}`;
                if (doc.key === 'portfolio_links') previewInfo = [profile.links?.linkedin, profile.links?.github, profile.links?.portfolio].filter(Boolean).join(', ') || 'None added';

                return (
                  <div key={doc.key} style={{ border: '1px solid #E2E8F0', borderRadius: 12, padding: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, background: '#fff' }}>
                    <div style={{ flex: 1, minWidth: 220 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <b style={{ fontSize: 13.5, color: '#0F172A' }}>{doc.label}</b>
                        {renderStatusPill(state?.status)}
                      </div>
                      <div style={{ fontSize: 12, color: '#64748B', marginTop: 4 }}>{previewInfo}</div>
                      {state?.note && <div style={{ fontSize: 11.5, color: '#475569', marginTop: 3 }}><i>Note: {state.note}</i></div>}
                    </div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleVerifyDoc(doc.key, 'verified')}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '6px 10px', borderRadius: 8, border: 'none', background: '#DCFCE7', color: '#15803D', fontWeight: 700, fontSize: 12, cursor: 'pointer' }}
                      >
                        <CheckCircle2 size={13} /> Verify
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleVerifyDoc(doc.key, 'objectionable')}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '6px 10px', borderRadius: 8, border: 'none', background: '#FEF3C7', color: '#B45309', fontWeight: 700, fontSize: 12, cursor: 'pointer' }}
                      >
                        <AlertTriangle size={13} /> Flag Objectionable
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleVerifyDoc(doc.key, 'rejected')}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '6px 10px', borderRadius: 8, border: 'none', background: '#FEE2E2', color: '#B91C1C', fontWeight: 700, fontSize: 12, cursor: 'pointer' }}
                      >
                        <XCircle size={13} /> Reject
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <form onSubmit={handleSendMessage} style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: 12, padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    onClick={() => {
                      setIsObjectionable(true);
                      setFlaggedField('Uploaded Document / Profile');
                      setMsgSubject('Action Required: Kindly Upload Another Document');
                      setMsgBody('We noticed an issue/objectionable item in your uploaded document on LucoHire. Kindly upload another clear copy from your dashboard.');
                    }}
                    style={{ fontSize: 11.5, padding: '5px 10px', borderRadius: 999, border: '1px solid #FCA5A5', background: '#FEF2F2', color: '#B91C1C', fontWeight: 700, cursor: 'pointer' }}
                  >
                    + Template: "Kindly upload another one"
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsObjectionable(false);
                      setFlaggedField('');
                      setMsgSubject('LucoHire Verification Complete');
                      setMsgBody('Congratulations! Your LucoHire profile and documents have been verified by our team.');
                    }}
                    style={{ fontSize: 11.5, padding: '5px 10px', borderRadius: 999, border: '1px solid #A7F3D0', background: '#ECFDF5', color: '#047857', fontWeight: 700, cursor: 'pointer' }}
                  >
                    + Template: Verified Welcome
                  </button>
                </div>

                <div>
                  <label className="admin-field-label">Subject</label>
                  <input className="admin-field-input" value={msgSubject} onChange={(e) => setMsgSubject(e.target.value)} required />
                </div>
                <div>
                  <label className="admin-field-label">Message to {user.email || user.mobile}</label>
                  <textarea
                    rows={4}
                    className="admin-form-textarea"
                    value={msgBody}
                    onChange={(e) => setMsgBody(e.target.value)}
                    placeholder="Type message for registered email + in-app user inbox..."
                    required
                  />
                </div>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, fontWeight: 600, color: '#B91C1C' }}>
                  <input type="checkbox" checked={isObjectionable} onChange={(e) => setIsObjectionable(e.target.checked)} />
                  Mark account/document as Objectionable Content
                </label>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                  <button
                    type="submit"
                    disabled={sendingMsg}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '10px 18px', borderRadius: 10, border: 'none', background: '#4A3AE0', color: '#fff', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}
                  >
                    <Send size={14} /> {sendingMsg ? 'Sending...' : 'Send Email & In-App Message'}
                  </button>
                  {user.mobile && (
                    <a
                      href={`https://wa.me/91${String(user.mobile).replace(/\D/g, '').slice(-10)}?text=${encodeURIComponent(msgBody || 'Hello from LucoHire Admin team regarding your profile.')}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '10px 16px', borderRadius: 10, background: '#16A34A', color: '#fff', fontWeight: 700, fontSize: 13, textDecoration: 'none' }}
                    >
                      Open WhatsApp ({user.mobile}) ↗
                    </a>
                  )}
                </div>
              </form>

              {(data?.admin_messages || []).length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <b style={{ fontSize: 13 }}>Message History</b>
                  {data.admin_messages.map((m: any) => (
                    <div key={m.id} style={{ padding: 12, borderRadius: 10, border: '1px solid #E2E8F0', background: m.is_objectionable ? '#FEF2F2' : '#fff' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                        <b>{m.subject}</b>
                        <span style={{ color: '#64748B' }}>{new Date(m.created_at).toLocaleString('en-IN')}</span>
                      </div>
                      <p style={{ margin: '6px 0 4px', fontSize: 13, color: '#334155' }}>{m.message}</p>
                      <div style={{ fontSize: 11, color: '#64748B' }}>
                        Email Delivered: {m.email_delivered ? 'Yes ✓' : 'Stored in In-App Inbox'} {m.flagged_field ? `· Flagged: ${m.flagged_field}` : ''}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
