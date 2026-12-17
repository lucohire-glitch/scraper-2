import React, { useEffect, useState } from 'react';
import { Save, RotateCcw, Globe, CheckCircle2, AlertTriangle, RefreshCw } from 'lucide-react';
import { getLandingContent, adminSaveLandingContent } from '../api';
import { DEFAULT_LANDING_CONTENT, LandingPageContent, mergeLandingContent } from '../utils/landingContent';

export default function AdminLandingContentManager() {
  const [form, setForm] = useState<LandingPageContent>(DEFAULT_LANDING_CONTENT);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const flash = (type: 'ok' | 'err', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 4000);
  };

  useEffect(() => {
    setLoading(true);
    getLandingContent()
      .then((c) => setForm(mergeLandingContent(c)))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await adminSaveLandingContent(form);
      if (res?.content) setForm(mergeLandingContent(res.content));
      flash('ok', res.message || 'Landing page content saved & published live!');
    } catch (err: any) {
      flash('err', err?.message || 'Could not save landing page content');
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    if (!window.confirm('Restore all Landing Page text & headings back to factory defaults?')) return;
    setSaving(true);
    try {
      await adminSaveLandingContent(DEFAULT_LANDING_CONTENT);
      setForm(DEFAULT_LANDING_CONTENT);
      flash('ok', 'Landing page restored to defaults!');
    } catch (err: any) {
      flash('err', err?.message || 'Reset failed');
    } finally {
      setSaving(false);
    }
  };

  const updateStep = (idx: number, field: 'title' | 'desc' | 'badge', val: string) => {
    setForm((prev) => ({
      ...prev,
      pathSteps: prev.pathSteps.map((s, i) => (i === idx ? { ...s, [field]: val } : s)),
    }));
  };

  const fieldStyle: React.CSSProperties = {
    width: '100%',
    padding: '9px 12px',
    borderRadius: 10,
    border: '1px solid #CBD5E1',
    fontSize: 13.5,
    fontFamily: 'inherit',
    boxSizing: 'border-box',
  };

  const cardStyle: React.CSSProperties = {
    background: '#FFFFFF',
    border: '1px solid #E2E8F0',
    borderRadius: 14,
    padding: 20,
    marginBottom: 16,
  };

  return (
    <div className="admin-plans-container">
      <div className="admin-plans-top-card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12 }}>
        <div className="admin-plans-header-left">
          <div className="admin-panel-badge" style={{ color: '#4A3AE0', background: '#EEF2FF' }}>
            <Globe size={12} />
            Live Website CMS
          </div>
          <h2>Landing Page Content Editor</h2>
          <p>Hero section, How LucoHire Works cards, Job-Ready 5-step path, Pricing headings aur Trust stats bina code change kiye directly yahan se update karein.</p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            onClick={handleReset}
            disabled={saving || loading}
            style={{
              display: 'inline-flex', alignItems: 'center', gap: 6, padding: '9px 14px', borderRadius: 10,
              border: '1px solid #CBD5E1', background: '#FFFFFF', color: '#334155', fontWeight: 600, fontSize: 13, cursor: 'pointer',
            }}
          >
            <RotateCcw size={14} /> Reset Defaults
          </button>
        </div>
      </div>

      {notice && (
        <div
          style={{
            marginBottom: 16,
            padding: '11px 16px',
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

      {loading ? (
        <div style={{ padding: 40, textAlign: 'center', color: '#64748B' }}>
          <RefreshCw size={22} className="animate-spin" style={{ margin: '0 auto 8px' }} />
          Loading Landing Page CMS...
        </div>
      ) : (
        <form onSubmit={handleSave}>
          {/* 1. HERO SECTION */}
          <div style={cardStyle}>
            <h3 style={{ margin: '0 0 12px', fontSize: 16, color: '#0F172A' }}>1. Hero Section</h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: 12 }}>
              <div>
                <label className="admin-field-label">Headline Line 1</label>
                <input style={fieldStyle} value={form.heroTitleLine1} onChange={(e) => setForm({ ...form, heroTitleLine1: e.target.value })} />
              </div>
              <div>
                <label className="admin-field-label">Headline Line 2 Prefix</label>
                <input style={fieldStyle} value={form.heroTitlePrefix} onChange={(e) => setForm({ ...form, heroTitlePrefix: e.target.value })} />
              </div>
              <div>
                <label className="admin-field-label">Headline Accent Word</label>
                <input style={fieldStyle} value={form.heroTitleAccent} onChange={(e) => setForm({ ...form, heroTitleAccent: e.target.value })} />
              </div>
            </div>
            <div style={{ marginTop: 12 }}>
              <label className="admin-field-label">Hero Subtitle</label>
              <textarea rows={2} style={fieldStyle} value={form.heroSubtitle} onChange={(e) => setForm({ ...form, heroSubtitle: e.target.value })} />
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))', gap: 12, marginTop: 12 }}>
              <div>
                <label className="admin-field-label">Primary Hero Button Text</label>
                <input style={fieldStyle} value={form.heroPrimaryCta} onChange={(e) => setForm({ ...form, heroPrimaryCta: e.target.value })} />
              </div>
              <div>
                <label className="admin-field-label">Job Search Placeholder</label>
                <input style={fieldStyle} value={form.heroSearchPlaceholder} onChange={(e) => setForm({ ...form, heroSearchPlaceholder: e.target.value })} />
              </div>
            </div>
          </div>

          {/* 2. HOW LUCOHIRE WORKS */}
          <div style={cardStyle}>
            <h3 style={{ margin: '0 0 12px', fontSize: 16, color: '#0F172A' }}>2. How LucoHire Works Section</h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: 12, marginBottom: 14 }}>
              <div>
                <label className="admin-field-label">Section Eyebrow</label>
                <input style={fieldStyle} value={form.howEyebrow} onChange={(e) => setForm({ ...form, howEyebrow: e.target.value })} />
              </div>
              <div>
                <label className="admin-field-label">Section Title</label>
                <input style={fieldStyle} value={form.howTitle} onChange={(e) => setForm({ ...form, howTitle: e.target.value })} />
              </div>
              <div>
                <label className="admin-field-label">Section Subtitle</label>
                <input style={fieldStyle} value={form.howSubtitle} onChange={(e) => setForm({ ...form, howSubtitle: e.target.value })} />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))', gap: 14 }}>
              {/* Card 1 */}
              <div style={{ background: '#F8FAFC', borderRadius: 12, padding: 14, border: '1px solid #E2E8F0', display: 'flex', flexDirection: 'column', gap: 8 }}>
                <b style={{ fontSize: 13, color: '#4A3AE0' }}>Card 1 — Job Seekers</b>
                <input style={fieldStyle} placeholder="Tag" value={form.seekerTag} onChange={(e) => setForm({ ...form, seekerTag: e.target.value })} />
                <input style={fieldStyle} placeholder="Heading" value={form.seekerTitle} onChange={(e) => setForm({ ...form, seekerTitle: e.target.value })} />
                <textarea rows={2} style={fieldStyle} placeholder="Description" value={form.seekerDesc} onChange={(e) => setForm({ ...form, seekerDesc: e.target.value })} />
                <input style={fieldStyle} placeholder="Point 1" value={form.seekerPoint1} onChange={(e) => setForm({ ...form, seekerPoint1: e.target.value })} />
                <input style={fieldStyle} placeholder="Point 2" value={form.seekerPoint2} onChange={(e) => setForm({ ...form, seekerPoint2: e.target.value })} />
                <input style={fieldStyle} placeholder="Point 3" value={form.seekerPoint3} onChange={(e) => setForm({ ...form, seekerPoint3: e.target.value })} />
              </div>

              {/* Card 2 */}
              <div style={{ background: '#F8FAFC', borderRadius: 12, padding: 14, border: '1px solid #E2E8F0', display: 'flex', flexDirection: 'column', gap: 8 }}>
                <b style={{ fontSize: 13, color: '#4A3AE0' }}>Card 2 — Candidates</b>
                <input style={fieldStyle} placeholder="Tag" value={form.candidateTag} onChange={(e) => setForm({ ...form, candidateTag: e.target.value })} />
                <input style={fieldStyle} placeholder="Heading" value={form.candidateTitle} onChange={(e) => setForm({ ...form, candidateTitle: e.target.value })} />
                <textarea rows={2} style={fieldStyle} placeholder="Description" value={form.candidateDesc} onChange={(e) => setForm({ ...form, candidateDesc: e.target.value })} />
                <input style={fieldStyle} placeholder="Point 1" value={form.candidatePoint1} onChange={(e) => setForm({ ...form, candidatePoint1: e.target.value })} />
                <input style={fieldStyle} placeholder="Point 2" value={form.candidatePoint2} onChange={(e) => setForm({ ...form, candidatePoint2: e.target.value })} />
                <input style={fieldStyle} placeholder="Point 3" value={form.candidatePoint3} onChange={(e) => setForm({ ...form, candidatePoint3: e.target.value })} />
              </div>

              {/* Card 3 */}
              <div style={{ background: '#F8FAFC', borderRadius: 12, padding: 14, border: '1px solid #E2E8F0', display: 'flex', flexDirection: 'column', gap: 8 }}>
                <b style={{ fontSize: 13, color: '#4A3AE0' }}>Card 3 — Recruiters & Employers</b>
                <input style={fieldStyle} placeholder="Tag" value={form.recruiterTag} onChange={(e) => setForm({ ...form, recruiterTag: e.target.value })} />
                <input style={fieldStyle} placeholder="Heading" value={form.recruiterTitle} onChange={(e) => setForm({ ...form, recruiterTitle: e.target.value })} />
                <textarea rows={2} style={fieldStyle} placeholder="Description" value={form.recruiterDesc} onChange={(e) => setForm({ ...form, recruiterDesc: e.target.value })} />
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 100px), 1fr))', gap: 6 }}>
                  <input style={fieldStyle} placeholder="Prefix" value={form.recruiterPoint1Prefix} onChange={(e) => setForm({ ...form, recruiterPoint1Prefix: e.target.value })} />
                  <input style={fieldStyle} placeholder="Green Highlight" value={form.recruiterPoint1Highlight} onChange={(e) => setForm({ ...form, recruiterPoint1Highlight: e.target.value })} />
                  <input style={fieldStyle} placeholder="Suffix" value={form.recruiterPoint1Suffix} onChange={(e) => setForm({ ...form, recruiterPoint1Suffix: e.target.value })} />
                </div>
                <input style={fieldStyle} placeholder="Point 2" value={form.recruiterPoint2} onChange={(e) => setForm({ ...form, recruiterPoint2: e.target.value })} />
                <input style={fieldStyle} placeholder="Point 3" value={form.recruiterPoint3} onChange={(e) => setForm({ ...form, recruiterPoint3: e.target.value })} />
              </div>
            </div>
          </div>

          {/* 3. YOUR PATH TO JOB-READY */}
          <div style={cardStyle}>
            <h3 style={{ margin: '0 0 12px', fontSize: 16, color: '#0F172A' }}>3. Path to Job-Ready (5-Step Flow)</h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: 12, marginBottom: 12 }}>
              <div>
                <label className="admin-field-label">Badge / Eyebrow</label>
                <input style={fieldStyle} value={form.pathEyebrow} onChange={(e) => setForm({ ...form, pathEyebrow: e.target.value })} />
              </div>
              <div>
                <label className="admin-field-label">Section Heading</label>
                <input style={fieldStyle} value={form.pathTitle} onChange={(e) => setForm({ ...form, pathTitle: e.target.value })} />
              </div>
              <div>
                <label className="admin-field-label">Section Lead</label>
                <input style={fieldStyle} value={form.pathSubtitle} onChange={(e) => setForm({ ...form, pathSubtitle: e.target.value })} />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: 10 }}>
              {form.pathSteps.map((step, idx) => (
                <div key={idx} style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: 10, padding: 10, display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <span style={{ fontSize: 11.5, fontWeight: 700, color: '#4A3AE0' }}>Step {idx + 1}</span>
                  <input style={fieldStyle} value={step.title} onChange={(e) => updateStep(idx, 'title', e.target.value)} placeholder="Title" />
                  <textarea rows={2} style={fieldStyle} value={step.desc} onChange={(e) => updateStep(idx, 'desc', e.target.value)} placeholder="Description" />
                  <input style={fieldStyle} value={step.badge || ''} onChange={(e) => updateStep(idx, 'badge', e.target.value)} placeholder="Optional pill badge" />
                </div>
              ))}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: 12, marginTop: 12 }}>
              <div>
                <label className="admin-field-label">Progress Note Example</label>
                <input style={fieldStyle} value={form.pathProgressNote} onChange={(e) => setForm({ ...form, pathProgressNote: e.target.value })} />
              </div>
              <div>
                <label className="admin-field-label">Path CTA Button Text</label>
                <input style={fieldStyle} value={form.pathCta} onChange={(e) => setForm({ ...form, pathCta: e.target.value })} />
              </div>
            </div>
          </div>

          {/* 4. PRICING HEADING & TRUST STATS */}
          <div style={cardStyle}>
            <h3 style={{ margin: '0 0 12px', fontSize: 16, color: '#0F172A' }}>4. Pricing Headings &amp; Trust Section</h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: 12, marginBottom: 14 }}>
              <div>
                <label className="admin-field-label">Pricing Eyebrow</label>
                <input style={fieldStyle} value={form.pricingEyebrow} onChange={(e) => setForm({ ...form, pricingEyebrow: e.target.value })} />
              </div>
              <div>
                <label className="admin-field-label">Pricing Heading</label>
                <input style={fieldStyle} value={form.pricingTitle} onChange={(e) => setForm({ ...form, pricingTitle: e.target.value })} />
              </div>
              <div>
                <label className="admin-field-label">Trust Eyebrow</label>
                <input style={fieldStyle} value={form.trustEyebrow} onChange={(e) => setForm({ ...form, trustEyebrow: e.target.value })} />
              </div>
              <div>
                <label className="admin-field-label">Trust Title</label>
                <input style={fieldStyle} value={form.trustTitle} onChange={(e) => setForm({ ...form, trustTitle: e.target.value })} />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 1fr))', gap: 10 }}>
              <div style={{ background: '#F8FAFC', padding: 10, borderRadius: 10, border: '1px solid #E2E8F0' }}>
                <label className="admin-field-label">Stat 1 Number</label>
                <input style={fieldStyle} value={form.trustStat1Num} onChange={(e) => setForm({ ...form, trustStat1Num: e.target.value })} />
                <label className="admin-field-label" style={{ marginTop: 6 }}>Stat 1 Label</label>
                <input style={fieldStyle} value={form.trustStat1Label} onChange={(e) => setForm({ ...form, trustStat1Label: e.target.value })} />
              </div>
              <div style={{ background: '#F8FAFC', padding: 10, borderRadius: 10, border: '1px solid #E2E8F0' }}>
                <label className="admin-field-label">Stat 2 Number</label>
                <input style={fieldStyle} value={form.trustStat2Num} onChange={(e) => setForm({ ...form, trustStat2Num: e.target.value })} />
                <label className="admin-field-label" style={{ marginTop: 6 }}>Stat 2 Label</label>
                <input style={fieldStyle} value={form.trustStat2Label} onChange={(e) => setForm({ ...form, trustStat2Label: e.target.value })} />
              </div>
              <div style={{ background: '#F8FAFC', padding: 10, borderRadius: 10, border: '1px solid #E2E8F0' }}>
                <label className="admin-field-label">Stat 3 Number</label>
                <input style={fieldStyle} value={form.trustStat3Num} onChange={(e) => setForm({ ...form, trustStat3Num: e.target.value })} />
                <label className="admin-field-label" style={{ marginTop: 6 }}>Stat 3 Label</label>
                <input style={fieldStyle} value={form.trustStat3Label} onChange={(e) => setForm({ ...form, trustStat3Label: e.target.value })} />
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <button
              type="submit"
              disabled={saving}
              style={{
                display: 'inline-flex', alignItems: 'center', gap: 8, padding: '12px 24px', borderRadius: 12,
                border: 'none', background: '#4A3AE0', color: '#FFFFFF', fontWeight: 700, fontSize: 14, cursor: 'pointer',
                boxShadow: '0 8px 20px rgba(74, 58, 224, 0.25)',
              }}
            >
              <Save size={16} />
              {saving ? 'Publishing Changes...' : 'Save & Publish Landing Page'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
