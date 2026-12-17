import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ExternalLink,
  Globe,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  fetchSeoOverview,
  fetchSeoJobPages,
  fetchSeoStructuredData,
  fetchSeoCityPages,
  recalculateSeoCityPages,
  fetchSeoSitemaps,
  retrySeoIndexingLog,
  processSeoIndexingQueue,
  fetchSeoTechnical,
  runSeoTechnicalCheck,
  runSeoPageSpeedCheck,
} from '../api';
import './AdminSeoHealthView.css';

type SeoTab = 'overview' | 'job_pages' | 'structured_data' | 'city_pages' | 'sitemaps' | 'technical';

const PAGE_SIZE = 10;

function formatPageSpeedError(err?: string): string {
  if (!err) return 'Pending';
  if (/quota exceeded|429|rateLimitExceeded/i.test(err)) {
    return 'Daily free API quota reached — click Open Report';
  }
  return err.length > 110 ? `${err.slice(0, 107)}...` : err;
}

interface PaginationBarProps {
  page: number;
  totalPages: number;
  totalItems: number;
  pageSize?: number;
  itemLabel?: string;
  onPageChange: (nextPage: number) => void;
}

function SeoPaginationBar({
  page,
  totalPages,
  totalItems,
  pageSize = PAGE_SIZE,
  itemLabel = 'items',
  onPageChange,
}: PaginationBarProps) {
  const safeTotalPages = Math.max(1, totalPages || Math.ceil(totalItems / pageSize) || 1);
  const safePage = Math.min(Math.max(1, page), safeTotalPages);
  const start = totalItems === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const end = Math.min(totalItems, safePage * pageSize);

  const pageTokens = useMemo(() => {
    const nums = new Set<number>([1, safeTotalPages]);
    for (let p = safePage - 1; p <= safePage + 1; p++) {
      if (p >= 1 && p <= safeTotalPages) nums.add(p);
    }
    const sorted = Array.from(nums).sort((a, b) => a - b);
    const out: Array<number | 'ellipsis'> = [];
    for (let i = 0; i < sorted.length; i++) {
      if (i > 0 && sorted[i] - sorted[i - 1] > 1) out.push('ellipsis');
      out.push(sorted[i]);
    }
    return out;
  }, [safePage, safeTotalPages]);

  return (
    <div className="sh-pagination">
      <span className="sh-page-info">
        Showing {start.toLocaleString('en-IN')}–{end.toLocaleString('en-IN')} of {totalItems.toLocaleString('en-IN')} {itemLabel} (10/page · Page {safePage} of {safeTotalPages.toLocaleString('en-IN')})
      </span>
      {safeTotalPages > 1 && (
        <div className="sh-page-controls">
          <button
            type="button"
            className="sh-page-btn"
            disabled={safePage <= 1}
            onClick={() => onPageChange(safePage - 1)}
          >
            Prev
          </button>
          {pageTokens.map((tok, idx) =>
            tok === 'ellipsis' ? (
              <span key={`el-${idx}`} className="sh-page-ellipsis">
                …
              </span>
            ) : (
              <button
                key={tok}
                type="button"
                className={`sh-page-btn ${tok === safePage ? 'active' : ''}`}
                onClick={() => onPageChange(tok)}
              >
                {tok}
              </button>
            )
          )}
          <button
            type="button"
            className="sh-page-btn"
            disabled={safePage >= safeTotalPages}
            onClick={() => onPageChange(safePage + 1)}
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}

export default function AdminSeoHealthView() {
  const [tab, setTab] = useState<SeoTab>('overview');
  const [toast, setToast] = useState<string | null>(null);

  // Tab 1: Overview
  const [overview, setOverview] = useState<any>(null);
  const [loadingOverview, setLoadingOverview] = useState(false);

  // Tab 2: Job Pages
  const [jobPages, setJobPages] = useState<any[]>([]);
  const [jobPagination, setJobPagination] = useState({ page: 1, totalPages: 1, totalItems: 0 });
  const [jobErrorsOnly, setJobErrorsOnly] = useState(false);
  const [jobCityFilter, setJobCityFilter] = useState('');
  const [jobCatFilter, setJobCatFilter] = useState('');
  const [jobSearch, setJobSearch] = useState('');
  const [previewRow, setPreviewRow] = useState<any>(null);

  // Tab 3: Structured Data
  const [sdSummary, setSdSummary] = useState({ valid: 0, warning: 0, error: 0, total: 0 });
  const [sdItems, setSdItems] = useState<any[]>([]);
  const [sdPagination, setSdPagination] = useState({ page: 1, totalPages: 1, totalItems: 0 });
  const [sdStatus, setSdStatus] = useState('all');

  // Tab 4: City / Category Pages
  const [cityItems, setCityItems] = useState<any[]>([]);
  const [cityStatus, setCityStatus] = useState('all');
  const [cityPageType, setCityPageType] = useState('all');
  const [citySort, setCitySort] = useState<'desc' | 'asc'>('desc');
  const [citySearch, setCitySearch] = useState('');
  const [cityPage, setCityPage] = useState(1);
  const [recalcBusy, setRecalcBusy] = useState(false);

  // Tab 5: Sitemap & Google
  const [sitemapsData, setSitemapsData] = useState<any>(null);
  const [smPage, setSmPage] = useState(1);
  const [logPage, setLogPage] = useState(1);
  const [logTypeFilter, setLogTypeFilter] = useState('all');
  const [logStatusFilter, setLogStatusFilter] = useState('all');

  // Tab 6: Technical
  const [techData, setTechData] = useState<any>(null);
  const [techBusy, setTechBusy] = useState(false);
  const [speedBusy, setSpeedBusy] = useState(false);
  const [speedPage, setSpeedPage] = useState(1);
  const [noindexPage, setNoindexPage] = useState(1);
  const [brokenPage, setBrokenPage] = useState(1);
  const [expired200Page, setExpired200Page] = useState(1);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  };

  const loadOverview = async (fresh = false) => {
    setLoadingOverview(true);
    try {
      const res = await fetchSeoOverview(fresh);
      setOverview(res);
    } catch (e: any) {
      showToast(e.message);
    } finally {
      setLoadingOverview(false);
    }
  };

  const loadJobPages = async (p = 1) => {
    try {
      const res = await fetchSeoJobPages({
        page: p,
        pageSize: PAGE_SIZE,
        errorsOnly: jobErrorsOnly,
        city: jobCityFilter,
        category: jobCatFilter,
        search: jobSearch,
      });
      setJobPages(res.items || []);
      setJobPagination(res.pagination || { page: p, totalPages: 1, totalItems: 0 });
    } catch (e: any) {
      showToast(e.message);
    }
  };

  const loadStructuredData = async (p = 1, st = sdStatus, fresh = false) => {
    try {
      const res = await fetchSeoStructuredData({ page: p, pageSize: PAGE_SIZE, status: st, fresh });
      setSdSummary(res.summary || { valid: 0, warning: 0, error: 0, total: 0 });
      setSdItems(res.items || []);
      setSdPagination(res.pagination || { page: p, totalPages: 1, totalItems: (res.items || []).length });
    } catch (e: any) {
      showToast(e.message);
    }
  };

  const loadCityPages = async (st = cityStatus, srt = citySort) => {
    try {
      const res = await fetchSeoCityPages({ status: st, sort: srt });
      setCityItems(res.items || []);
      setCityPage(1);
    } catch (e: any) {
      showToast(e.message);
    }
  };

  const loadSitemaps = async () => {
    try {
      const res = await fetchSeoSitemaps();
      setSitemapsData(res);
      setSmPage(1);
      setLogPage(1);
    } catch (e: any) {
      showToast(e.message);
    }
  };

  const loadTechnical = async () => {
    try {
      const res = await fetchSeoTechnical();
      setTechData(res);
      setSpeedPage(1);
      setNoindexPage(1);
      setBrokenPage(1);
      setExpired200Page(1);
    } catch (e: any) {
      showToast(e.message);
    }
  };

  useEffect(() => {
    loadOverview();
  }, []);

  useEffect(() => {
    if (tab === 'job_pages') loadJobPages(1);
    else if (tab === 'structured_data') loadStructuredData(1, sdStatus);
    else if (tab === 'city_pages') loadCityPages(cityStatus, citySort);
    else if (tab === 'sitemaps') loadSitemaps();
    else if (tab === 'technical') loadTechnical();
  }, [tab]);

  const cards = overview?.cards || {};
  const alerts: Array<{ level: string; code: string; message: string }> = overview?.alerts || [];

  // Client-side filtered + 10-per-page slices for Tabs 4, 5, 6
  const filteredCityItems = useMemo(() => {
    const q = citySearch.trim().toLowerCase();
    return cityItems.filter((c) => {
      if (cityPageType !== 'all' && String(c.page_type || '') !== cityPageType) return false;
      if (!q) return true;
      return `${c.url_path || ''} ${c.city_name || ''} ${c.category_name || ''}`.toLowerCase().includes(q);
    });
  }, [cityItems, citySearch, cityPageType]);
  const cityTotalPages = Math.max(1, Math.ceil(filteredCityItems.length / PAGE_SIZE));
  const safeCityPage = Math.min(cityPage, cityTotalPages);
  const pagedCityItems = filteredCityItems.slice((safeCityPage - 1) * PAGE_SIZE, safeCityPage * PAGE_SIZE);

  const allSitemaps: any[] = sitemapsData?.sitemaps || [];
  const smTotalPages = Math.max(1, Math.ceil(allSitemaps.length / PAGE_SIZE));
  const safeSmPage = Math.min(smPage, smTotalPages);
  const pagedSitemaps = allSitemaps.slice((safeSmPage - 1) * PAGE_SIZE, safeSmPage * PAGE_SIZE);

  const allLogs: any[] = sitemapsData?.indexingApi?.logs || [];
  const filteredLogs = useMemo(() => {
    return allLogs.filter((row: any) => {
      if (logTypeFilter !== 'all' && String(row.type || '') !== logTypeFilter) return false;
      if (logStatusFilter !== 'all') {
        if (logStatusFilter === 'SUCCESS' && !['SUCCESS', 'INDEXNOW_SENT'].includes(row.status)) return false;
        else if (logStatusFilter === 'PENDING' && !['PENDING', 'QUEUED_QUOTA'].includes(row.status)) return false;
        else if (logStatusFilter === 'FAILED' && row.status !== 'FAILED') return false;
      }
      return true;
    });
  }, [allLogs, logTypeFilter, logStatusFilter]);
  const logTotalPages = Math.max(1, Math.ceil(filteredLogs.length / PAGE_SIZE));
  const safeLogPage = Math.min(logPage, logTotalPages);
  const pagedLogs = filteredLogs.slice((safeLogPage - 1) * PAGE_SIZE, safeLogPage * PAGE_SIZE);

  const allSpeedResults: any[] = techData?.pagespeed?.results || [];
  const speedTotalPages = Math.max(1, Math.ceil(allSpeedResults.length / PAGE_SIZE));
  const safeSpeedPage = Math.min(speedPage, speedTotalPages);
  const pagedSpeedResults = allSpeedResults.slice((safeSpeedPage - 1) * PAGE_SIZE, safeSpeedPage * PAGE_SIZE);

  const noindexList: any[] = techData?.crawl?.noindexMistakes || [];
  const noindexTotalPages = Math.max(1, Math.ceil(noindexList.length / PAGE_SIZE));
  const safeNoindexPage = Math.min(noindexPage, noindexTotalPages);
  const pagedNoindex = noindexList.slice((safeNoindexPage - 1) * PAGE_SIZE, safeNoindexPage * PAGE_SIZE);

  const brokenList: any[] = techData?.crawl?.brokenLinks || [];
  const brokenTotalPages = Math.max(1, Math.ceil(brokenList.length / PAGE_SIZE));
  const safeBrokenPage = Math.min(brokenPage, brokenTotalPages);
  const pagedBroken = brokenList.slice((safeBrokenPage - 1) * PAGE_SIZE, safeBrokenPage * PAGE_SIZE);

  const expired200List: any[] = techData?.crawl?.expiredAudit?.mistakes || [];
  const expired200TotalPages = Math.max(1, Math.ceil(expired200List.length / PAGE_SIZE));
  const safeExpired200Page = Math.min(expired200Page, expired200TotalPages);
  const pagedExpired200 = expired200List.slice((safeExpired200Page - 1) * PAGE_SIZE, safeExpired200Page * PAGE_SIZE);

  return (
    <div className="sh-wrap">
      {toast && <div className="sh-toast">{toast}</div>}

      {/* RED ALERTS BANNER */}
      {alerts.length > 0 && (
        <div className="sh-alert-banner" role="alert">
          {alerts.map((a, idx) => {
            const targetTab: SeoTab =
              a.code === 'SITEMAP_ERROR' || a.code === 'INDEXING_FAIL_RATE' ? 'sitemaps' : 'technical';
            return (
              <button
                key={idx}
                type="button"
                className="sh-alert-item"
                onClick={() => setTab(targetTab)}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                  <AlertTriangle size={15} style={{ flexShrink: 0 }} />
                  <span>{a.message}</span>
                </span>
                <span style={{ fontSize: '11.5px', fontWeight: 700, flexShrink: 0 }}>View &rarr;</span>
              </button>
            );
          })}
        </div>
      )}

      {/* HEADER & 6 TABS */}
      <div className="sh-header">
        <div style={{ minWidth: 0 }}>
          <h2 style={{ margin: 0, fontSize: '19px', fontWeight: 800, color: '#111827', display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <Activity size={20} color="#4A3AE0" style={{ flexShrink: 0 }} /> SEO Health &amp; Google Indexing
          </h2>
          <div style={{ fontSize: '12px', color: '#6B7280', marginTop: '3px' }}>
            {overview?.lastUpdated ? `Last updated: ${new Date(overview.lastUpdated).toLocaleString()}` : 'Loading metrics...'}
          </div>
        </div>
        <button
          type="button"
          className="sh-btn primary"
          onClick={async () => {
            await loadOverview(true);
            if (tab === 'structured_data') await loadStructuredData(1, sdStatus, true);
            else if (tab === 'job_pages') await loadJobPages(jobPagination.page);
            else if (tab === 'city_pages') await loadCityPages(cityStatus, citySort);
            else if (tab === 'sitemaps') await loadSitemaps();
            else if (tab === 'technical') await loadTechnical();
          }}
          disabled={loadingOverview}
        >
          <RefreshCw size={14} /> {loadingOverview ? 'Refreshing...' : 'Refresh'}
        </button>
      </div>

      <div className="sh-tabs">
        {[
          { id: 'overview', label: '1. Overview' },
          { id: 'job_pages', label: '2. Job Pages' },
          { id: 'structured_data', label: '3. Structured Data' },
          { id: 'city_pages', label: '4. City / Category Pages' },
          { id: 'sitemaps', label: '5. Sitemap & Google' },
          { id: 'technical', label: '6. Technical' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            className={`sh-tab-btn ${tab === t.id ? 'active' : ''}`}
            onClick={() => setTab(t.id as SeoTab)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: OVERVIEW */}
      {tab === 'overview' && (
        <div className="sh-kpi-grid">
          <button
            type="button"
            className="sh-kpi-card clickable"
            onClick={() => setTab('job_pages')}
            title="Open Job Pages audit"
          >
            <div className="sh-kpi-head">
              <span className="sh-kpi-label">Active Jobs</span>
              <span className="sh-kpi-go">&rarr;</span>
            </div>
            <span className="sh-kpi-value">{Number(cards.activeJobs || 0).toLocaleString('en-IN')}</span>
            <span className="sh-kpi-sub">Total active in DB</span>
          </button>

          <button
            type="button"
            className="sh-kpi-card clickable"
            onClick={() => setTab('job_pages')}
            title="Inspect indexable Job Pages"
          >
            <div className="sh-kpi-head">
              <span className="sh-kpi-label">Indexable Job Pages</span>
              <span className="sh-kpi-go">&rarr;</span>
            </div>
            <span className="sh-kpi-value">{Number(cards.indexableJobs || 0).toLocaleString('en-IN')}</span>
            <span className="sh-kpi-sub">{cards.indexablePct ?? 0}% of active</span>
          </button>

          <button
            type="button"
            className="sh-kpi-card clickable"
            onClick={() => setTab('structured_data')}
            title="Open Structured Data validation"
          >
            <div className="sh-kpi-head">
              <span className="sh-kpi-label">Valid JobPosting</span>
              <span className="sh-kpi-go">&rarr;</span>
            </div>
            <span className="sh-kpi-value" style={{ color: '#15803D' }}>{Number(cards.validJobPosting || 0).toLocaleString('en-IN')}</span>
            <span className="sh-kpi-sub" style={{ color: Number(cards.validJobPostingErrors || 0) > 0 ? '#DC2626' : '#4B5563' }}>
              {Number(cards.validJobPostingClean ?? 0).toLocaleString('en-IN')} clean &middot; {Number(cards.validJobPostingWarnings || 0).toLocaleString('en-IN')} optional warnings &middot; {Number(cards.validJobPostingErrors || 0).toLocaleString('en-IN')} errors
            </span>
          </button>

          <button
            type="button"
            className="sh-kpi-card clickable"
            onClick={() => {
              setCityStatus('LIVE');
              setTab('city_pages');
            }}
            title="View live City & Category pages"
          >
            <div className="sh-kpi-head">
              <span className="sh-kpi-label">Live City / Category Pages</span>
              <span className="sh-kpi-go">&rarr;</span>
            </div>
            <span className="sh-kpi-value">{Number(cards.liveCityCategoryPages || 0).toLocaleString('en-IN')}</span>
            <span className="sh-kpi-sub">Pass 3+ active jobs rule</span>
          </button>

          <button
            type="button"
            className="sh-kpi-card clickable"
            onClick={() => setTab('sitemaps')}
            title="View Sitemaps & Google Search Console"
          >
            <div className="sh-kpi-head">
              <span className="sh-kpi-label">
                {cards.googleIndexed > 0
                  ? 'Pages with impressions'
                  : cards.googleSubmitted > 0
                    ? 'Submitted to Google'
                    : 'Pages with impressions'}
              </span>
              <span className="sh-kpi-go">&rarr;</span>
            </div>
            <span className="sh-kpi-value" style={{ color: cards.googleIndexed > 0 ? '#15803D' : '#111827' }}>
              {cards.googleIndexed > 0
                ? Number(cards.googleIndexed).toLocaleString('en-IN')
                : cards.googleSubmitted > 0
                  ? Number(cards.googleSubmitted).toLocaleString('en-IN')
                  : '—'}
            </span>
            <span className="sh-kpi-sub">
              {cards.googleIndexed > 0 && cards.googleSubmitted > 0
                ? `${cards.googleIndexedNote} · ${Number(cards.googleSubmitted).toLocaleString('en-IN')} submitted`
                : cards.googleIndexedNote || 'Search Console'}
            </span>
          </button>

          <button
            type="button"
            className="sh-kpi-card clickable"
            onClick={() => setTab('technical')}
            title="View Technical & PageSpeed report"
          >
            <div className="sh-kpi-head">
              <span className="sh-kpi-label">PageSpeed (Mobile)</span>
              <span className="sh-kpi-go">&rarr;</span>
            </div>
            <span className="sh-kpi-value" style={{ color: cards.pageSpeedJobMobile !== null && cards.pageSpeedJobMobile < 80 ? '#DC2626' : '#15803D' }}>
              {cards.pageSpeedJobMobile !== null && cards.pageSpeedJobMobile !== undefined ? `${cards.pageSpeedJobMobile}/100` : '—'}
            </span>
            <span className="sh-kpi-sub">
              Job page score{cards.pageSpeedCheckedAt ? ` · Checked ${new Date(cards.pageSpeedCheckedAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}` : ''}
            </span>
          </button>
        </div>
      )}

      {/* TAB 2: JOB PAGES */}
      {tab === 'job_pages' && (
        <div className="sh-card">
          <div className="sh-toolbar">
            <div className="sh-filter-group">
              <input
                type="text"
                className="sh-input"
                placeholder="Search title or job ID..."
                value={jobSearch}
                onChange={(e) => setJobSearch(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') loadJobPages(1); }}
              />
              <input
                type="text"
                className="sh-input"
                placeholder="Filter city (e.g. Bangalore)"
                value={jobCityFilter}
                onChange={(e) => setJobCityFilter(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') loadJobPages(1); }}
              />
              <input
                type="text"
                className="sh-input"
                placeholder="Filter category / role"
                value={jobCatFilter}
                onChange={(e) => setJobCatFilter(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') loadJobPages(1); }}
              />
              <label style={{ fontSize: '12.5px', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '5px', whiteSpace: 'nowrap' }}>
                <input type="checkbox" checked={jobErrorsOnly} onChange={(e) => setJobErrorsOnly(e.target.checked)} />
                Errors only
              </label>
              <button type="button" className="sh-btn primary" onClick={() => loadJobPages(1)}>
                <Search size={13} /> Apply
              </button>
            </div>
            <span style={{ fontSize: '12px', color: '#6B7280' }}>
              Click any row to preview Title, Meta, Canonical &amp; Headings
            </span>
          </div>

          <div className="sh-table-wrap">
            <table className="sh-table">
              <thead>
                <tr>
                  <th>Job Title</th>
                  <th>URL</th>
                  <th>Title Tag OK</th>
                  <th>Meta OK</th>
                  <th>H1 OK</th>
                  <th>Canonical OK</th>
                  <th>Indexable</th>
                  <th>Last Checked</th>
                </tr>
              </thead>
              <tbody>
                {jobPages.length === 0 ? (
                  <tr>
                    <td colSpan={8} style={{ textAlign: 'center', color: '#6B7280', padding: '18px' }}>
                      No job pages match these filters.
                    </td>
                  </tr>
                ) : (
                  jobPages.map((j) => (
                    <tr key={j.id} className="clickable" onClick={() => setPreviewRow(j)}>
                      <td><strong>{j.title}</strong></td>
                      <td>
                        <a href={j.url} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} className="sh-url-link" title={j.url}>
                          <span className="sh-url-link-text">/jobs/{j.slug}</span> <ExternalLink size={11} style={{ flexShrink: 0 }} />
                        </a>
                      </td>
                      <td><span className={`sh-pill ${j.titleOk ? 'ok' : 'err'}`}>{j.titleOk ? 'OK' : 'Error'}</span></td>
                      <td><span className={`sh-pill ${j.metaOk ? 'ok' : 'err'}`}>{j.metaOk ? 'OK' : 'Error'}</span></td>
                      <td><span className={`sh-pill ${j.h1Ok ? 'ok' : 'err'}`}>{j.h1Ok ? 'OK' : 'Error'}</span></td>
                      <td><span className={`sh-pill ${j.canonicalOk ? 'ok' : 'err'}`}>{j.canonicalOk ? 'OK' : 'Error'}</span></td>
                      <td><span className={`sh-pill ${j.indexable ? 'ok' : 'err'}`}>{j.indexable ? 'Yes' : 'No (410)'}</span></td>
                      <td style={{ whiteSpace: 'nowrap' }}>{j.lastChecked ? new Date(j.lastChecked).toLocaleDateString() : '—'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <SeoPaginationBar
            page={jobPagination.page}
            totalPages={jobPagination.totalPages}
            totalItems={jobPagination.totalItems}
            pageSize={PAGE_SIZE}
            itemLabel="jobs"
            onPageChange={(p) => loadJobPages(p)}
          />
        </div>
      )}

      {/* TAB 3: STRUCTURED DATA */}
      {tab === 'structured_data' && (
        <div className="sh-card">
          <div className="sh-toolbar">
            <div className="sh-filter-group">
              <span className="sh-pill info">Total Active: {Number(sdSummary.total || (sdSummary.valid + sdSummary.warning + sdSummary.error)).toLocaleString('en-IN')}</span>
              <span className="sh-pill ok">Valid (0 issues): {sdSummary.valid.toLocaleString('en-IN')}</span>
              <span className="sh-pill warn">Valid w/ Optional Warnings: {sdSummary.warning.toLocaleString('en-IN')}</span>
              <span className="sh-pill err">Errors (Invalid): {sdSummary.error.toLocaleString('en-IN')}</span>
            </div>
            <div className="sh-filter-group">
              <select
                className="sh-select"
                value={sdStatus}
                onChange={(e) => {
                  const next = e.target.value;
                  setSdStatus(next);
                  loadStructuredData(1, next);
                }}
              >
                <option value="all">All Statuses</option>
                <option value="valid">Valid Only</option>
                <option value="warning">Warning Only</option>
                <option value="error">Error Only</option>
              </select>
            </div>
          </div>

          <div className="sh-table-wrap">
            <table className="sh-table">
              <thead>
                <tr>
                  <th>Job</th>
                  <th>Status</th>
                  <th>Missing / Wrong Fields</th>
                  <th>Last Checked</th>
                  <th>Google Tool</th>
                </tr>
              </thead>
              <tbody>
                {sdItems.length === 0 ? (
                  <tr>
                    <td colSpan={5} style={{ textAlign: 'center', color: '#6B7280', padding: '18px' }}>
                      No jobs in this status filter.
                    </td>
                  </tr>
                ) : (
                  sdItems.map((it) => (
                    <tr key={it.id}>
                      <td><strong>{it.title}</strong><div style={{ fontSize: '11.5px', color: '#6B7280' }}>{it.company}</div></td>
                      <td>
                        <span className={`sh-pill ${it.status === 'Valid' ? 'ok' : it.status === 'Warning' ? 'warn' : 'err'}`}>
                          {it.status}
                        </span>
                      </td>
                      <td>{it.issues?.length ? it.issues.join(', ') : 'All required & recommended fields OK'}</td>
                      <td style={{ whiteSpace: 'nowrap' }}>{it.lastChecked ? new Date(it.lastChecked).toLocaleDateString() : '—'}</td>
                      <td>
                        <a href={it.richResultsTestUrl} target="_blank" rel="noreferrer" className="sh-btn">
                          Open in Rich Results Test <ExternalLink size={12} />
                        </a>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <SeoPaginationBar
            page={sdPagination.page}
            totalPages={sdPagination.totalPages}
            totalItems={sdPagination.totalItems}
            pageSize={PAGE_SIZE}
            itemLabel="jobs"
            onPageChange={(p) => loadStructuredData(p, sdStatus)}
          />
        </div>
      )}

      {/* TAB 4: CITY / CATEGORY PAGES */}
      {tab === 'city_pages' && (
        <div className="sh-card">
          <div className="sh-toolbar">
            <div className="sh-filter-group">
              <input
                type="text"
                className="sh-input"
                placeholder="Search URL, city or category..."
                value={citySearch}
                onChange={(e) => {
                  setCitySearch(e.target.value);
                  setCityPage(1);
                }}
              />
              <select
                className="sh-select"
                value={cityPageType}
                onChange={(e) => {
                  setCityPageType(e.target.value);
                  setCityPage(1);
                }}
              >
                <option value="all">All Page Types</option>
                <option value="category_city">Category + City (/{'{cat}'}-jobs-in-{'{city}'})</option>
                <option value="city">City Pages (/jobs-in-{'{city}'})</option>
                <option value="category">Category Pages (/{'{cat}'}-jobs)</option>
                <option value="company">Company Pages (/company-{'{company}'}-jobs)</option>
              </select>
              <select
                className="sh-select"
                value={cityStatus}
                onChange={(e) => {
                  const next = e.target.value;
                  setCityStatus(next);
                  loadCityPages(next, citySort);
                }}
              >
                <option value="all">All Pages</option>
                <option value="LIVE">Live (3+ jobs)</option>
                <option value="SKIPPED">Skipped (&lt;3 jobs / Noindex)</option>
              </select>
              <select
                className="sh-select"
                value={citySort}
                onChange={(e) => {
                  const s = e.target.value as 'asc' | 'desc';
                  setCitySort(s);
                  loadCityPages(cityStatus, s);
                }}
              >
                <option value="desc">Sort: Highest Jobs First</option>
                <option value="asc">Sort: Lowest Jobs First</option>
              </select>
            </div>
            <button
              type="button"
              className="sh-btn primary"
              disabled={recalcBusy}
              onClick={async () => {
                setRecalcBusy(true);
                try {
                  const out = await recalculateSeoCityPages();
                  showToast(`Recalculated ${out.totalEvaluated} pages (${out.liveCount} live) in ${out.durationMs}ms`);
                  loadCityPages(cityStatus, citySort);
                } catch (e: any) {
                  showToast(e.message);
                } finally {
                  setRecalcBusy(false);
                }
              }}
            >
              <RefreshCw size={13} /> {recalcBusy ? 'Recalculating...' : 'Recalculate Counts'}
            </button>
          </div>

          <div className="sh-table-wrap">
            <table className="sh-table">
              <thead>
                <tr>
                  <th>Page URL</th>
                  <th>City</th>
                  <th>Category</th>
                  <th>Active Jobs</th>
                  <th>Status</th>
                  <th>In Sitemap</th>
                  <th>Last Recalculated</th>
                </tr>
              </thead>
              <tbody>
                {pagedCityItems.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', color: '#6B7280', padding: '18px' }}>
                      No city/category pages match this filter.
                    </td>
                  </tr>
                ) : (
                  pagedCityItems.map((c) => (
                    <tr key={c.id}>
                      <td>
                        <a href={c.url_path} target="_blank" rel="noreferrer" className="sh-url-link" style={{ fontWeight: 700 }} title={c.url_path}>
                          <span className="sh-url-link-text">{c.url_path}</span> <ExternalLink size={11} style={{ flexShrink: 0 }} />
                        </a>
                      </td>
                      <td>{c.city_name || '—'}</td>
                      <td>{c.category_name || 'All'}</td>
                      <td><strong>{Number(c.active_jobs_count || 0).toLocaleString('en-IN')}</strong></td>
                      <td><span className={`sh-pill ${c.status === 'LIVE' ? 'ok' : 'warn'}`}>{c.displayStatus}</span></td>
                      <td>{c.in_sitemap ? 'Yes' : 'No'}</td>
                      <td style={{ whiteSpace: 'nowrap' }}>{c.last_recalculated_at ? new Date(c.last_recalculated_at).toLocaleString() : '—'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <SeoPaginationBar
            page={safeCityPage}
            totalPages={cityTotalPages}
            totalItems={filteredCityItems.length}
            pageSize={PAGE_SIZE}
            itemLabel="pages"
            onPageChange={setCityPage}
          />
        </div>
      )}

      {/* TAB 5: SITEMAP & GOOGLE */}
      {tab === 'sitemaps' && sitemapsData && (
        <div className="sh-stack">
          <div className="sh-card">
            <h3 style={{ margin: 0, fontSize: '15px', fontWeight: 800 }}>1. Sitemaps</h3>
            <div className="sh-table-wrap">
              <table className="sh-table">
                <thead>
                  <tr>
                    <th>Sitemap File</th>
                    <th>URLs Count</th>
                    <th>Last Generated</th>
                    <th>Actual Size</th>
                  </tr>
                </thead>
                <tbody>
                  {pagedSitemaps.map((s: any) => (
                    <tr key={s.name}>
                      <td>
                        <a href={`/${s.name}`} target="_blank" rel="noreferrer" className="sh-url-link" style={{ fontWeight: 700 }}>
                          /{s.name} <ExternalLink size={11} style={{ flexShrink: 0 }} />
                        </a>
                      </td>
                      <td>{Number(s.urlsCount || 0).toLocaleString('en-IN')}</td>
                      <td style={{ whiteSpace: 'nowrap' }}>{s.lastGenerated ? new Date(s.lastGenerated).toLocaleString() : '—'}</td>
                      <td>{s.approxSizeKb} KB</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <SeoPaginationBar
              page={safeSmPage}
              totalPages={smTotalPages}
              totalItems={allSitemaps.length}
              pageSize={PAGE_SIZE}
              itemLabel="sitemaps"
              onPageChange={setSmPage}
            />
          </div>

          <div className="sh-card">
            <div className="sh-toolbar">
              <h3 style={{ margin: 0, fontSize: '15px', fontWeight: 800 }}>2. Google Search Console</h3>
              <div className="sh-filter-group">
                <span className="sh-pill warn">{sitemapsData.searchConsole?.note || 'Data may be 1-2 days old'}</span>
                {sitemapsData.searchConsole?.searchConsoleUrl && (
                  <a
                    href={sitemapsData.searchConsole.searchConsoleUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="sh-btn"
                  >
                    Open Search Console <ExternalLink size={12} />
                  </a>
                )}
              </div>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '16px', fontSize: '13px', alignItems: 'center' }}>
              <div>Sitemap Status: <span className="sh-pill ok">{sitemapsData.searchConsole?.status || 'Success'}</span></div>
              <div>Sitemap URLs (Local): <strong>{Number(sitemapsData.searchConsole?.submittedUrls || 0).toLocaleString('en-IN')}</strong></div>
              {Number(sitemapsData.searchConsole?.gscSubmittedUrls || 0) > 0 && (
                <div>Submitted in Google SC: <strong>{Number(sitemapsData.searchConsole.gscSubmittedUrls).toLocaleString('en-IN')}</strong></div>
              )}
              <div>
                Pages with Impressions (28d):{' '}
                <strong>
                  {Number(sitemapsData.searchConsole?.indexedUrls || 0) > 0
                    ? Number(sitemapsData.searchConsole.indexedUrls).toLocaleString('en-IN')
                    : 'Crawling (1–2d lag)'}
                </strong>
              </div>
              <div>
                Sitemap Submitted:{' '}
                <strong>
                  {sitemapsData.searchConsole?.lastSubmitted
                    ? new Date(sitemapsData.searchConsole.lastSubmitted).toLocaleString()
                    : sitemapsData.searchConsole?.lastReadByGoogle
                      ? new Date(sitemapsData.searchConsole.lastReadByGoogle).toLocaleString()
                      : 'Queued'}
                </strong>
              </div>
              <div>Last Read: <strong>{sitemapsData.searchConsole?.lastReadByGoogle ? new Date(sitemapsData.searchConsole.lastReadByGoogle).toLocaleString() : 'Queued'}</strong></div>
              {Array.isArray(sitemapsData.searchConsole?.gscSitemaps) && sitemapsData.searchConsole.gscSitemaps.length > 0 && (
                <div>
                  Google Sitemaps:{' '}
                  <strong>
                    {sitemapsData.searchConsole.gscSitemaps.filter((s: any) => Number(s.errors || 0) === 0).length}
                    /{sitemapsData.searchConsole.gscSitemaps.length} Success
                  </strong>
                </div>
              )}
            </div>
            {Array.isArray(sitemapsData.searchConsole?.gscSitemaps) && sitemapsData.searchConsole.gscSitemaps.length > 1 && (
              <details style={{ marginTop: '10px', fontSize: '12px', color: '#4B5563' }}>
                <summary style={{ cursor: 'pointer', fontWeight: 700, color: '#1E293B' }}>
                  View all {sitemapsData.searchConsole.gscSitemaps.length} Search Console sitemaps
                </summary>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '8px' }}>
                  {sitemapsData.searchConsole.gscSitemaps.map((sm: any) => (
                    <span key={sm.path} className={`sh-pill ${Number(sm.errors || 0) === 0 ? 'ok' : 'err'}`}>
                      {String(sm.path || '').replace('https://lucohire.com/', '')}: {Number(sm.submitted || 0).toLocaleString('en-IN')} URLs ({Number(sm.errors || 0) === 0 ? 'Success' : `${sm.errors} errors`})
                    </span>
                  ))}
                </div>
              </details>
            )}
          </div>

          <div className="sh-card">
            <div className="sh-toolbar">
              <div style={{ minWidth: 0 }}>
                <h3 style={{ margin: 0, fontSize: '15px', fontWeight: 800 }}>3. Indexing API Queue &amp; Log</h3>
                <div style={{ fontSize: '12px', color: '#6B7280', marginTop: '3px', display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
                  <span>New Jobs (24h): <strong>{Number(sitemapsData.indexingApi?.newJobs24h || 0).toLocaleString('en-IN')}</strong></span>
                  <span>&middot;</span>
                  <span>Sent Today: <strong>{Number(sitemapsData.indexingApi?.sentToday ?? sitemapsData.indexingApi?.quotaUsedToday ?? 0).toLocaleString('en-IN')} / {sitemapsData.indexingApi?.dailyQuota || 200}</strong></span>
                  <span>&middot;</span>
                  <span>Pending Queue: <strong>{Number(sitemapsData.indexingApi?.pendingQueueCount || 0).toLocaleString('en-IN')}</strong></span>
                  <span>&middot;</span>
                  <span>Failed: <strong>{Number(sitemapsData.indexingApi?.failedQueueCount || 0).toLocaleString('en-IN')}</strong></span>
                  <span>&middot;</span>
                  <span>URL_DELETED Sent: <strong>{Number(sitemapsData.indexingApi?.deletedSentTotal || 0).toLocaleString('en-IN')}</strong></span>
                  <span>&middot;</span>
                  <span>Google SA: <strong>{sitemapsData.indexingApi?.googleConfigured ? 'Connected' : 'IndexNow Active'}</strong></span>
                </div>
              </div>
              <div className="sh-filter-group">
                <select
                  className="sh-select"
                  value={logTypeFilter}
                  onChange={(e) => {
                    setLogTypeFilter(e.target.value);
                    setLogPage(1);
                  }}
                >
                  <option value="all">All Types</option>
                  <option value="URL_UPDATED">URL_UPDATED (New Jobs)</option>
                  <option value="URL_DELETED">URL_DELETED (Expired Jobs)</option>
                </select>
                <select
                  className="sh-select"
                  value={logStatusFilter}
                  onChange={(e) => {
                    setLogStatusFilter(e.target.value);
                    setLogPage(1);
                  }}
                >
                  <option value="all">All Statuses</option>
                  <option value="SUCCESS">Success / Sent</option>
                  <option value="PENDING">Pending / Quota Queued</option>
                  <option value="FAILED">Failed</option>
                </select>
                <button
                  type="button"
                  className="sh-btn primary"
                  onClick={async () => {
                    try {
                      const out = await processSeoIndexingQueue();
                      showToast(`Processed ${out.processed} items (${out.succeeded} ok, ${out.failed} failed)`);
                      loadSitemaps();
                    } catch (e: any) {
                      showToast(e.message);
                    }
                  }}
                >
                  Process Pending Queue
                </button>
              </div>
            </div>
            <div className="sh-table-wrap">
              <table className="sh-table">
                <thead>
                  <tr>
                    <th>URL / Job ID</th>
                    <th>Type</th>
                    <th>Status</th>
                    <th>Attempts</th>
                    <th>Time</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {pagedLogs.length === 0 ? (
                    <tr><td colSpan={6} style={{ color: '#6B7280', textAlign: 'center', padding: '18px' }}>No indexing queue entries match this filter.</td></tr>
                  ) : (
                    pagedLogs.map((row: any) => (
                      <tr key={row.id}>
                        <td>
                          <a href={row.url} target="_blank" rel="noreferrer" className="sh-url-link" title={row.url}>
                            <span className="sh-url-link-text">{row.url}</span> <ExternalLink size={11} style={{ flexShrink: 0 }} />
                          </a>
                        </td>
                        <td><span className={`sh-pill ${row.type === 'URL_DELETED' ? 'warn' : 'ok'}`}>{row.type}</span></td>
                        <td><span className={`sh-pill ${row.status === 'SUCCESS' || row.status === 'INDEXNOW_SENT' ? 'ok' : row.status === 'FAILED' ? 'err' : 'warn'}`}>{row.status}</span></td>
                        <td>{row.attempts}</td>
                        <td style={{ whiteSpace: 'nowrap' }}>{(row.updated_at || row.created_at) ? new Date(row.updated_at || row.created_at).toLocaleString() : '—'}</td>
                        <td>
                          {row.status === 'FAILED' && (
                            <button
                              type="button"
                              className="sh-btn"
                              onClick={async () => {
                                await retrySeoIndexingLog(row.id);
                                showToast('Retry queued & processed');
                                loadSitemaps();
                              }}
                            >
                              <RotateCcw size={12} /> Retry
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <SeoPaginationBar
              page={safeLogPage}
              totalPages={logTotalPages}
              totalItems={filteredLogs.length}
              pageSize={PAGE_SIZE}
              itemLabel="log entries"
              onPageChange={setLogPage}
            />
          </div>
        </div>
      )}

      {/* TAB 6: TECHNICAL */}
      {tab === 'technical' && (
        <div className="sh-stack">
          <div className="sh-card">
            <div className="sh-toolbar">
              <h3 style={{ margin: 0, fontSize: '15px', fontWeight: 800 }}>Technical Crawl, Robots, 410 &amp; PageSpeed</h3>
              <div className="sh-filter-group">
                <span className="sh-pill ok">PageSpeed Auto-Run: Weekly (Every 7 days)</span>
                <button
                  type="button"
                  className="sh-btn primary"
                  disabled={techBusy}
                  onClick={async () => {
                    setTechBusy(true);
                    try {
                      await runSeoTechnicalCheck();
                      showToast('Live technical crawl check complete!');
                      loadTechnical();
                    } catch (e: any) {
                      showToast(e.message);
                    } finally {
                      setTechBusy(false);
                    }
                  }}
                >
                  <ShieldCheck size={13} /> {techBusy ? 'Running Crawl Check...' : 'Run Crawl Audit'}
                </button>
                <button
                  type="button"
                  className="sh-btn"
                  disabled={speedBusy}
                  onClick={async () => {
                    setSpeedBusy(true);
                    try {
                      await runSeoPageSpeedCheck();
                      showToast('Mobile PageSpeed audit complete!');
                      loadTechnical();
                    } catch (e: any) {
                      showToast(e.message);
                    } finally {
                      setSpeedBusy(false);
                    }
                  }}
                >
                  <Globe size={13} /> {speedBusy ? 'Testing PageSpeed...' : 'Run Mobile PageSpeed'}
                </button>
              </div>
            </div>

            {techData?.crawl && (
              <div className="sh-stack">
                <div>
                  <div style={{ fontSize: '13px', fontWeight: 700, marginBottom: '6px' }}>
                    robots.txt (HTTP {techData.crawl.robots?.statusCode})
                  </div>
                  <pre className="sh-pre">{techData.crawl.robots?.content || 'Not checked yet'}</pre>
                </div>

                <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', fontSize: '13px' }}>
                  <span className={`sh-pill ${noindexList.length === 0 ? 'ok' : 'err'}`}>
                    Noindex Mistakes: {noindexList.length}
                  </span>
                  <span className={`sh-pill ${brokenList.length === 0 ? 'ok' : 'err'}`}>
                    Broken Internal Links: {brokenList.length}
                  </span>
                  <span className="sh-pill info">
                    Total Expired in DB: {Number(techData.crawl.expiredAudit?.totalExpiredInDb || techData.crawl.expiredAudit?.sampledExpired || 0).toLocaleString('en-IN')} ({Number(techData.crawl.expiredAudit?.expiredInSitemapCount || 0).toLocaleString('en-IN')} in sitemap)
                  </span>
                  <span className={`sh-pill ${(techData.crawl.expiredAudit?.returning200Count || 0) === 0 ? 'ok' : 'err'}`}>
                    Live HTTP 410 Verified: {techData.crawl.expiredAudit?.returning410Count || 0} / {techData.crawl.expiredAudit?.verifiedHttpCount || techData.crawl.expiredAudit?.sampledExpired || 0}
                    {(techData.crawl.expiredAudit?.returning200Count || 0) > 0 && ` (ERROR: ${techData.crawl.expiredAudit.returning200Count} returning 200)`}
                  </span>
                </div>
              </div>
            )}

            {noindexList.length > 0 && (
              <div style={{ display: 'grid', gap: '8px' }}>
                <h4 style={{ margin: '4px 0 0', fontSize: '14px', fontWeight: 800, color: '#DC2626' }}>
                  Noindex Mistakes ({noindexList.length})
                </h4>
                <div className="sh-table-wrap">
                  <table className="sh-table">
                    <thead>
                      <tr>
                        <th>URL</th>
                        <th>Issue</th>
                        <th>Checked</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pagedNoindex.map((it: any, idx: number) => (
                        <tr key={`${it.url}-${idx}`}>
                          <td><a href={it.url} target="_blank" rel="noreferrer" className="sh-url-link">{it.url}</a></td>
                          <td>{it.reason}</td>
                          <td style={{ whiteSpace: 'nowrap' }}>{it.checkedAt ? new Date(it.checkedAt).toLocaleString() : '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <SeoPaginationBar
                  page={safeNoindexPage}
                  totalPages={noindexTotalPages}
                  totalItems={noindexList.length}
                  pageSize={PAGE_SIZE}
                  itemLabel="issues"
                  onPageChange={setNoindexPage}
                />
              </div>
            )}

            {brokenList.length > 0 && (
              <div style={{ display: 'grid', gap: '8px' }}>
                <h4 style={{ margin: '4px 0 0', fontSize: '14px', fontWeight: 800, color: '#DC2626' }}>
                  Broken Internal Links ({brokenList.length})
                </h4>
                <div className="sh-table-wrap">
                  <table className="sh-table">
                    <thead>
                      <tr>
                        <th>Broken URL</th>
                        <th>Source Page</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pagedBroken.map((it: any, idx: number) => (
                        <tr key={`${it.url}-${idx}`}>
                          <td><a href={it.url} target="_blank" rel="noreferrer" className="sh-url-link">{it.url}</a></td>
                          <td>{it.sourcePage}</td>
                          <td><span className="sh-pill err">{it.statusCode}</span></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <SeoPaginationBar
                  page={safeBrokenPage}
                  totalPages={brokenTotalPages}
                  totalItems={brokenList.length}
                  pageSize={PAGE_SIZE}
                  itemLabel="links"
                  onPageChange={setBrokenPage}
                />
              </div>
            )}

            {expired200List.length > 0 && (
              <div style={{ display: 'grid', gap: '8px' }}>
                <h4 style={{ margin: '4px 0 0', fontSize: '14px', fontWeight: 800, color: '#DC2626' }}>
                  Expired Jobs Returning 200 ({expired200List.length})
                </h4>
                <div className="sh-table-wrap">
                  <table className="sh-table">
                    <thead>
                      <tr>
                        <th>Job ID</th>
                        <th>URL</th>
                        <th>HTTP Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pagedExpired200.map((it: any) => (
                        <tr key={it.id}>
                          <td>#{it.id}</td>
                          <td><a href={it.url} target="_blank" rel="noreferrer" className="sh-url-link">{it.url}</a></td>
                          <td><span className="sh-pill err">{it.statusCode}</span></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <SeoPaginationBar
                  page={safeExpired200Page}
                  totalPages={expired200TotalPages}
                  totalItems={expired200List.length}
                  pageSize={PAGE_SIZE}
                  itemLabel="mistakes"
                  onPageChange={setExpired200Page}
                />
              </div>
            )}

            {allSpeedResults.length > 0 && (
              <div style={{ display: 'grid', gap: '8px' }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '8px', marginTop: '8px' }}>
                  <h4 style={{ margin: 0, fontSize: '14px', fontWeight: 800 }}>Mobile PageSpeed Insights Scores</h4>
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' }}>
                    <span className="sh-pill ok">Weekly Auto-Check: ON (Every 7 days)</span>
                    <span style={{ fontSize: '12px', color: '#4B5563', fontWeight: 600 }}>
                      Last Checked: {techData?.pagespeed?.checkedAt ? new Date(techData.pagespeed.checkedAt).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'Not yet run'}
                    </span>
                  </div>
                </div>
                <div className="sh-table-wrap">
                  <table className="sh-table">
                    <thead>
                      <tr>
                        <th>Template</th>
                        <th>URL</th>
                        <th>Mobile Score</th>
                        <th>LCP</th>
                        <th>CLS</th>
                        <th>Check Date</th>
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pagedSpeedResults.map((r: any) => (
                        <tr key={r.key}>
                          <td><strong>{r.label}</strong></td>
                          <td>
                            <a href={r.url} target="_blank" rel="noreferrer" className="sh-url-link" title={r.url}>
                              <span className="sh-url-link-text">{r.url}</span> <ExternalLink size={11} style={{ flexShrink: 0 }} />
                            </a>
                          </td>
                          <td>
                            <span className={`sh-pill wrap ${r.score === null ? 'warn' : r.score >= 80 ? 'ok' : 'err'}`}>
                              {r.score !== null ? `${r.score}/100` : formatPageSpeedError(r.error)}
                            </span>
                          </td>
                          <td style={{ whiteSpace: 'nowrap' }}>{r.lcp || '—'}</td>
                          <td style={{ whiteSpace: 'nowrap' }}>{r.cls || '—'}</td>
                          <td style={{ whiteSpace: 'nowrap' }}>
                            {techData?.pagespeed?.checkedAt ? new Date(techData.pagespeed.checkedAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'}
                          </td>
                          <td>
                            <a
                              href={`https://pagespeed.web.dev/analysis?url=${encodeURIComponent(r.url)}`}
                              target="_blank"
                              rel="noreferrer"
                              className="sh-btn"
                            >
                              Open Report <ExternalLink size={12} />
                            </a>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <SeoPaginationBar
                  page={safeSpeedPage}
                  totalPages={speedTotalPages}
                  totalItems={allSpeedResults.length}
                  pageSize={PAGE_SIZE}
                  itemLabel="templates"
                  onPageChange={setSpeedPage}
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* JOB PAGE SEO PREVIEW MODAL */}
      {previewRow && (
        <div className="sh-modal-backdrop" onClick={() => setPreviewRow(null)}>
          <div className="sh-modal" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 800 }}>Job SEO Metadata Preview (#{previewRow.id})</h3>
              <button type="button" className="sh-btn" onClick={() => setPreviewRow(null)}><X size={14} /></button>
            </div>
            <div style={{ fontSize: '13px', display: 'grid', gap: '8px' }}>
              <div>
                <strong>Title Tag ({previewRow.preview?.titleLen} chars):</strong>
                <div style={{ color: '#1D4ED8', marginTop: '2px', wordBreak: 'break-word' }}>{previewRow.preview?.titleTag}</div>
              </div>
              <div>
                <strong>Meta Description ({previewRow.preview?.metaLen} chars):</strong>
                <div style={{ color: '#374151', marginTop: '2px', wordBreak: 'break-word' }}>{previewRow.preview?.metaDescription}</div>
              </div>
              <div>
                <strong>Self-Canonical URL:</strong>
                <div style={{ color: '#047857', marginTop: '2px', wordBreak: 'break-all' }}>{previewRow.preview?.canonicalUrl}</div>
              </div>
              <div>
                <strong>Headings Structure:</strong>
                <div style={{ marginTop: '4px', wordBreak: 'break-word' }}>
                  <code>H1:</code> {previewRow.preview?.headings?.h1}<br />
                  <code>H2s:</code> {(previewRow.preview?.headings?.h2s || []).join(' · ')}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
