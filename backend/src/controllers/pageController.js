import { pool } from '../config/db.js';

// Footer / service pages that the admin can edit. Anything else is rejected.
export const PAGE_SLUGS = [
  'career-tips',
  'help-center',
  'resources',
  'about-us',
  'privacy-policy',
  'terms-conditions',
  'contact-us',
  'refund-policy',
];

const MAX_TITLE = 150;
const MAX_CONTENT = 300000;

const validSlug = (slug) => PAGE_SLUGS.includes(String(slug || ''));

/** Public: all admin-customised pages (pages never edited are simply absent -> frontend shows defaults) */
export const listPages = async (_req, res) => {
  const { rows } = await pool.query('SELECT slug, title, content, updated_at FROM site_pages');
  res.json({ success: true, pages: rows });
};

/** Public: one page */
export const getPage = async (req, res) => {
  const { slug } = req.params;
  if (!validSlug(slug)) return res.status(404).json({ success: false, error: 'Page not found.' });
  const { rows } = await pool.query('SELECT slug, title, content, updated_at FROM site_pages WHERE slug = $1', [slug]);
  res.json({ success: true, page: rows[0] || null });
};

/** Admin: create or update a page */
export const savePage = async (req, res) => {
  const { slug } = req.params;
  if (!validSlug(slug)) return res.status(404).json({ success: false, error: 'Page not found.' });

  const title = String(req.body?.title || '').trim();
  const content = String(req.body?.content ?? '');
  if (!title) return res.status(400).json({ success: false, error: 'Title is required.' });
  if (title.length > MAX_TITLE) return res.status(400).json({ success: false, error: `Title must be at most ${MAX_TITLE} characters.` });
  if (content.length > MAX_CONTENT) return res.status(400).json({ success: false, error: `Content must be at most ${MAX_CONTENT} characters.` });

  const { rows } = await pool.query(
    `INSERT INTO site_pages (slug, title, content, updated_at)
     VALUES ($1, $2, $3, now())
     ON CONFLICT (slug) DO UPDATE SET title = EXCLUDED.title, content = EXCLUDED.content, updated_at = now()
     RETURNING slug, title, content, updated_at`,
    [slug, title, content]
  );
  res.json({ success: true, page: rows[0], message: 'Page saved. It is now live on the website.' });
};

/** Admin: remove customisation -> website falls back to the default content */
export const resetPage = async (req, res) => {
  const { slug } = req.params;
  if (!validSlug(slug)) return res.status(404).json({ success: false, error: 'Page not found.' });
  await pool.query('DELETE FROM site_pages WHERE slug = $1', [slug]);
  res.json({ success: true, message: 'Page reset to default content.' });
};
