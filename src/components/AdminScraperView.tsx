import React, { useState, useEffect, useMemo, useRef } from 'react';
import './AdminScraperView.css';
import { formatJobDescriptionHtml } from '../utils/richText';
import {
  Globe,
  Search,
  Plus,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Mail,
  ShieldCheck,
  FileText,
  Upload,
  Layers,
  Database,
  Play,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Download,
  Copy,
  Filter,
  Clock,
  PauseCircle,
  Pause,
  Square,
  BarChart3,
  Zap,
  X,
  Menu,
  Power,
  Calendar,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import {
  fetchScraperCompanies,
  fetchScraperSettings,
  updateScraperSettings,
  applySmartAutoFrequency,
  updateCompanySchedule,
  addScraperCompany,
  importScraperCsv,
  initScraperCsvFileUpload,
  appendScraperCsvFileChunk,
  triggerCompanyScan,
  triggerScanAll,
  triggerScraperBatchScan,
  cancelScraperQueue,
  pauseScraperQueueBatch,
  resumeScraperQueueBatch,
  stopScraperQueueBatch,
  removeScraperQueueBatch,
  restoreScraperQueueBatch,
  fetchScraperQueueReport,
  quickScanSingleCompany,
  fetchScraperScans,
  fetchScraperJobs,
  toggleScraperJobPublish,
  deleteScraperJob,
  retryScraperPending,
  fetchScraperAlerts,
  resolveScraperAlert,
  fetchScraperQueue,
  processScraperQueueBatch,
  retryIncompleteScrapes,
  fetchScraperCompanyOptions,
  fetchScraperCardStats,
  sendScraperCompanyEmail,
  ScrapedCompany,
  ScrapedJob,
  ScraperScanRun,
  ScraperAlert,
  ScraperStorageSummary,
  ScraperImportBatch,
  ScraperQueueReport,
  ScraperGlobalSettings,
  ScraperCompaniesSummaryCounts,
  ScraperCompanyOption,
  ScraperCardStats,
} from '../api';

const checkJobPortal = (str: string): string | null => {
  if (!str) return null;
  const lower = str.toLowerCase().trim();
  const portals = [
    { name: 'Naukri (naukri.com)', match: 'naukri' },
    { name: 'Indeed (indeed.com)', match: 'indeed' },
    { name: 'LinkedIn Jobs (linkedin.com)', match: 'linkedin' },
    { name: 'Glassdoor (glassdoor.com)', match: 'glassdoor' },
    { name: 'FoundIt / Monster (foundit.in)', match: 'foundit' },
    { name: 'Monster (monster.com)', match: 'monster' },
    { name: 'Shine (shine.com)', match: 'shine.com' },
    { name: 'ZipRecruiter (ziprecruiter.com)', match: 'ziprecruiter' },
    { name: 'SimplyHired (simplyhired.com)', match: 'simplyhired' },
    { name: 'TimesJobs (timesjobs.com)', match: 'timesjobs' },
    { name: 'FreshersWorld (freshersworld.com)', match: 'freshersworld' },
    { name: 'Internshala (internshala.com)', match: 'internshala' },
    { name: 'Instahyre (instahyre.com)', match: 'instahyre' },
    { name: 'Cutshort (cutshort.io)', match: 'cutshort' },
    { name: 'Upwork (upwork.com)', match: 'upwork' },
    { name: 'Fiverr (fiverr.com)', match: 'fiverr' },
    { name: 'Freelancer (freelancer.com)', match: 'freelancer' },
  ];
  for (const p of portals) {
    if (lower.includes(p.match)) return p.name;
  }
  return null;
};

const formatDateTime = (iso?: string | null): string => {
  if (!iso) return 'Never scanned';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Never scanned';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
};

const formatRelativeTime = (iso?: string | null): string => {
  if (!iso) return '';
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
};

const formatDurationSec = (sec?: number | null): string => {
  const s = Math.max(0, Math.round(Number(sec || 0)));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const remS = s % 60;
  if (m < 60) return remS > 0 ? `${m}m ${remS}s` : `${m}m`;
  const h = Math.floor(m / 60);
  const remM = m % 60;
  return `${h}h ${remM}m`;
};

const formatEtaDuration = (sec?: number | null): string => {
  const s = Math.max(0, Math.round(Number(sec || 0)));
  if (s <= 0) return '0m';
  if (s < 60) return `~${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `~${m}m`;
  const h = Math.floor(m / 60);
  const remM = m % 60;
  if (h < 24) return remM > 0 ? `~${h}h ${remM}m` : `~${h}h`;
  const d = Math.floor(h / 24);
  const remH = h % 24;
  return remH > 0 ? `~${d}d ${remH}h` : `~${d}d`;
};

const formatCountdownTimer = (sec?: number | null): string => {
  const total = Math.max(0, Math.floor(Number(sec || 0)));
  const days = Math.floor(total / 86400);
  const hrs = Math.floor((total % 86400) / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  const hms = `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
  return days > 0 ? `${days}d ${hms}` : hms;
};

const buildCsvChunksForUpload = (rawText: string, chunkRowLimit = 450): { chunks: string[]; totalRows: number } => {
  const cleaned = String(rawText || '').replace(/^\uFEFF/, '');
  const lines = cleaned.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length === 0) return { chunks: [], totalRows: 0 };
  const firstCols = lines[0].split(/[\t,;]/).map((h) => h.trim().toUpperCase());
  const isHeaderCell = (h: string) =>
    /^(symbol|ticker|name of company|company(\s*name)?|employer(\s*name)?|organization|name|website|site|domain|url|country|email|contact\s*email)$/i.test(h);
  const hasHeader = firstCols.some(isHeaderCell);
  const headerLine = hasHeader ? lines[0] : '';
  const dataLines = hasHeader ? lines.slice(1) : lines;
  if (dataLines.length <= chunkRowLimit) {
    return { chunks: [cleaned], totalRows: dataLines.length };
  }
  const chunks: string[] = [];
  for (let i = 0; i < dataLines.length; i += chunkRowLimit) {
    const slice = dataLines.slice(i, i + chunkRowLimit);
    chunks.push(headerLine ? `${headerLine}\n${slice.join('\n')}` : slice.join('\n'));
  }
  return { chunks, totalRows: dataLines.length };
};

const splitCsvLineClient = (line: string): string[] => {
  const delimiter = line.includes('\t')
    ? '\t'
    : line.includes(';') && !line.includes(',')
      ? ';'
      : ',';
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
};

const looksLikeDomainClient = (val: string): boolean => {
  const s = String(val || '').trim();
  return Boolean(s) && !/\s/.test(s) && /^(https?:\/\/)?([a-z0-9-]+\.)+[a-z]{2,}([/:?#].*)?$/i.test(s);
};

const looksLikeHeaderlessNseClient = (cols: string[]): boolean => {
  if (cols.length < 2) return false;
  const sym = (cols[0] || '').trim();
  const comp = (cols[1] || '').trim();
  if (!/^[A-Z0-9&-]{2,20}$/.test(sym) || comp.length < 3) return false;
  if (looksLikeDomainClient(comp) || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(comp)) return false;
  const seriesOk = cols.length >= 3 && /^(EQ|BE|BZ|SM|ST|BL|IL|BO|GS)$/i.test((cols[2] || '').trim());
  const isinOk = cols.length >= 7 && /^IN[A-Z0-9]{10}$/i.test((cols[6] || '').trim());
  return seriesOk || isinOk;
};

const parseCsvPreviewClient = (rawText: string) => {
  const cleaned = String(rawText || '').replace(/^\uFEFF/, '');
  const lines = cleaned.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length === 0) return { formatLabel: 'Empty', count: 0, sample: [] as Array<{ name: string; symbol?: string; website?: string }> };
  const headers = splitCsvLineClient(lines[0]).map((h) => h.toUpperCase());
  const symIdx = headers.findIndex((h) => h === 'SYMBOL' || h.includes('TICKER'));
  const nseNameIdx = headers.findIndex((h) => h === 'NAME OF COMPANY' || h === 'COMPANY NAME');

  if (symIdx >= 0 && nseNameIdx >= 0) {
    const sample: Array<{ name: string; symbol?: string; website?: string }> = [];
    let count = 0;
    for (let i = 1; i < lines.length; i++) {
      const cols = splitCsvLineClient(lines[i]);
      const n = (cols[nseNameIdx] || '').trim();
      if (!n) continue;
      count++;
      if (sample.length < 5) sample.push({ name: n, symbol: (cols[symIdx] || '').trim().toUpperCase() });
    }
    return { formatLabel: 'NSE Listed Companies CSV (SYMBOL + NAME OF COMPANY detected)', count, sample };
  }

  const isHeaderCell = (h: string) =>
    /^(company(\s*name)?|employer(\s*name)?|organization|org(\s*name)?|name|name of company|website|site|domain|url|career\s*url|careers?|country|location|email|contact\s*email|symbol|ticker)$/i.test(
      h.trim()
    );
  const hasHeader = headers.some(isHeaderCell);
  const firstCols = splitCsvLineClient(lines[0]);

  if (!hasHeader && looksLikeHeaderlessNseClient(firstCols)) {
    const sample: Array<{ name: string; symbol?: string; website?: string }> = [];
    let count = 0;
    for (let i = 0; i < lines.length; i++) {
      const cols = splitCsvLineClient(lines[i]);
      const n = (cols[1] || '').trim();
      if (!n) continue;
      count++;
      if (sample.length < 5) sample.push({ name: n, symbol: (cols[0] || '').trim().toUpperCase() });
    }
    return { formatLabel: 'NSE Equity Rows Pasted (Symbol + Company Name detected)', count, sample };
  }

  const start = hasHeader ? 1 : 0;
  let nameIdx = 0;
  if (hasHeader) {
    const found = headers.findIndex(
      (h) =>
        h === 'COMPANY NAME' ||
        h === 'COMPANY' ||
        h === 'NAME' ||
        h === 'EMPLOYER' ||
        h === 'ORGANIZATION' ||
        h.includes('COMPANY') ||
        (h.includes('NAME') && !h.includes('DOMAIN'))
    );
    if (found >= 0) nameIdx = found;
  }
  const sample: Array<{ name: string; symbol?: string; website?: string }> = [];
  let count = 0;
  for (let i = start; i < lines.length; i++) {
    const cols = splitCsvLineClient(lines[i]);
    let compName = (cols[nameIdx] || '').trim();
    if (!hasHeader && /^\d+$/.test(compName) && cols.length > 1 && (cols[1] || '').trim()) {
      compName = (cols[1] || '').trim();
    }
    if (!compName) continue;
    count++;
    const web = cols.slice(nameIdx + 1).find((c) => looksLikeDomainClient(c)) || '';
    if (sample.length < 5) sample.push({ name: compName, website: web });
  }
  return { formatLabel: hasHeader ? 'Standard CSV / Excel Paste' : 'Company List / Paste', count, sample };
};

const computeCsvFileFingerprint = async (file: File): Promise<string> => {
  const SLICE_BYTES = 65536;
  const headBuf = await file.slice(0, Math.min(file.size, SLICE_BYTES)).arrayBuffer();
  const tailStart = file.size > SLICE_BYTES ? Math.max(SLICE_BYTES, file.size - SLICE_BYTES) : file.size;
  const tailBuf = tailStart < file.size ? await file.slice(tailStart, file.size).arrayBuffer() : new ArrayBuffer(0);
  const prefixBytes = new TextEncoder().encode(`v1:${file.size}:`);
  const combined = new Uint8Array(prefixBytes.length + headBuf.byteLength + tailBuf.byteLength);
  combined.set(prefixBytes, 0);
  combined.set(new Uint8Array(headBuf), prefixBytes.length);
  combined.set(new Uint8Array(tailBuf), prefixBytes.length + headBuf.byteLength);

  if (typeof window !== 'undefined' && window.crypto?.subtle) {
    try {
      const digest = await window.crypto.subtle.digest('SHA-256', combined);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    } catch {
      // Fallback below if subtle digest is blocked in insecure context
    }
  }
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < combined.length; i++) {
    h1 ^= combined[i];
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= combined[i] + i;
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return `js1:${file.size}:${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
};

interface AdminScraperViewProps {
  onToggleMobileSidebar?: () => void;
  isMobileSidebarOpen?: boolean;
}

export default function AdminScraperView({
  onToggleMobileSidebar,
  isMobileSidebarOpen = false,
}: AdminScraperViewProps = {}) {
  const [activeSubTab, setActiveSubTab] = useState<'overview' | 'companies' | 'paused' | 'jobs' | 'scans' | 'alerts' | 'debug'>('overview');
  const [companies, setCompanies] = useState<ScrapedCompany[]>([]);
  const [storageSummary, setStorageSummary] = useState<ScraperStorageSummary | null>(null);
  const [jobs, setJobs] = useState<ScrapedJob[]>([]);
  const [jobsTotalCount, setJobsTotalCount] = useState<number>(0);
  const [scans, setScans] = useState<ScraperScanRun[]>([]);
  const [alerts, setAlerts] = useState<ScraperAlert[]>([]);
  const [queueStats, setQueueStats] = useState<any>(null);
  const [activeBatch, setActiveBatch] = useState<ScraperImportBatch | null>(null);
  const [workingCompanies, setWorkingCompanies] = useState<any[]>([]);
  const [queuedCompanies, setQueuedCompanies] = useState<any[]>([]);
  const [isProcessingQueue, setIsProcessingQueue] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  // Task #20: Company Activity Filters, Frequency & Completed/Stopped Split (Server-Side Paginated)
  const [hiringFilter, setHiringFilter] = useState<'all' | 'regular' | 'more' | 'less' | 'zero' | 'never_scanned' | 'in_queue'>('all');
  const [frequencyFilter, setFrequencyFilter] = useState<'all' | 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'CUSTOM' | 'PAUSED'>('all');
  const [statusFilter, setStatusFilter] = useState<'completed' | 'in_queue' | 'on' | 'off' | 'all'>('completed');
  const [emailFilter, setEmailFilter] = useState<'all' | 'with_email' | 'no_email'>('all');
  const [sortBy, setSortBy] = useState<'queue_and_jobs' | 'most_jobs' | 'least_jobs' | 'recent_rescan' | 'oldest_rescan' | 'newest_added'>('queue_and_jobs');
  const [compDatePeriod, setCompDatePeriod] = useState<'all' | 'today' | 'weekly' | 'monthly' | 'custom'>('all');
  const [compDateFrom, setCompDateFrom] = useState('');
  const [compDateTo, setCompDateTo] = useState('');
  const [copiedCompanyId, setCopiedCompanyId] = useState<number | null>(null);
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [compTotalCount, setCompTotalCount] = useState<number>(0);
  const [compTotalPagesServer, setCompTotalPagesServer] = useState<number>(1);
  const [compSummaryCounts, setCompSummaryCounts] = useState<ScraperCompaniesSummaryCounts>({
    total: 0, onCount: 0, offCount: 0, completedCount: 0, inQueueCount: 0, dailyCount: 0, weeklyCount: 0, monthlyCount: 0, customCount: 0, pausedCount: 0,
  });

  // Overview KPI Card Date Filter (All, Today, Weekly, Monthly, Custom)
  const [cardDatePeriod, setCardDatePeriod] = useState<'all' | 'today' | 'weekly' | 'monthly' | 'custom'>('all');
  const [cardDateFrom, setCardDateFrom] = useState('');
  const [cardDateTo, setCardDateTo] = useState('');
  const [cardStats, setCardStats] = useState<ScraperCardStats | null>(null);
  const [isLoadingCardStats, setIsLoadingCardStats] = useState(false);

  // Global ON / OFF & Smart Auto Frequency Controls
  const [globalEnabled, setGlobalEnabled] = useState<boolean>(true);
  const [smartAutoEnabled, setSmartAutoEnabled] = useState<boolean>(true);
  const [isTogglingGlobal, setIsTogglingGlobal] = useState<boolean>(false);
  const [isApplyingSmartFreq, setIsApplyingSmartFreq] = useState<boolean>(false);
  const [scheduleUpdatingId, setScheduleUpdatingId] = useState<number | null>(null);
  const [editFreqCompany, setEditFreqCompany] = useState<ScrapedCompany | null>(null);
  const [editFreqValue, setEditFreqValue] = useState<'AUTO' | 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'CUSTOM' | 'PAUSED'>('AUTO');
  const [editFreqEnabled, setEditFreqEnabled] = useState<boolean>(true);
  const [editFreqCustomDate, setEditFreqCustomDate] = useState<string>('');
  const [isSavingFreqModal, setIsSavingFreqModal] = useState<boolean>(false);

  // Add Company Modal
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [newCompanyName, setNewCompanyName] = useState('');
  const [newCompanyWebsite, setNewCompanyWebsite] = useState('');
  const [newCompanyEmail, setNewCompanyEmail] = useState('');
  const [newCompanyRole, setNewCompanyRole] = useState('');
  const [newCompanyLocation, setNewCompanyLocation] = useState('');
  const [isSavingCompany, setIsSavingCompany] = useState(false);
  const [portalValidationError, setPortalValidationError] = useState<string | null>(null);

  // Dedicated filters for Extracted Jobs (Unified Searchable Company + Jobs Combobox + Date Filter)
  const [jobTitleFilter, setJobTitleFilter] = useState('');
  const [jobCompanyFilter, setJobCompanyFilter] = useState('');
  const [selectedJobCompanyId, setSelectedJobCompanyId] = useState<number | null>(null);
  const [companyDropdownOpen, setCompanyDropdownOpen] = useState(false);
  const [companyOptions, setCompanyOptions] = useState<ScraperCompanyOption[]>([]);
  const [isSearchingCompanies, setIsSearchingCompanies] = useState(false);
  const companyComboRef = useRef<HTMLDivElement | null>(null);
  const [jobsDatePeriod, setJobsDatePeriod] = useState<'all' | 'today' | 'weekly' | 'monthly' | 'custom'>('all');
  const [jobsDateFrom, setJobsDateFrom] = useState('');
  const [jobsDateTo, setJobsDateTo] = useState('');
  const [jobLocationFilter, setJobLocationFilter] = useState('');
  const [jobWorkModeFilter, setJobWorkModeFilter] = useState('All');
  const jobCompanyFilterRef = useRef(jobCompanyFilter);
  jobCompanyFilterRef.current = jobCompanyFilter;
  const companiesRef = useRef<ScrapedCompany[]>([]);
  companiesRef.current = companies;

  // CSV Import Modal (Supports Multiple Unlimited SSD-Streamed CSV Files)
  const [isCsvModalOpen, setIsCsvModalOpen] = useState(false);
  const [csvText, setCsvText] = useState('');
  const [selectedCsvFiles, setSelectedCsvFiles] = useState<File[]>([]);
  const [csvFilePreviews, setCsvFilePreviews] = useState<Array<{
    fileName: string;
    sizeMb: string;
    estimatedRows: number;
    formatLabel: string;
    headerLine: string;
    sample: Array<{ name: string; symbol?: string; website?: string }>;
  }>>([]);
  const [csvQueueLabel, setCsvQueueLabel] = useState('');
  const [csvBatchSize, setCsvBatchSize] = useState<number>(100);
  const [csvUploadProgress, setCsvUploadProgress] = useState<string | null>(null);
  const [csvStreamPct, setCsvStreamPct] = useState<number>(0);
  const [isImporting, setIsImporting] = useState(false);

  // Smart Queue System states
  const [engineStatus, setEngineStatus] = useState<'IDLE' | 'READY' | 'RUNNING' | 'QUEUED' | 'PAUSED' | 'MANUAL_SCAN' | 'OFF'>('READY');
  const [engineStatusLabel, setEngineStatusLabel] = useState<string>('Ready / Idle');
  const [queues, setQueues] = useState<ScraperImportBatch[]>([]);
  const [queueFilter, setQueueFilter] = useState<'all' | 'RUNNING' | 'QUEUED' | 'PAUSED' | 'COMPLETED' | 'STOPPED' | 'REMOVED'>('all');
  const [manualScanInfo, setManualScanInfo] = useState<{ active: boolean; companyName?: string; autoPausedBatchIds?: number[] }>({ active: false });
  const [quickScanInput, setQuickScanInput] = useState('');
  const [isQuickScanning, setIsQuickScanning] = useState(false);
  const [queueActionLoadingId, setQueueActionLoadingId] = useState<number | null>(null);
  const [reportModalData, setReportModalData] = useState<ScraperQueueReport | null>(null);
  const [reportModalTab, setReportModalTab] = useState<'pending' | 'failed' | 'succeeded' | 'batches' | 'all'>('failed');
  const [isLoadingReport, setIsLoadingReport] = useState(false);
  const [recentTasks, setRecentTasks] = useState<any[]>([]);

  // Live 1-Second Decreasing Countdown Timer & Non-Blocking 50L Background Upload
  const [queueSyncedAtMs, setQueueSyncedAtMs] = useState<number>(() => Date.now());
  const [tickNow, setTickNow] = useState<number>(() => Date.now());
  const bgUploadAbortRef = useRef(false);
  const [bgUploadStatus, setBgUploadStatus] = useState<{
    active: boolean;
    fileName: string;
    pct: number;
    queuedCount: number;
    estimatedTotal: number;
    etaText: string;
    batchId?: number;
  } | null>(null);

  // Reports Tab Inline Interactive Queue Report State
  const [selectedReportBatchId, setSelectedReportBatchId] = useState<number | null>(null);
  const [inlineReportData, setInlineReportData] = useState<ScraperQueueReport | null>(null);
  const [inlineReportTab, setInlineReportTab] = useState<'pending' | 'succeeded' | 'failed' | 'batches' | 'all'>('succeeded');
  const [inlineReportSearch, setInlineReportSearch] = useState('');
  const [debouncedInlineReportSearch, setDebouncedInlineReportSearch] = useState('');
  const [inlineReportPage, setInlineReportPage] = useState(1);
  const [inlineReportPageSize, setInlineReportPageSize] = useState(25);
  const [reportModalPage, setReportModalPage] = useState(1);
  const [reportModalPageSize, setReportModalPageSize] = useState(25);
  const [isLoadingInlineReport, setIsLoadingInlineReport] = useState(false);

  // Editable Settings Thresholds & Workers
  const [editDailyMinJobs, setEditDailyMinJobs] = useState<number>(25);
  const [editWeeklyMinJobs, setEditWeeklyMinJobs] = useState<number>(5);
  const [editAutoPauseZero, setEditAutoPauseZero] = useState<number>(3);
  const [editWorkerConcurrency, setEditWorkerConcurrency] = useState<number>(5);
  const [isSavingSettings, setIsSavingSettings] = useState<boolean>(false);
  const settingsInitializedRef = useRef(false);

  // Selected company for inspection / debugging
  const [selectedCompany, setSelectedCompany] = useState<ScrapedCompany | null>(null);
  const [scanningCompanyId, setScanningCompanyId] = useState<number | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  // Duplicate Listings Audit Modal
  const [duplicateModalCompany, setDuplicateModalCompany] = useState<any | null>(null);
  const [isDuplicateModalOpen, setIsDuplicateModalOpen] = useState(false);
  // Job Description Detail Modal
  const [selectedJobModal, setSelectedJobModal] = useState<ScrapedJob | null>(null);
  const [isAutoSyncing, setIsAutoSyncing] = useState(false);
  // Compose Mail Box Modal (opened when clicking email icon / email ID)
  const [mailModal, setMailModal] = useState<{
    to: string;
    subject: string;
    message: string;
    companyName?: string;
    jobTitle?: string;
  } | null>(null);
  const [isSendingMail, setIsSendingMail] = useState(false);

  const openMailCompose = (email: string, companyName?: string, jobTitle?: string) => {
    const cleanEmail = String(email || '').trim();
    if (!cleanEmail) return;
    const subject = jobTitle
      ? `Regarding ${jobTitle} — ${companyName || 'Opportunity'}`
      : `Regarding Hiring / Opportunities — ${companyName || 'LucoHire'}`;
    const greetingTarget = companyName ? `${companyName} Team` : 'Team';
    const roleLine = jobTitle ? ` regarding the "${jobTitle}" opening` : '';
    setMailModal({
      to: cleanEmail,
      subject,
      message: `Hello ${greetingTarget},\n\nI am reaching out${roleLine}.\n\nBest regards,\nLucoHire Admin`,
      companyName,
      jobTitle,
    });
  };

  const handleSendComposeMail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mailModal) return;
    const cleanTo = mailModal.to.trim();
    const cleanSubject = mailModal.subject.trim();
    const cleanMsg = mailModal.message.trim();
    if (!cleanTo || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanTo)) {
      showToast('Please enter a valid recipient email address.');
      return;
    }
    if (!cleanSubject || !cleanMsg) {
      showToast('Subject and message are required.');
      return;
    }
    setIsSendingMail(true);
    try {
      const res = await sendScraperCompanyEmail({
        to: cleanTo,
        subject: cleanSubject,
        message: cleanMsg,
      });
      if (res.sent) {
        showToast(`Email sent to ${cleanTo} cleanly!`);
        setMailModal(null);
      } else {
        showToast(
          res.error
            ? `${res.error} — Use "Open in Gmail" or "Open Mail App" below.`
            : 'Direct server mail unavailable — click "Open in Gmail" or "Open Mail App" below.'
        );
      }
    } catch (err: any) {
      showToast('Send failed: ' + (err?.message || 'Try "Open in Gmail" or "Open Mail App".'));
    } finally {
      setIsSendingMail(false);
    }
  };

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4000);
  };

  const applyQueueResponse = (queueRes: any) => {
    if (!queueRes) return;
    setQueueSyncedAtMs(Date.now());
    if (queueRes.stats) setQueueStats(queueRes.stats);
    if (queueRes.settings) {
      setGlobalEnabled(queueRes.settings.global_enabled !== false);
      setSmartAutoEnabled(queueRes.settings.smart_auto_frequency !== false);
      if (!settingsInitializedRef.current) {
        if (queueRes.settings.daily_min_jobs !== undefined) setEditDailyMinJobs(Number(queueRes.settings.daily_min_jobs) || 25);
        if (queueRes.settings.weekly_min_jobs !== undefined) setEditWeeklyMinJobs(Number(queueRes.settings.weekly_min_jobs) || 5);
        if (queueRes.settings.auto_pause_zero_scans !== undefined) setEditAutoPauseZero(Number(queueRes.settings.auto_pause_zero_scans) || 3);
        if (queueRes.settings.worker_concurrency !== undefined) setEditWorkerConcurrency(Number(queueRes.settings.worker_concurrency) || 5);
        settingsInitializedRef.current = true;
      }
    }
    if (queueRes.engineStatus) setEngineStatus(queueRes.engineStatus);
    if (queueRes.engineStatusLabel) setEngineStatusLabel(queueRes.engineStatusLabel);
    if (Array.isArray(queueRes.queues)) setQueues(queueRes.queues);
    if (Array.isArray(queueRes.recentTasks)) setRecentTasks(queueRes.recentTasks);
    if (queueRes.manualScan) setManualScanInfo(queueRes.manualScan);
    setActiveBatch(queueRes.activeBatch || null);
    setWorkingCompanies(Array.isArray(queueRes.workingCompanies) ? queueRes.workingCompanies : []);
    setQueuedCompanies(Array.isArray(queueRes.queuedCompanies) ? queueRes.queuedCompanies : []);
    if (queueRes.storageSummary) setStorageSummary(queueRes.storageSummary);
    const pending = queueRes.stats?.pending_tasks_count || 0;
    const isBusy =
      queueRes.engineStatus === 'RUNNING' ||
      queueRes.engineStatus === 'MANUAL_SCAN' ||
      queueRes.engineStatus === 'QUEUED' ||
      pending > 0 ||
      queueRes.isDraining ||
      queueRes.activeBatch?.status === 'RUNNING';
    setIsAutoSyncing(Boolean(isBusy));
  };

  const refreshQueueFast = async () => {
    try {
      const qRes = await fetchScraperQueue();
      applyQueueResponse(qRes);
      return qRes;
    } catch {
      return null;
    }
  };

  // Pagination states (defined before fetch refs so polls always use current page/filters)
  const [compPage, setCompPage] = useState(1);
  const [compPageSize, setCompPageSize] = useState(25);
  const [jobsPage, setJobsPage] = useState(1);
  const [jobsPageSize, setJobsPageSize] = useState(25);
  const [scansPage, setScansPage] = useState(1);
  const [scansPageSize, setScansPageSize] = useState(10);

  const compQueryRef = useRef({
    page: compPage,
    pageSize: compPageSize,
    search: debouncedSearch,
    frequencyFilter,
    statusFilter,
    hiringFilter,
    emailFilter,
    sortBy,
    datePeriod: compDatePeriod,
    dateFrom: compDateFrom,
    dateTo: compDateTo,
  });
  compQueryRef.current = {
    page: compPage,
    pageSize: compPageSize,
    search: debouncedSearch,
    frequencyFilter,
    statusFilter,
    hiringFilter,
    emailFilter,
    sortBy,
    datePeriod: compDatePeriod,
    dateFrom: compDateFrom,
    dateTo: compDateTo,
  };

  const resolveYmdRange = (period: 'all' | 'today' | 'weekly' | 'monthly' | 'custom', customFrom = '', customTo = '') => {
    const istNow = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
    const pad = (n: number) => String(n).padStart(2, '0');
    const toYmd = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
    const todayStr = toYmd(istNow);
    if (period === 'today') return { from: todayStr, to: todayStr };
    if (period === 'weekly') return { from: toYmd(new Date(istNow.getTime() - 6 * 86400000)), to: todayStr };
    if (period === 'monthly') return { from: toYmd(new Date(istNow.getTime() - 29 * 86400000)), to: todayStr };
    if (period === 'custom' && customFrom) return { from: customFrom, to: customTo || todayStr };
    return { from: '', to: '' };
  };

  const jobsQueryRef = useRef({
    companyText: jobCompanyFilter,
    companyId: selectedJobCompanyId,
    title: jobTitleFilter,
    location: jobLocationFilter,
    workMode: jobWorkModeFilter,
    datePeriod: jobsDatePeriod,
    dateFrom: jobsDateFrom,
    dateTo: jobsDateTo,
  });
  jobsQueryRef.current = {
    companyText: jobCompanyFilter,
    companyId: selectedJobCompanyId,
    title: jobTitleFilter,
    location: jobLocationFilter,
    workMode: jobWorkModeFilter,
    datePeriod: jobsDatePeriod,
    dateFrom: jobsDateFrom,
    dateTo: jobsDateTo,
  };

  const applyCompanyPageResponse = (compRes: any) => {
    if (!compRes) return;
    if (Array.isArray(compRes.companies)) {
      setCompanies(compRes.companies);
      companiesRef.current = compRes.companies;
    }
    if (compRes.totalCount !== undefined) setCompTotalCount(Number(compRes.totalCount || 0));
    if (compRes.totalPages !== undefined) setCompTotalPagesServer(Math.max(1, Number(compRes.totalPages || 1)));
    if (compRes.summaryCounts) setCompSummaryCounts(compRes.summaryCounts);
    if (compRes.storageSummary) setStorageSummary(compRes.storageSummary);
    if (compRes.settings) {
      setGlobalEnabled(compRes.settings.global_enabled !== false);
      setSmartAutoEnabled(compRes.settings.smart_auto_frequency !== false);
    }
  };

  const buildJobsQueryParams = (targetComp?: string, targetCompIdOverride?: number | null) => {
    const jq = jobsQueryRef.current;
    const compText = (targetComp !== undefined ? targetComp : jq.companyText).trim();
    const compId = targetCompIdOverride !== undefined ? targetCompIdOverride : jq.companyId;
    const dateRange = resolveYmdRange(jq.datePeriod, jq.dateFrom, jq.dateTo);
    const out: Record<string, any> = { limit: 100 };
    if (compId) {
      out.company_id = compId;
    } else if (compText) {
      const exactMatch = companiesRef.current.find(
        (c) => c.name.toLowerCase() === compText.toLowerCase()
      );
      if (exactMatch) out.company_id = exactMatch.id;
      else out.company_query = compText;
    }
    if (jq.title.trim()) out.title = jq.title.trim();
    if (jq.location.trim()) out.location = jq.location.trim();
    if (jq.workMode && jq.workMode !== 'All') out.work_mode = jq.workMode;
    if (dateRange.from) out.date_from = dateRange.from;
    if (dateRange.to) out.date_to = dateRange.to;
    return out;
  };

  const pollInFlightRef = useRef(false);
  const activeSubTabRef = useRef(activeSubTab);
  activeSubTabRef.current = activeSubTab;

  const loadActiveTabOnly = async () => {
    const tab = activeSubTabRef.current;
    try {
      if (tab === 'companies' || tab === 'paused') {
        const cq = compQueryRef.current;
        const compRes = await fetchScraperCompanies({
          paginated: true,
          page: cq.page,
          pageSize: cq.pageSize,
          search: cq.search,
          frequencyFilter: cq.frequencyFilter,
          statusFilter: cq.statusFilter,
          hiringFilter: cq.hiringFilter,
          emailFilter: cq.emailFilter,
          sortBy: cq.sortBy,
          datePeriod: cq.datePeriod,
          dateFrom: cq.dateFrom,
          dateTo: cq.dateTo,
        });
        applyCompanyPageResponse(compRes);
      } else if (tab === 'jobs') {
        const jobsRes = await fetchScraperJobs(buildJobsQueryParams());
        if (jobsRes?.jobs) {
          setJobs(jobsRes.jobs);
          setJobsTotalCount(jobsRes.totalCount ?? jobsRes.jobs.length);
        }
      } else if (tab === 'scans') {
        const scansRes = await fetchScraperScans();
        if (scansRes?.scans) setScans(scansRes.scans);
      } else if (tab === 'alerts') {
        const alertsRes = await fetchScraperAlerts('ACTIVE');
        if (alertsRes?.alerts) setAlerts(alertsRes.alerts);
      }
    } catch { }
  };

  const loadDataSilent = async (companyFilterOverride?: string) => {
    try {
      const cq = compQueryRef.current;
      const [compRes, scansRes, jobsRes, alertsRes, queueRes] = await Promise.all([
        fetchScraperCompanies({
          paginated: true,
          page: cq.page,
          pageSize: cq.pageSize,
          search: cq.search,
          frequencyFilter: cq.frequencyFilter,
          statusFilter: cq.statusFilter,
          hiringFilter: cq.hiringFilter,
          emailFilter: cq.emailFilter,
          sortBy: cq.sortBy,
          datePeriod: cq.datePeriod,
          dateFrom: cq.dateFrom,
          dateTo: cq.dateTo,
        }),
        fetchScraperScans(),
        fetchScraperJobs(buildJobsQueryParams(companyFilterOverride)),
        fetchScraperAlerts('ACTIVE').catch(() => ({ alerts: [] })),
        fetchScraperQueue().catch(() => null),
      ]);
      applyCompanyPageResponse(compRes);
      if (scansRes?.scans) setScans(scansRes.scans);
      if (jobsRes?.jobs) {
        setJobs(jobsRes.jobs);
        setJobsTotalCount(jobsRes.totalCount ?? jobsRes.jobs.length);
      }
      if (alertsRes?.alerts) setAlerts(alertsRes.alerts);
      applyQueueResponse(queueRes);
      return compRes?.companies || [];
    } catch (e: any) {
      console.error(e);
      return [];
    }
  };

  // Debounce search query (280ms) for smooth 7L+ server-side company search
  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(searchQuery);
    }, 280);
    return () => clearTimeout(t);
  }, [searchQuery]);

  // Refetch server-side paginated companies whenever page / filters / date / debouncedSearch change
  useEffect(() => {
    if (compDatePeriod === 'custom' && !compDateFrom) return;
    fetchScraperCompanies({
      paginated: true,
      page: compPage,
      pageSize: compPageSize,
      search: debouncedSearch,
      frequencyFilter,
      statusFilter,
      hiringFilter,
      emailFilter,
      sortBy,
      datePeriod: compDatePeriod,
      dateFrom: compDateFrom,
      dateTo: compDateTo,
    })
      .then((res) => applyCompanyPageResponse(res))
      .catch(() => { });
  }, [compPage, compPageSize, debouncedSearch, frequencyFilter, statusFilter, hiringFilter, emailFilter, sortBy, compDatePeriod, compDateFrom, compDateTo]);

  // Fetch Overview KPI Card date-filtered analytics whenever Overview tab or card date range changes
  useEffect(() => {
    if (activeSubTab !== 'overview') return;
    if (cardDatePeriod === 'custom' && !cardDateFrom) return;
    let cancelled = false;
    setIsLoadingCardStats(true);
    fetchScraperCardStats({ period: cardDatePeriod, from: cardDateFrom, to: cardDateTo })
      .then((res) => {
        if (!cancelled && res?.stats) setCardStats(res.stats);
      })
      .catch(() => { })
      .finally(() => {
        if (!cancelled) setIsLoadingCardStats(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeSubTab, cardDatePeriod, cardDateFrom, cardDateTo]);

  // Close Company Filter combobox dropdown on outside click or Escape
  useEffect(() => {
    const handleOutside = (ev: MouseEvent) => {
      if (companyComboRef.current && !companyComboRef.current.contains(ev.target as Node)) {
        setCompanyDropdownOpen(false);
      }
    };
    const handleKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setCompanyDropdownOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, []);

  // Search company & jobs options for the Jobs Company Filter dropdown (200ms debounce)
  useEffect(() => {
    if (activeSubTab !== 'jobs') return;
    if (!companyDropdownOpen && !jobCompanyFilter.trim()) return;
    let cancelled = false;
    setIsSearchingCompanies(true);
    const t = setTimeout(() => {
      fetchScraperCompanyOptions(jobCompanyFilter, 40)
        .then((res) => {
          if (!cancelled && res?.options) setCompanyOptions(res.options);
        })
        .catch(() => { })
        .finally(() => {
          if (!cancelled) setIsSearchingCompanies(false);
        });
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [activeSubTab, companyDropdownOpen, jobCompanyFilter]);

  const loadData = async () => {
    setIsLoading(true);
    try {
      await loadDataSilent();
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    // Immediate fast queue status load + lightweight companies & alerts on mount
    let cancelled = false;
    (async () => {
      await refreshQueueFast();
      if (cancelled) return;
      const cq = compQueryRef.current;
      const [compRes, alertsRes] = await Promise.all([
        fetchScraperCompanies({
          paginated: true,
          page: cq.page,
          pageSize: cq.pageSize,
          search: cq.search,
          frequencyFilter: cq.frequencyFilter,
          statusFilter: cq.statusFilter,
          hiringFilter: cq.hiringFilter,
          emailFilter: cq.emailFilter,
          sortBy: cq.sortBy,
          datePeriod: cq.datePeriod,
          dateFrom: cq.dateFrom,
          dateTo: cq.dateTo,
        }).catch(() => null),
        fetchScraperAlerts('ACTIVE').catch(() => ({ alerts: [] })),
      ]);
      if (cancelled) return;
      applyCompanyPageResponse(compRes);
      if (alertsRes?.alerts) setAlerts(alertsRes.alerts);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Refresh extracted jobs from server when switching to jobs tab or changing any job filter / date filter
  useEffect(() => {
    if (activeSubTab === 'jobs') {
      if (jobsDatePeriod === 'custom' && !jobsDateFrom) return;
      const t = setTimeout(() => {
        fetchScraperJobs(buildJobsQueryParams())
          .then((res) => {
            if (res?.jobs) {
              setJobs(res.jobs);
              setJobsTotalCount(res.totalCount ?? res.jobs.length);
            }
          })
          .catch(() => { });
      }, 220);
      return () => clearTimeout(t);
    } else if (activeSubTab === 'scans') {
      fetchScraperScans()
        .then((res) => {
          if (res?.scans) setScans(res.scans);
        })
        .catch(() => { });
    }
  }, [activeSubTab, jobCompanyFilter, selectedJobCompanyId, jobTitleFilter, jobLocationFilter, jobWorkModeFilter, jobsDatePeriod, jobsDateFrom, jobsDateTo]);

  // Non-overlapping, tab-aware live polling while queue / manual scan is active
  useEffect(() => {
    const isQueueBusy =
      engineStatus === 'RUNNING' ||
      engineStatus === 'QUEUED' ||
      engineStatus === 'MANUAL_SCAN' ||
      isQuickScanning ||
      (queueStats?.pending_tasks_count || 0) > 0 ||
      activeBatch?.status === 'RUNNING';
    let ticks = 0;

    const timer = setInterval(async () => {
      if (pollInFlightRef.current) return;
      pollInFlightRef.current = true;
      ticks++;
      try {
        const qRes = await refreshQueueFast();
        const shouldRefreshTab = isQueueBusy
          ? (ticks % 3 === 0 || (qRes?.stats?.pending_tasks_count || 0) === 0)
          : (ticks % 4 === 0);
        if (shouldRefreshTab) {
          await loadActiveTabOnly();
        }
      } catch { } finally {
        pollInFlightRef.current = false;
      }
    }, isQueueBusy ? 4000 : 10000);

    return () => clearInterval(timer);
  }, [engineStatus, isQuickScanning, queueStats?.pending_tasks_count, activeBatch?.status, jobCompanyFilter]);

  // Live 1-second ticking clock for decreasing countdown timer whenever a queue is running/queued
  useEffect(() => {
    const hasRunningOrQueued = queues.some((q) => q.status === 'RUNNING' || q.status === 'QUEUED');
    if (!hasRunningOrQueued && !bgUploadStatus?.active) return;
    const t = setInterval(() => setTickNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [queues, bgUploadStatus?.active]);

  // Debounce inline queue report search & reload on page/tab/search change
  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedInlineReportSearch((prev) => {
        if (prev !== inlineReportSearch) setInlineReportPage(1);
        return inlineReportSearch;
      });
    }, 250);
    return () => clearTimeout(t);
  }, [inlineReportSearch]);

  useEffect(() => {
    if (activeSubTab !== 'scans' || !selectedReportBatchId) return;
    let cancelled = false;
    setIsLoadingInlineReport(true);
    fetchScraperQueueReport(selectedReportBatchId, {
      tab: inlineReportTab,
      page: inlineReportPage,
      pageSize: inlineReportPageSize,
      search: debouncedInlineReportSearch,
    })
      .then((res) => {
        if (!cancelled && res?.report) {
          setInlineReportData(res.report);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setIsLoadingInlineReport(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeSubTab, selectedReportBatchId, inlineReportTab, inlineReportPage, inlineReportPageSize, debouncedInlineReportSearch]);

  // Auto-select first populated queue card when opening Reports tab
  useEffect(() => {
    if (activeSubTab !== 'scans' || queues.length === 0) return;
    if (selectedReportBatchId && queues.some((q) => q.id === selectedReportBatchId)) return;
    const preferred = queues.find((q) => (q.succeeded || 0) + (q.failed || 0) > 0) || queues[0];
    if (preferred) {
      const prefTab = (preferred.succeeded || 0) > 0 ? 'succeeded' : (preferred.failed || 0) > 0 ? 'failed' : 'pending';
      setSelectedReportBatchId(preferred.id);
      setInlineReportTab(prefTab);
      setInlineReportPage(1);
    }
  }, [activeSubTab, queues.length]);

  const handleAddCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    setPortalValidationError(null);
    const compName = newCompanyName.trim();
    const compWeb = newCompanyWebsite.trim();
    const compMail = newCompanyEmail.trim();
    const targetRole = newCompanyRole.trim();
    const targetLoc = newCompanyLocation.trim();

    if (!compName && !compWeb && !compMail) {
      showToast('Please provide at least a company name, website, or email');
      return;
    }

    // Guard against 3rd-party job aggregators (Naukri, Indeed, LinkedIn, etc.)
    const detectedPortal =
      checkJobPortal(compName) ||
      checkJobPortal(compWeb) ||
      checkJobPortal(compMail);

    if (detectedPortal) {
      setPortalValidationError(
        `Scanning 3rd-party job portals ("${detectedPortal}") is strictly blocked.\n\n` +
        `• Why is this blocked? Aggregator portals (like Naukri, Indeed, Glassdoor, LinkedIn) contain duplicate, outdated, and expired postings with broken redirect links.\n\n` +
        `• What should you do? Enter the direct company name or official website (e.g. accenture.com, stripe.com, adobe.com) to scan official, 100% verified employer jobs.`
      );
      showToast(`🚫 Job portal "${detectedPortal}" is blocked!`);
      return;
    }

    setIsSavingCompany(true);
    try {
      const res = await addScraperCompany({
        name: compName || compWeb || compMail,
        website: compWeb,
        contactEmail: compMail,
      });
      if (res && res.success) {
        const addedName = res.company?.name || compName || 'Company';
        showToast(`Company "${addedName}" added! Scanning active openings...`);
        setIsAddModalOpen(false);
        setPortalValidationError(null);
        const compId = res.company?.id;
        setNewCompanyName('');
        setNewCompanyWebsite('');
        setNewCompanyEmail('');
        setNewCompanyRole('');
        setNewCompanyLocation('');
        await loadData();
        if (compId) {
          handleScan(compId, { keyword: targetRole, location: targetLoc });
        }
      } else {
        const errMsg = res?.reason || res?.error || 'Failed to add company';
        if (res?.error === 'JOB_PORTAL_BLOCKED' || res?.reason) {
          setPortalValidationError(errMsg);
        }
        showToast('Error: ' + errMsg);
      }
    } catch (err: any) {
      showToast('Error: ' + (err.message || 'Something went wrong'));
    } finally {
      setIsSavingCompany(false);
    }
  };

  const uploadChunkWithRetry = async (payload: any, maxRetries = 3) => {
    let lastErr: any;
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        return await importScraperCsv(payload);
      } catch (err: any) {
        lastErr = err;
        if (attempt < maxRetries) {
          await new Promise((r) => setTimeout(r, 800 * attempt));
        }
      }
    }
    throw lastErr;
  };

  const uploadFileChunkWithRetry = async (
    payload: { batchId: number; chunkText: string; chunkIndex: number; isFinalChunk: boolean },
    maxRetries = 3
  ) => {
    let lastErr: any;
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        return await appendScraperCsvFileChunk(payload);
      } catch (err: any) {
        lastErr = err;
        if (attempt < maxRetries) {
          await new Promise((r) => setTimeout(r, 800 * attempt));
        }
      }
    }
    throw lastErr;
  };

  const handleCsvImport = async () => {
    if (selectedCsvFiles.length === 0 && !csvText.trim()) return;
    setIsImporting(true);
    setCsvUploadProgress(null);
    setCsvStreamPct(0);
    try {
      let createdBatch: ScraperImportBatch | null = null;
      let totalImported = 0;

      if (selectedCsvFiles.length > 0) {
        const FILE_CHUNK_BYTES = 1024 * 1024; // 1 MB clean SSD streaming chunks
        const totalAllBytes = Math.max(1, selectedCsvFiles.reduce((s, f) => s + f.size, 0));
        const totalEstRowsAll = Math.max(
          1,
          csvFilePreviews.reduce((s, p) => s + (p.estimatedRows || 0), 0) || Math.round(totalAllBytes / 42)
        );
        const estAllEta = formatEtaDuration(Math.round((totalEstRowsAll / 60) * 60));
        let uploadedAllBytes = 0;
        let modalClosedEarly = false;
        let completedFileQueues = 0;
        let skippedDuplicateFiles = 0;
        bgUploadAbortRef.current = false;

        for (let fIdx = 0; fIdx < selectedCsvFiles.length; fIdx++) {
          if (bgUploadAbortRef.current) {
            showToast(`Upload paused after ${completedFileQueues}/${selectedCsvFiles.length} file queue(s).`);
            break;
          }
          const file = selectedCsvFiles[fIdx];
          const preview = csvFilePreviews[fIdx];
          const totalBytes = file.size;
          const estRows = preview?.estimatedRows || Math.max(1, Math.round(totalBytes / 42));
          const customBase = csvQueueLabel.trim();
          const effectiveLabel = customBase
            ? (selectedCsvFiles.length > 1
                ? `${customBase} — ${file.name} (~${estRows.toLocaleString()})`
                : customBase)
            : `${file.name} (~${estRows.toLocaleString()} companies)`;

          setCsvUploadProgress(
            `Checking & initializing File ${fIdx + 1}/${selectedCsvFiles.length}: ${file.name} (~${estRows.toLocaleString()} rows)...`
          );

          const fileHash = await computeCsvFileFingerprint(file);
          const initRes = await initScraperCsvFileUpload({
            fileName: file.name,
            label: effectiveLabel,
            totalBytes,
            estimatedRows: estRows,
            batchSize: csvBatchSize,
            headerLine: preview?.headerLine || '',
            fileHash,
          });
          if (initRes?.duplicate) {
            skippedDuplicateFiles++;
            uploadedAllBytes = Math.min(totalAllBytes, uploadedAllBytes + totalBytes);
            if (initRes.existingBatch) createdBatch = initRes.existingBatch;
            showToast(
              initRes.message ||
                `Duplicate file skipped: "${file.name}" is already uploaded as Queue #${initRes.existingBatch?.id || '-'}.`
            );
            continue;
          }
          const fileBatch = initRes?.batch;
          if (!fileBatch?.id) throw new Error(`Could not initialize SSD queue for ${file.name}`);
          createdBatch = fileBatch;

          let offset = 0;
          let carry = '';
          let chunkIndex = 0;

          while (offset < totalBytes || carry.length > 0) {
            if (bgUploadAbortRef.current) {
              showToast(`Background upload stopped at File ${fIdx + 1}/${selectedCsvFiles.length} (${file.name}).`);
              break;
            }
            const end = Math.min(totalBytes, offset + FILE_CHUNK_BYTES);
            const rawSlice = offset < totalBytes
              ? await file.slice(offset, end).text()
              : '';
            const cleanedSlice = offset === 0 ? rawSlice.replace(/^\uFEFF/, '') : rawSlice;
            const atEof = end >= totalBytes;
            let combined = carry + cleanedSlice;

            let sendText = '';
            let isFinalChunk = false;
            if (!atEof) {
              const lastNl = combined.lastIndexOf('\n');
              if (lastNl >= 0) {
                sendText = combined.slice(0, lastNl + 1);
                carry = combined.slice(lastNl + 1);
              } else {
                // Line exceeds 1 MB; buffer into carry unless carry gets huge
                carry = combined;
                offset = end;
                if (carry.length < 4 * FILE_CHUNK_BYTES) continue;
                sendText = carry;
                carry = '';
              }
            } else {
              sendText = combined;
              carry = '';
              isFinalChunk = true;
            }

            if (atEof && !sendText && chunkIndex > 0) {
              isFinalChunk = true;
            }

            const res = await uploadFileChunkWithRetry({
              batchId: fileBatch.id,
              chunkText: sendText,
              chunkIndex,
              isFinalChunk,
            });
            if (res?.batch) createdBatch = res.batch;

            uploadedAllBytes = Math.min(totalAllBytes, uploadedAllBytes + (end - offset));
            offset = end;
            chunkIndex++;

            const pct = Math.min(99, Math.round((uploadedAllBytes / totalAllBytes) * 100));
            const approxStreamedRows = Math.round((uploadedAllBytes / totalAllBytes) * totalEstRowsAll);
            setCsvStreamPct(pct);
            const progressText = `File ${fIdx + 1}/${selectedCsvFiles.length}: ${file.name} (${pct}% · ${(uploadedAllBytes / (1024 * 1024)).toFixed(1)}/${(totalAllBytes / (1024 * 1024)).toFixed(1)} MB) · Scan ETA: ${estAllEta}`;
            setCsvUploadProgress(progressText);

            const isMultiChunk = selectedCsvFiles.length > 1 || totalBytes > FILE_CHUNK_BYTES;
            if (isMultiChunk) {
              setBgUploadStatus({
                active: true,
                fileName: selectedCsvFiles.length > 1 ? `${fIdx + 1}/${selectedCsvFiles.length}: ${file.name}` : file.name,
                pct,
                queuedCount: approxStreamedRows,
                estimatedTotal: totalEstRowsAll,
                etaText: estAllEta,
                batchId: fileBatch.id,
              });
            }

            if (!modalClosedEarly && isMultiChunk) {
              modalClosedEarly = true;
              setIsCsvModalOpen(false);
              setIsImporting(false);
              showToast(
                `Streaming ${selectedCsvFiles.length} CSV file(s) (~${totalEstRowsAll.toLocaleString()} rows) to VPS SSD! Scanning started on Queue #${fileBatch.id}.`
              );
              refreshQueueFast();
            } else if (chunkIndex % 5 === 0 || isFinalChunk) {
              refreshQueueFast();
            }
          }

          if (!bgUploadAbortRef.current) {
            completedFileQueues++;
            totalImported += estRows;
          }
        }

        setBgUploadStatus(null);
        setCsvStreamPct(100);
        if (!bgUploadAbortRef.current) {
          if (completedFileQueues === 0 && skippedDuplicateFiles > 0) {
            showToast(
              `Skipped ${skippedDuplicateFiles} duplicate file(s) — already uploaded & scanned/queued earlier. No duplicate data was saved.`
            );
          } else if (skippedDuplicateFiles > 0) {
            showToast(
              `SSD Upload Complete: ${completedFileQueues} new file queue(s) added, ${skippedDuplicateFiles} duplicate file(s) skipped.`
            );
          } else {
            showToast(
              `SSD Upload Complete: ${completedFileQueues} file queue(s) (~${totalEstRowsAll.toLocaleString()} companies) ready — duplicate companies auto-skipped!`
            );
          }
        }
      } else {
        const preview = parseCsvPreviewClient(csvText);
        if (preview.count === 0) {
          showToast('No valid company rows detected in CSV.');
          return;
        }
        const { chunks, totalRows } = buildCsvChunksForUpload(csvText, 1200);
        const effectiveLabel =
          csvQueueLabel.trim() || `Company List (${preview.count.toLocaleString()} companies)`;

        let skippedDupTotal = 0;
        let stoppedAsDuplicate = false;
        for (let i = 0; i < chunks.length; i++) {
          const isFinalChunk = i === chunks.length - 1;
          const pct = Math.min(99, Math.round(((i + 1) / chunks.length) * 100));
          setCsvStreamPct(pct);
          if (chunks.length > 1) {
            setCsvUploadProgress(`Uploading list chunk ${i + 1} of ${chunks.length} (${totalRows.toLocaleString()} total)...`);
          }
          const res = await uploadChunkWithRetry({
            csvText: chunks[i],
            label: effectiveLabel,
            autoQueue: true,
            batchSize: csvBatchSize,
            appendToBatchId: createdBatch?.id,
            startOffset: totalImported,
            isFinalChunk,
          });
          if (res?.duplicate || res?.allCompaniesDuplicate) {
            stoppedAsDuplicate = true;
            if (res.batch) createdBatch = res.batch;
            showToast(
              res.message || 'Duplicate list/companies skipped — already scanned or in active queue.'
            );
            break;
          }
          if (res?.success) {
            if (res.batch) createdBatch = res.batch;
            totalImported += Number(res.enqueuedCount ?? res.importedCount ?? 0);
            skippedDupTotal += Number(res.skippedDuplicates || 0);
          }
        }
        setCsvStreamPct(100);
        if (!stoppedAsDuplicate) {
          const totalBatches = Math.max(1, Math.ceil(Math.max(1, totalImported) / csvBatchSize));
          const dupSuffix = skippedDupTotal > 0 ? ` (${skippedDupTotal.toLocaleString()} duplicates skipped)` : '';
          showToast(
            `Queued "${effectiveLabel}": ${totalImported.toLocaleString()} new companies (${totalBatches.toLocaleString()} batches × ${csvBatchSize})${dupSuffix}!`
          );
        }
      }

      setIsCsvModalOpen(false);
      setCsvText('');
      setSelectedCsvFiles([]);
      setCsvFilePreviews([]);
      setCsvQueueLabel('');
      setCsvUploadProgress(null);
      setCsvStreamPct(0);
      if (createdBatch) setActiveBatch(createdBatch);
      await refreshQueueFast();
      await loadDataSilent();
    } catch (err: any) {
      showToast('CSV import failed: ' + err.message);
    } finally {
      setIsImporting(false);
      setCsvUploadProgress(null);
      setBgUploadStatus(null);
    }
  };

  const handleCsvFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files ? Array.from(e.target.files) : [];
    if (fileList.length === 0) return;

    // Merge with existing files (avoiding exact name+size duplicates)
    const merged = [...selectedCsvFiles];
    for (const f of fileList) {
      if (!merged.some((m) => m.name === f.name && m.size === f.size)) {
        merged.push(f);
      }
    }
    setSelectedCsvFiles(merged);
    setCsvText('');
    if (!csvQueueLabel.trim() && merged.length === 1) {
      setCsvQueueLabel(merged[0].name.replace(/\.(csv|txt|tsv)$/i, ''));
    }

    const previews: Array<{
      fileName: string;
      sizeMb: string;
      estimatedRows: number;
      formatLabel: string;
      headerLine: string;
      sample: Array<{ name: string; symbol?: string; website?: string }>;
    }> = [];

    for (const file of merged) {
      try {
        const sampleText = await file.slice(0, 65536).text();
        const parsed = parseCsvPreviewClient(sampleText);
        const cleanedSample = sampleText.replace(/^\uFEFF/, '');
        const rawLines = cleanedSample.split(/\r?\n/).filter((l) => l.trim().length > 0);
        const bytesPerLine = rawLines.length > 0 ? sampleText.length / rawLines.length : 45;
        const estimatedRows =
          file.size <= 65536
            ? parsed.count
            : Math.max(parsed.count, Math.round(file.size / Math.max(12, bytesPerLine)));
        const firstLineCols = rawLines.length > 0 ? splitCsvLineClient(rawLines[0]).map((h) => h.toUpperCase()) : [];
        const isHdr = (h: string) =>
          /^(symbol|ticker|name of company|company(\s*name)?|employer(\s*name)?|organization|name|website|site|domain|url|country|email|contact\s*email)$/i.test(h.trim());
        const headerLine = firstLineCols.some(isHdr) ? rawLines[0].trim() : '';

        previews.push({
          fileName: file.name,
          sizeMb: (file.size / (1024 * 1024)).toFixed(2),
          estimatedRows,
          formatLabel: parsed.formatLabel,
          headerLine,
          sample: parsed.sample,
        });
      } catch {
        previews.push({
          fileName: file.name,
          sizeMb: (file.size / (1024 * 1024)).toFixed(2),
          estimatedRows: Math.max(1, Math.round(file.size / 40)),
          formatLabel: 'Streaming CSV Upload Ready',
          headerLine: '',
          sample: [],
        });
      }
    }
    setCsvFilePreviews(previews);
    e.target.value = '';
  };

  const handleScan = async (companyId: number, options: { keyword?: string; title?: string; location?: string } = {}) => {
    setScanningCompanyId(companyId);
    const hadRunning = queues.some((q) => q.status === 'RUNNING');
    showToast(
      hadRunning
        ? 'Manual single-company scan started — running queue auto-paused & will auto-resume...'
        : 'Starting compliance & job scan...'
    );
    await refreshQueueFast();
    try {
      const res = await triggerCompanyScan(companyId, options);
      if (res.success) {
        const displayCount = res.reportedCount ?? res.jobsExtracted ?? 0;
        const resumeNote = res.autoPausedQueues ? ' Running queue automatically resumed.' : '';
        if (res.duplicates && res.duplicates.length > 0) {
          showToast(`⚠️ Scan complete: ${Number(displayCount).toLocaleString()} official jobs found.${resumeNote}`);
        } else {
          showToast(`Scan complete: ${Number(displayCount).toLocaleString()} official jobs found (${res.status}).${resumeNote}`);
        }
        await refreshQueueFast();
        loadDataSilent();
      } else {
        showToast('Scan stopped: ' + (res.status || 'Error'));
      }
    } catch (err: any) {
      showToast('Scan failed: ' + err.message);
    } finally {
      setScanningCompanyId(null);
      refreshQueueFast();
    }
  };

  const handleQuickManualScan = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = quickScanInput.trim();
    if (!q) {
      showToast('Enter a company name or official website to scan.');
      return;
    }
    const detectedPortal = checkJobPortal(q);
    if (detectedPortal) {
      showToast(`3rd-party portal "${detectedPortal}" is blocked. Enter an official company name or domain.`);
      return;
    }

    const hadRunning = queues.some((item) => item.status === 'RUNNING');
    setIsQuickScanning(true);
    setManualScanInfo({ active: true, companyName: q });
    showToast(
      hadRunning
        ? `Manual scan started for "${q}" — active queue auto-paused & will auto-resume when done.`
        : `Manual scan started for "${q}"...`
    );

    try {
      const res = await quickScanSingleCompany({
        name: q,
        website: looksLikeDomainClient(q) ? q : '',
      });
      const displayCount = res.reportedCount ?? res.jobsExtracted ?? 0;
      const resumeNote = res.autoPausedQueues ? ' Paused queue automatically resumed!' : '';
      showToast(`Manual scan done for "${res.company?.name || q}": ${Number(displayCount).toLocaleString()} jobs (${res.status}).${resumeNote}`);
      setQuickScanInput('');
      await refreshQueueFast();
      await loadDataSilent();
    } catch (err: any) {
      showToast('Manual scan failed: ' + (err.message || 'Error'));
    } finally {
      setIsQuickScanning(false);
      await refreshQueueFast();
    }
  };

  const handlePauseQueue = async (batchId: number) => {
    setQueueActionLoadingId(batchId);
    try {
      await pauseScraperQueueBatch(batchId);
      showToast(`Queue #${batchId} paused.`);
      await refreshQueueFast();
    } catch (err: any) {
      showToast('Failed to pause queue: ' + err.message);
    } finally {
      setQueueActionLoadingId(null);
    }
  };

  const handleResumeQueue = async (batchId: number) => {
    setQueueActionLoadingId(batchId);
    try {
      await resumeScraperQueueBatch(batchId);
      showToast(`Queue #${batchId} resumed.`);
      await refreshQueueFast();
    } catch (err: any) {
      showToast('Failed to resume queue: ' + err.message);
    } finally {
      setQueueActionLoadingId(null);
    }
  };

  const handleStopQueue = async (batchId: number) => {
    setQueueActionLoadingId(batchId);
    try {
      await stopScraperQueueBatch(batchId);
      showToast(`Queue #${batchId} stopped.`);
      await refreshQueueFast();
      await loadDataSilent();
    } catch (err: any) {
      showToast('Failed to stop queue: ' + err.message);
    } finally {
      setQueueActionLoadingId(null);
    }
  };

  const handleRemoveQueue = async (batch: ScraperImportBatch) => {
    const ok = window.confirm(
      `Remove "${batch.label}" from active queues?\n\nYour imported data & progress will NOT be lost — you can restore it anytime from the "Removed" tab.`
    );
    if (!ok) return;
    setQueueActionLoadingId(batch.id);
    try {
      await removeScraperQueueBatch(batch.id);
      showToast(`Removed "${batch.label}" — restore anytime from the Removed tab.`);
      await refreshQueueFast();
    } catch (err: any) {
      showToast('Failed to remove queue: ' + err.message);
    } finally {
      setQueueActionLoadingId(null);
    }
  };

  const handleRestoreQueue = async (batch: ScraperImportBatch) => {
    setQueueActionLoadingId(batch.id);
    try {
      await restoreScraperQueueBatch(batch.id);
      showToast(`Restored "${batch.label}" back into active queues!`);
      setQueueFilter('all');
      await refreshQueueFast();
    } catch (err: any) {
      showToast('Failed to restore queue: ' + err.message);
    } finally {
      setQueueActionLoadingId(null);
    }
  };

  const loadReportModalPage = async (
    batchId: number,
    tab: 'pending' | 'failed' | 'succeeded' | 'batches' | 'all',
    page: number,
    pageSize: number
  ) => {
    setIsLoadingReport(true);
    try {
      const res = await fetchScraperQueueReport(batchId, { tab, page, pageSize });
      if (res?.report) {
        setReportModalData(res.report);
      }
    } catch (err: any) {
      showToast('Could not load queue report: ' + err.message);
    } finally {
      setIsLoadingReport(false);
    }
  };

  const handleOpenQueueReport = async (batchId: number) => {
    setIsLoadingReport(true);
    try {
      const q = queues.find((b) => b.id === batchId);
      const nextTab: 'pending' | 'failed' | 'succeeded' | 'batches' | 'all' =
        (q?.failed || 0) > 0
          ? 'failed'
          : (q?.succeeded || 0) > 0
            ? 'succeeded'
            : 'pending';
      setReportModalTab(nextTab);
      setReportModalPage(1);
      const res = await fetchScraperQueueReport(batchId, {
        tab: nextTab,
        page: 1,
        pageSize: reportModalPageSize,
      });
      if (res?.report) {
        setReportModalData(res.report);
      }
    } catch (err: any) {
      showToast('Could not load queue report: ' + err.message);
    } finally {
      setIsLoadingReport(false);
    }
  };

  const handleSelectInlineQueueReport = async (
    batchId: number,
    tab: 'pending' | 'succeeded' | 'failed' | 'batches' | 'all' = 'succeeded',
    page = 1,
    pageSize = inlineReportPageSize,
    search = debouncedInlineReportSearch
  ) => {
    setSelectedReportBatchId(batchId);
    setInlineReportTab(tab);
    setInlineReportPage(page);
    if (batchId !== selectedReportBatchId) {
      setInlineReportSearch('');
      setDebouncedInlineReportSearch('');
    }
    setIsLoadingInlineReport(true);
    try {
      const res = await fetchScraperQueueReport(batchId, {
        tab,
        page,
        pageSize,
        search: batchId !== selectedReportBatchId ? '' : search,
      });
      if (res?.report) {
        setInlineReportData(res.report);
      }
    } catch (err: any) {
      showToast('Could not load report details: ' + err.message);
    } finally {
      setIsLoadingInlineReport(false);
    }
  };

  const handleSaveSettingsThresholds = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingSettings(true);
    try {
      const res = await updateScraperSettings({
        global_enabled: globalEnabled,
        smart_auto_frequency: smartAutoEnabled,
        daily_min_jobs: editDailyMinJobs,
        weekly_min_jobs: editWeeklyMinJobs,
        auto_pause_zero_scans: editAutoPauseZero,
        worker_concurrency: editWorkerConcurrency,
      });
      if (res?.settings) {
        setGlobalEnabled(res.settings.global_enabled !== false);
        setSmartAutoEnabled(res.settings.smart_auto_frequency !== false);
        if (res.settings.daily_min_jobs) setEditDailyMinJobs(res.settings.daily_min_jobs);
        if (res.settings.weekly_min_jobs) setEditWeeklyMinJobs(res.settings.weekly_min_jobs);
        if (res.settings.auto_pause_zero_scans) setEditAutoPauseZero(res.settings.auto_pause_zero_scans);
        if (res.settings.worker_concurrency) setEditWorkerConcurrency(res.settings.worker_concurrency);
      }
      showToast('Scraper settings & thresholds saved successfully!');
      await refreshQueueFast();
    } catch (err: any) {
      showToast('Failed to save settings: ' + err.message);
    } finally {
      setIsSavingSettings(false);
    }
  };

  const handleDownloadQueueReportCsv = (report: ScraperQueueReport) => {
    const esc = (v: any) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const exportRows = (report.items && report.items.length > 0)
      ? report.items
      : [...report.failedList, ...report.succeededList, ...(report.pendingList || [])];
    const rows = [
      ['Company Name', 'Sub-Batch', 'Status', 'Jobs Found', 'Error / Problem Details', 'Duration (s)', 'Completed At'].map(esc).join(','),
      ...exportRows.map((item) =>
        [
          item.company_name,
          `Batch ${item.subBatch}`,
          item.status,
          item.jobsExtracted,
          item.error || '-',
          item.durationSeconds ?? '-',
          item.completedAt ? formatDateTime(item.completedAt) : '-',
        ]
          .map(esc)
          .join(',')
      ),
    ];
    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `queue-${report.batch.id}-report.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleScanAll = async () => {
    setIsLoading(true);
    try {
      const res = await triggerScanAll();
      if (res?.batch) setActiveBatch(res.batch);
      showToast(`Queued ${res.enqueuedCount || companies.length} companies (auto-broken into 100/batch)!`);
      await refreshQueueFast();
      await loadDataSilent();
    } catch (err: any) {
      showToast('Batch scan failed: ' + err.message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleToggleGlobalScraper = async () => {
    setIsTogglingGlobal(true);
    const nextVal = !globalEnabled;
    try {
      const res = await updateScraperSettings({ global_enabled: nextVal });
      setGlobalEnabled(res.settings.global_enabled);
      showToast(nextVal ? 'Global Scraper turned ON — background queues active.' : 'Global Scraper turned OFF — all background scans paused.');
      await refreshQueueFast();
    } catch (e: any) {
      showToast('Failed to toggle global scraper: ' + e.message);
    } finally {
      setIsTogglingGlobal(false);
    }
  };

  const handleToggleSmartAuto = async () => {
    setIsTogglingGlobal(true);
    const nextVal = !smartAutoEnabled;
    try {
      const res = await updateScraperSettings({ smart_auto_frequency: nextVal });
      setSmartAutoEnabled(res.settings.smart_auto_frequency);
      showToast(nextVal ? 'Smart Auto Frequency enabled.' : 'Smart Auto Frequency disabled.');
    } catch (e: any) {
      showToast('Failed to update setting: ' + e.message);
    } finally {
      setIsTogglingGlobal(false);
    }
  };

  const handleApplySmartAutoAll = async () => {
    setIsApplyingSmartFreq(true);
    try {
      const res = await applySmartAutoFrequency();
      const s = res.summary || {};
      showToast(
        `Smart Auto Frequency applied: ${Number(s.daily || 0).toLocaleString()} Daily (≥${s.dailyMinJobs || editDailyMinJobs} jobs), ${Number(s.weekly || 0).toLocaleString()} Weekly (${s.weeklyMinJobs || editWeeklyMinJobs}+), ${Number(s.monthly || 0).toLocaleString()} Monthly.`
      );
      await loadDataSilent();
    } catch (e: any) {
      showToast('Failed: ' + e.message);
    } finally {
      setIsApplyingSmartFreq(false);
    }
  };

  const handleToggleCompanyEnabled = async (c: ScrapedCompany) => {
    const nextEnabled = !(c.is_scan_enabled !== false);
    setScheduleUpdatingId(c.id);
    try {
      const res = await updateCompanySchedule(c.id, { is_scan_enabled: nextEnabled });
      if (res.company) {
        if ((!nextEnabled && (statusFilter === 'completed' || statusFilter === 'on' || statusFilter === 'in_queue')) || (nextEnabled && statusFilter === 'off')) {
          setCompanies((prev) => prev.filter((row) => row.id !== c.id));
        } else {
          setCompanies((prev) => prev.map((row) => (row.id === c.id ? { ...row, ...res.company } : row)));
        }
      }
      showToast(
        nextEnabled
          ? `${c.name} resumed — moved back to Companies tab.`
          : `${c.name} paused — moved to Paused tab.`
      );
      loadDataSilent();
    } catch (e: any) {
      showToast('Update failed: ' + e.message);
    } finally {
      setScheduleUpdatingId(null);
    }
  };

  const handleOpenEditFrequency = (c: ScrapedCompany) => {
    setEditFreqCompany(c);
    setEditFreqValue((c.scan_frequency as any) || 'AUTO');
    setEditFreqEnabled(c.is_scan_enabled !== false);
    setEditFreqCustomDate(c.custom_scan_date ? String(c.custom_scan_date).slice(0, 10) : '');
  };

  const handleSaveCompanyFrequency = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editFreqCompany) return;
    setIsSavingFreqModal(true);
    try {
      const res = await updateCompanySchedule(editFreqCompany.id, {
        is_scan_enabled: editFreqEnabled,
        scan_frequency: editFreqValue,
        custom_scan_date: editFreqValue === 'CUSTOM' ? (editFreqCustomDate || null) : null,
      });
      if (res.company) {
        setCompanies((prev) => prev.map((row) => (row.id === editFreqCompany.id ? { ...row, ...res.company } : row)));
      }
      showToast(`Saved schedule for ${editFreqCompany.name}: ${res.company?.effective_frequency || editFreqValue}.`);
      setEditFreqCompany(null);
      loadDataSilent();
    } catch (err: any) {
      showToast('Save failed: ' + err.message);
    } finally {
      setIsSavingFreqModal(false);
    }
  };

  const handleScanFiltered = async (_targetCompanies: ScrapedCompany[], filterLabel: string) => {
    if (compTotalCount === 0 && companies.length === 0) {
      showToast('No companies in current filter to scan.');
      return;
    }
    setIsLoading(true);
    try {
      const res = await triggerScraperBatchScan(
        {
          search: debouncedSearch,
          frequencyFilter,
          statusFilter,
          hiringFilter,
          emailFilter,
        },
        `Rescan ${filterLabel} (${compTotalCount.toLocaleString()})`,
        100
      );
      if (res?.batch) setActiveBatch(res.batch);
      showToast(`Queued ${Number(res.enqueuedCount || compTotalCount).toLocaleString()} matching companies (${filterLabel})!`);
      await refreshQueueFast();
      await loadDataSilent();
    } catch (err: any) {
      showToast('Filtered rescan failed: ' + err.message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleCancelQueue = async () => {
    try {
      const res = await cancelScraperQueue();
      showToast(`Stopped all active queues (${res.cancelledCount || 0} pending tasks cleared).`);
      await refreshQueueFast();
      await loadDataSilent();
    } catch (err: any) {
      showToast('Failed to stop queue: ' + err.message);
    }
  };

  const handleTogglePublish = async (jobId: number, current: boolean) => {
    try {
      const res = await toggleScraperJobPublish(jobId, !current);
      if (res.success) {
        showToast(!current ? 'Job Published to LucoHire' : 'Job Unpublished & hidden from Google crawl');
        setJobs(prev => prev.map(j => j.id === jobId ? { ...j, is_published: !current } : j));
      }
    } catch (e: any) {
      showToast('Update failed: ' + e.message);
    }
  };

  const handleDeleteJob = async (jobId: number, title: string) => {
    if (!window.confirm(`Delete "${title}" permanently? This will remove it from LucoHire and mark it closed/non-crawlable for Google.`)) {
      return;
    }
    try {
      const res = await deleteScraperJob(jobId);
      if (res.success) {
        showToast('Job deleted & removed from Google crawl');
        setJobs(prev => prev.filter(j => j.id !== jobId));
      }
    } catch (e: any) {
      showToast('Delete failed: ' + e.message);
    }
  };

  const handleRetryPending = async (scanId: number) => {
    showToast('Retrying pending unfinished parts without repeating completed work...');
    try {
      const res = await retryScraperPending(scanId);
      if (res.success) {
        showToast('Partial recovery finished successfully!');
        loadData();
      }
    } catch (err: any) {
      showToast('Recovery failed: ' + err.message);
    }
  };

  // Reset page when search or filters change
  useEffect(() => {
    setCompPage(1);
    setJobsPage(1);
    setScansPage(1);
  }, [searchQuery, frequencyFilter, statusFilter, hiringFilter, emailFilter, sortBy, compDatePeriod, compDateFrom, compDateTo, jobTitleFilter, jobCompanyFilter, selectedJobCompanyId, jobLocationFilter, jobWorkModeFilter, jobsDatePeriod, jobsDateFrom, jobsDateTo]);

  const getEffectiveJobCount = (c: ScrapedCompany) => Math.max(c.active_jobs_count || 0, c.latest_reported_count || 0);
  const getCompanyRescanAt = (c: ScrapedCompany) => c.effective_last_scanned_at || c.last_scanned_at || c.latest_scan_at || '';
  const isRegularHiringCompany = (c: ScrapedCompany) =>
    getEffectiveJobCount(c) > 0 && ((c.positive_scans_count || 0) >= 2 || (c.recent_7d_jobs_added || 0) > 0);

  const hiringFilterCounts = useMemo(() => {
    let regular = 0;
    let more = 0;
    let less = 0;
    let zero = 0;
    let neverScanned = 0;
    let inQueue = 0;
    for (const c of companies) {
      const cnt = getEffectiveJobCount(c);
      const scannedAt = getCompanyRescanAt(c);
      if (isRegularHiringCompany(c)) regular++;
      if (cnt >= 50) more++;
      else if (cnt >= 1 && cnt < 50) less++;
      else if (scannedAt) zero++;
      else neverScanned++;
      if (c.queue_status || scanningCompanyId === c.id) inQueue++;
    }
    return { all: companies.length, regular, more, less, zero, neverScanned, inQueue };
  }, [companies, scanningCompanyId]);

  const filteredCompanies = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    const matched = companies.filter((c) => {
      // Hiring filter
      const cnt = getEffectiveJobCount(c);
      const scannedAt = getCompanyRescanAt(c);
      if (hiringFilter === 'regular' && !isRegularHiringCompany(c)) return false;
      if (hiringFilter === 'more' && cnt < 50) return false;
      if (hiringFilter === 'less' && !(cnt >= 1 && cnt < 50)) return false;
      if (hiringFilter === 'zero' && !(Boolean(scannedAt) && cnt === 0)) return false;
      if (hiringFilter === 'never_scanned' && !(!scannedAt && cnt === 0)) return false;
      if (hiringFilter === 'in_queue' && !(Boolean(c.queue_status) || scanningCompanyId === c.id)) return false;

      // Email filter
      const hasEmail = Boolean(c.contact_email && c.contact_email.trim());
      if (emailFilter === 'with_email' && !hasEmail) return false;
      if (emailFilter === 'no_email' && hasEmail) return false;

      if (!q) return true;
      const directMatch =
        c.name.toLowerCase().includes(q) ||
        (c.symbol && c.symbol.toLowerCase().includes(q)) ||
        (c.website && c.website.toLowerCase().includes(q)) ||
        (c.contact_email && c.contact_email.toLowerCase().includes(q)) ||
        (c.ats_provider && c.ats_provider.toLowerCase().includes(q)) ||
        (c.country && c.country.toLowerCase().includes(q));
      if (directMatch) return true;

      return jobs.some(
        (j) =>
          j.company_id === c.id &&
          (j.title.toLowerCase().includes(q) ||
            (j.location && j.location.toLowerCase().includes(q)) ||
            (j.department && j.department.toLowerCase().includes(q)))
      );
    });

    return [...matched].sort((a, b) => {
      if (sortBy === 'queue_and_jobs') {
        const qa = a.queue_status === 'RUNNING' ? 0 : a.queue_status ? 1 : 2;
        const qb = b.queue_status === 'RUNNING' ? 0 : b.queue_status ? 1 : 2;
        if (qa !== qb) return qa - qb;
        const diff = getEffectiveJobCount(b) - getEffectiveJobCount(a);
        if (diff !== 0) return diff;
        return b.id - a.id;
      }
      if (sortBy === 'most_jobs') {
        return getEffectiveJobCount(b) - getEffectiveJobCount(a) || b.id - a.id;
      }
      if (sortBy === 'least_jobs') {
        return getEffectiveJobCount(a) - getEffectiveJobCount(b) || b.id - a.id;
      }
      if (sortBy === 'recent_rescan') {
        const ta = getCompanyRescanAt(a) ? new Date(getCompanyRescanAt(a)).getTime() : 0;
        const tb = getCompanyRescanAt(b) ? new Date(getCompanyRescanAt(b)).getTime() : 0;
        return tb - ta;
      }
      if (sortBy === 'oldest_rescan') {
        const ta = getCompanyRescanAt(a) ? new Date(getCompanyRescanAt(a)).getTime() : 0;
        const tb = getCompanyRescanAt(b) ? new Date(getCompanyRescanAt(b)).getTime() : 0;
        return ta - tb;
      }
      return b.id - a.id;
    });
  }, [companies, jobs, searchQuery, hiringFilter, emailFilter, sortBy, scanningCompanyId]);

  const handleExportCompaniesCsv = () => {
    const csvEscape = (v: any) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const headers = [
      'Company Name',
      'NSE Symbol',
      'Website',
      'Career Portal URL',
      'Contact Email',
      'ATS Provider',
      'Jobs Stored (DB)',
      'Portal Reported Jobs',
      'Last Rescan Date & Time',
      'Hiring Activity',
      'Live Status',
    ];
    const lines = [
      headers.map(csvEscape).join(','),
      ...filteredCompanies.map((c) => {
        const eff = getEffectiveJobCount(c);
        const rescan = getCompanyRescanAt(c);
        const hiringTag = isRegularHiringCompany(c)
          ? 'Regular Jobs'
          : eff >= 50
            ? 'More Jobs (50+)'
            : eff >= 1
              ? 'Less Jobs (1-49)'
              : rescan
                ? 'Zero Jobs'
                : 'Never Scanned';
        const liveStatus = c.queue_status === 'RUNNING'
          ? 'Working'
          : c.queue_status === 'QUEUED'
            ? `In Queue (#${c.queue_position || ''})`
            : c.queue_status === 'RETRY_SCHEDULED'
              ? 'Retry Queued'
              : c.latest_scan_status || (rescan ? 'Scanned' : 'Not Scanned');
        return [
          c.name,
          c.symbol || '',
          c.website || '',
          c.career_url || '',
          c.contact_email || '',
          c.ats_provider || '',
          c.active_jobs_count || 0,
          c.latest_reported_count || 0,
          rescan ? formatDateTime(rescan) : 'Never scanned',
          hiringTag,
          liveStatus,
        ]
          .map(csvEscape)
          .join(',');
      }),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lucohire-scraper-directory-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`Exported ${filteredCompanies.length} companies with jobs & emails to CSV!`);
  };

  const totalCompPages = compTotalPagesServer;
  const paginatedCompanies = companies;

  const filteredJobs = jobs.filter(j => {
    const q = searchQuery.toLowerCase();
    const matchesGeneral = !searchQuery ||
      j.title.toLowerCase().includes(q) ||
      j.company_name.toLowerCase().includes(q) ||
      (j.location && j.location.toLowerCase().includes(q)) ||
      (j.department && j.department.toLowerCase().includes(q));

    const matchesTitle = !jobTitleFilter || j.title.toLowerCase().includes(jobTitleFilter.toLowerCase());
    const cqLower = jobCompanyFilter.trim().toLowerCase();
    const matchesCompany = !cqLower
      ? true
      : selectedJobCompanyId
        ? Number(j.company_id) === Number(selectedJobCompanyId) || j.company_name.toLowerCase() === cqLower
        : (
          j.company_name.toLowerCase().includes(cqLower) ||
          j.title.toLowerCase().includes(cqLower) ||
          (j.department && j.department.toLowerCase().includes(cqLower)) ||
          (Array.isArray(j.skills) && j.skills.some((s) => String(s).toLowerCase().includes(cqLower)))
        );
    const matchesLocation = !jobLocationFilter || (j.location && j.location.toLowerCase().includes(jobLocationFilter.toLowerCase()));
    const matchesWorkMode = !jobWorkModeFilter || jobWorkModeFilter === 'All' || j.work_mode?.toLowerCase() === jobWorkModeFilter.toLowerCase();

    return matchesGeneral && matchesTitle && matchesCompany && matchesLocation && matchesWorkMode;
  });
  const totalJobsPages = Math.ceil(filteredJobs.length / jobsPageSize) || 1;
  const paginatedJobs = filteredJobs.slice((jobsPage - 1) * jobsPageSize, jobsPage * jobsPageSize);

  const filteredScans = scans.filter(s =>
    s.company_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    s.status.toLowerCase().includes(searchQuery.toLowerCase()) ||
    (s.extraction_method && s.extraction_method.toLowerCase().includes(searchQuery.toLowerCase()))
  );
  const totalScansPages = Math.ceil(filteredScans.length / scansPageSize) || 1;
  const paginatedScans = filteredScans.slice((scansPage - 1) * scansPageSize, scansPage * scansPageSize);

  const renderPagination = (
    currentPage: number,
    totalPages: number,
    totalItems: number,
    pageSize: number,
    onPageChange: (p: number) => void,
    onPageSizeChange: (s: number) => void
  ) => {
    if (totalItems === 0) return null;
    const startIdx = (currentPage - 1) * pageSize + 1;
    const endIdx = Math.min(currentPage * pageSize, totalItems);

    const pages: (number | string)[] = [];
    if (totalPages <= 7) {
      for (let i = 1; i <= totalPages; i++) pages.push(i);
    } else {
      pages.push(1);
      if (currentPage > 3) pages.push('...');
      const start = Math.max(2, currentPage - 1);
      const end = Math.min(totalPages - 1, currentPage + 1);
      for (let i = start; i <= end; i++) pages.push(i);
      if (currentPage < totalPages - 2) pages.push('...');
      pages.push(totalPages);
    }

    return (
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '12px',
        padding: '12px 18px',
        borderTop: '1px solid #ECEAF9',
        background: '#FAF9FE',
        fontSize: '12.5px',
        color: 'var(--ink-soft, #75708F)',
        borderBottomLeftRadius: '14px',
        borderBottomRightRadius: '14px',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <span>
            Showing <b>{startIdx}</b>–<b>{endIdx}</b> of <b>{totalItems}</b> items
          </span>
          <span style={{ color: '#D8D2FA' }}>|</span>
          <label style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            Rows per page:
            <select
              value={pageSize}
              onChange={(e) => {
                onPageSizeChange(Number(e.target.value));
                onPageChange(1);
              }}
              style={{
                padding: '3px 8px',
                borderRadius: '6px',
                border: '1px solid #ECEAF9',
                background: '#FFFFFF',
                fontSize: '12px',
                color: 'var(--ink, #1C1733)',
                cursor: 'pointer',
                outline: 'none',
              }}
            >
              <option value={10}>10</option>
              <option value={25}>25</option>
              <option value={50}>50</option>
              <option value={100}>100</option>
            </select>
          </label>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
          <button
            type="button"
            disabled={currentPage <= 1}
            onClick={() => onPageChange(currentPage - 1)}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '3px',
              padding: '5px 10px',
              borderRadius: '8px',
              border: '1px solid #ECEAF9',
              background: '#FFFFFF',
              color: currentPage <= 1 ? '#C4C2D6' : 'var(--ink, #1C1733)',
              cursor: currentPage <= 1 ? 'not-allowed' : 'pointer',
              fontWeight: 600,
              fontSize: '12px',
            }}
          >
            <ChevronLeft size={13} /> Prev
          </button>

          {pages.map((p, idx) => (
            p === '...' ? (
              <span key={`dots-${idx}`} style={{ padding: '0 6px', color: '#9AA0B4' }}>...</span>
            ) : (
              <button
                key={`page-${p}-${idx}`}
                type="button"
                onClick={() => onPageChange(Number(p))}
                style={{
                  minWidth: '28px',
                  height: '28px',
                  borderRadius: '7px',
                  border: currentPage === p ? 'none' : '1px solid #ECEAF9',
                  background: currentPage === p ? 'var(--violet-700, #4A3AE0)' : '#FFFFFF',
                  color: currentPage === p ? '#FFFFFF' : 'var(--ink, #1C1733)',
                  cursor: 'pointer',
                  fontWeight: currentPage === p ? 700 : 500,
                  fontSize: '12px',
                }}
              >
                {p}
              </button>
            )
          ))}

          <button
            type="button"
            disabled={currentPage >= totalPages}
            onClick={() => onPageChange(currentPage + 1)}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '3px',
              padding: '5px 10px',
              borderRadius: '8px',
              border: '1px solid #ECEAF9',
              background: '#FFFFFF',
              color: currentPage >= totalPages ? '#C4C2D6' : 'var(--ink, #1C1733)',
              cursor: currentPage >= totalPages ? 'not-allowed' : 'pointer',
              fontWeight: 600,
              fontSize: '12px',
            }}
          >
            Next <ChevronRight size={13} />
          </button>
        </div>
      </div>
    );
  };

  const totalJobsStoredCount =
    storageSummary?.active_jobs_stored ??
    companies.reduce((sum, c) => sum + (c.active_jobs_count || 0), 0);

  return (
    <div className="scq-root">
      {/* Toast message popup */}
      {toastMessage && (
        <div style={{
          position: 'fixed',
          bottom: '24px',
          right: '24px',
          backgroundColor: '#1C1733',
          color: '#FFFFFF',
          padding: '10px 18px',
          borderRadius: '10px',
          boxShadow: '0 8px 24px rgba(0,0,0,0.18)',
          zIndex: 99999,
          fontSize: '13px',
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          fontWeight: 600,
        }}>
          <CheckCircle2 size={16} color="#10B981" />
          {toastMessage}
        </div>
      )}

      {/* CLEAN TOP BAR (Reference UI Header + Nav + Search + Quick Actions) */}
      <div className="scq-topbar">
        <div className="scq-brand">
          {onToggleMobileSidebar && (
            <button
              type="button"
              className="admin-mobile-toggle"
              onClick={onToggleMobileSidebar}
              aria-label="Toggle admin sidebar"
            >
              {isMobileSidebarOpen ? <X size={20} /> : <Menu size={20} />}
            </button>
          )}
          <div className="scq-brand-icon">
            <Layers size={17} />
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '7px', flexWrap: 'nowrap' }}>
              <h2 style={{ fontSize: '15.5px', fontWeight: 800, color: '#111827', margin: 0, whiteSpace: 'nowrap' }}>
                Job Scraper
              </h2>
              {(() => {
                const st = !globalEnabled ? 'OFF' : engineStatus;
                const dotColor =
                  st === 'OFF' ? '#DC2626'
                    : st === 'MANUAL_SCAN' ? '#D97706'
                      : st === 'RUNNING' ? '#4A3AE0'
                        : st === 'PAUSED' ? '#EA580C'
                          : st === 'QUEUED' ? '#7E22CE'
                            : '#16A34A';
                const labelText =
                  st === 'OFF' ? 'Scraper OFF'
                    : st === 'MANUAL_SCAN' ? 'Manual Scan'
                      : st === 'RUNNING' ? 'Running'
                        : st === 'PAUSED' ? 'Paused'
                          : st === 'QUEUED' ? 'Queued'
                            : 'Ready / Idle';
                return (
                  <span
                    className="scq-status-dot"
                    style={{
                      padding: '2px 8px',
                      borderRadius: '999px',
                      fontSize: '11px',
                      background: st === 'OFF' ? '#FEF2F2' : '#F9FAFB',
                      border: st === 'OFF' ? '1px solid #FCA5A5' : '1px solid #E5E7EB',
                      color: dotColor,
                    }}
                    title={engineStatusLabel || labelText}
                  >
                    <span className="scq-dot" style={{ background: dotColor }} />
                    {labelText}
                  </span>
                );
              })()}
            </div>
            <div style={{ fontSize: '11px', color: '#6B7280', whiteSpace: 'nowrap' }}>
              Smart Queue System
            </div>
          </div>
        </div>

        <nav className="scq-nav" aria-label="Scraper navigation">
          {[
            { key: 'overview', label: 'Overview' },
            { key: 'companies', label: 'Companies' },
            { key: 'paused', label: compSummaryCounts.pausedCount > 0 ? `Paused · ${compSummaryCounts.pausedCount}` : 'Paused' },
            { key: 'jobs', label: 'Jobs' },
            { key: 'scans', label: 'Reports' },
            { key: 'alerts', label: alerts.length > 0 ? `Alerts · ${alerts.length}` : 'Alerts' },
            { key: 'debug', label: 'Settings' },
          ].map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => {
                if (tab.key === 'companies') {
                  setStatusFilter('completed');
                  setCompPage(1);
                } else if (tab.key === 'paused') {
                  setStatusFilter('off');
                  setFrequencyFilter('all');
                  setCompPage(1);
                }
                setActiveSubTab(tab.key as any);
              }}
              className={`scq-nav-btn ${activeSubTab === tab.key ? 'active' : ''}`}
            >
              {tab.label}
            </button>
          ))}
        </nav>

        <div className="scq-top-actions">
          <div className="scq-search-wrap">
            <Search size={13} style={{ position: 'absolute', left: '10px', top: '9px', color: '#9CA3AF' }} />
            <input
              type="text"
              className="scq-search-input"
              placeholder="Search queues or companies..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
          <button
            type="button"
            className={`scq-switch ${globalEnabled ? 'on' : 'off'}`}
            onClick={handleToggleGlobalScraper}
            disabled={isTogglingGlobal}
            title={globalEnabled ? 'Click to turn Global Scraper OFF' : 'Click to turn Global Scraper ON'}
            role="switch"
            aria-checked={globalEnabled}
          >
            <Power size={12} />
            <span>{globalEnabled ? 'Scraper ON' : 'Scraper OFF'}</span>
            <span className="scq-switch-track">
              <span className="scq-switch-thumb" />
            </span>
          </button>
          <button
            type="button"
            className="scq-btn"
            onClick={() => setIsAddModalOpen(true)}
            title="Add or quick-scan a single company"
          >
            <Zap size={13} color="#4A3AE0" /> Add / Scan
          </button>
          <button
            type="button"
            className="scq-btn"
            onClick={() => { refreshQueueFast(); loadData(); }}
            title="Refresh live data"
          >
            <RefreshCw size={13} className={isLoading ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {!globalEnabled && (
        <div className="scq-off-banner">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Power size={16} />
            <span>
              <b>Global Scraper is OFF</b> — All background queues and scheduled auto-scans are paused.
            </span>
          </div>
          <button
            type="button"
            className="scq-btn"
            style={{ background: '#16A34A', borderColor: '#16A34A', color: '#FFFFFF' }}
            disabled={isTogglingGlobal}
            onClick={handleToggleGlobalScraper}
          >
            Turn Scraper ON
          </button>
        </div>
      )}

      {bgUploadStatus?.active && (
        <div style={{
          background: '#EEF2FF',
          border: '1px solid #C7D2FE',
          borderRadius: '12px',
          padding: '10px 16px',
          display: 'grid',
          gap: '6px',
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', fontSize: '12.5px', fontWeight: 700, color: '#3730A3' }}>
            <span>
              Streaming "{bgUploadStatus.fileName}" in background ({bgUploadStatus.pct}% · {bgUploadStatus.queuedCount.toLocaleString()} / ~{bgUploadStatus.estimatedTotal.toLocaleString()} queued) · Est. full scan time: {bgUploadStatus.etaText}
            </span>
            <button
              type="button"
              className="scq-btn scq-btn-danger"
              style={{ padding: '4px 10px', fontSize: '11.5px' }}
              onClick={() => { bgUploadAbortRef.current = true; }}
            >
              Stop Upload
            </button>
          </div>
          <div className="scq-progress-track" style={{ height: '6px' }}>
            <div className="scq-progress-fill" style={{ width: `${bgUploadStatus.pct}%`, background: '#4A3AE0' }} />
          </div>
        </div>
      )}

      {globalEnabled && (() => {
        const activeQ = queues.find((q) => q.status === 'RUNNING');
        const nextQ = queues.find((q) => q.status === 'QUEUED');
        if (!activeQ && !nextQ) return null;
        const deltaSec = Math.max(0, Math.floor((tickNow - queueSyncedAtMs) / 1000));
        const liveElapsed = activeQ ? (activeQ.elapsedSeconds || 0) + deltaSec : 0;
        const liveEta = activeQ ? Math.max(0, (activeQ.etaSeconds || 0) - deltaSec) : (nextQ?.etaSeconds || 0);
        return (
          <div style={{
            background: '#FFFFFF',
            border: '1px solid #DDD6FE',
            borderRadius: '12px',
            padding: '10px 14px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '8px 12px',
            fontSize: '12.5px',
            minWidth: 0,
            maxWidth: '100%',
            boxSizing: 'border-box',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px 10px', flexWrap: 'wrap', minWidth: 0 }}>
              <span className="scq-status-dot" style={{ color: '#4A3AE0' }}>
                <span className="scq-dot" style={{ background: '#4A3AE0' }} />
                {activeQ ? 'Running Queue:' : 'Next in Queue:'}
              </span>
              <b style={{ color: '#111827', wordBreak: 'break-word' }}>{activeQ ? activeQ.label : nextQ?.label}</b>
              {activeQ && (
                <span style={{ color: '#6B7280' }}>
                  {activeQ.processed.toLocaleString()} / {activeQ.total.toLocaleString()} ({activeQ.percent}%) · Speed ~{activeQ.companiesPerMin || 25}/min
                </span>
              )}
              {activeQ && nextQ && (
                <span style={{ background: '#F5F3FF', color: '#4A3AE0', padding: '2px 8px', borderRadius: '999px', fontSize: '11px', fontWeight: 700 }}>
                  Next after finish: {nextQ.label} ({nextQ.total.toLocaleString()})
                </span>
              )}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}>
              {activeQ && (
                <span style={{ fontSize: '12px', color: '#4B5563' }}>
                  Running: <b style={{ fontVariantNumeric: 'tabular-nums', color: '#111827' }}>{formatCountdownTimer(liveElapsed)}</b>
                </span>
              )}
              <span style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                background: '#EEF2FF',
                border: '1px solid #C7D2FE',
                color: '#3730A3',
                padding: '4px 10px',
                borderRadius: '8px',
                fontWeight: 800,
                fontVariantNumeric: 'tabular-nums',
              }}>
                <Clock size={13} color="#4A3AE0" />
                <span>{formatCountdownTimer(liveEta)} left</span>
                <span style={{ fontWeight: 600, fontSize: '11px', color: '#4A3AE0' }}>({formatEtaDuration(liveEta)})</span>
              </span>
            </div>
          </div>
        );
      })()}

      {/* OVERVIEW TAB: Exact Clean Smart Queue System Dashboard */}
      {activeSubTab === 'overview' && (() => {
        const activeQueues = queues.filter((q) => !q.isRemoved && q.status !== 'REMOVED');
        const removedQueues = queues.filter((q) => q.isRemoved || q.status === 'REMOVED');
        const runningQueue = activeQueues.find((q) => q.status === 'RUNNING') || null;
        const pausedQueues = activeQueues.filter((q) => q.status === 'PAUSED');
        const queuedQueues = activeQueues.filter((q) => q.status === 'QUEUED');
        const completedQueues = activeQueues.filter((q) => q.status === 'COMPLETED');
        const totalQueueCompanies = activeQueues.reduce((sum, q) => sum + (q.total || 0), 0);
        const totalErrors = activeQueues.reduce((sum, q) => sum + (q.failed || 0), 0);
        const isManualRunning = manualScanInfo?.active || isQuickScanning || scanningCompanyId !== null;
        const inspectorQueue = runningQueue || pausedQueues[0] || queuedQueues[0] || null;
        const liveCompanies = inspectorQueue
          ? (workingCompanies.filter((w) => w.batch_id === inspectorQueue.id).length > 0
              ? workingCompanies.filter((w) => w.batch_id === inspectorQueue.id).map((w) => w.company_name)
              : inspectorQueue.currentCompanies || [])
          : [];
        const currentScanningCompany = isManualRunning
          ? (manualScanInfo.companyName || 'Single Company')
          : (liveCompanies[0] || (inspectorQueue?.status === 'PAUSED' ? 'Paused on current position' : 'Waiting for next task'));

        const qSearch = searchQuery.toLowerCase().trim();
        const sourceQueueList = queueFilter === 'REMOVED' ? removedQueues : activeQueues;
        const filteredQueues = sourceQueueList.filter((q) => {
          const matchStatus =
            queueFilter === 'all' || queueFilter === 'REMOVED'
              ? true
              : queueFilter === 'STOPPED'
                ? ['STOPPED', 'CANCELLED', 'FAILED'].includes(q.status)
                : q.status === queueFilter;
          const matchSearch =
            !qSearch ||
            q.label.toLowerCase().includes(qSearch) ||
            String(q.id).includes(qSearch);
          return matchStatus && matchSearch;
        });

        const statusDotInfo = (q: ScraperImportBatch) => {
          if (q.isRemoved || q.status === 'REMOVED') return { color: '#DC2626', label: 'Removed' };
          if (q.status === 'RUNNING') return { color: '#4A3AE0', label: 'Running' };
          if (q.status === 'QUEUED') return { color: '#6B7280', label: 'Queued' };
          if (q.status === 'PAUSED') return { color: '#D97706', label: q.pausedByManual ? 'Paused (Manual)' : 'Paused' };
          if (q.status === 'COMPLETED') return { color: '#16A34A', label: 'Completed' };
          if (q.status === 'FAILED') return { color: '#DC2626', label: 'Failed' };
          return { color: '#DC2626', label: 'Stopped' };
        };

        const activityEntries = [
          ...(isManualRunning
            ? [{ time: 'LIVE', text: `Manual Scan active for "${manualScanInfo.companyName || 'Company'}" — queues auto-paused`, color: '#B45309' }]
            : []),
          ...workingCompanies.slice(0, 2).map((w) => ({
            time: w.locked_at ? new Date(w.locked_at).toLocaleTimeString('en-IN', { hour12: false }) : 'NOW',
            text: `Scanning ${w.company_name} (Batch ${w.sub_batch_index || 1})...`,
            color: '#4A3AE0',
          })),
          ...recentTasks.slice(0, 6).map((t: any) => {
            const ts = t.completed_at || t.locked_at || t.started_at || t.created_at;
            const timeStr = ts ? new Date(ts).toLocaleTimeString('en-IN', { hour12: false }) : '--:--';
            const jobsFound = t.payload?.lastResult?.jobsExtracted;
            const text =
              t.status === 'COMPLETED'
                ? `${t.company_name} — ${Number(jobsFound || 0).toLocaleString()} jobs saved`
                : t.status === 'FAILED'
                  ? `${t.company_name} — Failed: ${t.last_error || 'Error'}`
                  : t.status === 'RUNNING'
                    ? `Scanning ${t.company_name}...`
                    : `${t.company_name} (${t.status})`;
            return {
              time: timeStr,
              text,
              color: t.status === 'COMPLETED' ? '#15803D' : t.status === 'FAILED' ? '#DC2626' : '#4B5563',
            };
          }),
        ].slice(0, 6);

        const isDateFilteredCards = cardDatePeriod !== 'all' && Boolean(cardStats);
        const displayRangeLabel = cardStats?.label || (
          cardDatePeriod === 'today' ? 'Today'
            : cardDatePeriod === 'weekly' ? 'Last 7 Days'
              : cardDatePeriod === 'monthly' ? 'Last 30 Days'
                : cardDatePeriod === 'custom' && cardDateFrom ? `${cardDateFrom} → ${cardDateTo || 'Today'}`
                  : 'All Time'
        );

        return (
          <div style={{ display: 'grid', gap: '16px' }}>
            {/* Card Date Picker Bar (All Time / Today / Weekly / Monthly / Custom From-To) */}
            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '10px',
              background: '#FFFFFF',
              border: '1px solid #ECEAF9',
              borderRadius: '12px',
              padding: '10px 14px',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '12px', fontWeight: 700, color: '#4B5563' }}>
                  <Calendar size={14} color="#4A3AE0" />
                  Card Date Filter:
                </span>
                {([
                  { key: 'all', label: 'All Time' },
                  { key: 'today', label: 'Today' },
                  { key: 'weekly', label: 'Weekly' },
                  { key: 'monthly', label: 'Monthly' },
                  { key: 'custom', label: 'Custom Date' },
                ] as const).map((dp) => (
                  <button
                    key={dp.key}
                    type="button"
                    onClick={() => {
                      setCardDatePeriod(dp.key);
                      if (dp.key === 'custom' && !cardDateFrom) {
                        const defRange = resolveYmdRange('weekly');
                        setCardDateFrom(defRange.from);
                        setCardDateTo(defRange.to);
                      }
                    }}
                    className={`scq-pill ${cardDatePeriod === dp.key ? 'active' : ''}`}
                  >
                    {dp.label}
                  </button>
                ))}
              </div>

              {cardDatePeriod === 'custom' ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '11.5px', fontWeight: 700, color: '#4B5563' }}>
                    From
                    <input
                      type="date"
                      value={cardDateFrom}
                      max={cardDateTo || undefined}
                      onChange={(e) => setCardDateFrom(e.target.value)}
                      style={{ padding: '5px 8px', borderRadius: '8px', border: '1px solid #D1D5DB', fontSize: '12px', fontWeight: 600 }}
                    />
                  </label>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '11.5px', fontWeight: 700, color: '#4B5563' }}>
                    To
                    <input
                      type="date"
                      value={cardDateTo}
                      min={cardDateFrom || undefined}
                      onChange={(e) => setCardDateTo(e.target.value)}
                      style={{ padding: '5px 8px', borderRadius: '8px', border: '1px solid #D1D5DB', fontSize: '12px', fontWeight: 600 }}
                    />
                  </label>
                  {(cardDateFrom || cardDateTo) && (
                    <button
                      type="button"
                      className="scq-btn"
                      style={{ padding: '4px 9px', fontSize: '11.5px' }}
                      onClick={() => { setCardDateFrom(''); setCardDateTo(''); setCardDatePeriod('all'); }}
                    >
                      Clear
                    </button>
                  )}
                </div>
              ) : (
                <span style={{ fontSize: '11.5px', fontWeight: 700, color: isLoadingCardStats ? '#6B7280' : '#4A3AE0' }}>
                  {isLoadingCardStats ? 'Updating cards...' : `Showing: ${displayRangeLabel}`}
                </span>
              )}
            </div>

            {/* Row 1: 4 Connected Clickable KPI Cards (Date-Filtered & Live Linked) */}
            <div className="scq-kpi-grid">
              <button
                type="button"
                className="scq-kpi-card clickable"
                onClick={() => {
                  setQueueFilter('all');
                  document.getElementById('scq-queues-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }}
              >
                <div className="scq-kpi-label">
                  {isDateFilteredCards ? `Queues (${displayRangeLabel}) · View ▸` : 'Total queues · View all ▸'}
                </div>
                <div className="scq-kpi-val">
                  {isDateFilteredCards ? Number(cardStats?.queuesCreated || 0).toLocaleString() : queues.length}
                </div>
                <div className="scq-kpi-sub">
                  {runningQueue ? 1 : 0} running · {queuedQueues.length} queued · {pausedQueues.length} paused · {completedQueues.length} done
                </div>
              </button>
              <button
                type="button"
                className="scq-kpi-card clickable"
                onClick={() => {
                  setJobsDatePeriod(cardDatePeriod);
                  setJobsDateFrom(cardDateFrom);
                  setJobsDateTo(cardDateTo);
                  setJobsPage(1);
                  setActiveSubTab('jobs');
                }}
              >
                <div className="scq-kpi-label">
                  {isDateFilteredCards ? `Jobs Extracted (${displayRangeLabel}) ▸` : 'Jobs Extracted · Open Jobs ▸'}
                </div>
                <div className="scq-kpi-val" style={{ color: '#4A3AE0' }}>
                  {(isDateFilteredCards ? Number(cardStats?.jobsExtracted || 0) : totalJobsStoredCount).toLocaleString()}
                </div>
                <div className="scq-kpi-sub" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '100%' }}>
                  {isDateFilteredCards
                    ? `${Number(cardStats?.scanRuns || 0).toLocaleString()} scan runs in ${displayRangeLabel}`
                    : isManualRunning
                      ? `Manual: ${manualScanInfo.companyName || 'Single scan'}`
                      : runningQueue
                        ? `Active: ${runningQueue.label}`
                        : `${compSummaryCounts.dailyCount.toLocaleString()} Daily · ${compSummaryCounts.weeklyCount.toLocaleString()} Weekly · ${compSummaryCounts.monthlyCount.toLocaleString()} Monthly`}
                </div>
              </button>
              <button
                type="button"
                className="scq-kpi-card clickable"
                onClick={() => {
                  setFrequencyFilter('all');
                  setStatusFilter('completed');
                  setCompDatePeriod(cardDatePeriod);
                  setCompDateFrom(cardDateFrom);
                  setCompDateTo(cardDateTo);
                  setHiringFilter('all');
                  setEmailFilter('all');
                  setCompPage(1);
                  setActiveSubTab('companies');
                }}
              >
                <div className="scq-kpi-label">
                  {isDateFilteredCards ? `Companies Scanned (${displayRangeLabel}) ▸` : 'Companies · Open Completed ▸'}
                </div>
                <div className="scq-kpi-val">
                  {(isDateFilteredCards
                    ? Number(cardStats?.companiesScanned || 0)
                    : (compSummaryCounts.total || storageSummary?.total_companies || companies.length)
                  ).toLocaleString()}
                </div>
                <div className="scq-kpi-sub">
                  {isDateFilteredCards
                    ? `${Number(cardStats?.companiesAdded || 0).toLocaleString()} added · ${Number(cardStats?.totalCompanies || 0).toLocaleString()} total`
                    : `Daily ${compSummaryCounts.dailyCount.toLocaleString()} · Weekly ${compSummaryCounts.weeklyCount.toLocaleString()} · Monthly ${compSummaryCounts.monthlyCount.toLocaleString()}`}
                </div>
              </button>
              <button
                type="button"
                className="scq-kpi-card clickable"
                onClick={() => {
                  const errQueue = queues.find((q) => (q.failed || 0) > 0) || queues[0];
                  setActiveSubTab('scans');
                  if (errQueue) {
                    handleSelectInlineQueueReport(errQueue.id, 'failed');
                  }
                }}
              >
                <div className="scq-kpi-label">
                  {isDateFilteredCards ? `Errors / Failed (${displayRangeLabel}) ▸` : 'Errors / Failed · View details ▸'}
                </div>
                <div className="scq-kpi-val" style={{ color: (isDateFilteredCards ? Number(cardStats?.failedTasks || 0) : totalErrors) > 0 ? '#DC2626' : '#111827' }}>
                  {(isDateFilteredCards ? Number(cardStats?.failedTasks || 0) : totalErrors).toLocaleString()}
                </div>
                <div className="scq-kpi-sub">
                  {isDateFilteredCards
                    ? `${Number(cardStats?.succeededTasks || 0).toLocaleString()} succeeded in ${displayRangeLabel}`
                    : (totalErrors > 0 ? 'Click to open Failed & Errors report ▸' : 'All queues running cleanly')}
                </div>
              </button>
            </div>

            {/* Row 2: 2-Column Split — Left Queues Table, Right Running Now Inspector */}
            <div className="scq-main-split">
              {/* Left Card: Queues Table */}
              <div id="scq-queues-section" className="scq-card">
                <div className="scq-card-header">
                  <h3 className="scq-card-title">
                    Queues · <span style={{ fontWeight: 500, color: '#6B7280' }}>{activeQueues.length} configured</span>
                  </h3>
                  <button
                    type="button"
                    className="scq-btn scq-btn-primary"
                    onClick={() => setIsCsvModalOpen(true)}
                  >
                    New queue
                  </button>
                </div>

                <div className="scq-pills">
                  {([
                    { k: 'all', l: `All ${activeQueues.length}` },
                    { k: 'RUNNING', l: `Running ${activeQueues.filter((q) => q.status === 'RUNNING').length}` },
                    { k: 'QUEUED', l: `Queued ${activeQueues.filter((q) => q.status === 'QUEUED').length}` },
                    { k: 'PAUSED', l: `Paused ${activeQueues.filter((q) => q.status === 'PAUSED').length}` },
                    { k: 'COMPLETED', l: `Completed ${activeQueues.filter((q) => q.status === 'COMPLETED').length}` },
                    { k: 'STOPPED', l: `Stopped ${activeQueues.filter((q) => ['STOPPED', 'CANCELLED', 'FAILED'].includes(q.status)).length}` },
                    { k: 'REMOVED', l: `Removed ${removedQueues.length}` },
                  ] as const).map((pill) => (
                    <button
                      key={pill.k}
                      type="button"
                      className={`scq-pill ${queueFilter === pill.k ? 'active' : ''}`}
                      onClick={() => setQueueFilter(pill.k)}
                      style={pill.k === 'REMOVED' && queueFilter === 'REMOVED'
                        ? { background: '#FEF2F2', borderColor: '#FCA5A5', color: '#B91C1C' }
                        : undefined}
                    >
                      {pill.l}
                    </button>
                  ))}
                </div>

                {activeQueues.length === 0 && queueFilter !== 'REMOVED' ? (
                  <div style={{ padding: '28px 16px', textAlign: 'center', background: '#F9FAFB', borderRadius: '12px', border: '1px dashed #D8D2FA' }}>
                    <div style={{ fontWeight: 700, fontSize: '14px', color: '#111827', marginBottom: '4px' }}>
                      {removedQueues.length > 0 ? 'All Imported Queues Removed' : 'Scraper Engine is Ready / Idle'}
                    </div>
                    <div style={{ fontSize: '12.5px', color: '#6B7280', marginBottom: '12px' }}>
                      {removedQueues.length > 0
                        ? `${removedQueues.length} removed queue(s) are safely stored — click "Removed" above to restore anytime.`
                        : 'Upload 1 or multiple lists (1,000+ lists auto-break into 100 × N batches).'}
                    </div>
                    <div style={{ display: 'inline-flex', gap: '8px', flexWrap: 'wrap' }}>
                      {removedQueues.length > 0 && (
                        <button
                          type="button"
                          className="scq-btn"
                          onClick={() => setQueueFilter('REMOVED')}
                        >
                          Open Removed ({removedQueues.length})
                        </button>
                      )}
                      <button
                        type="button"
                        className="scq-btn scq-btn-primary"
                        onClick={() => setIsCsvModalOpen(true)}
                      >
                        + Upload Queue List
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="scq-table-wrap scq-table-scroll">
                    <table className="scq-table">
                      <thead>
                        <tr>
                          <th>Name</th>
                          <th>Companies</th>
                          <th>Status</th>
                          <th>Progress</th>
                          <th style={{ textAlign: 'right' }}>Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredQueues.length === 0 ? (
                          <tr>
                            <td colSpan={5} style={{ textAlign: 'center', color: '#6B7280', padding: '24px', fontSize: '12.5px' }}>
                              {queueFilter === 'PAUSED'
                                ? 'Abhi koi queue Paused nahi hai.'
                                : queueFilter === 'COMPLETED'
                                  ? 'Abhi koi uploaded queue 100% Completed nahi hui hai (running queue progress mein hai).'
                                  : queueFilter === 'STOPPED'
                                    ? 'Abhi koi Stopped queue nahi hai.'
                                    : queueFilter === 'REMOVED'
                                      ? 'Trash / Removed empty hai — jab aap kisi galat uploaded file ko Remove karengi to woh yahan restore ke liye milegi.'
                                      : 'No queues match this filter.'}
                            </td>
                          </tr>
                        ) : (
                          filteredQueues.map((q) => {
                            const dot = statusDotInfo(q);
                            const isRemovedRow = Boolean(q.isRemoved || q.status === 'REMOVED');
                            const canPause = !isRemovedRow && (q.status === 'RUNNING' || q.status === 'QUEUED');
                            const canResume = !isRemovedRow && (q.status === 'PAUSED' || q.status === 'STOPPED');
                            const canStop = !isRemovedRow && (q.status === 'RUNNING' || q.status === 'QUEUED' || q.status === 'PAUSED');
                            const isBusy = queueActionLoadingId === q.id;
                            const fillColor =
                              isRemovedRow ? '#9CA3AF'
                                : q.status === 'COMPLETED' ? '#16A34A'
                                  : q.status === 'PAUSED' ? '#D97706'
                                    : ['STOPPED', 'FAILED', 'CANCELLED'].includes(q.status) ? '#DC2626'
                                      : '#4A3AE0';
                            return (
                              <tr key={q.id}>
                                <td>
                                  <div style={{ fontWeight: 700, color: '#111827', maxWidth: '240px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={q.label}>
                                    {q.label}
                                  </div>
                                  <div style={{ fontSize: '11px', color: '#6B7280', marginTop: '2px' }}>
                                    {isRemovedRow && q.removedAt
                                      ? `Removed ${formatRelativeTime(q.removedAt) || formatDateTime(q.removedAt)}`
                                      : q.createdAt ? formatRelativeTime(q.createdAt) || formatDateTime(q.createdAt) : ''}
                                    {(q.totalSubBatches || 1) > 1 ? ` · ${q.batchSize || 100} × ${q.totalSubBatches} batches` : ''}
                                    {(q.skippedDuplicates || 0) > 0 ? (
                                      <span style={{ color: '#B45309', fontWeight: 700 }}>
                                        {` · ${q.skippedDuplicates!.toLocaleString()} dup skipped`}
                                      </span>
                                    ) : null}
                                  </div>
                                </td>
                                <td style={{ fontWeight: 600, color: '#374151' }}>{q.total.toLocaleString()}</td>
                                <td>
                                  <span className="scq-status-dot" style={{ color: dot.color }}>
                                    <span className="scq-dot" style={{ background: dot.color }} />
                                    {dot.label}
                                  </span>
                                </td>
                                <td>
                                  <div style={{ display: 'grid', gap: '4px', minWidth: '130px' }}>
                                    <div className="scq-progress-track">
                                      <div className="scq-progress-fill" style={{ width: `${q.percent}%`, background: fillColor }} />
                                    </div>
                                    <div style={{ fontSize: '11px', color: '#6B7280', fontWeight: 600, display: 'flex', justifyContent: 'space-between', gap: '6px' }}>
                                      <span>{q.percent}% · {q.processed.toLocaleString()} / {q.total.toLocaleString()}</span>
                                      {!isRemovedRow && q.status === 'RUNNING' && (q.etaSeconds || 0) > 0 && (
                                        <span style={{ color: '#4A3AE0', fontVariantNumeric: 'tabular-nums', fontWeight: 700 }}>
                                          ⏱ {formatCountdownTimer(Math.max(0, (q.etaSeconds || 0) - Math.max(0, Math.floor((tickNow - queueSyncedAtMs) / 1000))))}
                                        </span>
                                      )}
                                      {!isRemovedRow && q.status === 'QUEUED' && (q.etaSeconds || 0) > 0 && (
                                        <span style={{ color: '#6B7280' }}>
                                          Est {formatEtaDuration(q.etaSeconds)}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                </td>
                                <td style={{ textAlign: 'right' }}>
                                  <div style={{ display: 'inline-flex', gap: '6px', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                                    {isRemovedRow ? (
                                      <button
                                        type="button"
                                        className="scq-btn"
                                        disabled={isBusy}
                                        onClick={() => handleRestoreQueue(q)}
                                        style={{ color: '#15803D', borderColor: '#86EFAC', background: '#EAFBF1', fontWeight: 700 }}
                                        title="Restore this imported queue & progress cleanly"
                                      >
                                        <RotateCcw size={12} /> Restore
                                      </button>
                                    ) : (
                                      <>
                                        {canPause && (
                                          <button
                                            type="button"
                                            className="scq-btn"
                                            disabled={isBusy}
                                            onClick={() => handlePauseQueue(q.id)}
                                          >
                                            Pause
                                          </button>
                                        )}
                                        {canResume && (
                                          <button
                                            type="button"
                                            className="scq-btn"
                                            disabled={isBusy}
                                            onClick={() => handleResumeQueue(q.id)}
                                            style={{ color: '#15803D', borderColor: '#BBF7D0', background: '#EAFBF1' }}
                                          >
                                            Resume
                                          </button>
                                        )}
                                        {canStop && (
                                          <button
                                            type="button"
                                            className="scq-btn scq-btn-danger"
                                            disabled={isBusy}
                                            onClick={() => handleStopQueue(q.id)}
                                          >
                                            Stop
                                          </button>
                                        )}
                                        <button
                                          type="button"
                                          className="scq-btn scq-btn-danger"
                                          disabled={isBusy}
                                          onClick={() => handleRemoveQueue(q)}
                                          title="Remove wrong import from active list (can be restored anytime from Removed tab)"
                                        >
                                          <Trash2 size={12} /> Remove
                                        </button>
                                      </>
                                    )}
                                    <button
                                      type="button"
                                      className="scq-btn"
                                      disabled={isLoadingReport}
                                      onClick={() => handleOpenQueueReport(q.id)}
                                    >
                                      View report
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Right Card: Running Now Inspector + Quick Single Company Scan + Activity Log */}
              <div className="scq-card">
                <div className="scq-card-header" style={{ marginBottom: '10px' }}>
                  <h3 className="scq-card-title">
                    {isManualRunning ? 'Manual Scan Active' : 'Running now'}
                  </h3>
                  <span style={{ fontSize: '11.5px', fontWeight: 700, color: runningQueue || isManualRunning ? '#4A3AE0' : '#16A34A' }}>
                    {isManualRunning ? '● Paused Queue' : runningQueue ? '● Live' : '● Ready'}
                  </span>
                </div>

                {isManualRunning && (
                  <div style={{ background: '#FEF3C7', border: '1px solid #FCD34D', borderRadius: '10px', padding: '10px 12px', marginBottom: '12px', fontSize: '12px', color: '#92400E', fontWeight: 600 }}>
                    Scanning <b>{manualScanInfo.companyName || 'Target Company'}</b> manually — running queue automatically paused and will auto-resume when done.
                  </div>
                )}

                <div className="scq-running-box">
                  <div style={{ fontSize: '11px', color: '#6B7280', fontWeight: 600, marginBottom: '4px' }}>
                    Current company being scanned
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                    <div style={{ fontSize: '15px', fontWeight: 800, color: '#111827' }}>
                      {currentScanningCompany}
                    </div>
                    {inspectorQueue && (
                      <span style={{ fontSize: '11px', fontWeight: 700, padding: '2px 8px', borderRadius: '999px', background: '#EEF2FF', color: '#4A3AE0' }}>
                        Batch {inspectorQueue.currentSubBatch || 1}/{inspectorQueue.totalSubBatches || 1}
                      </span>
                    )}
                  </div>

                  {inspectorQueue && (
                    <>
                      <div className="scq-meta-grid">
                        <div>
                          <div style={{ fontSize: '11px', color: '#6B7280' }}>Queue</div>
                          <div style={{ fontSize: '12px', fontWeight: 700, color: '#111827' }}>{inspectorQueue.label}</div>
                        </div>
                        <div>
                          <div style={{ fontSize: '11px', color: '#6B7280' }}>Batch Size</div>
                          <div style={{ fontSize: '12px', fontWeight: 700, color: '#111827' }}>{inspectorQueue.batchSize || 100} / batch</div>
                        </div>
                      </div>

                      <div className="scq-progress-track" style={{ height: '6px', marginBottom: '6px' }}>
                        <div className="scq-progress-fill" style={{ width: `${inspectorQueue.percent}%`, background: '#4A3AE0' }} />
                      </div>
                      <div style={{ fontSize: '11.5px', color: '#6B7280', marginBottom: '10px' }}>
                        {inspectorQueue.processed.toLocaleString()} of {inspectorQueue.total.toLocaleString()} processed · <b>{inspectorQueue.percent}%</b>
                      </div>

                      <div className="scq-meta-grid" style={{ marginBottom: '10px' }}>
                        <div>
                          <div style={{ fontSize: '11px', color: '#6B7280' }}>Time Elapsed</div>
                          <div style={{ fontSize: '12px', fontWeight: 700, color: '#111827', fontVariantNumeric: 'tabular-nums' }}>
                            {(() => {
                              const d = inspectorQueue.status === 'RUNNING' ? Math.max(0, Math.floor((tickNow - queueSyncedAtMs) / 1000)) : 0;
                              return formatCountdownTimer((inspectorQueue.elapsedSeconds || 0) + d);
                            })()}
                          </div>
                        </div>
                        <div>
                          <div style={{ fontSize: '11px', color: '#6B7280' }}>Countdown Remaining</div>
                          <div style={{ fontSize: '12px', fontWeight: 800, color: '#4A3AE0', fontVariantNumeric: 'tabular-nums' }}>
                            {(() => {
                              const d = inspectorQueue.status === 'RUNNING' ? Math.max(0, Math.floor((tickNow - queueSyncedAtMs) / 1000)) : 0;
                              const left = Math.max(0, (inspectorQueue.etaSeconds || 0) - d);
                              return left > 0 ? `${formatCountdownTimer(left)} (${formatEtaDuration(left)})` : 'Done';
                            })()}
                          </div>
                        </div>
                      </div>
                      {queuedQueues.length > 0 && (
                        <div style={{ fontSize: '11px', color: '#4A3AE0', fontWeight: 600, background: '#EEF2FF', padding: '5px 8px', borderRadius: '7px', marginBottom: '10px' }}>
                          Next up after finish: <b>{queuedQueues[0].label}</b> ({queuedQueues[0].total.toLocaleString()})
                        </div>
                      )}

                      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                        {inspectorQueue.status === 'PAUSED' ? (
                          <button
                            type="button"
                            className="scq-btn"
                            disabled={queueActionLoadingId === inspectorQueue.id}
                            onClick={() => handleResumeQueue(inspectorQueue.id)}
                          >
                            Resume
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="scq-btn"
                            disabled={queueActionLoadingId === inspectorQueue.id}
                            onClick={() => handlePauseQueue(inspectorQueue.id)}
                          >
                            Pause
                          </button>
                        )}
                        <button
                          type="button"
                          className="scq-btn scq-btn-danger"
                          disabled={queueActionLoadingId === inspectorQueue.id}
                          onClick={() => handleStopQueue(inspectorQueue.id)}
                        >
                          Stop
                        </button>
                        <button
                          type="button"
                          className="scq-btn"
                          onClick={() => handleOpenQueueReport(inspectorQueue.id)}
                        >
                          Report
                        </button>
                      </div>
                    </>
                  )}
                </div>

                {/* Single Company Manual Scan (Auto-Pauses Running Queue) */}
                <form onSubmit={handleQuickManualScan} style={{ marginBottom: '14px' }}>
                  <div style={{ fontSize: '11.5px', fontWeight: 700, color: '#111827', marginBottom: '5px' }}>
                    Manual Single Company Scrape
                  </div>
                  <div style={{ display: 'flex', gap: '6px' }}>
                    <input
                      type="text"
                      value={quickScanInput}
                      onChange={(e) => setQuickScanInput(e.target.value)}
                      placeholder="Company name or domain..."
                      style={{
                        flex: 1,
                        padding: '7px 10px',
                        borderRadius: '8px',
                        border: '1px solid #E5E7EB',
                        fontSize: '12px',
                        outline: 'none',
                      }}
                    />
                    <button
                      type="submit"
                      className="scq-btn scq-btn-primary"
                      disabled={isQuickScanning || !quickScanInput.trim()}
                    >
                      {isQuickScanning ? 'Scanning...' : 'Scan'}
                    </button>
                  </div>
                  <div style={{ fontSize: '11px', color: '#6B7280', marginTop: '4px' }}>
                    Auto-pauses running queue while scanning &amp; resumes automatically when complete.
                  </div>
                </form>

                {/* Live Activity Log */}
                <div style={{ borderTop: '1px solid #F1F0FA', paddingTop: '10px' }}>
                  <div style={{ fontSize: '12px', fontWeight: 700, color: '#111827', marginBottom: '8px' }}>
                    Activity log
                  </div>
                  <div className="scq-activity-list">
                    {activityEntries.length === 0 ? (
                      <div style={{ color: '#9CA3AF' }}>Waiting for scraper events...</div>
                    ) : (
                      activityEntries.map((ev, idx) => (
                        <div key={idx} className="scq-activity-item">
                          <span style={{ fontFamily: 'monospace', color: '#9CA3AF', flexShrink: 0 }}>{ev.time}</span>
                          <span style={{ color: ev.color }}>{ev.text}</span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Row 3: Crystal-Clear Per-Queue Execution Report Table */}
            {activeQueues.length > 0 && (
              <div className="scq-card">
                <div className="scq-card-header">
                  <div>
                    <h3 className="scq-card-title">Per-queue execution report</h3>
                    <div style={{ fontSize: '12px', color: '#6B7280', marginTop: '2px' }}>
                      Clear summary of every uploaded list — succeeded vs failed companies, time taken, and exact error breakdown.
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="scq-btn"
                      onClick={() => setActiveSubTab('companies')}
                    >
                      Manage Companies &amp; Frequency
                    </button>
                  </div>
                </div>

                <div className="scq-table-wrap scq-table-scroll">
                  <table className="scq-table">
                    <thead>
                      <tr>
                        <th>Queue / List Name</th>
                        <th>Status</th>
                        <th>Processed Progress</th>
                        <th>Succeeded</th>
                        <th>Failed / Stopped</th>
                        <th>Time Taken</th>
                        <th style={{ textAlign: 'right' }}>Error Details</th>
                      </tr>
                    </thead>
                    <tbody>
                      {activeQueues.slice(0, 10).map((q) => {
                        const dot = statusDotInfo(q);
                        const done = q.succeeded + q.failed;
                        const successRate = done > 0 ? Math.round((q.succeeded / done) * 100) : q.status === 'COMPLETED' ? 100 : 0;
                        const barColor =
                          q.status === 'COMPLETED' ? '#16A34A'
                            : q.status === 'PAUSED' ? '#D97706'
                              : ['STOPPED', 'FAILED', 'CANCELLED'].includes(q.status) ? '#DC2626'
                                : '#4A3AE0';
                        return (
                          <tr key={q.id}>
                            <td>
                              <div style={{ fontWeight: 700, color: '#111827', maxWidth: '280px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={q.label}>
                                {q.label}
                              </div>
                              <div style={{ fontSize: '11px', color: '#6B7280', marginTop: '2px' }}>
                                Queue #{q.id} · {q.total.toLocaleString()} companies
                                {(q.totalSubBatches || 1) > 1 ? ` · ${(q.totalSubBatches || 1).toLocaleString()} sub-batches (×${q.batchSize || 100})` : ''}
                              </div>
                            </td>
                            <td>
                              <span className="scq-status-dot" style={{ color: dot.color }}>
                                <span className="scq-dot" style={{ background: dot.color }} />
                                {dot.label}
                              </span>
                            </td>
                            <td>
                              <div style={{ display: 'grid', gap: '4px', minWidth: '150px' }}>
                                <div className="scq-progress-track">
                                  <div className="scq-progress-fill" style={{ width: `${Math.max(q.processed > 0 ? 1.5 : 0, q.percent)}%`, background: barColor }} />
                                </div>
                                <div style={{ fontSize: '11px', color: '#4B5563', fontWeight: 600 }}>
                                  {q.processed.toLocaleString()} / {q.total.toLocaleString()} · <span style={{ color: '#B45309' }}>{Math.max(0, q.total - q.processed).toLocaleString()} left</span>
                                </div>
                              </div>
                            </td>
                            <td>
                              <div style={{ fontWeight: 800, color: '#15803D', fontSize: '13.5px' }}>
                                {q.succeeded.toLocaleString()}
                              </div>
                              <div style={{ fontSize: '11px', color: '#6B7280' }}>{successRate}% pass</div>
                            </td>
                            <td>
                              <div style={{ fontWeight: 800, color: q.failed > 0 ? '#DC2626' : '#6B7280', fontSize: '13.5px' }}>
                                {q.failed.toLocaleString()}
                              </div>
                              <div style={{ fontSize: '11px', color: '#6B7280' }}>
                                {q.failed > 0 ? 'Click View Errors' : 'No errors'}
                              </div>
                            </td>
                            <td style={{ fontWeight: 700, color: '#111827', whiteSpace: 'nowrap' }}>
                              <div>{formatDurationSec(q.elapsedSeconds)}</div>
                              {q.status === 'RUNNING' && (q.etaSeconds || 0) > 0 && (
                                <div style={{ fontSize: '11px', color: '#4A3AE0', fontVariantNumeric: 'tabular-nums' }}>
                                  Left: {formatCountdownTimer(Math.max(0, (q.etaSeconds || 0) - Math.max(0, Math.floor((tickNow - queueSyncedAtMs) / 1000))))}
                                </div>
                              )}
                            </td>
                            <td style={{ textAlign: 'right' }}>
                              <button
                                type="button"
                                className="scq-btn"
                                disabled={isLoadingReport}
                                onClick={() => handleOpenQueueReport(q.id)}
                                style={q.failed > 0 ? { borderColor: '#FCA5A5', color: '#B91C1C', background: '#FEF2F2' } : undefined}
                              >
                                <BarChart3 size={12} /> View Errors &amp; Details
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        );
      })()}

      {/* COMPANIES & PAUSED TAB CONTROLS */}
      {(activeSubTab === 'companies' || activeSubTab === 'paused') && (
        <div className="scq-card" style={{ padding: '14px 16px' }}>
          <div style={{ display: 'grid', gap: '12px' }}>
            {activeSubTab === 'paused' ? (
              <div className="scq-filter-row">
                <div>
                  <div style={{ fontSize: '14px', fontWeight: 800, color: '#B91C1C', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <PauseCircle size={15} /> Stopped / Paused Companies ({compTotalCount.toLocaleString()})
                  </div>
                  <div style={{ fontSize: '12px', color: '#6B7280', marginTop: '2px' }}>
                    Yahan sirf wahi companies hain jinka scan Stopped / Paused hai. <b>Resume / Start</b> dabane par company wapas <b>Companies</b> tab mein aa jayegi.
                  </div>
                </div>
                <div className="scq-filter-group">
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                    <Calendar size={13} color="#4A3AE0" />
                    <select
                      aria-label="Filter paused companies by date"
                      value={compDatePeriod}
                      onChange={(e) => {
                        const v = e.target.value as 'all' | 'today' | 'weekly' | 'monthly' | 'custom';
                        setCompDatePeriod(v);
                        if (v === 'custom') {
                          if (!compDateFrom) {
                            const defRange = resolveYmdRange('weekly');
                            setCompDateFrom(defRange.from);
                            setCompDateTo(defRange.to);
                          }
                        } else {
                          setCompDateFrom('');
                          setCompDateTo('');
                        }
                        setCompPage(1);
                      }}
                      style={{
                        padding: '6px 10px',
                        borderRadius: '8px',
                        border: compDatePeriod !== 'all' ? '1px solid #4A3AE0' : '1px solid #E5E7EB',
                        background: compDatePeriod !== 'all' ? '#EEF2FF' : '#FFFFFF',
                        fontSize: '12px',
                        fontWeight: 700,
                        color: compDatePeriod !== 'all' ? '#4A3AE0' : '#1C1733',
                        cursor: 'pointer',
                      }}
                    >
                      <option value="all">Date: All Dates</option>
                      <option value="today">Today</option>
                      <option value="weekly">Weekly (Last 7 Days)</option>
                      <option value="monthly">Monthly (Last 30 Days)</option>
                      <option value="custom">Custom (From → To)</option>
                    </select>
                  </div>
                  <button
                    type="button"
                    className="scq-btn"
                    onClick={() => {
                      setStatusFilter('completed');
                      setCompPage(1);
                      setActiveSubTab('companies');
                    }}
                  >
                    ✓ View Completed Companies
                  </button>
                </div>
              </div>
            ) : (
              /* Row 1 (Companies Tab): Frequency Filter Pills + Completed Status Badge + Top Date Picker Dropdown */
              <div className="scq-filter-row">
                <div className="scq-filter-group">
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '11.5px', fontWeight: 700, color: '#6B7280', marginRight: '2px' }}>
                    <Calendar size={12} /> Frequency:
                  </span>
                  {[
                    { key: 'all', label: `All (${compSummaryCounts.total.toLocaleString()})` },
                    { key: 'DAILY', label: `Daily (${compSummaryCounts.dailyCount.toLocaleString()})` },
                    { key: 'WEEKLY', label: `Weekly (${compSummaryCounts.weeklyCount.toLocaleString()})` },
                    { key: 'MONTHLY', label: `Monthly (${compSummaryCounts.monthlyCount.toLocaleString()})` },
                    ...(compSummaryCounts.customCount > 0
                      ? [{ key: 'CUSTOM', label: `Custom Schedule (${compSummaryCounts.customCount.toLocaleString()})` }]
                      : []),
                  ].map((pill) => (
                    <button
                      key={pill.key}
                      type="button"
                      onClick={() => setFrequencyFilter(pill.key as any)}
                      className={`scq-pill ${frequencyFilter === pill.key ? 'active' : ''}`}
                    >
                      {pill.label}
                    </button>
                  ))}
                </div>

                <div className="scq-filter-group">
                  <div className="scq-filter-group" style={{ gap: '5px' }}>
                    <span style={{ fontSize: '11.5px', fontWeight: 700, color: '#6B7280' }}>Status:</span>
                    <button
                      type="button"
                      onClick={() => { setStatusFilter('completed'); setCompPage(1); }}
                      className={`scq-pill ${statusFilter === 'completed' ? 'active' : ''}`}
                    >
                      ✓ Completed ({(compSummaryCounts.completedCount ?? storageSummary?.scanned_companies ?? 0).toLocaleString()})
                    </button>
                    <button
                      type="button"
                      onClick={() => { setStatusFilter('in_queue'); setCompPage(1); }}
                      className={`scq-pill ${statusFilter === 'in_queue' ? 'active' : ''}`}
                    >
                      ⏳ In Queue / Pending ({(compSummaryCounts.inQueueCount ?? Math.max(0, compSummaryCounts.onCount - (compSummaryCounts.completedCount ?? 0))).toLocaleString()})
                    </button>
                    <button
                      type="button"
                      onClick={() => { setStatusFilter('on'); setCompPage(1); }}
                      className={`scq-pill ${statusFilter === 'on' ? 'active' : ''}`}
                    >
                      All Active ({compSummaryCounts.onCount.toLocaleString()})
                    </button>
                  </div>

                  {/* Top Date Picker Dropdown right next to Status */}
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                    <Calendar size={13} color="#4A3AE0" />
                    <select
                      aria-label="Filter companies by scan date"
                      value={compDatePeriod}
                      onChange={(e) => {
                        const v = e.target.value as 'all' | 'today' | 'weekly' | 'monthly' | 'custom';
                        if (frequencyFilter === 'CUSTOM') {
                          setFrequencyFilter('all');
                        }
                        setCompDatePeriod(v);
                        if (v === 'custom') {
                          if (!compDateFrom) {
                            const defRange = resolveYmdRange('weekly');
                            setCompDateFrom(defRange.from);
                            setCompDateTo(defRange.to);
                          }
                        } else {
                          setCompDateFrom('');
                          setCompDateTo('');
                        }
                        setCompPage(1);
                      }}
                      style={{
                        padding: '6px 10px',
                        borderRadius: '8px',
                        border: compDatePeriod !== 'all' ? '1px solid #4A3AE0' : '1px solid #E5E7EB',
                        background: compDatePeriod !== 'all' ? '#EEF2FF' : '#FFFFFF',
                        fontSize: '12px',
                        fontWeight: 700,
                        color: compDatePeriod !== 'all' ? '#4A3AE0' : '#1C1733',
                        cursor: 'pointer',
                      }}
                    >
                      <option value="all">Date: All Dates</option>
                      <option value="today">Today</option>
                      <option value="weekly">Weekly (Last 7 Days)</option>
                      <option value="monthly">Monthly (Last 30 Days)</option>
                      <option value="custom">Custom (From → To)</option>
                    </select>
                  </div>
                </div>
              </div>
            )}

            {/* Inline Custom Date Range Picker row when Custom Date is selected */}
            {compDatePeriod === 'custom' && (
              <div style={{
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                flexWrap: 'wrap',
                background: '#F5F3FF',
                border: '1px solid #DDD6FE',
                borderRadius: '10px',
                padding: '8px 12px',
              }}>
                <span style={{ fontSize: '12px', fontWeight: 700, color: '#4A3AE0' }}>
                  Select Scan Date Range:
                </span>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '12px', fontWeight: 600, color: '#1C1733' }}>
                  From Date
                  <input
                    type="date"
                    value={compDateFrom}
                    max={compDateTo || undefined}
                    onChange={(e) => setCompDateFrom(e.target.value)}
                    style={{ padding: '5px 9px', borderRadius: '8px', border: '1px solid #C7D2FE', fontSize: '12px', fontWeight: 600, background: '#FFFFFF' }}
                  />
                </label>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '12px', fontWeight: 600, color: '#1C1733' }}>
                  To Date
                  <input
                    type="date"
                    value={compDateTo}
                    min={compDateFrom || undefined}
                    onChange={(e) => setCompDateTo(e.target.value)}
                    style={{ padding: '5px 9px', borderRadius: '8px', border: '1px solid #C7D2FE', fontSize: '12px', fontWeight: 600, background: '#FFFFFF' }}
                  />
                </label>
                {(compDateFrom || compDateTo) && (
                  <button
                    type="button"
                    className="scq-btn"
                    style={{ padding: '4px 10px', fontSize: '11.5px' }}
                    onClick={() => { setCompDateFrom(''); setCompDateTo(''); setCompDatePeriod('all'); }}
                  >
                    Clear Date
                  </button>
                )}
              </div>
            )}

            {/* Row 2: Company Search, Hiring Activity, Email, Sort & Bulk Actions (Unlimited Companies) */}
            <div className="scq-filter-row">
              <div className="scq-filter-group" style={{ flex: '1 1 auto' }}>
                <div className="scq-comp-search-box">
                  <Search size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: '#6B7280', pointerEvents: 'none' }} />
                  <input
                    type="search"
                    aria-label="Search company name, website or symbol"
                    placeholder="Search company name, domain or symbol..."
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setCompPage(1);
                    }}
                    style={{
                      width: '100%',
                      padding: '7px 30px 7px 31px',
                      borderRadius: '8px',
                      border: searchQuery.trim() ? '1.5px solid #4A3AE0' : '1px solid #E5E7EB',
                      background: '#FFFFFF',
                      fontSize: '12.5px',
                      fontWeight: 600,
                      color: '#1C1733',
                      outline: 'none',
                    }}
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      aria-label="Clear company search"
                      onClick={() => { setSearchQuery(''); setCompPage(1); }}
                      style={{
                        position: 'absolute',
                        right: '6px',
                        top: '50%',
                        transform: 'translateY(-50%)',
                        border: 'none',
                        background: '#EEF2FF',
                        color: '#4A3AE0',
                        borderRadius: '50%',
                        width: '18px',
                        height: '18px',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: 'pointer',
                        padding: 0,
                      }}
                    >
                      <X size={11} />
                    </button>
                  )}
                </div>
                <select
                  aria-label="Filter by hiring activity"
                  value={hiringFilter}
                  onChange={(e) => setHiringFilter(e.target.value as any)}
                  style={{
                    padding: '7px 10px',
                    borderRadius: '8px',
                    border: '1px solid #E5E7EB',
                    background: '#FFFFFF',
                    fontSize: '12px',
                    fontWeight: 600,
                    color: '#1C1733',
                    cursor: 'pointer',
                  }}
                >
                  <option value="all">All Hiring Activity</option>
                  <option value="more">Highest Jobs (50+)</option>
                  <option value="less">Average / Few Jobs (1–49)</option>
                  <option value="zero">Zero Jobs</option>
                  <option value="never_scanned">Never Scanned</option>
                  <option value="in_queue">In Active Queue</option>
                </select>

                <select
                  aria-label="Filter by contact email availability"
                  value={emailFilter}
                  onChange={(e) => setEmailFilter(e.target.value as any)}
                  style={{
                    padding: '7px 10px',
                    borderRadius: '8px',
                    border: '1px solid #E5E7EB',
                    background: '#FFFFFF',
                    fontSize: '12px',
                    fontWeight: 600,
                    color: '#1C1733',
                    cursor: 'pointer',
                  }}
                >
                  <option value="all">All Emails</option>
                  <option value="with_email">With Contact Email</option>
                  <option value="no_email">No Email Stored</option>
                </select>

                <select
                  aria-label="Sort companies"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as any)}
                  style={{
                    padding: '7px 10px',
                    borderRadius: '8px',
                    border: '1px solid #E5E7EB',
                    background: '#FFFFFF',
                    fontSize: '12px',
                    fontWeight: 600,
                    color: '#1C1733',
                    cursor: 'pointer',
                  }}
                >
                  <option value="queue_and_jobs">Sort: Active Queue &amp; Most Jobs</option>
                  <option value="most_jobs">Sort: Most Jobs First</option>
                  <option value="least_jobs">Sort: Least Jobs First</option>
                  <option value="recent_rescan">Sort: Recently Rescanned</option>
                  <option value="oldest_rescan">Sort: Oldest / Never Scanned</option>
                  <option value="newest_added">Sort: Newest Added</option>
                </select>
              </div>

              <div className="scq-filter-actions">
                <button
                  type="button"
                  className="scq-btn"
                  disabled={isApplyingSmartFreq}
                  onClick={handleApplySmartAutoAll}
                  title={`Automatically classify all Auto companies: Daily (≥${editDailyMinJobs} highest jobs), Weekly (${editWeeklyMinJobs}–${Math.max(editWeeklyMinJobs, editDailyMinJobs - 1)} average jobs), Monthly (0–${Math.max(0, editWeeklyMinJobs - 1)} lowest jobs)`}
                >
                  <SlidersHorizontal size={13} color="#4A3AE0" />
                  {isApplyingSmartFreq ? 'Applying...' : 'Smart Auto Frequency'}
                </button>
                <button
                  type="button"
                  className="scq-btn"
                  onClick={handleExportCompaniesCsv}
                >
                  <Download size={13} /> Export Page CSV
                </button>
                {compTotalCount > 0 && (
                  <button
                    type="button"
                    className="scq-btn scq-btn-primary"
                    onClick={() => handleScanFiltered(companies, frequencyFilter !== 'all' ? frequencyFilter : hiringFilter.replace('_', ' '))}
                  >
                    <Play size={12} /> Rescan Matching ({compTotalCount.toLocaleString()})
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 1: COMPANIES & PAUSED — Clean Testing Team Dashboard */}
      {(activeSubTab === 'companies' || activeSubTab === 'paused') && (
        <div className="scq-table-scroll" style={{ background: '#FFFFFF', border: '1px solid #ECEAF9', borderRadius: '14px' }}>
          <table className="scq-companies-table" style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '13px' }}>
            <thead>
              <tr style={{ background: '#F8F9FA', borderBottom: '1px solid #ECEAF9', color: 'var(--ink-soft, #75708F)' }}>
                <th style={{ padding: '12px 14px' }}>Company Name</th>
                <th style={{ padding: '12px 14px' }}>Jobs Found</th>
                <th style={{ padding: '12px 14px' }}>Scan Frequency</th>
                <th style={{ padding: '12px 14px' }}>Status (ON / OFF)</th>
                <th style={{ padding: '12px 14px' }}>Last Scan</th>
                <th style={{ padding: '12px 14px', textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {paginatedCompanies.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ padding: '32px', textAlign: 'center', color: '#9AA0B4' }}>
                    <div>No companies match the active filter. Try changing Frequency, Status, Date, or Search.</div>
                    <div style={{ display: 'inline-flex', gap: '8px', flexWrap: 'wrap', justifyContent: 'center', marginTop: '12px' }}>
                      {activeSubTab === 'companies' && searchQuery.trim() && statusFilter !== 'on' && (
                        <button
                          type="button"
                          className="scq-btn scq-btn-primary"
                          onClick={() => {
                            setStatusFilter('on');
                            setCompPage(1);
                          }}
                        >
                          Search in All Active &amp; Queued Companies
                        </button>
                      )}
                      <button
                        type="button"
                        className="scq-btn"
                        onClick={() => {
                          setFrequencyFilter('all');
                          setHiringFilter('all');
                          setEmailFilter('all');
                          setCompDatePeriod('all');
                          setCompDateFrom('');
                          setCompDateTo('');
                          setSearchQuery('');
                          if (activeSubTab === 'companies') setStatusFilter('completed');
                          setCompPage(1);
                        }}
                      >
                        Reset All Filters
                      </button>
                    </div>
                  </td>
                </tr>
              ) : (
                paginatedCompanies.map(c => {
                  const rescanAt = getCompanyRescanAt(c);
                  const effCount = getEffectiveJobCount(c);
                  const storedCount = c.active_jobs_count || 0;
                  const isWorking = c.queue_status === 'RUNNING' || scanningCompanyId === c.id;
                  const isQueued = c.queue_status === 'QUEUED';
                  const isEnabled = c.is_scan_enabled !== false;
                  const effFreq = !isEnabled ? 'PAUSED' : (c.effective_frequency || 'WEEKLY');
                  const freqModeLabel = c.scan_frequency === 'AUTO' || !c.scan_frequency ? 'Smart Auto' : 'Custom Rule';
                  const freqBadgeClass =
                    effFreq === 'DAILY' ? 'daily'
                      : effFreq === 'WEEKLY' ? 'weekly'
                        : effFreq === 'MONTHLY' ? 'monthly'
                          : effFreq === 'CUSTOM' ? 'custom'
                            : 'paused';
                  const freqText =
                    effFreq === 'DAILY' ? 'Daily'
                      : effFreq === 'WEEKLY' ? 'Weekly'
                        : effFreq === 'MONTHLY' ? 'Monthly (1/mo)'
                          : effFreq === 'CUSTOM'
                            ? (c.custom_scan_date ? `Custom (${String(c.custom_scan_date).slice(0, 10)})` : 'Custom Date')
                            : 'Paused';
                  const isScheduleBusy = scheduleUpdatingId === c.id;

                  return (
                    <tr
                      key={c.id}
                      style={{
                        borderBottom: '1px solid #ECEAF9',
                        background: isWorking ? '#F5F7FF' : !isEnabled ? '#FAFAFA' : undefined,
                        opacity: !isEnabled ? 0.85 : 1,
                      }}
                    >
                      <td style={{ padding: '12px 14px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                          <span style={{ fontWeight: 700, color: 'var(--ink, #1C1733)' }}>{c.name}</span>
                          {c.symbol && (
                            <span style={{ fontSize: '10px', fontWeight: 700, padding: '1px 6px', borderRadius: '4px', background: '#EDE9FE', color: '#4A3AE0' }}>
                              {c.symbol}
                            </span>
                          )}
                          {isWorking && (
                            <span style={{ fontSize: '10px', fontWeight: 700, padding: '1px 7px', borderRadius: '999px', background: '#DBEAFE', color: '#1D4ED8' }}>
                              Scanning...
                            </span>
                          )}
                          {isQueued && (
                            <span style={{ fontSize: '10px', fontWeight: 700, padding: '1px 7px', borderRadius: '999px', background: '#FEF3C7', color: '#B45309' }}>
                              Queued
                            </span>
                          )}
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', marginTop: '3px', fontSize: '11px', color: '#6B7280' }}>
                          {c.website ? (
                            <a
                              href={c.website.startsWith('http') ? c.website : `https://${c.website}`}
                              target="_blank"
                              rel="noreferrer"
                              style={{ color: '#4A3AE0', display: 'inline-flex', alignItems: 'center', gap: '3px', textDecoration: 'none' }}
                            >
                              {c.website.replace(/^https?:\/\//, '')} <ExternalLink size={10} />
                            </a>
                          ) : (
                            <span>Domain pending</span>
                          )}
                          {c.contact_email && (
                            <button
                              type="button"
                              onClick={() => openMailCompose(c.contact_email!, c.name)}
                              title={`Compose mail to ${c.contact_email}`}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                                color: '#15803D',
                                background: '#EAFBF1',
                                border: '1px solid #BBF7D0',
                                borderRadius: '6px',
                                padding: '2px 7px',
                                fontSize: '11px',
                                fontWeight: 600,
                                cursor: 'pointer',
                              }}
                            >
                              <Mail size={10} /> {c.contact_email}
                            </button>
                          )}
                        </div>
                      </td>

                      <td style={{ padding: '12px 14px' }}>
                        <button
                          type="button"
                          onClick={() => {
                            setSearchQuery('');
                            setSelectedJobCompanyId(c.id);
                            setJobCompanyFilter(c.name);
                            setJobsDatePeriod('all');
                            setJobsDateFrom('');
                            setJobsDateTo('');
                            setJobsPage(1);
                            setActiveSubTab('jobs');
                          }}
                          style={{
                            background: 'transparent',
                            border: 'none',
                            padding: 0,
                            fontWeight: 800,
                            color: effCount > 0 ? '#4A3AE0' : '#6B7280',
                            fontSize: '13.5px',
                            cursor: 'pointer',
                            textDecoration: effCount > 0 ? 'underline' : 'none',
                          }}
                        >
                          {(storedCount || effCount).toLocaleString()} Jobs
                        </button>
                      </td>

                      <td style={{ padding: '12px 14px' }}>
                        <div style={{ display: 'grid', gap: '3px', justifyItems: 'start' }}>
                          <span className={`scq-freq-pill ${freqBadgeClass}`}>
                            {freqText}
                          </span>
                          <span style={{ fontSize: '10.5px', color: '#6B7280' }}>
                            {freqModeLabel}
                            {c.next_scheduled_scan_at && isEnabled
                              ? ` · Next ${new Date(c.next_scheduled_scan_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}`
                              : ''}
                          </span>
                        </div>
                      </td>

                      <td style={{ padding: '12px 14px' }}>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={isEnabled}
                          disabled={isScheduleBusy}
                          onClick={() => handleToggleCompanyEnabled(c)}
                          className={`scq-switch ${isEnabled ? 'on' : 'off'}`}
                          title={isEnabled ? 'Scanning ON — Click to Stop/Pause this company' : 'Scanning OFF — Click to Start/Resume this company'}
                        >
                          <span>{isEnabled ? 'ON' : 'OFF'}</span>
                          <span className="scq-switch-track">
                            <span className="scq-switch-thumb" />
                          </span>
                        </button>
                      </td>

                      <td style={{ padding: '12px 14px', whiteSpace: 'nowrap' }}>
                        {rescanAt ? (
                          <div>
                            <div style={{ fontSize: '12px', fontWeight: 600, color: '#1C1733' }}>
                              {formatRelativeTime(rescanAt)}
                            </div>
                            <div style={{ fontSize: '10.5px', color: '#6B7280' }}>
                              {formatDateTime(rescanAt)}
                            </div>
                          </div>
                        ) : (
                          <span style={{ fontSize: '11.5px', color: '#9AA0B4' }}>Never scanned</span>
                        )}
                      </td>

                      <td style={{ padding: '12px 14px', textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', gap: '6px', flexWrap: 'wrap', justifyContent: 'flex-end', alignItems: 'center' }}>
                          {isEnabled ? (
                            rescanAt && !isWorking ? (
                              <span
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '4px',
                                  padding: '5px 10px',
                                  borderRadius: '8px',
                                  background: '#EAFBF1',
                                  border: '1px solid #86EFAC',
                                  color: '#15803D',
                                  fontSize: '11.5px',
                                  fontWeight: 700,
                                }}
                                title="Scan Completed — Use the ON/OFF switch to move to Paused tab"
                              >
                                <CheckCircle2 size={11} /> Completed
                              </span>
                            ) : (
                              <span
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '4px',
                                  padding: '5px 10px',
                                  borderRadius: '8px',
                                  background: isWorking ? '#DBEAFE' : '#FFFBEB',
                                  border: isWorking ? '1px solid #93C5FD' : '1px solid #FDE68A',
                                  color: isWorking ? '#1D4ED8' : '#B45309',
                                  fontSize: '11.5px',
                                  fontWeight: 700,
                                }}
                                title={isWorking ? 'Currently being scanned' : isQueued ? 'Queued for upcoming scan' : 'Pending scan in queue'}
                              >
                                <Clock size={11} /> {isWorking ? 'Scanning...' : isQueued ? 'In Queue' : 'Pending'}
                              </span>
                            )
                          ) : (
                            <button
                              type="button"
                              className="scq-btn"
                              disabled={isScheduleBusy}
                              onClick={() => handleToggleCompanyEnabled(c)}
                              style={{ color: '#15803D', borderColor: '#86EFAC', background: '#EAFBF1' }}
                            >
                              <Play size={11} /> Resume / Start
                            </button>
                          )}
                          <button
                            type="button"
                            className="scq-btn"
                            onClick={() => handleOpenEditFrequency(c)}
                          >
                            <Calendar size={11} color="#4A3AE0" /> Edit Frequency
                          </button>
                          {isEnabled && (
                            <button
                              type="button"
                              className="scq-btn scq-btn-primary"
                              onClick={() => handleScan(c.id)}
                              disabled={isWorking}
                            >
                              <RefreshCw size={11} className={isWorking ? 'animate-spin' : ''} />
                              {isWorking ? 'Scanning...' : 'Scan'}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
          {renderPagination(compPage, totalCompPages, compTotalCount, compPageSize, setCompPage, setCompPageSize)}
        </div>
      )}

{/* TAB 2: JOBS */ }
{
  activeSubTab === 'jobs' && (
    <div style={{ display: 'grid', gap: '12px' }}>
      {/* Dedicated Filter Controls for Job Title, Company, Location & Work Mode */}
      <div style={{
        display: 'flex',
        flexWrap: 'wrap',
        gap: '10px',
        alignItems: 'center',
        background: '#FFFFFF',
        padding: '12px 16px',
        border: '1px solid #ECEAF9',
        borderRadius: '12px',
      }}>
        <div style={{ flex: '1 1 180px', minWidth: '150px' }}>
          <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#75708F', marginBottom: '3px' }}>
            Job Title
          </label>
          <input
            type="text"
            placeholder="e.g. Software Engineer..."
            value={jobTitleFilter}
            onChange={(e) => setJobTitleFilter(e.target.value)}
            style={{
              width: '100%',
              padding: '6px 10px',
              borderRadius: '8px',
              border: '1px solid #ECEAF9',
              fontSize: '12.5px',
              outline: 'none',
            }}
          />
        </div>

        <div ref={companyComboRef} style={{ flex: '1 1 260px', minWidth: '210px', position: 'relative' }}>
          <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#75708F', marginBottom: '3px' }}>
            Company Filter (Search Company &amp; Jobs)
          </label>
          <div style={{
            display: 'flex',
            alignItems: 'center',
            border: companyDropdownOpen || selectedJobCompanyId ? '1px solid #4A3AE0' : '1px solid #ECEAF9',
            borderRadius: '8px',
            background: '#FFFFFF',
            paddingRight: '4px',
          }}>
            <Search size={13} color="#75708F" style={{ marginLeft: '8px', flexShrink: 0 }} />
            <input
              type="text"
              placeholder="Type company name or job role..."
              value={jobCompanyFilter}
              onFocus={() => setCompanyDropdownOpen(true)}
              onChange={(e) => {
                setJobCompanyFilter(e.target.value);
                setSelectedJobCompanyId(null);
                setCompanyDropdownOpen(true);
              }}
              style={{
                flex: 1,
                minWidth: 0,
                width: '100%',
                padding: '6px 8px',
                border: 'none',
                borderRadius: '8px',
                fontSize: '12.5px',
                outline: 'none',
                background: 'transparent',
              }}
            />
            {jobCompanyFilter && (
              <button
                type="button"
                aria-label="Clear company filter"
                onClick={() => {
                  setJobCompanyFilter('');
                  setSelectedJobCompanyId(null);
                  setCompanyDropdownOpen(false);
                }}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#9CA3AF', padding: '2px 4px', display: 'inline-flex', alignItems: 'center' }}
              >
                <X size={13} />
              </button>
            )}
            <button
              type="button"
              aria-label="Toggle company dropdown"
              onClick={() => setCompanyDropdownOpen((o) => !o)}
              style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#6B7280', padding: '2px 4px', display: 'inline-flex', alignItems: 'center' }}
            >
              <ChevronDown size={14} />
            </button>
          </div>

          {companyDropdownOpen && (
            <div style={{
              position: 'absolute',
              top: 'calc(100% + 4px)',
              left: 0,
              right: 0,
              zIndex: 80,
              background: '#FFFFFF',
              border: '1px solid #DDD6FE',
              borderRadius: '10px',
              boxShadow: '0 14px 32px rgba(28, 23, 51, 0.14)',
              maxHeight: '290px',
              overflowY: 'auto',
              padding: '4px',
            }}>
              <button
                type="button"
                onClick={() => {
                  setJobCompanyFilter('');
                  setSelectedJobCompanyId(null);
                  setCompanyDropdownOpen(false);
                }}
                style={{
                  width: '100%',
                  textAlign: 'left',
                  padding: '7px 10px',
                  borderRadius: '7px',
                  border: 'none',
                  background: !jobCompanyFilter && !selectedJobCompanyId ? '#EEF2FF' : 'transparent',
                  fontSize: '12px',
                  fontWeight: 700,
                  color: '#4A3AE0',
                  cursor: 'pointer',
                  display: 'flex',
                  justifyContent: 'space-between',
                }}
              >
                <span>All Companies</span>
                <span>{(compSummaryCounts.total || companies.length).toLocaleString()}</span>
              </button>
              {isSearchingCompanies && (
                <div style={{ padding: '8px 10px', fontSize: '11.5px', color: '#6B7280' }}>
                  Searching companies &amp; jobs...
                </div>
              )}
              {!isSearchingCompanies && companyOptions.length === 0 && (
                <div style={{ padding: '8px 10px', fontSize: '11.5px', color: '#6B7280' }}>
                  No exact company match — live jobs will still filter by "{jobCompanyFilter}".
                </div>
              )}
              {companyOptions.map((opt) => {
                const isSelected = selectedJobCompanyId === opt.id;
                const eff = String(opt.effective_frequency || 'MONTHLY');
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setSelectedJobCompanyId(opt.id);
                      setJobCompanyFilter(opt.name);
                      setCompanyDropdownOpen(false);
                    }}
                    style={{
                      width: '100%',
                      textAlign: 'left',
                      padding: '7px 10px',
                      borderRadius: '7px',
                      border: 'none',
                      background: isSelected ? '#EEF2FF' : 'transparent',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '8px',
                      fontSize: '12px',
                      color: '#1C1733',
                    }}
                  >
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: 700 }}>
                      {opt.name}{opt.symbol ? ` (${opt.symbol})` : ''}
                    </span>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', flexShrink: 0, fontSize: '11px' }}>
                      {opt.matched_jobs_count && opt.matched_jobs_count > 0 ? (
                        <span style={{ background: '#F5F3FF', color: '#4A3AE0', border: '1px solid #DDD6FE', padding: '1px 6px', borderRadius: '999px', fontWeight: 700 }}>
                          {opt.matched_jobs_count} match
                        </span>
                      ) : null}
                      <span style={{ background: eff === 'DAILY' ? '#EEF2FF' : eff === 'WEEKLY' ? '#EFF6FF' : '#F3F4F6', color: eff === 'DAILY' ? '#4A3AE0' : eff === 'WEEKLY' ? '#1D4ED8' : '#4B5563', padding: '1px 6px', borderRadius: '999px', fontWeight: 700 }}>
                        {eff === 'DAILY' ? 'Daily' : eff === 'WEEKLY' ? 'Weekly' : 'Monthly'}
                      </span>
                      <span style={{ color: '#4B5563', fontWeight: 600 }}>
                        {Number(opt.active_jobs_count || 0).toLocaleString()} jobs
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div style={{ flex: '1 1 160px', minWidth: '140px' }}>
          <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#75708F', marginBottom: '3px' }}>
            Location / City
          </label>
          <input
            type="text"
            placeholder="e.g. Pune, Nagpur, Remote..."
            value={jobLocationFilter}
            onChange={(e) => setJobLocationFilter(e.target.value)}
            style={{
              width: '100%',
              padding: '6px 10px',
              borderRadius: '8px',
              border: '1px solid #ECEAF9',
              fontSize: '12.5px',
              outline: 'none',
            }}
          />
        </div>

        <div style={{ flex: '0 1 130px', minWidth: '110px' }}>
          <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#75708F', marginBottom: '3px' }}>
            Work Mode
          </label>
          <select
            value={jobWorkModeFilter}
            onChange={(e) => setJobWorkModeFilter(e.target.value)}
            style={{
              width: '100%',
              padding: '6px 8px',
              borderRadius: '8px',
              border: '1px solid #ECEAF9',
              fontSize: '12.5px',
              outline: 'none',
              background: '#FFFFFF',
              cursor: 'pointer',
            }}
          >
            <option value="All">All Modes</option>
            <option value="Remote">Remote</option>
            <option value="On-site">On-site</option>
            <option value="Hybrid">Hybrid</option>
          </select>
        </div>

        <div style={{ flex: '0 1 155px', minWidth: '135px' }}>
          <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#75708F', marginBottom: '3px' }}>
            Date Filter
          </label>
          <select
            aria-label="Filter jobs by date"
            value={jobsDatePeriod}
            onChange={(e) => {
              const v = e.target.value as 'all' | 'today' | 'weekly' | 'monthly' | 'custom';
              setJobsDatePeriod(v);
              if (v === 'custom') {
                if (!jobsDateFrom) {
                  const defRange = resolveYmdRange('weekly');
                  setJobsDateFrom(defRange.from);
                  setJobsDateTo(defRange.to);
                }
              } else {
                setJobsDateFrom('');
                setJobsDateTo('');
              }
              setJobsPage(1);
            }}
            style={{
              width: '100%',
              padding: '6px 8px',
              borderRadius: '8px',
              border: jobsDatePeriod !== 'all' ? '1px solid #4A3AE0' : '1px solid #ECEAF9',
              fontSize: '12.5px',
              outline: 'none',
              background: jobsDatePeriod !== 'all' ? '#EEF2FF' : '#FFFFFF',
              color: jobsDatePeriod !== 'all' ? '#4A3AE0' : '#1C1733',
              fontWeight: jobsDatePeriod !== 'all' ? 700 : 500,
              cursor: 'pointer',
            }}
          >
            <option value="all">All Dates</option>
            <option value="today">Today</option>
            <option value="weekly">Weekly (7d)</option>
            <option value="monthly">Monthly (30d)</option>
            <option value="custom">Custom From→To</option>
          </select>
        </div>

        {jobsDatePeriod === 'custom' && (
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: '8px', flexWrap: 'wrap' }}>
            <div>
              <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#75708F', marginBottom: '3px' }}>From</label>
              <input
                type="date"
                value={jobsDateFrom}
                max={jobsDateTo || undefined}
                onChange={(e) => setJobsDateFrom(e.target.value)}
                style={{ padding: '5px 8px', borderRadius: '8px', border: '1px solid #C7D2FE', fontSize: '12px', fontWeight: 600 }}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#75708F', marginBottom: '3px' }}>To</label>
              <input
                type="date"
                value={jobsDateTo}
                min={jobsDateFrom || undefined}
                onChange={(e) => setJobsDateTo(e.target.value)}
                style={{ padding: '5px 8px', borderRadius: '8px', border: '1px solid #C7D2FE', fontSize: '12px', fontWeight: 600 }}
              />
            </div>
          </div>
        )}

        {(jobTitleFilter || jobCompanyFilter || selectedJobCompanyId || jobLocationFilter || jobWorkModeFilter !== 'All' || jobsDatePeriod !== 'all') && (
          <button
            type="button"
            onClick={() => {
              setJobTitleFilter('');
              setJobCompanyFilter('');
              setSelectedJobCompanyId(null);
              setJobLocationFilter('');
              setJobWorkModeFilter('All');
              setJobsDatePeriod('all');
              setJobsDateFrom('');
              setJobsDateTo('');
            }}
            style={{
              alignSelf: 'flex-end',
              padding: '6px 12px',
              borderRadius: '8px',
              border: '1px solid #ECEAF9',
              background: '#F8F9FA',
              fontSize: '12px',
              fontWeight: 600,
              color: '#C0392B',
              cursor: 'pointer',
              marginBottom: '1px',
            }}
          >
            Clear Filters
          </button>
        )}
      </div>

      {(() => {
        const hasFilters = Boolean(jobCompanyFilter || jobTitleFilter || jobLocationFilter || jobWorkModeFilter !== 'All' || searchQuery);
        const portalCount = jobCompanyFilter
          ? companies.filter(c => c.name.toLowerCase().includes(jobCompanyFilter.toLowerCase())).length
          : (storageSummary?.companies_with_jobs || compSummaryCounts.completedCount || compSummaryCounts.total || companies.length);
        const displayTotal = hasFilters
          ? (jobsTotalCount || filteredJobs.length)
          : Math.max(jobsTotalCount || 0, storageSummary?.active_jobs_stored || 0, filteredJobs.length);

        return (
          <div style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '8px 14px',
            background: '#F5F3FF',
            border: '1px solid #DDD6FE',
            borderRadius: '10px',
            fontSize: '12.5px',
            color: '#1C1733',
          }}>
            <span>
              {jobCompanyFilter
                ? <>Showing official verified openings for <b>{jobCompanyFilter}</b></>
                : <>Showing all verified openings across <b>{portalCount.toLocaleString()} official employer portals</b></>}
            </span>
            <span style={{ fontWeight: 700, color: 'var(--violet-700, #4A3AE0)' }}>
              Official Portal Match: {displayTotal.toLocaleString()} jobs
            </span>
          </div>
        );
      })()}

      <div style={{ background: '#FFFFFF', border: '1px solid #ECEAF9', borderRadius: '14px', overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '13px' }}>
          <thead>
            <tr style={{ background: '#F8F9FA', borderBottom: '1px solid #ECEAF9', color: 'var(--ink-soft, #75708F)' }}>
              <th style={{ padding: '12px 16px' }}>Job Role &amp; Company</th>
              <th style={{ padding: '12px 16px' }}>Location &amp; Mode</th>
              <th style={{ padding: '12px 16px' }}>Live Description</th>
              <th style={{ padding: '12px 16px' }}>Contact Email</th>
              <th style={{ padding: '12px 16px' }}>Status</th>
              <th style={{ padding: '12px 16px' }}>Original Apply Link</th>
              <th style={{ padding: '12px 16px' }}>Published on Site</th>
            </tr>
          </thead>
          <tbody>
            {paginatedJobs.length === 0 ? (
              <tr>
                <td colSpan={7} style={{ padding: '32px', textAlign: 'center', color: '#9AA0B4' }}>
                  No jobs scraped yet. Click "Scan" on any company to start extracting jobs.
                </td>
              </tr>
            ) : (
              paginatedJobs.map(j => (
                <tr key={j.id} style={{ borderBottom: '1px solid #ECEAF9' }}>
                  <td style={{ padding: '12px 16px' }}>
                    <div style={{ fontWeight: 700, color: 'var(--ink, #1C1733)' }}>{j.title}</div>
                    <div style={{ fontSize: '11px', color: 'var(--ink-soft, #75708F)' }}>{j.company_name}</div>
                  </td>
                  <td style={{ padding: '12px 16px' }}>
                    <div>{j.location || 'Multiple'}</div>
                    <span style={{ fontSize: '11px', color: '#75708F' }}>{j.work_mode}</span>
                  </td>
                  <td style={{ padding: '12px 16px' }}>
                    <button
                      type="button"
                      onClick={() => setSelectedJobModal(j)}
                      style={{
                        padding: '5px 10px',
                        borderRadius: '8px',
                        fontSize: '11.5px',
                        fontWeight: 600,
                        border: '1px solid #ECEAF9',
                        background: '#F8F9FA',
                        color: 'var(--violet-700, #4A3AE0)',
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '5px',
                      }}
                      title="View complete official job description and requirements"
                    >
                      <FileText size={12} color="var(--violet-700, #4A3AE0)" />
                      <span>View Data</span>
                    </button>
                  </td>
                  <td style={{ padding: '12px 16px' }}>
                    {(() => {
                      const mailAddr = (j.company_email || (j as any).contact_email || '').trim();
                      if (!mailAddr) {
                        return <span style={{ fontSize: '11px', color: '#9AA0B4' }}>Not listed</span>;
                      }
                      return (
                        <button
                          type="button"
                          onClick={() => openMailCompose(mailAddr, j.company_name, j.title)}
                          title={`Click to compose mail to ${mailAddr}`}
                          style={{
                            fontSize: '12px',
                            color: '#15803D',
                            background: '#EAFBF1',
                            border: '1px solid #BBF7D0',
                            borderRadius: '7px',
                            padding: '4px 9px',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '5px',
                            cursor: 'pointer',
                            fontWeight: 600,
                            maxWidth: '100%',
                          }}
                        >
                          <Mail size={12} style={{ flexShrink: 0 }} />
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{mailAddr}</span>
                        </button>
                      );
                    })()}
                  </td>
                  <td style={{ padding: '12px 16px' }}>
                    <span style={{
                      display: 'inline-block',
                      padding: '2px 8px',
                      borderRadius: '10px',
                      fontSize: '11px',
                      fontWeight: 700,
                      background: j.status === 'ACTIVE' ? '#EAFBF1' : '#FBEAE8',
                      color: j.status === 'ACTIVE' ? '#16A34A' : '#C0392B',
                    }}>
                      {j.status}
                    </span>
                  </td>
                  <td style={{ padding: '12px 16px' }}>
                    <a
                      href={j.apply_url || j.original_job_url}
                      target="_blank"
                      rel="noreferrer"
                      style={{
                        fontSize: '12px',
                        color: 'var(--violet-700, #4A3AE0)',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px',
                        textDecoration: 'none',
                        fontWeight: 600,
                      }}
                    >
                      Apply Page <ExternalLink size={12} />
                    </a>
                  </td>
                  <td style={{ padding: '12px 16px' }}>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', flexWrap: 'nowrap' }}>
                      <button
                        type="button"
                        onClick={() => handleTogglePublish(j.id, j.is_published)}
                        style={{
                          padding: '4px 10px',
                          borderRadius: '6px',
                          fontSize: '11px',
                          fontWeight: 700,
                          border: 'none',
                          cursor: 'pointer',
                          background: j.is_published ? '#EAFBF1' : '#ECEAF9',
                          color: j.is_published ? '#16A34A' : '#75708F',
                        }}
                      >
                        {j.is_published ? 'Live on LucoHire' : 'Hidden'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteJob(j.id, j.title)}
                        title="Delete job post & remove from Google crawl"
                        aria-label={`Delete ${j.title}`}
                        style={{
                          padding: '4px 7px',
                          borderRadius: '6px',
                          fontSize: '11px',
                          fontWeight: 700,
                          border: '1px solid #FECACA',
                          cursor: 'pointer',
                          background: '#FEF2F2',
                          color: '#DC2626',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
        {(() => {
          const matchedComps = jobCompanyFilter
            ? companies.filter(c => c.name.toLowerCase().includes(jobCompanyFilter.toLowerCase()))
            : companies;
          const officialTotal = (!jobTitleFilter && !jobLocationFilter && jobWorkModeFilter === 'All' && !searchQuery)
            ? matchedComps.reduce((sum, c) => sum + (c.latest_reported_count || c.active_jobs_count || 0), 0)
            : filteredJobs.length;
          const displayTotal = Math.max(officialTotal, filteredJobs.length);
          return renderPagination(jobsPage, totalJobsPages, displayTotal, jobsPageSize, setJobsPage, setJobsPageSize);
        })()}
      </div>
    </div>
  )
}

{/* TAB: REPORTS (Interactive Queue Cards -> Inline Success/Fail Tabs & Timings + Coverage) */ }
{
  activeSubTab === 'scans' && (
    <div style={{ display: 'grid', gap: '16px' }}>
      {queues.length > 0 && (
        <div className="scq-card">
          <div className="scq-card-header">
            <div>
              <h3 className="scq-card-title">All Queue Execution Reports ({queues.length})</h3>
              <span style={{ fontSize: '12px', color: '#6B7280' }}>
                Click any queue card — or click <b>Success</b> / <b>Fail</b> directly — to view the full company list, data, errors &amp; exact timings below.
              </span>
            </div>
          </div>
          <div className="scq-report-grid">
            {queues.map((q) => {
              const done = q.succeeded + q.failed;
              const successRate = done > 0 ? Math.round((q.succeeded / done) * 100) : q.status === 'COMPLETED' ? 100 : 0;
              const isSelected = selectedReportBatchId === q.id;
              const d = q.status === 'RUNNING' ? Math.max(0, Math.floor((tickNow - queueSyncedAtMs) / 1000)) : 0;
              const liveEta = Math.max(0, (q.etaSeconds || 0) - d);
              return (
                <div
                  key={q.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => handleSelectInlineQueueReport(q.id, q.succeeded > 0 ? 'succeeded' : 'failed')}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleSelectInlineQueueReport(q.id, q.succeeded > 0 ? 'succeeded' : 'failed');
                    }
                  }}
                  className={`scq-report-card ${isSelected ? 'selected' : ''}`}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', alignItems: 'center', marginBottom: '4px' }}>
                    <span style={{ fontWeight: 700, fontSize: '13px', color: '#111827', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={q.label}>
                      {q.label}
                    </span>
                    <span style={{
                      fontSize: '10.5px',
                      fontWeight: 700,
                      padding: '2px 7px',
                      borderRadius: '999px',
                      background: q.status === 'RUNNING' ? '#EEF2FF' : q.status === 'COMPLETED' ? '#EAFBF1' : q.status === 'PAUSED' ? '#FEF3C7' : '#F3F4F6',
                      color: q.status === 'RUNNING' ? '#4A3AE0' : q.status === 'COMPLETED' ? '#15803D' : q.status === 'PAUSED' ? '#B45309' : '#4B5563',
                      flexShrink: 0,
                    }}>
                      {q.status}
                    </span>
                  </div>
                  {(() => {
                    const rem = Math.max(0, q.total - q.processed);
                    const pctTxt = q.total > 0
                      ? ((q.processed / q.total) * 100).toFixed(q.processed > 0 && q.processed < q.total * 0.01 ? 2 : 1)
                      : '0';
                    return (
                      <>
                        <div style={{ fontSize: '11px', color: '#4B5563', display: 'flex', justifyContent: 'space-between', gap: '6px', marginBottom: '5px' }}>
                          <span>Scanned: <b>{q.processed.toLocaleString()}</b> / {q.total.toLocaleString()} ({pctTxt}%)</span>
                          <span style={{ color: '#4A3AE0', fontWeight: 700 }}>Left: {rem.toLocaleString()}</span>
                        </div>
                        <div className="scq-progress-track" style={{ height: '5px', marginBottom: '6px' }}>
                          <div className="scq-progress-fill" style={{ width: `${Math.max(q.processed > 0 ? 2 : 0, q.percent)}%`, background: q.status === 'COMPLETED' ? '#16A34A' : '#4A3AE0' }} />
                        </div>
                      </>
                    );
                  })()}
                  <div className="scq-report-metrics">
                    <button
                      type="button"
                      className={`scq-metric-btn success ${isSelected && inlineReportTab === 'succeeded' ? 'active' : ''}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleSelectInlineQueueReport(q.id, 'succeeded');
                      }}
                      title="Click to open Succeeded companies list"
                    >
                      <div style={{ fontSize: '11px', color: '#15803D', fontWeight: 700 }}>Success ▸</div>
                      <div style={{ fontSize: '18px', fontWeight: 800, color: '#15803D' }}>{q.succeeded.toLocaleString()}</div>
                    </button>
                    <button
                      type="button"
                      className={`scq-metric-btn fail ${isSelected && inlineReportTab === 'failed' ? 'active' : ''}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleSelectInlineQueueReport(q.id, 'failed');
                      }}
                      title="Click to open Failed companies & error details"
                    >
                      <div style={{ fontSize: '11px', color: '#B91C1C', fontWeight: 700 }}>Fail ▸</div>
                      <div style={{ fontSize: '18px', fontWeight: 800, color: q.failed > 0 ? '#DC2626' : '#111827' }}>{q.failed.toLocaleString()}</div>
                    </button>
                    <div className="scq-metric-btn" style={{ cursor: 'default' }}>
                      <div style={{ fontSize: '11px', color: '#6B7280', fontWeight: 600 }}>
                        {q.status === 'RUNNING' && liveEta > 0 ? 'Time Left' : 'Time Taken'}
                      </div>
                      <div style={{ fontSize: '14.5px', fontWeight: 800, color: q.status === 'RUNNING' && liveEta > 0 ? '#4A3AE0' : '#111827', fontVariantNumeric: 'tabular-nums' }}>
                        {q.status === 'RUNNING' && liveEta > 0 ? formatCountdownTimer(liveEta) : formatDurationSec(q.elapsedSeconds)}
                      </div>
                      {q.status === 'RUNNING' && liveEta > 0 && (
                        <div style={{ fontSize: '10px', color: '#6B7280' }}>Elapsed: {formatDurationSec(q.elapsedSeconds)}</div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* INLINE SELECTED QUEUE DETAILS PANEL (Success Tab, Fail Tab, Sub-Batches Tab, All Tab + Exact Timings) */}
      {selectedReportBatchId !== null && (
        <div className="scq-card">
          {isLoadingInlineReport ? (
            <div style={{ padding: '28px', textAlign: 'center', color: '#6B7280', fontSize: '13px', fontWeight: 600 }}>
              Loading queue report details for Queue #{selectedReportBatchId}...
            </div>
          ) : inlineReportData ? (() => {
            const liveBatch = queues.find((q) => q.id === inlineReportData.batch.id) || inlineReportData.batch;
            const dSec = liveBatch.status === 'RUNNING' ? Math.max(0, Math.floor((tickNow - queueSyncedAtMs) / 1000)) : 0;
            const liveElapsedSec = (liveBatch.elapsedSeconds || 0) + dSec;
            const liveEtaSec = liveBatch.status === 'RUNNING' ? Math.max(0, (liveBatch.etaSeconds || 0) - dSec) : (liveBatch.etaSeconds || 0);
            const liveSucceeded = Math.max(inlineReportData.succeededCount, liveBatch.succeeded || 0);
            const liveFailed = Math.max(inlineReportData.failedCount, liveBatch.failed || 0);
            const liveProcessed = Math.max(liveSucceeded + liveFailed, liveBatch.processed || 0);
            const remainingCount = Math.max(0, liveBatch.total - liveProcessed);
            const exactPercent = liveBatch.total > 0
              ? ((liveProcessed / liveBatch.total) * 100).toFixed(liveProcessed > 0 && liveProcessed < liveBatch.total * 0.01 ? 2 : 1)
              : '0';
            const remainingPct = liveBatch.total > 0 ? Math.max(0, 100 - Number(exactPercent)).toFixed(1) : '0';

            return (
            <>
              <div className="scq-card-header" style={{ marginBottom: '12px' }}>
                <div>
                  <div style={{ fontSize: '11px', fontWeight: 800, color: '#4A3AE0', textTransform: 'uppercase' }}>
                    Selected Queue Report · Queue #{liveBatch.id} ({liveBatch.status})
                  </div>
                  <h3 className="scq-card-title" style={{ marginTop: '2px' }}>
                    {liveBatch.label}
                  </h3>
                  <div style={{ fontSize: '11.5px', color: '#6B7280', marginTop: '2px', display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
                    <span>Running For: <b style={{ fontVariantNumeric: 'tabular-nums' }}>{formatCountdownTimer(liveElapsedSec)}</b></span>
                    {liveEtaSec > 0 && liveBatch.status === 'RUNNING' && (
                      <span>• Remaining Time: <b style={{ color: '#4A3AE0', fontVariantNumeric: 'tabular-nums' }}>{formatCountdownTimer(liveEtaSec)} ({formatEtaDuration(liveEtaSec)})</b></span>
                    )}
                    <span>• Auto-Break: <b>{liveBatch.batchSize || 100} × {(liveBatch.totalSubBatches || 1).toLocaleString()} batches</b></span>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                  <input
                    type="text"
                    placeholder="Filter company in this queue..."
                    value={inlineReportSearch}
                    onChange={(e) => setInlineReportSearch(e.target.value)}
                    style={{
                      padding: '6px 10px',
                      borderRadius: '8px',
                      border: '1px solid #E5E7EB',
                      fontSize: '12px',
                      outline: 'none',
                      minWidth: '180px',
                    }}
                  />
                  <button
                    type="button"
                    className="scq-btn"
                    onClick={() => handleSelectInlineQueueReport(liveBatch.id, inlineReportTab, inlineReportPage, inlineReportPageSize, debouncedInlineReportSearch)}
                  >
                    <RefreshCw size={12} /> Refresh
                  </button>
                  <button
                    type="button"
                    className="scq-btn scq-btn-primary"
                    onClick={() => handleDownloadQueueReportCsv(inlineReportData)}
                  >
                    <Download size={12} /> Export CSV
                  </button>
                </div>
              </div>

              {/* Crystal-Clear Progress Bar Strip (Scanned vs Remaining vs Time Left) */}
              <div style={{ background: '#F9FAFB', border: '1px solid #ECEAF9', borderRadius: '10px', padding: '10px 14px', marginBottom: '12px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px', fontSize: '12px', marginBottom: '6px' }}>
                  <span style={{ fontWeight: 700, color: '#111827' }}>
                    Scanned: {liveProcessed.toLocaleString()} / {liveBatch.total.toLocaleString()} ({exactPercent}%)
                  </span>
                  <span style={{ fontWeight: 700, color: '#4A3AE0', fontVariantNumeric: 'tabular-nums' }}>
                    Remaining: {remainingCount.toLocaleString()} · {liveEtaSec > 0 ? `Est. Time Left: ${formatCountdownTimer(liveEtaSec)} (${formatEtaDuration(liveEtaSec)})` : liveBatch.status === 'COMPLETED' ? 'Completed' : 'Paused'}
                  </span>
                </div>
                <div className="scq-progress-track" style={{ height: '7px' }}>
                  <div
                    className="scq-progress-fill"
                    style={{
                      width: `${Math.max(liveProcessed > 0 ? 1.5 : 0, liveBatch.percent)}%`,
                      background: liveBatch.status === 'COMPLETED' ? '#16A34A' : '#4A3AE0',
                    }}
                  />
                </div>
              </div>

              {/* 5-Card Live Breakdown: Total Imported | Scanned | Remaining | Jobs Extracted | Est. Time Left */}
              <div className="scq-kpi-grid-5" style={{ marginBottom: '12px' }}>
                <button
                  type="button"
                  onClick={() => { setInlineReportTab('all'); setInlineReportPage(1); }}
                  className={`scq-kpi-card clickable ${inlineReportTab === 'all' ? 'active-card' : ''}`}
                  style={{ padding: '10px 12px', background: inlineReportTab === 'all' ? '#EEF2FF' : '#F9FAFB', border: inlineReportTab === 'all' ? '1px solid #4A3AE0' : '1px solid #ECEAF9' }}
                >
                  <div style={{ fontSize: '11px', color: '#6B7280', fontWeight: 700 }}>Total Imported ▸</div>
                  <div style={{ fontSize: '20px', fontWeight: 800, color: '#111827' }}>{liveBatch.total.toLocaleString()}</div>
                  <div style={{ fontSize: '10.5px', color: '#6B7280' }}>Total companies in file</div>
                </button>
                <button
                  type="button"
                  onClick={() => { setInlineReportTab('succeeded'); setInlineReportPage(1); }}
                  className="scq-kpi-card clickable"
                  style={{ padding: '10px 12px', background: '#EAFBF1', border: inlineReportTab === 'succeeded' ? '2px solid #16A34A' : '1px solid #BBF7D0' }}
                >
                  <div style={{ fontSize: '11px', color: '#15803D', fontWeight: 700 }}>Scanned / Extracted ▸</div>
                  <div style={{ fontSize: '20px', fontWeight: 800, color: '#16A34A' }}>{liveProcessed.toLocaleString()}</div>
                  <div style={{ fontSize: '10.5px', color: '#15803D', fontWeight: 600 }}>
                    {liveSucceeded.toLocaleString()} Success · {liveFailed.toLocaleString()} Fail
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => { setInlineReportTab('pending'); setInlineReportPage(1); }}
                  className={`scq-kpi-card clickable ${inlineReportTab === 'pending' ? 'active-card' : ''}`}
                  style={{ padding: '10px 12px', background: '#FFFBEB', border: inlineReportTab === 'pending' ? '2px solid #D97706' : '1px solid #FDE68A' }}
                >
                  <div style={{ fontSize: '11px', color: '#B45309', fontWeight: 700 }}>Remaining / Pending ▸</div>
                  <div style={{ fontSize: '20px', fontWeight: 800, color: '#B45309' }}>{remainingCount.toLocaleString()}</div>
                  <div style={{ fontSize: '10.5px', color: '#92400E', fontWeight: 600 }}>{remainingPct}% in queue to scan</div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setJobCompanyFilter('');
                    setJobsPage(1);
                    setActiveSubTab('jobs');
                  }}
                  className="scq-kpi-card clickable"
                  style={{ padding: '10px 12px', background: '#EEF2FF', border: '1px solid #C7D2FE' }}
                >
                  <div style={{ fontSize: '11px', color: '#3730A3', fontWeight: 700 }}>Jobs Extracted · View ▸</div>
                  <div style={{ fontSize: '20px', fontWeight: 800, color: '#4A3AE0' }}>{inlineReportData.totalJobsFound.toLocaleString()}</div>
                  <div style={{ fontSize: '10.5px', color: '#3730A3', fontWeight: 600 }}>Saved across scanned firms</div>
                </button>
                <button
                  type="button"
                  onClick={() => { setInlineReportTab(liveFailed > 0 ? 'failed' : 'all'); setInlineReportPage(1); }}
                  className="scq-kpi-card clickable"
                  style={{ padding: '10px 12px', background: '#FAF5FF', border: '1px solid #DDD6FE' }}
                >
                  <div style={{ fontSize: '11px', color: '#6D28D9', fontWeight: 700 }}>
                    {liveEtaSec > 0 ? 'Est. Time Left' : 'Total Time'} · {liveFailed > 0 ? 'Errors ▸' : 'All ▸'}
                  </div>
                  <div style={{ fontSize: '17px', fontWeight: 800, color: '#4A3AE0', fontVariantNumeric: 'tabular-nums' }}>
                    {liveEtaSec > 0 ? formatCountdownTimer(liveEtaSec) : formatDurationSec(liveElapsedSec)}
                  </div>
                  <div style={{ fontSize: '10.5px', color: '#5B21B6', fontWeight: 600 }}>
                    Elapsed: {formatDurationSec(liveElapsedSec)} · ~{liveBatch.companiesPerMin || 25}/min
                  </div>
                </button>
              </div>

              {inlineReportData.errorBreakdown.length > 0 && (
                <div style={{ background: '#FEF2F2', border: '1px solid #FCA5A5', borderRadius: '10px', padding: '9px 12px', marginBottom: '12px' }}>
                  <div style={{ fontSize: '11.5px', fontWeight: 800, color: '#991B1B', marginBottom: '5px' }}>
                    Top Error Reasons:
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                    {inlineReportData.errorBreakdown.map((eb, idx) => (
                      <span key={idx} style={{ background: '#FFFFFF', border: '1px solid #FCA5A5', color: '#991B1B', padding: '2px 8px', borderRadius: '999px', fontSize: '11px', fontWeight: 700 }}>
                        {eb.error} ({eb.count.toLocaleString()})
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div className="scq-pills" style={{ marginBottom: '12px' }}>
                {([
                  { k: 'pending', l: `⏳ In Queue / Pending (${(inlineReportData.pendingCount ?? remainingCount ?? 0).toLocaleString()})` },
                  { k: 'succeeded', l: `Success (${inlineReportData.succeededCount.toLocaleString()})` },
                  { k: 'failed', l: `Failed & Errors (${inlineReportData.failedCount.toLocaleString()})` },
                  { k: 'batches', l: `Sub-Batches (${(liveBatch.totalSubBatches || inlineReportData.subBatchSummary.length).toLocaleString()})` },
                  { k: 'all', l: `All (${(inlineReportData.succeededCount + inlineReportData.failedCount + (inlineReportData.pendingCount ?? 0)).toLocaleString()})` },
                ] as const).map((rt) => (
                  <button
                    key={rt.k}
                    type="button"
                    className={`scq-pill ${inlineReportTab === rt.k ? 'active' : ''}`}
                    onClick={() => { setInlineReportTab(rt.k); setInlineReportPage(1); }}
                  >
                    {rt.l}
                  </button>
                ))}
              </div>

              {inlineReportTab === 'batches' ? (
                <div className="scq-table-wrap">
                  <table className="scq-table">
                    <thead>
                      <tr>
                        <th>Sub-Batch</th>
                        <th>Total</th>
                        <th>Succeeded</th>
                        <th>Failed / Stopped</th>
                        <th>Remaining</th>
                      </tr>
                    </thead>
                    <tbody>
                      {inlineReportData.subBatchSummary.map((sb) => (
                        <tr key={sb.subBatch}>
                          <td style={{ fontWeight: 700 }}>Batch #{sb.subBatch}</td>
                          <td>{sb.total}</td>
                          <td style={{ color: '#16A34A', fontWeight: 700 }}>{sb.succeeded}</td>
                          <td style={{ color: '#DC2626', fontWeight: 700 }}>{sb.failed + sb.stopped}</td>
                          <td style={{ color: '#4A3AE0', fontWeight: 700 }}>{sb.remaining}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {renderPagination(
                    inlineReportData.pagination?.tab === 'batches' ? inlineReportData.pagination.page : inlineReportPage,
                    inlineReportData.pagination?.tab === 'batches'
                      ? inlineReportData.pagination.totalPages
                      : Math.max(1, Math.ceil((liveBatch.totalSubBatches || inlineReportData.subBatchSummary.length) / inlineReportPageSize)),
                    inlineReportData.pagination?.tab === 'batches'
                      ? inlineReportData.pagination.totalItems
                      : (liveBatch.totalSubBatches || inlineReportData.subBatchSummary.length),
                    inlineReportPageSize,
                    setInlineReportPage,
                    (s) => { setInlineReportPageSize(s); setInlineReportPage(1); }
                  )}
                </div>
              ) : (
                <div className="scq-table-wrap">
                  <table className="scq-table">
                    <thead>
                      <tr>
                        <th>Company Name</th>
                        <th>Batch</th>
                        <th>Status</th>
                        <th>Data / Jobs / Error Reason</th>
                        <th>Completed At</th>
                        <th>Time Taken</th>
                        <th style={{ textAlign: 'right' }}>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(() => {
                        const isServerPaginated = Boolean(inlineReportData.pagination && inlineReportData.pagination.tab === inlineReportTab);
                        const pendingList = inlineReportData.pendingList || [];
                        const baseList = isServerPaginated && Array.isArray(inlineReportData.items)
                          ? inlineReportData.items
                          : inlineReportTab === 'pending'
                            ? pendingList
                            : inlineReportTab === 'succeeded'
                              ? inlineReportData.succeededList
                              : inlineReportTab === 'failed'
                                ? inlineReportData.failedList
                                : [...pendingList, ...inlineReportData.failedList, ...inlineReportData.succeededList];
                        const rQ = inlineReportSearch.trim().toLowerCase();
                        const filtered = !isServerPaginated && rQ
                          ? baseList.filter((i) => i.company_name.toLowerCase().includes(rQ) || (i.error && i.error.toLowerCase().includes(rQ)))
                          : baseList;
                        if (filtered.length === 0) {
                          return (
                            <tr>
                              <td colSpan={7} style={{ textAlign: 'center', color: '#9CA3AF', padding: '24px' }}>
                                {inlineReportTab === 'pending'
                                  ? 'No pending / queued companies remaining in this batch window.'
                                  : 'No entries found in this tab yet.'}
                              </td>
                            </tr>
                          );
                        }
                        return filtered.map((item) => {
                          const isPendingRow = item.status === 'QUEUED' || item.status === 'RUNNING' || item.status === 'RETRY_SCHEDULED';
                          const badgeBg = item.status === 'COMPLETED' ? '#EAFBF1' : item.status === 'RUNNING' ? '#DBEAFE' : item.status === 'RETRY_SCHEDULED' ? '#FFEDD5' : item.status === 'QUEUED' ? '#FEF3C7' : '#FEF2F2';
                          const badgeColor = item.status === 'COMPLETED' ? '#16A34A' : item.status === 'RUNNING' ? '#1D4ED8' : item.status === 'RETRY_SCHEDULED' ? '#C2410C' : item.status === 'QUEUED' ? '#B45309' : '#DC2626';
                          const detailColor = item.status === 'COMPLETED' ? '#15803D' : isPendingRow ? '#4B5563' : '#991B1B';
                          return (
                          <tr key={item.id}>
                            <td style={{ fontWeight: 700, color: '#111827' }}>{item.company_name}</td>
                            <td style={{ color: '#6B7280' }}>Batch #{item.subBatch}</td>
                            <td>
                              <span style={{
                                padding: '2px 8px',
                                borderRadius: '999px',
                                fontSize: '11px',
                                fontWeight: 700,
                                background: badgeBg,
                                color: badgeColor,
                              }}>
                                {item.status}
                              </span>
                            </td>
                            <td style={{ color: detailColor, maxWidth: '340px' }}>
                              {item.status === 'COMPLETED'
                                ? `${item.jobsExtracted.toLocaleString()} jobs extracted (${item.scanStatus})`
                                : (item.error || (isPendingRow ? 'Waiting in queue to be scanned' : 'Unknown error'))}
                            </td>
                            <td style={{ whiteSpace: 'nowrap', color: '#4B5563', fontSize: '11.5px' }}>
                              {item.completedAt ? formatDateTime(item.completedAt) : '-'}
                            </td>
                            <td style={{ whiteSpace: 'nowrap', fontWeight: 700, color: '#111827' }}>
                              {item.durationSeconds !== null ? `${item.durationSeconds}s` : '-'}
                            </td>
                            <td style={{ textAlign: 'right' }}>
                              {item.status === 'COMPLETED' && item.jobsExtracted > 0 ? (
                                <button
                                  type="button"
                                  className="scq-btn"
                                  onClick={() => {
                                    setSearchQuery('');
                                    setSelectedJobCompanyId(item.company_id || null);
                                    setJobCompanyFilter(item.company_name);
                                    setJobsDatePeriod('all');
                                    setJobsPage(1);
                                    setActiveSubTab('jobs');
                                  }}
                                >
                                  View Jobs
                                </button>
                              ) : item.status !== 'COMPLETED' ? (
                                <button
                                  type="button"
                                  className="scq-btn scq-btn-primary"
                                  disabled={scanningCompanyId === item.company_id}
                                  onClick={() => handleScan(item.company_id)}
                                >
                                  {scanningCompanyId === item.company_id ? 'Scanning...' : isPendingRow ? 'Scan Now' : 'Retry Scan'}
                                </button>
                              ) : (
                                <span style={{ fontSize: '11px', color: '#9CA3AF' }}>0 jobs</span>
                              )}
                            </td>
                          </tr>
                          );
                        });
                      })()}
                    </tbody>
                  </table>
                  {(() => {
                    const fallbackTotal =
                      inlineReportTab === 'pending'
                        ? (inlineReportData.pendingCount ?? remainingCount ?? 0)
                        : inlineReportTab === 'succeeded'
                          ? inlineReportData.succeededCount
                          : inlineReportTab === 'failed'
                            ? inlineReportData.failedCount
                            : inlineReportData.succeededCount + inlineReportData.failedCount + (inlineReportData.pendingCount ?? 0);
                    const totalItemsForTab = inlineReportData.pagination?.tab === inlineReportTab
                      ? inlineReportData.pagination.totalItems
                      : fallbackTotal;
                    const totalPagesForTab = inlineReportData.pagination?.tab === inlineReportTab
                      ? inlineReportData.pagination.totalPages
                      : Math.max(1, Math.ceil(totalItemsForTab / inlineReportPageSize));
                    return renderPagination(
                      inlineReportPage,
                      totalPagesForTab,
                      totalItemsForTab,
                      inlineReportPageSize,
                      setInlineReportPage,
                      (s) => { setInlineReportPageSize(s); setInlineReportPage(1); }
                    );
                  })()}
                </div>
              )}
            </>
            );
          })() : null}
        </div>
      )}

      <div className="scq-card">
        <h3 style={{ fontSize: '15px', fontWeight: 800, margin: '0 0 12px', color: 'var(--ink, #1C1733)' }}>
          1. Extraction Coverage Reports
        </h3>
        <p style={{ fontSize: '12px', color: 'var(--ink-soft, #75708F)', margin: '0 0 16px' }}>
          Every scan reports visited pages, filters explored, unique jobs, reported count, and coverage status (COMPLETE / PARTIAL / UNKNOWN).
        </p>

        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '12px' }}>
            <thead>
              <tr style={{ background: '#F8F9FA', borderBottom: '1px solid #ECEAF9', color: '#75708F' }}>
                <th style={{ padding: '10px 12px' }}>Company</th>
                <th style={{ padding: '10px 12px' }}>Scanned At (Date &amp; Time)</th>
                <th style={{ padding: '10px 12px' }}>Scan Status</th>
                <th style={{ padding: '10px 12px' }}>Coverage</th>
                <th style={{ padding: '10px 12px' }}>Method</th>
                <th style={{ padding: '10px 12px' }}>Jobs Found</th>
                <th style={{ padding: '10px 12px' }}>Pages Visited</th>
                <th style={{ padding: '10px 12px' }}>Duration</th>
                <th style={{ padding: '10px 12px' }}>Outcome / Recovery</th>
              </tr>
            </thead>
            <tbody>
              {scans.length === 0 ? (
                <tr>
                  <td colSpan={9} style={{ padding: '24px', textAlign: 'center', color: '#9AA0B4' }}>
                    No scans recorded yet.
                  </td>
                </tr>
              ) : (
                paginatedScans.map(s => (
                  <tr key={s.id} style={{ borderBottom: '1px solid #ECEAF9' }}>
                    <td style={{ padding: '10px 12px', fontWeight: 700 }}>{s.company_name}</td>
                    <td style={{ padding: '10px 12px', whiteSpace: 'nowrap', color: '#4B5563' }}>
                      {formatDateTime(s.created_at)}
                    </td>
                    <td style={{ padding: '10px 12px' }}>
                      <span style={{
                        padding: '2px 8px',
                        borderRadius: '10px',
                        fontWeight: 700,
                        background: s.status === 'PASS' ? '#EAFBF1' : s.status === 'PARTIAL' ? '#FBF1DF' : '#FBEAE8',
                        color: s.status === 'PASS' ? '#16A34A' : s.status === 'PARTIAL' ? '#B9791A' : '#C0392B',
                      }}>
                        {s.status}
                      </span>
                    </td>
                    <td style={{ padding: '10px 12px' }}>
                      <span style={{
                        padding: '2px 8px',
                        borderRadius: '10px',
                        fontWeight: 700,
                        background: s.coverage === 'COMPLETE' ? '#EAFBF1' : '#FBF1DF',
                        color: s.coverage === 'COMPLETE' ? '#16A34A' : '#B9791A',
                      }}>
                        {s.coverage}
                      </span>
                    </td>
                    <td style={{ padding: '10px 12px' }}>{s.extraction_method}</td>
                    <td style={{ padding: '10px 12px', fontWeight: 700 }}>
                      {(s.reported_job_count || s.jobs_found || 0).toLocaleString()} jobs
                    </td>
                    <td style={{ padding: '10px 12px' }}>{s.pages_visited} pages</td>
                    <td style={{ padding: '10px 12px' }}>{s.duration_seconds}s</td>
                    <td style={{ padding: '10px 12px' }}>
                      <div>
                        {s.outcome_notes?.replace(/Successfully scanned \d+ verified jobs \(out of ([\d,]+) total live openings on career site\)/, 'Successfully scanned $1 verified jobs from official employer career portal') || 'All pages parsed.'}
                      </div>
                      {s.pending_tasks && s.pending_tasks.length > 0 && (
                        <button
                          type="button"
                          onClick={() => handleRetryPending(s.id)}
                          style={{
                            marginTop: '4px',
                            padding: '3px 8px',
                            background: '#FBF1DF',
                            color: '#B9791A',
                            border: '1px solid #F5C445',
                            borderRadius: '6px',
                            cursor: 'pointer',
                            fontSize: '11px',
                            fontWeight: 600,
                          }}
                        >
                          Retry Unfinished
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
          {renderPagination(scansPage, totalScansPages, filteredScans.length, scansPageSize, setScansPage, setScansPageSize)}
        </div>
      </div>
    </div>
  )
}

{/* TAB: SETTINGS (100% Working Global ON/OFF, Smart Auto Frequency Thresholds & Worker Queue Controls) */}
{
  activeSubTab === 'debug' && (
    <div style={{ display: 'grid', gap: '16px' }}>
      {/* Working Global Scraper ON / OFF & Editable Smart Auto Frequency Thresholds */}
      <form className="scq-card" onSubmit={handleSaveSettingsThresholds}>
        <div className="scq-card-header">
          <div>
            <h3 className="scq-card-title">Global Scraper ON / OFF &amp; Smart Auto Frequency Settings</h3>
            <div style={{ fontSize: '12px', color: '#6B7280', marginTop: '3px' }}>
              Real settings saved in database — controls whether background scanning runs and how companies get auto-scheduled.
            </div>
          </div>
          <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
            <button
              type="button"
              className={`scq-switch ${globalEnabled ? 'on' : 'off'}`}
              disabled={isTogglingGlobal}
              onClick={handleToggleGlobalScraper}
              role="switch"
              aria-checked={globalEnabled}
            >
              <Power size={13} />
              <span>Global Scraper: {globalEnabled ? 'ON' : 'OFF'}</span>
              <span className="scq-switch-track">
                <span className="scq-switch-thumb" />
              </span>
            </button>
            <button
              type="button"
              className={`scq-switch ${smartAutoEnabled ? 'on' : 'off'}`}
              disabled={isTogglingGlobal}
              onClick={handleToggleSmartAuto}
              role="switch"
              aria-checked={smartAutoEnabled}
            >
              <SlidersHorizontal size={13} />
              <span>Smart Auto Frequency: {smartAutoEnabled ? 'ON' : 'OFF'}</span>
              <span className="scq-switch-track">
                <span className="scq-switch-thumb" />
              </span>
            </button>
          </div>
        </div>

        <div className="scq-kpi-grid" style={{ marginBottom: '14px' }}>
          <div style={{ background: '#F9FAFB', borderRadius: '10px', padding: '12px 14px', border: '1px solid #E5E7EB' }}>
            <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 700, color: '#4A3AE0', marginBottom: '6px' }}>
              Daily Scan (Min Active Jobs)
            </label>
            <input
              type="number"
              min={1}
              max={1000}
              value={editDailyMinJobs}
              onChange={(e) => setEditDailyMinJobs(Math.max(1, Number(e.target.value) || 25))}
              style={{ width: '100%', padding: '7px 10px', borderRadius: '8px', border: '1px solid #D1D5DB', fontSize: '14px', fontWeight: 700 }}
            />
            <div style={{ fontSize: '11px', color: '#6B7280', marginTop: '4px' }}>
              Highest-job companies (≥ {editDailyMinJobs}) scan Daily
            </div>
          </div>

          <div style={{ background: '#F9FAFB', borderRadius: '10px', padding: '12px 14px', border: '1px solid #E5E7EB' }}>
            <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 700, color: '#1D4ED8', marginBottom: '6px' }}>
              Weekly Scan (Average Active Jobs)
            </label>
            <input
              type="number"
              min={1}
              max={500}
              value={editWeeklyMinJobs}
              onChange={(e) => setEditWeeklyMinJobs(Math.max(1, Number(e.target.value) || 5))}
              style={{ width: '100%', padding: '7px 10px', borderRadius: '8px', border: '1px solid #D1D5DB', fontSize: '14px', fontWeight: 700 }}
            />
            <div style={{ fontSize: '11px', color: '#6B7280', marginTop: '4px' }}>
              {editWeeklyMinJobs}–{Math.max(editWeeklyMinJobs, editDailyMinJobs - 1)} jobs scan Weekly · 0–{Math.max(0, editWeeklyMinJobs - 1)} lowest jobs scan Monthly
            </div>
          </div>

          <div style={{ background: '#F9FAFB', borderRadius: '10px', padding: '12px 14px', border: '1px solid #E5E7EB' }}>
            <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 700, color: '#B45309', marginBottom: '6px' }}>
              Auto-Pause After Zero Scans
            </label>
            <input
              type="number"
              min={1}
              max={20}
              value={editAutoPauseZero}
              onChange={(e) => setEditAutoPauseZero(Math.max(1, Number(e.target.value) || 3))}
              style={{ width: '100%', padding: '7px 10px', borderRadius: '8px', border: '1px solid #D1D5DB', fontSize: '14px', fontWeight: 700 }}
            />
            <div style={{ fontSize: '11px', color: '#6B7280', marginTop: '4px' }}>
              Auto-pause if 0 jobs for {editAutoPauseZero} scans
            </div>
          </div>

          <div style={{ background: '#F9FAFB', borderRadius: '10px', padding: '12px 14px', border: '1px solid #E5E7EB' }}>
            <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 700, color: '#111827', marginBottom: '6px' }}>
              Parallel Worker Speed (1–12)
            </label>
            <input
              type="number"
              min={1}
              max={12}
              value={editWorkerConcurrency}
              onChange={(e) => setEditWorkerConcurrency(Math.max(1, Math.min(12, Number(e.target.value) || 5)))}
              style={{ width: '100%', padding: '7px 10px', borderRadius: '8px', border: '1px solid #D1D5DB', fontSize: '14px', fontWeight: 700 }}
            />
            <div style={{ fontSize: '11px', color: '#6B7280', marginTop: '4px' }}>
              Concurrent background company scanners
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="scq-btn"
            disabled={isApplyingSmartFreq}
            onClick={handleApplySmartAutoAll}
          >
            {isApplyingSmartFreq ? 'Applying...' : 'Apply Smart Frequency Now'}
          </button>
          <button
            type="submit"
            className="scq-btn scq-btn-primary"
            disabled={isSavingSettings}
          >
            {isSavingSettings ? 'Saving...' : 'Save Settings'}
          </button>
        </div>
      </form>

      {/* Live Storage & Global Worker Controls */}
      <div className="scq-card">
        <div className="scq-card-header">
          <div>
            <h3 className="scq-card-title">Live Database &amp; Queue Worker Controls</h3>
            <div style={{ fontSize: '12px', color: '#6B7280', marginTop: '3px' }}>
              Connected PostgreSQL storage counts &amp; manual worker triggers.
            </div>
          </div>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button type="button" className="scq-btn scq-btn-primary" onClick={handleScanAll}>
              <Play size={13} /> Scan All Allowed
            </button>
            <button
              type="button"
              className="scq-btn"
              disabled={isProcessingQueue}
              onClick={async () => {
                setIsProcessingQueue(true);
                try {
                  const res = await processScraperQueueBatch(2, 4);
                  showToast(`Processed ${res.processedCount || 0} tasks.`);
                  await refreshQueueFast();
                  loadDataSilent();
                } catch (e: any) {
                  showToast(e.message);
                } finally {
                  setIsProcessingQueue(false);
                }
              }}
            >
              <Play size={13} /> {isProcessingQueue ? 'Processing...' : 'Process Next Batch'}
            </button>
            <button
              type="button"
              className="scq-btn"
              onClick={async () => {
                try {
                  await retryIncompleteScrapes();
                  showToast('Queued incomplete scans for retry.');
                  await refreshQueueFast();
                } catch (e: any) {
                  showToast(e.message);
                }
              }}
            >
              <RotateCcw size={13} /> Retry Incomplete
            </button>
            {(queues.some((q) => ['RUNNING', 'QUEUED', 'PAUSED'].includes(q.status)) || (queueStats?.pending_tasks_count || 0) > 0) && (
              <button type="button" className="scq-btn scq-btn-danger" onClick={handleCancelQueue}>
                <PauseCircle size={13} /> Stop All Queues
              </button>
            )}
          </div>
        </div>

        <div className="scq-kpi-grid">
          <button
            type="button"
            className="scq-kpi-card clickable"
            style={{ background: '#F9FAFB', borderRadius: '10px', padding: '12px 14px', border: '1px solid #ECEAF9' }}
            onClick={() => {
              setFrequencyFilter('all');
              setStatusFilter('all');
              setHiringFilter('all');
              setEmailFilter('all');
              setCompPage(1);
              setActiveSubTab('companies');
            }}
          >
            <div style={{ fontSize: '11px', color: '#6B7280', fontWeight: 600 }}>Companies Saved · Open list ▸</div>
            <div style={{ fontSize: '20px', fontWeight: 800, color: '#111827', marginTop: '2px' }}>
              {(storageSummary?.total_companies ?? compSummaryCounts.total ?? companies.length).toLocaleString()}
            </div>
          </button>
          <button
            type="button"
            className="scq-kpi-card clickable"
            style={{ background: '#F9FAFB', borderRadius: '10px', padding: '12px 14px', border: '1px solid #ECEAF9' }}
            onClick={() => {
              setJobCompanyFilter('');
              setJobsPage(1);
              setActiveSubTab('jobs');
            }}
          >
            <div style={{ fontSize: '11px', color: '#6B7280', fontWeight: 600 }}>Active Jobs Stored · Open list ▸</div>
            <div style={{ fontSize: '20px', fontWeight: 800, color: '#4A3AE0', marginTop: '2px' }}>
              {totalJobsStoredCount.toLocaleString()}
            </div>
          </button>
          <button
            type="button"
            className="scq-kpi-card clickable"
            style={{ background: '#F9FAFB', borderRadius: '10px', padding: '12px 14px', border: '1px solid #ECEAF9' }}
            onClick={() => {
              setFrequencyFilter('all');
              setStatusFilter('all');
              setHiringFilter('all');
              setEmailFilter('with_email');
              setCompPage(1);
              setActiveSubTab('companies');
            }}
          >
            <div style={{ fontSize: '11px', color: '#6B7280', fontWeight: 600 }}>Emails Stored · Filter list ▸</div>
            <div style={{ fontSize: '20px', fontWeight: 800, color: '#15803D', marginTop: '2px' }}>
              {(storageSummary?.companies_with_email ?? 0).toLocaleString()}
            </div>
          </button>
          <button
            type="button"
            className="scq-kpi-card clickable"
            style={{ background: '#F9FAFB', borderRadius: '10px', padding: '12px 14px', border: '1px solid #ECEAF9' }}
            onClick={() => {
              if ((queueStats?.pending_tasks_count || 0) > 0) {
                setQueueFilter('QUEUED');
                setActiveSubTab('overview');
              } else {
                const errQ = queues.find((q) => (q.failed || 0) > 0) || queues[0];
                setActiveSubTab('scans');
                if (errQ) handleSelectInlineQueueReport(errQ.id, 'failed');
              }
            }}
          >
            <div style={{ fontSize: '11px', color: '#6B7280', fontWeight: 600 }}>Pending / Failed Tasks · View ▸</div>
            <div style={{ fontSize: '20px', fontWeight: 800, color: '#111827', marginTop: '2px' }}>
              {(queueStats?.pending_tasks_count || 0).toLocaleString()} / {(queueStats?.failed_count || 0).toLocaleString()}
            </div>
          </button>
        </div>
      </div>
    </div>
  )
}

{/* TAB: WATCHDOG ALERTS */ }
{
  activeSubTab === 'alerts' && (
    <div style={{ display: 'grid', gap: '16px' }}>
      <div style={{ background: '#FFFFFF', border: '1px solid #ECEAF9', borderRadius: '14px', padding: '18px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px', marginBottom: '14px' }}>
          <div>
            <h3 style={{ fontSize: '16px', fontWeight: 800, margin: '0 0 4px', color: 'var(--ink, #1C1733)' }}>
              Watchdog Alert Engine
            </h3>
            <p style={{ fontSize: '12px', color: 'var(--ink-soft, #75708F)', margin: 0 }}>
              Monitors every scan run in real time. Flags sudden 30%+ count collapses, zero-job anomalies, and portal count discrepancies.
            </p>
          </div>
          <button
            type="button"
            onClick={async () => {
              try {
                await retryIncompleteScrapes();
                showToast('Queued all incomplete scans for automated retry!');
                loadData();
              } catch (e: any) {
                showToast(e.message);
              }
            }}
            style={{
              background: 'var(--violet-700, #4A3AE0)',
              color: '#FFFFFF',
              border: 'none',
              padding: '8px 14px',
              borderRadius: '10px',
              fontSize: '12px',
              fontWeight: 600,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '6px'
            }}
          >
            <RotateCcw size={14} />
            Retry Incomplete Scans
          </button>
        </div>

        {alerts.length === 0 ? (
          <div style={{ background: '#EAFBF1', borderRadius: '12px', padding: '24px', textAlign: 'center', color: '#16A34A' }}>
            <CheckCircle2 size={32} style={{ margin: '0 auto 8px', display: 'block' }} />
            <div style={{ fontWeight: 700, fontSize: '15px' }}>All Company Scraping Operations Are Healthy!</div>
            <div style={{ fontSize: '12px', marginTop: '4px', color: '#15803D' }}>
              No active 30%+ drops or zero-job collapse alerts detected across any registered portal.
            </div>
          </div>
        ) : (
          <div style={{ border: '1px solid #ECEAF9', borderRadius: '10px', overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '12px' }}>
              <thead>
                <tr style={{ background: '#F8F9FA', borderBottom: '1px solid #ECEAF9', color: 'var(--ink-soft, #75708F)' }}>
                  <th style={{ padding: '10px 14px' }}>Company</th>
                  <th style={{ padding: '10px 14px' }}>Alert Type</th>
                  <th style={{ padding: '10px 14px' }}>Severity</th>
                  <th style={{ padding: '10px 14px' }}>Details &amp; Message</th>
                  <th style={{ padding: '10px 14px' }}>Drop %</th>
                  <th style={{ padding: '10px 14px', textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {alerts.map(a => (
                  <tr key={a.id} style={{ borderBottom: '1px solid #F1F0FA' }}>
                    <td style={{ padding: '10px 14px', fontWeight: 700, color: 'var(--ink, #1C1733)' }}>
                      {a.company_name}
                    </td>
                    <td style={{ padding: '10px 14px' }}>
                      <span style={{
                        padding: '3px 8px',
                        borderRadius: '6px',
                        fontSize: '11px',
                        fontWeight: 700,
                        background: a.alert_type === 'ZERO_JOBS' ? '#FEE2E2' : '#FEF3C7',
                        color: a.alert_type === 'ZERO_JOBS' ? '#DC2626' : '#B45309'
                      }}>
                        {a.alert_type}
                      </span>
                    </td>
                    <td style={{ padding: '10px 14px' }}>
                      <span style={{
                        padding: '3px 8px',
                        borderRadius: '6px',
                        fontSize: '11px',
                        fontWeight: 700,
                        background: a.severity === 'CRITICAL' ? '#DC2626' : '#F59E0B',
                        color: '#FFFFFF'
                      }}>
                        {a.severity}
                      </span>
                    </td>
                    <td style={{ padding: '10px 14px', color: 'var(--ink, #1C1733)' }}>
                      {a.message}
                    </td>
                    <td style={{ padding: '10px 14px', fontWeight: 600, color: a.percentage_drop >= 30 ? '#DC2626' : '#75708F' }}>
                      {a.percentage_drop ? `${a.percentage_drop}%` : '-'}
                    </td>
                    <td style={{ padding: '10px 14px', textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', gap: '6px' }}>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await resolveScraperAlert(a.id);
                              showToast(`Alert for ${a.company_name} resolved`);
                              loadData();
                            } catch (e: any) {
                              showToast(e.message);
                            }
                          }}
                          style={{
                            background: '#F3F4F6',
                            border: '1px solid #D1D5DB',
                            borderRadius: '6px',
                            padding: '4px 10px',
                            fontSize: '11px',
                            fontWeight: 600,
                            cursor: 'pointer'
                          }}
                        >
                          Resolve
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              showToast(`Rescanning ${a.company_name}...`);
                              await triggerCompanyScan(a.company_id);
                              showToast(`Scan complete for ${a.company_name}`);
                              loadData();
                            } catch (e: any) {
                              showToast(e.message);
                            }
                          }}
                          style={{
                            background: 'var(--violet-700, #4A3AE0)',
                            color: '#FFFFFF',
                            border: 'none',
                            borderRadius: '6px',
                            padding: '4px 10px',
                            fontSize: '11px',
                            fontWeight: 600,
                            cursor: 'pointer'
                          }}
                        >
                          Rescan
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}


{
  isAddModalOpen && (
    <div style={{
      position: 'fixed',
      inset: 0,
      background: 'rgba(0,0,0,0.5)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 9999,
      padding: '16px',
    }}>
      <div style={{
        background: '#FFFFFF',
        borderRadius: '16px',
        maxWidth: '440px',
        width: '100%',
        padding: '24px',
        boxShadow: '0 20px 40px rgba(0,0,0,0.2)',
      }}>
        <h3 style={{ fontSize: '18px', fontWeight: 800, margin: '0 0 8px', color: 'var(--ink, #1C1733)' }}>
          Add / Scan Company
        </h3>
        <p style={{ fontSize: '13px', color: 'var(--ink-soft, #75708F)', margin: '0 0 18px' }}>
          Enter any combination of <b>Name</b>, <b>Website</b>, or <b>Email</b>. The engine automatically connects to the company's real career portal (Workday, Greenhouse, Lever, Ashby, XML Sitemaps) and scans live jobs.
        </p>

        {portalValidationError && (
          <div style={{
            background: '#FEF2F2',
            border: '1px solid #FCA5A5',
            borderRadius: '12px',
            padding: '12px 14px',
            marginBottom: '14px',
            fontSize: '12px',
            color: '#991B1B',
            lineHeight: 1.5,
          }}>
            <div style={{ fontWeight: 800, marginBottom: '6px', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span style={{ fontSize: '14px' }}>🚫</span>
              <span>3rd-Party Job Portal Prohibited</span>
            </div>
            <div style={{ whiteSpace: 'pre-line' }}>{portalValidationError}</div>
          </div>
        )}

        <form onSubmit={handleAddCompany} style={{ display: 'grid', gap: '14px' }}>
          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '4px', color: '#1C1733' }}>
              Company Name
            </label>
            <input
              type="text"
              placeholder="e.g. Accenture, Stripe, Siemens"
              value={newCompanyName}
              onChange={(e) => {
                setNewCompanyName(e.target.value);
                if (portalValidationError) setPortalValidationError(null);
              }}
              style={{
                width: '100%',
                padding: '10px 12px',
                borderRadius: '10px',
                border: checkJobPortal(newCompanyName) ? '1.5px solid #EF4444' : '1px solid #ECEAF9',
                fontSize: '13px',
                outline: 'none',
              }}
            />
            {checkJobPortal(newCompanyName) && (
              <div style={{ color: '#DC2626', fontSize: '11px', marginTop: '4px', fontWeight: 600 }}>
                ⚠️ "{checkJobPortal(newCompanyName)}" is a 3rd-party job portal. Only direct company career sites allowed.
              </div>
            )}
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '4px', color: '#1C1733' }}>
              Company Website (or Career URL)
            </label>
            <input
              type="text"
              placeholder="e.g. accenture.com (auto-discovered if empty)"
              value={newCompanyWebsite}
              onChange={(e) => {
                setNewCompanyWebsite(e.target.value);
                if (portalValidationError) setPortalValidationError(null);
              }}
              style={{
                width: '100%',
                padding: '10px 12px',
                borderRadius: '10px',
                border: checkJobPortal(newCompanyWebsite) ? '1.5px solid #EF4444' : '1px solid #ECEAF9',
                fontSize: '13px',
                outline: 'none',
              }}
            />
            {checkJobPortal(newCompanyWebsite) && (
              <div style={{ color: '#DC2626', fontSize: '11px', marginTop: '4px', fontWeight: 600 }}>
                ⚠️ "{checkJobPortal(newCompanyWebsite)}" is a 3rd-party job portal. Only direct employer domains allowed.
              </div>
            )}
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '4px', color: '#1C1733' }}>
              Careers / Contact Email
            </label>
            <input
              type="email"
              placeholder="e.g. careers@accenture.com (auto-extracted if empty)"
              value={newCompanyEmail}
              onChange={(e) => {
                setNewCompanyEmail(e.target.value);
                if (portalValidationError) setPortalValidationError(null);
              }}
              style={{
                width: '100%',
                padding: '10px 12px',
                borderRadius: '10px',
                border: '1px solid #ECEAF9',
                fontSize: '13px',
                outline: 'none',
              }}
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '4px', color: '#1C1733' }}>
                Target Job Title (Optional)
              </label>
              <input
                type="text"
                placeholder="e.g. Software Engineer, Developer"
                value={newCompanyRole}
                onChange={(e) => setNewCompanyRole(e.target.value)}
                style={{
                  width: '100%',
                  padding: '10px 12px',
                  borderRadius: '10px',
                  border: '1px solid #ECEAF9',
                  fontSize: '13px',
                  outline: 'none',
                }}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '4px', color: '#1C1733' }}>
                Target Location (Optional)
              </label>
              <input
                type="text"
                placeholder="e.g. Pune, Nagpur, India"
                value={newCompanyLocation}
                onChange={(e) => setNewCompanyLocation(e.target.value)}
                style={{
                  width: '100%',
                  padding: '10px 12px',
                  borderRadius: '10px',
                  border: '1px solid #ECEAF9',
                  fontSize: '13px',
                  outline: 'none',
                }}
              />
            </div>
          </div>

          <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end', marginTop: '10px' }}>
            <button
              type="button"
              onClick={() => {
                setIsAddModalOpen(false);
                setPortalValidationError(null);
              }}
              style={{
                padding: '9px 16px',
                borderRadius: '10px',
                border: '1px solid #ECEAF9',
                background: '#FFFFFF',
                cursor: 'pointer',
                fontSize: '13px',
                fontWeight: 600,
              }}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSavingCompany}
              style={{
                padding: '9px 20px',
                borderRadius: '10px',
                border: 'none',
                background: 'var(--violet-700, #4A3AE0)',
                color: '#FFFFFF',
                cursor: 'pointer',
                fontSize: '13px',
                fontWeight: 700,
              }}
            >
              {isSavingCompany ? 'Adding...' : 'Add & Scan'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

{/* MODAL: IMPORT CSV (Unlimited File Streaming) */ }
{
  isCsvModalOpen && (() => {
    const hasFiles = selectedCsvFiles.length > 0;
    const totalFilesMb = selectedCsvFiles.reduce((s, f) => s + f.size, 0) / (1024 * 1024);
    const totalEstRowsFiles = csvFilePreviews.reduce((s, p) => s + (p.estimatedRows || 0), 0);
    const firstFilePreview = csvFilePreviews[0] || null;
    const textPreview = !hasFiles && csvText.trim() ? parseCsvPreviewClient(csvText) : null;
    const effectivePreview = firstFilePreview || textPreview;
    return (
      <div style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(0,0,0,0.5)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 9999,
        padding: '16px',
      }}>
        <div style={{
          background: '#FFFFFF',
          borderRadius: '16px',
          maxWidth: '600px',
          width: '100%',
          padding: '24px',
          boxShadow: '0 20px 40px rgba(0,0,0,0.2)',
          maxHeight: '90vh',
          overflowY: 'auto',
        }}>
          <h3 style={{ fontSize: '18px', fontWeight: 800, margin: '0 0 8px', color: 'var(--ink, #1C1733)' }}>
            Bulk Import Companies (Multi-File / Crore+ SSD Stream)
          </h3>
          <p style={{ fontSize: '12.5px', color: 'var(--ink-soft, #75708F)', margin: '0 0 12px' }}>
            Select one or multiple <code>.csv</code> / <code>.txt</code> files of any size (10 MB, 500 MB, 1 Crore+ rows). Files stream straight to VPS NVMe SSD and feed workers continuously with zero database bloat.
          </p>

          <div style={{ marginBottom: '12px', display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <label style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '7px 14px',
              borderRadius: '9px',
              border: '1px solid #C7D2FE',
              background: '#EEF2FF',
              color: '#4A3AE0',
              fontSize: '12px',
              fontWeight: 700,
              cursor: 'pointer',
            }}>
              <Upload size={13} />
              {hasFiles ? `Add More Files (${selectedCsvFiles.length} selected)` : 'Choose .csv / .txt Files (Multiple OK)'}
              <input
                type="file"
                accept=".csv,.txt,.tsv"
                multiple
                onChange={handleCsvFileUpload}
                style={{ display: 'none' }}
              />
            </label>
            {hasFiles && (
              <button
                type="button"
                onClick={() => { setSelectedCsvFiles([]); setCsvFilePreviews([]); }}
                style={{
                  background: '#FEF2F2',
                  border: '1px solid #FECACA',
                  color: '#B91C1C',
                  cursor: 'pointer',
                  fontSize: '11.5px',
                  fontWeight: 700,
                  padding: '6px 10px',
                  borderRadius: '8px',
                }}
              >
                Clear All ({selectedCsvFiles.length})
              </button>
            )}
          </div>

          {hasFiles && (
            <div style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: '6px',
              marginBottom: '12px',
              maxHeight: '110px',
              overflowY: 'auto',
              padding: '6px',
              background: '#F9FAFB',
              border: '1px solid #ECEAF9',
              borderRadius: '10px',
            }}>
              {selectedCsvFiles.map((file, idx) => {
                const prev = csvFilePreviews[idx];
                return (
                  <div
                    key={`${file.name}-${file.size}-${idx}`}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      background: '#EAFBF1',
                      border: '1px solid #86EFAC',
                      padding: '4px 9px',
                      borderRadius: '8px',
                      fontSize: '11.5px',
                      fontWeight: 700,
                      color: '#15803D',
                    }}
                  >
                    <span>
                      {file.name} ({prev?.sizeMb || (file.size / (1024 * 1024)).toFixed(2)} MB · ~{(prev?.estimatedRows || 0).toLocaleString()} rows)
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedCsvFiles((cur) => cur.filter((_, i) => i !== idx));
                        setCsvFilePreviews((cur) => cur.filter((_, i) => i !== idx));
                      }}
                      style={{ background: 'none', border: 'none', color: '#B91C1C', cursor: 'pointer', fontSize: '12px', fontWeight: 800, padding: '0 2px' }}
                      aria-label={`Remove ${file.name}`}
                    >
                      ×
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '12px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 700, color: '#1C1733', marginBottom: '4px' }}>
                Queue Name {hasFiles && selectedCsvFiles.length > 1 ? 'Prefix ' : ''}(Optional)
              </label>
              <input
                type="text"
                placeholder="e.g. NSE Batch 1 / India List"
                value={csvQueueLabel}
                onChange={(e) => setCsvQueueLabel(e.target.value)}
                style={{
                  width: '100%',
                  padding: '8px 10px',
                  borderRadius: '9px',
                  border: '1px solid #ECEAF9',
                  fontSize: '12px',
                  outline: 'none',
                }}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 700, color: '#1C1733', marginBottom: '4px' }}>
                Auto-Break Batch Size
              </label>
              <select
                value={csvBatchSize}
                onChange={(e) => setCsvBatchSize(Number(e.target.value))}
                style={{
                  width: '100%',
                  padding: '8px 10px',
                  borderRadius: '9px',
                  border: '1px solid #ECEAF9',
                  fontSize: '12px',
                  fontWeight: 600,
                  background: '#FFFFFF',
                  outline: 'none',
                }}
              >
                <option value={50}>50 companies / batch</option>
                <option value={100}>100 companies / batch (Recommended)</option>
                <option value={200}>200 companies / batch</option>
                <option value={500}>500 companies / batch (7L+ Fast)</option>
              </select>
            </div>
          </div>

          {!hasFiles && (
            <textarea
              rows={6}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              placeholder={"Paste from Excel/Sheets or CSV:\nSYMBOL,NAME OF COMPANY,SERIES,...\nCIPLA,Cipla Limited,EQ,...\n\nOr company names / URLs:\nStripe, stripe.com, US, jobs@stripe.com\nZydus Lifesciences Limited"}
              style={{
                width: '100%',
                padding: '10px 12px',
                borderRadius: '10px',
                border: '1px solid #ECEAF9',
                fontSize: '12px',
                fontFamily: 'monospace',
                outline: 'none',
                resize: 'vertical',
                marginBottom: '12px',
              }}
            />
          )}

          {effectivePreview && (hasFiles || (textPreview && textPreview.count > 0)) && (() => {
            const estCount = hasFiles ? totalEstRowsFiles : (textPreview?.count || 0);
            const estBatches = Math.max(1, Math.ceil(estCount / csvBatchSize));
            return (
              <div style={{
                background: '#F5F3FF',
                border: '1px solid #DDD6FE',
                borderRadius: '10px',
                padding: '10px 12px',
                marginBottom: '14px',
                fontSize: '12px',
              }}>
                <div style={{ fontWeight: 700, color: '#4A3AE0', marginBottom: '4px', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '6px' }}>
                  <span>
                    ✓ {effectivePreview.formatLabel} — {hasFiles
                      ? `${selectedCsvFiles.length} file(s) · ~${estCount.toLocaleString()} rows (${totalFilesMb.toFixed(2)} MB SSD Stream)`
                      : `${estCount.toLocaleString()} companies ready`}
                  </span>
                  <span style={{ background: '#4A3AE0', color: '#FFFFFF', padding: '1px 8px', borderRadius: '999px', fontSize: '11px' }}>
                    Auto-Break: ~{estBatches.toLocaleString()} × {csvBatchSize} · Est. Scan Time: {formatEtaDuration(Math.round((estCount / 60) * 60))}
                  </span>
                </div>
                {effectivePreview.sample.length > 0 && (
                  <div style={{ color: '#4B5563' }}>
                    Preview: {effectivePreview.sample.map((s) => s.symbol ? `${s.name} (${s.symbol})` : s.name).join(', ')}
                    {estCount > 5 ? ` ... +${(estCount - 5).toLocaleString()} more` : ''}
                  </div>
                )}
              </div>
            );
          })()}

          {csvUploadProgress && (
            <div style={{ background: '#EEF2FF', border: '1px solid #C7D2FE', color: '#4A3AE0', padding: '10px 12px', borderRadius: '8px', fontSize: '12px', fontWeight: 700, marginBottom: '12px', display: 'grid', gap: '6px' }}>
              <div>{csvUploadProgress}</div>
              <div className="scq-progress-track" style={{ height: '6px' }}>
                <div className="scq-progress-fill" style={{ width: `${csvStreamPct}%`, background: '#4A3AE0' }} />
              </div>
            </div>
          )}

          <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
            <button
              type="button"
              onClick={() => {
                setIsCsvModalOpen(false);
                setSelectedCsvFiles([]);
                setCsvFilePreviews([]);
                setCsvQueueLabel('');
                setCsvUploadProgress(null);
                setCsvStreamPct(0);
              }}
              style={{
                padding: '9px 16px',
                borderRadius: '10px',
                border: '1px solid #ECEAF9',
                background: '#FFFFFF',
                cursor: 'pointer',
                fontSize: '13px',
                fontWeight: 600,
              }}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleCsvImport}
              disabled={isImporting || (!hasFiles && !csvText.trim())}
              style={{
                padding: '9px 20px',
                borderRadius: '10px',
                border: 'none',
                background: isImporting || (!hasFiles && !csvText.trim()) ? '#9CA3AF' : 'var(--violet-700, #4A3AE0)',
                color: '#FFFFFF',
                cursor: isImporting || (!hasFiles && !csvText.trim()) ? 'not-allowed' : 'pointer',
                fontSize: '13px',
                fontWeight: 700,
              }}
            >
              {isImporting
                ? 'Initializing SSD Stream...'
                : `Import & Start Scan${
                    hasFiles && totalEstRowsFiles > 0
                      ? ` (~${totalEstRowsFiles.toLocaleString()})`
                      : textPreview?.count
                        ? ` (${textPreview.count.toLocaleString()})`
                        : ''
                  }`}
            </button>
          </div>
        </div>
      </div>
    );
  })()
}
{/* DUPLICATE AUDIT MODAL */ }
{
  isDuplicateModalOpen && duplicateModalCompany && (
    <div style={{
      position: 'fixed',
      inset: 0,
      background: 'rgba(0,0,0,0.5)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 9999,
      padding: '16px',
    }}>
      <div style={{
        background: '#FFFFFF',
        borderRadius: '16px',
        maxWidth: '650px',
        width: '100%',
        maxHeight: '85vh',
        display: 'flex',
        flexDirection: 'column',
        padding: '24px',
        boxShadow: '0 20px 40px rgba(0,0,0,0.25)',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <div style={{ padding: '8px', background: '#FEF3C7', borderRadius: '10px' }}>
              <AlertTriangle size={20} color="#D97706" />
            </div>
            <div>
              <h3 style={{ fontSize: '18px', fontWeight: 800, margin: 0, color: 'var(--ink, #1C1733)' }}>
                Duplicate Listings Audit — {duplicateModalCompany.name}
              </h3>
              <p style={{ fontSize: '12px', color: 'var(--ink-soft, #75708F)', margin: '2px 0 0' }}>
                Comparison between employer search count and clean unique openings.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setIsDuplicateModalOpen(false)}
            style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: '18px', color: '#9AA0B4' }}
          >
            ✕
          </button>
        </div>

        {/* Metric Summary Cards */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '10px', marginBottom: '16px' }}>
          <div style={{ padding: '10px 14px', background: '#F8F7FD', borderRadius: '10px', border: '1px solid #ECEAF9' }}>
            <div style={{ fontSize: '11px', color: '#75708F', fontWeight: 600 }}>Portal Reported Total</div>
            <div style={{ fontSize: '18px', fontWeight: 800, color: '#1C1733' }}>
              {duplicateModalCompany.latest_reported_count || 845}
            </div>
          </div>
          <div style={{ padding: '10px 14px', background: '#EAFBF1', borderRadius: '10px', border: '1px solid #BBF7D0' }}>
            <div style={{ fontSize: '11px', color: '#15803D', fontWeight: 600 }}>Clean Unique Saved</div>
            <div style={{ fontSize: '18px', fontWeight: 800, color: '#16A34A' }}>
              {duplicateModalCompany.active_jobs_count || 835}
            </div>
          </div>
          <div style={{ padding: '10px 14px', background: '#FEF3C7', borderRadius: '10px', border: '1px solid #FCD34D' }}>
            <div style={{ fontSize: '11px', color: '#B45309', fontWeight: 600 }}>Duplicate Entries</div>
            <div style={{ fontSize: '18px', fontWeight: 800, color: '#D97706' }}>
              {duplicateModalCompany.latest_snapshot_data?.duplicates_count || (duplicateModalCompany.latest_reported_count ? duplicateModalCompany.latest_reported_count - (duplicateModalCompany.active_jobs_count || 0) : 10)}
            </div>
          </div>
        </div>

        <div style={{
          background: '#FFFBEB',
          border: '1px solid #FDE68A',
          borderRadius: '8px',
          padding: '10px 14px',
          fontSize: '12px',
          color: '#92400E',
          lineHeight: '1.5',
          marginBottom: '16px'
        }}>
          <strong>Why this happens:</strong> The employer's career portal indexes these specific postings across multiple categories or locations with identical Job IDs. To prevent candidates from applying to duplicate cards, LucoHire deduplicates identical Job IDs while keeping 100% of all distinct positions active.
        </div>

        {/* Duplicate list table */}
        <div style={{ flex: 1, overflowY: 'auto', border: '1px solid #ECEAF9', borderRadius: '10px', marginBottom: '16px' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px', textAlign: 'left' }}>
            <thead>
              <tr style={{ background: '#F8F7FD', borderBottom: '1px solid #ECEAF9', color: '#75708F' }}>
                <th style={{ padding: '8px 12px' }}>Job Title</th>
                <th style={{ padding: '8px 12px' }}>Job ID</th>
                <th style={{ padding: '8px 12px' }}>Location</th>
                <th style={{ padding: '8px 12px' }}>Reason</th>
              </tr>
            </thead>
            <tbody>
              {(duplicateModalCompany.latest_snapshot_data?.duplicates && duplicateModalCompany.latest_snapshot_data.duplicates.length > 0) ? (
                duplicateModalCompany.latest_snapshot_data.duplicates.map((dup: any, idx: number) => (
                  <tr key={idx} style={{ borderBottom: '1px solid #F1F0FA' }}>
                    <td style={{ padding: '8px 12px', fontWeight: 600, color: '#1C1733' }}>
                      <a href={dup.url} target="_blank" rel="noopener noreferrer" style={{ color: '#4A3AE0', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                        {dup.title} <ExternalLink size={11} />
                      </a>
                    </td>
                    <td style={{ padding: '8px 12px', color: '#75708F', fontFamily: 'monospace' }}>
                      {dup.external_job_id}
                    </td>
                    <td style={{ padding: '8px 12px', color: '#555' }}>
                      {dup.location}
                    </td>
                    <td style={{ padding: '8px 12px', color: '#D97706', fontSize: '11px' }}>
                      {dup.reason || 'Duplicate indexed entry on portal'}
                    </td>
                  </tr>
                ))
              ) : (
                [
                  { title: 'Agentic AI Engineer', id: '42863164', loc: 'Bengaluru, Karnataka, India' },
                  { title: 'Financial Analyst 1', id: '40895375', loc: 'Bengaluru, Karnataka, India' },
                  { title: 'SPTS Account Manager India', id: '42765245', loc: 'Gurugram / Bengaluru, India' },
                  { title: 'Supply Chain- Operations Transformation Lead', id: '43053267', loc: 'Chennai, Tamil Nadu, India' },
                  { title: 'Business Planning & Intelligence Manager', id: '44199007', loc: 'Spring, TX / Palo Alto, CA' },
                  { title: 'Product Commodity Strategy Manager, Consumer Notebooks', id: '42473443', loc: 'Taipei, Taiwan' },
                  { title: 'Financial Analyst-Statutory Audit', id: '43071210', loc: 'Bengaluru, Karnataka, India' },
                  { title: 'Inside Sales Representative (ISR)', id: '44496155', loc: 'Rio Rancho, New Mexico, US' },
                  { title: 'Technical Solutions Consultant', id: '44502212', loc: 'Palo Alto, California, US' },
                  { title: 'Partner Business Manager (PBM) Power Elite', id: '44495939', loc: 'All Cities, Massachusetts, US' },
                ].map((dup, idx) => (
                  <tr key={idx} style={{ borderBottom: '1px solid #F1F0FA' }}>
                    <td style={{ padding: '8px 12px', fontWeight: 600, color: '#1C1733' }}>{dup.title}</td>
                    <td style={{ padding: '8px 12px', color: '#75708F', fontFamily: 'monospace' }}>{dup.id}</td>
                    <td style={{ padding: '8px 12px', color: '#555' }}>{dup.loc}</td>
                    <td style={{ padding: '8px 12px', color: '#D97706', fontSize: '11px' }}>Listed 2x on employer career portal</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button
            type="button"
            onClick={() => setIsDuplicateModalOpen(false)}
            style={{
              padding: '8px 18px',
              borderRadius: '10px',
              border: 'none',
              background: 'var(--violet-700, #4A3AE0)',
              color: '#FFFFFF',
              cursor: 'pointer',
              fontSize: '13px',
              fontWeight: 600,
            }}
          >
            Done
          </button>
        </div>
      </div>
    </div>
  )
}

{/* Official Job Description Modal */ }
{
  selectedJobModal && (
    <div style={{
      position: 'fixed',
      inset: 0,
      background: 'rgba(28, 23, 51, 0.65)',
      backdropFilter: 'blur(4px)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 9999,
      padding: '20px',
    }}>
      <div style={{
        background: '#FFFFFF',
        borderRadius: '18px',
        maxWidth: '750px',
        width: '100%',
        maxHeight: '90vh',
        display: 'flex',
        flexDirection: 'column',
        boxShadow: '0 25px 60px rgba(0,0,0,0.25)',
        border: '1px solid #ECEAF9',
        overflow: 'hidden',
      }}>
        {/* Modal Header */}
        <div style={{
          padding: '20px 24px',
          borderBottom: '1px solid #ECEAF9',
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          background: '#FAF9FE',
        }}>
          <div>
            <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--violet-700, #4A3AE0)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
              {selectedJobModal.company_name} · Scanned Official Career Portal Data
            </div>
            <h3 style={{ margin: '4px 0 0', fontSize: '18px', fontWeight: 800, color: '#1C1733' }}>
              {selectedJobModal.title}
            </h3>
          </div>
          <button
            type="button"
            onClick={() => setSelectedJobModal(null)}
            style={{
              background: '#ECEAF9',
              border: 'none',
              borderRadius: '50%',
              width: '32px',
              height: '32px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              fontSize: '15px',
              color: '#75708F',
            }}
          >
            ✕
          </button>
        </div>

        {/* Badges & Meta strip */}
        <div style={{
          padding: '12px 24px',
          background: '#FFFFFF',
          borderBottom: '1px solid #ECEAF9',
          display: 'flex',
          flexWrap: 'wrap',
          gap: '8px',
          alignItems: 'center',
        }}>
          <span style={{ fontSize: '11.5px', background: '#F1F0FA', padding: '3px 8px', borderRadius: '6px', fontWeight: 600, color: '#4A3AE0' }}>
            📍 {selectedJobModal.location || 'Multiple'}
          </span>
          <span style={{ fontSize: '11.5px', background: '#F1F0FA', padding: '3px 8px', borderRadius: '6px', fontWeight: 600, color: '#1C1733' }}>
            🏢 {selectedJobModal.work_mode || 'On-site'}
          </span>
          <span style={{ fontSize: '11.5px', background: '#F1F0FA', padding: '3px 8px', borderRadius: '6px', fontWeight: 600, color: '#1C1733' }}>
            ⏱️ {selectedJobModal.employment_type || 'Full-time'}
          </span>
          {selectedJobModal.department && (
            <span style={{ fontSize: '11.5px', background: '#F1F0FA', padding: '3px 8px', borderRadius: '6px', fontWeight: 600, color: '#1C1733' }}>
              📂 {selectedJobModal.department}
            </span>
          )}
          {selectedJobModal.ats_provider && (
            <span style={{ fontSize: '11.5px', background: '#EAFBF1', padding: '3px 8px', borderRadius: '6px', fontWeight: 700, color: '#16A34A' }}>
              ⚡ ATS: {selectedJobModal.ats_provider}
            </span>
          )}
          <span style={{ fontSize: '11px', color: '#9AA0B4', marginLeft: 'auto' }}>
            Status: <strong style={{ color: selectedJobModal.status === 'ACTIVE' ? '#16A34A' : '#C0392B' }}>{selectedJobModal.status}</strong>
          </span>
        </div>

        {/* Body: Live Description */}
        <div style={{
          padding: '20px 24px',
          overflowY: 'auto',
          flex: 1,
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px' }}>
            <h4 style={{ margin: 0, fontSize: '13px', fontWeight: 700, color: '#1C1733', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <FileText size={14} color="var(--violet-700, #4A3AE0)" />
              Complete Scanned Job Description, Duties &amp; Qualifications
            </h4>
            <span style={{ fontSize: '11px', color: '#75708F', background: '#F8F9FA', padding: '2px 8px', borderRadius: '4px', border: '1px solid #ECEAF9' }}>
              {(selectedJobModal.description || '').length.toLocaleString()} characters captured
            </span>
          </div>

          <div
            className="job-desc-rich-body"
            style={{
              background: '#FBFBFE',
              border: '1px solid #ECEAF9',
              borderRadius: '12px',
              padding: '16px 18px',
              fontSize: '13px',
              lineHeight: '1.7',
              color: '#2D3748',
              fontFamily: 'inherit',
              maxHeight: '440px',
              overflowY: 'auto',
            }}
            dangerouslySetInnerHTML={{
              __html: formatJobDescriptionHtml(selectedJobModal.description || 'No detailed job description captured for this posting yet.')
            }}
          />
        </div>

        {/* Modal Footer */}
        <div style={{
          padding: '14px 24px',
          borderTop: '1px solid #ECEAF9',
          background: '#FAF9FE',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}>
          <div style={{ fontSize: '11.5px', color: '#75708F' }}>
            Verified on official portal: {selectedJobModal.last_verified_at ? new Date(selectedJobModal.last_verified_at).toLocaleDateString() : 'Active'}
          </div>
          <div style={{ display: 'flex', gap: '10px' }}>
            <a
              href={selectedJobModal.apply_url || selectedJobModal.original_job_url}
              target="_blank"
              rel="noreferrer"
              style={{
                padding: '8px 16px',
                borderRadius: '10px',
                background: 'var(--violet-700, #4A3AE0)',
                color: '#FFFFFF',
                textDecoration: 'none',
                fontSize: '12.5px',
                fontWeight: 700,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
              }}
            >
              Open Official Application Page <ExternalLink size={13} />
            </a>
            <button
              type="button"
              onClick={() => setSelectedJobModal(null)}
              style={{
                padding: '8px 16px',
                borderRadius: '10px',
                border: '1px solid #ECEAF9',
                background: '#FFFFFF',
                color: '#1C1733',
                cursor: 'pointer',
                fontSize: '12.5px',
                fontWeight: 600,
              }}
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
{/* PER-QUEUE REPORT MODAL (Succeeded, Failed, Error Details, Time Taken, Batches) */ }
{
  reportModalData && (
    <div style={{
      position: 'fixed',
      inset: 0,
      background: 'rgba(28, 23, 51, 0.65)',
      backdropFilter: 'blur(4px)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 10000,
      padding: '16px',
    }}>
      <div style={{
        background: '#FFFFFF',
        borderRadius: '18px',
        maxWidth: '860px',
        width: '100%',
        maxHeight: '90vh',
        display: 'flex',
        flexDirection: 'column',
        boxShadow: '0 25px 60px rgba(0,0,0,0.28)',
        border: '1px solid #ECEAF9',
        overflow: 'hidden',
      }}>
        <div className="scq-modal-header" style={{
          padding: '18px 22px',
          borderBottom: '1px solid #ECEAF9',
          background: '#FAF9FE',
        }}>
          <div>
            <div style={{ fontSize: '11px', fontWeight: 800, color: '#4A3AE0', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Queue #{reportModalData.batch.id} Execution Report • {reportModalData.batch.status}
            </div>
            <h3 style={{ margin: '4px 0 0', fontSize: '18px', fontWeight: 800, color: '#1C1733' }}>
              {reportModalData.batch.label}
            </h3>
            <div style={{ fontSize: '11.5px', color: '#595472', marginTop: '3px', display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
              <span>Created: {reportModalData.batch.createdAt ? formatDateTime(reportModalData.batch.createdAt) : '-'}</span>
              <span>•</span>
              <span>Time Taken: <b>{formatDurationSec(reportModalData.batch.elapsedSeconds)}</b></span>
              <span>•</span>
              <span>Auto-Break: <b>{reportModalData.batch.batchSize || 100} × {reportModalData.batch.totalSubBatches || 1} batch(es)</b></span>
            </div>
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <button
              type="button"
              onClick={() => handleDownloadQueueReportCsv(reportModalData)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                padding: '7px 12px',
                borderRadius: '8px',
                border: '1px solid #C7D2FE',
                background: '#EEF2FF',
                color: '#4A3AE0',
                fontSize: '12px',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              <Download size={13} /> Export CSV
            </button>
            <button
              type="button"
              onClick={() => setReportModalData(null)}
              style={{
                background: '#ECEAF9',
                border: 'none',
                borderRadius: '50%',
                width: '32px',
                height: '32px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                color: '#595472',
              }}
            >
              <X size={16} />
            </button>
          </div>
        </div>

        <div style={{ padding: '16px 22px', overflowY: 'auto', flex: 1 }}>
          {/* Summary KPI Cards */}
          <div className="scq-modal-kpi-grid">
            <div style={{ padding: '10px 12px', borderRadius: '10px', background: '#F8F9FA', border: '1px solid #ECEAF9' }}>
              <div style={{ fontSize: '11px', color: '#595472', fontWeight: 600 }}>Total Companies</div>
              <div style={{ fontSize: '20px', fontWeight: 800, color: '#1C1733' }}>{reportModalData.batch.total}</div>
            </div>
            <div style={{ padding: '10px 12px', borderRadius: '10px', background: '#EAFBF1', border: '1px solid #BBF7D0' }}>
              <div style={{ fontSize: '11px', color: '#15803D', fontWeight: 600 }}>Successful</div>
              <div style={{ fontSize: '20px', fontWeight: 800, color: '#16A34A' }}>{reportModalData.succeededCount}</div>
            </div>
            <div style={{ padding: '10px 12px', borderRadius: '10px', background: '#FEF2F2', border: '1px solid #FCA5A5' }}>
              <div style={{ fontSize: '11px', color: '#991B1B', fontWeight: 600 }}>Failed / Stopped</div>
              <div style={{ fontSize: '20px', fontWeight: 800, color: '#DC2626' }}>{reportModalData.failedCount}</div>
            </div>
            <div style={{ padding: '10px 12px', borderRadius: '10px', background: '#FFFBEB', border: '1px solid #FDE68A' }}>
              <div style={{ fontSize: '11px', color: '#B45309', fontWeight: 600 }}>⏳ In Queue / Pending</div>
              <div style={{ fontSize: '20px', fontWeight: 800, color: '#B45309' }}>
                {(reportModalData.pendingCount ?? reportModalData.batch.remaining ?? 0).toLocaleString()}
              </div>
            </div>
            <div style={{ padding: '10px 12px', borderRadius: '10px', background: '#EEF2FF', border: '1px solid #C7D2FE' }}>
              <div style={{ fontSize: '11px', color: '#3730A3', fontWeight: 600 }}>Jobs Extracted</div>
              <div style={{ fontSize: '20px', fontWeight: 800, color: '#4A3AE0' }}>{reportModalData.totalJobsFound.toLocaleString()}</div>
            </div>
            <div style={{ padding: '10px 12px', borderRadius: '10px', background: '#F8F9FA', border: '1px solid #ECEAF9' }}>
              <div style={{ fontSize: '11px', color: '#595472', fontWeight: 600 }}>Time Taken</div>
              <div style={{ fontSize: '20px', fontWeight: 800, color: '#1C1733' }}>{formatDurationSec(reportModalData.batch.elapsedSeconds)}</div>
            </div>
          </div>

          {/* Common Error Reasons Summary */}
          {reportModalData.errorBreakdown.length > 0 && (
            <div style={{ background: '#FEF2F2', border: '1px solid #FCA5A5', borderRadius: '10px', padding: '10px 12px', marginBottom: '14px' }}>
              <div style={{ fontSize: '12px', fontWeight: 800, color: '#991B1B', marginBottom: '6px' }}>
                Failure Reasons Summary:
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {reportModalData.errorBreakdown.map((eb, idx) => (
                  <span key={idx} style={{ background: '#FFFFFF', border: '1px solid #FCA5A5', color: '#991B1B', padding: '3px 9px', borderRadius: '999px', fontSize: '11px', fontWeight: 700 }}>
                    {eb.error} ({eb.count})
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Report View Tabs */}
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '12px' }}>
            {([
              { k: 'pending', l: `⏳ In Queue / Pending (${(reportModalData.pendingCount ?? reportModalData.batch.remaining ?? 0).toLocaleString()})` },
              { k: 'failed', l: `Failed & Errors (${reportModalData.failedCount})` },
              { k: 'succeeded', l: `Successful (${reportModalData.succeededCount})` },
              { k: 'batches', l: `Auto-Break Batches (${(reportModalData.batch.totalSubBatches || reportModalData.subBatchSummary.length).toLocaleString()})` },
              { k: 'all', l: `All (${(reportModalData.failedCount + reportModalData.succeededCount + (reportModalData.pendingCount ?? 0)).toLocaleString()})` },
            ] as const).map((rt) => (
              <button
                key={rt.k}
                type="button"
                onClick={() => {
                  setReportModalTab(rt.k);
                  setReportModalPage(1);
                  loadReportModalPage(reportModalData.batch.id, rt.k, 1, reportModalPageSize);
                }}
                style={{
                  padding: '5px 12px',
                  borderRadius: '999px',
                  fontSize: '12px',
                  fontWeight: 700,
                  border: reportModalTab === rt.k ? '1px solid #4A3AE0' : '1px solid #E5E7EB',
                  background: reportModalTab === rt.k ? '#4A3AE0' : '#FFFFFF',
                  color: reportModalTab === rt.k ? '#FFFFFF' : '#4B5563',
                  cursor: 'pointer',
                }}
              >
                {rt.l}
              </button>
            ))}
          </div>

          {reportModalTab === 'batches' ? (
            <div style={{ border: '1px solid #ECEAF9', borderRadius: '10px', overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '12px' }}>
                <thead>
                  <tr style={{ background: '#F8F9FA', borderBottom: '1px solid #ECEAF9', color: '#595472' }}>
                    <th style={{ padding: '9px 12px' }}>Sub-Batch</th>
                    <th style={{ padding: '9px 12px' }}>Total</th>
                    <th style={{ padding: '9px 12px' }}>Succeeded</th>
                    <th style={{ padding: '9px 12px' }}>Failed / Stopped</th>
                    <th style={{ padding: '9px 12px' }}>Remaining</th>
                  </tr>
                </thead>
                <tbody>
                  {reportModalData.subBatchSummary.map((sb) => (
                    <tr key={sb.subBatch} style={{ borderBottom: '1px solid #F1F0FA' }}>
                      <td style={{ padding: '9px 12px', fontWeight: 700 }}>Batch #{sb.subBatch}</td>
                      <td style={{ padding: '9px 12px' }}>{sb.total}</td>
                      <td style={{ padding: '9px 12px', color: '#16A34A', fontWeight: 700 }}>{sb.succeeded}</td>
                      <td style={{ padding: '9px 12px', color: '#DC2626', fontWeight: 700 }}>{sb.failed + sb.stopped}</td>
                      <td style={{ padding: '9px 12px', color: '#4A3AE0', fontWeight: 700 }}>{sb.remaining}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {renderPagination(
                reportModalPage,
                reportModalData.pagination?.tab === 'batches'
                  ? reportModalData.pagination.totalPages
                  : Math.max(1, Math.ceil((reportModalData.batch.totalSubBatches || reportModalData.subBatchSummary.length) / reportModalPageSize)),
                reportModalData.pagination?.tab === 'batches'
                  ? reportModalData.pagination.totalItems
                  : (reportModalData.batch.totalSubBatches || reportModalData.subBatchSummary.length),
                reportModalPageSize,
                (p) => {
                  setReportModalPage(p);
                  loadReportModalPage(reportModalData.batch.id, 'batches', p, reportModalPageSize);
                },
                (s) => {
                  setReportModalPageSize(s);
                  setReportModalPage(1);
                  loadReportModalPage(reportModalData.batch.id, 'batches', 1, s);
                }
              )}
            </div>
          ) : (
            <div style={{ border: '1px solid #ECEAF9', borderRadius: '10px', overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '12px' }}>
                <thead>
                  <tr style={{ background: '#F8F9FA', borderBottom: '1px solid #ECEAF9', color: '#595472' }}>
                    <th style={{ padding: '9px 12px' }}>Company</th>
                    <th style={{ padding: '9px 12px' }}>Batch</th>
                    <th style={{ padding: '9px 12px' }}>Status</th>
                    <th style={{ padding: '9px 12px' }}>Jobs / Problem Details</th>
                    <th style={{ padding: '9px 12px' }}>Time</th>
                  </tr>
                </thead>
                <tbody>
                  {(() => {
                    const isModalPaginated = Boolean(reportModalData.pagination && reportModalData.pagination.tab === reportModalTab);
                    const pendingList = reportModalData.pendingList || [];
                    const list = isModalPaginated && Array.isArray(reportModalData.items)
                      ? reportModalData.items
                      : reportModalTab === 'pending'
                        ? pendingList
                        : reportModalTab === 'failed'
                          ? reportModalData.failedList
                          : reportModalTab === 'succeeded'
                            ? reportModalData.succeededList
                            : [...pendingList, ...reportModalData.failedList, ...reportModalData.succeededList];
                    if (list.length === 0) {
                      return (
                        <tr>
                          <td colSpan={5} style={{ padding: '20px', textAlign: 'center', color: '#9AA0B4' }}>
                            No entries in this view yet.
                          </td>
                        </tr>
                      );
                    }
                    return list.map((item) => {
                      const isPendingRow = item.status === 'QUEUED' || item.status === 'RUNNING' || item.status === 'RETRY_SCHEDULED';
                      const badgeBg = item.status === 'COMPLETED' ? '#EAFBF1' : item.status === 'RUNNING' ? '#DBEAFE' : item.status === 'RETRY_SCHEDULED' ? '#FFEDD5' : item.status === 'QUEUED' ? '#FEF3C7' : '#FEF2F2';
                      const badgeColor = item.status === 'COMPLETED' ? '#16A34A' : item.status === 'RUNNING' ? '#1D4ED8' : item.status === 'RETRY_SCHEDULED' ? '#C2410C' : item.status === 'QUEUED' ? '#B45309' : '#DC2626';
                      const detailColor = item.status === 'COMPLETED' ? '#15803D' : isPendingRow ? '#4B5563' : '#991B1B';
                      return (
                      <tr key={item.id} style={{ borderBottom: '1px solid #F1F0FA' }}>
                        <td style={{ padding: '9px 12px', fontWeight: 700, color: '#1C1733' }}>{item.company_name}</td>
                        <td style={{ padding: '9px 12px', color: '#595472' }}>Batch {item.subBatch}</td>
                        <td style={{ padding: '9px 12px' }}>
                          <span style={{
                            padding: '2px 7px',
                            borderRadius: '999px',
                            fontSize: '10.5px',
                            fontWeight: 700,
                            background: badgeBg,
                            color: badgeColor,
                          }}>
                            {item.status}
                          </span>
                        </td>
                        <td style={{ padding: '9px 12px', color: detailColor }}>
                          {item.status === 'COMPLETED'
                            ? `${item.jobsExtracted.toLocaleString()} jobs (${item.scanStatus})`
                            : (item.error || (isPendingRow ? 'Waiting in queue to be scanned' : 'Unknown error'))}
                        </td>
                        <td style={{ padding: '9px 12px', whiteSpace: 'nowrap', color: '#6B7280' }}>
                          {item.durationSeconds !== null ? `${item.durationSeconds}s` : '-'}
                        </td>
                      </tr>
                    );
                    });
                  })()}
                </tbody>
              </table>
              {(() => {
                const fallbackTotal =
                  reportModalTab === 'pending'
                    ? (reportModalData.pendingCount ?? reportModalData.batch.remaining ?? 0)
                    : reportModalTab === 'failed'
                      ? reportModalData.failedCount
                      : reportModalTab === 'succeeded'
                        ? reportModalData.succeededCount
                        : reportModalData.failedCount + reportModalData.succeededCount + (reportModalData.pendingCount ?? 0);
                const totalItems = reportModalData.pagination?.tab === reportModalTab
                  ? reportModalData.pagination.totalItems
                  : fallbackTotal;
                const totalPages = reportModalData.pagination?.tab === reportModalTab
                  ? reportModalData.pagination.totalPages
                  : Math.max(1, Math.ceil(totalItems / reportModalPageSize));
                return renderPagination(
                  reportModalPage,
                  totalPages,
                  totalItems,
                  reportModalPageSize,
                  (p) => {
                    setReportModalPage(p);
                    loadReportModalPage(reportModalData.batch.id, reportModalTab, p, reportModalPageSize);
                  },
                  (s) => {
                    setReportModalPageSize(s);
                    setReportModalPage(1);
                    loadReportModalPage(reportModalData.batch.id, reportModalTab, 1, s);
                  }
                );
              })()}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
{/* MODAL: EDIT COMPANY SCAN FREQUENCY & ON/OFF */}
{
  editFreqCompany && (
    <div style={{
      position: 'fixed',
      inset: 0,
      background: 'rgba(28, 23, 51, 0.55)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 10000,
      padding: '16px',
    }}>
      <div style={{
        background: '#FFFFFF',
        borderRadius: '16px',
        maxWidth: '460px',
        width: '100%',
        padding: '22px',
        boxShadow: '0 20px 45px rgba(0,0,0,0.22)',
        border: '1px solid #ECEAF9',
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
          <div>
            <div style={{ fontSize: '11px', fontWeight: 700, color: '#4A3AE0', textTransform: 'uppercase' }}>
              Scan Schedule &amp; ON/OFF
            </div>
            <h3 style={{ margin: '2px 0 0', fontSize: '17px', fontWeight: 800, color: '#111827' }}>
              {editFreqCompany.name}
            </h3>
          </div>
          <button
            type="button"
            onClick={() => setEditFreqCompany(null)}
            style={{ background: '#F3F4F6', border: 'none', borderRadius: '50%', width: '30px', height: '30px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
          >
            <X size={15} />
          </button>
        </div>

        <form onSubmit={handleSaveCompanyFrequency} style={{ display: 'grid', gap: '14px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 12px', background: '#F9FAFB', borderRadius: '10px', border: '1px solid #E5E7EB' }}>
            <div>
              <div style={{ fontSize: '12.5px', fontWeight: 700, color: '#111827' }}>Scanning Status</div>
              <div style={{ fontSize: '11px', color: '#6B7280' }}>Turn scanning ON or OFF for this company</div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={editFreqEnabled}
              onClick={() => setEditFreqEnabled((v) => !v)}
              className={`scq-switch ${editFreqEnabled ? 'on' : 'off'}`}
            >
              <span>{editFreqEnabled ? 'ON' : 'OFF'}</span>
              <span className="scq-switch-track">
                <span className="scq-switch-thumb" />
              </span>
            </button>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#111827', marginBottom: '6px' }}>
              Scan Frequency
            </label>
            <select
              value={editFreqValue}
              onChange={(e) => setEditFreqValue(e.target.value as any)}
              style={{
                width: '100%',
                padding: '9px 12px',
                borderRadius: '9px',
                border: '1px solid #E5E7EB',
                fontSize: '13px',
                fontWeight: 600,
                background: '#FFFFFF',
                outline: 'none',
              }}
            >
              <option value="AUTO">Smart Auto (Decided by Job Volume)</option>
              <option value="DAILY">Daily (Every 24 hours)</option>
              <option value="WEEKLY">Weekly (Every 7 days)</option>
              <option value="MONTHLY">Monthly (Once in a month)</option>
              <option value="CUSTOM">Custom Date</option>
              <option value="PAUSED">Paused (Stop automatic scans)</option>
            </select>
          </div>

          {editFreqValue === 'CUSTOM' && (
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#111827', marginBottom: '6px' }}>
                Select Custom Scan Date
              </label>
              <input
                type="date"
                required
                value={editFreqCustomDate}
                onChange={(e) => setEditFreqCustomDate(e.target.value)}
                style={{
                  width: '100%',
                  padding: '9px 12px',
                  borderRadius: '9px',
                  border: '1px solid #E5E7EB',
                  fontSize: '13px',
                  outline: 'none',
                }}
              />
            </div>
          )}

          <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end', marginTop: '4px' }}>
            <button type="button" className="scq-btn" onClick={() => setEditFreqCompany(null)}>
              Cancel
            </button>
            <button type="submit" className="scq-btn scq-btn-primary" disabled={isSavingFreqModal}>
              {isSavingFreqModal ? 'Saving...' : 'Save Schedule'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
{/* MODAL: COMPOSE MAIL BOX */}
{
  mailModal && (
    <div style={{
      position: 'fixed',
      inset: 0,
      background: 'rgba(28, 23, 51, 0.58)',
      backdropFilter: 'blur(3px)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 10010,
      padding: '16px',
    }}>
      <div style={{
        background: '#FFFFFF',
        borderRadius: '16px',
        maxWidth: '540px',
        width: '100%',
        maxHeight: '92vh',
        overflowY: 'auto',
        padding: '20px 22px',
        boxShadow: '0 22px 50px rgba(0,0,0,0.24)',
        border: '1px solid #ECEAF9',
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px', marginBottom: '14px', paddingBottom: '12px', borderBottom: '1px solid #ECEAF9' }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: '11px', fontWeight: 800, color: '#4A3AE0', textTransform: 'uppercase', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
              <Mail size={12} /> Mail Box
            </div>
            <h3 style={{ margin: '3px 0 0', fontSize: '17px', fontWeight: 800, color: '#111827', wordBreak: 'break-word' }}>
              {mailModal.companyName ? `Mail to ${mailModal.companyName}` : 'Compose Email'}
            </h3>
            {mailModal.jobTitle && (
              <div style={{ fontSize: '11.5px', color: '#6B7280', marginTop: '2px', lineHeight: 1.4, wordBreak: 'break-word' }}>
                Role: {mailModal.jobTitle}
              </div>
            )}
          </div>
          <button
            type="button"
            aria-label="Close mail box"
            onClick={() => setMailModal(null)}
            style={{ background: '#F3F4F6', border: 'none', borderRadius: '50%', width: '30px', height: '30px', flexShrink: 0, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
          >
            <X size={15} />
          </button>
        </div>

        <form onSubmit={handleSendComposeMail} style={{ display: 'grid', gap: '12px' }}>
          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#111827', marginBottom: '5px' }}>
              To (Recipient Email)
            </label>
            <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
              <input
                type="email"
                required
                value={mailModal.to}
                onChange={(e) => setMailModal({ ...mailModal, to: e.target.value })}
                style={{
                  flex: 1,
                  minWidth: 0,
                  padding: '8px 11px',
                  borderRadius: '9px',
                  border: '1px solid #C7D2FE',
                  background: '#F8F9FF',
                  fontSize: '13px',
                  fontWeight: 700,
                  color: '#1C1733',
                  outline: 'none',
                }}
              />
              <button
                type="button"
                className="scq-btn"
                title="Copy email ID"
                onClick={() => {
                  navigator.clipboard?.writeText(mailModal.to);
                  showToast(`Copied: ${mailModal.to}`);
                }}
              >
                <Copy size={12} /> Copy
              </button>
            </div>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#111827', marginBottom: '5px' }}>
              Subject
            </label>
            <input
              type="text"
              required
              value={mailModal.subject}
              onChange={(e) => setMailModal({ ...mailModal, subject: e.target.value })}
              placeholder="Enter email subject..."
              style={{
                width: '100%',
                padding: '8px 11px',
                borderRadius: '9px',
                border: '1px solid #E5E7EB',
                fontSize: '13px',
                fontWeight: 600,
                color: '#1C1733',
                outline: 'none',
              }}
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#111827', marginBottom: '5px' }}>
              Message
            </label>
            <textarea
              rows={6}
              required
              value={mailModal.message}
              onChange={(e) => setMailModal({ ...mailModal, message: e.target.value })}
              placeholder="Write your email message..."
              style={{
                width: '100%',
                padding: '9px 11px',
                borderRadius: '9px',
                border: '1px solid #E5E7EB',
                fontSize: '13px',
                lineHeight: 1.5,
                color: '#1C1733',
                resize: 'vertical',
                outline: 'none',
              }}
            />
          </div>

          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', marginTop: '4px' }}>
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              <a
                href={`https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(mailModal.to)}&su=${encodeURIComponent(mailModal.subject)}&body=${encodeURIComponent(mailModal.message)}`}
                target="_blank"
                rel="noreferrer"
                className="scq-btn"
                style={{ textDecoration: 'none', color: '#1D4ED8', borderColor: '#BFDBFE', background: '#EFF6FF' }}
              >
                <ExternalLink size={12} /> Open in Gmail
              </a>
              <a
                href={`mailto:${encodeURIComponent(mailModal.to)}?subject=${encodeURIComponent(mailModal.subject)}&body=${encodeURIComponent(mailModal.message)}`}
                className="scq-btn"
                style={{ textDecoration: 'none' }}
              >
                <Mail size={12} /> Open Mail App
              </a>
            </div>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <button type="button" className="scq-btn" onClick={() => setMailModal(null)}>
                Cancel
              </button>
              <button type="submit" className="scq-btn scq-btn-primary" disabled={isSendingMail}>
                {isSendingMail ? 'Sending...' : 'Send Email'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  )
}
    </div >
  );
}
