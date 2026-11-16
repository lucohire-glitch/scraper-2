import React, { useEffect, useMemo, useState } from 'react';
import { fetchSitePage } from '../api';
import { SITE_PAGES, getDefaultPage, pageHref } from '../utils/sitePages';
import { sanitizeRich, toHtml } from '../utils/richText';
import SiteHeader, { SiteNavActions } from './SiteHeader';
import SiteFooter, { SiteFooterProps } from './SiteFooter';
import './RichContent.css';

interface SitePageViewProps {
  slug: string;
  freelancersEnabled: boolean;
  currentUser: any;
  navActions: SiteNavActions;
  footerActions: Omit<SiteFooterProps, 'freelancersEnabled'>;
}

export default function SitePageView({ slug, freelancersEnabled, currentUser, navActions, footerActions }: SitePageViewProps) {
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
  const heading = page?.title || fallback?.title || '';

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', background: '#F7F6FF', width: '100%' }}>
      <SiteHeader freelancersEnabled={freelancersEnabled} currentUser={currentUser} actions={navActions} />

      {/* Hero */}
      <section style={{ background: 'linear-gradient(160deg, #141A33 0%, #26246E 55%, #4A3AE0 100%)', color: '#fff' }}>
        <div style={{ maxWidth: 900, margin: '0 auto', padding: 'clamp(26px, 6vw, 56px) 20px clamp(64px, 10vw, 96px)' }}>
          <nav aria-label="Breadcrumb" style={{ fontSize: 13, color: 'rgba(255,255,255,0.72)', marginBottom: 12, display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
            <a href="#home" onClick={(e) => { e.preventDefault(); navActions.goHome(); }} style={{ color: 'inherit', textDecoration: 'none', fontWeight: 600 }}>Home</a>
            <span aria-hidden="true">›</span>
            <span style={{ color: '#fff', fontWeight: 600 }}>{heading}</span>
          </nav>
          <h1 style={{ margin: 0, fontSize: 'clamp(28px, 6vw, 44px)', lineHeight: 1.15, letterSpacing: '-0.5px', color: '#fff', overflowWrap: 'anywhere' }}>
            {heading || '\u00A0'}
          </h1>
          {page?.updated_at && (
            <p style={{ margin: '12px 0 0', fontSize: 13, color: 'rgba(255,255,255,0.7)' }}>
              Last updated {new Date(page.updated_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
            </p>
          )}
        </div>
      </section>

      {/* Content */}
      <main style={{ flex: 1, width: '100%', maxWidth: 900, margin: '0 auto', padding: '0 clamp(12px, 3vw, 20px) 48px', boxSizing: 'border-box', marginTop: 'clamp(-64px, -8vw, -44px)', position: 'relative' }}>
        <article style={{ background: '#fff', border: '1px solid #E6E3F7', borderRadius: 18, boxShadow: '0 12px 40px rgba(28, 23, 51, 0.08)', padding: 'clamp(20px, 5vw, 44px)', boxSizing: 'border-box' }}>
          {loading ? (
            <div aria-busy="true" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {[92, 100, 78, 96, 60].map((w, i) => (
                <div key={i} style={{ height: 14, width: `${w}%`, borderRadius: 7, background: '#EFEDF8' }} />
              ))}
            </div>
          ) : page ? (
            <div className="rich-content" dangerouslySetInnerHTML={{ __html: safeHtml }} />
          ) : (
            <p style={{ color: '#767B8A', margin: 0 }}>This page could not be found.</p>
          )}
        </article>

        <nav aria-label="More pages" style={{ marginTop: 28 }}>
          <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: '0.08em', color: '#75708F', marginBottom: 10 }}>EXPLORE MORE</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {SITE_PAGES.filter((p) => p.slug !== slug).map((p) => (
              <a
                key={p.slug}
                href={pageHref(p.slug)}
                style={{ fontSize: 13, fontWeight: 600, color: '#4A3AE0', background: '#fff', border: '1px solid #E6E3F7', borderRadius: 999, padding: '8px 14px', textDecoration: 'none' }}
              >
                {p.label}
              </a>
            ))}
          </div>
        </nav>
      </main>

      <SiteFooter freelancersEnabled={freelancersEnabled} {...footerActions} />
    </div>
  );
}
