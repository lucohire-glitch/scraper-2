import React, { useEffect, useState } from 'react';
import { FileText, Save, RotateCcw, ExternalLink, CheckCircle2, AlertTriangle } from 'lucide-react';
import { adminFetchSitePages, adminSaveSitePage, adminResetSitePage, SitePageRecord } from '../api';
import { SITE_PAGES, getDefaultPage, pageHref } from '../utils/sitePages';
import { toHtml } from '../utils/richText';
import { loadEditorFonts } from '../utils/editorFonts';
import RichTextEditor from './RichTextEditor';

/**
 * Admin → Footer Pages
 * One visual (Word-like) editor for every footer / service page. Saved content goes live immediately.
 */
export default function AdminPagesManager() {
  const [saved, setSaved] = useState<Record<string, SitePageRecord>>({});
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<string>(SITE_PAGES[0].slug);

  const [title, setTitle] = useState('');
  const [html, setHtml] = useState('');          // latest editor content
  const [initialHtml, setInitialHtml] = useState(''); // what the editor was mounted with
  const [initialTitle, setInitialTitle] = useState('');
  const [edited, setEdited] = useState(false);   // user changed the body
  const [editorKey, setEditorKey] = useState(0); // bump to remount the editor with fresh content
  const [uploading, setUploading] = useState(false);

  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

  const flash = (type: 'ok' | 'error', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 4000);
  };

  const loadPageIntoEditor = (slug: string, map: Record<string, SitePageRecord>) => {
    const def = getDefaultPage(slug);
    const s = map[slug];
    const t = s ? s.title : def?.title || '';
    const h = toHtml(s ? s.content : def?.content || '');
    setTitle(t);
    setInitialTitle(t);
    setHtml(h);
    setInitialHtml(h);
    setEdited(false);
    setEditorKey((k) => k + 1);
  };

  useEffect(() => {
    loadEditorFonts();
    (async () => {
      setLoading(true);
      try {
        const rows = await adminFetchSitePages();
        const map: Record<string, SitePageRecord> = {};
        rows.forEach((r) => { map[r.slug] = r; });
        setSaved(map);
        loadPageIntoEditor(selected, map);
      } catch (e: any) {
        flash('error', e.message || 'Could not load pages');
        loadPageIntoEditor(selected, {});
      } finally {
        setLoading(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const isCustom = !!saved[selected];
  const dirty = edited || title !== initialTitle;

  const selectPage = (slug: string) => {
    if (slug === selected) return;
    if (dirty && !window.confirm('You have unsaved changes on this page. Switch anyway?')) return;
    setSelected(slug);
    loadPageIntoEditor(slug, saved);
  };

  const handleSave = async () => {
    if (!title.trim()) return flash('error', 'Title is required.');
    if (uploading || html.includes('data:image/')) return flash('error', 'Images are still uploading. Please wait a moment and save again.');
    setBusy(true);
    try {
      const rec = await adminSaveSitePage(selected, { title: title.trim(), content: html });
      const next = { ...saved, [selected]: rec };
      setSaved(next);
      setInitialTitle(rec.title);
      setInitialHtml(html);
      setEdited(false);
      flash('ok', 'Saved. This page is now live on the website.');
    } catch (e: any) {
      flash('error', e.message || 'Could not save page');
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async () => {
    if (!isCustom) return;
    if (!window.confirm('Reset this page to the default content? Your custom content will be removed.')) return;
    setBusy(true);
    try {
      await adminResetSitePage(selected);
      const next = { ...saved };
      delete next[selected];
      setSaved(next);
      loadPageIntoEditor(selected, next);
      flash('ok', 'Page reset to default content.');
    } catch (e: any) {
      flash('error', e.message || 'Could not reset page');
    } finally {
      setBusy(false);
    }
  };

  const canSave = !busy && dirty && !uploading;

  return (
    <div className="admin-plans-container">
      <div className="admin-plans-top-card">
        <div className="admin-plans-header-left">
          <div className="admin-panel-badge" style={{ color: 'var(--violet-700)', background: 'var(--lavender-50)' }}>
            <FileText size={12} />
            Website Content
          </div>
          <h2>Footer Pages</h2>
          <p>Edit every footer / service page like a document: fonts, sizes, colors, lists, links and images (paste or drag &amp; drop). Changes go live as soon as you save.</p>
        </div>
      </div>

      {notice && (
        <div
          role="status"
          style={{
            margin: '0 0 14px', padding: '11px 14px', borderRadius: 11, fontSize: 13.5, fontWeight: 600,
            display: 'flex', alignItems: 'center', gap: 8,
            background: notice.type === 'ok' ? '#EAFBF1' : '#FDECEA', color: notice.type === 'ok' ? '#16A34A' : '#B3492F',
          }}
        >
          {notice.type === 'ok' ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
          {notice.text}
        </div>
      )}

      <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start', flexWrap: 'wrap', width: '100%', minWidth: 0 }}>
        {/* Page list */}
        <div style={{ flex: '1 1 min(100%, 240px)', minWidth: 0, width: '100%', boxSizing: 'border-box', background: '#fff', border: '1px solid #E6E3F7', borderRadius: 14, padding: 8 }}>
          {SITE_PAGES.map((p) => {
            const active = p.slug === selected;
            const custom = !!saved[p.slug];
            return (
              <button
                key={p.slug}
                type="button"
                onClick={() => selectPage(p.slug)}
                style={{
                  width: '100%', textAlign: 'left', border: 'none', cursor: 'pointer', borderRadius: 10,
                  padding: '11px 12px', marginBottom: 2, display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                  background: active ? '#F0EDFC' : 'transparent', color: active ? '#5B21D6' : '#181B24',
                  fontWeight: active ? 700 : 500, fontSize: 14, fontFamily: "'Inter', sans-serif",
                }}
              >
                <span>{p.label}</span>
                <span style={{
                  fontSize: 10.5, fontWeight: 700, borderRadius: 999, padding: '3px 8px',
                  background: custom ? '#EAFBF1' : '#F1F2F6', color: custom ? '#16A34A' : '#767B8A',
                }}>
                  {custom ? 'CUSTOM' : 'DEFAULT'}
                </span>
              </button>
            );
          })}
        </div>

        {/* Editor */}
        <div style={{ flex: '3 1 min(100%, 440px)', minWidth: 0, width: '100%', boxSizing: 'border-box', background: '#fff', border: '1px solid #E6E3F7', borderRadius: 14, padding: 18 }}>
          {loading ? (
            <p style={{ color: '#767B8A', margin: 0 }}>Loading…</p>
          ) : (
            <>
              <label htmlFor="page-title" style={{ fontSize: 12.5, fontWeight: 600, color: '#181B24', display: 'block', marginBottom: 6 }}>Page title</label>
              <input
                id="page-title"
                value={title}
                maxLength={150}
                onChange={(e) => setTitle(e.target.value)}
                style={{
                  width: '100%', boxSizing: 'border-box', border: '1.4px solid #E6E3F7', borderRadius: 11, background: '#FBFAFE',
                  padding: '12px 14px', fontSize: 14.5, color: '#181B24', outline: 'none', marginBottom: 14, fontFamily: "'Inter', sans-serif",
                }}
              />

              <span style={{ fontSize: 12.5, fontWeight: 600, color: '#181B24', display: 'block', marginBottom: 6 }}>Page content</span>
              <RichTextEditor
                key={`${selected}-${editorKey}`}
                initialHtml={initialHtml}
                onChange={(h) => { setHtml(h); setEdited(true); }}
                onBusyChange={setUploading}
                onError={(m) => flash('error', m)}
              />
              <p style={{ margin: '8px 0 14px', fontSize: 12.5, color: '#767B8A', lineHeight: 1.6 }}>
                Tip: paste text from Word / Google Docs and its formatting is kept. Paste or drag &amp; drop images straight into the editor (PNG, JPG, GIF, WEBP up to 5 MB).
              </p>

              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={!canSave}
                  style={{
                    display: 'inline-flex', alignItems: 'center', gap: 7, border: 'none', borderRadius: 11, padding: '11px 18px',
                    fontWeight: 700, fontSize: 14, color: '#fff', cursor: canSave ? 'pointer' : 'not-allowed',
                    background: canSave ? 'linear-gradient(135deg, #1B4FE0 0%, #5B21D6 100%)' : '#B7B3D6',
                  }}
                >
                  <Save size={15} /> {busy ? 'Saving…' : uploading ? 'Uploading image…' : 'Save & publish'}
                </button>
                <button
                  type="button"
                  onClick={handleReset}
                  disabled={busy || !isCustom}
                  style={{
                    display: 'inline-flex', alignItems: 'center', gap: 7, border: '1.4px solid #E6E3F7', borderRadius: 11, padding: '10px 16px',
                    fontWeight: 600, fontSize: 14, background: '#fff', color: isCustom ? '#B3492F' : '#B0B4C0',
                    cursor: busy || !isCustom ? 'not-allowed' : 'pointer',
                  }}
                >
                  <RotateCcw size={15} /> Reset to default
                </button>
                <a
                  href={`/${pageHref(selected)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 600, fontSize: 13.5, color: '#5B21D6', textDecoration: 'none', marginLeft: 'auto' }}
                >
                  <ExternalLink size={14} /> View live page
                </a>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
