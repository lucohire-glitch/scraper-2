import React, { useEffect, useState } from 'react';
import { Mail, Save, Trash2, CheckCircle2, AlertTriangle, MapPin, Inbox } from 'lucide-react';
import {
  fetchContactInfo, adminSaveContactInfo, adminFetchContactMessages, adminMarkContactMessage, adminDeleteContactMessage,
  ContactInfo, ContactMessage,
} from '../api';
import { buildMapUrls } from './ContactSection';

const EMPTY: ContactInfo = { email: '', phone: '', whatsapp: '', address: '', hours: '', map_query: '' };

const input: React.CSSProperties = {
  width: '100%', boxSizing: 'border-box', border: '1.4px solid #E6E3F7', borderRadius: 11, background: '#FBFAFE',
  padding: '11px 13px', fontSize: 14.5, color: '#181B24', outline: 'none', fontFamily: "'Inter', sans-serif",
};
const lbl: React.CSSProperties = { display: 'block', fontSize: 12.5, fontWeight: 600, color: '#181B24', marginBottom: 6 };
const panel: React.CSSProperties = { background: '#fff', border: '1px solid #E6E3F7', borderRadius: 14, padding: 18, marginBottom: 16 };

/** Admin → Contact Page: edit the details + map shown on the Contact Us page, and read the messages sent from its form */
export default function AdminContactManager() {
  const [info, setInfo] = useState<ContactInfo>(EMPTY);
  const [previewQuery, setPreviewQuery] = useState('');
  const [messages, setMessages] = useState<ContactMessage[]>([]);
  const [openId, setOpenId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

  const flash = (type: 'ok' | 'error', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 4000);
  };

  const loadMessages = async () => {
    try { setMessages(await adminFetchContactMessages()); } catch (e: any) { flash('error', e.message || 'Could not load messages'); }
  };

  useEffect(() => {
    fetchContactInfo().then((r) => { if (r) { setInfo(r.info); setPreviewQuery(r.info.map_query); } });
    loadMessages();
  }, []);

  const set = (k: keyof ContactInfo) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setInfo((p) => ({ ...p, [k]: e.target.value }));

  const save = async () => {
    setSaving(true);
    try {
      const saved = await adminSaveContactInfo(info);
      setInfo(saved);
      setPreviewQuery(saved.map_query);
      flash('ok', 'Saved. The Contact Us page is updated.');
    } catch (e: any) {
      flash('error', e.message || 'Could not save');
    } finally {
      setSaving(false);
    }
  };

  const toggleRead = async (m: ContactMessage, isRead: boolean) => {
    try {
      await adminMarkContactMessage(m.id, isRead);
      setMessages((prev) => prev.map((x) => (x.id === m.id ? { ...x, is_read: isRead } : x)));
    } catch (e: any) { flash('error', e.message); }
  };

  const remove = async (m: ContactMessage) => {
    if (!window.confirm(`Delete the message from ${m.name}?`)) return;
    try {
      await adminDeleteContactMessage(m.id);
      setMessages((prev) => prev.filter((x) => x.id !== m.id));
    } catch (e: any) { flash('error', e.message); }
  };

  const unread = messages.filter((m) => !m.is_read).length;
  const map = buildMapUrls(previewQuery);

  return (
    <div className="admin-plans-container">
      <div className="admin-plans-top-card">
        <div className="admin-plans-header-left">
          <div className="admin-panel-badge" style={{ color: 'var(--violet-700)', background: 'var(--lavender-50)' }}>
            <Mail size={12} /> Website Content
          </div>
          <h2>Contact Page</h2>
          <p>Set the contact details and Google Map shown on the Contact Us page, and read the messages people send from its form.</p>
        </div>
      </div>

      {notice && (
        <div role="status" style={{ margin: '0 0 14px', padding: '11px 14px', borderRadius: 11, fontSize: 13.5, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 8, background: notice.type === 'ok' ? '#EAFBF1' : '#FDECEA', color: notice.type === 'ok' ? '#16A34A' : '#B3492F' }}>
          {notice.type === 'ok' ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />} {notice.text}
        </div>
      )}

      {/* Details + map */}
      <div style={panel}>
        <h3 style={{ margin: '0 0 14px', fontSize: 16, display: 'flex', alignItems: 'center', gap: 8 }}><MapPin size={16} /> Contact details &amp; map</h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))', gap: 14 }}>
          <div><label style={lbl} htmlFor="ci-email">Contact email</label><input id="ci-email" style={input} value={info.email} onChange={set('email')} placeholder="support@yourdomain.com" /></div>
          <div><label style={lbl} htmlFor="ci-phone">Phone</label><input id="ci-phone" style={input} value={info.phone} onChange={set('phone')} placeholder="+91 98765 43210" /></div>
          <div><label style={lbl} htmlFor="ci-wa">WhatsApp number</label><input id="ci-wa" style={input} value={info.whatsapp} onChange={set('whatsapp')} placeholder="+91 98765 43210" /></div>
          <div><label style={lbl} htmlFor="ci-hours">Working hours</label><input id="ci-hours" style={input} value={info.hours} onChange={set('hours')} placeholder="Mon – Sat, 10:00 AM – 7:00 PM" /></div>
        </div>
        <div style={{ marginTop: 14 }}>
          <label style={lbl} htmlFor="ci-address">Office address</label>
          <textarea id="ci-address" rows={3} style={{ ...input, resize: 'vertical' }} value={info.address} onChange={set('address')} placeholder={'Building, Street\nCity, State, PIN'} />
        </div>
        <div style={{ marginTop: 14 }}>
          <label style={lbl} htmlFor="ci-map">Google Map location</label>
          <input id="ci-map" style={input} value={info.map_query} onChange={set('map_query')} placeholder="e.g. Sector 62, Noida, Uttar Pradesh  (or paste the Google Maps embed link)" />
          <p style={{ margin: '6px 0 0', fontSize: 12.5, color: '#767B8A', lineHeight: 1.55 }}>
            Type your exact address / place name, or open Google Maps → Share → <b>Embed a map</b> and paste the <code>src</code> link. Leave empty to hide the map.
          </p>
        </div>

        {map && (
          <div style={{ marginTop: 14, position: 'relative', width: '100%', height: 260, borderRadius: 12, overflow: 'hidden', background: '#EFEDF8' }}>
            <iframe title="Map preview" src={map.embed} loading="lazy" referrerPolicy="no-referrer-when-downgrade" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', border: 0 }} />
          </div>
        )}

        <div style={{ marginTop: 16, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={save}
            disabled={saving}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 7, border: 'none', borderRadius: 11, padding: '11px 18px', fontWeight: 700, fontSize: 14, color: '#fff', cursor: saving ? 'progress' : 'pointer', background: 'linear-gradient(135deg, #1B4FE0 0%, #5B21D6 100%)' }}
          >
            <Save size={15} /> {saving ? 'Saving…' : 'Save & publish'}
          </button>
          <button type="button" onClick={() => setPreviewQuery(info.map_query)} style={{ border: '1.4px solid #E6E3F7', borderRadius: 11, padding: '10px 16px', fontWeight: 600, fontSize: 14, background: '#fff', cursor: 'pointer' }}>
            Preview map
          </button>
        </div>
      </div>

      {/* Inbox */}
      <div style={panel}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
          <h3 style={{ margin: 0, fontSize: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Inbox size={16} /> Messages {unread > 0 && <span style={{ background: '#5B21D6', color: '#fff', fontSize: 11, fontWeight: 700, borderRadius: 999, padding: '2px 8px' }}>{unread} new</span>}
          </h3>
          <button type="button" onClick={loadMessages} style={{ border: '1.4px solid #E6E3F7', borderRadius: 10, padding: '7px 12px', fontWeight: 600, fontSize: 13, background: '#fff', cursor: 'pointer' }}>Refresh</button>
        </div>

        {messages.length === 0 ? (
          <p style={{ color: '#767B8A', margin: 0, fontSize: 14 }}>No messages yet.</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {messages.map((m) => {
              const open = openId === m.id;
              return (
                <div key={m.id} style={{ border: '1px solid #E6E3F7', borderRadius: 12, background: m.is_read ? '#fff' : '#F7F6FF', overflow: 'hidden' }}>
                  <button
                    type="button"
                    onClick={() => { setOpenId(open ? null : m.id); if (!open && !m.is_read) toggleRead(m, true); }}
                    style={{ width: '100%', textAlign: 'left', border: 'none', background: 'transparent', padding: '12px 14px', cursor: 'pointer', display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'center', fontFamily: "'Inter', sans-serif" }}
                  >
                    <span style={{ minWidth: 0 }}>
                      <span style={{ fontWeight: m.is_read ? 600 : 800, fontSize: 14, color: '#181B24' }}>{m.name}</span>
                      <span style={{ marginLeft: 8, fontSize: 11.5, fontWeight: 700, background: '#F0EDFC', color: '#5B21D6', borderRadius: 999, padding: '2px 8px' }}>{m.topic}</span>
                      <span style={{ display: 'block', fontSize: 13, color: '#767B8A', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.message}</span>
                    </span>
                    <span style={{ fontSize: 12, color: '#9AA0AE', flexShrink: 0 }}>{new Date(m.created_at).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
                  </button>
                  {open && (
                    <div style={{ padding: '0 14px 14px', fontSize: 14, color: '#3A3F4E' }}>
                      <p style={{ whiteSpace: 'pre-wrap', margin: '0 0 12px', lineHeight: 1.6, overflowWrap: 'anywhere' }}>{m.message}</p>
                      <div style={{ fontSize: 13, color: '#767B8A', marginBottom: 12 }}>
                        <a href={`mailto:${m.email}`} style={{ color: '#4A3AE0', fontWeight: 600 }}>{m.email}</a>
                        {m.mobile && <> · <a href={`tel:${m.mobile}`} style={{ color: '#4A3AE0', fontWeight: 600 }}>{m.mobile}</a></>}
                      </div>
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        <a href={`mailto:${m.email}?subject=${encodeURIComponent('Re: your message to LucoHire')}`} style={{ border: 'none', borderRadius: 10, padding: '8px 14px', fontWeight: 700, fontSize: 13, background: '#5B21D6', color: '#fff', textDecoration: 'none' }}>Reply by email</a>
                        <button type="button" onClick={() => toggleRead(m, !m.is_read)} style={{ border: '1.4px solid #E6E3F7', borderRadius: 10, padding: '7px 12px', fontWeight: 600, fontSize: 13, background: '#fff', cursor: 'pointer' }}>{m.is_read ? 'Mark unread' : 'Mark read'}</button>
                        <button type="button" onClick={() => remove(m)} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, border: '1.4px solid #F3C7BE', borderRadius: 10, padding: '7px 12px', fontWeight: 600, fontSize: 13, background: '#fff', color: '#B3492F', cursor: 'pointer' }}><Trash2 size={13} /> Delete</button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
