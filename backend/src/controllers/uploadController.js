import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const UPLOADS_DIR = path.resolve(__dirname, '../../uploads');
const PAGES_DIR = path.join(UPLOADS_DIR, 'pages');

const MAX_BYTES = 5 * 1024 * 1024; // 5 MB per image

/** Detect the real image type from magic bytes (never trust the client's mime type / file name). SVG is not allowed (script risk). */
function sniffImage(buf) {
  if (buf.length > 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'png';
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.length > 6 && buf.toString('ascii', 0, 4) === 'GIF8') return 'gif';
  if (buf.length > 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  return null;
}

/** Admin: upload an image for page content. Body: { data: "data:image/png;base64,...." } */
export const uploadPageImage = async (req, res) => {
  const raw = String(req.body?.data || '');
  const m = /^data:image\/[a-z0-9.+-]+;base64,([A-Za-z0-9+/=\s]+)$/i.exec(raw);
  if (!m) return res.status(400).json({ success: false, error: 'Please send a valid image.' });

  const buf = Buffer.from(m[1], 'base64');
  if (!buf.length) return res.status(400).json({ success: false, error: 'Empty image.' });
  if (buf.length > MAX_BYTES) return res.status(413).json({ success: false, error: 'Image is too large (max 5 MB).' });

  const ext = sniffImage(buf);
  if (!ext) return res.status(400).json({ success: false, error: 'Only PNG, JPG, GIF or WEBP images are allowed.' });

  await fs.promises.mkdir(PAGES_DIR, { recursive: true });
  const id = `${Date.now()}-${crypto.randomBytes(8).toString('hex')}`;
  await fs.promises.writeFile(path.join(PAGES_DIR, `${id}.${ext}`), buf);

  // Extension-less URL: nginx never treats it as a static file, so it always reaches this API
  res.status(201).json({ success: true, url: `/api/uploads/pages/${id}` });
};

const MIME = { png: 'image/png', jpg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' };

/** Public: serve an uploaded image by id (strict id format, fixed extension list => no path traversal) */
export const serveUploadedImage = async (req, res) => {
  const id = String(req.params.id || '');
  if (!/^\d{10,16}-[a-f0-9]{16}$/.test(id)) return res.status(404).end();
  for (const ext of Object.keys(MIME)) {
    const file = path.join(PAGES_DIR, `${id}.${ext}`);
    if (fs.existsSync(file)) {
      res.setHeader('Content-Type', MIME[ext]);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self'");
      res.setHeader('Cache-Control', 'public, max-age=2592000, immutable');
      return fs.createReadStream(file).pipe(res);
    }
  }
  return res.status(404).end();
};
