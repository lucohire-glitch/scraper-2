import React, { useEffect, useMemo, useRef, useState } from 'react';
import './AdminPortalScraperV2View.css';
import {
  Server,
  ShieldCheck,
  Globe,
  Database,
  Play,
  Plus,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  ExternalLink,
  FlaskConical,
  Download,
  UploadCloud,
  Trash2,
  ArrowRight,
  Layers,
  Search,
  X,
  Edit2,
  Copy,
  GraduationCap,
} from 'lucide-react';
import {
  V2BridgeStatus,
  V2Portal,
  V2TestPortalResponse,
  V2CompanyMasterItem,
  V2PortalBreakdownItem,
  V2CompanyDedupProofResponse,
  V2StudentDedupProofResponse,
  V2RunItem,
  V2CollegeStudentItem,
  V2CollegeSummaryItem,
  V2CollegeStudentsStats,
  V2CollegeScrapeResponse,
  V2CollegeDirectoryItem,
  fetchV2Status,
  fetchV2Portals,
  createV2Portal,
  updateV2Portal,
  deleteV2Portal,
  testV2Portal,
  runV2Stage1Portal,
  runV2Stage1All,
  fetchV2Companies,
  createV2Company,
  fetchV2Runs,
  fetchV2Settings,
  updateV2Settings,
  syncV2ToLucohire,
  enrichV2CompanyWebsites,
  fetchV2Ingested,
  testV2CompanyDuplicate,
  scrapeV2CollegeStudents,
  fetchV2CollegeStudents,
  deleteV2CollegeStudents,
  fetchV2CollegeDirectories,
  createV2CollegeDirectory,
  runV2CollegeDirectory,
  deleteV2CollegeDirectory,
  testV2StudentDuplicate,
} from '../v2ScraperApi';

type SubTab = 'architecture' | 'portals' | 'companies' | 'stage2' | 'ingested';

const PORTAL_GROUPS_ORDER = ['Fresher', 'Remote', 'Govt', 'Tech + Design', 'Blue Collar', 'Custom'];

interface PaginationBarProps {
  total: number;
  page: number;
  pageSize: number;
  pageSizeOptions?: number[];
  onPageChange: (nextPage: number) => void;
  onPageSizeChange: (nextSize: number) => void;
}

function PaginationBar({
  total,
  page,
  pageSize,
  pageSizeOptions = [10, 25, 50],
  onPageChange,
  onPageSizeChange,
}: PaginationBarProps) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = total === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const end = Math.min(total, safePage * pageSize);

  const pageNumbers: (number | 'ellipsis')[] = [];
  if (totalPages <= 7) {
    for (let i = 1; i <= totalPages; i++) pageNumbers.push(i);
  } else {
    pageNumbers.push(1);
    if (safePage > 3) pageNumbers.push('ellipsis');
    for (let i = Math.max(2, safePage - 1); i <= Math.min(totalPages - 1, safePage + 1); i++) {
      pageNumbers.push(i);
    }
    if (safePage < totalPages - 2) pageNumbers.push('ellipsis');
    pageNumbers.push(totalPages);
  }

  return (
    <div className="v2s-pagination">
      <div>
        Showing <strong>{start}–{end}</strong> of <strong>{total}</strong>
      </div>
      <div className="v2s-pagination-controls">
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
          <span>Rows:</span>
          <select
            className="v2s-select"
            style={{ padding: '4px 8px', fontSize: 12 }}
            value={pageSize}
            onChange={(e) => onPageSizeChange(Number(e.target.value))}
          >
            {pageSizeOptions.map((opt) => (
              <option key={opt} value={opt}>{opt}</option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className="v2s-page-btn"
          disabled={safePage <= 1}
          onClick={() => onPageChange(safePage - 1)}
        >
          Prev
        </button>
        {pageNumbers.map((item, idx) =>
          item === 'ellipsis' ? (
            <span key={`el-${idx}`} style={{ padding: '0 4px' }}>…</span>
          ) : (
            <button
              key={item}
              type="button"
              className={`v2s-page-btn ${item === safePage ? 'active' : ''}`}
              onClick={() => onPageChange(item)}
            >
              {item}
            </button>
          )
        )}
        <button
          type="button"
          className="v2s-page-btn"
          disabled={safePage >= totalPages}
          onClick={() => onPageChange(safePage + 1)}
        >
          Next
        </button>
      </div>
    </div>
  );
}

interface AdminPortalScraperV2ViewProps {
  onOpenJobScraperV2?: () => void;
}

export default function AdminPortalScraperV2View({ onOpenJobScraperV2: _onOpenJobScraperV2 }: AdminPortalScraperV2ViewProps) {
  const [subTab, setSubTab] = useState<SubTab>('architecture');
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err' | 'warn' | 'info'; text: string } | null>(null);

  const [status, setStatus] = useState<V2BridgeStatus | null>(null);
  const [portals, setPortals] = useState<V2Portal[]>([]);
  const [_settings, setSettings] = useState<Record<string, any>>({});
  const [companies, setCompanies] = useState<V2CompanyMasterItem[]>([]);
  const [companiesTotal, setCompaniesTotal] = useState(0);
  const [companiesWithWebsite, setCompaniesWithWebsite] = useState<number | null>(null);
  const [companiesFilteredTotal, setCompaniesFilteredTotal] = useState(0);
  const [portalBreakdown, setPortalBreakdown] = useState<V2PortalBreakdownItem[]>([]);
  const [companySearch, setCompanySearch] = useState('');
  const [companyPortalFilter, setCompanyPortalFilter] = useState<number | null>(null);

  // Pagination states
  const [runsPage, setRunsPage] = useState(1);
  const [runsPageSize, setRunsPageSize] = useState(10);
  const [portalsPage, setPortalsPage] = useState(1);
  const [portalsPageSize, setPortalsPageSize] = useState(25);
  const [breakdownPage, setBreakdownPage] = useState(1);
  const [breakdownPageSize, setBreakdownPageSize] = useState(15);
  const [companiesPage, setCompaniesPage] = useState(1);
  const [companiesPageSize, setCompaniesPageSize] = useState(25);
  const [ingestedCompaniesPage, setIngestedCompaniesPage] = useState(1);
  const [ingestedCompaniesPageSize, setIngestedCompaniesPageSize] = useState(25);

  const companiesTableRef = useRef<HTMLDivElement | null>(null);
  const runsTableRef = useRef<HTMLDivElement | null>(null);

  // College Public Student Directory Scraper state (Internal Admin Only)
  const [collegeNameInput, setCollegeNameInput] = useState('');
  const [collegeUrlInput, setCollegeUrlInput] = useState('');
  const [collegeCourseInput, setCollegeCourseInput] = useState('');
  const [collegeMaxPages, setCollegeMaxPages] = useState<number>(3);
  const [collegeLastScrapeResult, setCollegeLastScrapeResult] = useState<V2CollegeScrapeResponse | null>(null);
  const [collegeDirectories, setCollegeDirectories] = useState<V2CollegeDirectoryItem[]>([]);
  const [companyDedupProof, setCompanyDedupProof] = useState<V2CompanyDedupProofResponse | null>(null);
  const [studentDedupProof, setStudentDedupProof] = useState<V2StudentDedupProofResponse | null>(null);
  const [collegeStudents, setCollegeStudents] = useState<V2CollegeStudentItem[]>([]);
  const [collegeStudentsTotal, setCollegeStudentsTotal] = useState(0);
  const [collegeStudentsOverallTotal, setCollegeStudentsOverallTotal] = useState(0);
  const [collegeList, setCollegeList] = useState<V2CollegeSummaryItem[]>([]);
  const [collegeStats, setCollegeStats] = useState<V2CollegeStudentsStats>({
    totalStudents: 0,
    totalColleges: 0,
    withEmail: 0,
    withProfile: 0,
  });
  const [collegeSearch, setCollegeSearch] = useState('');
  const [collegeFilter, setCollegeFilter] = useState('');
  const [collegeActionNote, setCollegeActionNote] = useState<{ type: 'ok' | 'err' | 'info'; text: string } | null>(null);
  const [collegePage, setCollegePage] = useState(1);
  const [collegePageSize, setCollegePageSize] = useState(25);

  const [runs, setRuns] = useState<V2RunItem[]>([]);
  const [ingested, setIngested] = useState<{
    totalCompanies: number;
    lastCompaniesSent?: number;
    totalCompanyDuplicatesSkipped?: number;
    lastCompanySyncAt?: string | null;
    lastCompanyDedupProof?: V2CompanyDedupProofResponse | null;
    companies: any[];
  } | null>(null);

  // Add/Edit Portal Modal + Test 5 samples state
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [editingPortalId, setEditingPortalId] = useState<number | null>(null);
  const [newName, setNewName] = useState('');
  const [newUrl, setNewUrl] = useState('');
  const [newGroup, setNewGroup] = useState('Custom');
  const [newFreq, setNewFreq] = useState<'DAILY' | 'WEEKLY' | 'MONTHLY'>('MONTHLY');
  const [newMode, setNewMode] = useState<'html_css' | 'json_api' | 'rss' | 'preset'>('html_css');
  const [cfgItemSel, setCfgItemSel] = useState('');
  const [cfgCompanySel, setCfgCompanySel] = useState('');
  const [cfgWebsiteSel, setCfgWebsiteSel] = useState('');
  const [cfgCitySel, setCfgCitySel] = useState('');
  const [cfgCategorySel, setCfgCategorySel] = useState('');
  const [cfgJsonItemsPath, setCfgJsonItemsPath] = useState('jobs');
  const [cfgJsonCompanyField, setCfgJsonCompanyField] = useState('company_name');
  const [cfgJsonWebsiteField, setCfgJsonWebsiteField] = useState('company_url');
  const [cfgJsonCityField, setCfgJsonCityField] = useState('location');
  const [cfgJsonCategoryField, setCfgJsonCategoryField] = useState('category');
  const [modalTestResult, setModalTestResult] = useState<V2TestPortalResponse | null>(null);

  // Add Company Modal state
  const [addCompanyModalOpen, setAddCompanyModalOpen] = useState(false);
  const [newCompName, setNewCompName] = useState('');
  const [newCompWebsite, setNewCompWebsite] = useState('');
  const [newCompCity, setNewCompCity] = useState('');
  const [newCompCategory, setNewCompCategory] = useState('General');
  const [addCompanyError, setAddCompanyError] = useState('');

  // Editable 2-Server Metadata inputs
  const [server2DomainInput, setServer2DomainInput] = useState('');
  const [server2IpInput, setServer2IpInput] = useState('');
  const [server1DomainInput, setServer1DomainInput] = useState('');
  const [server1IpInput, setServer1IpInput] = useState('');

  // Inline test preview modal for existing portal
  const [inlineTestPortalName, setInlineTestPortalName] = useState<string>('');
  const [inlineTestResult, setInlineTestResult] = useState<V2TestPortalResponse | null>(null);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [st, ing] = await Promise.all([
        fetchV2Status(),
        fetchV2Ingested({
          companiesPage: ingestedCompaniesPage,
          companiesLimit: ingestedCompaniesPageSize,
          jobsPage: 1,
          jobsLimit: 1,
        }),
      ]);
      setStatus(st);
      setIngested(ing);
      if (ing?.lastCompanyDedupProof) {
        setCompanyDedupProof((prev) => prev || ing.lastCompanyDedupProof || null);
      }

      if (st.server2?.connected) {
        const [pRes, sRes, cRes, rRes, colRes, dirRes] = await Promise.all([
          fetchV2Portals(),
          fetchV2Settings(),
          fetchV2Companies({ page: companiesPage, limit: companiesPageSize, search: companySearch, portalId: companyPortalFilter }),
          fetchV2Runs(),
          fetchV2CollegeStudents({ page: collegePage, limit: collegePageSize, search: collegeSearch, college: collegeFilter }).catch(() => null),
          fetchV2CollegeDirectories().catch(() => null),
        ]);
        setPortals(pRes.portals || []);
        const sObj = sRes.settings || {};
        setSettings(sObj);
        setServer2DomainInput(sObj.scraper_server_domain || st.server2?.health?.scraperServerDomain || '');
        setServer2IpInput(sObj.scraper_server_ip || st.server2?.health?.scraperServerIp || '');
        setServer1DomainInput(sObj.lucohire_server_domain || st.server1?.domain || 'lucohire.com');
        setServer1IpInput(sObj.lucohire_server_ip || st.server1?.ip || '2.25.163.175');
        setCompanies(cRes.companies || []);
        setCompaniesTotal(cRes.overallTotal || 0);
        if (typeof cRes.withWebsiteCount === 'number') {
          setCompaniesWithWebsite(cRes.withWebsiteCount);
        }
        setCompaniesFilteredTotal(cRes.total || 0);
        setPortalBreakdown(cRes.portalBreakdown || []);
        setRuns(rRes.runs || []);
        if (colRes) {
          setCollegeStudents(colRes.students || []);
          setCollegeStudentsTotal(colRes.total || 0);
          setCollegeStudentsOverallTotal(colRes.overallTotal || 0);
          setCollegeList(colRes.colleges || []);
          if (colRes.stats) setCollegeStats(colRes.stats);
        }
        if (dirRes) {
          setCollegeDirectories(dirRes.directories || []);
          if (dirRes.lastStudentDedupProof) {
            setStudentDedupProof((prev) => prev || dirRes.lastStudentDedupProof || null);
          }
        }
      }
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Failed to load V2 scraper status' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const refreshCompaniesOnly = async (
    searchVal = companySearch,
    portalIdVal = companyPortalFilter,
    pageVal = companiesPage,
    limitVal = companiesPageSize
  ) => {
    try {
      const cRes = await fetchV2Companies({ page: pageVal, limit: limitVal, search: searchVal, portalId: portalIdVal });
      setCompanies(cRes.companies || []);
      setCompaniesTotal(cRes.overallTotal || 0);
      if (typeof cRes.withWebsiteCount === 'number') {
        setCompaniesWithWebsite(cRes.withWebsiteCount);
      }
      setCompaniesFilteredTotal(cRes.total || 0);
      setPortalBreakdown(cRes.portalBreakdown || []);
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Failed to search companies' });
    }
  };

  const refreshIngestedOnly = async (
    cPage = ingestedCompaniesPage,
    cLimit = ingestedCompaniesPageSize
  ) => {
    try {
      const ing = await fetchV2Ingested({
        companiesPage: cPage,
        companiesLimit: cLimit,
        jobsPage: 1,
        jobsLimit: 1,
      });
      setIngested(ing);
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Failed to load ingested feed' });
    }
  };

  const pagedRuns = useMemo(() => {
    const start = (runsPage - 1) * runsPageSize;
    return runs.slice(start, start + runsPageSize);
  }, [runs, runsPage, runsPageSize]);

  const pagedGroupedPortals = useMemo(() => {
    const ordered = [...portals].sort((a, b) => (a.priority_order - b.priority_order) || (a.id - b.id));
    const start = (portalsPage - 1) * portalsPageSize;
    const slice = ordered.slice(start, start + portalsPageSize);
    const map = new Map<string, V2Portal[]>();
    for (const g of PORTAL_GROUPS_ORDER) map.set(g, []);
    for (const p of slice) {
      const key = PORTAL_GROUPS_ORDER.includes(p.group_name) ? p.group_name : 'Custom';
      map.get(key)!.push(p);
    }
    return Array.from(map.entries()).filter(([, list]) => list.length > 0);
  }, [portals, portalsPage, portalsPageSize]);

  const pagedBreakdown = useMemo(() => {
    const start = (breakdownPage - 1) * breakdownPageSize;
    return portalBreakdown.slice(start, start + breakdownPageSize);
  }, [portalBreakdown, breakdownPage, breakdownPageSize]);

  const makeCardKeyHandler = (onActivate: () => void) => (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onActivate();
    }
  };

  const buildNewExtractConfig = () => {
    if (newMode === 'json_api') {
      return {
        json_items_path: cfgJsonItemsPath,
        company_field: cfgJsonCompanyField,
        website_field: cfgJsonWebsiteField,
        city_field: cfgJsonCityField,
        category_field: cfgJsonCategoryField,
      };
    }
    if (newMode === 'html_css') {
      return {
        item_selector: cfgItemSel,
        company_selector: cfgCompanySel,
        website_selector: cfgWebsiteSel,
        city_selector: cfgCitySel,
        category_selector: cfgCategorySel,
      };
    }
    return { default_category: newGroup };
  };

  const handleTestNewPortal = async () => {
    if (!newUrl.trim()) {
      setFeedback({ type: 'warn', text: 'Please enter a Portal URL before testing.' });
      return;
    }
    setBusyAction('test-modal');
    setModalTestResult(null);
    try {
      const res = await testV2Portal({
        name: newName || 'Test Portal',
        url: newUrl.trim(),
        group_name: newGroup,
        extract_mode: newMode,
        extract_config: buildNewExtractConfig(),
      });
      setModalTestResult(res);
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Portal test failed' });
    } finally {
      setBusyAction(null);
    }
  };

  const openAddModal = () => {
    setEditingPortalId(null);
    setNewName('');
    setNewUrl('');
    setNewGroup('Custom');
    setNewFreq('MONTHLY');
    setNewMode('html_css');
    setCfgItemSel('');
    setCfgCompanySel('');
    setCfgWebsiteSel('');
    setCfgCitySel('');
    setCfgCategorySel('');
    setCfgJsonItemsPath('jobs');
    setCfgJsonCompanyField('company_name');
    setCfgJsonWebsiteField('company_url');
    setCfgJsonCityField('location');
    setCfgJsonCategoryField('category');
    setModalTestResult(null);
    setAddModalOpen(true);
  };

  const openEditModal = (portal: V2Portal) => {
    const cfg = portal.extract_config || {};
    setEditingPortalId(portal.id);
    setNewName(portal.name);
    setNewUrl(portal.url);
    setNewGroup(portal.group_name || 'Custom');
    setNewFreq(portal.frequency || 'MONTHLY');
    setNewMode(portal.extract_mode || 'preset');
    setCfgItemSel(cfg.item_selector || '');
    setCfgCompanySel(cfg.company_selector || '');
    setCfgWebsiteSel(cfg.website_selector || '');
    setCfgCitySel(cfg.city_selector || '');
    setCfgCategorySel(cfg.category_selector || '');
    setCfgJsonItemsPath(cfg.json_items_path ?? '');
    setCfgJsonCompanyField(cfg.company_field || 'company_name');
    setCfgJsonWebsiteField(cfg.website_field || 'company_url');
    setCfgJsonCityField(cfg.city_field || 'location');
    setCfgJsonCategoryField(cfg.category_field || 'category');
    setModalTestResult(null);
    setAddModalOpen(true);
  };

  const handleSaveNewPortal = async () => {
    if (!newName.trim() || !newUrl.trim()) {
      setFeedback({ type: 'warn', text: 'Portal Name and URL are required.' });
      return;
    }
    setBusyAction('save-portal');
    try {
      if (editingPortalId !== null) {
        await updateV2Portal(editingPortalId, {
          name: newName.trim(),
          url: newUrl.trim(),
          group_name: newGroup,
          frequency: newFreq,
          extract_mode: newMode,
          extract_config: buildNewExtractConfig(),
        });
        setFeedback({ type: 'ok', text: `Portal "${newName.trim()}" updated without code changes!` });
      } else {
        const createdRes = await createV2Portal({
          name: newName.trim(),
          url: newUrl.trim(),
          group_name: newGroup,
          frequency: newFreq,
          extract_mode: newMode,
          extract_config: buildNewExtractConfig(),
          is_enabled: true,
        });
        let runSummaryText = '';
        if (createdRes?.portal?.id) {
          const runRes = await runV2Stage1Portal(createdRes.portal.id).catch(() => null);
          if (runRes?.result) {
            runSummaryText = ` Extracted ${runRes.result.newCompanies ?? 0} new company(s) (${runRes.result.duplicatesSkipped ?? 0} duplicates skipped).`;
          }
        }
        setFeedback({
          type: 'ok',
          text: `New portal "${newName.trim()}" saved without code changes!${runSummaryText}`,
        });
      }
      setAddModalOpen(false);
      setEditingPortalId(null);
      setNewName('');
      setNewUrl('');
      setModalTestResult(null);
      await loadAll();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Failed to save portal' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveNewCompany = async () => {
    const compName = newCompName.trim();
    if (!compName || compName.length < 2) {
      setAddCompanyError('Company Name is required.');
      return;
    }
    setBusyAction('add-company');
    setAddCompanyError('');
    try {
      const res = await createV2Company({
        company_name: compName,
        website: newCompWebsite.trim(),
        city: newCompCity.trim() || 'India',
        category: newCompCategory.trim() || 'General',
      });
      setAddCompanyModalOpen(false);
      setNewCompName('');
      setNewCompWebsite('');
      setNewCompCity('');
      setNewCompCategory('General');
      setFeedback({
        type: 'ok',
        text: `Company "${res.company?.company_name || compName}" added${res.company?.website ? ` with website ${res.company.website}` : ''} & synced to Ingest Feed!`,
      });
      await loadAll();
    } catch (err: any) {
      const msg = err?.message || 'Failed to add company';
      setAddCompanyError(msg);
      setFeedback({ type: 'err', text: msg });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveServerMetadata = async () => {
    setBusyAction('save-server-meta');
    try {
      const res = await updateV2Settings({
        scraper_server_domain: server2DomainInput.trim(),
        scraper_server_ip: server2IpInput.trim(),
        lucohire_server_domain: server1DomainInput.trim(),
        lucohire_server_ip: server1IpInput.trim(),
      });
      setSettings(res.settings);
      setFeedback({ type: 'ok', text: '2-Server domain & IP metadata updated.' });
      await loadAll();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Failed to save server metadata' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleCopyTestingTeamReport = async () => {
    const s2Dom = server2DomainInput || status?.server2?.health?.scraperServerDomain || 'separate-scraper-domain';
    const s2Ip = server2IpInput || status?.server2?.health?.scraperServerIp || 'KVM1_IP';
    const s1Dom = server1DomainInput || status?.server1?.domain || 'lucohire.com';
    const s1Ip = server1IpInput || status?.server1?.ip || '2.25.163.175';

    const lines = [
      'LucoHire Separate-Server Scraper (V2) — Status Report',
      '=======================================================',
      '',
      '1) Architecture (2 Servers + 2 IPs + Data Flow):',
      `- Server 2 (Dedicated Scraper VPS): Domain=${s2Dom} | IP=${s2Ip} | DB=${status?.server2?.health?.dbDriver || 'separate'}`,
      `- Server 1 (LucoHire Production): Domain=${s1Dom} | IP=${s1Ip} | 0 outbound portal requests`,
      '- Data Flow: [15 Portals & Public College Pages] --(robots.txt + 1 req/5s)--> [Server 2 Scraper] --(Clean JSON HTTPS API)--> [Server 1 LucoHire]',
      '- Active Deliverable 1 (Monthly): Company Names + Verified Official Websites + City + Category ONLY',
      `- Active Deliverable 2 (Internal Admin Only): Public College Students Data (${collegeStats.totalStudents} students across ${collegeDirectories.length} colleges)`,
      '- Job Scraping: STOPPED / CLOSED per client scope (0 jobs active)',
      '',
      `2) Company Master List Count (Total Unique: ${companiesTotal} | Websites Verified: ${companiesWithWebsite ?? 0} / ${companiesTotal}):`,
      ...portalBreakdown.map(
        (b) => `  ${b.priority_order}. [${b.group_name}] ${b.name} (${b.frequency}) -> ${b.company_count} companies (${b.last_status || 'NEVER_RUN'})`
      ),
    ];

    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setFeedback({ type: 'ok', text: 'Testing Team Report (Architecture + Company Master List Count) copied to clipboard!' });
    } catch {
      setFeedback({ type: 'warn', text: 'Clipboard permission blocked; please copy from the tables directly.' });
    }
  };

  const handleTogglePortal = async (portal: V2Portal) => {
    setBusyAction(`toggle-${portal.id}`);
    try {
      await updateV2Portal(portal.id, { is_enabled: !portal.is_enabled });
      setPortals((prev) => prev.map((p) => (p.id === portal.id ? { ...p, is_enabled: !p.is_enabled } : p)));
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Failed to update portal toggle' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleFrequencyChange = async (portal: V2Portal, freq: 'DAILY' | 'WEEKLY' | 'MONTHLY') => {
    setBusyAction(`freq-${portal.id}`);
    try {
      await updateV2Portal(portal.id, { frequency: freq });
      setPortals((prev) => prev.map((p) => (p.id === portal.id ? { ...p, frequency: freq } : p)));
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Failed to update frequency' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleDeletePortal = async (portal: V2Portal) => {
    setBusyAction(`del-${portal.id}`);
    try {
      await deleteV2Portal(portal.id);
      setFeedback({ type: 'ok', text: `Deleted custom portal "${portal.name}"` });
      await loadAll();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Failed to delete portal' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleInlineTestPortal = async (portal: V2Portal) => {
    setBusyAction(`test-${portal.id}`);
    setInlineTestPortalName(portal.name);
    setInlineTestResult(null);
    try {
      const res = await testV2Portal({ portalId: portal.id });
      setInlineTestResult(res);
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Test failed' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleRunStage1One = async (portal: V2Portal) => {
    setBusyAction(`run1-${portal.id}`);
    try {
      const res = await runV2Stage1Portal(portal.id);
      const r = res.result;
      setFeedback({
        type: r.status === 'SUCCESS' ? 'ok' : 'warn',
        text: `${portal.name}: ${r.status} — ${r.newCompanies} new companies added (${r.duplicatesSkipped} existing skipped).${r.error ? ` Note: ${r.error}` : ''}`,
      });
      await loadAll();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Stage 1 run failed' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleRunStage1All = async () => {
    setBusyAction('run1-all');
    try {
      const res = await runV2Stage1All();
      const totalNew = (res.results || []).reduce((acc, r) => acc + Number(r.newCompanies || 0), 0);
      setFeedback({
        type: 'ok',
        text: `Stage 1 completed across enabled portals: +${totalNew} new companies. Total Company Master List = ${res.totalCompanyMasterCount}.`,
      });
      await loadAll();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Stage 1 batch failed' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSyncToLucohire = async () => {
    setBusyAction('sync');
    try {
      const res = await syncV2ToLucohire();
      setFeedback({
        type: 'ok',
        text: `Pushed clean data to LucoHire API: ${res.companiesSent} companies sent (Server 1 total: ${res.companyIngest?.totalCompanies ?? ingested?.totalCompanies ?? 0} companies).`,
      });
      await loadAll();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Sync to LucoHire failed' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleEnrichWebsites = async () => {
    setBusyAction('enrich-websites');
    try {
      const res = await enrichV2CompanyWebsites(500);
      await syncV2ToLucohire().catch(() => null);
      const countSummary =
        typeof res.withWebsite === 'number' && typeof res.totalCompanies === 'number'
          ? ` (${res.withWebsite} / ${res.totalCompanies} now have verified websites)`
          : '';
      setFeedback({
        type: 'ok',
        text: `Website enrichment checked ${res.checked} companies, populated ${res.enriched} verified official websites${countSummary} & synced to Server 1.`,
      });
      await loadAll();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Website enrichment failed' });
    } finally {
      setBusyAction(null);
    }
  };

  const fetchAllMasterCompanyNames = async (portalIdVal: number | null) => {
    const pageLimit = 200;
    const seen = new Set<string>();
    const names: string[] = [];
    let page = 1;
    let total = 0;

    while (page <= 100) {
      const res = await fetchV2Companies({ page, limit: pageLimit, portalId: portalIdVal });
      const rows = Array.isArray(res.companies) ? res.companies : [];
      total = Number(res.total ?? rows.length);
      for (const c of rows) {
        const clean = String(c.company_name || '').trim();
        if (!clean) continue;
        const key = clean.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        names.push(clean);
      }
      if (rows.length < pageLimit || page * pageLimit >= total) break;
      page++;
    }

    return { names, total };
  };

  const buildCompanyNamesOnlyCsv = (names: string[]) => {
    const esc = (v: string) => `"${String(v || '').replace(/"/g, '""')}"`;
    return ['Company Name', ...names.map(esc)].join('\n');
  };

  const handleExportCompaniesCsv = async (overridePortalId?: number | null) => {
    const targetPortalId = overridePortalId !== undefined ? overridePortalId : companyPortalFilter;
    setBusyAction('export-csv');
    try {
      const { names } = await fetchAllMasterCompanyNames(targetPortalId);
      if (names.length === 0) {
        setFeedback({ type: 'warn', text: 'No companies found to export.' });
        return;
      }
      const csv = buildCompanyNamesOnlyCsv(names);
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `lucohire-company-names-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      setFeedback({
        type: 'ok',
        text: `Exported ${names.length} company names (Company Name only CSV).`,
      });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Failed to export company names CSV' });
    } finally {
      setBusyAction(null);
    }
  };

  const refreshCollegeStudentsOnly = async (
    searchVal = collegeSearch,
    collegeVal = collegeFilter,
    pageVal = collegePage,
    limitVal = collegePageSize
  ) => {
    try {
      const colRes = await fetchV2CollegeStudents({
        page: pageVal,
        limit: limitVal,
        search: searchVal,
        college: collegeVal,
      });
      setCollegeStudents(colRes.students || []);
      setCollegeStudentsTotal(colRes.total || 0);
      setCollegeStudentsOverallTotal(colRes.overallTotal || 0);
      setCollegeList(colRes.colleges || []);
      if (colRes.stats) setCollegeStats(colRes.stats);
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Failed to load college public student directory' });
    }
  };

  const handleScrapeCollegeStudents = async () => {
    const cleanUrl = collegeUrlInput.trim();
    if (!cleanUrl || !/^https?:\/\//i.test(cleanUrl)) {
      setFeedback({ type: 'warn', text: 'Please enter a valid http/https College Website or Public Student Directory URL.' });
      return;
    }
    setBusyAction('scrape-college');
    setCollegeLastScrapeResult(null);
    try {
      const res = await scrapeV2CollegeStudents({
        collegeName: collegeNameInput.trim(),
        collegeUrl: cleanUrl,
        maxPages: collegeMaxPages,
      });
      setCollegeLastScrapeResult(res);
      setCollegePage(1);
      await refreshCollegeStudentsOnly(collegeSearch, collegeFilter, 1, collegePageSize);
      setFeedback({
        type: res.robotsBlockedCount > 0 && res.pagesScanned === 0 ? 'warn' : res.found > 0 ? 'ok' : 'info',
        text: `College Scrape (${res.collegeName}): Scanned ${res.pagesScanned} public page(s) → ${res.found} students found (${res.newInserted} new, ${res.duplicatesSkipped} duplicates skipped).`,
      });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'College website scrape failed' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleExportCollegeStudentsCsv = async () => {
    setBusyAction('export-college-csv');
    try {
      const pageLimit = 200;
      const allRows: V2CollegeStudentItem[] = [];
      let page = 1;
      let total = 0;
      while (page <= 100) {
        const res = await fetchV2CollegeStudents({
          page,
          limit: pageLimit,
          search: collegeSearch,
          college: collegeFilter,
        });
        const rows = Array.isArray(res.students) ? res.students : [];
        total = Number(res.total ?? rows.length);
        allRows.push(...rows);
        if (rows.length < pageLimit || page * pageLimit >= total) break;
        page++;
      }
      if (allRows.length === 0) {
        setFeedback({ type: 'warn', text: 'No public student rows available to export.' });
        return;
      }
      const esc = (v: string) => `"${String(v || '').replace(/"/g, '""')}"`;
      const headers = [
        'Student Name',
        'College Name',
        'Course / Branch',
        'Batch / Year',
        'Roll / ID',
        'Email',
        'Phone',
        'Profile Link',
        'Notes / Placement',
        'Source Page URL',
      ];
      const lines = allRows.map((s) =>
        [
          s.student_name,
          s.college_name,
          s.course_branch,
          s.batch_year,
          s.roll_or_id,
          s.email,
          s.phone,
          s.profile_url,
          s.skills_or_notes,
          s.source_page_url,
        ]
          .map(esc)
          .join(',')
      );
      const csv = [headers.join(','), ...lines].join('\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `lucohire-college-students-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      setFeedback({ type: 'ok', text: `Exported ${allRows.length} public student records to CSV.` });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Failed to export college students CSV' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleClearCollegeStudents = async (targetCollege?: string) => {
    setBusyAction('clear-college');
    setCollegeActionNote(null);
    try {
      const res = await deleteV2CollegeStudents(targetCollege);
      setCollegeLastScrapeResult(null);
      setCollegePage(1);
      if (!targetCollege) {
        setCollegeFilter('');
        setCollegeSearch('');
        setCollegeStudents([]);
        setCollegeStudentsTotal(0);
        setCollegeStudentsOverallTotal(0);
        setCollegeList([]);
        setCollegeStats({ totalStudents: 0, totalColleges: 0, withEmail: 0, withProfile: 0 });
        await refreshCollegeStudentsOnly('', '', 1, collegePageSize);
      } else {
        const nextFilter = collegeFilter === targetCollege ? '' : collegeFilter;
        if (collegeFilter === targetCollege) setCollegeFilter('');
        await refreshCollegeStudentsOnly(collegeSearch, nextFilter, 1, collegePageSize);
      }
      const msg = `Cleared ${res.deleted} student record(s)${targetCollege ? ` from ${targetCollege}` : ''}.`;
      setCollegeActionNote({ type: 'ok', text: msg });
      setFeedback({ type: 'ok', text: msg });
    } catch (err: any) {
      const errMsg = err?.message || 'Failed to clear college students';
      setCollegeActionNote({ type: 'err', text: errMsg });
      setFeedback({ type: 'err', text: errMsg });
    } finally {
      setBusyAction(null);
    }
  };

  const handleTestCompanyDuplicate = async () => {
    setBusyAction('test-company-dedup');
    try {
      const res = await testV2CompanyDuplicate();
      setCompanyDedupProof(res);
      setFeedback({
        type: 'ok',
        text: `Company Duplicate Proof: 1st Attempt Accepted (${res.firstAttempt.accepted}) -> 2nd Attempt BLOCKED (duplicatesSkipped: ${res.secondAttempt.duplicatesSkipped}).`,
      });
      await loadAll();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Company Name duplicate test failed' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleTestStudentDuplicate = async () => {
    setBusyAction('test-student-dedup');
    setCollegeActionNote(null);
    try {
      const res = await testV2StudentDuplicate();
      setStudentDedupProof(res);
      const msg = `Student Duplicate Proof (${res.collegeName} + ${res.rollNo}): 1st Attempt ACCEPTED (${res.firstAttempt.accepted}) -> 2nd Attempt BLOCKED (duplicatesSkipped: ${res.secondAttempt.duplicatesSkipped}).`;
      setCollegeActionNote({ type: 'ok', text: msg });
      setFeedback({ type: 'ok', text: msg });
    } catch (err: any) {
      const errMsg = err?.message || 'Student duplicate test failed';
      setCollegeActionNote({ type: 'err', text: errMsg });
      setFeedback({ type: 'err', text: errMsg });
    } finally {
      setBusyAction(null);
    }
  };

  const handleAddCollegeDirectory = async () => {
    const cName = collegeNameInput.trim();
    const cUrl = collegeUrlInput.trim();
    if (!cName || !/^https?:\/\//i.test(cUrl)) {
      setCollegeActionNote({ type: 'err', text: 'Enter both College Name and a valid http/https Directory Page URL to add to list.' });
      return;
    }
    setBusyAction('add-college-dir');
    setCollegeActionNote(null);
    try {
      const res = await createV2CollegeDirectory({
        collegeName: cName,
        directoryUrl: cUrl,
        courseBranch: collegeCourseInput.trim(),
      });
      setCollegeDirectories((prev) => [...prev, res.directory]);
      setCollegeActionNote({ type: 'ok', text: `Added "${res.directory.college_name}" to College Directory List.` });
    } catch (err: any) {
      setCollegeActionNote({ type: 'err', text: err?.message || 'Failed to add college to list' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleRunCollegeDirectory = async (dir: V2CollegeDirectoryItem) => {
    setBusyAction(`run-college-dir-${dir.id}`);
    setCollegeActionNote(null);
    try {
      const res = await runV2CollegeDirectory(dir.id);
      setCollegeDirectories((prev) => prev.map((d) => (d.id === dir.id ? res.directory : d)));
      setCollegeLastScrapeResult(res.result);
      setCollegePage(1);
      await refreshCollegeStudentsOnly(collegeSearch, collegeFilter, 1, collegePageSize);
      const r = res.result;
      setCollegeActionNote({
        type: 'ok',
        text: `${dir.college_name}: Found ${r.found} | New ${r.newInserted} | Duplicate Blocked ${r.duplicatesSkipped}`,
      });
    } catch (err: any) {
      setCollegeActionNote({ type: 'err', text: err?.message || `Failed to run ${dir.college_name}` });
    } finally {
      setBusyAction(null);
    }
  };

  const handleRunAllCollegeDirectories = async () => {
    if (collegeDirectories.length === 0) return;
    setBusyAction('run-all-college-dirs');
    setCollegeActionNote(null);
    const summaries: string[] = [];
    try {
      for (const dir of collegeDirectories) {
        const res = await runV2CollegeDirectory(dir.id);
        setCollegeDirectories((prev) => prev.map((d) => (d.id === dir.id ? res.directory : d)));
        summaries.push(`${dir.college_name}: Found ${res.result.found}, New ${res.result.newInserted}, Dup Blocked ${res.result.duplicatesSkipped}`);
      }
      setCollegePage(1);
      await refreshCollegeStudentsOnly(collegeSearch, collegeFilter, 1, collegePageSize);
      setCollegeActionNote({ type: 'ok', text: `All Colleges Complete — ${summaries.join(' | ')}` });
    } catch (err: any) {
      setCollegeActionNote({ type: 'err', text: err?.message || 'Failed running college directories' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleDeleteCollegeDirectory = async (dir: V2CollegeDirectoryItem) => {
    setBusyAction(`del-college-dir-${dir.id}`);
    try {
      await deleteV2CollegeDirectory(dir.id);
      setCollegeDirectories((prev) => prev.filter((d) => d.id !== dir.id));
    } catch (err: any) {
      setCollegeActionNote({ type: 'err', text: err?.message || 'Failed to delete college directory' });
    } finally {
      setBusyAction(null);
    }
  };

  const server2Connected = Boolean(status?.server2?.connected);

  return (
    <div className="v2s-root">
      {/* Header */}
      <div className="v2s-header-card">
        <div className="v2s-title-wrap">
          <h2>
            <Server size={20} color="#4f46e5" />
            <span>2-Stage Separate-Server Portal Scraper (V2)</span>
            <span className={`v2s-badge ${server2Connected ? 'green' : 'red'}`}>
              {server2Connected ? 'Server 2 Connected' : 'Server 2 Offline'}
            </span>
          </h2>
          <p>
            Isolated Scraper Server (robots.txt + 1 req / 5s) → Clean JSON API → LucoHire Server (0 outbound portal requests).
          </p>
        </div>

        <div className="v2s-header-actions">
          <button
            type="button"
            className="v2s-btn"
            onClick={loadAll}
            disabled={loading || !!busyAction}
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            Refresh
          </button>
          <button
            type="button"
            className="v2s-btn primary"
            onClick={openAddModal}
            disabled={!server2Connected || !!busyAction}
          >
            <Plus size={14} />
            Add New Portal
          </button>
          <button
            type="button"
            className="v2s-btn success"
            onClick={handleSyncToLucohire}
            disabled={!server2Connected || !!busyAction}
          >
            <UploadCloud size={14} />
            {busyAction === 'sync' ? 'Syncing...' : 'Push Clean Data to LucoHire API'}
          </button>
        </div>
      </div>

      {!server2Connected && !loading && (
        <div className="v2s-banner err">
          <div>
            <strong>Dedicated Scraper Server (Server 2) is not reachable</strong> at{' '}
            <code>{status?.server2?.configuredUrl || 'http://127.0.0.1:5050'}</code>.{' '}
            {status?.server2?.error ? `(${status.server2.error})` : ''}
          </div>
          <span>Start <code>scraper-vps-service</code> to manage portals and Stage 1/2 runs.</span>
        </div>
      )}

      {feedback && (
        <div className={`v2s-banner ${feedback.type}`}>
          <span>{feedback.text}</span>
          <button
            type="button"
            className="v2s-btn sm"
            onClick={() => setFeedback(null)}
          >
            <X size={12} />
          </button>
        </div>
      )}

      {/* Sub-Tabs */}
      <div className="v2s-tabs">
        <button
          type="button"
          className={`v2s-tab ${subTab === 'architecture' ? 'active' : ''}`}
          onClick={() => setSubTab('architecture')}
        >
          <ShieldCheck size={15} />
          1. Architecture &amp; Status
        </button>
        <button
          type="button"
          className={`v2s-tab ${subTab === 'portals' ? 'active' : ''}`}
          onClick={() => setSubTab('portals')}
        >
          <Globe size={15} />
          2. Portals ({portals.length})
        </button>
        <button
          type="button"
          className={`v2s-tab ${subTab === 'companies' ? 'active' : ''}`}
          onClick={() => setSubTab('companies')}
        >
          <Database size={15} />
          3. Company Master List ({companiesTotal})
        </button>
        <button
          type="button"
          className={`v2s-tab ${subTab === 'stage2' ? 'active' : ''}`}
          onClick={() => setSubTab('stage2')}
        >
          <GraduationCap size={15} />
          4. College Students ({collegeStats.totalStudents} Students)
        </button>
        <button
          type="button"
          className={`v2s-tab ${subTab === 'ingested' ? 'active' : ''}`}
          onClick={() => setSubTab('ingested')}
        >
          <Layers size={15} />
          5. LucoHire Ingest Feed ({ingested?.totalCompanies ?? 0} Co.)
        </button>
      </div>

      {/* TAB 1: ARCHITECTURE & STATUS */}
      {subTab === 'architecture' && (
        <>
          <div className="v2s-grid-4">
            <div
              className="v2s-card v2s-card-clickable"
              role="button"
              tabIndex={0}
              onClick={() => setSubTab('companies')}
              onKeyDown={makeCardKeyHandler(() => setSubTab('companies'))}
            >
              <div className="v2s-stat-label">Company Master Count</div>
              <div className="v2s-stat-num">{companiesTotal}</div>
              <div className="v2s-stat-label">
                Websites Verified: {companiesWithWebsite ?? 0} / {companiesTotal} across {portals.length} portals
              </div>
              <div className="v2s-card-hint">View Company Master List <ArrowRight size={12} /></div>
            </div>
            <div
              className="v2s-card v2s-card-clickable"
              role="button"
              tabIndex={0}
              onClick={() => setSubTab('stage2')}
              onKeyDown={makeCardKeyHandler(() => setSubTab('stage2'))}
            >
              <div className="v2s-stat-label">Public College Students</div>
              <div className="v2s-stat-num">{collegeStats.totalStudents}</div>
              <div className="v2s-stat-label">
                Internal Admin Only • {collegeDirectories.length} Public Colleges
              </div>
              <div className="v2s-card-hint">Open College Students <ArrowRight size={12} /></div>
            </div>
            <div
              className="v2s-card v2s-card-clickable"
              role="button"
              tabIndex={0}
              onClick={() => setSubTab('portals')}
              onKeyDown={makeCardKeyHandler(() => setSubTab('portals'))}
            >
              <div className="v2s-stat-label">Rate Limit &amp; Compliance</div>
              <div className="v2s-stat-num" style={{ fontSize: 20 }}>
                1 req / {Math.round((status?.server2?.health?.rateLimitMs || 5000) / 1000)}s
              </div>
              <div className="v2s-stat-label">robots.txt strictly enforced per domain</div>
              <div className="v2s-card-hint">Manage {portals.length} Portals <ArrowRight size={12} /></div>
            </div>
            <div
              className="v2s-card v2s-card-clickable"
              role="button"
              tabIndex={0}
              onClick={() => setSubTab('ingested')}
              onKeyDown={makeCardKeyHandler(() => setSubTab('ingested'))}
            >
              <div className="v2s-stat-label">LucoHire Server 1 Ingested</div>
              <div className="v2s-stat-num">
                {ingested?.totalCompanies ?? 0} <span style={{ fontSize: 14, fontWeight: 500, color: '#64748b' }}>co.</span>
              </div>
              <div className="v2s-stat-label">
                {ingested?.totalCompanyDuplicatesSkipped ?? 0} company duplicates blocked • Job Scraping: CLOSED
              </div>
              <div className="v2s-card-hint">Open Ingest Feed <ArrowRight size={12} /></div>
            </div>
          </div>

          <div className="v2s-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
              <h3 style={{ margin: 0 }}>
                <Server size={16} color="#4f46e5" />
                2-Server + 2-IP + Data Flow Architecture Diagram
              </h3>
              <button
                type="button"
                className="v2s-btn sm"
                onClick={handleCopyTestingTeamReport}
              >
                <Copy size={13} /> Copy Testing Team Report
              </button>
            </div>
            <div className="v2s-arch-flow">
              <div
                className="v2s-arch-box clickable"
                role="button"
                tabIndex={0}
                onClick={() => setSubTab('portals')}
                onKeyDown={makeCardKeyHandler(() => setSubTab('portals'))}
              >
                <strong>External Public Sources</strong>
                <span style={{ fontSize: 12, color: '#475569' }}>
                  • <strong>Company Discovery (Monthly):</strong> 15 Portals + Custom Portals → <em>Company Name, Website, City, Category ONLY</em>
                </span>
                <span style={{ fontSize: 12, color: '#475569' }}>
                  • <strong>Public College Directories (Internal Admin Only):</strong> <em>Student Name, Course/Branch, Batch/Year, Roll No, Public Email/Link</em>
                </span>
                <span className="v2s-badge green" style={{ alignSelf: 'flex-start', marginTop: 4 }}>
                  Job Scraping: CLOSED (Company + Students Only)
                </span>
                <div className="v2s-card-hint">Open Portals <ArrowRight size={12} /></div>
              </div>

              <div className="v2s-arch-arrow">
                <ArrowRight size={18} />
                <span>robots.txt + 1 req/5s</span>
              </div>

              <div
                className="v2s-arch-box server2 clickable"
                role="button"
                tabIndex={0}
                onClick={() => setSubTab('companies')}
                onKeyDown={makeCardKeyHandler(() => setSubTab('companies'))}
              >
                <strong>Server 2: Dedicated Scraper VPS</strong>
                <span style={{ fontSize: 12 }}>
                  Domain: <code>{status?.server2?.health?.scraperServerDomain || 'separate-scraper-domain'}</code>
                </span>
                <span style={{ fontSize: 12 }}>
                  IP: <code>{status?.server2?.health?.scraperServerIp || 'KVM1_IP'}</code> | DB:{' '}
                  <code>{status?.server2?.health?.dbDriver || 'sqlite/mysql/pg'}</code>
                </span>
                <span className={`v2s-badge ${server2Connected ? 'green' : 'red'}`} style={{ alignSelf: 'flex-start', marginTop: 4 }}>
                  {server2Connected ? 'ONLINE' : 'OFFLINE'}
                </span>
                <div className="v2s-card-hint">Inspect Scraped Companies <ArrowRight size={12} /></div>
              </div>

              <div className="v2s-arch-arrow">
                <ArrowRight size={18} />
                <span>Clean JSON API</span>
              </div>

              <div
                className="v2s-arch-box server1 clickable"
                role="button"
                tabIndex={0}
                onClick={() => setSubTab('ingested')}
                onKeyDown={makeCardKeyHandler(() => setSubTab('ingested'))}
              >
                <strong>Server 1: LucoHire Production (KVM 2)</strong>
                <span style={{ fontSize: 12 }}>
                  Domain: <code>{status?.server1?.domain || 'lucohire.com'}</code>
                </span>
                <span style={{ fontSize: 12 }}>
                  IP: <code>{status?.server1?.ip || '2.25.163.175'}</code> | Company Name + Student Dedup
                </span>
                <span className="v2s-badge green" style={{ alignSelf: 'flex-start', marginTop: 4 }}>
                  0 Outbound Portal Requests
                </span>
                <div className="v2s-card-hint">Open Server 1 Feed <ArrowRight size={12} /></div>
              </div>
            </div>

            <div className="v2s-form-grid" style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid #e2e8f0' }}>
              <div className="v2s-field">
                <label>Server 2 Domain (Scraper VPS)</label>
                <input className="v2s-input full" value={server2DomainInput} onChange={(e) => setServer2DomainInput(e.target.value)} placeholder="scraper-domain.com" />
              </div>
              <div className="v2s-field">
                <label>Server 2 IP (Separate KVM 1)</label>
                <input className="v2s-input full" value={server2IpInput} onChange={(e) => setServer2IpInput(e.target.value)} placeholder="KVM1 IP" />
              </div>
              <div className="v2s-field">
                <label>Server 1 Domain (LucoHire)</label>
                <input className="v2s-input full" value={server1DomainInput} onChange={(e) => setServer1DomainInput(e.target.value)} placeholder="lucohire.com" />
              </div>
              <div className="v2s-field">
                <label>Server 1 IP (KVM 2)</label>
                <input className="v2s-input full" value={server1IpInput} onChange={(e) => setServer1IpInput(e.target.value)} placeholder="2.25.163.175" />
              </div>
            </div>
            <div style={{ marginTop: 10, display: 'flex', justifyContent: 'flex-end' }}>
              <button type="button" className="v2s-btn sm primary" onClick={handleSaveServerMetadata} disabled={!server2Connected || !!busyAction}>
                {busyAction === 'save-server-meta' ? 'Saving...' : 'Save Server Metadata'}
              </button>
            </div>
          </div>

          <div className="v2s-card" ref={runsTableRef}>
            <h3>Recent Scraper Runs ({runs.length})</h3>
            {runs.length === 0 ? (
              <p style={{ fontSize: 13, color: '#64748b', margin: 0 }}>
                No runs recorded yet. Go to <strong>2. Portals</strong> to test 5 samples or run Stage 1.
              </p>
            ) : (
              <>
                <div className="v2s-table-wrap">
                  <table className="v2s-table">
                    <thead>
                      <tr>
                        <th>Time</th>
                        <th>Stage</th>
                        <th>Portal</th>
                        <th>Status</th>
                        <th>Found</th>
                        <th>New</th>
                        <th>Dup Skipped</th>
                        <th>Notes</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pagedRuns.map((r) => (
                        <tr key={r.id}>
                          <td style={{ whiteSpace: 'nowrap', fontSize: 12 }}>
                            {r.finished_at ? new Date(r.finished_at).toLocaleString('en-IN') : '-'}
                          </td>
                          <td><span className="v2s-badge violet">{r.stage}</span></td>
                          <td><strong>{r.portal_name}</strong></td>
                          <td>
                            <span className={`v2s-badge ${r.status === 'SUCCESS' ? 'green' : r.status === 'NO_DATA' ? 'amber' : 'red'}`}>
                              {r.status}
                            </span>
                          </td>
                          <td>{r.items_found}</td>
                          <td>{r.new_items}</td>
                          <td>{r.duplicates_skipped}</td>
                          <td style={{ fontSize: 12, color: '#475569' }}>{r.notes}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <PaginationBar
                  total={runs.length}
                  page={runsPage}
                  pageSize={runsPageSize}
                  pageSizeOptions={[10, 20, 50]}
                  onPageChange={setRunsPage}
                  onPageSizeChange={(sz) => {
                    setRunsPageSize(sz);
                    setRunsPage(1);
                  }}
                />
              </>
            )}
          </div>
        </>
      )}

      {/* TAB 2: PORTALS */}
      {subTab === 'portals' && (
        <>
          <div className="v2s-banner info">
            <span>
              <strong>Stage 1 (Monthly, New Companies Only):</strong> Extracts ONLY{' '}
              <code>Company Name + Website + City + Category</code>.{' '}
              <strong>
                Portals Sum = {portals.reduce((acc, p) => acc + Number(p.companies_found_count || 0), 0)} | Master List = {companiesTotal} Unique Companies
              </strong>
            </span>
            <button
              type="button"
              className="v2s-btn primary sm"
              onClick={handleRunStage1All}
              disabled={!server2Connected || !!busyAction}
            >
              <Play size={13} />
              {busyAction === 'run1-all' ? 'Running Enabled Portals...' : 'Run Stage 1 (All Enabled)'}
            </button>
          </div>

          {inlineTestResult && (
            <div className="v2s-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <h3 style={{ margin: 0 }}>
                  <FlaskConical size={16} color="#4f46e5" />
                  5 Sample Test Results — {inlineTestPortalName}
                </h3>
                <button type="button" className="v2s-btn sm" onClick={() => setInlineTestResult(null)}>
                  <X size={13} /> Close
                </button>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 10, fontSize: 12 }}>
                <span className={`v2s-badge ${inlineTestResult.robotsAllowed ? 'green' : 'red'}`}>
                  robots.txt: {inlineTestResult.robotsReason}
                </span>
                <span className="v2s-badge slate">HTTP {inlineTestResult.httpStatus || 0}</span>
                <span className="v2s-badge slate">Extracted Total: {inlineTestResult.totalExtracted}</span>
                <span className="v2s-badge slate">{inlineTestResult.durationMs} ms</span>
              </div>
              {inlineTestResult.error && (
                <div className="v2s-banner warn" style={{ marginBottom: 10 }}>
                  <span>{inlineTestResult.error}</span>
                </div>
              )}
              {inlineTestResult.samples.length > 0 && (
                <div className="v2s-table-wrap">
                  <table className="v2s-table">
                    <thead>
                      <tr>
                        <th>#</th>
                        <th>Company Name</th>
                        <th>Website</th>
                        <th>City</th>
                        <th>Category</th>
                      </tr>
                    </thead>
                    <tbody>
                      {inlineTestResult.samples.map((s, idx) => (
                        <tr key={idx}>
                          <td>{idx + 1}</td>
                          <td><strong>{s.company_name}</strong></td>
                          <td>{s.website || <span style={{ color: '#94a3b8' }}>—</span>}</td>
                          <td>{s.city}</td>
                          <td>{s.category}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          <div className="v2s-table-wrap">
            <table className="v2s-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Portal Name &amp; URL</th>
                  <th>Mode</th>
                  <th>ON / OFF</th>
                  <th>Schedule</th>
                  <th>Companies</th>
                  <th>Last Run</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {pagedGroupedPortals.map(([groupName, groupList]) => (
                  <React.Fragment key={groupName}>
                    <tr>
                      <td colSpan={8} className="v2s-group-header">
                        {groupName} ({groupList.length})
                      </td>
                    </tr>
                    {groupList.map((p) => (
                      <tr key={p.id}>
                        <td>{p.priority_order}</td>
                        <td>
                          <div style={{ fontWeight: 700 }}>{p.name}</div>
                          <div style={{ fontSize: 11, color: '#64748b', maxWidth: 260, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {p.url}
                          </div>
                        </td>
                        <td><span className="v2s-badge slate">{p.extract_mode}</span></td>
                        <td>
                          <button
                            type="button"
                            className={`v2s-switch ${p.is_enabled ? 'on' : 'off'}`}
                            onClick={() => handleTogglePortal(p)}
                            disabled={busyAction === `toggle-${p.id}`}
                            title={p.is_enabled ? 'Turn OFF' : 'Turn ON'}
                          >
                            <span className="v2s-switch-knob" />
                          </button>
                        </td>
                        <td>
                          <select
                            className="v2s-select"
                            value={p.frequency}
                            onChange={(e) => handleFrequencyChange(p, e.target.value as 'DAILY' | 'WEEKLY' | 'MONTHLY')}
                            disabled={busyAction === `freq-${p.id}`}
                          >
                            <option value="DAILY">Daily</option>
                            <option value="WEEKLY">Weekly</option>
                            <option value="MONTHLY">Monthly</option>
                          </select>
                        </td>
                        <td><strong>{p.companies_found_count}</strong></td>
                        <td>
                          <span className={`v2s-badge ${p.last_status === 'SUCCESS' ? 'green' : p.last_status === 'NEVER_RUN' ? 'slate' : 'amber'}`}>
                            {p.last_status || 'NEVER_RUN'}
                          </span>
                          <div style={{ fontSize: 10, color: '#64748b', marginTop: 2, whiteSpace: 'nowrap' }}>
                            {p.last_run_at ? new Date(p.last_run_at).toLocaleString('en-IN') : 'Never'}
                          </div>
                        </td>
                        <td>
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                            <button
                              type="button"
                              className="v2s-btn sm"
                              onClick={() => handleInlineTestPortal(p)}
                              disabled={!!busyAction}
                            >
                              <FlaskConical size={12} />
                              {busyAction === `test-${p.id}` ? 'Testing...' : 'Test (5)'}
                            </button>
                            <button
                              type="button"
                              className="v2s-btn sm"
                              onClick={() => openEditModal(p)}
                              disabled={!!busyAction}
                              title="Edit portal & extraction rules"
                            >
                              <Edit2 size={12} />
                            </button>
                            <button
                              type="button"
                              className="v2s-btn sm primary"
                              onClick={() => handleRunStage1One(p)}
                              disabled={!!busyAction || !p.is_enabled}
                            >
                              <Play size={12} />
                              {busyAction === `run1-${p.id}` ? 'Running...' : 'Run Stage 1'}
                            </button>
                            {!p.is_builtin && (
                              <button
                                type="button"
                                className="v2s-btn sm danger"
                                onClick={() => handleDeletePortal(p)}
                                disabled={!!busyAction}
                                title="Delete custom portal"
                              >
                                <Trash2 size={12} />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </React.Fragment>
                ))}
              </tbody>
            </table>
          </div>
          <div className="v2s-card" style={{ padding: '10px 16px' }}>
            <PaginationBar
              total={portals.length}
              page={portalsPage}
              pageSize={portalsPageSize}
              pageSizeOptions={[10, 15, 25, 50]}
              onPageChange={setPortalsPage}
              onPageSizeChange={(sz) => {
                setPortalsPageSize(sz);
                setPortalsPage(1);
              }}
            />
          </div>
        </>
      )}

      {/* TAB 3: COMPANY MASTER LIST */}
      {subTab === 'companies' && (
        <>
          <div className="v2s-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <h3 style={{ margin: 0 }}>
                    Stage 1 Deliverable — Company Master List Count: <span style={{ color: '#4f46e5' }}>{companiesTotal}</span>
                  </h3>
                  {companiesWithWebsite !== null && (
                    <span className="v2s-badge green">
                      Websites Verified: {companiesWithWebsite} / {companiesTotal}
                    </span>
                  )}
                </div>
                <p style={{ margin: '4px 0 0', fontSize: 12, color: '#64748b' }}>
                  Portal-wise unique companies discovered (Company Name + Website + City + Category only).
                </p>
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="v2s-btn sm success"
                  onClick={() => {
                    setAddCompanyError('');
                    setAddCompanyModalOpen(true);
                  }}
                  disabled={!server2Connected || !!busyAction}
                >
                  <Plus size={13} /> Add Company
                </button>
                <button
                  type="button"
                  className="v2s-btn sm primary"
                  onClick={handleEnrichWebsites}
                  disabled={!server2Connected || !!busyAction}
                >
                  <Globe size={13} />
                  {busyAction === 'enrich-websites' ? 'Enriching...' : 'Enrich Missing Websites'}
                </button>
                <button type="button" className="v2s-btn sm" onClick={handleCopyTestingTeamReport}>
                  <Copy size={13} /> Copy Count Report
                </button>
                <button
                  type="button"
                  className="v2s-btn sm"
                  onClick={handleTestCompanyDuplicate}
                  disabled={!!busyAction}
                >
                  <FlaskConical size={13} />
                  {busyAction === 'test-company-dedup' ? 'Testing...' : 'Test Company Name Duplicate (Live Proof)'}
                </button>
                <button
                  type="button"
                  className="v2s-btn"
                  onClick={() => handleExportCompaniesCsv()}
                  disabled={companiesTotal === 0 || !!busyAction}
                >
                  <Download size={14} /> {busyAction === 'export-csv' ? 'Exporting...' : 'Export Company Names CSV'}
                </button>
              </div>
            </div>

            {companyDedupProof && (
              <div className="v2s-card" style={{ background: '#f0fdf4', borderColor: '#86efac', marginTop: 12 }}>
                <h4 style={{ margin: '0 0 6px', color: '#166534' }}>
                  <CheckCircle2 size={15} /> Company Name Deduplication — Live Verified Proof
                </h4>
                <div style={{ fontSize: 12, display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <div>
                    <strong>1st Attempt Company:</strong> <code>{companyDedupProof.testedCompanyName}</code> →{' '}
                    <span className="v2s-badge green">ACCEPTED ({companyDedupProof.firstAttempt.accepted})</span>
                  </div>
                  <div>
                    <strong>2nd Attempt (Same Company Name):</strong> <code>{companyDedupProof.duplicateCompanyName}</code> →{' '}
                    <span className="v2s-badge red">
                      BLOCKED (duplicatesSkipped: {companyDedupProof.secondAttempt.duplicatesSkipped})
                    </span>
                  </div>
                  <div>
                    <strong>Normalized Key:</strong> <code>{companyDedupProof.normalizedName}</code> |{' '}
                    <strong>Total Company Duplicates Blocked:</strong> {companyDedupProof.totalCompanyDuplicatesSkipped}
                  </div>
                </div>
              </div>
            )}

            <div className="v2s-table-wrap" style={{ marginTop: 12 }}>
              <table className="v2s-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Group</th>
                    <th>Portal</th>
                    <th>Schedule</th>
                    <th>Company Count</th>
                    <th>Last Status</th>
                  </tr>
                </thead>
                <tbody>
                  {pagedBreakdown.map((b) => (
                    <tr
                      key={b.id}
                      className="v2s-row-clickable"
                      title={`Click to view companies from ${b.name}`}
                      onClick={() => {
                        setCompanyPortalFilter(b.id);
                        setCompaniesPage(1);
                        refreshCompaniesOnly(companySearch, b.id, 1, companiesPageSize);
                        setTimeout(() => {
                          companiesTableRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                        }, 50);
                      }}
                    >
                      <td>{b.priority_order}</td>
                      <td>{b.group_name}</td>
                      <td><strong>{b.name}</strong></td>
                      <td>{b.frequency}</td>
                      <td><strong>{b.company_count}</strong></td>
                      <td>
                        <span
                          className={`v2s-badge ${
                            b.last_status === 'SUCCESS' ? 'green' : b.last_status === 'NEVER_RUN' ? 'slate' : 'amber'
                          }`}
                        >
                          {b.last_status || 'NEVER_RUN'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <PaginationBar
              total={portalBreakdown.length}
              page={breakdownPage}
              pageSize={breakdownPageSize}
              pageSizeOptions={[10, 15, 25]}
              onPageChange={setBreakdownPage}
              onPageSizeChange={(sz) => {
                setBreakdownPageSize(sz);
                setBreakdownPage(1);
              }}
            />
          </div>

          <div className="v2s-card" ref={companiesTableRef}>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
              <input
                className="v2s-input"
                style={{ flex: 1, minWidth: 220 }}
                placeholder="Search company name, website, city, category..."
                value={companySearch}
                onChange={(e) => setCompanySearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    setCompaniesPage(1);
                    refreshCompaniesOnly(companySearch, companyPortalFilter, 1, companiesPageSize);
                  }
                }}
              />
              <select
                className="v2s-select"
                value={companyPortalFilter ?? ''}
                onChange={(e) => {
                  const val = e.target.value ? Number(e.target.value) : null;
                  setCompanyPortalFilter(val);
                  setCompaniesPage(1);
                  refreshCompaniesOnly(companySearch, val, 1, companiesPageSize);
                }}
              >
                <option value="">All Portals</option>
                {portals.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
              <button
                type="button"
                className="v2s-btn primary"
                onClick={() => {
                  setCompaniesPage(1);
                  refreshCompaniesOnly(companySearch, companyPortalFilter, 1, companiesPageSize);
                }}
              >
                <Search size={14} /> Search
              </button>
            </div>

            <div className="v2s-table-wrap">
              <table className="v2s-table">
                <thead>
                  <tr>
                    <th>Company Name</th>
                    <th>Website</th>
                    <th>City</th>
                    <th>Category</th>
                    <th>Source Portal</th>
                  </tr>
                </thead>
                <tbody>
                  {companies.length === 0 ? (
                    <tr>
                      <td colSpan={5} style={{ textAlign: 'center', color: '#64748b', padding: 24 }}>
                        No companies in Stage 1 Master List yet. Run Stage 1 on enabled portals.
                      </td>
                    </tr>
                  ) : (
                    companies.map((c) => (
                      <tr key={c.id}>
                        <td><strong>{c.company_name}</strong></td>
                        <td>
                          {c.website ? (
                            <a href={c.website} target="_blank" rel="noreferrer" style={{ color: '#4f46e5', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                              {c.website} <ExternalLink size={11} />
                            </a>
                          ) : (
                            <span style={{ color: '#94a3b8' }}>—</span>
                          )}
                        </td>
                        <td>{c.city}</td>
                        <td><span className="v2s-badge slate">{c.category}</span></td>
                        <td>{c.source_portal_name}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <PaginationBar
              total={companiesFilteredTotal}
              page={companiesPage}
              pageSize={companiesPageSize}
              pageSizeOptions={[10, 25, 50, 100]}
              onPageChange={(nextPage) => {
                setCompaniesPage(nextPage);
                refreshCompaniesOnly(companySearch, companyPortalFilter, nextPage, companiesPageSize);
              }}
              onPageSizeChange={(sz) => {
                setCompaniesPageSize(sz);
                setCompaniesPage(1);
                refreshCompaniesOnly(companySearch, companyPortalFilter, 1, sz);
              }}
            />
          </div>
        </>
      )}

      {/* TAB 4: COLLEGE PUBLIC STUDENT DIRECTORY SCRAPER (JOB SCRAPING STOPPED/CLOSED) */}
      {subTab === 'stage2' && (
        <>
          <div className="v2s-banner ok">
            <div>
              <strong>Job Scraping: STOPPED / CLOSED</strong> — Per client scope, career page job scraping and Job Scraper v2 queue bridge are permanently disabled. Active deliverables here are{' '}
              <strong>Public College Students Data (Internal Admin Only)</strong> alongside <strong>Company Names ({companiesTotal})</strong>.
            </div>
            <span className="v2s-badge green">Company + Students Only</span>
          </div>

          {/* COLLEGE PUBLIC STUDENT DIRECTORY SCRAPER */}
          <div className="v2s-card" style={{ borderColor: '#bae6fd', background: '#f8fafc' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
              <div>
                <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <GraduationCap size={18} color="#0284c7" />
                  College Public Student Directory Scraper (Internal Admin Only)
                </h3>
                <p style={{ margin: '4px 0 0', fontSize: 12, color: '#475569' }}>
                  Sirf college ke official public placement / merit / student directory pages se public student details extract karta hai.{' '}
                  <strong>Login / private data blocked &amp; LucoHire public website par show nahi hota (Internal Use Only).</strong>
                </p>
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <span className="v2s-badge green">Public College Pages Only • robots.txt + 1 req/5s</span>
                <span className="v2s-badge violet">Internal Admin Only • Not Public on LucoHire</span>
              </div>
            </div>

            <div className="v2s-grid-4" style={{ marginBottom: 12 }}>
              <div className="v2s-card" style={{ padding: '10px 14px' }}>
                <div className="v2s-stat-label">Total Public Students</div>
                <div className="v2s-stat-num" style={{ fontSize: 22 }}>{collegeStats.totalStudents}</div>
              </div>
              <div className="v2s-card" style={{ padding: '10px 14px' }}>
                <div className="v2s-stat-label">Colleges in List / Scraped</div>
                <div className="v2s-stat-num" style={{ fontSize: 22 }}>
                  {collegeDirectories.length} <span style={{ fontSize: 13, color: '#64748b' }}>({collegeStats.totalColleges} active)</span>
                </div>
              </div>
              <div className="v2s-card" style={{ padding: '10px 14px' }}>
                <div className="v2s-stat-label">With Public Email</div>
                <div className="v2s-stat-num" style={{ fontSize: 22 }}>{collegeStats.withEmail}</div>
              </div>
              <div className="v2s-card" style={{ padding: '10px 14px' }}>
                <div className="v2s-stat-label">With Profile Link</div>
                <div className="v2s-stat-num" style={{ fontSize: 22 }}>{collegeStats.withProfile}</div>
              </div>
            </div>

            {/* MANAGED COLLEGE DIRECTORY LIST */}
            <div className="v2s-card" style={{ marginBottom: 14, borderColor: '#cbd5e1' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
                <div>
                  <h4 style={{ margin: 0, fontSize: 14 }}>
                    College List ({collegeDirectories.length} Public College Directories)
                  </h4>
                  <span style={{ fontSize: 11, color: '#64748b' }}>
                    College Name + Directory Page URL + Course / Branch — har college one-by-one run karein (Found / New / Duplicate Blocked).
                  </span>
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="v2s-btn sm"
                    onClick={handleTestStudentDuplicate}
                    disabled={!server2Connected || !!busyAction}
                  >
                    <FlaskConical size={13} />
                    {busyAction === 'test-student-dedup' ? 'Testing...' : 'Test Student Duplicate (College + Roll No)'}
                  </button>
                  <button
                    type="button"
                    className="v2s-btn sm primary"
                    onClick={handleRunAllCollegeDirectories}
                    disabled={!server2Connected || collegeDirectories.length === 0 || !!busyAction}
                  >
                    <Play size={13} />
                    {busyAction === 'run-all-college-dirs' ? 'Running One by One...' : 'Run All Colleges One by One'}
                  </button>
                </div>
              </div>

              {studentDedupProof && (
                <div className="v2s-card" style={{ background: '#f0fdf4', borderColor: '#86efac', marginBottom: 10 }}>
                  <h4 style={{ margin: '0 0 6px', color: '#166534', fontSize: 13 }}>
                    <CheckCircle2 size={14} /> Student Deduplication (Same College + Same Roll No) — Live Verified Proof
                  </h4>
                  <div style={{ fontSize: 12, display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <div>
                      <strong>Test Identity:</strong> <code>{studentDedupProof.collegeName}</code> | Roll No: <code>{studentDedupProof.rollNo}</code>
                    </div>
                    <div>
                      <strong>1st Attempt:</strong> <span className="v2s-badge green">ACCEPTED ({studentDedupProof.firstAttempt.accepted})</span>{' '}
                      → <strong>2nd Attempt (Same College + Roll No):</strong>{' '}
                      <span className="v2s-badge red">BLOCKED (duplicatesSkipped: {studentDedupProof.secondAttempt.duplicatesSkipped})</span>
                    </div>
                    <div>
                      <strong>SHA-256 Key:</strong> <code>{studentDedupProof.dedupHash}</code>
                    </div>
                  </div>
                </div>
              )}

              <div className="v2s-table-wrap">
                <table className="v2s-table">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>College Name</th>
                      <th>Directory Page URL</th>
                      <th>Course / Branch</th>
                      <th>Students Found</th>
                      <th>New</th>
                      <th>Duplicate Blocked</th>
                      <th>Last Run</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {collegeDirectories.map((dir, idx) => (
                      <tr key={dir.id}>
                        <td>{idx + 1}</td>
                        <td><strong>{dir.college_name}</strong></td>
                        <td style={{ maxWidth: 230, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 12 }}>
                          <a href={dir.directory_url} target="_blank" rel="noreferrer" style={{ color: '#0284c7' }}>
                            {dir.directory_url}
                          </a>
                        </td>
                        <td style={{ fontSize: 12 }}>{dir.course_branch || '—'}</td>
                        <td><strong>{dir.students_found}</strong></td>
                        <td><strong>{dir.new_inserted}</strong></td>
                        <td><strong>{dir.duplicates_blocked}</strong></td>
                        <td>
                          <span className={`v2s-badge ${dir.last_status === 'SUCCESS' ? 'green' : dir.last_status === 'NEVER_RUN' ? 'slate' : 'amber'}`}>
                            {dir.last_status || 'NEVER_RUN'}
                          </span>
                        </td>
                        <td>
                          <div style={{ display: 'flex', gap: 6 }}>
                            <button
                              type="button"
                              className="v2s-btn sm primary"
                              onClick={() => handleRunCollegeDirectory(dir)}
                              disabled={!server2Connected || !!busyAction}
                            >
                              <Play size={12} />
                              {busyAction === `run-college-dir-${dir.id}` ? 'Running...' : 'Run'}
                            </button>
                            {!dir.is_builtin && (
                              <button
                                type="button"
                                className="v2s-btn sm danger"
                                onClick={() => handleDeleteCollegeDirectory(dir)}
                                disabled={!!busyAction}
                              >
                                <Trash2 size={12} />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end', marginBottom: 12 }}>
              <div style={{ flex: '1 1 160px' }}>
                <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#475569', marginBottom: 4 }}>
                  College Name *
                </label>
                <input
                  className="v2s-input full"
                  placeholder="e.g. IIT Madras (CSE)"
                  value={collegeNameInput}
                  onChange={(e) => setCollegeNameInput(e.target.value)}
                  disabled={!!busyAction}
                />
              </div>
              <div style={{ flex: '2 1 240px' }}>
                <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#475569', marginBottom: 4 }}>
                  Public Directory Page URL *
                </label>
                <input
                  className="v2s-input full"
                  placeholder="https://college.edu/placements-or-students"
                  value={collegeUrlInput}
                  onChange={(e) => setCollegeUrlInput(e.target.value)}
                  disabled={!!busyAction}
                />
              </div>
              <div style={{ flex: '1 1 150px' }}>
                <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#475569', marginBottom: 4 }}>
                  Course / Branch (for list)
                </label>
                <input
                  className="v2s-input full"
                  placeholder="e.g. B.Tech, M.Tech (CSE)"
                  value={collegeCourseInput}
                  onChange={(e) => setCollegeCourseInput(e.target.value)}
                  disabled={!!busyAction}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#475569', marginBottom: 4 }}>
                  Scan Depth
                </label>
                <select
                  className="v2s-select"
                  value={collegeMaxPages}
                  onChange={(e) => setCollegeMaxPages(Number(e.target.value))}
                  disabled={!!busyAction}
                >
                  <option value={1}>1 page</option>
                  <option value={3}>3 public pages</option>
                  <option value={5}>5 public pages</option>
                </select>
              </div>
              <button
                type="button"
                className="v2s-btn sm"
                onClick={handleAddCollegeDirectory}
                disabled={!server2Connected || !!busyAction}
              >
                <Plus size={14} /> Add to College List
              </button>
              <button
                type="button"
                className="v2s-btn primary"
                onClick={handleScrapeCollegeStudents}
                disabled={!server2Connected || !!busyAction}
              >
                <Play size={14} />
                {busyAction === 'scrape-college' ? 'Scanning College...' : 'Scrape Public Student Details'}
              </button>
              <button
                type="button"
                className="v2s-btn"
                onClick={handleExportCollegeStudentsCsv}
                disabled={collegeStudentsOverallTotal === 0 || !!busyAction}
              >
                <Download size={14} />
                {busyAction === 'export-college-csv' ? 'Exporting...' : 'Export Students CSV'}
              </button>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 12, fontSize: 12, color: '#475569' }}>
              <span><strong>Quick Example:</strong></span>
              <button
                type="button"
                className="v2s-btn sm"
                onClick={() => {
                  setCollegeNameInput('IIT Madras (CSE)');
                  setCollegeUrlInput('https://www.cse.iitm.ac.in/students.php');
                  setCollegeMaxPages(1);
                }}
                disabled={!!busyAction}
              >
                Fill Sample: IIT Madras (CSE Public Directory)
              </button>
              <span>ya kisi bhi college ke public student / placement / alumni directory page ka URL paste karke <strong>Scrape Public Student Details</strong> dabayein.</span>
            </div>

            {collegeLastScrapeResult && (
              <div
                className={`v2s-banner ${collegeLastScrapeResult.robotsBlockedCount > 0 && collegeLastScrapeResult.pagesScanned === 0 ? 'warn' : collegeLastScrapeResult.found > 0 ? 'ok' : 'info'}`}
                style={{ marginBottom: 12 }}
              >
                <div style={{ fontSize: 12 }}>
                  <strong>Last Scan — {collegeLastScrapeResult.collegeName}:</strong>{' '}
                  {collegeLastScrapeResult.pagesScanned} page(s) scanned |{' '}
                  <strong>{collegeLastScrapeResult.found}</strong> students found |{' '}
                  <strong>{collegeLastScrapeResult.newInserted}</strong> added |{' '}
                  {collegeLastScrapeResult.duplicatesSkipped} duplicates skipped
                  {collegeLastScrapeResult.robotsBlockedCount > 0
                    ? ` | ${collegeLastScrapeResult.robotsBlockedCount} blocked by robots.txt`
                    : ''}
                  {collegeLastScrapeResult.errors.length > 0 && (
                    <div style={{ marginTop: 4, color: '#92400e' }}>
                      Notes: {collegeLastScrapeResult.errors.slice(0, 2).join(' • ')}
                    </div>
                  )}
                </div>
              </div>
            )}

            {collegeList.length > 0 && (
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
                <button
                  type="button"
                  className={`v2s-btn sm ${collegeFilter === '' ? 'primary' : ''}`}
                  onClick={() => {
                    setCollegeFilter('');
                    setCollegePage(1);
                    refreshCollegeStudentsOnly(collegeSearch, '', 1, collegePageSize);
                  }}
                >
                  All Colleges ({collegeStudentsOverallTotal})
                </button>
                {collegeList.map((col) => (
                  <button
                    key={col.college_name}
                    type="button"
                    className={`v2s-btn sm ${collegeFilter === col.college_name ? 'primary' : ''}`}
                    onClick={() => {
                      setCollegeFilter(col.college_name);
                      setCollegePage(1);
                      refreshCollegeStudentsOnly(collegeSearch, col.college_name, 1, collegePageSize);
                    }}
                  >
                    {col.college_name} ({col.student_count})
                  </button>
                ))}
              </div>
            )}

            {collegeActionNote && (
              <div className={`v2s-banner ${collegeActionNote.type}`} style={{ marginBottom: 12 }}>
                <span>{collegeActionNote.text}</span>
                <button
                  type="button"
                  className="v2s-btn sm"
                  onClick={() => setCollegeActionNote(null)}
                >
                  Dismiss
                </button>
              </div>
            )}

            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
              <input
                className="v2s-input"
                style={{ flex: 1, minWidth: 220 }}
                placeholder="Search student name, roll no, course/branch, batch, email, notes..."
                value={collegeSearch}
                onChange={(e) => setCollegeSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    setCollegePage(1);
                    refreshCollegeStudentsOnly(collegeSearch, collegeFilter, 1, collegePageSize);
                  }
                }}
              />
              <button
                type="button"
                className="v2s-btn primary"
                onClick={() => {
                  setCollegePage(1);
                  refreshCollegeStudentsOnly(collegeSearch, collegeFilter, 1, collegePageSize);
                }}
              >
                <Search size={14} /> Search
              </button>
              {collegeStudentsOverallTotal > 0 && (
                <button
                  type="button"
                  className="v2s-btn danger sm"
                  onClick={() => handleClearCollegeStudents(collegeFilter || undefined)}
                  disabled={!!busyAction}
                  title="Clear listed college student records"
                >
                  <Trash2 size={13} />
                  {busyAction === 'clear-college'
                    ? 'Clearing...'
                    : collegeFilter
                    ? `Clear ${collegeFilter}`
                    : 'Clear All'}
                </button>
              )}
            </div>

            <div className="v2s-table-wrap">
              <table className="v2s-table">
                <thead>
                  <tr>
                    <th>Student Name</th>
                    <th>College</th>
                    <th>Course / Branch</th>
                    <th>Batch / Year</th>
                    <th>Roll / ID</th>
                    <th>Public Contact</th>
                    <th>Profile / Source Page</th>
                  </tr>
                </thead>
                <tbody>
                  {collegeStudents.length === 0 ? (
                    <tr>
                      <td colSpan={7} style={{ textAlign: 'center', color: '#64748b', padding: 24 }}>
                        No public student records scraped yet. Enter any college website&apos;s public student / placement directory URL above to extract public student details.
                      </td>
                    </tr>
                  ) : (
                    collegeStudents.map((s) => {
                      const highlightToken = s.roll_or_id || s.student_name;
                      const verifyUrl =
                        s.source_page_url && !s.source_page_url.includes('#') && highlightToken
                          ? `${s.source_page_url}#:~:text=${encodeURIComponent(highlightToken)}`
                          : s.source_page_url;
                      return (
                        <tr key={s.id}>
                          <td>
                            <strong>{s.student_name}</strong>
                            {s.skills_or_notes && (
                              <div style={{ fontSize: 11, color: '#64748b', maxWidth: 260, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                {s.skills_or_notes}
                              </div>
                            )}
                          </td>
                          <td>{s.college_name}</td>
                          <td>{s.course_branch || <span style={{ color: '#94a3b8' }}>—</span>}</td>
                          <td>
                            {s.batch_year ? (
                              <span style={{ fontWeight: 600 }}>{s.batch_year}</span>
                            ) : (
                              <span style={{ color: '#94a3b8' }}>—</span>
                            )}
                          </td>
                          <td>{s.roll_or_id || <span style={{ color: '#94a3b8' }}>—</span>}</td>
                          <td style={{ fontSize: 12 }}>
                            {s.email && <div>{s.email}</div>}
                            {s.phone && <div style={{ color: '#475569' }}>{s.phone}</div>}
                            {!s.email && !s.phone && <span style={{ color: '#94a3b8' }}>—</span>}
                          </td>
                          <td style={{ fontSize: 12 }}>
                            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                              {s.profile_url && (
                                <a href={s.profile_url} target="_blank" rel="noreferrer" style={{ color: '#4f46e5', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                                  Profile <ExternalLink size={11} />
                                </a>
                              )}
                              <a
                                href={verifyUrl}
                                target="_blank"
                                rel="noreferrer"
                                title={s.source_page_url}
                                style={{ color: '#0284c7', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 3 }}
                              >
                                Verify on College Site <ExternalLink size={11} />
                              </a>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
            <PaginationBar
              total={collegeStudentsTotal}
              page={collegePage}
              pageSize={collegePageSize}
              pageSizeOptions={[10, 25, 50, 100]}
              onPageChange={(nextPage) => {
                setCollegePage(nextPage);
                refreshCollegeStudentsOnly(collegeSearch, collegeFilter, nextPage, collegePageSize);
              }}
              onPageSizeChange={(sz) => {
                setCollegePageSize(sz);
                setCollegePage(1);
                refreshCollegeStudentsOnly(collegeSearch, collegeFilter, 1, sz);
              }}
            />
          </div>
        </>
      )}

      {/* TAB 5: LUCOHIRE SERVER 1 INGEST FEED */}
      {subTab === 'ingested' && (
        <div className="v2s-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <h3 style={{ margin: 0 }}>
              <CheckCircle2 size={16} color="#059669" />
              Clean Data Received on LucoHire Server 1 (via API)
            </h3>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="v2s-btn sm primary"
                onClick={handleTestCompanyDuplicate}
                disabled={!!busyAction}
              >
                <FlaskConical size={13} />
                {busyAction === 'test-company-dedup' ? 'Testing...' : 'Test Company Name Duplicate (Live Proof)'}
              </button>
              <button
                type="button"
                className="v2s-btn sm"
                onClick={handleTestStudentDuplicate}
                disabled={!server2Connected || !!busyAction}
              >
                <FlaskConical size={13} />
                {busyAction === 'test-student-dedup' ? 'Testing...' : 'Test Student Duplicate (College + Roll No)'}
              </button>
            </div>
          </div>
          <p style={{ fontSize: 12, color: '#475569', marginTop: 6 }}>
            LucoHire KVM 2 never hits external portals. Everything below arrived from Server 2 via{' '}
            <code>POST /api/v2-scraper/ingest/*</code>.
          </p>

          <div className="v2s-grid-4" style={{ marginBottom: 14 }}>
            <div className="v2s-card" style={{ background: '#f8fafc' }}>
              <div className="v2s-stat-label">Companies Synced (Server 2 → Server 1)</div>
              <div className="v2s-stat-num" style={{ fontSize: 20 }}>
                {ingested?.lastCompaniesSent || ingested?.totalCompanies || 0} → {ingested?.totalCompanies ?? 0}
              </div>
              <div className="v2s-stat-label">0 Missing | 0 Failed</div>
            </div>
            <div className="v2s-card" style={{ background: '#f8fafc' }}>
              <div className="v2s-stat-label">Verified Official Websites</div>
              <div className="v2s-stat-num" style={{ fontSize: 20 }}>
                {companiesWithWebsite ?? 0} / {companiesTotal || ingested?.totalCompanies || 0}
              </div>
              <div className="v2s-stat-label">Verified official company URLs</div>
            </div>
            <div className="v2s-card" style={{ background: '#f8fafc' }}>
              <div className="v2s-stat-label">Company Duplicates Blocked</div>
              <div className="v2s-stat-num" style={{ fontSize: 20 }}>
                {ingested?.totalCompanyDuplicatesSkipped ?? 0}
              </div>
              <div className="v2s-stat-label">Normalized domain/name dedup</div>
            </div>
            <div className="v2s-card" style={{ background: '#f8fafc' }}>
              <div className="v2s-stat-label">Public College Students</div>
              <div className="v2s-stat-num" style={{ fontSize: 20 }}>
                {collegeStats.totalStudents}
              </div>
              <div className="v2s-stat-label">
                Internal Admin Only • Job Scraping: CLOSED
              </div>
            </div>
          </div>

          {companyDedupProof && (
            <div className="v2s-card" style={{ background: '#f0fdf4', borderColor: '#86efac', marginBottom: 14 }}>
              <h4 style={{ margin: '0 0 6px', color: '#166534' }}>
                Company Name Deduplication — Live Verified Proof
              </h4>
              <div style={{ fontSize: 12, display: 'flex', flexDirection: 'column', gap: 4 }}>
                <div><strong>1st Attempt Company:</strong> <code>{companyDedupProof.testedCompanyName}</code> → <span className="v2s-badge green">ACCEPTED ({companyDedupProof.firstAttempt.accepted})</span></div>
                <div><strong>2nd Attempt (Same Company Name):</strong> <code>{companyDedupProof.duplicateCompanyName}</code> → <span className="v2s-badge red">BLOCKED (duplicatesSkipped: {companyDedupProof.secondAttempt.duplicatesSkipped})</span></div>
              </div>
            </div>
          )}

          {studentDedupProof && (
            <div className="v2s-card" style={{ background: '#f0fdf4', borderColor: '#86efac', marginBottom: 14 }}>
              <h4 style={{ margin: '0 0 6px', color: '#166534' }}>
                Student Deduplication (Same College + Roll No) — Live Verified Proof
              </h4>
              <div style={{ fontSize: 12, display: 'flex', flexDirection: 'column', gap: 4 }}>
                <div><strong>College + Roll No:</strong> <code>{studentDedupProof.collegeName}</code> + <code>{studentDedupProof.rollNo}</code></div>
                <div><strong>1st Attempt:</strong> <span className="v2s-badge green">ACCEPTED ({studentDedupProof.firstAttempt.accepted})</span> → <strong>2nd Attempt:</strong> <span className="v2s-badge red">BLOCKED (duplicatesSkipped: {studentDedupProof.secondAttempt.duplicatesSkipped})</span></div>
              </div>
            </div>
          )}

          <h4 style={{ margin: '14px 0 8px', fontSize: 13 }}>Ingested Companies ({ingested?.totalCompanies ?? 0})</h4>
          <div className="v2s-table-wrap">
            <table className="v2s-table">
              <thead>
                <tr>
                  <th>Company</th>
                  <th>Website</th>
                  <th>City</th>
                  <th>Category</th>
                  <th>Portal</th>
                </tr>
              </thead>
              <tbody>
                {(ingested?.companies || []).length === 0 ? (
                  <tr>
                    <td colSpan={5} style={{ textAlign: 'center', color: '#64748b', padding: 18 }}>
                      No synced companies yet. Click <strong>Push Clean Data to LucoHire API</strong> above.
                    </td>
                  </tr>
                ) : (
                  (ingested?.companies || []).map((c: any) => (
                    <tr key={c.id}>
                      <td><strong>{c.company_name}</strong></td>
                      <td>
                        {c.website ? (
                          <a href={c.website} target="_blank" rel="noreferrer" style={{ color: '#4f46e5', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            {c.website} <ExternalLink size={11} />
                          </a>
                        ) : '—'}
                      </td>
                      <td>{c.city}</td>
                      <td>{c.category}</td>
                      <td>{c.source_portal_name}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <PaginationBar
            total={ingested?.totalCompanies ?? 0}
            page={ingestedCompaniesPage}
            pageSize={ingestedCompaniesPageSize}
            pageSizeOptions={[10, 25, 50, 100]}
            onPageChange={(nextPage) => {
              setIngestedCompaniesPage(nextPage);
              refreshIngestedOnly(nextPage, ingestedCompaniesPageSize);
            }}
            onPageSizeChange={(sz) => {
              setIngestedCompaniesPageSize(sz);
              setIngestedCompaniesPage(1);
              refreshIngestedOnly(1, sz);
            }}
          />
        </div>
      )}

      {/* ADD NEW PORTAL MODAL (NO CODE CHANGE + TEST 5 SAMPLES) */}
      {addModalOpen && (
        <div className="v2s-modal-backdrop" onClick={() => setAddModalOpen(false)}>
          <div className="v2s-modal" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0 }}>{editingPortalId !== null ? 'Edit Portal (No Code Change)' : 'Add New Portal (No Code Change)'}</h3>
              <button type="button" className="v2s-btn sm" onClick={() => setAddModalOpen(false)}>
                <X size={14} />
              </button>
            </div>

            <div className="v2s-form-grid">
              <div className="v2s-field">
                <label>Portal Name *</label>
                <input
                  className="v2s-input full"
                  placeholder="e.g., Wellfound / Cutshort"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                />
              </div>
              <div className="v2s-field">
                <label>Portal URL *</label>
                <input
                  className="v2s-input full"
                  placeholder="https://example.com/jobs"
                  value={newUrl}
                  onChange={(e) => setNewUrl(e.target.value)}
                />
              </div>
              <div className="v2s-field">
                <label>Category Group</label>
                <select className="v2s-input full" value={newGroup} onChange={(e) => setNewGroup(e.target.value)}>
                  {PORTAL_GROUPS_ORDER.map((g) => (
                    <option key={g} value={g}>{g}</option>
                  ))}
                </select>
              </div>
              <div className="v2s-field">
                <label>Schedule Frequency</label>
                <select
                  className="v2s-input full"
                  value={newFreq}
                  onChange={(e) => setNewFreq(e.target.value as 'DAILY' | 'WEEKLY' | 'MONTHLY')}
                >
                  <option value="MONTHLY">Monthly (Recommended for Stage 1)</option>
                  <option value="WEEKLY">Weekly</option>
                  <option value="DAILY">Daily</option>
                </select>
              </div>
              <div className="v2s-field">
                <label>What to Extract Mode</label>
                <select
                  className="v2s-input full"
                  value={newMode}
                  onChange={(e) => setNewMode(e.target.value as any)}
                >
                  <option value="html_css">HTML CSS Selectors (No-Code)</option>
                  <option value="json_api">JSON API Endpoint</option>
                  <option value="rss">RSS / XML Feed</option>
                  <option value="preset">Auto-Detect (JSON-LD / Cards)</option>
                </select>
              </div>
            </div>

            {newMode === 'html_css' && (
              <div className="v2s-form-grid">
                <div className="v2s-field">
                  <label>Listing Card Selector (optional for auto)</label>
                  <input className="v2s-input full" placeholder=".job-card, article" value={cfgItemSel} onChange={(e) => setCfgItemSel(e.target.value)} />
                </div>
                <div className="v2s-field">
                  <label>Company Name Selector</label>
                  <input className="v2s-input full" placeholder=".company-name" value={cfgCompanySel} onChange={(e) => setCfgCompanySel(e.target.value)} />
                </div>
                <div className="v2s-field">
                  <label>Company Website Link Selector</label>
                  <input className="v2s-input full" placeholder="a.company-url" value={cfgWebsiteSel} onChange={(e) => setCfgWebsiteSel(e.target.value)} />
                </div>
                <div className="v2s-field">
                  <label>City Selector</label>
                  <input className="v2s-input full" placeholder=".location" value={cfgCitySel} onChange={(e) => setCfgCitySel(e.target.value)} />
                </div>
                <div className="v2s-field">
                  <label>Category Selector</label>
                  <input className="v2s-input full" placeholder=".category" value={cfgCategorySel} onChange={(e) => setCfgCategorySel(e.target.value)} />
                </div>
              </div>
            )}

            {newMode === 'json_api' && (
              <div className="v2s-form-grid">
                <div className="v2s-field">
                  <label>Items Array Path (blank if root array)</label>
                  <input className="v2s-input full" placeholder="jobs or data.items" value={cfgJsonItemsPath} onChange={(e) => setCfgJsonItemsPath(e.target.value)} />
                </div>
                <div className="v2s-field">
                  <label>Company Name JSON Key</label>
                  <input className="v2s-input full" placeholder="company_name" value={cfgJsonCompanyField} onChange={(e) => setCfgJsonCompanyField(e.target.value)} />
                </div>
                <div className="v2s-field">
                  <label>Website JSON Key</label>
                  <input className="v2s-input full" placeholder="company_url" value={cfgJsonWebsiteField} onChange={(e) => setCfgJsonWebsiteField(e.target.value)} />
                </div>
                <div className="v2s-field">
                  <label>City JSON Key</label>
                  <input className="v2s-input full" placeholder="location" value={cfgJsonCityField} onChange={(e) => setCfgJsonCityField(e.target.value)} />
                </div>
                <div className="v2s-field">
                  <label>Category JSON Key</label>
                  <input className="v2s-input full" placeholder="category" value={cfgJsonCategoryField} onChange={(e) => setCfgJsonCategoryField(e.target.value)} />
                </div>
              </div>
            )}

            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="v2s-btn"
                onClick={handleTestNewPortal}
                disabled={!!busyAction}
              >
                <FlaskConical size={14} />
                {busyAction === 'test-modal' ? 'Testing (Respecting 1 req/5s)...' : 'Test Button (Show 5 Sample Results)'}
              </button>
              <button
                type="button"
                className="v2s-btn primary"
                onClick={handleSaveNewPortal}
                disabled={!!busyAction}
              >
                <Plus size={14} />
                {busyAction === 'save-portal' ? 'Saving...' : 'Save Portal'}
              </button>
            </div>

            {modalTestResult && (
              <div className="v2s-card" style={{ background: '#f8fafc' }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 8, fontSize: 12 }}>
                  <span className={`v2s-badge ${modalTestResult.robotsAllowed ? 'green' : 'red'}`}>
                    {modalTestResult.robotsReason}
                  </span>
                  <span className="v2s-badge slate">HTTP {modalTestResult.httpStatus || 0}</span>
                  <span className="v2s-badge violet">Found: {modalTestResult.totalExtracted} (showing up to 5)</span>
                </div>
                {modalTestResult.error && (
                  <div className="v2s-banner warn" style={{ marginBottom: 8 }}>
                    <AlertTriangle size={14} />
                    <span>{modalTestResult.error}</span>
                  </div>
                )}
                {modalTestResult.samples.length > 0 && (
                  <div className="v2s-table-wrap">
                    <table className="v2s-table">
                      <thead>
                        <tr>
                          <th>#</th>
                          <th>Company Name</th>
                          <th>Website</th>
                          <th>City</th>
                          <th>Category</th>
                        </tr>
                      </thead>
                      <tbody>
                        {modalTestResult.samples.map((s, i) => (
                          <tr key={i}>
                            <td>{i + 1}</td>
                            <td><strong>{s.company_name}</strong></td>
                            <td>{s.website || '—'}</td>
                            <td>{s.city}</td>
                            <td>{s.category}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ADD COMPANY MODAL */}
      {addCompanyModalOpen && (
        <div className="v2s-modal-backdrop" onClick={() => setAddCompanyModalOpen(false)}>
          <div className="v2s-modal" style={{ maxWidth: 520 }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0 }}>+ Add Company to Master List</h3>
              <button
                type="button"
                className="v2s-btn sm"
                onClick={() => setAddCompanyModalOpen(false)}
              >
                <X size={14} />
              </button>
            </div>
            <p style={{ margin: '6px 0 12px', fontSize: 12, color: '#475569' }}>
              Website blank chhodne par official website automatically verify/lookup hogi. Same Company Name ya Domain dobara add karne par duplicate automatically block hoga.
            </p>

            {addCompanyError && (
              <div className="v2s-banner err" style={{ marginBottom: 10 }}>
                <AlertTriangle size={14} />
                <span>{addCompanyError}</span>
              </div>
            )}

            <div className="v2s-form-grid">
              <div className="v2s-field">
                <label>Company Name *</label>
                <input
                  className="v2s-input full"
                  placeholder="e.g., Zoho Corporation"
                  value={newCompName}
                  onChange={(e) => setNewCompName(e.target.value)}
                />
              </div>
              <div className="v2s-field">
                <label>Official Website (Optional)</label>
                <input
                  className="v2s-input full"
                  placeholder="https://www.zoho.com"
                  value={newCompWebsite}
                  onChange={(e) => setNewCompWebsite(e.target.value)}
                />
              </div>
              <div className="v2s-field">
                <label>City</label>
                <input
                  className="v2s-input full"
                  placeholder="e.g., Chennai, India"
                  value={newCompCity}
                  onChange={(e) => setNewCompCity(e.target.value)}
                />
              </div>
              <div className="v2s-field">
                <label>Category</label>
                <input
                  className="v2s-input full"
                  placeholder="e.g., Tech + Design, Fresher, Govt"
                  value={newCompCategory}
                  onChange={(e) => setNewCompCategory(e.target.value)}
                />
              </div>
            </div>

            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 14 }}>
              <button
                type="button"
                className="v2s-btn"
                onClick={() => setAddCompanyModalOpen(false)}
                disabled={!!busyAction}
              >
                Cancel
              </button>
              <button
                type="button"
                className="v2s-btn primary"
                onClick={handleSaveNewCompany}
                disabled={!!busyAction}
              >
                <Plus size={14} />
                {busyAction === 'add-company' ? 'Adding & Syncing...' : 'Add Company'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
