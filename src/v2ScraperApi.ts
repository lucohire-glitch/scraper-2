import { API_URL } from './publicApi';
import { getAdminToken } from './api';

export interface V2Portal {
  id: number;
  priority_order: number;
  group_name: string;
  name: string;
  slug: string;
  url: string;
  is_enabled: boolean;
  frequency: 'DAILY' | 'WEEKLY' | 'MONTHLY';
  extract_mode: 'preset' | 'json_api' | 'rss' | 'html_css';
  extract_config: Record<string, any>;
  is_builtin: boolean;
  last_run_at?: string | null;
  last_status?: string | null;
  last_error?: string | null;
  companies_found_count: number;
}

export interface V2TestSample {
  company_name: string;
  website: string;
  city: string;
  category: string;
}

export interface V2TestPortalResponse {
  success: boolean;
  ok: boolean;
  robotsAllowed: boolean;
  robotsReason: string;
  httpStatus: number;
  mode: string;
  durationMs: number;
  totalExtracted: number;
  error?: string | null;
  samples: V2TestSample[];
}

export interface V2CompanyMasterItem {
  id: number;
  company_name: string;
  website: string;
  city: string;
  category: string;
  source_portal_id?: number | null;
  source_portal_name?: string;
  career_url?: string;
  last_stage2_run_at?: string | null;
  created_at?: string;
}

export interface V2PortalBreakdownItem {
  id: number;
  priority_order: number;
  group_name: string;
  name: string;
  is_enabled: boolean;
  frequency: string;
  last_status?: string;
  last_run_at?: string | null;
  company_count: number;
}

export interface V2Stage2JobItem {
  id: number;
  company_name: string;
  title: string;
  city: string;
  salary: string;
  original_apply_url: string;
  source_portal_name?: string;
  synced_to_lucohire?: number;
  discovered_at?: string;
}

export interface V2RunItem {
  id: number;
  portal_id?: number | null;
  portal_name: string;
  stage: string;
  status: string;
  items_found: number;
  new_items: number;
  duplicates_skipped: number;
  robots_blocked: number;
  notes: string;
  started_at?: string;
  finished_at?: string;
}

export interface V2BridgeStatus {
  success: boolean;
  server1: {
    role: string;
    domain: string;
    ip: string;
    ingestedCompanies: number;
    ingestedJobs: number;
    totalJobDuplicatesSkipped: number;
    lastCompanySyncAt?: string | null;
    lastJobSyncAt?: string | null;
  };
  server2: {
    configuredUrl: string;
    connected: boolean;
    error?: string | null;
    health?: {
      ok: boolean;
      dbDriver: string;
      port: number;
      rateLimitMs: number;
      stage2Enabled: boolean;
      scraperServerDomain: string;
      scraperServerIp: string;
      counts: {
        portals: number;
        companies: number;
        jobs: number;
      };
    } | null;
  };
}

async function v2AdminFetch<T = any>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getAdminToken();
  const res = await fetch(`${API_URL}/v2-scraper${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const fetchV2Status = () => v2AdminFetch<V2BridgeStatus>('/status');
export const fetchV2Portals = () => v2AdminFetch<{ success: boolean; portals: V2Portal[] }>('/portals');
export const createV2Portal = (payload: {
  name: string;
  url: string;
  group_name: string;
  frequency: 'DAILY' | 'WEEKLY' | 'MONTHLY';
  extract_mode: 'preset' | 'json_api' | 'rss' | 'html_css';
  extract_config: Record<string, any>;
  is_enabled?: boolean;
}) => v2AdminFetch<{ success: boolean; portal: V2Portal }>('/portals', { method: 'POST', body: JSON.stringify(payload) });

export const updateV2Portal = (id: number, payload: Partial<V2Portal>) =>
  v2AdminFetch<{ success: boolean; portal: V2Portal }>(`/portals/${id}`, { method: 'PUT', body: JSON.stringify(payload) });

export const deleteV2Portal = (id: number) =>
  v2AdminFetch<{ success: boolean }>(`/portals/${id}`, { method: 'DELETE' });

export const testV2Portal = (payload: {
  portalId?: number;
  name?: string;
  url?: string;
  group_name?: string;
  extract_mode?: string;
  extract_config?: Record<string, any>;
}) => v2AdminFetch<V2TestPortalResponse>('/portals/test', { method: 'POST', body: JSON.stringify(payload) });

export const runV2Stage1Portal = (id: number) =>
  v2AdminFetch<{ success: boolean; result: any }>(`/portals/${id}/run-stage1`, { method: 'POST', body: '{}' });

export const runV2Stage1All = (portalIds?: number[]) =>
  v2AdminFetch<{ success: boolean; results: any[]; totalCompanyMasterCount: number }>('/stage1/run-all', {
    method: 'POST',
    body: JSON.stringify(portalIds ? { portalIds } : {}),
  });

export const fetchV2Companies = (params: { page?: number; limit?: number; search?: string; portalId?: number | null } = {}) => {
  const qs = new URLSearchParams();
  if (params.page) qs.set('page', String(params.page));
  if (params.limit) qs.set('limit', String(params.limit));
  if (params.search) qs.set('search', params.search);
  if (params.portalId) qs.set('portalId', String(params.portalId));
  return v2AdminFetch<{
    success: boolean;
    total: number;
    overallTotal: number;
    withWebsiteCount?: number;
    missingWebsiteCount?: number;
    page: number;
    limit: number;
    companies: V2CompanyMasterItem[];
    portalBreakdown: V2PortalBreakdownItem[];
  }>(`/companies?${qs.toString()}`);
};

export const createV2Company = (payload: {
  company_name: string;
  website?: string;
  city?: string;
  category?: string;
}) =>
  v2AdminFetch<{ success: boolean; company: V2CompanyMasterItem; duplicate?: boolean }>('/companies', {
    method: 'POST',
    body: JSON.stringify(payload),
  });

export interface V2Stage2Stats {
  companiesWithWebsite: number;
  companiesScraped: number;
  companiesPending: number;
  companiesWithJobs: number;
  successRatePct: number;
  totalJobs: number;
  duplicatesSkipped: number;
}

export interface V2DedupProofResponse {
  ok: boolean;
  testedUrl: string;
  duplicateUrlWithUtm: string;
  applyUrlHash: string;
  firstAttempt: { accepted: number; duplicatesSkipped: number };
  secondAttempt: { accepted: number; duplicatesSkipped: number; blocked: boolean };
  totalJobDuplicatesSkipped: number;
  testedAt?: string;
}

export const fetchV2Jobs = (params: { page?: number; limit?: number; search?: string } = {}) => {
  const qs = new URLSearchParams();
  if (params.page) qs.set('page', String(params.page));
  if (params.limit) qs.set('limit', String(params.limit));
  if (params.search) qs.set('search', params.search);
  return v2AdminFetch<{
    success: boolean;
    total: number;
    duplicatesSkipped: number;
    page: number;
    limit: number;
    jobs: V2Stage2JobItem[];
    stage2Stats?: V2Stage2Stats;
  }>(`/jobs?${qs.toString()}`);
};

export const fetchV2Runs = () => v2AdminFetch<{ success: boolean; runs: V2RunItem[] }>('/runs');

export const fetchV2Settings = () =>
  v2AdminFetch<{ success: boolean; settings: Record<string, any> }>('/settings');

export const updateV2Settings = (payload: Record<string, any>) =>
  v2AdminFetch<{ success: boolean; settings: Record<string, any> }>('/settings', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });

export const runV2Stage2 = (limitCompanies = 10) =>
  v2AdminFetch<{ success: boolean; summary: any }>('/stage2/run', {
    method: 'POST',
    body: JSON.stringify({ limitCompanies }),
  });

export const syncV2ToLucohire = () =>
  v2AdminFetch<{ ok: boolean; companiesSent: number; jobsSent: number; companyIngest: any; jobIngest: any }>(
    '/sync-to-lucohire',
    { method: 'POST', body: '{}' }
  );

export const enrichV2CompanyWebsites = (limit = 500) =>
  v2AdminFetch<{
    success: boolean;
    checked: number;
    enriched: number;
    totalCompanies?: number;
    withWebsite?: number;
    missingWebsite?: number;
  }>('/companies/enrich-websites', {
    method: 'POST',
    body: JSON.stringify({ limit }),
  });

export const fetchV2Ingested = (
  params:
    | number
    | { companiesPage?: number; companiesLimit?: number; jobsPage?: number; jobsLimit?: number } = 1,
  legacyLimit = 50
) => {
  const opts =
    typeof params === 'number'
      ? { companiesPage: params, companiesLimit: legacyLimit, jobsPage: params, jobsLimit: legacyLimit }
      : params;
  const qs = new URLSearchParams();
  if (opts.companiesPage) qs.set('companiesPage', String(opts.companiesPage));
  if (opts.companiesLimit) qs.set('companiesLimit', String(opts.companiesLimit));
  if (opts.jobsPage) qs.set('jobsPage', String(opts.jobsPage));
  if (opts.jobsLimit) qs.set('jobsLimit', String(opts.jobsLimit));
  return v2AdminFetch<{
    success: boolean;
    totalCompanies: number;
    totalJobs: number;
    lastCompaniesSent?: number;
    lastJobsSent?: number;
    totalCompanyDuplicatesSkipped?: number;
    totalJobDuplicatesSkipped: number;
    lastCompanySyncAt?: string | null;
    lastJobSyncAt?: string | null;
    lastDedupProof?: V2DedupProofResponse | null;
    lastCompanyDedupProof?: V2CompanyDedupProofResponse | null;
    companies: any[];
    jobs: any[];
  }>(`/ingested?${qs.toString()}`);
};

export interface V2CompanyDedupProofResponse {
  ok: boolean;
  testedCompanyName: string;
  duplicateCompanyName: string;
  normalizedName: string;
  firstAttempt: { accepted: number; duplicatesSkipped: number };
  secondAttempt: { accepted: number; duplicatesSkipped: number; blocked: boolean };
  totalCompanyDuplicatesSkipped: number;
  testedAt?: string;
}

export interface V2StudentDedupProofResponse {
  ok: boolean;
  collegeName: string;
  rollNo: string;
  dedupHash: string;
  firstAttempt: { accepted: number; duplicatesSkipped: number };
  secondAttempt: { accepted: number; duplicatesSkipped: number; blocked: boolean };
  testedAt?: string;
}

export interface V2CollegeDirectoryItem {
  id: number;
  college_name: string;
  directory_url: string;
  course_branch: string;
  is_builtin: boolean;
  last_run_at?: string | null;
  last_status?: string | null;
  students_found: number;
  new_inserted: number;
  duplicates_blocked: number;
  last_error?: string | null;
}

export const testV2DuplicateApplyUrl = () =>
  v2AdminFetch<V2DedupProofResponse>('/test-dedup', { method: 'POST', body: '{}' });

export const testV2CompanyDuplicate = () =>
  v2AdminFetch<V2CompanyDedupProofResponse>('/test-company-dedup', { method: 'POST', body: '{}' });

export interface V2CollegeStudentItem {
  id: number;
  college_name: string;
  college_url: string;
  student_name: string;
  course_branch: string;
  batch_year: string;
  roll_or_id: string;
  email: string;
  phone: string;
  profile_url: string;
  skills_or_notes: string;
  source_page_url: string;
  discovered_at?: string;
}

export interface V2CollegeSummaryItem {
  college_name: string;
  college_url: string;
  student_count: number;
}

export interface V2CollegeStudentsStats {
  totalStudents: number;
  totalColleges: number;
  withEmail: number;
  withProfile: number;
}

export interface V2CollegeScrapeResponse {
  success: boolean;
  ok: boolean;
  status: string;
  collegeName: string;
  collegeUrl: string;
  pagesScanned: number;
  visitedUrls: string[];
  robotsBlockedCount: number;
  found: number;
  newInserted: number;
  duplicatesSkipped: number;
  students: V2CollegeStudentItem[];
  errors: string[];
}

export const scrapeV2CollegeStudents = (payload: {
  collegeName?: string;
  collegeUrl: string;
  maxPages?: number;
}) =>
  v2AdminFetch<V2CollegeScrapeResponse>('/college-students/scrape', {
    method: 'POST',
    body: JSON.stringify(payload),
  });

export const fetchV2CollegeStudents = (params: {
  page?: number;
  limit?: number;
  search?: string;
  college?: string;
} = {}) => {
  const qs = new URLSearchParams();
  if (params.page) qs.set('page', String(params.page));
  if (params.limit) qs.set('limit', String(params.limit));
  if (params.search) qs.set('search', params.search);
  if (params.college) qs.set('college', params.college);
  return v2AdminFetch<{
    success: boolean;
    total: number;
    overallTotal: number;
    page: number;
    limit: number;
    students: V2CollegeStudentItem[];
    colleges: V2CollegeSummaryItem[];
    stats: V2CollegeStudentsStats;
  }>(`/college-students?${qs.toString()}`);
};

export const deleteV2CollegeStudents = (college?: string) => {
  const qs = college ? `?college=${encodeURIComponent(college)}` : '';
  return v2AdminFetch<{ success: boolean; deleted: number }>(`/college-students${qs}`, {
    method: 'DELETE',
  });
};

export const fetchV2CollegeDirectories = () =>
  v2AdminFetch<{
    success: boolean;
    directories: V2CollegeDirectoryItem[];
    lastStudentDedupProof?: V2StudentDedupProofResponse | null;
  }>('/college-directories');

export const createV2CollegeDirectory = (payload: {
  collegeName: string;
  directoryUrl: string;
  courseBranch?: string;
}) =>
  v2AdminFetch<{ success: boolean; directory: V2CollegeDirectoryItem }>('/college-directories', {
    method: 'POST',
    body: JSON.stringify(payload),
  });

export const runV2CollegeDirectory = (id: number) =>
  v2AdminFetch<{ success: boolean; result: V2CollegeScrapeResponse; directory: V2CollegeDirectoryItem }>(
    `/college-directories/${id}/run`,
    { method: 'POST', body: '{}' }
  );

export const deleteV2CollegeDirectory = (id: number) =>
  v2AdminFetch<{ success: boolean }>(`/college-directories/${id}`, { method: 'DELETE' });

export const testV2StudentDuplicate = () =>
  v2AdminFetch<V2StudentDedupProofResponse>('/college-students/test-dedup', {
    method: 'POST',
    body: '{}',
  });
