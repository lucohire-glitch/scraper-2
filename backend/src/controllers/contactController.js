import { pool } from '../config/db.js';
import { AdminModel } from '../models/adminModel.js';

export const CONTACT_TOPICS = ['General', 'Account', 'Payment / Plan', 'Feedback', 'Report a problem', 'Partnership'];

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// ---- very small in-memory rate limiter (per client IP) ----
const hits = new Map(); // ip -> number[] (timestamps)
const WINDOW_MS = 60 * 60 * 1000; // 1 hour
const MAX_PER_WINDOW = 5;
const MIN_GAP_MS = 10 * 1000; // 10 seconds between messages

/** Behind nginx the real client IP is the LAST entry nginx appended to X-Forwarded-For */
const clientIp = (req) => {
  const xff = String(req.headers['x-forwarded-for'] || '');
  const last = xff.split(',').map((s) => s.trim()).filter(Boolean).pop();
  return last || req.ip || 'unknown';
};

const rateLimited = (ip) => {
  const now = Date.now();
  const list = (hits.get(ip) || []).filter((t) => now - t < WINDOW_MS);
  if (list.length >= MAX_PER_WINDOW) return 'Too many messages. Please try again later.';
  if (list.length && now - list[list.length - 1] < MIN_GAP_MS) return 'Please wait a few seconds before sending another message.';
  list.push(now);
  hits.set(ip, list);
  return null;
};

// periodic cleanup so the map cannot grow forever
setInterval(() => {
  const now = Date.now();
  for (const [ip, list] of hits) {
    const fresh = list.filter((t) => now - t < WINDOW_MS);
    if (fresh.length) hits.set(ip, fresh); else hits.delete(ip);
  }
}, 15 * 60 * 1000).unref();

// ---- contact info (shown on the Contact Us page, editable by admin) ----
const DEFAULT_INFO = {
  email: 'support@lucohire.com',
  phone: '+91 98765 43210',
  whatsapp: '+91 98765 43210',
  address: 'Sector 62, Noida, Uttar Pradesh 201301, India',
  hours: 'Mon – Sat, 10:00 AM – 7:00 PM (IST)',
  map_query: 'Sector 62, Noida, Uttar Pradesh, India',
};

const cleanStr = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);

const normaliseInfo = (raw) => {
  const r = raw && typeof raw === 'object' ? raw : {};
  return {
    email: cleanStr(r.email || DEFAULT_INFO.email, 120),
    phone: cleanStr(r.phone || DEFAULT_INFO.phone, 40),
    whatsapp: cleanStr(r.whatsapp || DEFAULT_INFO.whatsapp, 40),
    address: cleanStr(r.address || DEFAULT_INFO.address, 300),
    hours: cleanStr(r.hours || DEFAULT_INFO.hours, 120),
    map_query: cleanStr(r.map_query || DEFAULT_INFO.map_query, 400),
  };
};

/** Public: contact details + map location for the Contact Us page */
export const getContactInfo = async (_req, res) => {
  const raw = await AdminModel.getSetting('contact_info', DEFAULT_INFO);
  res.json({ success: true, info: normaliseInfo(raw), topics: CONTACT_TOPICS });
};

/** Admin: update contact details / map */
export const updateContactInfo = async (req, res) => {
  const info = normaliseInfo(req.body || {});
  if (info.email && !EMAIL_RE.test(info.email)) {
    return res.status(400).json({ success: false, error: 'Please enter a valid contact email.' });
  }
  // Map: either a place / address text, or a Google Maps "embed" link
  if (/^https?:\/\//i.test(info.map_query) && !/^https:\/\/www\.google\.com\/maps\/embed\?/i.test(info.map_query)) {
    return res.status(400).json({ success: false, error: 'For the map, enter an address/place name, or the src link from Google Maps → Share → Embed a map.' });
  }
  await AdminModel.setSetting('contact_info', info);
  res.json({ success: true, info, message: 'Contact page details saved.' });
};

/** Public: contact form submit */
export const submitContactMessage = async (req, res) => {
  const b = req.body || {};

  // Honeypot: real users never see/fill this field. Pretend success so bots learn nothing.
  if (String(b.website || '').trim()) return res.json({ success: true, message: 'Thanks! We will get back to you soon.' });

  const name = cleanStr(b.name, 80);
  const email = cleanStr(b.email, 120).toLowerCase();
  const mobileDigits = String(b.mobile || '').replace(/\D/g, '');
  const topic = CONTACT_TOPICS.includes(b.topic) ? b.topic : 'General';
  const message = String(b.message ?? '').replace(/\r\n/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim();

  if (name.length < 2) return res.status(400).json({ success: false, error: 'Please enter your name.' });
  if (!EMAIL_RE.test(email)) return res.status(400).json({ success: false, error: 'Please enter a valid email address.' });
  if (mobileDigits && (mobileDigits.length < 7 || mobileDigits.length > 15)) {
    return res.status(400).json({ success: false, error: 'Please enter a valid phone number or leave it empty.' });
  }
  if (message.length < 10) return res.status(400).json({ success: false, error: 'Please write a few more words (at least 10 characters).' });
  if (message.length > 2000) return res.status(400).json({ success: false, error: 'Message is too long (max 2000 characters).' });

  const ip = clientIp(req);
  const limited = rateLimited(ip);
  if (limited) return res.status(429).json({ success: false, error: limited });

  await pool.query(
    `INSERT INTO contact_messages (name, email, mobile, topic, message, ip) VALUES ($1, $2, $3, $4, $5, $6)`,
    [name, email, mobileDigits || null, topic, message, ip]
  );
  res.status(201).json({ success: true, message: 'Thanks! Your message has been sent. We will get back to you soon.' });
};

/** Admin: inbox */
export const listContactMessages = async (_req, res) => {
  const { rows } = await pool.query(
    `SELECT id, name, email, mobile, topic, message, is_read, created_at
     FROM contact_messages ORDER BY created_at DESC LIMIT 500`
  );
  res.json({ success: true, messages: rows, unread: rows.filter((m) => !m.is_read).length });
};

export const markContactMessage = async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return res.status(400).json({ success: false, error: 'Invalid id.' });
  const isRead = req.body?.is_read !== false;
  await pool.query('UPDATE contact_messages SET is_read = $1 WHERE id = $2', [isRead, id]);
  res.json({ success: true });
};

export const deleteContactMessage = async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return res.status(400).json({ success: false, error: 'Invalid id.' });
  await pool.query('DELETE FROM contact_messages WHERE id = $1', [id]);
  res.json({ success: true });
};
