import React, { useEffect, useState } from 'react';
import { Activity, AlertTriangle, Bell, CheckCircle2, Copy, DollarSign, Download, ExternalLink, FileText, Globe, Layers, Link2, Plus, RefreshCw, Search, Share2, ShieldCheck, Sparkles, TrendingUp, Upload } from 'lucide-react';
import {
  createGrowthBacklink,
  downloadGrowthBacklinksCsv,
  downloadGrowthContentPagesCsv,
  downloadGrowthKeywordsCsv,
  downloadGrowthRevenueCsv,
  fetchGrowthBacklinks,
  fetchGrowthCompetitorGap,
  fetchGrowthContentPages,
  fetchGrowthDistribution,
  fetchGrowthKeywords,
  fetchGrowthProgrammaticPages,
  fetchGrowthRevenue,
  fetchGrowthWeeklyHealth,
  generateGrowthContentPages,
  generateGrowthDistributionDrafts,
  importGscBacklinksCsv,
  recalculateGrowthProgrammaticPages,
  runGrowthCompetitorGapAudit,
  runGrowthWeeklyHealthCheck,
  seedGrowthBacklinks,
  syncGrowthBrandAlerts,
  syncGrowthKeywords,
  syncGrowthRazorpayRevenue,
  updateGrowthBacklink,
  updateGrowthBrandAlert,
  updateGrowthDistributionDraft,
  verifyGrowthBacklink,
} from '../api';
import './AdminGrowthOsView.css';

const PAGE_SIZE = 20;

export default function AdminGrowthOsView() {
  const [subTab, setSubTab] = useState<'keywords' | 'pages' | 'content' | 'health' | 'backlinks' | 'distribution' | 'revenue'>('keywords');

  // Phase 2: Keyword Discovery state
  const [items, setItems] = useState<any[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [runs, setRuns] = useState<any[]>([]);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, totalItems: 0 });
  const [intent, setIntent] = useState('all');
  const [source, setSource] = useState('all');
  const [sort, setSort] = useState('signal');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);

  // Phase 3: Programmatic Pages state
  const [pagesItems, setPagesItems] = useState<any[]>([]);
  const [pagesSummary, setPagesSummary] = useState<any>(null);
  const [pagesPagination, setPagesPagination] = useState({ page: 1, totalPages: 1, totalItems: 0 });
  const [pageTypeFilter, setPageTypeFilter] = useState('all');
  const [pageStatusFilter, setPageStatusFilter] = useState('all');
  const [pageSort, setPageSort] = useState<'desc' | 'asc'>('desc');
  const [pageSearch, setPageSearch] = useState('');
  const [pagesLoading, setPagesLoading] = useState(false);
  const [recalcBusy, setRecalcBusy] = useState(false);
  const [lastP3RunId, setLastP3RunId] = useState<string>('');

  // Phase 4: Content Pages (160) state
  const [contentItems, setContentItems] = useState<any[]>([]);
  const [contentSummary, setContentSummary] = useState<any>(null);
  const [contentRuns, setContentRuns] = useState<any[]>([]);
  const [contentPagination, setContentPagination] = useState({ page: 1, totalPages: 1, totalItems: 0 });
  const [contentTypeFilter, setContentTypeFilter] = useState('all');
  const [contentStatusFilter, setContentStatusFilter] = useState('all');
  const [contentSearch, setContentSearch] = useState('');
  const [contentLoading, setContentLoading] = useState(false);
  const [contentGenerating, setContentGenerating] = useState(false);

  // Phase 5: Weekly Health Check state
  const [healthLatest, setHealthLatest] = useState<any>(null);
  const [healthHistory, setHealthHistory] = useState<any[]>([]);
  const [healthSchedule, setHealthSchedule] = useState<any>(null);
  const [healthLoading, setHealthLoading] = useState(false);
  const [healthRunning, setHealthRunning] = useState(false);
  const [healthSection, setHealthSection] = useState<'all' | 'pagespeed' | 'brokenLinks' | 'sitemaps' | 'schema'>('all');

  // Phase 6: Backlinks (100+) & Competitor Gap Research state
  const [p6View, setP6View] = useState<'backlinks' | 'competitors'>('backlinks');
  const [p6CompFocus, setP6CompFocus] = useState<'all' | 'table' | 'gaps'>('all');
  const [blItems, setBlItems] = useState<any[]>([]);
  const [blSummary, setBlSummary] = useState<any>(null);
  const [blPagination, setBlPagination] = useState({ page: 1, totalPages: 1, totalItems: 0 });
  const [blCategory, setBlCategory] = useState('all');
  const [blStatus, setBlStatus] = useState('all');
  const [blSearch, setBlSearch] = useState('');
  const [blLoading, setBlLoading] = useState(false);
  const [blVerifyingId, setBlVerifyingId] = useState<number | null>(null);
  const [blLiveUrlDrafts, setBlLiveUrlDrafts] = useState<Record<number, string>>({});
  const [showAddBacklink, setShowAddBacklink] = useState(false);
  const [newBlForm, setNewBlForm] = useState({
    siteName: '',
    opportunityUrl: '',
    category: 'Guest Post (Write for Us)',
    targetLucohireUrl: '/resume-check',
    liveBacklinkUrl: '',
  });
  const [showGscImport, setShowGscImport] = useState(false);
  const [gscCsvText, setGscCsvText] = useState('');
  const [compData, setCompData] = useState<any>(null);
  const [compRunning, setCompRunning] = useState(false);

  // Phase 7: Content Distribution & Brand Alerts state
  const [p7View, setP7View] = useState<'drafts' | 'alerts'>('drafts');
  const [distData, setDistData] = useState<any>(null);
  const [distWeekFilter, setDistWeekFilter] = useState('all');
  const [distStatusFilter, setDistStatusFilter] = useState('all');
  const [distSearch, setDistSearch] = useState('');
  const [distLoading, setDistLoading] = useState(false);
  const [distGenerating, setDistGenerating] = useState(false);
  const [activeChannels, setActiveChannels] = useState<Record<number, 'linkedin' | 'instagram' | 'quora' | 'medium'>>({});
  const [rssDrafts, setRssDrafts] = useState<Record<number, string>>({});
  const [postedUrlDrafts, setPostedUrlDrafts] = useState<Record<number, { linkedin?: string; medium?: string }>>({});

  // Phase 8: Conversion Funnel & Real Razorpay Revenue state
  const [p8View, setP8View] = useState<'pages' | 'ledger'>('pages');
  const [p8CardFilter, setP8CardFilter] = useState<'all_pages' | 'signups' | 'resume' | 'checkouts' | 'captured' | 'revenue'>('all_pages');
  const [revData, setRevData] = useState<any>(null);
  const [revSearch, setRevSearch] = useState('');
  const [revLoading, setRevLoading] = useState(false);
  const [revSyncing, setRevSyncing] = useState(false);
  const [showDbOrders, setShowDbOrders] = useState(false);

  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 4500);
  };

  const loadKeywords = async (
    page = 1,
    overrides?: { intent?: string; source?: string; sort?: string; search?: string }
  ) => {
    setLoading(true);
    try {
      const res = await fetchGrowthKeywords({
        page,
        pageSize: PAGE_SIZE,
        intent: overrides?.intent ?? intent,
        source: overrides?.source ?? source,
        sort: overrides?.sort ?? sort,
        search: overrides?.search ?? search,
      });
      setItems(res.items || []);
      setSummary(res.summary || null);
      setRuns(res.runs || []);
      setPagination(res.pagination || { page, totalPages: 1, totalItems: 0 });
    } catch (e: any) {
      showToast(e.message || 'Failed to load keywords');
    } finally {
      setLoading(false);
    }
  };

  const loadProgrammaticPages = async (
    page = 1,
    overrides?: { pageType?: string; status?: string; sort?: 'asc' | 'desc'; search?: string }
  ) => {
    setPagesLoading(true);
    try {
      const res = await fetchGrowthProgrammaticPages({
        page,
        pageSize: PAGE_SIZE,
        pageType: overrides?.pageType ?? pageTypeFilter,
        status: overrides?.status ?? pageStatusFilter,
        sort: overrides?.sort ?? pageSort,
        search: overrides?.search ?? pageSearch,
      });
      setPagesItems(res.items || []);
      setPagesSummary(res.summary || null);
      setPagesPagination(res.pagination || { page, totalPages: 1, totalItems: 0 });
    } catch (e: any) {
      showToast(e.message || 'Failed to load programmatic pages');
    } finally {
      setPagesLoading(false);
    }
  };

  const loadContentPages = async (
    page = 1,
    overrides?: { pageType?: string; qualityStatus?: string; search?: string }
  ) => {
    setContentLoading(true);
    try {
      const res = await fetchGrowthContentPages({
        page,
        pageSize: PAGE_SIZE,
        pageType: overrides?.pageType ?? contentTypeFilter,
        qualityStatus: overrides?.qualityStatus ?? contentStatusFilter,
        search: overrides?.search ?? contentSearch,
      });
      setContentItems(res.items || []);
      setContentSummary(res.summary || null);
      setContentRuns(res.runs || []);
      setContentPagination(res.pagination || { page, totalPages: 1, totalItems: 0 });
    } catch (e: any) {
      showToast(e.message || 'Failed to load content pages');
    } finally {
      setContentLoading(false);
    }
  };

  const loadWeeklyHealth = async () => {
    setHealthLoading(true);
    try {
      const res = await fetchGrowthWeeklyHealth(12);
      setHealthLatest(res.latestReport || null);
      setHealthHistory(res.history || []);
      setHealthSchedule(res.scheduleInfo || null);
    } catch (e: any) {
      showToast(e.message || 'Failed to load weekly health report');
    } finally {
      setHealthLoading(false);
    }
  };

  const handleRunWeeklyHealth = async () => {
    setHealthRunning(true);
    try {
      const res = await runGrowthWeeklyHealthCheck();
      showToast(`Weekly Health Check (${res.runId}): ${res.overallStatus} — PageSpeed ${res.pagespeedAvgScore}/100, ${res.brokenLinksCount} broken links, ${res.schemaErrorsCount} schema errors`);
      await loadWeeklyHealth();
    } catch (e: any) {
      showToast(e.message || 'Weekly health check failed');
    } finally {
      setHealthRunning(false);
    }
  };

  const loadBacklinks = async (
    page = 1,
    overrides?: { category?: string; status?: string; search?: string }
  ) => {
    setBlLoading(true);
    try {
      const res = await fetchGrowthBacklinks({
        page,
        pageSize: PAGE_SIZE,
        category: overrides?.category ?? blCategory,
        status: overrides?.status ?? blStatus,
        search: overrides?.search ?? blSearch,
      });
      setBlItems(res.items || []);
      setBlSummary(res.summary || null);
      setBlPagination(res.pagination || { page, totalPages: 1, totalItems: 0 });
    } catch (e: any) {
      showToast(e.message || 'Failed to load backlink opportunities');
    } finally {
      setBlLoading(false);
    }
  };

  const loadCompetitorGap = async () => {
    try {
      const res = await fetchGrowthCompetitorGap();
      setCompData(res);
    } catch (e: any) {
      showToast(e.message || 'Failed to load competitor gap report');
    }
  };

  const loadDistribution = async (
    page = 1,
    overrides?: { week?: string; status?: string; search?: string }
  ) => {
    setDistLoading(true);
    try {
      const res = await fetchGrowthDistribution({
        page,
        pageSize: 10,
        week: overrides?.week ?? distWeekFilter,
        status: overrides?.status ?? distStatusFilter,
        search: overrides?.search ?? distSearch,
      });
      setDistData(res);
    } catch (e: any) {
      showToast(e.message || 'Failed to load distribution drafts');
    } finally {
      setDistLoading(false);
    }
  };

  const handleGenerateDistribution = async (addMore = false) => {
    setDistGenerating(true);
    try {
      const res = await generateGrowthDistributionDrafts(addMore);
      showToast(`${res.notes || `Week ${res.weekKey}: ${res.currentWeekDrafts} drafts ready`} [${res.runId}]`);
      await loadDistribution(1);
    } catch (e: any) {
      showToast(e.message || 'Distribution draft generation failed');
    } finally {
      setDistGenerating(false);
    }
  };

  const loadRevenue = async (searchOverride?: string) => {
    setRevLoading(true);
    try {
      const res = await fetchGrowthRevenue(searchOverride ?? revSearch);
      setRevData(res);
    } catch (e: any) {
      showToast(e.message || 'Failed to load conversion & revenue report');
    } finally {
      setRevLoading(false);
    }
  };

  const handleSyncRazorpay = async () => {
    setRevSyncing(true);
    try {
      const res = await syncGrowthRazorpayRevenue();
      showToast(`${res.notes} [${res.runId}]`);
      await loadRevenue();
    } catch (e: any) {
      showToast(e.message || 'Razorpay revenue sync failed');
    } finally {
      setRevSyncing(false);
    }
  };

  useEffect(() => {
    loadKeywords(1);
    loadProgrammaticPages(1);
    loadContentPages(1);
    loadWeeklyHealth();
    loadBacklinks(1);
    loadCompetitorGap();
    loadDistribution(1);
    loadRevenue('');
  }, []);

  const handleSeedBacklinks = async () => {
    try {
      const res = await seedGrowthBacklinks();
      showToast(`Catalog synced (${res.runId}): ${res.totalOpportunities} opportunities available`);
      await loadBacklinks(1);
    } catch (e: any) {
      showToast(e.message || 'Failed to seed backlinks');
    }
  };

  const handleCreateBacklink = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await createGrowthBacklink(newBlForm);
      showToast('Backlink opportunity added cleanly');
      setShowAddBacklink(false);
      setNewBlForm({ siteName: '', opportunityUrl: '', category: 'Guest Post (Write for Us)', targetLucohireUrl: '/resume-check', liveBacklinkUrl: '' });
      await loadBacklinks(1);
    } catch (err: any) {
      showToast(err.message || 'Failed to add backlink');
    }
  };

  const handleVerifyBacklink = async (row: any) => {
    setBlVerifyingId(row.id);
    try {
      const draftUrl = (blLiveUrlDrafts[row.id] ?? row.live_backlink_url ?? '').trim();
      if (draftUrl && draftUrl !== row.live_backlink_url) {
        await updateGrowthBacklink(row.id, { liveBacklinkUrl: draftUrl });
      }
      const res = await verifyGrowthBacklink(row.id);
      showToast(res.verifiedLive ? `Verified LIVE ${res.relType} backlink on ${row.domain}!` : (res.notes || 'Not found live yet'));
      await loadBacklinks(blPagination.page);
    } catch (err: any) {
      showToast(err.message || 'Live backlink check failed');
    } finally {
      setBlVerifyingId(null);
    }
  };

  const handleRunCompetitorAudit = async () => {
    setCompRunning(true);
    try {
      const res = await runGrowthCompetitorGapAudit();
      showToast(`Competitor Audit (${res.runId}): ${res.competitorsSucceeded}/${res.competitorsCrawled} sites crawled, ${res.totalGapsFound} gaps identified`);
      await loadCompetitorGap();
    } catch (e: any) {
      showToast(e.message || 'Competitor audit failed');
    } finally {
      setCompRunning(false);
    }
  };

  const handleGenerateContentPages = async () => {
    setContentGenerating(true);
    try {
      const res = await generateGrowthContentPages();
      showToast(`Generated ${res.totalPages} content pages: ${res.passedPages}/${res.totalPages} PASS (${res.runId})`);
      await loadContentPages(1);
    } catch (e: any) {
      showToast(e.message || 'Content page generation failed');
    } finally {
      setContentGenerating(false);
    }
  };

  const handleSyncNow = async () => {
    setSyncing(true);
    try {
      const res = await syncGrowthKeywords();
      showToast(`Sync complete (${res.runId}): ${res.totalSaved} keywords saved (GSC: ${res.gscCount}, Search Box: ${res.searchBoxCount}, Job DB: ${res.jobDbCount})`);
      await loadKeywords(1);
    } catch (e: any) {
      showToast(e.message || 'Keyword sync failed');
    } finally {
      setSyncing(false);
    }
  };

  const handleRecalculatePages = async () => {
    setRecalcBusy(true);
    try {
      const res = await recalculateGrowthProgrammaticPages();
      if (res.runId) setLastP3RunId(res.runId);
      showToast(`Recalculated ${res.totalEvaluated} pages (${res.liveCount} Live 3+ jobs, ${res.skippedCount} Draft/Noindex <3) [${res.runId || 'OK'}]`);
      await loadProgrammaticPages(1);
    } catch (e: any) {
      showToast(e.message || 'Recalculation failed');
    } finally {
      setRecalcBusy(false);
    }
  };

  const totalKw = Number(summary?.totalKeywords || 0);
  const byIntent = summary?.byIntent || { Job: 0, Resume: 0, Salary: 0, Interview: 0 };
  const bySource = summary?.bySource || { gsc: 0, searchBox: 0, jobDb: 0 };
  const latestRun = summary?.latestRun || null;

  const p3TotalLive = Number(pagesSummary?.livePages || 0);
  const p3Draft = Number(pagesSummary?.draftNoindexPages || 0);
  const p3EmptyViolations = Number(pagesSummary?.emptyLiveViolations || 0);
  const p3LiveByType = pagesSummary?.liveByType || { city: 0, category: 0, category_city: 0, company: 0 };

  const p4Total = Number(contentSummary?.totalPages || 0);
  const p4Passed = Number(contentSummary?.passedPages || 0);
  const p4Failed = Number(contentSummary?.failedPages || 0);
  const p4DupFail = Number(contentSummary?.duplicateFailures || 0);
  const p4StuffFail = Number(contentSummary?.stuffingFailures || 0);
  const p4BrokenFail = Number(contentSummary?.brokenLinkFailures || 0);
  const p4AvgWords = Number(contentSummary?.avgWordCount || 0);
  const p4MaxSim = Number(contentSummary?.maxSimilarityObserved || 0);
  const p4ByType = contentSummary?.byType || {
    resume_example: 0,
    interview_questions: 0,
    salary_guide: 0,
    career_guide: 0,
  };
  const p4LatestRun = contentSummary?.latestRun || null;

  const hOverall = String(healthLatest?.overall_status || 'PENDING').toUpperCase();
  const hReport = healthLatest?.report_json || null;
  const hStatusColor = (st: string) =>
    st === 'GREEN'
      ? { bg: '#F0FDF4', border: '#86EFAC', text: '#15803D' }
      : { bg: '#FEF2F2', border: '#FCA5A5', text: '#DC2626' };

  const p6TotalOpps = Number(blSummary?.totalOpportunities || 0);
  const p6VerifiedReal = Number(blSummary?.verifiedRealBacklinks || 0);
  const p6OutreachSent = Number(blSummary?.outreachSentCount || 0);
  const p6CompCount = Array.isArray(compData?.competitors) ? compData.competitors.length : 0;
  const p6GapCount = Array.isArray(compData?.aggregatedGaps) ? compData.aggregatedGaps.length : 0;

  const contentTypeLabel = (pt: string) => {
    if (pt === 'resume_example') return 'Resume Example';
    if (pt === 'interview_questions') return 'Interview Q&A';
    if (pt === 'salary_guide') return 'Salary Guide';
    return 'Career Guide';
  };

  const intentClass = (val: string) => {
    const low = String(val || '').toLowerCase();
    if (low === 'resume') return 'resume';
    if (low === 'salary') return 'salary';
    if (low === 'interview') return 'interview';
    return 'job';
  };

  const sourceClass = (val: string) => {
    if (val === 'Google Search Console') return 'src-gsc';
    if (val === 'Website Search Box') return 'src-search';
    return 'src-db';
  };

  const pageTypeLabel = (pt: string) => {
    if (pt === 'category_city') return 'City + Category';
    if (pt === 'company') return 'Company';
    if (pt === 'city') return 'City';
    return 'Category';
  };

  const rawP8Pages: any[] = Array.isArray(revData?.pageReport) ? revData.pageReport : [];
  const filteredP8Pages = rawP8Pages
    .filter((r) => {
      if (p8CardFilter === 'signups') return Number(r.signups || 0) > 0;
      if (p8CardFilter === 'resume') return Number(r.resumeJourneys || 0) > 0;
      if (p8CardFilter === 'revenue') return Number(r.revenueInr || 0) > 0;
      return true;
    })
    .slice()
    .sort((a, b) => {
      if (p8CardFilter === 'signups') return Number(b.signups || 0) - Number(a.signups || 0);
      if (p8CardFilter === 'resume') return Number(b.resumeJourneys || 0) - Number(a.resumeJourneys || 0);
      if (p8CardFilter === 'revenue') return Number(b.revenueInr || 0) - Number(a.revenueInr || 0);
      return Number(b.revenueInr || 0) - Number(a.revenueInr || 0) || Number(b.visitors || 0) - Number(a.visitors || 0);
    });

  const rawP8Payments: any[] = Array.isArray(revData?.recentPayments) ? revData.recentPayments : [];
  const filteredP8Payments =
    p8CardFilter === 'captured'
      ? rawP8Payments.filter(
          (p) =>
            String(p.status || '').toLowerCase() === 'captured' &&
            !p.is_test_payment &&
            Number(p.amount_inr || 0) > 1 &&
            String(p.email || '').toLowerCase() !== 'void@razorpay.com'
        )
      : rawP8Payments;

  return (
    <div className="gos-wrap">
      {toast && <div className="gos-toast">{toast}</div>}

      {/* Top Sub-Navigation inside Growth OS */}
      <div className="gos-tabs">
        <button
          type="button"
          className={`gos-tab-btn ${subTab === 'keywords' ? 'active' : ''}`}
          onClick={() => setSubTab('keywords')}
        >
          <Sparkles size={14} /> Phase 2: Keyword Discovery ({totalKw.toLocaleString('en-IN')})
        </button>
        <button
          type="button"
          className={`gos-tab-btn ${subTab === 'pages' ? 'active' : ''}`}
          onClick={() => setSubTab('pages')}
        >
          <Layers size={14} /> Phase 3: City/Company ({p3TotalLive.toLocaleString('en-IN')})
        </button>
        <button
          type="button"
          className={`gos-tab-btn ${subTab === 'content' ? 'active' : ''}`}
          onClick={() => setSubTab('content')}
        >
          <FileText size={14} /> Phase 4: Content Pages ({p4Passed || 160})
        </button>
        <button
          type="button"
          className={`gos-tab-btn ${subTab === 'health' ? 'active' : ''}`}
          onClick={() => setSubTab('health')}
        >
          <Activity size={14} /> Phase 5: Weekly Health Check{' '}
          {healthLatest && (
            <span
              className={`gos-pill ${hOverall === 'GREEN' ? 'src-search' : 'salary'}`}
              style={{ marginLeft: 4, padding: '1px 7px', fontSize: '11px' }}
            >
              {hOverall}
            </span>
          )}
        </button>
        <button
          type="button"
          className={`gos-tab-btn ${subTab === 'backlinks' ? 'active' : ''}`}
          onClick={() => setSubTab('backlinks')}
        >
          <Link2 size={14} /> Phase 6: Backlinks ({p6TotalOpps || 105}) &amp; Competitors ({p6CompCount || 12})
        </button>
        <button
          type="button"
          className={`gos-tab-btn ${subTab === 'distribution' ? 'active' : ''}`}
          onClick={() => setSubTab('distribution')}
        >
          <Share2 size={14} /> Phase 7: Distribution ({distData?.summary?.currentWeekDrafts || 0}/5 Weekly)
        </button>
        <button
          type="button"
          className={`gos-tab-btn ${subTab === 'revenue' ? 'active' : ''}`}
          onClick={() => setSubTab('revenue')}
        >
          <TrendingUp size={14} /> Phase 8: Conversion &amp; Revenue (&#8377;{Number(revData?.summary?.realRevenueInr || 0).toLocaleString('en-IN')})
        </button>
      </div>

      {/* PHASE 2 TAB */}
      {subTab === 'keywords' && (
        <>
          <div className="gos-header">
            <div>
              <h2 style={{ margin: 0, fontSize: '19px', fontWeight: 800, color: '#111827', display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <Sparkles size={20} color="#4A3AE0" /> Growth OS &mdash; Keyword Discovery (Phase 2)
                <span className={`gos-pill ${totalKw >= 500 ? 'src-search' : 'salary'}`}>
                  {totalKw.toLocaleString('en-IN')} Keywords {totalKw >= 500 ? '· 500+ Goal Met' : ''}
                </span>
              </h2>
              <div style={{ fontSize: '12px', color: '#6B7280', marginTop: '4px' }}>
                Sources: Google Search Console API + Website Search Box + Job Database
                {latestRun ? ` · Latest Run: ${latestRun.run_id} (${new Date(latestRun.finished_at || latestRun.started_at).toLocaleString('en-IN')})` : ''}
              </div>
            </div>
            <div className="gos-actions">
              <button
                type="button"
                className="gos-btn"
                onClick={() => downloadGrowthKeywordsCsv({ intent, source, search }).catch((e) => showToast(e.message))}
              >
                <Download size={14} /> Export CSV
              </button>
              <button
                type="button"
                className="gos-btn primary"
                disabled={syncing}
                onClick={handleSyncNow}
              >
                <RefreshCw size={14} /> {syncing ? 'Syncing Sources...' : 'Sync Keywords Now'}
              </button>
            </div>
          </div>

          <div className="gos-kpi-grid">
            <button
              type="button"
              className={`gos-kpi-card ${intent === 'all' && source === 'all' ? 'active' : ''}`}
              onClick={() => {
                setIntent('all');
                setSource('all');
                loadKeywords(1, { intent: 'all', source: 'all' });
              }}
            >
              <span className="gos-kpi-label">Total Keywords</span>
              <span className="gos-kpi-value" style={{ color: totalKw >= 500 ? '#15803D' : '#111827' }}>
                {totalKw.toLocaleString('en-IN')}
              </span>
              <span className="gos-kpi-sub">
                GSC {bySource.gsc} · Search {bySource.searchBox} · DB {bySource.jobDb}
              </span>
            </button>

            {(['Job', 'Resume', 'Salary', 'Interview'] as const).map((it) => (
              <button
                key={it}
                type="button"
                className={`gos-kpi-card ${intent === it ? 'active' : ''}`}
                onClick={() => {
                  const next = intent === it ? 'all' : it;
                  setIntent(next);
                  loadKeywords(1, { intent: next });
                }}
              >
                <span className="gos-kpi-label">{it} Intent</span>
                <span className="gos-kpi-value">{Number(byIntent[it] || 0).toLocaleString('en-IN')}</span>
                <span className="gos-kpi-sub">Click to filter {it}</span>
              </button>
            ))}

            <button
              type="button"
              className={`gos-kpi-card ${source === 'Google Search Console' ? 'active' : ''}`}
              onClick={() => {
                const next = source === 'Google Search Console' ? 'all' : 'Google Search Console';
                setSource(next);
                loadKeywords(1, { source: next });
              }}
            >
              <span className="gos-kpi-label">GSC Real Queries</span>
              <span className="gos-kpi-value" style={{ color: '#1D4ED8' }}>
                {Number(bySource.gsc || 0).toLocaleString('en-IN')}
              </span>
              <span className="gos-kpi-sub">Search Analytics 90d</span>
            </button>
          </div>

          <div className="gos-card">
            <div className="gos-toolbar">
              <div className="gos-filters">
                <input
                  type="text"
                  className="gos-input"
                  placeholder="Search keyword or target page..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') loadKeywords(1); }}
                />
                <select
                  className="gos-select"
                  value={intent}
                  onChange={(e) => {
                    const v = e.target.value;
                    setIntent(v);
                    loadKeywords(1, { intent: v });
                  }}
                >
                  <option value="all">All Intents</option>
                  <option value="Job">Job Intent</option>
                  <option value="Resume">Resume Intent</option>
                  <option value="Salary">Salary Intent</option>
                  <option value="Interview">Interview Intent</option>
                </select>
                <select
                  className="gos-select"
                  value={source}
                  onChange={(e) => {
                    const v = e.target.value;
                    setSource(v);
                    loadKeywords(1, { source: v });
                  }}
                >
                  <option value="all">All Sources</option>
                  <option value="Google Search Console">Google Search Console</option>
                  <option value="Website Search Box">Website Search Box</option>
                  <option value="Job Database">Job Database</option>
                </select>
                <select
                  className="gos-select"
                  value={sort}
                  onChange={(e) => {
                    const v = e.target.value;
                    setSort(v);
                    loadKeywords(1, { sort: v });
                  }}
                >
                  <option value="signal">Sort: Highest Demand</option>
                  <option value="impressions">Sort: GSC Impressions</option>
                  <option value="newest">Sort: Newest Date</option>
                  <option value="alpha">Sort: Keyword A–Z</option>
                </select>
                <button type="button" className="gos-btn primary" onClick={() => loadKeywords(1)}>
                  <Search size={13} /> Filter
                </button>
              </div>
              <span style={{ fontSize: '12px', color: '#6B7280' }}>
                {loading ? 'Loading...' : `${pagination.totalItems.toLocaleString('en-IN')} matching keywords`}
              </span>
            </div>

            <div className="gos-table-wrap">
              <table className="gos-table">
                <thead>
                  <tr>
                    <th>Keyword</th>
                    <th>Intent</th>
                    <th>Source</th>
                    <th>Page</th>
                    <th>Signal / Metrics</th>
                    <th>Date</th>
                  </tr>
                </thead>
                <tbody>
                  {items.length === 0 ? (
                    <tr>
                      <td colSpan={6} style={{ textAlign: 'center', color: '#6B7280', padding: '20px' }}>
                        No keywords found for current filters. Click &ldquo;Sync Keywords Now&rdquo; to populate.
                      </td>
                    </tr>
                  ) : (
                    items.map((row: any) => (
                      <tr key={row.id}>
                        <td><strong>{row.keyword}</strong></td>
                        <td><span className={`gos-pill ${intentClass(row.intent)}`}>{row.intent}</span></td>
                        <td><span className={`gos-pill ${sourceClass(row.source)}`}>{row.source}</span></td>
                        <td>
                          <a href={row.fullUrl} target="_blank" rel="noreferrer" className="gos-url-link" title={row.fullUrl}>
                            <span className="gos-url-text">{row.page_url || '/'}</span>
                            <ExternalLink size={11} style={{ flexShrink: 0 }} />
                          </a>
                        </td>
                        <td style={{ whiteSpace: 'nowrap', fontSize: '12px', color: '#374151' }}>
                          {row.source === 'Google Search Console'
                            ? `${Number(row.impressions || 0).toLocaleString('en-IN')} impr · ${Number(row.clicks || 0)} clicks (Pos ${row.avg_position || '—'})`
                            : row.source === 'Website Search Box'
                              ? `${Number(row.search_volume_signal || 1).toLocaleString('en-IN')} site searches`
                              : `${Number(row.search_volume_signal || 0).toLocaleString('en-IN')} matching jobs`}
                        </td>
                        <td style={{ whiteSpace: 'nowrap' }}>{row.discovered_date}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="gos-pagination">
              <span style={{ fontSize: '12.5px', color: '#4B5563' }}>
                Page {pagination.page} of {pagination.totalPages} ({pagination.totalItems.toLocaleString('en-IN')} keywords · {PAGE_SIZE}/page)
              </span>
              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="gos-page-btn"
                  disabled={pagination.page <= 1}
                  onClick={() => loadKeywords(pagination.page - 1)}
                >
                  Prev
                </button>
                <button type="button" className="gos-page-btn active">{pagination.page}</button>
                <button
                  type="button"
                  className="gos-page-btn"
                  disabled={pagination.page >= pagination.totalPages}
                  onClick={() => loadKeywords(pagination.page + 1)}
                >
                  Next
                </button>
              </div>
            </div>
          </div>

          {runs.length > 0 && (
            <div className="gos-card">
              <h3 style={{ margin: 0, fontSize: '14px', fontWeight: 800 }}>Recent Discovery Runs</h3>
              <div className="gos-table-wrap">
                <table className="gos-table" style={{ minWidth: '640px' }}>
                  <thead>
                    <tr>
                      <th>Run ID</th>
                      <th>Trigger</th>
                      <th>GSC</th>
                      <th>Search Box</th>
                      <th>Job DB</th>
                      <th>Saved Total</th>
                      <th>Status</th>
                      <th>Finished</th>
                    </tr>
                  </thead>
                  <tbody>
                    {runs.map((r: any) => (
                      <tr key={r.run_id}>
                        <td><code>{r.run_id}</code></td>
                        <td>{r.trigger_type}</td>
                        <td>{Number(r.gsc_count || 0)}</td>
                        <td>{Number(r.search_box_count || 0)}</td>
                        <td>{Number(r.job_db_count || 0)}</td>
                        <td><strong>{Number(r.total_saved || 0)}</strong></td>
                        <td><span className={`gos-pill ${r.status === 'SUCCESS' ? 'src-search' : 'salary'}`}>{r.status}</span></td>
                        <td style={{ whiteSpace: 'nowrap' }}>{r.finished_at ? new Date(r.finished_at).toLocaleString('en-IN') : 'Running'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {/* PHASE 3 TAB: JOB, LOCATION & COMPANY PROGRAMMATIC PAGES */}
      {subTab === 'pages' && (
        <>
          <div className="gos-header">
            <div>
              <h2 style={{ margin: 0, fontSize: '19px', fontWeight: 800, color: '#111827', display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <Layers size={20} color="#4A3AE0" /> Phase 3 &mdash; Job, Location &amp; Company Pages (3+ Rule)
                <span className={`gos-pill ${p3EmptyViolations === 0 ? 'src-search' : 'salary'}`}>
                  {p3EmptyViolations === 0 ? '0 Empty Live Pages · Strict 3+ Rule PASS' : `${p3EmptyViolations} Violations`}
                </span>
              </h2>
              <div style={{ fontSize: '12px', color: '#6B7280', marginTop: '4px' }}>
                Patterns: /jobs-in-{'{city}'}, /{'{category}'}-jobs, /{'{category}'}-jobs-in-{'{city}'}, /company-{'{company}'}-jobs
                {lastP3RunId ? ` · Run ID: ${lastP3RunId}` : ''}
                {pagesSummary?.latestRecalculatedAt ? ` · Last Recalculated: ${new Date(pagesSummary.latestRecalculatedAt).toLocaleString('en-IN')}` : ''}
              </div>
            </div>
            <div className="gos-actions">
              <button
                type="button"
                className="gos-btn primary"
                disabled={recalcBusy}
                onClick={handleRecalculatePages}
              >
                <RefreshCw size={14} /> {recalcBusy ? 'Recalculating All Pages...' : 'Recalculate All Pages'}
              </button>
            </div>
          </div>

          <div className="gos-kpi-grid">
            <button
              type="button"
              className={`gos-kpi-card ${pageTypeFilter === 'all' && pageStatusFilter === 'LIVE' ? 'active' : ''}`}
              onClick={() => {
                setPageTypeFilter('all');
                setPageStatusFilter('LIVE');
                loadProgrammaticPages(1, { pageType: 'all', status: 'LIVE' });
              }}
            >
              <span className="gos-kpi-label">Live Pages (3+ Jobs)</span>
              <span className="gos-kpi-value" style={{ color: '#15803D' }}>{p3TotalLive.toLocaleString('en-IN')}</span>
              <span className="gos-kpi-sub">All guaranteed 3+ real jobs</span>
            </button>

            <button
              type="button"
              className={`gos-kpi-card ${pageTypeFilter === 'city' ? 'active' : ''}`}
              onClick={() => {
                const next = pageTypeFilter === 'city' ? 'all' : 'city';
                setPageTypeFilter(next);
                loadProgrammaticPages(1, { pageType: next });
              }}
            >
              <span className="gos-kpi-label">City Pages</span>
              <span className="gos-kpi-value">{Number(p3LiveByType.city || 0).toLocaleString('en-IN')}</span>
              <span className="gos-kpi-sub">/jobs-in-{'{city}'}</span>
            </button>

            <button
              type="button"
              className={`gos-kpi-card ${pageTypeFilter === 'category' ? 'active' : ''}`}
              onClick={() => {
                const next = pageTypeFilter === 'category' ? 'all' : 'category';
                setPageTypeFilter(next);
                loadProgrammaticPages(1, { pageType: next });
              }}
            >
              <span className="gos-kpi-label">Category Pages</span>
              <span className="gos-kpi-value">{Number(p3LiveByType.category || 0).toLocaleString('en-IN')}</span>
              <span className="gos-kpi-sub">/{'{category}'}-jobs</span>
            </button>

            <button
              type="button"
              className={`gos-kpi-card ${pageTypeFilter === 'category_city' ? 'active' : ''}`}
              onClick={() => {
                const next = pageTypeFilter === 'category_city' ? 'all' : 'category_city';
                setPageTypeFilter(next);
                loadProgrammaticPages(1, { pageType: next });
              }}
            >
              <span className="gos-kpi-label">Category + City</span>
              <span className="gos-kpi-value">{Number(p3LiveByType.category_city || 0).toLocaleString('en-IN')}</span>
              <span className="gos-kpi-sub">/{'{cat}'}-jobs-in-{'{city}'}</span>
            </button>

            <button
              type="button"
              className={`gos-kpi-card ${pageTypeFilter === 'company' ? 'active' : ''}`}
              onClick={() => {
                const next = pageTypeFilter === 'company' ? 'all' : 'company';
                setPageTypeFilter(next);
                loadProgrammaticPages(1, { pageType: next });
              }}
            >
              <span className="gos-kpi-label">Company Pages</span>
              <span className="gos-kpi-value" style={{ color: '#4338CA' }}>{Number(p3LiveByType.company || 0).toLocaleString('en-IN')}</span>
              <span className="gos-kpi-sub">/company-{'{company}'}-jobs</span>
            </button>

            <button
              type="button"
              className={`gos-kpi-card ${pageStatusFilter === 'SKIPPED' ? 'active' : ''}`}
              onClick={() => {
                const next = pageStatusFilter === 'SKIPPED' ? 'all' : 'SKIPPED';
                setPageStatusFilter(next);
                loadProgrammaticPages(1, { status: next });
              }}
            >
              <span className="gos-kpi-label">Draft / Noindex (&lt;3)</span>
              <span className="gos-kpi-value" style={{ color: '#B45309' }}>{p3Draft.toLocaleString('en-IN')}</span>
              <span className="gos-kpi-sub">Excluded from Sitemap</span>
            </button>
          </div>

          {pagesSummary?.dbAudit && (
            <div className="gos-filter-bar" style={{ marginBottom: 14, background: '#EFF6FF', borderColor: '#BFDBFE' }}>
              <div style={{ fontSize: 12.5, color: '#1E3A8A', lineHeight: 1.5 }}>
                <strong>DB Taxonomy &amp; Dedup Audit:</strong>{' '}
                {Number(pagesSummary.dbAudit.uniqueJobsByApplyUrl || 0).toLocaleString('en-IN')} unique active jobs (by <code>apply_url</code>) across{' '}
                {Number(pagesSummary.dbAudit.totalActiveRows || 0).toLocaleString('en-IN')} published rows &bull;{' '}
                {pagesSummary.dbAudit.catalogCitiesTotal} Cities &times; {pagesSummary.dbAudit.catalogCategoriesTotal} Categories checked ({pagesSummary.dbAudit.coverageNote})
              </div>
            </div>
          )}

          <div className="gos-card">
            <div className="gos-toolbar">
              <div className="gos-filters">
                <input
                  type="text"
                  className="gos-input"
                  placeholder="Search URL, city, role, company..."
                  value={pageSearch}
                  onChange={(e) => setPageSearch(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') loadProgrammaticPages(1); }}
                />
                <select
                  className="gos-select"
                  value={pageTypeFilter}
                  onChange={(e) => {
                    const v = e.target.value;
                    setPageTypeFilter(v);
                    loadProgrammaticPages(1, { pageType: v });
                  }}
                >
                  <option value="all">All 4 Page Types</option>
                  <option value="city">City (/jobs-in-{'{city}'})</option>
                  <option value="category">Category (/{'{cat}'}-jobs)</option>
                  <option value="category_city">City + Category (/{'{cat}'}-jobs-in-{'{city}'})</option>
                  <option value="company">Company (/company-{'{company}'}-jobs)</option>
                </select>
                <select
                  className="gos-select"
                  value={pageStatusFilter}
                  onChange={(e) => {
                    const v = e.target.value;
                    setPageStatusFilter(v);
                    loadProgrammaticPages(1, { status: v });
                  }}
                >
                  <option value="all">All Statuses</option>
                  <option value="LIVE">Live (3+ Real Jobs)</option>
                  <option value="SKIPPED">Draft / Noindex (&lt;3 Jobs)</option>
                </select>
                <select
                  className="gos-select"
                  value={pageSort}
                  onChange={(e) => {
                    const v = e.target.value as 'asc' | 'desc';
                    setPageSort(v);
                    loadProgrammaticPages(1, { sort: v });
                  }}
                >
                  <option value="desc">Sort: Highest Jobs First</option>
                  <option value="asc">Sort: Lowest Jobs First</option>
                </select>
                <button type="button" className="gos-btn primary" onClick={() => loadProgrammaticPages(1)}>
                  <Search size={13} /> Filter
                </button>
              </div>
              <span style={{ fontSize: '12px', color: '#6B7280' }}>
                {pagesLoading ? 'Loading...' : `${pagesPagination.totalItems.toLocaleString('en-IN')} pages`}
              </span>
            </div>

            <div className="gos-table-wrap">
              <table className="gos-table">
                <thead>
                  <tr>
                    <th>Page URL</th>
                    <th>Type</th>
                    <th>Target</th>
                    <th>Real Active Jobs</th>
                    <th>Status</th>
                    <th>In Sitemap</th>
                    <th>Last Updated</th>
                  </tr>
                </thead>
                <tbody>
                  {pagesItems.length === 0 ? (
                    <tr>
                      <td colSpan={7} style={{ textAlign: 'center', color: '#6B7280', padding: '20px' }}>
                        No pages match these filters. Click &ldquo;Recalculate All Pages&rdquo; to evaluate.
                      </td>
                    </tr>
                  ) : (
                    pagesItems.map((p: any) => (
                      <tr key={p.id}>
                        <td>
                          <a href={p.fullUrl} target="_blank" rel="noreferrer" className="gos-url-link" title={p.fullUrl}>
                            <span className="gos-url-text">{p.url_path}</span>
                            <ExternalLink size={11} style={{ flexShrink: 0 }} />
                          </a>
                        </td>
                        <td><span className="gos-pill job">{pageTypeLabel(p.page_type)}</span></td>
                        <td>{p.category_name && p.city_name ? `${p.category_name} · ${p.city_name}` : p.city_name || p.category_name || '—'}</td>
                        <td><strong>{Number(p.active_jobs_count || 0).toLocaleString('en-IN')}</strong></td>
                        <td>
                          <span className={`gos-pill ${p.status === 'LIVE' ? 'src-search' : 'salary'}`}>
                            {p.displayStatus}
                          </span>
                        </td>
                        <td>{p.in_sitemap ? 'Yes' : 'No (Noindex)'}</td>
                        <td style={{ whiteSpace: 'nowrap' }}>{p.last_recalculated_at ? new Date(p.last_recalculated_at).toLocaleDateString('en-IN') : '—'}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="gos-pagination">
              <span style={{ fontSize: '12.5px', color: '#4B5563' }}>
                Page {pagesPagination.page} of {pagesPagination.totalPages} ({pagesPagination.totalItems.toLocaleString('en-IN')} pages · {PAGE_SIZE}/page)
              </span>
              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="gos-page-btn"
                  disabled={pagesPagination.page <= 1}
                  onClick={() => loadProgrammaticPages(pagesPagination.page - 1)}
                >
                  Prev
                </button>
                <button type="button" className="gos-page-btn active">{pagesPagination.page}</button>
                <button
                  type="button"
                  className="gos-page-btn"
                  disabled={pagesPagination.page >= pagesPagination.totalPages}
                  onClick={() => loadProgrammaticPages(pagesPagination.page + 1)}
                >
                  Next
                </button>
              </div>
            </div>
          </div>
        </>
      )}

      {/* PHASE 4 TAB: 160 ORIGINAL CONTENT PAGES + QUALITY AUDIT */}
      {subTab === 'content' && (
        <>
          <div className="gos-header">
            <div>
              <h2 style={{ margin: 0, fontSize: '19px', fontWeight: 800, color: '#111827', display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <FileText size={20} color="#4A3AE0" /> Growth OS &mdash; Original Content Pages (Phase 4)
                <span className={`gos-pill ${p4Failed === 0 && p4Passed >= 160 ? 'src-search' : 'salary'}`}>
                  {p4Passed}/{p4Total || 160} PASS {p4Failed === 0 && p4Passed >= 160 ? '· 160+ Goal Met' : ''}
                </span>
              </h2>
              <div style={{ fontSize: '12px', color: '#6B7280', marginTop: '4px' }}>
                Zero paid AI &bull; Code-audited similarity (&lt;15%), word count (&ge;800), keyword density (&le;3.5%), and internal links
                {p4LatestRun ? ` · Latest Run: ${p4LatestRun.run_id} (${new Date(p4LatestRun.finished_at || p4LatestRun.started_at).toLocaleString('en-IN')})` : ''}
              </div>
            </div>
            <div className="gos-actions">
              <button
                type="button"
                className="gos-btn"
                onClick={() =>
                  downloadGrowthContentPagesCsv({
                    pageType: contentTypeFilter,
                    qualityStatus: contentStatusFilter,
                    search: contentSearch,
                  }).catch((e) => showToast(e.message))
                }
              >
                <Download size={14} /> Export All 160 URLs (CSV)
              </button>
              <a
                href="/sitemap-guides.xml"
                target="_blank"
                rel="noopener noreferrer"
                className="gos-btn"
                style={{ textDecoration: 'none' }}
              >
                <ExternalLink size={14} /> /sitemap-guides.xml
              </a>
              <button
                type="button"
                className="gos-btn primary"
                disabled={contentGenerating}
                onClick={handleGenerateContentPages}
              >
                <RefreshCw size={14} /> {contentGenerating ? 'Running Quality Audit...' : 'Regenerate & Run Quality Check'}
              </button>
            </div>
          </div>

          <div className="gos-kpi-grid">
            <button
              type="button"
              className={`gos-kpi-card ${contentTypeFilter === 'all' && contentStatusFilter === 'all' ? 'active' : ''}`}
              onClick={() => {
                setContentTypeFilter('all');
                setContentStatusFilter('all');
                loadContentPages(1, { pageType: 'all', qualityStatus: 'all' });
              }}
            >
              <span className="gos-kpi-label">Total Published</span>
              <span className="gos-kpi-value" style={{ color: p4Failed === 0 && p4Passed >= 160 ? '#15803D' : '#111827' }}>
                {p4Passed}/{p4Total || 160}
              </span>
              <span className="gos-kpi-sub">
                Min {Number(contentSummary?.minWordCount || 0)}w &bull; Avg {p4AvgWords}w &bull; Max {Number(contentSummary?.maxWordCount || 0)}w &bull; Sim {p4MaxSim}%
              </span>
              {Number(contentSummary?.totalWords || 0) > 0 && (
                <span className="gos-kpi-sub" style={{ fontSize: '10.5px', color: '#475569' }}>
                  {Number(contentSummary.totalWords).toLocaleString('en-IN')}w &divide; {p4Total || 160} pages = {p4AvgWords}w avg
                </span>
              )}
            </button>

            <button
              type="button"
              className={`gos-kpi-card ${contentTypeFilter === 'resume_example' ? 'active' : ''}`}
              onClick={() => {
                const next = contentTypeFilter === 'resume_example' ? 'all' : 'resume_example';
                setContentTypeFilter(next);
                loadContentPages(1, { pageType: next });
              }}
            >
              <span className="gos-kpi-label">Resume Examples</span>
              <span className="gos-kpi-value">{p4ByType.resume_example}</span>
              <span className="gos-kpi-sub">/resume-examples/&#123;slug&#125;</span>
            </button>

            <button
              type="button"
              className={`gos-kpi-card ${contentTypeFilter === 'interview_questions' ? 'active' : ''}`}
              onClick={() => {
                const next = contentTypeFilter === 'interview_questions' ? 'all' : 'interview_questions';
                setContentTypeFilter(next);
                loadContentPages(1, { pageType: next });
              }}
            >
              <span className="gos-kpi-label">Interview Q&amp;A</span>
              <span className="gos-kpi-value">{p4ByType.interview_questions}</span>
              <span className="gos-kpi-sub">/interview-questions/&#123;slug&#125;</span>
            </button>

            <button
              type="button"
              className={`gos-kpi-card ${contentTypeFilter === 'salary_guide' ? 'active' : ''}`}
              onClick={() => {
                const next = contentTypeFilter === 'salary_guide' ? 'all' : 'salary_guide';
                setContentTypeFilter(next);
                loadContentPages(1, { pageType: next });
              }}
            >
              <span className="gos-kpi-label">Salary Guides</span>
              <span className="gos-kpi-value">{p4ByType.salary_guide}</span>
              <span className="gos-kpi-sub">/salary-guide/&#123;slug&#125;</span>
            </button>

            <button
              type="button"
              className={`gos-kpi-card ${contentTypeFilter === 'career_guide' ? 'active' : ''}`}
              onClick={() => {
                const next = contentTypeFilter === 'career_guide' ? 'all' : 'career_guide';
                setContentTypeFilter(next);
                loadContentPages(1, { pageType: next });
              }}
            >
              <span className="gos-kpi-label">Career Guides</span>
              <span className="gos-kpi-value">{p4ByType.career_guide}</span>
              <span className="gos-kpi-sub">/career-guide/&#123;slug&#125;</span>
            </button>

            <button
              type="button"
              className={`gos-kpi-card ${contentStatusFilter === 'FAIL' ? 'active' : ''}`}
              onClick={() => {
                const next = contentStatusFilter === 'FAIL' ? 'all' : 'FAIL';
                setContentStatusFilter(next);
                loadContentPages(1, { qualityStatus: next });
              }}
            >
              <span className="gos-kpi-label">Quality Audit Fails</span>
              <span className="gos-kpi-value" style={{ color: p4Failed === 0 ? '#15803D' : '#DC2626' }}>
                {p4Failed}
              </span>
              <span className="gos-kpi-sub">
                {p4DupFail} Dup &middot; {p4StuffFail} Stuff &middot; {p4BrokenFail} Broken
              </span>
            </button>
          </div>

          <div className="gos-toolbar">
            <div className="gos-search">
              <Search size={15} color="#6B7280" />
              <input
                type="text"
                placeholder="Search guide URL, H1, or primary keyword..."
                value={contentSearch}
                onChange={(e) => setContentSearch(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') loadContentPages(1); }}
              />
            </div>

            <select
              className="gos-select"
              value={contentTypeFilter}
              onChange={(e) => {
                const v = e.target.value;
                setContentTypeFilter(v);
                loadContentPages(1, { pageType: v });
              }}
            >
              <option value="all">All Guide Types</option>
              <option value="resume_example">Resume Examples (50)</option>
              <option value="interview_questions">Interview Questions (50)</option>
              <option value="salary_guide">Salary Guides (30)</option>
              <option value="career_guide">Career Guides (30)</option>
            </select>

            <select
              className="gos-select"
              value={contentStatusFilter}
              onChange={(e) => {
                const v = e.target.value;
                setContentStatusFilter(v);
                loadContentPages(1, { qualityStatus: v });
              }}
            >
              <option value="all">All Quality Statuses</option>
              <option value="PASS">PASS (Published + Sitemap)</option>
              <option value="FAIL">FAIL (Blocked)</option>
            </select>

            <button type="button" className="gos-btn primary" onClick={() => loadContentPages(1)}>
              Apply
            </button>
          </div>

          <div className="gos-table-wrap">
            <table className="gos-table">
              <thead>
                <tr>
                  <th>URL Path &amp; Page Title</th>
                  <th>Guide Type</th>
                  <th>Words</th>
                  <th>Max Similarity</th>
                  <th>Density %</th>
                  <th>Broken Links</th>
                  <th>Quality Status</th>
                </tr>
              </thead>
              <tbody>
                {contentLoading ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', padding: '28px', color: '#6B7280' }}>
                      Loading audited content pages...
                    </td>
                  </tr>
                ) : contentItems.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', padding: '28px', color: '#6B7280' }}>
                      No matching content pages found. Click Regenerate &amp; Run Quality Check to populate.
                    </td>
                  </tr>
                ) : (
                  contentItems.map((it) => (
                    <tr key={it.id}>
                      <td>
                        <div style={{ fontWeight: 700, color: '#111827' }}>{it.h1}</div>
                        <a
                          href={it.url_path}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{ fontSize: '12px', color: '#4A3AE0', fontWeight: 600, textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                        >
                          {it.url_path} <ExternalLink size={11} />
                        </a>
                      </td>
                      <td>
                        <span className={`gos-pill ${it.page_type === 'salary_guide' ? 'salary' : it.page_type === 'interview_questions' ? 'interview' : it.page_type === 'resume_example' ? 'resume' : 'job'}`}>
                          {contentTypeLabel(it.page_type)}
                        </span>
                      </td>
                      <td style={{ fontWeight: 700 }}>{Number(it.word_count || 0)}</td>
                      <td>
                        <span style={{ fontWeight: 700, color: Number(it.max_similarity_pct) < 45 ? '#15803D' : '#DC2626' }}>
                          {Number(it.max_similarity_pct || 0).toFixed(1)}%
                        </span>
                      </td>
                      <td>{Number(it.keyword_density_pct || 0).toFixed(2)}%</td>
                      <td>
                        <span style={{ fontWeight: 700, color: Number(it.broken_links_count) === 0 ? '#15803D' : '#DC2626' }}>
                          {Number(it.broken_links_count || 0)}
                        </span>
                      </td>
                      <td>
                        <span className={`gos-pill ${it.quality_status === 'PASS' ? 'src-search' : 'salary'}`}>
                          <CheckCircle2 size={11} /> {it.quality_status}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>

            <div className="gos-pagination">
              <span>
                Showing page {contentPagination.page} of {contentPagination.totalPages} ({contentPagination.totalItems.toLocaleString('en-IN')} matching pages)
              </span>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  className="gos-page-btn"
                  disabled={contentPagination.page <= 1}
                  onClick={() => loadContentPages(contentPagination.page - 1)}
                >
                  Prev
                </button>
                <button type="button" className="gos-page-btn active">{contentPagination.page}</button>
                <button
                  type="button"
                  className="gos-page-btn"
                  disabled={contentPagination.page >= contentPagination.totalPages}
                  onClick={() => loadContentPages(contentPagination.page + 1)}
                >
                  Next
                </button>
              </div>
            </div>
          </div>

          {contentRuns.length > 0 && (
            <div className="gos-table-wrap" style={{ marginTop: 18 }}>
              <div style={{ padding: '12px 16px', fontWeight: 800, fontSize: '13.5px', borderBottom: '1px solid #E5E7EB', color: '#111827' }}>
                Recent Content Generation &amp; Quality Audit Runs
              </div>
              <table className="gos-table">
                <thead>
                  <tr>
                    <th>Run ID</th>
                    <th>Trigger</th>
                    <th>Passed / Total</th>
                    <th>Quality Fails</th>
                    <th>Max Sim %</th>
                    <th>Avg Words</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {contentRuns.map((run) => (
                    <tr key={run.run_id}>
                      <td style={{ fontFamily: 'monospace', fontWeight: 700 }}>{run.run_id}</td>
                      <td>{run.trigger_type}</td>
                      <td><strong>{run.passed_pages}/{run.total_pages}</strong></td>
                      <td>{run.duplicate_failures} dup &bull; {run.stuffing_failures} stuff &bull; {run.broken_link_failures} broken</td>
                      <td>{Number(run.max_similarity_pct || 0).toFixed(1)}%</td>
                      <td>{run.avg_word_count}</td>
                      <td><span className="gos-pill src-search">{run.status}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {/* PHASE 5 TAB: WEEKLY TECHNICAL HEALTH CHECK */}
      {subTab === 'health' && (
        <>
          <div className="gos-header">
            <div>
              <h2 style={{ margin: 0, fontSize: '19px', fontWeight: 800, color: '#111827', display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <ShieldCheck size={20} color={hOverall === 'GREEN' ? '#15803D' : '#DC2626'} /> Growth OS &mdash; Weekly Technical Health Report (Phase 5)
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                    padding: '4px 12px',
                    borderRadius: '999px',
                    fontSize: '12px',
                    fontWeight: 800,
                    background: hOverall === 'GREEN' ? '#DCFCE7' : '#FEE2E2',
                    color: hOverall === 'GREEN' ? '#15803D' : '#DC2626',
                    border: `1px solid ${hOverall === 'GREEN' ? '#86EFAC' : '#FCA5A5'}`,
                  }}
                >
                  {hOverall === 'GREEN' ? <CheckCircle2 size={13} /> : <AlertTriangle size={13} />}
                  WEEKLY HEALTH: {hOverall}
                </span>
              </h2>
              <div style={{ fontSize: '12px', color: '#6B7280', marginTop: '4px' }}>
                {healthSchedule?.description || 'Weekly cron (node-cron + PM2) · PageSpeed Insights API · Cheerio Broken Links · sitemap.js Freshness · JSON-LD Schema'}
                {healthLatest ? ` · Run ID: ${healthLatest.run_id} (${new Date(healthLatest.finished_at || healthLatest.started_at).toLocaleString('en-IN')})` : ''}
              </div>
            </div>
            <div className="gos-actions">
              <button
                type="button"
                className="gos-btn"
                disabled={healthLoading}
                onClick={loadWeeklyHealth}
              >
                <RefreshCw size={14} /> Refresh
              </button>
              <button
                type="button"
                className="gos-btn primary"
                disabled={healthRunning}
                onClick={handleRunWeeklyHealth}
              >
                <Activity size={14} /> {healthRunning ? 'Running Full Health Audit...' : 'Run Weekly Health Check Now'}
              </button>
            </div>
          </div>

          {healthLatest ? (
            <>
              {/* 4 Clickable Green/Red Pillar Cards */}
              <div className="gos-kpi-grid cols-4">
                {[
                  {
                    section: 'pagespeed' as const,
                    title: 'PageSpeed Insights API',
                    status: healthLatest.pagespeed_status,
                    value: `${healthLatest.pagespeed_avg_score}/100`,
                    sub: 'Avg Mobile Performance (4 pages)',
                  },
                  {
                    section: 'brokenLinks' as const,
                    title: 'Broken Links Audit',
                    status: healthLatest.broken_links_status,
                    value: `${healthLatest.broken_links_count} Broken`,
                    sub: `${healthLatest.links_checked_count} internal links verified`,
                  },
                  {
                    section: 'sitemaps' as const,
                    title: 'Sitemap Freshness (sitemap.js)',
                    status: healthLatest.sitemap_status,
                    value: `${healthLatest.sitemaps_checked_count}/${hReport?.sitemaps?.indexChildCount || healthLatest.sitemaps_checked_count} Valid`,
                    sub: `${Number(healthLatest.sitemap_urls_count || 0).toLocaleString('en-IN')} URLs parsed cleanly`,
                  },
                  {
                    section: 'schema' as const,
                    title: 'JSON-LD Schema Validation',
                    status: healthLatest.schema_status,
                    value: `${Number(healthLatest.schemas_checked_count || 0) - Number(healthLatest.schema_errors_count || 0)}/${healthLatest.schemas_checked_count} Valid`,
                    sub: `${healthLatest.schema_errors_count} schema validation errors`,
                  },
                ].map((card) => {
                  const palette = hStatusColor(card.status);
                  const isActive = healthSection === card.section;
                  return (
                    <button
                      type="button"
                      key={card.section}
                      className="gos-kpi-card"
                      onClick={() => setHealthSection(isActive ? 'all' : card.section)}
                      style={{
                        background: palette.bg,
                        borderColor: isActive ? '#4A3AE0' : palette.border,
                        boxShadow: isActive ? '0 0 0 2.5px rgba(74, 58, 224, 0.35)' : undefined,
                        cursor: 'pointer',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                        <span className="gos-kpi-label">{card.title}</span>
                        <span
                          style={{
                            fontSize: '11px',
                            fontWeight: 800,
                            padding: '2px 8px',
                            borderRadius: '999px',
                            background: '#FFFFFF',
                            color: palette.text,
                            border: `1px solid ${palette.border}`,
                          }}
                        >
                          {card.status}
                        </span>
                      </div>
                      <span className="gos-kpi-value" style={{ color: palette.text }}>
                        {card.value}
                      </span>
                      <span className="gos-kpi-sub">
                        {card.sub} &middot; <strong style={{ color: '#4A3AE0' }}>{isActive ? 'Showing list (click to reset)' : 'Click to view list'}</strong>
                      </span>
                    </button>
                  );
                })}
              </div>

              {healthSection !== 'all' && (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: '#EEF2FF', border: '1px solid #C7D2FE', borderRadius: 10, padding: '8px 14px', marginBottom: 14, fontSize: 13 }}>
                  <span style={{ fontWeight: 700, color: '#3730A3' }}>
                    Filtered List: Showing {healthSection === 'pagespeed' ? '1. Google PageSpeed Insights API' : healthSection === 'brokenLinks' ? `4. Verified Internal Links (${hReport?.brokenLinks?.linksCheckedCount || 60})` : healthSection === 'sitemaps' ? '2. XML Sitemap Freshness (sitemap.js)' : '3. JSON-LD Schema Validation'}
                  </span>
                  <button type="button" className="gos-btn" style={{ padding: '4px 12px', fontSize: 12 }} onClick={() => setHealthSection('all')}>
                    Show All 4 Sections
                  </button>
                </div>
              )}

              {/* PageSpeed Insights Table */}
              {(healthSection === 'all' || healthSection === 'pagespeed') && Array.isArray(hReport?.pagespeed?.targets) && (
                <div className="gos-table-wrap" style={{ marginBottom: 18 }}>
                  <div style={{ padding: '12px 16px', fontWeight: 800, fontSize: '13.5px', borderBottom: '1px solid #E5E7EB', color: '#111827', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                    <span>1. Google PageSpeed Insights API (Mobile Strategy)</span>
                    <span className={`gos-pill ${healthLatest.pagespeed_status === 'GREEN' ? 'src-search' : 'salary'}`}>
                      {healthLatest.pagespeed_status}
                    </span>
                  </div>
                  <table className="gos-table">
                    <thead>
                      <tr>
                        <th>Page Archetype &amp; URL</th>
                        <th>Performance</th>
                        <th>SEO Score</th>
                        <th>LCP</th>
                        <th>CLS</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {hReport.pagespeed.targets.map((t: any) => (
                        <tr key={t.key}>
                          <td>
                            <div style={{ fontWeight: 700, color: '#111827' }}>{t.label}</div>
                            <a href={t.url} target="_blank" rel="noopener noreferrer" style={{ fontSize: '12px', color: '#4A3AE0', textDecoration: 'none' }}>
                              {t.url}
                            </a>
                          </td>
                          <td style={{ fontWeight: 800, color: (t.performanceScore ?? 0) >= 60 ? '#15803D' : '#DC2626' }}>
                            {t.performanceScore !== null ? `${t.performanceScore}/100` : 'N/A'}
                          </td>
                          <td style={{ fontWeight: 700 }}>{t.seoScore !== null ? `${t.seoScore}/100` : 'N/A'}</td>
                          <td>{t.lcp || '—'}</td>
                          <td style={{ fontWeight: 700, color: Number.isFinite(Number(t.clsNumeric)) && Number(t.clsNumeric) > 0.1 ? '#DC2626' : '#15803D' }}>
                            {t.cls || '—'} {Number.isFinite(Number(t.clsNumeric)) && Number(t.clsNumeric) <= 0.1 ? '(PASS ≤0.10)' : Number.isFinite(Number(t.clsNumeric)) ? '(HIGH >0.10)' : ''}
                          </td>
                          <td>
                            <span className={`gos-pill ${t.status === 'GREEN' ? 'src-search' : 'salary'}`}>
                              {t.status}
                            </span>
                            {t.error && <div style={{ fontSize: '11px', color: '#DC2626', marginTop: 4 }}>{t.error}</div>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Sitemap Freshness (sitemap.js) Table */}
              {(healthSection === 'all' || healthSection === 'sitemaps') && Array.isArray(hReport?.sitemaps?.sitemaps) && (
                <div className="gos-table-wrap" style={{ marginBottom: 18 }}>
                  <div style={{ padding: '12px 16px', fontWeight: 800, fontSize: '13.5px', borderBottom: '1px solid #E5E7EB', color: '#111827', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                    <span>2. XML Sitemap Freshness &amp; Validity (sitemap.js package)</span>
                    <span className={`gos-pill ${healthLatest.sitemap_status === 'GREEN' ? 'src-search' : 'salary'}`}>
                      {healthLatest.sitemap_status}
                    </span>
                  </div>
                  <table className="gos-table">
                    <thead>
                      <tr>
                        <th>Sitemap XML URL</th>
                        <th>Type</th>
                        <th>HTTP</th>
                        <th>Parsed Entries</th>
                        <th>Latest Lastmod</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {hReport.sitemaps.sitemaps.map((sm: any) => (
                        <tr key={sm.path}>
                          <td>
                            <a href={sm.url} target="_blank" rel="noopener noreferrer" style={{ fontWeight: 700, color: '#4A3AE0', textDecoration: 'none' }}>
                              {sm.url}
                            </a>
                          </td>
                          <td>{sm.type === 'index' ? 'Sitemap Index' : 'URL Set'}</td>
                          <td>{sm.httpStatus}</td>
                          <td style={{ fontWeight: 700 }}>{Number(sm.urlCount || 0).toLocaleString('en-IN')}</td>
                          <td>{sm.latestLastmod || '—'} ({sm.ageDays}d ago)</td>
                          <td>
                            <span className={`gos-pill ${sm.status === 'GREEN' ? 'src-search' : 'salary'}`}>
                              {sm.status}
                            </span>
                            {sm.error && <div style={{ fontSize: '11px', color: '#DC2626', marginTop: 4 }}>{sm.error}</div>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Schema Validation Table */}
              {(healthSection === 'all' || healthSection === 'schema') && Array.isArray(hReport?.schema?.pages) && (
                <div className="gos-table-wrap" style={{ marginBottom: 18 }}>
                  <div style={{ padding: '12px 16px', fontWeight: 800, fontSize: '13.5px', borderBottom: '1px solid #E5E7EB', color: '#111827', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                    <span>3. Structured Data JSON-LD Schema Validation</span>
                    <span className={`gos-pill ${healthLatest.schema_status === 'GREEN' ? 'src-search' : 'salary'}`}>
                      {healthLatest.schema_status}
                    </span>
                  </div>
                  <table className="gos-table">
                    <thead>
                      <tr>
                        <th>Page Archetype &amp; Live URL</th>
                        <th>Detected JSON-LD Types</th>
                        <th>Validation Notes</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {hReport.schema.pages.map((sp: any) => (
                        <tr key={sp.archetype}>
                          <td>
                            <div style={{ fontWeight: 700, color: '#111827' }}>{sp.archetype}</div>
                            <a href={sp.url} target="_blank" rel="noopener noreferrer" style={{ fontSize: '12px', color: '#4A3AE0', textDecoration: 'none' }}>
                              {sp.url}
                            </a>
                          </td>
                          <td style={{ fontSize: '12px', fontWeight: 600 }}>
                            {(sp.detectedTypes || []).join(', ') || 'None'}
                          </td>
                          <td style={{ fontSize: '12px', color: sp.status === 'GREEN' ? '#15803D' : '#DC2626' }}>
                            {sp.status === 'GREEN'
                              ? 'All required schema fields valid'
                              : [...(sp.parseErrors || []), ...(sp.missingFields || [])].join('; ')}
                          </td>
                          <td>
                            <span className={`gos-pill ${sp.status === 'GREEN' ? 'src-search' : 'salary'}`}>
                              {sp.status}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Broken Links & Robots.txt Audit */}
              {(healthSection === 'all' || healthSection === 'brokenLinks') && hReport?.brokenLinks && (
                <div className="gos-table-wrap" style={{ marginBottom: 18 }}>
                  <div style={{ padding: '12px 16px', fontWeight: 800, fontSize: '13.5px', borderBottom: '1px solid #E5E7EB', color: '#111827', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                    <span>
                      4. Broken Internal Links &amp; Robots.txt Audit (robots.txt HTTP {hReport.brokenLinks.robotsStatus} &bull; {hReport.brokenLinks.linksCheckedCount} URLs verified)
                    </span>
                    <span className={`gos-pill ${healthLatest.broken_links_status === 'GREEN' ? 'src-search' : 'salary'}`}>
                      {healthLatest.broken_links_status}
                    </span>
                  </div>
                  <table className="gos-table">
                    <thead>
                      <tr>
                        <th>Checked Internal URL</th>
                        <th>Discovered On</th>
                        <th>HTTP Status</th>
                        <th>Result</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(hReport.brokenLinks.brokenLinks?.length > 0
                        ? hReport.brokenLinks.brokenLinks
                        : hReport.brokenLinks.checkedSamples || []
                      ).map((lnk: any) => (
                        <tr key={lnk.url}>
                          <td style={{ fontSize: '12.5px', fontWeight: 600 }}>{lnk.url}</td>
                          <td style={{ fontSize: '12px', color: '#6B7280' }}>{lnk.sourcePage}</td>
                          <td>{lnk.statusCode}</td>
                          <td>
                            <span className={`gos-pill ${lnk.ok ? 'src-search' : 'salary'}`}>
                              {lnk.ok ? 'OK' : 'BROKEN'}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Weekly History */}
              {healthHistory.length > 0 && (
                <div className="gos-table-wrap">
                  <div style={{ padding: '12px 16px', fontWeight: 800, fontSize: '13.5px', borderBottom: '1px solid #E5E7EB', color: '#111827' }}>
                    Weekly Health Check Run History
                  </div>
                  <table className="gos-table">
                    <thead>
                      <tr>
                        <th>Run ID</th>
                        <th>Trigger</th>
                        <th>Overall</th>
                        <th>PageSpeed Avg</th>
                        <th>Broken Links</th>
                        <th>Sitemaps</th>
                        <th>Schemas</th>
                        <th>Timestamp</th>
                      </tr>
                    </thead>
                    <tbody>
                      {healthHistory.map((run) => (
                        <tr key={run.run_id}>
                          <td style={{ fontFamily: 'monospace', fontWeight: 700 }}>{run.run_id}</td>
                          <td>{run.trigger_type}</td>
                          <td>
                            <span className={`gos-pill ${run.overall_status === 'GREEN' ? 'src-search' : 'salary'}`}>
                              {run.overall_status}
                            </span>
                          </td>
                          <td>{run.pagespeed_avg_score}/100 ({run.pagespeed_status})</td>
                          <td>{run.broken_links_count}/{run.links_checked_count} ({run.broken_links_status})</td>
                          <td>{run.sitemaps_checked_count}/5 ({run.sitemap_status})</td>
                          <td>{Number(run.schemas_checked_count || 0) - Number(run.schema_errors_count || 0)}/{run.schemas_checked_count} ({run.schema_status})</td>
                          <td style={{ fontSize: '12px', color: '#6B7280' }}>
                            {new Date(run.finished_at || run.started_at).toLocaleString('en-IN')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          ) : (
            <div className="gos-table-wrap" style={{ padding: 28, textAlign: 'center', color: '#6B7280' }}>
              No weekly health run recorded yet. Click <strong>Run Weekly Health Check Now</strong> to run PageSpeed, Broken Links, Sitemap Freshness &amp; Schema checks.
            </div>
          )}
        </>
      )}

      {/* PHASE 6 TAB: BACKLINKS (100+ OPPORTUNITIES, 20 REAL VERIFIED) & COMPETITOR GAP REPORT */}
      {subTab === 'backlinks' && (
        <>
          <div className="gos-header">
            <div>
              <h2 style={{ margin: 0, fontSize: '19px', fontWeight: 800, color: '#111827', display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <Link2 size={20} color="#4A3AE0" /> Growth OS &mdash; Backlinks &amp; Competitor Gap (Phase 6)
                <span className={`gos-pill ${p6TotalOpps >= 100 ? 'src-search' : 'salary'}`}>
                  {p6TotalOpps} Opportunities {p6TotalOpps >= 100 ? '· 100+ Targets Cataloged' : ''}
                </span>
                <span className="gos-pill salary" style={{ background: '#FEF3C7', color: '#92400E', border: '1px solid #FCD34D' }}>
                  {compData?.phaseStatus || 'Research Complete / Outreach Pending'} ({p6VerifiedReal}/20 Real)
                </span>
              </h2>
              <div style={{ fontSize: '12px', color: '#6B7280', marginTop: '4px' }}>
                100% Free Method &bull; Google Search Dorks + GSC Links Report + Live URL Verifier &amp; Competitor Gap Crawl (Node.js fetch + Cheerio)
              </div>
            </div>
            <div className="gos-actions">
              <a
                href={blSummary?.gscLinksReportUrl || 'https://search.google.com/search-console/links?resource_id=sc-domain:lucohire.com'}
                target="_blank"
                rel="noopener noreferrer"
                className="gos-btn"
                style={{ textDecoration: 'none' }}
              >
                <ExternalLink size={14} /> Open GSC Links Report
              </a>
              <button type="button" className="gos-btn" onClick={handleSeedBacklinks}>
                <RefreshCw size={14} /> Sync 105+ Catalog
              </button>
              <button type="button" className="gos-btn primary" disabled={compRunning} onClick={handleRunCompetitorAudit}>
                <Globe size={14} /> {compRunning ? 'Crawling 12 Competitors...' : 'Run Competitor Gap Crawl'}
              </button>
            </div>
          </div>

          {/* Clickable Phase 6 KPI Cards */}
          <div className="gos-kpi-grid cols-5">
            <button
              type="button"
              className={`gos-kpi-card ${p6View === 'backlinks' && blStatus === 'all' ? 'active' : ''}`}
              onClick={() => {
                setP6View('backlinks');
                setBlStatus('all');
                loadBacklinks(1, { status: 'all' });
              }}
            >
              <span className="gos-kpi-label">Backlink Opportunities</span>
              <span className="gos-kpi-value" style={{ color: p6TotalOpps >= 100 ? '#15803D' : '#111827' }}>{p6TotalOpps}</span>
              <span className="gos-kpi-sub">Click for all 105+ targets</span>
            </button>

            <button
              type="button"
              className={`gos-kpi-card ${p6View === 'backlinks' && blStatus === 'VERIFIED_REAL' ? 'active' : ''}`}
              onClick={() => {
                setP6View('backlinks');
                setBlStatus('VERIFIED_REAL');
                loadBacklinks(1, { status: 'VERIFIED_REAL' });
              }}
            >
              <span className="gos-kpi-label">Real Verified Backlinks</span>
              <span className="gos-kpi-value" style={{ color: p6VerifiedReal >= 20 ? '#15803D' : '#4A3AE0' }}>
                {p6VerifiedReal} / 20
              </span>
              <span className="gos-kpi-sub">Click to view verified links</span>
            </button>

            <button
              type="button"
              className={`gos-kpi-card ${p6View === 'backlinks' && blStatus === 'OUTREACH_SENT' ? 'active' : ''}`}
              onClick={() => {
                setP6View('backlinks');
                setBlStatus('OUTREACH_SENT');
                loadBacklinks(1, { status: 'OUTREACH_SENT' });
              }}
            >
              <span className="gos-kpi-label">Outreach Pitched</span>
              <span className="gos-kpi-value">{p6OutreachSent}</span>
              <span className="gos-kpi-sub">Click to filter pitched rows</span>
            </button>

            <button
              type="button"
              className={`gos-kpi-card ${p6View === 'competitors' && p6CompFocus !== 'gaps' ? 'active' : ''}`}
              onClick={() => {
                setP6View('competitors');
                setP6CompFocus(p6View === 'competitors' && p6CompFocus === 'table' ? 'all' : 'table');
              }}
            >
              <span className="gos-kpi-label">Competitors Audited</span>
              <span className="gos-kpi-value" style={{ color: '#15803D' }}>{p6CompCount}</span>
              <span className="gos-kpi-sub">Click to view 12-site crawl</span>
            </button>

            <button
              type="button"
              className={`gos-kpi-card ${p6View === 'competitors' && p6CompFocus === 'gaps' ? 'active' : ''}`}
              onClick={() => {
                setP6View('competitors');
                setP6CompFocus('gaps');
              }}
            >
              <span className="gos-kpi-label">Actionable Content Gaps</span>
              <span className="gos-kpi-value" style={{ color: '#B45309' }}>{p6GapCount}</span>
              <span className="gos-kpi-sub">Click to view top gaps list</span>
            </button>
          </div>

          {/* Panel Switcher */}
          <div style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
            <button
              type="button"
              className={`gos-btn ${p6View === 'backlinks' ? 'primary' : ''}`}
              onClick={() => setP6View('backlinks')}
            >
              <Link2 size={14} /> 1. Backlink Opportunities &amp; Real Link Tracker ({p6TotalOpps})
            </button>
            <button
              type="button"
              className={`gos-btn ${p6View === 'competitors' ? 'primary' : ''}`}
              onClick={() => setP6View('competitors')}
            >
              <Globe size={14} /> 2. Live Competitor Gap Report ({p6CompCount} Sites)
            </button>
          </div>

          {p6View === 'backlinks' && (
            <>
              <div className="gos-toolbar" style={{ marginBottom: 12 }}>
                <div className="gos-search">
                  <Search size={15} color="#6B7280" />
                  <input
                    type="text"
                    placeholder="Search domain, site, URL, or Google dork..."
                    value={blSearch}
                    onChange={(e) => setBlSearch(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') loadBacklinks(1); }}
                  />
                </div>
                <select
                  className="gos-select"
                  value={blCategory}
                  onChange={(e) => {
                    const v = e.target.value;
                    setBlCategory(v);
                    loadBacklinks(1, { category: v });
                  }}
                >
                  <option value="all">All Categories (105+)</option>
                  <option value="Guest Post (Write for Us)">Guest Post (Write for Us)</option>
                  <option value="Startup & SaaS Directory">Startup &amp; SaaS Directory</option>
                  <option value="Developer & Career Community">Developer &amp; Career Community</option>
                  <option value="Resource Page">Resource Page</option>
                  <option value="College & Placement Portal">College &amp; Placement Portal</option>
                  <option value="GSC Existing Backlink">GSC Existing Backlink</option>
                </select>
                <select
                  className="gos-select"
                  value={blStatus}
                  onChange={(e) => {
                    const v = e.target.value;
                    setBlStatus(v);
                    loadBacklinks(1, { status: v });
                  }}
                >
                  <option value="all">All Statuses</option>
                  <option value="OPPORTUNITY">Opportunity (Ready to Pitch)</option>
                  <option value="OUTREACH_SENT">Outreach Sent</option>
                  <option value="PUBLISHED">Published (Log URL)</option>
                  <option value="VERIFIED_REAL">Verified Real Backlink (Live)</option>
                </select>
                <button type="button" className="gos-btn" onClick={() => setShowAddBacklink((x) => !x)}>
                  <Plus size={14} /> Add / Log Link
                </button>
                <button type="button" className="gos-btn" onClick={() => setShowGscImport((x) => !x)}>
                  <Upload size={14} /> Import GSC CSV
                </button>
                <button
                  type="button"
                  className="gos-btn"
                  onClick={() => downloadGrowthBacklinksCsv({ category: blCategory, status: blStatus, search: blSearch }).catch((e) => showToast(e.message))}
                >
                  <Download size={14} /> Export CSV
                </button>
              </div>

              {showAddBacklink && (
                <form
                  onSubmit={handleCreateBacklink}
                  style={{ background: '#F8FAFC', border: '1px solid #CBD5E1', borderRadius: 12, padding: 16, marginBottom: 14, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10 }}
                >
                  <input
                    required
                    placeholder="Site Name (e.g. Peerlist Blog)"
                    value={newBlForm.siteName}
                    onChange={(e) => setNewBlForm({ ...newBlForm, siteName: e.target.value })}
                    style={{ padding: '8px 10px', borderRadius: 8, border: '1px solid #CBD5E1' }}
                  />
                  <input
                    required
                    placeholder="Submission / Opportunity URL (https://...)"
                    value={newBlForm.opportunityUrl}
                    onChange={(e) => setNewBlForm({ ...newBlForm, opportunityUrl: e.target.value })}
                    style={{ padding: '8px 10px', borderRadius: 8, border: '1px solid #CBD5E1' }}
                  />
                  <input
                    placeholder="Published Live Backlink URL (optional)"
                    value={newBlForm.liveBacklinkUrl}
                    onChange={(e) => setNewBlForm({ ...newBlForm, liveBacklinkUrl: e.target.value })}
                    style={{ padding: '8px 10px', borderRadius: 8, border: '1px solid #CBD5E1' }}
                  />
                  <select
                    value={newBlForm.category}
                    onChange={(e) => setNewBlForm({ ...newBlForm, category: e.target.value })}
                    style={{ padding: '8px 10px', borderRadius: 8, border: '1px solid #CBD5E1' }}
                  >
                    <option value="Guest Post (Write for Us)">Guest Post (Write for Us)</option>
                    <option value="Startup & SaaS Directory">Startup &amp; SaaS Directory</option>
                    <option value="Developer & Career Community">Developer &amp; Career Community</option>
                    <option value="Resource Page">Resource Page</option>
                    <option value="College & Placement Portal">College &amp; Placement Portal</option>
                  </select>
                  <button type="submit" className="gos-btn primary">Save Opportunity</button>
                </form>
              )}

              {showGscImport && (
                <div style={{ background: '#EEF2FF', border: '1px solid #C7D2FE', borderRadius: 12, padding: 14, marginBottom: 14 }}>
                  <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 8, color: '#3730A3' }}>
                    Paste CSV rows exported from Google Search Console &rarr; Links Report (External linking sites / pages):
                  </div>
                  <textarea
                    rows={4}
                    placeholder={'exampleblog.com\nhttps://partner.dev/career-resources-india'}
                    value={gscCsvText}
                    onChange={(e) => setGscCsvText(e.target.value)}
                    style={{ width: '100%', boxSizing: 'border-box', padding: 10, borderRadius: 8, border: '1px solid #CBD5E1', fontFamily: 'monospace', fontSize: 12 }}
                  />
                  <div style={{ marginTop: 8, display: 'flex', gap: 8 }}>
                    <button
                      type="button"
                      className="gos-btn primary"
                      onClick={async () => {
                        try {
                          const r = await importGscBacklinksCsv(gscCsvText);
                          showToast(`Imported ${r.importedCount} GSC backlinks cleanly`);
                          setGscCsvText('');
                          setShowGscImport(false);
                          await loadBacklinks(1);
                        } catch (err: any) {
                          showToast(err.message || 'GSC CSV import failed');
                        }
                      }}
                    >
                      Import GSC Backlinks
                    </button>
                  </div>
                </div>
              )}

              <div className="gos-table-wrap">
                <table className="gos-table">
                  <thead>
                    <tr>
                      <th>Site &amp; Opportunity URL</th>
                      <th>Category &amp; Google Dork</th>
                      <th>Target Page &amp; Pitch</th>
                      <th>Live Backlink URL &amp; Verification</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {blLoading ? (
                      <tr><td colSpan={5} style={{ textAlign: 'center', padding: 28, color: '#6B7280' }}>Loading backlink opportunities...</td></tr>
                    ) : blItems.length === 0 ? (
                      <tr><td colSpan={5} style={{ textAlign: 'center', padding: 28, color: '#6B7280' }}>No matching backlink rows. Click Sync 105+ Catalog or clear filters.</td></tr>
                    ) : (
                      blItems.map((it) => (
                        <tr key={it.id}>
                          <td>
                            <div style={{ fontWeight: 700, color: '#111827' }}>{it.site_name} <span style={{ fontSize: 11, color: '#6B7280' }}>({it.authority_tier})</span></div>
                            <a href={it.opportunity_url} target="_blank" rel="noopener noreferrer" style={{ fontSize: 12, color: '#4A3AE0', textDecoration: 'none', wordBreak: 'break-all' }}>
                              {it.opportunity_url}
                            </a>
                          </td>
                          <td>
                            <span className="gos-pill job">{it.category}</span>
                            {it.search_dork && (
                              <div style={{ fontSize: 11, fontFamily: 'monospace', color: '#475569', marginTop: 5 }}>
                                {it.search_dork}
                              </div>
                            )}
                          </td>
                          <td>
                            <div style={{ fontSize: 12, fontWeight: 600, color: '#1E293B', marginBottom: 4 }}>
                              Target: <code>{it.target_lucohire_url}</code>
                            </div>
                            {it.utm_tracked_url && (
                              <div style={{ fontSize: 10.5, fontFamily: 'monospace', color: '#4A3AE0', wordBreak: 'break-all', marginBottom: 6 }}>
                                UTM: {it.utm_tracked_url}
                              </div>
                            )}
                            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                              <button
                                type="button"
                                className="gos-btn"
                                style={{ padding: '4px 10px', fontSize: 11 }}
                                onClick={() => {
                                  navigator.clipboard?.writeText(it.pitch_template || '');
                                  showToast(`Copied outreach pitch (with UTM link) for ${it.site_name}`);
                                }}
                              >
                                <Copy size={11} /> Copy Pitch
                              </button>
                              {it.utm_tracked_url && (
                                <button
                                  type="button"
                                  className="gos-btn"
                                  style={{ padding: '4px 10px', fontSize: 11 }}
                                  onClick={() => {
                                    navigator.clipboard?.writeText(it.utm_tracked_url);
                                    showToast(`Copied UTM tracking link for ${it.site_name}`);
                                  }}
                                >
                                  <Link2 size={11} /> Copy UTM Link
                                </button>
                              )}
                            </div>
                          </td>
                          <td>
                            <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                              <input
                                type="url"
                                placeholder="https://published-article-url..."
                                value={blLiveUrlDrafts[it.id] ?? it.live_backlink_url ?? ''}
                                onChange={(e) => setBlLiveUrlDrafts({ ...blLiveUrlDrafts, [it.id]: e.target.value })}
                                style={{ fontSize: 12, padding: '5px 8px', borderRadius: 6, border: '1px solid #CBD5E1', minWidth: 185 }}
                              />
                              <button
                                type="button"
                                className="gos-btn"
                                style={{ padding: '5px 10px', fontSize: 11 }}
                                disabled={blVerifyingId === it.id}
                                onClick={() => handleVerifyBacklink(it)}
                              >
                                {blVerifyingId === it.id ? 'Checking...' : 'Verify Live'}
                              </button>
                            </div>
                            {it.verified_live ? (
                              <div style={{ fontSize: 11, fontWeight: 700, color: '#15803D', marginTop: 4 }}>
                                VERIFIED LIVE ({it.rel_type || 'dofollow'}) &bull; {it.anchor_text || 'lucohire.com'}
                              </div>
                            ) : it.notes ? (
                              <div style={{ fontSize: 11, color: '#64748B', marginTop: 4 }}>{it.notes}</div>
                            ) : null}
                          </td>
                          <td>
                            <select
                              className="gos-select"
                              style={{ fontSize: 12, padding: '4px 8px' }}
                              value={it.status}
                              onChange={async (e) => {
                                await updateGrowthBacklink(it.id, { status: e.target.value });
                                loadBacklinks(blPagination.page);
                              }}
                            >
                              <option value="OPPORTUNITY">OPPORTUNITY</option>
                              <option value="OUTREACH_SENT">OUTREACH_SENT</option>
                              <option value="PUBLISHED">PUBLISHED</option>
                              <option value="REJECTED">REJECTED</option>
                            </select>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>

                <div className="gos-pagination">
                  <span>
                    Showing page {blPagination.page} of {blPagination.totalPages} ({blPagination.totalItems.toLocaleString('en-IN')} opportunities)
                  </span>
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <button
                      type="button"
                      className="gos-page-btn"
                      disabled={blPagination.page <= 1}
                      onClick={() => loadBacklinks(blPagination.page - 1)}
                    >
                      Prev
                    </button>
                    <button type="button" className="gos-page-btn active">{blPagination.page}</button>
                    <button
                      type="button"
                      className="gos-page-btn"
                      disabled={blPagination.page >= blPagination.totalPages}
                      onClick={() => loadBacklinks(blPagination.page + 1)}
                    >
                      Next
                    </button>
                  </div>
                </div>
              </div>
            </>
          )}

          {p6View === 'competitors' && (
            <>
              {p6CompFocus !== 'all' && (
                <div className="gos-filter-bar" style={{ marginBottom: 14 }}>
                  <span style={{ fontWeight: 700 }}>
                    {p6CompFocus === 'gaps' ? `Focused View: ${p6GapCount} Actionable Competitor Gaps` : `Focused View: ${p6CompCount} Audited Competitor Sites`}
                  </span>
                  <button type="button" className="gos-btn" style={{ padding: '4px 12px', fontSize: 12 }} onClick={() => setP6CompFocus('all')}>
                    Show Both Gaps &amp; Table
                  </button>
                </div>
              )}

              {(p6CompFocus === 'all' || p6CompFocus === 'gaps') && (Array.isArray(compData?.structuredGaps) && compData.structuredGaps.length > 0 ? (
                <div className="gos-table-wrap" style={{ marginBottom: 16 }}>
                  <div style={{ padding: '12px 16px', fontWeight: 800, fontSize: '13.5px', borderBottom: '1px solid #FDE68A', background: '#FFFBEB', color: '#92400E', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                    <span>Actionable Competitor Gaps vs LucoHire ({compData.structuredGaps.length} Identified Gaps &bull; {compData.lucohireBenchmarks?.liveProgrammaticPages || 0} Live Job Pages &bull; {compData.lucohireBenchmarks?.publishedContentGuides || 0} Guides)</span>
                  </div>
                  <table className="gos-table">
                    <thead>
                      <tr>
                        <th>Gap No.</th>
                        <th>Competitor &amp; Segment</th>
                        <th>What Competitor Has</th>
                        <th>What LucoHire Must Do</th>
                        <th>Target Page / Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {compData.structuredGaps.map((sg: any) => (
                        <tr key={sg.gapNo}>
                          <td style={{ fontWeight: 800 }}>#{sg.gapNo}</td>
                          <td>
                            <div style={{ fontWeight: 700, color: '#111827' }}>{sg.competitor}</div>
                            <span className="gos-pill job" style={{ marginTop: 3, display: 'inline-block' }}>{sg.segment}</span>
                          </td>
                          <td style={{ fontSize: 12.5, color: '#334155' }}>{sg.whatTheyHave}</td>
                          <td style={{ fontSize: 12.5, color: '#92400E', fontWeight: 600 }}>{sg.whatLucoHireMustDo}</td>
                          <td style={{ fontSize: 12, fontFamily: 'monospace', color: '#4A3AE0', fontWeight: 600 }}>{sg.pageOrAction}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : compData?.aggregatedGaps?.length > 0 ? (
                <div style={{ background: '#FFFBEB', border: '1px solid #FDE68A', borderRadius: 12, padding: 16, marginBottom: 16 }}>
                  <div style={{ fontWeight: 800, fontSize: 14, color: '#92400E', marginBottom: 8 }}>
                    Top Actionable Competitor Gaps vs LucoHire ({compData.lucohireBenchmarks?.liveProgrammaticPages || 0} Live Job Pages &bull; {compData.lucohireBenchmarks?.publishedContentGuides || 0} Guides)
                  </div>
                  <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, color: '#78350F', lineHeight: 1.6 }}>
                    {compData.aggregatedGaps.map((g: string, idx: number) => (
                      <li key={idx}>{g}</li>
                    ))}
                  </ul>
                </div>
              ) : null)}

              {(p6CompFocus === 'all' || p6CompFocus === 'table') && (
              <div className="gos-table-wrap">
                <div style={{ padding: '12px 16px', fontWeight: 800, fontSize: '13.5px', borderBottom: '1px solid #E5E7EB', color: '#111827', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                  <span>Competitor Gap Audit (Node.js fetch + Cheerio HTML Scraper)</span>
                  {compData?.latestRun && (
                    <span className="gos-pill src-search">
                      Run ID: {compData.latestRun.run_id} &bull; {compData.latestRun.competitors_succeeded}/{compData.latestRun.competitors_crawled} Crawled
                    </span>
                  )}
                </div>
                <table className="gos-table">
                  <thead>
                    <tr>
                      <th>Competitor &amp; Segment</th>
                      <th>Domain Authority &amp; Free Source</th>
                      <th>HTTP &amp; Size</th>
                      <th>Detected JSON-LD Schemas</th>
                      <th>Extracted H2 Topics</th>
                      <th>Identified Gaps &amp; Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {!compData?.competitors?.length ? (
                      <tr><td colSpan={6} style={{ textAlign: 'center', padding: 28, color: '#6B7280' }}>No competitor crawl recorded yet. Click <strong>Run Competitor Gap Crawl</strong> above.</td></tr>
                    ) : (
                      compData.competitors.map((c: any) => (
                        <tr key={c.id}>
                          <td>
                            <div style={{ fontWeight: 700, color: '#111827' }}>{c.competitor_name}</div>
                            <span className="gos-pill job" style={{ marginTop: 4, display: 'inline-block' }}>{c.segment}</span>
                            <div style={{ marginTop: 4 }}>
                              <a href={c.target_url} target="_blank" rel="noopener noreferrer" style={{ fontSize: 11.5, color: '#4A3AE0', textDecoration: 'none' }}>
                                {c.domain}
                              </a>
                            </div>
                          </td>
                          <td>
                            <div style={{ fontWeight: 800, fontSize: 12.5, color: '#15803D' }}>{c.da_score || 'N/A'}</div>
                            <div style={{ fontSize: 11, color: '#475569', marginTop: 2 }}>
                              Source: {c.da_source || 'Moz Free Domain Analysis'}
                            </div>
                            {c.da_check_url && (
                              <a href={c.da_check_url} target="_blank" rel="noopener noreferrer" style={{ fontSize: 11, color: '#4A3AE0', textDecoration: 'none', display: 'inline-block', marginTop: 3 }}>
                                Verify on Moz Free &rarr;
                              </a>
                            )}
                          </td>
                          <td>
                            <span className={`gos-pill ${c.crawl_status === 'SUCCESS' && c.http_status === 200 ? 'src-search' : 'salary'}`}>
                              {c.crawl_status === 'FAILED' ? `FAILED (HTTP ${c.http_status})` : `HTTP ${c.http_status}`}
                            </span>
                            <div style={{ fontSize: 12, color: '#475569', marginTop: 4 }}>
                              {Number(c.word_count || 0).toLocaleString('en-IN')} words &bull; {c.internal_links_count} links
                            </div>
                          </td>
                          <td style={{ fontSize: 12, fontWeight: 600 }}>
                            {(c.detected_schemas || []).join(', ') || 'None detected'}
                          </td>
                          <td style={{ fontSize: 12, color: '#334155', maxWidth: 260 }}>
                            {(c.h2_topics || []).slice(0, 4).join(' · ') || c.page_title || '—'}
                          </td>
                          <td style={{ fontSize: 12, color: '#92400E', maxWidth: 280 }}>
                            {(c.gaps_json || []).map((g: any, gi: number) => (
                              <div key={gi} style={{ marginBottom: 4 }}>&bull; {typeof g === 'string' ? g : g?.summary || g?.whatLucoHireMustDo || ''}</div>
                            ))}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
              )}
            </>
          )}
        </>
      )}

      {/* PHASE 7 TAB: WEEKLY CONTENT DISTRIBUTION DRAFTS & GOOGLE ALERTS */}
      {subTab === 'distribution' && (
        <>
          <div className="gos-header">
            <div>
              <h2 style={{ margin: 0, fontSize: '19px', fontWeight: 800, color: '#111827', display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <Share2 size={20} color="#4A3AE0" /> Growth OS &mdash; Content Distribution &amp; Brand Alerts (Phase 7)
                <span className={`gos-pill ${(distData?.summary?.currentWeekDrafts || 0) >= 5 ? 'src-search' : 'salary'}`}>
                  {distData?.summary?.currentWeekDrafts || 0} / 5 Drafts ({distData?.currentWeek || 'This Week'})
                </span>
                <span className={`gos-pill ${(distData?.summary?.postedCount || 0) > 0 ? 'src-search' : 'salary'}`}>
                  {distData?.phaseStatus || 'Technical Fixes Done (0 Live Posted Links)'}
                </span>
              </h2>
              <div style={{ fontSize: '12px', color: '#6B7280', marginTop: '4px' }}>
                Manual Approval Only (Zero Auto-Posting) &bull; Distinct 5-Role / 4-Pillar Rotation &bull; 850+w Medium Articles + Canonical URL &bull; Free Live Google Alerts RSS
                {distData?.summary?.lastAlertSync ? ` · Alerts Last Synced: ${new Date(distData.summary.lastAlertSync).toLocaleString('en-IN')}` : ''}
              </div>
            </div>
            <div className="gos-actions">
              <button type="button" className="gos-btn" onClick={() => loadDistribution(1)} disabled={distLoading}>
                <RefreshCw size={14} /> Refresh
              </button>
              <button
                type="button"
                className="gos-btn primary"
                disabled={distGenerating}
                onClick={() => handleGenerateDistribution(false)}
              >
                <Sparkles size={14} /> {distGenerating ? 'Generating 5 Weekly Drafts...' : 'Generate 5 Weekly Drafts'}
              </button>
            </div>
          </div>

          {/* 5 Clickable Phase 7 KPI Cards */}
          <div className="gos-kpi-grid cols-5">
            <button
              type="button"
              className={`gos-kpi-card ${p7View === 'drafts' && distStatusFilter === 'all' ? 'active' : ''}`}
              onClick={() => {
                setP7View('drafts');
                setDistStatusFilter('all');
                loadDistribution(1, { status: 'all' });
              }}
            >
              <span className="gos-kpi-label">This Week&apos;s Drafts</span>
              <span className="gos-kpi-value" style={{ color: (distData?.summary?.currentWeekDrafts || 0) >= 5 ? '#15803D' : '#111827' }}>
                {distData?.summary?.currentWeekDrafts || 0} / 5
              </span>
              <span className="gos-kpi-sub">Total stored: {distData?.summary?.totalDrafts || 0} sets</span>
            </button>

            <button
              type="button"
              className={`gos-kpi-card ${p7View === 'drafts' && distStatusFilter === 'DRAFT' ? 'active' : ''}`}
              onClick={() => {
                setP7View('drafts');
                setDistStatusFilter('DRAFT');
                loadDistribution(1, { status: 'DRAFT' });
              }}
            >
              <span className="gos-kpi-label">Pending Approval</span>
              <span className="gos-kpi-value" style={{ color: '#4A3AE0' }}>{distData?.summary?.pendingDraftCount || 0}</span>
              <span className="gos-kpi-sub">Awaiting owner review</span>
            </button>

            <button
              type="button"
              className={`gos-kpi-card ${p7View === 'drafts' && distStatusFilter === 'APPROVED' ? 'active' : ''}`}
              onClick={() => {
                setP7View('drafts');
                setDistStatusFilter('APPROVED');
                loadDistribution(1, { status: 'APPROVED' });
              }}
            >
              <span className="gos-kpi-label">Approved (Ready)</span>
              <span className="gos-kpi-value" style={{ color: '#0369A1' }}>{distData?.summary?.approvedCount || 0}</span>
              <span className="gos-kpi-sub">Copy &amp; manually post</span>
            </button>

            <button
              type="button"
              className={`gos-kpi-card ${p7View === 'drafts' && distStatusFilter === 'POSTED' ? 'active' : ''}`}
              onClick={() => {
                setP7View('drafts');
                setDistStatusFilter('POSTED');
                loadDistribution(1, { status: 'POSTED' });
              }}
            >
              <span className="gos-kpi-label">Manually Posted</span>
              <span className="gos-kpi-value" style={{ color: '#15803D' }}>{distData?.summary?.postedCount || 0}</span>
              <span className="gos-kpi-sub">Published after approval</span>
            </button>

            <button
              type="button"
              className={`gos-kpi-card ${p7View === 'alerts' ? 'active' : ''}`}
              onClick={() => setP7View('alerts')}
            >
              <span className="gos-kpi-label">Google Alerts (&ldquo;LucoHire&rdquo;)</span>
              <span className="gos-kpi-value" style={{ color: '#15803D' }}>{distData?.summary?.activeBrandAlerts || 4}</span>
              <span className="gos-kpi-sub">Free brand monitoring rules</span>
            </button>
          </div>

          <div style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
            <button
              type="button"
              className={`gos-btn ${p7View === 'drafts' ? 'primary' : ''}`}
              onClick={() => setP7View('drafts')}
            >
              <FileText size={14} /> 1. Weekly Multi-Channel Drafts ({distData?.summary?.totalDrafts || 0})
            </button>
            <button
              type="button"
              className={`gos-btn ${p7View === 'alerts' ? 'primary' : ''}`}
              onClick={() => setP7View('alerts')}
            >
              <Bell size={14} /> 2. Free Google Alerts (&ldquo;LucoHire&rdquo;) ({distData?.summary?.activeBrandAlerts || 4})
            </button>
          </div>

          {p7View === 'drafts' && (
            <>
              {Array.isArray(distData?.nextWeekPlan) && distData.nextWeekPlan.length > 0 && (
                <div className="gos-table-wrap" style={{ marginBottom: 14 }}>
                  <div style={{ padding: '10px 16px', fontWeight: 800, fontSize: 13, borderBottom: '1px solid #E5E7EB', background: '#F8FAFC', color: '#1E293B', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                    <span>Next Week Rotation Plan ({distData.nextWeekKey}) &mdash; 5 Distinct Roles / 0 Same-Week Repeats</span>
                    <span className="gos-pill src-search">Automated Anti-Repeat Rotation Ready</span>
                  </div>
                  <table className="gos-table">
                    <thead>
                      <tr>
                        <th>Slot</th>
                        <th>Content Pillar</th>
                        <th>Role / Guide</th>
                        <th>Canonical URL</th>
                      </tr>
                    </thead>
                    <tbody>
                      {distData.nextWeekPlan.map((nw: any, idx: number) => (
                        <tr key={nw.urlPath}>
                          <td style={{ fontWeight: 800 }}>#{idx + 1}</td>
                          <td><span className="gos-pill job">{contentTypeLabel(nw.pillar)}</span></td>
                          <td style={{ fontWeight: 700, color: '#111827' }}>{nw.title}</td>
                          <td style={{ fontSize: 12, fontFamily: 'monospace', color: '#4A3AE0' }}>https://lucohire.com{nw.urlPath}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="gos-toolbar" style={{ marginBottom: 14 }}>
                <div className="gos-search">
                  <Search size={15} color="#6B7280" />
                  <input
                    type="text"
                    placeholder="Search draft title, source URL, or Quora question..."
                    value={distSearch}
                    onChange={(e) => setDistSearch(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') loadDistribution(1); }}
                  />
                </div>
                <select
                  className="gos-select"
                  value={distWeekFilter}
                  onChange={(e) => {
                    const v = e.target.value;
                    setDistWeekFilter(v);
                    loadDistribution(1, { week: v });
                  }}
                >
                  <option value="all">All Weeks</option>
                  {(distData?.availableWeeks || []).map((wk: string) => (
                    <option key={wk} value={wk}>{wk}</option>
                  ))}
                </select>
                <select
                  className="gos-select"
                  value={distStatusFilter}
                  onChange={(e) => {
                    const v = e.target.value;
                    setDistStatusFilter(v);
                    loadDistribution(1, { status: v });
                  }}
                >
                  <option value="all">All Approval Statuses</option>
                  <option value="DRAFT">DRAFT (Pending Approval)</option>
                  <option value="APPROVED">APPROVED (Ready to Post)</option>
                  <option value="POSTED">POSTED (Manually Published)</option>
                  <option value="REJECTED">REJECTED</option>
                </select>
              </div>

              {distLoading ? (
                <div className="gos-table-wrap" style={{ padding: 28, textAlign: 'center', color: '#6B7280' }}>Loading weekly drafts...</div>
              ) : !(distData?.drafts?.length) ? (
                <div className="gos-table-wrap" style={{ padding: 28, textAlign: 'center', color: '#6B7280' }}>
                  No distribution drafts matching filters. Click <strong>Generate 5 Weekly Drafts</strong> above.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                  {distData.drafts.map((d: any) => {
                    const ch = activeChannels[d.id] || 'linkedin';
                    const activeBody =
                      ch === 'linkedin'
                        ? d.linkedin_draft
                        : ch === 'instagram'
                          ? d.instagram_draft
                          : ch === 'quora'
                            ? `Question: ${d.quora_question}\n\n${d.quora_answer}`
                            : d.medium_article;

                    return (
                      <div key={d.id} className="gos-table-wrap" style={{ padding: 18 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12, marginBottom: 12 }}>
                          <div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                              <span className="gos-pill job">{d.week_key}</span>
                              <span className="gos-pill resume">{d.source_page_type}</span>
                              <span className={`gos-pill ${d.status === 'POSTED' ? 'src-search' : d.status === 'APPROVED' ? 'src-gsc' : 'salary'}`}>
                                {d.status}
                              </span>
                            </div>
                            <h3 style={{ margin: '8px 0 4px', fontSize: 16, fontWeight: 800, color: '#0F172A' }}>{d.source_title}</h3>
                            <a
                              href={d.source_url_path}
                              target="_blank"
                              rel="noopener noreferrer"
                              style={{ fontSize: 12.5, color: '#4A3AE0', fontWeight: 600, textDecoration: 'none' }}
                            >
                              https://lucohire.com{d.source_url_path} &rarr;
                            </a>
                          </div>

                          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                            {d.status === 'DRAFT' && (
                              <button
                                type="button"
                                className="gos-btn primary"
                                style={{ fontSize: 12, padding: '6px 12px' }}
                                onClick={async () => {
                                  await updateGrowthDistributionDraft(d.id, { status: 'APPROVED' });
                                  showToast(`Approved draft for ${d.source_title}`);
                                  loadDistribution(distData.pagination?.page || 1);
                                }}
                              >
                                <CheckCircle2 size={13} /> Owner Approve
                              </button>
                            )}
                            {d.status !== 'POSTED' && (
                              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                                <input
                                  type="url"
                                  placeholder="LinkedIn live URL..."
                                  value={postedUrlDrafts[d.id]?.linkedin ?? d.posted_urls_json?.linkedin ?? ''}
                                  onChange={(e) =>
                                    setPostedUrlDrafts({
                                      ...postedUrlDrafts,
                                      [d.id]: { ...(postedUrlDrafts[d.id] || {}), linkedin: e.target.value },
                                    })
                                  }
                                  style={{ fontSize: 11.5, padding: '5px 8px', borderRadius: 6, border: '1px solid #CBD5E1', width: 170 }}
                                />
                                <input
                                  type="url"
                                  placeholder="Medium live URL..."
                                  value={postedUrlDrafts[d.id]?.medium ?? d.posted_urls_json?.medium ?? ''}
                                  onChange={(e) =>
                                    setPostedUrlDrafts({
                                      ...postedUrlDrafts,
                                      [d.id]: { ...(postedUrlDrafts[d.id] || {}), medium: e.target.value },
                                    })
                                  }
                                  style={{ fontSize: 11.5, padding: '5px 8px', borderRadius: 6, border: '1px solid #CBD5E1', width: 170 }}
                                />
                                <button
                                  type="button"
                                  className="gos-btn"
                                  style={{ fontSize: 12, padding: '6px 12px', color: '#15803D', borderColor: '#86EFAC' }}
                                  onClick={async () => {
                                    const liUrl = String(postedUrlDrafts[d.id]?.linkedin ?? d.posted_urls_json?.linkedin ?? '').trim();
                                    const medUrl = String(postedUrlDrafts[d.id]?.medium ?? d.posted_urls_json?.medium ?? '').trim();
                                    await updateGrowthDistributionDraft(d.id, {
                                      status: 'POSTED',
                                      postedUrls: {
                                        ...(d.posted_urls_json || {}),
                                        ...(liUrl ? { linkedin: liUrl } : {}),
                                        ...(medUrl ? { medium: medUrl } : {}),
                                      },
                                    });
                                    showToast(`Marked manually posted: ${d.source_title}`);
                                    loadDistribution(distData.pagination?.page || 1);
                                  }}
                                >
                                  Mark Manually Posted
                                </button>
                              </div>
                            )}
                            {d.status === 'POSTED' && (d.posted_urls_json?.linkedin || d.posted_urls_json?.medium) && (
                              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', fontSize: 11.5 }}>
                                {d.posted_urls_json?.linkedin && (
                                  <a href={d.posted_urls_json.linkedin} target="_blank" rel="noopener noreferrer" style={{ color: '#4A3AE0', fontWeight: 700 }}>
                                    LinkedIn Live &rarr;
                                  </a>
                                )}
                                {d.posted_urls_json?.medium && (
                                  <a href={d.posted_urls_json.medium} target="_blank" rel="noopener noreferrer" style={{ color: '#15803D', fontWeight: 700 }}>
                                    Medium Live &rarr;
                                  </a>
                                )}
                              </div>
                            )}
                            {d.status !== 'DRAFT' && (
                              <button
                                type="button"
                                className="gos-btn"
                                style={{ fontSize: 12, padding: '6px 12px' }}
                                onClick={async () => {
                                  await updateGrowthDistributionDraft(d.id, { status: 'DRAFT' });
                                  loadDistribution(distData.pagination?.page || 1);
                                }}
                              >
                                Reset to Draft
                              </button>
                            )}
                          </div>
                        </div>

                        {/* 4-Channel Tabs */}
                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
                          {[
                            { id: 'linkedin' as const, label: `LinkedIn (${d.linkedin_word_count}w / ~200w)` },
                            { id: 'instagram' as const, label: `Instagram (${d.instagram_word_count}w / ~50w)` },
                            { id: 'quora' as const, label: 'Quora Q&A' },
                            { id: 'medium' as const, label: `Medium Article (${d.medium_word_count}w)` },
                          ].map((t) => (
                            <button
                              key={t.id}
                              type="button"
                              className={`gos-tab-btn ${ch === t.id ? 'active' : ''}`}
                              style={{ padding: '6px 12px', fontSize: 12 }}
                              onClick={() => setActiveChannels({ ...activeChannels, [d.id]: t.id })}
                            >
                              {t.label}
                            </button>
                          ))}
                          <button
                            type="button"
                            className="gos-btn"
                            style={{ marginLeft: 'auto', fontSize: 12, padding: '6px 12px' }}
                            onClick={() => {
                              navigator.clipboard?.writeText(activeBody);
                              showToast(`Copied ${ch.toUpperCase()} draft to clipboard`);
                            }}
                          >
                            <Copy size={13} /> Copy {ch.toUpperCase()} Draft
                          </button>
                        </div>

                        <pre
                          style={{
                            margin: 0,
                            padding: 14,
                            background: '#F8FAFC',
                            border: '1px solid #E2E8F0',
                            borderRadius: 10,
                            whiteSpace: 'pre-wrap',
                            fontFamily: 'Inter, system-ui, sans-serif',
                            fontSize: 13,
                            lineHeight: 1.6,
                            color: '#1E293B',
                            maxHeight: 280,
                            overflowY: 'auto',
                          }}
                        >
                          {activeBody}
                        </pre>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {p7View === 'alerts' && (
            <div className="gos-table-wrap">
              <div style={{ padding: '14px 16px', fontWeight: 800, fontSize: 14, borderBottom: '1px solid #E5E7EB', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
                <span>Free Google Alerts Brand Monitoring (&ldquo;LucoHire&rdquo;)</span>
                <div style={{ display: 'flex', gap: 8 }}>
                  <a
                    href="https://www.google.com/alerts"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="gos-btn"
                    style={{ textDecoration: 'none', fontSize: 12 }}
                  >
                    <ExternalLink size={13} /> Open google.com/alerts
                  </a>
                  <button
                    type="button"
                    className="gos-btn primary"
                    style={{ fontSize: 12 }}
                    onClick={async () => {
                      const r = await syncGrowthBrandAlerts();
                      showToast(`Checked ${r.feedsChecked} RSS feeds (${r.totalMentions} mentions parsed)`);
                      loadDistribution(1);
                    }}
                  >
                    <RefreshCw size={13} /> Sync Configured RSS Feeds
                  </button>
                </div>
              </div>
              <table className="gos-table">
                <thead>
                  <tr>
                    <th>Alert Search Query</th>
                    <th>Google Alerts Setup &amp; Status</th>
                    <th>Optional Google Alerts RSS Feed URL</th>
                    <th>Tracked Mentions</th>
                  </tr>
                </thead>
                <tbody>
                  {(distData?.brandAlerts || []).map((al: any) => (
                    <tr key={al.id}>
                      <td style={{ fontWeight: 800, color: '#111827', fontFamily: 'monospace' }}>
                        {al.alert_query}
                        {al.last_checked_at && (
                          <div style={{ fontSize: 10.5, fontFamily: 'sans-serif', fontWeight: 500, color: '#64748B', marginTop: 3 }}>
                            Synced: {new Date(al.last_checked_at).toLocaleString('en-IN')}
                          </div>
                        )}
                      </td>
                      <td>
                        <select
                          className="gos-select"
                          style={{ fontSize: 12, padding: '4px 8px' }}
                          value={al.status}
                          onChange={async (e) => {
                            await updateGrowthBrandAlert(al.id, { status: e.target.value });
                            loadDistribution(1);
                          }}
                        >
                          <option value="CONFIGURED">CONFIGURED (Ready in Google Alerts)</option>
                          <option value="ACTIVE">ACTIVE (Monitoring Live)</option>
                        </select>
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          <input
                            type="url"
                            placeholder="Paste Google Alerts RSS feed XML URL..."
                            value={rssDrafts[al.id] ?? al.rss_feed_url ?? ''}
                            onChange={(e) => setRssDrafts({ ...rssDrafts, [al.id]: e.target.value })}
                            style={{ fontSize: 12, padding: '5px 8px', borderRadius: 6, border: '1px solid #CBD5E1', minWidth: 230 }}
                          />
                          <button
                            type="button"
                            className="gos-btn"
                            style={{ fontSize: 11, padding: '5px 10px' }}
                            onClick={async () => {
                              await updateGrowthBrandAlert(al.id, {
                                status: 'ACTIVE',
                                rssFeedUrl: (rssDrafts[al.id] ?? al.rss_feed_url ?? '').trim(),
                              });
                              showToast(`Saved Google Alert RSS for ${al.alert_query}`);
                              loadDistribution(1);
                            }}
                          >
                            Save
                          </button>
                        </div>
                      </td>
                      <td style={{ fontSize: 12, color: '#475569' }}>
                        {al.mentions_count > 0 ? (
                          <strong>{al.mentions_count} live mentions parsed</strong>
                        ) : (
                          <span>{(al.latest_mentions_json?.[0]?.title) || 'Ready in google.com/alerts'}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {Array.isArray(distData?.runs) && distData.runs.length > 0 && (
            <div className="gos-table-wrap" style={{ marginTop: 18 }}>
              <div style={{ padding: '12px 16px', fontWeight: 800, fontSize: '13.5px', borderBottom: '1px solid #E5E7EB', color: '#111827' }}>
                Recent Weekly Distribution Runs (node-cron + Manual)
              </div>
              <table className="gos-table">
                <thead>
                  <tr>
                    <th>Run ID</th>
                    <th>Week</th>
                    <th>Trigger</th>
                    <th>Drafts Created</th>
                    <th>Notes</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {distData.runs.map((run: any) => (
                    <tr key={run.run_id}>
                      <td style={{ fontFamily: 'monospace', fontWeight: 700 }}>{run.run_id}</td>
                      <td>{run.week_key}</td>
                      <td>{run.trigger_type}</td>
                      <td><strong>{run.drafts_created}</strong></td>
                      <td style={{ fontSize: 12, color: '#475569' }}>{run.notes}</td>
                      <td><span className="gos-pill src-search">{run.status}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {/* PHASE 8 TAB: CONVERSION FUNNEL & REAL RAZORPAY REVENUE */}
      {subTab === 'revenue' && (
        <>
          <div className="gos-header">
            <div>
              <h2 style={{ margin: 0, fontSize: '19px', fontWeight: 800, color: '#111827', display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <DollarSign size={20} color="#15803D" /> Growth OS &mdash; Conversion Funnel &amp; Real Revenue (Phase 8)
                <span className={`gos-pill ${revData?.razorpayMode === 'LIVE' ? 'src-search' : 'salary'}`} style={revData?.razorpayMode !== 'LIVE' ? { background: '#FEE2E2', color: '#B91C1C', border: '1px solid #FCA5A5' } : undefined}>
                  Razorpay Key: {revData?.razorpayMode || 'LIVE'} ({revData?.razorpayKeyMasked || 'rzp_live_...'}) {revData?.razorpayMode === 'LIVE' ? '· TEST KEY NOT IN LIVE REVENUE' : '· TEST MODE (EXCLUDED FROM LIVE REVENUE)'}
                </span>
                <span className={`gos-pill ${String(revData?.phaseStatus || 'Done').startsWith('Done') ? 'src-search' : 'salary'}`}>
                  {revData?.phaseStatus || 'Done (Live — Ready for Testing)'} &bull; Net &#8377;{Number(revData?.summary?.realRevenueInr || 0).toLocaleString('en-IN')}
                </span>
              </h2>
              <div style={{ fontSize: '12px', color: '#6B7280', marginTop: '4px' }}>
                Real PostgreSQL + Razorpay REST API Data (Zero Estimates) &bull; {Number(revData?.summary?.excludedTestPaymentsCount || 0)} &times; &#8377;1 test checks excluded from revenue
                {revData?.lastSyncRun ? ` · Run ID: ${revData.lastSyncRun.run_id} (${new Date(revData.lastSyncRun.created_at).toLocaleString('en-IN')})` : ''}
              </div>
            </div>
            <div className="gos-actions">
              <button
                type="button"
                className="gos-btn"
                onClick={() => downloadGrowthRevenueCsv(revSearch).catch((e) => showToast(e.message))}
              >
                <Download size={14} /> Export CSV
              </button>
              <button
                type="button"
                className="gos-btn primary"
                disabled={revSyncing}
                onClick={handleSyncRazorpay}
              >
                <RefreshCw size={14} /> {revSyncing ? 'Syncing Razorpay API...' : 'Sync Real Razorpay API'}
              </button>
            </div>
          </div>

          {/* Visual 6-Stage Funnel Flow Strip */}
          <div className="gos-funnel-strip">
            <span style={{ fontWeight: 800, color: '#1E293B' }}>Tracked Journey:</span>
            <span><strong>1. Landing Page</strong> ({revData?.summary?.trackedPagesCount || 0}) &rarr;</span>
            <span><strong>2. Visitors</strong> ({Number(revData?.summary?.visitors || 0).toLocaleString('en-IN')}) &rarr;</span>
            <span><strong>3. Signups</strong> ({Number(revData?.summary?.signups || 0).toLocaleString('en-IN')}) &rarr;</span>
            <span><strong>4. Resume Journey</strong> ({Number(revData?.summary?.resumeJourneys || 0).toLocaleString('en-IN')}) &rarr;</span>
            <span><strong>5. Checkout</strong> ({Number(revData?.summary?.checkouts || 0).toLocaleString('en-IN')}) &rarr;</span>
            <span style={{ color: '#15803D', fontWeight: 800 }}><strong>6. Paid (Razorpay)</strong>: {revData?.summary?.subscriptions || 0} (&#8377;{Number(revData?.summary?.realRevenueInr || 0).toLocaleString('en-IN')})</span>
          </div>

          {/* 6 Clickable Phase 8 KPI Cards (Clean 3x2 Grid) */}
          <div className="gos-kpi-grid cols-3">
            <button
              type="button"
              className={`gos-kpi-card ${p8View === 'pages' && p8CardFilter === 'all_pages' ? 'active' : ''}`}
              onClick={() => {
                setP8View('pages');
                setP8CardFilter('all_pages');
              }}
            >
              <span className="gos-kpi-label">Tracked Pages</span>
              <span className="gos-kpi-value">{revData?.summary?.trackedPagesCount || 0}</span>
              <span className="gos-kpi-sub">{Number(revData?.summary?.visitors || 0).toLocaleString('en-IN')} attributed visits &middot; Click for all</span>
            </button>

            <button
              type="button"
              className={`gos-kpi-card ${p8View === 'pages' && p8CardFilter === 'signups' ? 'active' : ''}`}
              onClick={() => {
                setP8View('pages');
                setP8CardFilter('signups');
              }}
            >
              <span className="gos-kpi-label">Real DB Signups</span>
              <span className="gos-kpi-value" style={{ color: '#4A3AE0' }}>{revData?.summary?.signups || 0}</span>
              <span className="gos-kpi-sub">Click to filter pages with signups</span>
            </button>

            <button
              type="button"
              className={`gos-kpi-card ${p8View === 'pages' && p8CardFilter === 'resume' ? 'active' : ''}`}
              onClick={() => {
                setP8View('pages');
                setP8CardFilter('resume');
              }}
            >
              <span className="gos-kpi-label">Resume Journeys</span>
              <span className="gos-kpi-value">{revData?.summary?.resumeJourneys || 0}</span>
              <span className="gos-kpi-sub">Click to filter ATS check pages</span>
            </button>

            <button
              type="button"
              className={`gos-kpi-card ${p8View === 'ledger' && p8CardFilter === 'checkouts' ? 'active' : ''}`}
              onClick={() => {
                setP8View('ledger');
                setP8CardFilter('checkouts');
              }}
            >
              <span className="gos-kpi-label">Unique User Checkouts</span>
              <span className="gos-kpi-value">{revData?.summary?.checkouts || 0}</span>
              <span className="gos-kpi-sub">{revData?.orderReconciliation?.totalOrders || 0} total orders (incl. retries &amp; guest)</span>
            </button>

            <button
              type="button"
              className={`gos-kpi-card ${p8View === 'ledger' && p8CardFilter === 'captured' ? 'active' : ''}`}
              onClick={() => {
                setP8View('ledger');
                setP8CardFilter('captured');
              }}
            >
              <span className="gos-kpi-label">Captured Payments</span>
              <span className="gos-kpi-value" style={{ color: '#15803D' }}>{revData?.summary?.subscriptions || 0}</span>
              <span className="gos-kpi-sub">Click to filter captured paid txns</span>
            </button>

            <button
              type="button"
              className={`gos-kpi-card ${p8View === 'pages' && p8CardFilter === 'revenue' ? 'active' : ''}`}
              onClick={() => {
                setP8View('pages');
                setP8CardFilter('revenue');
              }}
              style={{ background: p8CardFilter === 'revenue' ? '#DCFCE7' : '#F0FDF4', borderColor: '#86EFAC' }}
            >
              <span className="gos-kpi-label">Real Revenue (INR)</span>
              <span className="gos-kpi-value" style={{ color: '#15803D' }}>
                &#8377;{Number(revData?.summary?.realRevenueInr || 0).toLocaleString('en-IN')}
              </span>
              <span className="gos-kpi-sub">Click for revenue-generating pages</span>
            </button>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className={`gos-btn ${p8View === 'pages' ? 'primary' : ''}`}
              onClick={() => {
                setP8View('pages');
                if (p8CardFilter === 'checkouts' || p8CardFilter === 'captured') setP8CardFilter('all_pages');
              }}
            >
              <Layers size={14} /> 1. Page &rarr; Signup &rarr; Revenue Attribution ({filteredP8Pages.length})
            </button>
            <button
              type="button"
              className={`gos-btn ${p8View === 'ledger' ? 'primary' : ''}`}
              onClick={() => {
                setP8View('ledger');
                if (p8CardFilter !== 'captured') setP8CardFilter('checkouts');
              }}
            >
              <DollarSign size={14} /> 2. Real Razorpay API Payments Ledger ({filteredP8Payments.length})
            </button>
          </div>

          {p8View === 'pages' && (
            <>
              {p8CardFilter !== 'all_pages' && (
                <div className="gos-filter-bar">
                  <span style={{ fontWeight: 700 }}>
                    Showing Pages With {p8CardFilter === 'signups' ? 'Signups (> 0)' : p8CardFilter === 'resume' ? 'Resume Journeys (> 0)' : 'Real Razorpay Revenue (> ₹0)'} ({filteredP8Pages.length})
                  </span>
                  <button type="button" className="gos-btn" style={{ padding: '4px 12px', fontSize: 12 }} onClick={() => setP8CardFilter('all_pages')}>
                    Show All Tracked Pages
                  </button>
                </div>
              )}

              <div className="gos-toolbar">
                <div className="gos-search">
                  <Search size={15} color="#6B7280" />
                  <input
                    type="text"
                    placeholder="Filter landing page path (e.g. /resume-check, /jobs-in-bangalore)..."
                    value={revSearch}
                    onChange={(e) => setRevSearch(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') loadRevenue(revSearch); }}
                  />
                </div>
                <button type="button" className="gos-btn primary" onClick={() => loadRevenue(revSearch)}>
                  Apply
                </button>
              </div>

              <div className="gos-table-wrap">
                <table className="gos-table">
                  <thead>
                    <tr>
                      <th>Landing Page</th>
                      <th>Visitors</th>
                      <th>Signups</th>
                      <th>Resume Journeys</th>
                      <th>Checkouts</th>
                      <th>Subscriptions</th>
                      <th>Real Revenue (INR)</th>
                      <th>Paid %</th>
                    </tr>
                  </thead>
                  <tbody>
                    {revLoading ? (
                      <tr><td colSpan={8} style={{ textAlign: 'center', padding: 28, color: '#6B7280' }}>Loading conversion &amp; revenue attribution...</td></tr>
                    ) : !filteredP8Pages.length ? (
                      <tr><td colSpan={8} style={{ textAlign: 'center', padding: 28, color: '#6B7280' }}>No matching pages for this filter.</td></tr>
                    ) : (
                      filteredP8Pages.map((row: any) => (
                        <tr key={row.landingPage}>
                          <td>
                            <a
                              href={row.landingPage}
                              target="_blank"
                              rel="noopener noreferrer"
                              style={{ fontWeight: 700, color: '#4A3AE0', textDecoration: 'none' }}
                            >
                              {row.landingPage}
                            </a>
                          </td>
                          <td>{Number(row.visitors || 0).toLocaleString('en-IN')}</td>
                          <td style={{ fontWeight: 700 }}>{row.signups}</td>
                          <td>{row.resumeJourneys}</td>
                          <td>{row.checkouts}</td>
                          <td style={{ fontWeight: 800, color: row.subscriptions > 0 ? '#15803D' : '#475569' }}>{row.subscriptions}</td>
                          <td style={{ fontWeight: 800, color: row.revenueInr > 0 ? '#15803D' : '#475569' }}>
                            &#8377;{Number(row.revenueInr || 0).toLocaleString('en-IN')}
                          </td>
                          <td>{row.paidRatePct}%</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {p8View === 'ledger' && (
            <div className="gos-table-wrap">
              <div style={{ padding: '12px 16px', fontWeight: 800, fontSize: 13.5, borderBottom: '1px solid #E5E7EB', color: '#111827', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <span>
                  {p8CardFilter === 'captured' ? 'Captured Paid Transactions Only' : 'All Razorpay API Transactions'} ({filteredP8Payments.length})
                </span>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  {p8CardFilter === 'captured' && (
                    <button type="button" className="gos-btn" style={{ padding: '4px 10px', fontSize: 11.5 }} onClick={() => setP8CardFilter('checkouts')}>
                      Show All ({rawP8Payments.length})
                    </button>
                  )}
                  <span className="gos-pill src-search">
                    Captured: &#8377;{Number(revData?.summary?.realRevenueInr || 0).toLocaleString('en-IN')} ({revData?.summary?.subscriptions || 0} payments)
                  </span>
                </div>
              </div>
              <table className="gos-table">
                <thead>
                  <tr>
                    <th>Razorpay Payment ID</th>
                    <th>Status</th>
                    <th>Amount</th>
                    <th>Method</th>
                    <th>Customer Email</th>
                    <th>Plan</th>
                    <th>Attributed Page</th>
                    <th>Created</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredP8Payments.map((p: any) => {
                    const isTest = Boolean(p.is_test_payment) || Number(p.amount_inr || 0) <= 1 || String(p.email || '').toLowerCase() === 'void@razorpay.com';
                    return (
                    <tr key={p.razorpay_payment_id} style={{ opacity: isTest ? 0.72 : 1 }}>
                      <td style={{ fontFamily: 'monospace', fontWeight: 700, fontSize: 12 }}>{p.razorpay_payment_id}</td>
                      <td>
                        <span className={`gos-pill ${p.status === 'captured' && !isTest ? 'src-search' : 'salary'}`}>
                          {isTest ? `TEST (${String(p.status || '').toUpperCase()}) · EXCLUDED` : String(p.status || '').toUpperCase()}
                        </span>
                      </td>
                      <td style={{ fontWeight: 800 }}>&#8377;{Number(p.amount_inr || 0).toLocaleString('en-IN')}</td>
                      <td>{p.method || '—'}</td>
                      <td style={{ fontSize: 12 }}>{p.email || '—'}</td>
                      <td style={{ fontSize: 12 }}>{p.plan_name || '—'}</td>
                      <td style={{ fontSize: 12, color: '#4A3AE0', fontWeight: 600 }}>{p.landing_page || '/'}</td>
                      <td style={{ fontSize: 12, color: '#6B7280' }}>
                        {p.razorpay_created_at ? new Date(p.razorpay_created_at).toLocaleString('en-IN') : '—'}
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* End-to-End ₹499 Attribution Chain */}
          {Array.isArray(revData?.attributionChains) && revData.attributionChains.length > 0 && (
            <div className="gos-table-wrap" style={{ marginTop: 18 }}>
              <div style={{ padding: '12px 16px', fontWeight: 800, fontSize: '13.5px', borderBottom: '1px solid #BBF7D0', background: '#F0FDF4', color: '#166534', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                <span>Verified End-to-End Real Revenue Attribution Chain (Excluding {Number(revData?.summary?.excludedTestPaymentsCount || 0)} &times; &#8377;1 Test Payments)</span>
                <span className="gos-pill src-search">Net Captured: &#8377;{Number(revData?.summary?.realRevenueInr || 0).toLocaleString('en-IN')}</span>
              </div>
              <div style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
                {revData.attributionChains.map((ch: any) => (
                  <div key={ch.razorpayPayment?.paymentId} style={{ border: '1px solid #CBD5E1', borderRadius: 10, padding: 12, background: '#FFFFFF', fontSize: 12.5, lineHeight: 1.6 }}>
                    <div style={{ fontWeight: 800, color: '#111827', marginBottom: 6 }}>
                      &#8377;{Number(ch.razorpayPayment?.amountInr || 0).toLocaleString('en-IN')} &bull; {ch.razorpayPayment?.planName} ({ch.razorpayPayment?.method?.toUpperCase()})
                    </div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', color: '#334155' }}>
                      <span className="gos-pill job">1. Landing: <code>{ch.landingPage || '/'}</code></span>
                      <span>&rarr;</span>
                      <span className="gos-pill resume">
                        2. Signup: {ch.candidate ? `Candidate #${ch.candidate.id} (${ch.email})` : ch.email}
                      </span>
                      <span>&rarr;</span>
                      <span className="gos-pill salary">
                        3. Resume Usage Logs: {ch.usageLogs?.length ? ch.usageLogs.map((u: any) => `#${u.id}`).join(', ') : '0 logs'}
                      </span>
                      <span>&rarr;</span>
                      <span className="gos-pill interview">
                        4. DB Order: {ch.dbOrder ? `#${ch.dbOrder.id} (${ch.dbOrder.orderId} · ${ch.dbOrder.status})` : ch.razorpayPayment?.orderId}
                      </span>
                      <span>&rarr;</span>
                      <span className="gos-pill src-search">
                        5. Razorpay: {ch.razorpayPayment?.paymentId} (&#8377;{Number(ch.razorpayPayment?.amountInr || 0).toLocaleString('en-IN')} Captured)
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Signups vs Orders Reconciliation (19 Signups vs 39 Orders) */}
          {revData?.orderReconciliation && (
            <div className="gos-table-wrap" style={{ marginTop: 18 }}>
              <div style={{ padding: '12px 16px', fontWeight: 800, fontSize: '13.5px', borderBottom: '1px solid #E5E7EB', color: '#111827', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                <span>Signups vs. Checkout Orders Reconciliation ({revData.orderReconciliation.totalSignups} Accounts vs {revData.orderReconciliation.totalOrders} Orders)</span>
                <button
                  type="button"
                  className="gos-btn"
                  style={{ padding: '4px 10px', fontSize: 11.5 }}
                  onClick={() => setShowDbOrders(!showDbOrders)}
                >
                  {showDbOrders ? 'Hide DB Orders Breakdown' : `Inspect All ${revData.orderReconciliation.recentDbOrders?.length || 0} DB Orders`}
                </button>
              </div>
              <div style={{ padding: 14, fontSize: 12.5, color: '#334155', lineHeight: 1.6, background: '#F8FAFC' }}>
                <div>{revData.orderReconciliation.note}</div>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 8 }}>
                  <span className="gos-pill job">Candidates: {revData.orderReconciliation.candidatesCount}</span>
                  <span className="gos-pill job">Recruiters: {revData.orderReconciliation.recruitersCount}</span>
                  <span className="gos-pill resume">Logged-In User Orders: {revData.orderReconciliation.linkedUserOrders}</span>
                  <span className="gos-pill salary">Guest / Pre-Signup Orders: {revData.orderReconciliation.guestOrders}</span>
                  <span className="gos-pill interview">Abandoned / Created Orders: {revData.orderReconciliation.abandonedOrCreatedOrders}</span>
                  <span className="gos-pill src-search">Test Payments Excluded: {revData.orderReconciliation.excludedTestPaymentsCount} &times; &#8377;1</span>
                </div>
              </div>
              {showDbOrders && Array.isArray(revData.orderReconciliation.recentDbOrders) && (
                <table className="gos-table">
                  <thead>
                    <tr>
                      <th>DB Order #</th>
                      <th>User / Guest</th>
                      <th>Plan</th>
                      <th>Amount (INR)</th>
                      <th>Razorpay Order ID</th>
                      <th>Status</th>
                      <th>Created</th>
                    </tr>
                  </thead>
                  <tbody>
                    {revData.orderReconciliation.recentDbOrders.map((o: any) => (
                      <tr key={o.id}>
                        <td style={{ fontWeight: 700 }}>#{o.id}</td>
                        <td style={{ fontSize: 12 }}>{o.email} {o.user_id ? `(UID #${o.user_id})` : '(Guest)'}</td>
                        <td style={{ fontSize: 12 }}>{o.plan_name}</td>
                        <td style={{ fontWeight: 700 }}>&#8377;{(Number(o.amount || 0) / 100).toLocaleString('en-IN')}</td>
                        <td style={{ fontFamily: 'monospace', fontSize: 11.5 }}>{o.razorpay_order_id}</td>
                        <td><span className={`gos-pill ${o.status === 'captured' ? 'src-search' : 'salary'}`}>{String(o.status || '').toUpperCase()}</span></td>
                        <td style={{ fontSize: 11.5, color: '#6B7280' }}>{new Date(o.created_at).toLocaleString('en-IN')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {/* Corrected Master Phase Status Checklist */}
          {Array.isArray(revData?.masterChecklist) && revData.masterChecklist.length > 0 && (
            <div className="gos-table-wrap" style={{ marginTop: 18 }}>
              <div style={{ padding: '12px 16px', fontWeight: 800, fontSize: '13.5px', borderBottom: '1px solid #E5E7EB', color: '#111827' }}>
                Growth OS Master Audit Checklist (Accurate Live Phase Statuses)
              </div>
              <table className="gos-table">
                <thead>
                  <tr>
                    <th>Phase</th>
                    <th>Scope</th>
                    <th>Current Honest Status</th>
                    <th>Pending Verification / Owner Action</th>
                  </tr>
                </thead>
                <tbody>
                  {revData.masterChecklist.map((mc: any) => (
                    <tr key={mc.phase}>
                      <td style={{ fontWeight: 800 }}>{mc.phase}</td>
                      <td style={{ fontWeight: 600, color: '#111827' }}>{mc.title}</td>
                      <td>
                        <span className={`gos-pill ${String(mc.status || '').startsWith('Done') && !String(mc.status).includes('Awaiting') ? 'src-search' : 'salary'}`}>
                          {mc.status}
                        </span>
                      </td>
                      <td style={{ fontSize: 12.5, color: '#475569' }}>{mc.ownerAction}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {Array.isArray(revData?.runs) && revData.runs.length > 0 && (
            <div className="gos-table-wrap" style={{ marginTop: 18 }}>
              <div style={{ padding: '12px 16px', fontWeight: 800, fontSize: '13.5px', borderBottom: '1px solid #E5E7EB', color: '#111827' }}>
                Recent Razorpay Revenue Sync Runs
              </div>
              <table className="gos-table">
                <thead>
                  <tr>
                    <th>Run ID</th>
                    <th>Mode</th>
                    <th>Trigger</th>
                    <th>Fetched</th>
                    <th>Captured</th>
                    <th>Real Revenue</th>
                    <th>Timestamp</th>
                  </tr>
                </thead>
                <tbody>
                  {revData.runs.map((run: any) => (
                    <tr key={run.run_id}>
                      <td style={{ fontFamily: 'monospace', fontWeight: 700 }}>{run.run_id}</td>
                      <td><span className="gos-pill src-search">{run.razorpay_mode}</span></td>
                      <td>{run.trigger_type}</td>
                      <td>{run.payments_fetched}</td>
                      <td><strong>{run.captured_count}</strong></td>
                      <td style={{ fontWeight: 800, color: '#15803D' }}>&#8377;{Number(run.captured_revenue_inr || 0).toLocaleString('en-IN')}</td>
                      <td style={{ fontSize: 12, color: '#6B7280' }}>
                        {new Date(run.created_at).toLocaleString('en-IN')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
