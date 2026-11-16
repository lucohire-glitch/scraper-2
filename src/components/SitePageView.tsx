import React, { useEffect, useState } from 'react';
import LucoLogo from './LucoLogo';
import { fetchSitePage } from '../api';
import { SITE_PAGES, getDefaultPage, pageHref } from '../utils/sitePages';

interface SitePageViewProps {
  slug: string;
  onBack: () => void;
}

/** Only http(s), mailto and tel links are allowed. Anything else is rendered as plain text. */
const safeHref = (href: string): string | null => {
  const h = href.trim();
  return /^(https?:\/\/|mailto:|tel:)/i.test(h) ? h : null;
};

/** Inline formatting: **bold** and [label](url). Returns React nodes only (no raw HTML => no XSS). */
function renderInline(text: string, keyPrefix: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  const re = /\*\*([^*]+)\*\*|\[([^\]]+)\]\(([^)\s]+)\)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) nodes.push(text.slice(last, m.index));
    if (m[1] !== undefined) {
      nodes.push(<strong key={`${keyPrefix}-b${i}`}>{m[1]}</strong>);
    } else {
      const href = safeHref(m[3]);
      nodes.push(
        href ? (
          <a key={`${keyPrefix}-a${i}`} href={href} target="_blank" rel="noopener noreferrer" style={{ color: '#5B21D6', fontWeight: 600 }}>
            {m[2]}
          </a>
        ) : (
          m[0]
        )
      );
    }
    last = m.index + m[0].length;
    i++;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
}

function renderContent(content: string): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  let para: string[] = [];
  let bullets: string[] = [];
  let k = 0;

  const flushPara = () => {
    if (para.length) {
      out.push(
        <p key={`p${k++}`} style={{ margin: '0 0 14px', lineHeight: 1.75, color: '#3A3F4E', fontSize: 15.5 }}>
          {renderInline(para.join(' '), `p${k}`)}
        </p>
      );
      para = [];
    }
  };
  const flushBullets = () => {
    if (bullets.length) {
      out.push(
        <ul key={`u${k++}`} style={{ margin: '0 0 16px', paddingLeft: 22, color: '#3A3F4E', fontSize: 15.5, lineHeight: 1.75 }}>
          {bullets.map((b, idx) => (
            <li key={idx} style={{ marginBottom: 4 }}>{renderInline(b, `u${k}-${idx}`)}</li>
          ))}
        </ul>
      );
      bullets = [];
    }
  };

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) { flushPara(); flushBullets(); continue; }
    if (line.startsWith('### ')) {
      flushPara(); flushBullets();
      out.push(<h4 key={`h${k++}`} style={{ margin: '18px 0 8px', fontSize: 16, color: '#181B24' }}>{renderInline(line.slice(4), `h${k}`)}</h4>);
    } else if (line.startsWith('## ')) {
      flushPara(); flushBullets();
      out.push(<h3 key={`h${k++}`} style={{ margin: '26px 0 10px', fontSize: 19, color: '#181B24', fontFamily: "'Fraunces', serif" }}>{renderInline(line.slice(3), `h${k}`)}</h3>);
    } else if (line.startsWith('# ')) {
      flushPara(); flushBullets();
      out.push(<h2 key={`h${k++}`} style={{ margin: '28px 0 12px', fontSize: 22, color: '#181B24', fontFamily: "'Fraunces', serif" }}>{renderInline(line.slice(2), `h${k}`)}</h2>);
    } else if (/^[-*•]\s+/.test(line)) {
      flushPara();
      bullets.push(line.replace(/^[-*•]\s+/, ''));
    } else {
      flushBullets();
      para.push(line);
    }
  }
  flushPara();
  flushBullets();
  return out;
}

export default function SitePageView({ slug, onBack }: SitePageViewProps) {
  const fallback = getDefaultPage(slug);
  const [page, setPage] = useState<{ title: string; content: string; updated_at?: string } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setPage(null);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    fetchSitePage(slug).then((p) => {
      if (cancelled) return;
      // Admin version wins; otherwise default content
      setPage(p ? { title: p.title, content: p.content, updated_at: p.updated_at } : fallback ? { title: fallback.title, content: fallback.content } : null);
      setLoading(false);
    });
    return () => { cancelled = true; };
  }, [slug]);

  useEffect(() => {
    const previousTitle = document.title;
    if (page?.title) document.title = `${page.title} – LucoHire`;
    return () => { document.title = previousTitle; };
  }, [page?.title]);

  return (
    <div style={{ minHeight: '100vh', background: '#F7F6FC', fontFamily: "'Inter', sans-serif" }}>
      <header style={{ background: '#fff', borderBottom: '1px solid #E6E3F7' }}>
        <div style={{ maxWidth: 860, margin: '0 auto', padding: '14px 18px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <a href="#" onClick={(e) => { e.preventDefault(); onBack(); }} style={{ display: 'flex', alignItems: 'center', gap: 8, textDecoration: 'none', color: '#181B24' }}>
            <LucoLogo size={24} />
            <span style={{ fontFamily: "'Fraunces', serif", fontWeight: 600, fontSize: 18 }}>LucoHire</span>
          </a>
          <button
            type="button"
            onClick={onBack}
            style={{ border: '1.4px solid #E6E3F7', background: '#FBFAFE', borderRadius: 10, padding: '8px 14px', fontWeight: 600, fontSize: 13.5, cursor: 'pointer', color: '#181B24' }}
          >
            ← Back to Home
          </button>
        </div>
      </header>

      <main style={{ maxWidth: 860, margin: '0 auto', padding: '28px 18px 48px' }}>
        <article style={{ background: '#fff', border: '1px solid #E6E3F7', borderRadius: 18, padding: 'clamp(20px, 4vw, 40px)' }}>
          {loading ? (
            <p style={{ color: '#767B8A', margin: 0 }}>Loading…</p>
          ) : page ? (
            <>
              <h1 style={{ margin: '0 0 6px', fontSize: 'clamp(26px, 5vw, 34px)', color: '#181B24', fontFamily: "'Fraunces', serif" }}>{page.title}</h1>
              {page.updated_at && (
                <p style={{ margin: '0 0 18px', fontSize: 12.5, color: '#767B8A' }}>
                  Last updated {new Date(page.updated_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                </p>
              )}
              <div>{renderContent(page.content)}</div>
            </>
          ) : (
            <p style={{ color: '#767B8A', margin: 0 }}>This page could not be found.</p>
          )}
        </article>

        <nav aria-label="More pages" style={{ marginTop: 22, display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {SITE_PAGES.filter((p) => p.slug !== slug).map((p) => (
            <a
              key={p.slug}
              href={pageHref(p.slug)}
              style={{ fontSize: 13, fontWeight: 600, color: '#5B21D6', background: '#F0EDFC', borderRadius: 999, padding: '7px 14px', textDecoration: 'none' }}
            >
              {p.label}
            </a>
          ))}
        </nav>
      </main>
    </div>
  );
}
