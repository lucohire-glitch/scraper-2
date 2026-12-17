import React, { useEffect, useMemo, useState } from 'react';
import { fetchSitePage } from '../api';
import { getDefaultPage } from '../utils/sitePages';
import { sanitizeRich, toHtml } from '../utils/richText';
import { loadEditorFonts, loadSecondaryFonts } from '../utils/editorFonts';
import { updatePageSeo, setHomePageSeo } from '../utils/seo';
import SiteHeader, { SiteNavActions } from './SiteHeader';
import SiteFooter, { SiteFooterProps } from './SiteFooter';
import ContactSection from './ContactSection';
import LiveStatsTopBar from './LiveStatsTopBar';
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
      setPage(p ? { title: p.title, content: p.content, updated_at: p.updated_at } : fallback ? { title: fallback.title, content: fallback.content } : null);
      setLoading(false);
    });
    return () => { cancelled = true; };
  }, [slug]);

  useEffect(() => {
    loadEditorFonts();
    loadSecondaryFonts();
  }, []);

  useEffect(() => {
    const t = page?.title ? `${page.title} – LucoHire` : 'LucoHire';
    const desc = page?.title
      ? `${page.title} on LucoHire — free ATS resume check, verified company jobs, and freelance marketplace.`
      : 'LucoHire platform information and policies.';
    updatePageSeo({
      title: t,
      description: desc,
      canonicalUrl: `https://lucohire.com/#/p/${encodeURIComponent(slug)}`,
    });
    return () => {
      setHomePageSeo();
    };
  }, [page?.title, slug]);

  const safeHtml = useMemo(() => (page ? sanitizeRich(toHtml(page.content)) : ''), [page]);
  const heading = page?.title || fallback?.title || '';
  const isContact = slug === 'contact-us';
  const pageWidth = isContact ? 1120 : 920;

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', background: '#F8FAFC', width: '100%' }}>
      <LiveStatsTopBar />
      <SiteHeader freelancersEnabled={freelancersEnabled} currentUser={currentUser} actions={navActions} />

      {/* Hero Header */}
      <section style={{ background: 'linear-gradient(145deg, #0F172A 0%, #1E1B4B 45%, #312E81 80%, #3730A3 100%)', color: '#fff', position: 'relative' }}>
        <div style={{ maxWidth: pageWidth, margin: '0 auto', padding: 'clamp(28px, 5vw, 52px) clamp(16px, 3vw, 24px) clamp(68px, 9vw, 96px)', boxSizing: 'border-box' }}>
          <nav aria-label="Breadcrumb" style={{ fontSize: 13, color: 'rgba(255,255,255,0.72)', marginBottom: 14, display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
            <a href="#home" onClick={(e) => { e.preventDefault(); navActions.goHome(); }} style={{ color: 'inherit', textDecoration: 'none', fontWeight: 600 }}>Home</a>
            <span aria-hidden="true" style={{ opacity: 0.6 }}>›</span>
            <span style={{ color: '#E0E7FF', fontWeight: 600 }}>{heading}</span>
          </nav>
          <h1 style={{ margin: 0, fontSize: 'clamp(28px, 5vw, 42px)', fontWeight: 800, lineHeight: 1.18, letterSpacing: '-0.02em', color: '#fff', overflowWrap: 'anywhere' }}>
            {heading || '\u00A0'}
          </h1>
          {page?.updated_at && (
            <p style={{ margin: '10px 0 0', fontSize: 13, color: 'rgba(255,255,255,0.68)' }}>
              Last updated {new Date(page.updated_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
            </p>
          )}
        </div>
      </section>

      {/* Main Content Area */}
      <main style={{ flex: 1, width: '100%', maxWidth: pageWidth, margin: '0 auto', padding: '0 clamp(14px, 3vw, 24px) 64px', boxSizing: 'border-box', marginTop: 'clamp(-56px, -7vw, -40px)', position: 'relative' }}>
        {isContact ? (
          <ContactSection
            middle={
              loading ? (
                <div aria-busy="true" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {[90, 100, 75, 95].map((w, i) => (
                    <div key={i} style={{ height: 13, width: `${w}%`, borderRadius: 6, background: '#F1F5F9' }} />
                  ))}
                </div>
              ) : safeHtml ? (
                <div className="rich-content" dangerouslySetInnerHTML={{ __html: safeHtml }} />
              ) : undefined
            }
          />
        ) : (
          <article style={{ background: '#ffffff', border: '1px solid #E2E8F0', borderRadius: 20, boxShadow: '0 16px 36px rgba(28, 23, 51, 0.06), 0 2px 6px rgba(28, 23, 51, 0.03)', padding: 'clamp(24px, 5vw, 48px)', boxSizing: 'border-box' }}>
            {loading ? (
              <div aria-busy="true" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {[92, 100, 78, 96, 60].map((w, i) => (
                  <div key={i} style={{ height: 14, width: `${w}%`, borderRadius: 7, background: '#F1F5F9' }} />
                ))}
              </div>
            ) : page ? (
              <div className="rich-content" dangerouslySetInnerHTML={{ __html: safeHtml }} />
            ) : (
              <p style={{ color: '#64748B', margin: 0 }}>This page could not be found.</p>
            )}
          </article>
        )}
      </main>

      <SiteFooter freelancersEnabled={freelancersEnabled} {...footerActions} />
    </div>
  );
}
