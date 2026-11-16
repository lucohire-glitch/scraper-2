import React, { useEffect, useState } from 'react';
import { fetchContactInfo, submitContactForm, ContactInfo } from '../api';

const FALLBACK_TOPICS = ['General', 'Account', 'Payment / Plan', 'Feedback', 'Report a problem', 'Partnership'];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Only Google's own embed host is allowed in the iframe. Anything else is treated as a place / address text. */
export function buildMapUrls(mapQuery: string): { embed: string; open: string } | null {
  const q = (mapQuery || '').trim();
  if (!q) return null;
  if (/^https:\/\/www\.google\.com\/maps\/embed\?/i.test(q)) {
    return { embed: q, open: 'https://www.google.com/maps' };
  }
  const enc = encodeURIComponent(q);
  return {
    embed: `https://www.google.com/maps?q=${enc}&output=embed`,
    open: `https://www.google.com/maps/search/?api=1&query=${enc}`,
  };
}

const field: React.CSSProperties = {
  width: '100%', boxSizing: 'border-box', border: '1.4px solid #E6E3F7', borderRadius: 11, background: '#FBFAFE',
  padding: '12px 14px', fontSize: 15, color: '#181B24', outline: 'none', fontFamily: "'Inter', sans-serif",
};
const label: React.CSSProperties = { display: 'block', fontSize: 12.5, fontWeight: 600, color: '#181B24', marginBottom: 6 };
const card: React.CSSProperties = {
  background: '#fff', border: '1px solid #E6E3F7', borderRadius: 18, boxShadow: '0 12px 40px rgba(28, 23, 51, 0.06)',
  padding: 'clamp(18px, 4vw, 32px)', boxSizing: 'border-box',
};

export default function ContactSection() {
  const [info, setInfo] = useState<ContactInfo | null>(null);
  const [topics, setTopics] = useState<string[]>(FALLBACK_TOPICS);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [mobile, setMobile] = useState('');
  const [topic, setTopic] = useState(FALLBACK_TOPICS[0]);
  const [message, setMessage] = useState('');
  const [website, setWebsite] = useState(''); // honeypot (hidden from real users)
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [sending, setSending] = useState(false);
  const [serverError, setServerError] = useState('');
  const [sentMsg, setSentMsg] = useState('');

  useEffect(() => {
    fetchContactInfo().then((r) => {
      if (!r) return;
      setInfo(r.info);
      if (r.topics?.length) { setTopics(r.topics); setTopic(r.topics[0]); }
    });
  }, []);

  const validate = () => {
    const e: Record<string, string> = {};
    if (name.trim().length < 2) e.name = 'Please enter your name.';
    if (!EMAIL_RE.test(email.trim())) e.email = 'Please enter a valid email address.';
    const digits = mobile.replace(/\D/g, '');
    if (digits && (digits.length < 7 || digits.length > 15)) e.mobile = 'Enter a valid phone number or leave it empty.';
    if (message.trim().length < 10) e.message = 'Please write a few more words (at least 10 characters).';
    if (message.length > 2000) e.message = 'Message is too long (max 2000 characters).';
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const onSubmit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setServerError('');
    if (!validate()) return;
    setSending(true);
    try {
      const msg = await submitContactForm({ name: name.trim(), email: email.trim(), mobile: mobile.trim(), topic, message: message.trim(), website });
      setSentMsg(msg);
      setName(''); setEmail(''); setMobile(''); setMessage(''); setTopic(topics[0]);
    } catch (err: any) {
      setServerError(err.message || 'Could not send your message. Please try again.');
    } finally {
      setSending(false);
    }
  };

  const map = buildMapUrls(info?.map_query || '');
  const waDigits = (info?.whatsapp || '').replace(/\D/g, '');

  const infoRows: { icon: string; title: string; value: React.ReactNode }[] = [];
  if (info?.email) infoRows.push({ icon: '✉️', title: 'Email', value: <a href={`mailto:${info.email}`} style={{ color: '#4A3AE0', fontWeight: 600, wordBreak: 'break-all' }}>{info.email}</a> });
  if (info?.phone) infoRows.push({ icon: '📞', title: 'Phone', value: <a href={`tel:${info.phone.replace(/[^\d+]/g, '')}`} style={{ color: '#4A3AE0', fontWeight: 600 }}>{info.phone}</a> });
  if (waDigits) infoRows.push({ icon: '💬', title: 'WhatsApp', value: <a href={`https://wa.me/${waDigits}`} target="_blank" rel="noopener noreferrer" style={{ color: '#4A3AE0', fontWeight: 600 }}>{info?.whatsapp}</a> });
  if (info?.address) infoRows.push({ icon: '📍', title: 'Address', value: <span style={{ whiteSpace: 'pre-line' }}>{info.address}</span> });
  if (info?.hours) infoRows.push({ icon: '🕘', title: 'Working hours', value: info.hours });

  const errText = (k: string) => errors[k] ? <p role="alert" style={{ margin: '5px 0 0', fontSize: 12, color: '#B3492F' }}>{errors[k]}</p> : null;
  const border = (k: string): React.CSSProperties => ({ ...field, borderColor: errors[k] ? '#B3492F' : '#E6E3F7' });

  return (
    <section aria-label="Contact form and location" style={{ marginTop: 28, display: 'flex', flexDirection: 'column', gap: 24 }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))', gap: 20, alignItems: 'start' }}>
        {/* Details */}
        {infoRows.length > 0 && (
          <div style={card}>
            <h2 style={{ margin: '0 0 16px', fontSize: 20, color: '#181B24', fontFamily: "'Fraunces', serif" }}>Get in touch</h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {infoRows.map((r) => (
                <div key={r.title} style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                  <span aria-hidden="true" style={{ width: 38, height: 38, borderRadius: 10, background: '#F0EDFC', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 17, flexShrink: 0 }}>{r.icon}</span>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 12, fontWeight: 700, color: '#75708F', letterSpacing: '0.04em', textTransform: 'uppercase' }}>{r.title}</div>
                    <div style={{ fontSize: 15, color: '#3A3F4E', lineHeight: 1.5, overflowWrap: 'anywhere' }}>{r.value}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Form */}
        <div style={{ ...card, gridColumn: infoRows.length > 0 ? undefined : '1 / -1' }}>
          <h2 style={{ margin: '0 0 4px', fontSize: 20, color: '#181B24', fontFamily: "'Fraunces', serif" }}>Send us a message</h2>
          <p style={{ margin: '0 0 18px', fontSize: 13.5, color: '#75708F' }}>We usually reply within one working day.</p>

          {sentMsg ? (
            <div role="status" style={{ background: '#EAFBF1', color: '#15803D', borderRadius: 12, padding: '18px 16px' }}>
              <div style={{ fontWeight: 700, fontSize: 16, marginBottom: 4 }}>✓ Message sent</div>
              <div style={{ fontSize: 14 }}>{sentMsg}</div>
              <button
                type="button"
                onClick={() => setSentMsg('')}
                style={{ marginTop: 14, border: '1.4px solid #15803D', background: 'transparent', color: '#15803D', borderRadius: 10, padding: '8px 14px', fontWeight: 600, cursor: 'pointer' }}
              >
                Send another message
              </button>
            </div>
          ) : (
            <form onSubmit={onSubmit} noValidate style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {/* Honeypot: hidden from people, bots tend to fill it */}
              <div aria-hidden="true" style={{ position: 'absolute', left: '-10000px', width: 1, height: 1, overflow: 'hidden' }}>
                <label>Website<input type="text" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} /></label>
              </div>

              <div>
                <label htmlFor="cf-name" style={label}>Full name *</label>
                <input id="cf-name" style={border('name')} value={name} maxLength={80} autoComplete="name" onChange={(e) => setName(e.target.value)} placeholder="e.g. Rahul Kumar" />
                {errText('name')}
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: 14 }}>
                <div>
                  <label htmlFor="cf-email" style={label}>Email *</label>
                  <input id="cf-email" type="email" style={border('email')} value={email} maxLength={120} autoComplete="email" onChange={(e) => setEmail(e.target.value)} placeholder="you@email.com" />
                  {errText('email')}
                </div>
                <div>
                  <label htmlFor="cf-mobile" style={label}>Phone (optional)</label>
                  <input id="cf-mobile" type="tel" style={border('mobile')} value={mobile} maxLength={20} autoComplete="tel" onChange={(e) => setMobile(e.target.value)} placeholder="10-digit mobile number" />
                  {errText('mobile')}
                </div>
              </div>

              <div>
                <label htmlFor="cf-topic" style={label}>Topic</label>
                <select id="cf-topic" style={field} value={topic} onChange={(e) => setTopic(e.target.value)}>
                  {topics.map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>

              <div>
                <label htmlFor="cf-message" style={label}>Message *</label>
                <textarea id="cf-message" rows={5} style={{ ...border('message'), resize: 'vertical', lineHeight: 1.55 }} value={message} maxLength={2000} onChange={(e) => setMessage(e.target.value)} placeholder="How can we help you? For payment queries, include your payment ID." />
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                  <span>{errText('message')}</span>
                  <span style={{ fontSize: 12, color: '#9AA0AE', marginTop: 5 }}>{message.length}/2000</span>
                </div>
              </div>

              {serverError && <p role="alert" style={{ margin: 0, fontSize: 13.5, color: '#B3492F', fontWeight: 600 }}>{serverError}</p>}

              <button
                type="submit"
                disabled={sending}
                style={{
                  border: 'none', borderRadius: 12, padding: '14px 18px', fontSize: 15, fontWeight: 700, color: '#fff',
                  cursor: sending ? 'progress' : 'pointer', background: 'linear-gradient(135deg, #1B4FE0 0%, #5B21D6 100%)',
                  boxShadow: '0 8px 20px rgba(27,79,224,0.22)', opacity: sending ? 0.8 : 1,
                }}
              >
                {sending ? 'Sending…' : 'Send message'}
              </button>
            </form>
          )}
        </div>
      </div>

      {/* Google Map */}
      {map && (
        <div style={{ ...card, padding: 'clamp(12px, 3vw, 20px)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, margin: '4px 6px 14px' }}>
            <h2 style={{ margin: 0, fontSize: 20, color: '#181B24', fontFamily: "'Fraunces', serif" }}>Find us on the map</h2>
            <a href={map.open} target="_blank" rel="noopener noreferrer" style={{ fontSize: 13.5, fontWeight: 600, color: '#4A3AE0', textDecoration: 'none' }}>Open in Google Maps ↗</a>
          </div>
          <div style={{ position: 'relative', width: '100%', borderRadius: 12, overflow: 'hidden', background: '#EFEDF8', height: 'clamp(260px, 50vw, 400px)' }}>
            <iframe
              title="LucoHire location on Google Maps"
              src={map.embed}
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
              allowFullScreen
              style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', border: 0 }}
            />
          </div>
        </div>
      )}
    </section>
  );
}
