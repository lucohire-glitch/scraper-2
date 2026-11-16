import React, { useEffect, useMemo, useState } from 'react';
import LucoLogo from './LucoLogo';
import { fetchSitePage } from '../api';
import { SITE_PAGES, getDefaultPage, pageHref } from '../utils/sitePages';
import { sanitizeRich, toHtml } from '../utils/richText';
import './RichContent.css';

interface SitePageViewProps {
  slug: string;
  onBack: () => void;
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

  // Stored HTML (or old plain text) -> converted -> sanitised with an allow-list before it is shown
  const safeHtml = useMemo(() => (page ? sanitizeRich(toHtml(page.content)) : ''), [page]);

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
              <div className="rich-content" dangerouslySetInnerHTML={{ __html: safeHtml }} />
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
