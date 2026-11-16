import React, { useEffect, useState } from 'react';
import { fetchContactInfo, submitContactForm, ContactInfo } from '../api';
import './ContactSection.css';

const FALLBACK_TOPICS = ['General', 'Account', 'Payment / Plan', 'Feedback', 'Report a problem', 'Partnership'];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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

export default function ContactSection({ middle }: { middle?: React.ReactNode }) {
  const [info, setInfo] = useState<ContactInfo | null>(null);
  const [topics, setTopics] = useState<string[]>(FALLBACK_TOPICS);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [mobile, setMobile] = useState('');
  const [topic, setTopic] = useState(FALLBACK_TOPICS[0]);
  const [message, setMessage] = useState('');
  const [website, setWebsite] = useState(''); // honeypot
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [sending, setSending] = useState(false);
  const [serverError, setServerError] = useState('');
  const [sentMsg, setSentMsg] = useState('');

  useEffect(() => {
    fetchContactInfo().then((r) => {
      if (!r) return;
      setInfo(r.info);
      if (r.topics?.length) {
        setTopics(r.topics);
        setTopic(r.topics[0]);
      }
    });
  }, []);

  const validate = () => {
    const e: Record<string, string> = {};
    if (name.trim().length < 2) e.name = 'Please enter your name.';
    if (!EMAIL_RE.test(email.trim())) e.email = 'Please enter a valid email address.';
    const digits = mobile.replace(/\D/g, '');
    if (digits && (digits.length < 7 || digits.length > 15)) {
      e.mobile = 'Enter a valid phone number or leave it empty.';
    }
    if (message.trim().length < 10) {
      e.message = 'Please write at least 10 characters.';
    }
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const onSubmit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setServerError('');
    if (!validate()) return;
    setSending(true);
    try {
      const msg = await submitContactForm({
        name: name.trim(),
        email: email.trim(),
        mobile: mobile.trim(),
        topic,
        message: message.trim(),
        website,
      });
      setSentMsg(msg);
      setName('');
      setEmail('');
      setMobile('');
      setMessage('');
      setTopic(topics[0]);
      setErrors({});
    } catch (err: any) {
      setServerError(err.message || 'Could not send your message. Please try again.');
    } finally {
      setSending(false);
    }
  };

  const mapQuery = info?.map_query || 'Sector 62, Noida, Uttar Pradesh, India';
  const map = buildMapUrls(mapQuery);

  // Fallback defaults so the contact panel always looks rich and complete
  const contactEmail = info?.email || 'support@lucohire.com';
  const contactPhone = info?.phone || '+91 98765 43210';
  const contactWhatsapp = info?.whatsapp || '+91 98765 43210';
  const contactAddress = info?.address || 'Sector 62, Noida, Uttar Pradesh 201301, India';
  const contactHours = info?.hours || 'Mon – Sat, 10:00 AM – 7:00 PM (IST)';
  const waDigits = contactWhatsapp.replace(/\D/g, '');

  const rows: { icon: string; label: string; value: React.ReactNode }[] = [
    {
      icon: '✉️',
      label: 'Email Support',
      value: <a href={`mailto:${contactEmail}`}>{contactEmail}</a>,
    },
    {
      icon: '💬',
      label: 'WhatsApp Chat',
      value: (
        <a href={`https://wa.me/${waDigits}`} target="_blank" rel="noopener noreferrer">
          {contactWhatsapp}
        </a>
      ),
    },
    {
      icon: '📞',
      label: 'Phone Support',
      value: <a href={`tel:${contactPhone.replace(/[^\d+]/g, '')}`}>{contactPhone}</a>,
    },
    {
      icon: '📍',
      label: 'Office Location',
      value: <span>{contactAddress}</span>,
    },
    {
      icon: '🕘',
      label: 'Working Hours',
      value: contactHours,
    },
  ];

  const cls = (k: string) => `cs-input${errors[k] ? ' cs-err' : ''}`;

  return (
    <div className="cs-wrap">
      {/* Split Card: Info on Left + Form on Right */}
      <section className="cs-split" aria-label="Contact us">
        {/* Info panel */}
        <aside className="cs-info">
          <div className="cs-info-head">
            <span className="cs-info-pill">💬 Support & Help</span>
            <h2>Let&apos;s talk</h2>
            <p className="cs-sub">
              Have questions about your account, payment plans, or job postings? We&apos;re here to help you anytime.
            </p>
          </div>

          <div className="cs-rows">
            {rows.map((r) => (
              <div className="cs-card-row" key={r.label}>
                <span className="cs-ico-wrap" aria-hidden="true">
                  {r.icon}
                </span>
                <div style={{ minWidth: 0 }}>
                  <div className="cs-k">{r.label}</div>
                  <div className="cs-v">{r.value}</div>
                </div>
              </div>
            ))}
          </div>

          <div className="cs-info-footer">
            <span className="cs-dot" aria-hidden="true" />
            <span>Average response time: <strong>under 24 hours</strong></span>
          </div>
        </aside>

        {/* Form side */}
        <div className="cs-form-side">
          <h2>Send us a message</h2>
          <p className="cs-lead">Fill in the form below and our team will get back to you shortly.</p>

          {sentMsg ? (
            <div role="status" className="cs-success">
              <span className="cs-tick" aria-hidden="true">✓</span>
              <strong>Thank You! Message Received</strong>
              <p style={{ margin: '6px 0 0', fontSize: 14 }}>{sentMsg}</p>
              <button type="button" onClick={() => setSentMsg('')}>
                Send another message
              </button>
            </div>
          ) : (
            <form className="cs-form" onSubmit={onSubmit} noValidate>
              {/* Honeypot for bots */}
              <div aria-hidden="true" style={{ position: 'absolute', left: '-10000px', width: 1, height: 1, overflow: 'hidden' }}>
                <label>
                  Website
                  <input
                    type="text"
                    tabIndex={-1}
                    autoComplete="off"
                    value={website}
                    onChange={(e) => setWebsite(e.target.value)}
                  />
                </label>
              </div>

              <div className="cs-grid2">
                <div className="cs-field">
                  <label htmlFor="cf-name">
                    Full name <span className="cs-req">*</span>
                  </label>
                  <input
                    id="cf-name"
                    className={cls('name')}
                    value={name}
                    maxLength={80}
                    autoComplete="name"
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Rahul Kumar"
                  />
                  <div className="cs-field-meta">
                    {errors.name && <p role="alert" className="cs-errmsg">{errors.name}</p>}
                  </div>
                </div>

                <div className="cs-field">
                  <label htmlFor="cf-email">
                    Email address <span className="cs-req">*</span>
                  </label>
                  <input
                    id="cf-email"
                    type="email"
                    className={cls('email')}
                    value={email}
                    maxLength={120}
                    autoComplete="email"
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@email.com"
                  />
                  <div className="cs-field-meta">
                    {errors.email && <p role="alert" className="cs-errmsg">{errors.email}</p>}
                  </div>
                </div>
              </div>

              <div className="cs-grid2">
                <div className="cs-field">
                  <label htmlFor="cf-mobile">Phone number (optional)</label>
                  <input
                    id="cf-mobile"
                    type="tel"
                    className={cls('mobile')}
                    value={mobile}
                    maxLength={20}
                    autoComplete="tel"
                    onChange={(e) => setMobile(e.target.value)}
                    placeholder="10-digit mobile number"
                  />
                  <div className="cs-field-meta">
                    {errors.mobile && <p role="alert" className="cs-errmsg">{errors.mobile}</p>}
                  </div>
                </div>

                <div className="cs-field">
                  <label htmlFor="cf-topic">Topic</label>
                  <select
                    id="cf-topic"
                    className="cs-input"
                    value={topic}
                    onChange={(e) => setTopic(e.target.value)}
                  >
                    {topics.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="cs-field">
                <label htmlFor="cf-message">
                  Message <span className="cs-req">*</span>
                </label>
                <textarea
                  id="cf-message"
                  rows={4}
                  className={cls('message')}
                  value={message}
                  maxLength={2000}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="How can we help you? For payment queries, please include your payment ID."
                />
                <div className="cs-field-meta">
                  {errors.message ? (
                    <p role="alert" className="cs-errmsg">{errors.message}</p>
                  ) : <span />}
                  <span className="cs-count">{message.length}/2000</span>
                </div>
              </div>

              {serverError && (
                <p role="alert" className="cs-errmsg" style={{ fontSize: 13.5, fontWeight: 600 }}>
                  {serverError}
                </p>
              )}

              <button type="submit" className="cs-submit" disabled={sending}>
                {sending ? 'Sending message…' : 'Send Message →'}
              </button>
              <p className="cs-note">
                🔒 Your details are secure and only used to reply to your inquiry.
              </p>
            </form>
          )}
        </div>
      </section>

      {/* Admin-editable support guide or FAQ text (if provided) */}
      {middle && (
        <section className="cs-guide-card">
          <div className="cs-guide-head">
            <span className="cs-guide-badge">Help & Guidelines</span>
            <h3>Additional Information & FAQ</h3>
          </div>
          {middle}
        </section>
      )}

      {/* Embedded Google Map */}
      {map && (
        <section className="cs-map" aria-label="Our office location">
          <div className="cs-map-head">
            <div className="cs-map-title-wrap">
              <span style={{ fontSize: 20 }}>📍</span>
              <div>
                <h3>Find Us On Google Maps</h3>
                <span className="cs-map-sub">{mapQuery}</span>
              </div>
            </div>
            <a href={map.open} target="_blank" rel="noopener noreferrer">
              Open in Google Maps ↗
            </a>
          </div>
          <div className="cs-map-frame">
            <iframe
              title="LucoHire location on Google Maps"
              src={map.embed}
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
              allowFullScreen
            />
          </div>
        </section>
      )}
    </div>
  );
}
