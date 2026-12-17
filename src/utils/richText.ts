import DOMPurify from 'dompurify';

/**
 * Rich-text helpers for footer pages.
 * - New content is stored as HTML (created by the admin's visual editor).
 * - Old content (plain "markdown-like" text) is converted to HTML on the fly, so nothing breaks.
 * - Everything shown on the website goes through `sanitizeRich` (allow-list), so no script can ever run.
 */

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** True if the stored content is already HTML from the visual editor */
export const isHtmlContent = (content: string) => /^\s*<(p|h[1-6]|ul|ol|blockquote|hr|div|img)[\s>/]/i.test(content || '');

function inlineMdToHtml(text: string): string {
  let out = escapeHtml(text);
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/\[([^\]]+)\]\(((?:https?:\/\/|mailto:|tel:)[^)\s]+)\)/gi, '<a href="$2">$1</a>');
  return out;
}

/** Old plain-text format -> HTML */
export function mdToHtml(content: string): string {
  const html: string[] = [];
  let para: string[] = [];
  let bullets: string[] = [];
  const flushPara = () => { if (para.length) { html.push(`<p>${inlineMdToHtml(para.join(' '))}</p>`); para = []; } };
  const flushBullets = () => { if (bullets.length) { html.push(`<ul>${bullets.map((b) => `<li><p>${inlineMdToHtml(b)}</p></li>`).join('')}</ul>`); bullets = []; } };

  for (const raw of (content || '').replace(/\r\n/g, '\n').split('\n')) {
    const line = raw.trim();
    if (!line) { flushPara(); flushBullets(); continue; }
    if (line.startsWith('### ')) { flushPara(); flushBullets(); html.push(`<h3>${inlineMdToHtml(line.slice(4))}</h3>`); }
    else if (line.startsWith('## ')) { flushPara(); flushBullets(); html.push(`<h2>${inlineMdToHtml(line.slice(3))}</h2>`); }
    else if (line.startsWith('# ')) { flushPara(); flushBullets(); html.push(`<h1>${inlineMdToHtml(line.slice(2))}</h1>`); }
    else if (/^[-*•]\s+/.test(line)) { flushPara(); bullets.push(line.replace(/^[-*•]\s+/, '')); }
    else { flushBullets(); para.push(line); }
  }
  flushPara();
  flushBullets();
  return html.join('');
}

/** Whatever is stored (HTML or old text) -> HTML */
export const toHtml = (content: string) => (isHtmlContent(content) ? content : mdToHtml(content));

const ALLOWED_STYLE_PROPS = new Set([
  'font-family', 'font-size', 'color', 'background-color', 'text-align', 'line-height',
  'font-weight', 'font-style', 'text-decoration',
]);

function cleanStyle(style: string): string {
  return style
    .split(';')
    .map((d) => d.trim())
    .filter(Boolean)
    .filter((d) => {
      const idx = d.indexOf(':');
      if (idx < 1) return false;
      const prop = d.slice(0, idx).trim().toLowerCase();
      const val = d.slice(idx + 1).trim();
      if (!ALLOWED_STYLE_PROPS.has(prop)) return false;
      if (/url\s*\(|expression|javascript|@import|\\/i.test(val)) return false;
      return /^[\w\s,.'"#%()+\-]+$/.test(val);
    })
    .join('; ');
}

let hooksReady = false;
function ensureHooks() {
  if (hooksReady) return;
  hooksReady = true;
  DOMPurify.addHook('afterSanitizeAttributes', (node: Element) => {
    if (node.hasAttribute('style')) {
      const cleaned = cleanStyle(node.getAttribute('style') || '');
      if (cleaned) node.setAttribute('style', cleaned); else node.removeAttribute('style');
    }
    if (node.tagName === 'A') {
      const href = node.getAttribute('href') || '';
      if (!/^(https?:\/\/|mailto:|tel:)/i.test(href)) node.removeAttribute('href');
      else if (/^https?:/i.test(href)) {
        node.setAttribute('target', '_blank');
        node.setAttribute('rel', 'noopener noreferrer');
      }
    }
    if (node.tagName === 'IMG') {
      const src = node.getAttribute('src') || '';
      // Only our own uploads or https images
      if (!(src.startsWith('/api/uploads/') || /^https:\/\//i.test(src))) node.parentNode?.removeChild(node);
      else node.setAttribute('loading', 'lazy');
    }
  });
}

/** Allow-list sanitiser: safe to put into dangerouslySetInnerHTML */
export function sanitizeRich(html: string): string {
  ensureHooks();
  return DOMPurify.sanitize(html || '', {
    ALLOWED_TAGS: [
      'p', 'br', 'h1', 'h2', 'h3', 'h4', 'strong', 'b', 'em', 'i', 'u', 's', 'strike', 'span', 'mark',
      'ul', 'ol', 'li', 'blockquote', 'hr', 'a', 'img', 'code', 'pre',
    ],
    ALLOWED_ATTR: ['href', 'target', 'rel', 'src', 'alt', 'title', 'style', 'width', 'height', 'loading'],
    ALLOW_DATA_ATTR: false,
    FORBID_ATTR: ['onerror', 'onload', 'onclick'],
  });
}

/**
 * Format and sanitize job descriptions for display.
 * Works seamlessly whether the source is rich HTML (from scrapers/ATS), escaped HTML, or markdown/plain text.
 * Ensures no raw HTML tags (e.g. <h2>, <p>, <ul>) are shown as plain text to the user.
 */
export function cleanJobDescriptionText(raw: string): string {
  if (!raw) return '';
  return String(raw)
    .split(/\r?\n/)
    .filter((line) => {
      const plain = line.replace(/\*\*/g, '').replace(/^[•\-*\s]+/, '').trim();
      if (!plain) return true;
      if (/^Organization\s*:/i.test(plain) && plain.includes('>')) return false;
      if (/^Location\s*:/i.test(plain) && plain.includes('>')) return false;
      if (/^Job\s*Code\s*:/i.test(plain)) return false;
      if (/^[A-Z0-9]{2,6}-[A-Za-z &]+>[A-Za-z0-9 &>-]+$/i.test(plain)) return false;
      return true;
    })
    .join('\n')
    .trim();
}

export function formatJobDescriptionHtml(content?: string): string {
  if (!content || !content.trim()) return '';
  let text = cleanJobDescriptionText(content).trim();
  if (!text) return '';

  // If text contains HTML-encoded tags like &lt;h2&gt; or &lt;p&gt;, decode them first
  if (/&lt;(h[1-6]|p|div|ul|ol|li|span|strong|b|em|br|a)\b/i.test(text)) {
    text = text
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&amp;/g, '&');
  }

  // Check if string contains HTML tags
  const hasHtml = /<([a-z][a-z0-9]*)\b[^>]*>/i.test(text);

  let rawHtml: string;
  if (hasHtml) {
    rawHtml = text;
  } else {
    // Plain text or markdown: convert line breaks & markdown bullets to HTML
    rawHtml = mdToHtml(text);
  }

  ensureHooks();
  return DOMPurify.sanitize(rawHtml, {
    ALLOWED_TAGS: [
      'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
      'p', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'strike', 'span', 'mark',
      'ul', 'ol', 'li', 'blockquote', 'hr', 'a', 'code', 'pre',
      'div', 'section', 'table', 'thead', 'tbody', 'tr', 'th', 'td'
    ],
    ALLOWED_ATTR: ['href', 'target', 'rel', 'src', 'alt', 'title', 'style', 'class', 'width', 'height'],
    ALLOW_DATA_ATTR: false,
    FORBID_ATTR: ['onerror', 'onload', 'onclick', 'onmouseover'],
  });
}

/** Fonts offered in the editor (all loaded from Google Fonts in index.html, or built into the browser) */
export const EDITOR_FONTS: { label: string; value: string }[] = [
  { label: 'Inter', value: "'Inter', sans-serif" },
  { label: 'Arial', value: 'Arial, Helvetica, sans-serif' },
  { label: 'Helvetica', value: 'Helvetica, Arial, sans-serif' },
  { label: 'Verdana', value: 'Verdana, Geneva, sans-serif' },
  { label: 'Tahoma', value: 'Tahoma, Geneva, sans-serif' },
  { label: 'Trebuchet MS', value: "'Trebuchet MS', sans-serif" },
  { label: 'Times New Roman', value: "'Times New Roman', Times, serif" },
  { label: 'Georgia', value: 'Georgia, serif' },
  { label: 'Garamond', value: "Garamond, 'EB Garamond', serif" },
  { label: 'Courier New', value: "'Courier New', Courier, monospace" },
  { label: 'Roboto', value: "'Roboto', sans-serif" },
  { label: 'Open Sans', value: "'Open Sans', sans-serif" },
  { label: 'Lato', value: "'Lato', sans-serif" },
  { label: 'Montserrat', value: "'Montserrat', sans-serif" },
  { label: 'Poppins', value: "'Poppins', sans-serif" },
  { label: 'Nunito', value: "'Nunito', sans-serif" },
  { label: 'Raleway', value: "'Raleway', sans-serif" },
  { label: 'DM Sans', value: "'DM Sans', sans-serif" },
  { label: 'Space Grotesk', value: "'Space Grotesk', sans-serif" },
  { label: 'Oswald', value: "'Oswald', sans-serif" },
  { label: 'Playfair Display', value: "'Playfair Display', serif" },
  { label: 'Merriweather', value: "'Merriweather', serif" },
  { label: 'Lora', value: "'Lora', serif" },
  { label: 'Fraunces', value: "'Fraunces', serif" },
  { label: 'Pacifico (script)', value: "'Pacifico', cursive" },
  { label: 'Caveat (handwriting)', value: "'Caveat', cursive" },
];

export const EDITOR_FONT_SIZES = ['12px', '14px', '16px', '18px', '20px', '24px', '28px', '32px', '40px', '48px'];
