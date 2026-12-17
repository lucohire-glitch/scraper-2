import {
  API_URL,
  getCurrentUser,
  getUserRole,
  logout,
  getSiteSettings,
  PlanItem,
  UserCreditBalance,
  ScrapedPublicJob,
  JobSuggestionItem,
  JobSuggestionsResponse,
  LiveStatsData,
  SiteSettings,
} from './publicApi';
import { getFunnelAttributionHeaders } from './utils/funnelTracker';

export * from './publicApi';

async function request<T = any>(path: string, body: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getFunnelAttributionHeaders() },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error('Cannot reach server. Please try again.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Request failed');
  if (data.token) {
    localStorage.setItem('luco_token', data.token);
    if (data.role) localStorage.setItem('luco_role', data.role);
    if (data.user) localStorage.setItem('luco_user', JSON.stringify(data.user));
  }
  return data;
}

export const sendOtp = async (target: string, type: 'email' | 'mobile' = 'email') => {
  const data = await request<{ success: boolean; otp: string; message: string }>('/auth/send-otp', { target, type });
  console.log(`%c[LucoHire OTP for ${target} (${type})]: ${data.otp}`, 'background: #22c55e; color: #ffffff; font-weight: bold; padding: 4px 8px; border-radius: 4px; font-size: 14px;');
  return data;
};

export const verifyOtp = (target: string, otp: string) => request<{ success: boolean; message: string }>('/auth/verify-otp', { target, otp });

export const candidateSignup = (payload: Record<string, any>) => request('/auth/candidate/signup', payload);
export const recruiterSignup = (payload: Record<string, any>) => request('/auth/recruiter/signup', payload);
export const login = (email: string, password: string) => request('/auth/login', { email, password });
export const googleLogin = (payload: { credential?: string; access_token?: string; user_info?: any; role?: string; test_user?: any }) =>
  request<{ token: string; role: string; user: any }>('/auth/google', payload);

export const facebookLogin = (payload: { access_token?: string; code?: string; redirect_uri?: string; role?: string; test_user?: any }) =>
  request<{ token: string; role: string; user: any }>('/auth/facebook', payload);

export const linkedinLogin = (payload: { code?: string; redirect_uri?: string; access_token?: string; role?: string; test_user?: any }) =>
  request<{ token: string; role: string; user: any }>('/auth/linkedin', payload);

export const getSocialConfig = async (): Promise<{
  google: { clientId: string; enabled: boolean };
  facebook: { appId: string; enabled: boolean };
  linkedin: { clientId: string; enabled: boolean };
}> => {
  try {
    const res = await fetch(`${API_URL}/auth/social-config`);
    if (res.ok) return await res.json();
  } catch { }
  return {
    google: { clientId: '229774911337-cs1qkiri0q3bhdcpi7bqbqiaj0thqe4q.apps.googleusercontent.com', enabled: true },
    facebook: { appId: '', enabled: false },
    linkedin: { clientId: '', enabled: false },
  };
};

export const isAuthenticated = () => !!localStorage.getItem('luco_token');

// ==========================================
// ADMIN API HELPERS
// ==========================================

export const getAdminToken = () => localStorage.getItem('luco_admin_token') || '';
export const isAdminAuthenticated = () => !!getAdminToken();

export const getAdminUser = () => {
  try {
    const raw = localStorage.getItem('luco_admin_user');
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

export const adminLogout = () => {
  localStorage.removeItem('luco_admin_token');
  localStorage.removeItem('luco_admin_user');
};

export async function adminApiRequest<T = any>(
  path: string,
  options: { method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'; body?: unknown } = {}
): Promise<T> {
  const { method = 'GET', body } = options;
  const token = getAdminToken();

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error('Cannot reach server. Please check your backend connection.');
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Admin request failed.');
  }

  return data;
}

export const adminGetStatus = () =>
  adminApiRequest<{ hasAdmin: boolean; adminCount: number }>('/admin/status');

export const adminRegister = async (payload: { name: string; email: string; password: string }) => {
  const data = await adminApiRequest<{ token: string; role: string; user: any; message: string }>(
    '/admin/register',
    { method: 'POST', body: payload }
  );
  if (data.token) {
    localStorage.setItem('luco_admin_token', data.token);
    localStorage.setItem('luco_admin_user', JSON.stringify(data.user));
  }
  return data;
};

export const adminLogin = async (email: string, password: string) => {
  const data = await adminApiRequest<{ token: string; role: string; user: any; message: string }>(
    '/admin/login',
    { method: 'POST', body: { email, password } }
  );
  if (data.token) {
    localStorage.setItem('luco_admin_token', data.token);
    localStorage.setItem('luco_admin_user', JSON.stringify(data.user));
  }
  return data;
};

export const adminGetStats = () =>
  adminApiRequest<{ totalCandidates: number; totalRecruiters: number; totalUsers: number; totalAdmins: number }>(
    '/admin/stats'
  );

export const adminGetUsers = () =>
  adminApiRequest<{ count: number; users: any[] }>('/admin/users');

export const adminDeleteUser = (role: 'candidate' | 'recruiter', id: number | string) =>
  adminApiRequest<{ success: boolean; message: string; deletedId: number; role: string }>(
    `/admin/users/${role}/${id}`,
    { method: 'DELETE' }
  );

// ==========================================
// ADMIN & PUBLIC PLAN MANAGEMENT (CRUD)
// ==========================================

export const consumeUserCredit = async (payload?: { email?: string; action_type?: string }): Promise<{ success: boolean; credits_remaining?: number; credits_total?: number; message?: string; error?: string; code?: string }> => {
  const token = typeof window !== 'undefined' ? (localStorage.getItem('token') || localStorage.getItem('luco_token')) : null;
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  const res = await fetch(`${API_URL}/credits/consume`, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload || {}),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.message || data.error || 'Your uses are finished, please upgrade your plan.');
  }
  return data;
};

export const adminAdjustCredits = (payload: { userId?: number; email?: string; creditsToAdd?: number; setTotalCredits?: number; setRemainingCredits?: number }) =>
  adminApiRequest<{ success: boolean; message: string; candidate: any }>(
    '/credits/admin/adjust',
    { method: 'POST', body: payload }
  );

export const adminGetPlans = (category?: string) =>
  adminApiRequest<{ success: boolean; stats: any; plans: PlanItem[] }>(
    `/admin/plans${category && category !== 'all' ? `?category=${category}` : ''}`
  );

export const adminCreatePlan = (payload: Partial<PlanItem>) =>
  adminApiRequest<{ success: boolean; message: string; plan: PlanItem }>(
    '/admin/plans',
    { method: 'POST', body: payload }
  );

export const adminUpdatePlan = (id: number, payload: Partial<PlanItem>) =>
  adminApiRequest<{ success: boolean; message: string; plan: PlanItem }>(
    `/admin/plans/${id}`,
    { method: 'PUT', body: payload }
  );

export const adminDeletePlan = (id: number) =>
  adminApiRequest<{ success: boolean; message: string; deletedId: number }>(
    `/admin/plans/${id}`,
    { method: 'DELETE' }
  );

// ==========================================
// CAREER PATHS MANAGEMENT (CHOOSE YOUR PATH CRUD)
// ==========================================

export interface CareerPathItem {
  id: number;
  path_key?: string;
  custom_id?: string;
  title: string;
  sub?: string;
  badge?: string;
  recommended?: boolean;
  syllabus?: string[];
  kya?: string;
  one_liner?: string;
  lessons?: number;
  jobs?: number;
  quick_wins?: Array<{ n: string; skill: string; time: string; jobs: string; line: string }>;
  sort_order?: number;
  is_active?: boolean;
  created_at?: string;
  updated_at?: string;
}

export const getPublicCareerPaths = async (): Promise<{ success: boolean; paths: CareerPathItem[] }> => {
  try {
    const res = await fetch(`${API_URL}/paths`);
    if (!res.ok) throw new Error('Failed to fetch paths');
    return await res.json();
  } catch {
    return { success: false, paths: [] };
  }
};

export const adminGetCareerPaths = () =>
  adminApiRequest<{ success: boolean; count: number; paths: CareerPathItem[] }>('/admin/paths');

export const adminCreateCareerPath = (payload: Partial<CareerPathItem>) =>
  adminApiRequest<{ success: boolean; message: string; path: CareerPathItem }>('/admin/paths', {
    method: 'POST',
    body: payload,
  });

export const adminUpdateCareerPath = (id: number, payload: Partial<CareerPathItem>) =>
  adminApiRequest<{ success: boolean; message: string; path: CareerPathItem }>(`/admin/paths/${id}`, {
    method: 'PUT',
    body: payload,
  });

export const adminDeleteCareerPath = (id: number) =>
  adminApiRequest<{ success: boolean; message: string; deletedId: number }>(`/admin/paths/${id}`, {
    method: 'DELETE',
  });

// ==========================================
// RESUME SKILLS & JD KEYWORDS API
// ==========================================

export interface ResumeSkillItem {
  id: number;
  category: 'rising' | 'keyword' | 'outdated' | 'fading';
  skill_name: string;
  trend?: string;
  jobs?: string;
  salary?: string;
  learn_time?: string;
  note?: string;
  is_active?: boolean;
  sort_order?: number;
  created_at?: string;
  updated_at?: string;
}

export const getPublicResumeSkills = async (): Promise<{
  success: boolean;
  rising: ResumeSkillItem[];
  keywords: ResumeSkillItem[];
  all: ResumeSkillItem[];
}> => {
  try {
    const res = await fetch(`${API_URL}/skills`);
    if (!res.ok) throw new Error('Failed to fetch skills');
    return await res.json();
  } catch {
    return { success: false, rising: [], keywords: [], all: [] };
  }
};

export const adminGetResumeSkills = () =>
  adminApiRequest<{ success: boolean; count: number; skills: ResumeSkillItem[] }>('/admin/skills');

export const adminCreateResumeSkill = (payload: Partial<ResumeSkillItem>) =>
  adminApiRequest<{ success: boolean; message: string; skill: ResumeSkillItem }>('/admin/skills', {
    method: 'POST',
    body: payload,
  });

export const adminUpdateResumeSkill = (id: number, payload: Partial<ResumeSkillItem>) =>
  adminApiRequest<{ success: boolean; message: string; skill: ResumeSkillItem }>(`/admin/skills/${id}`, {
    method: 'PUT',
    body: payload,
  });

export const adminDeleteResumeSkill = (id: number) =>
  adminApiRequest<{ success: boolean; message: string; deletedId: number }>(`/admin/skills/${id}`, {
    method: 'DELETE',
  });

export const saveCandidatePathAndPlan = async (payload: {
  selected_path?: any;
  resume_data?: any;
  purchased_plan?: any;
}) => {
  const token = localStorage.getItem('luco_token');
  if (!token) return null;
  try {
    const res = await fetch(`${API_URL}/auth/candidate/path-and-plan`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });
    return await res.json();
  } catch {
    return null;
  }
};

export const analyzeResumeAPI = async (payload: {
  resume_text?: string;
  resume_name?: string;
  job_description?: string;
}) => {
  const token = localStorage.getItem('luco_token');
  const headers: Record<string, string> = { 'Content-Type': 'application/json', ...getFunnelAttributionHeaders() };
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const res = await fetch(`${API_URL}/resume/analyze`, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to analyze resume');
  return data;
};

// ==========================================
// UNIVERSAL JOB SCRAPING ENGINE (v2) APIs
// ==========================================

export interface ScrapedCompany {
  id: number;
  name: string;
  symbol?: string;
  website: string;
  career_url: string;
  contact_email: string;
  ats_provider: string;
  access_status: 'ALLOWED' | 'ALLOWED_API_ONLY' | 'RESTRICTED' | 'BLOCKED_BY_OWNER' | 'UNDER_REVIEW';
  verification_status: 'Verified' | 'Needs review';
  country?: string;
  last_scanned_at?: string;
  latest_scan_at?: string;
  effective_last_scanned_at?: string;
  structure_memory?: any;
  is_scan_enabled?: boolean;
  scan_frequency?: 'AUTO' | 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'CUSTOM' | 'PAUSED';
  effective_frequency?: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'CUSTOM' | 'PAUSED';
  custom_scan_date?: string | null;
  next_scheduled_scan_at?: string | null;
  consecutive_zero_scans?: number;
  active_jobs_count?: number;
  recent_7d_jobs_added?: number;
  total_scans_count?: number;
  positive_scans_count?: number;
  latest_scan_status?: string;
  latest_scan_coverage?: string;
  latest_reported_count?: number;
  latest_snapshot_data?: any;
  queue_task_id?: number | null;
  queue_status?: 'QUEUED' | 'RUNNING' | 'RETRY_SCHEDULED' | null;
  queue_batch_id?: number | null;
  queue_started_at?: string | null;
  queue_position?: number | null;
}

export interface ScraperGlobalSettings {
  global_enabled: boolean;
  smart_auto_frequency: boolean;
  daily_min_jobs?: number;
  weekly_min_jobs?: number;
  auto_pause_zero_scans?: number;
  worker_concurrency?: number;
}

export interface ScraperCompaniesSummaryCounts {
  total: number;
  onCount: number;
  offCount: number;
  completedCount?: number;
  inQueueCount?: number;
  dailyCount: number;
  weeklyCount: number;
  monthlyCount: number;
  customCount: number;
  pausedCount: number;
}

export interface ScraperStorageSummary {
  databaseEngine: string;
  tables: {
    companies: string;
    jobs: string;
    scanRuns: string;
    queue: string;
    batches: string;
  };
  total_companies: number;
  scanned_companies: number;
  companies_with_email: number;
  active_jobs_stored: number;
  total_jobs_rows: number;
  companies_with_jobs: number;
  total_scan_runs: number;
}

export interface ScraperCompanyOption {
  id: number;
  name: string;
  symbol?: string;
  active_jobs_count: number;
  effective_frequency: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'CUSTOM' | 'PAUSED' | string;
  matched_jobs_count?: number;
}

export interface ScraperCardStats {
  period: 'all' | 'today' | 'weekly' | 'monthly' | 'custom';
  from: string;
  to: string;
  label: string;
  totalCompanies: number;
  companiesScanned: number;
  companiesAdded: number;
  jobsExtracted: number;
  scanRuns: number;
  succeededTasks: number;
  failedTasks: number;
  queuesCreated: number;
}

export interface ScraperImportBatch {
  id: number;
  label: string;
  status: 'QUEUED' | 'RUNNING' | 'PAUSED' | 'PROCESSING' | 'COMPLETED' | 'STOPPED' | 'CANCELLED' | 'FAILED' | 'REMOVED';
  total: number;
  processed: number;
  succeeded: number;
  failed: number;
  running: number;
  queued: number;
  percent: number;
  batchSize?: number;
  totalSubBatches?: number;
  currentSubBatch?: number;
  pausedByManual?: boolean;
  startedAt?: string | null;
  pausedAt?: string | null;
  completedAt?: string | null;
  createdAt?: string | null;
  elapsedSeconds?: number;
  remaining?: number;
  companiesPerMin?: number;
  etaSeconds?: number;
  currentCompanies?: string[];
  isFileBacked?: boolean;
  sourceFileBytes?: number;
  processedFileBytes?: number;
  uploadComplete?: boolean;
  isRemoved?: boolean;
  removedAt?: string | null;
  previousStatus?: string;
  fileHash?: string;
  sourceFileName?: string;
  skippedDuplicates?: number;
}

export interface ScraperQueueReportItem {
  id: number;
  company_id: number;
  company_name: string;
  status: string;
  subBatch: number;
  jobsExtracted: number;
  scanStatus: string;
  error: string;
  attempts: number;
  maxAttempts: number;
  durationSeconds: number | null;
  completedAt: string | null;
}

export interface ScraperQueueReport {
  batch: ScraperImportBatch;
  totalJobsFound: number;
  succeededCount: number;
  failedCount: number;
  pendingCount?: number;
  succeededList: ScraperQueueReportItem[];
  failedList: ScraperQueueReportItem[];
  pendingList?: ScraperQueueReportItem[];
  items?: ScraperQueueReportItem[];
  pagination?: {
    tab: string;
    page: number;
    pageSize: number;
    totalItems: number;
    totalPages: number;
    search?: string;
  };
  errorBreakdown: Array<{ error: string; count: number }>;
  subBatchSummary: Array<{
    subBatch: number;
    total: number;
    succeeded: number;
    failed: number;
    stopped: number;
    remaining: number;
  }>;
}

export interface ScrapedJob {
  id: number;
  company_id: number;
  company_name: string;
  company_website?: string;
  company_email?: string;
  title: string;
  location: string;
  work_mode: string;
  employment_type: string;
  department?: string;
  experience?: string;
  salary?: string;
  skills?: string[];
  description?: string;
  original_job_url: string;
  apply_url: string;
  ats_provider?: string;
  extraction_method?: string;
  confidence_score?: number;
  status: 'ACTIVE' | 'DISCOVERED' | 'SUSPECTED_REMOVED' | 'EXPIRED' | 'UNPUBLISHED';
  is_published: boolean;
  last_verified_at: string;
}

export interface ScraperScanRun {
  id: number;
  company_id: number;
  company_name: string;
  status: 'PASS' | 'PARTIAL' | 'INCOMPLETE' | 'MANUAL_REVIEW' | 'SOURCE_ERROR' | 'NO_OPENINGS' | 'ACCESS_RESTRICTED';
  coverage: 'COMPLETE' | 'PARTIAL' | 'UNKNOWN';
  extraction_method: string;
  jobs_found: number;
  reported_job_count?: number;
  pages_visited: number;
  filters_explored: number;
  duration_seconds: number;
  failed_stage?: string;
  http_status_summary?: string;
  snapshot_data?: any;
  incomplete_sections?: string[];
  pending_tasks?: string[];
  outcome_notes?: string;
  retry_outcome?: string;
  created_at: string;
}

export interface DynamicFilterOption {
  id?: string;
  label: string;
  value?: string;
  count?: number;
}

export interface DynamicJobFiltersResponse {
  success: boolean;
  totalJobs: number;
  categories: DynamicFilterOption[];
  workModes: DynamicFilterOption[];
  locations: DynamicFilterOption[];
  experience: DynamicFilterOption[];
  employmentTypes: DynamicFilterOption[];
}

// 1c. Dynamic Filters Metadata API
export const fetchDynamicJobFilters = async (params: {
  category?: string;
  location?: string;
  work_mode?: string;
  experience?: string;
  employment_type?: string;
  search?: string;
} = {}): Promise<DynamicJobFiltersResponse | null> => {
  try {
    const query = new URLSearchParams();
    if (params.category) query.append('category', params.category);
    if (params.location) query.append('location', params.location);
    if (params.work_mode) query.append('work_mode', params.work_mode);
    if (params.experience) query.append('experience', params.experience);
    if (params.employment_type) query.append('employment_type', params.employment_type);
    if (params.search) query.append('search', params.search);

    const res = await fetch(`${API_URL}/scraper/filters?${query.toString()}`);
    if (!res.ok) return null;
    return (await res.json()) as DynamicJobFiltersResponse;
  } catch {
    return null;
  }
};

// 2. Admin Scraper APIs
const authHeaders = () => {
  const token = getAdminToken() || localStorage.getItem('luco_token');
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
};

export const fetchScraperCompanies = async (params?: {
  paginated?: boolean;
  page?: number;
  pageSize?: number;
  search?: string;
  frequencyFilter?: string;
  statusFilter?: string;
  hiringFilter?: string;
  emailFilter?: string;
  sortBy?: string;
  datePeriod?: string;
  dateFrom?: string;
  dateTo?: string;
}) => {
  const qs = new URLSearchParams();
  if (params) {
    qs.set('paginated', String(params.paginated ?? true));
    if (params.page) qs.set('page', String(params.page));
    if (params.pageSize) qs.set('pageSize', String(params.pageSize));
    if (params.search) qs.set('search', params.search);
    if (params.frequencyFilter) qs.set('frequencyFilter', params.frequencyFilter);
    if (params.statusFilter) qs.set('statusFilter', params.statusFilter);
    if (params.hiringFilter) qs.set('hiringFilter', params.hiringFilter);
    if (params.emailFilter) qs.set('emailFilter', params.emailFilter);
    if (params.sortBy) qs.set('sortBy', params.sortBy);
    if (params.datePeriod && params.datePeriod !== 'all') qs.set('datePeriod', params.datePeriod);
    if (params.dateFrom) qs.set('dateFrom', params.dateFrom);
    if (params.dateTo) qs.set('dateTo', params.dateTo);
  }
  const url = qs.toString() ? `${API_URL}/scraper/companies?${qs.toString()}` : `${API_URL}/scraper/companies`;
  const res = await fetch(url, { headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to fetch companies');
  return data;
};

export const fetchScraperSettings = async () => {
  const res = await fetch(`${API_URL}/scraper/settings`, { headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to load scraper settings');
  return data as { success: boolean; settings: ScraperGlobalSettings };
};

export const updateScraperSettings = async (payload: Partial<ScraperGlobalSettings>) => {
  const res = await fetch(`${API_URL}/scraper/settings`, {
    method: 'PUT',
    headers: authHeaders(),
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to update scraper settings');
  return data as { success: boolean; settings: ScraperGlobalSettings };
};

export const applySmartAutoFrequency = async () => {
  const res = await fetch(`${API_URL}/scraper/settings/apply-smart-frequency`, {
    method: 'POST',
    headers: authHeaders(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to apply smart auto frequency');
  return data;
};

export const updateCompanySchedule = async (
  companyId: number,
  payload: {
    is_scan_enabled?: boolean;
    scan_frequency?: 'AUTO' | 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'CUSTOM' | 'PAUSED';
    custom_scan_date?: string | null;
  }
) => {
  const res = await fetch(`${API_URL}/scraper/companies/${companyId}/schedule`, {
    method: 'PUT',
    headers: authHeaders(),
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to update company schedule');
  return data as { success: boolean; company: ScrapedCompany };
};

export const addScraperCompany = async (payload: { name: string; website?: string; careerUrl?: string; contactEmail?: string }) => {
  const res = await fetch(`${API_URL}/scraper/companies`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to add company');
  return data;
};

export const importScraperCsv = async (
  payload:
    | Array<{ name: string; website?: string; country?: string; contactEmail?: string; symbol?: string }>
    | {
        companies?: Array<{ name: string; website?: string; country?: string; contactEmail?: string; symbol?: string }>;
        csvText?: string;
        label?: string;
        autoQueue?: boolean;
        batchSize?: number;
        appendToBatchId?: number;
        startOffset?: number;
        isFinalChunk?: boolean;
        fileHash?: string;
        allowRescan?: boolean;
      }
) => {
  const body = Array.isArray(payload) ? { companies: payload } : payload;
  const res = await fetch(`${API_URL}/scraper/companies/import-csv`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to import CSV');
  return data;
};

export const initScraperCsvFileUpload = async (payload: {
  fileName: string;
  label?: string;
  totalBytes: number;
  estimatedRows: number;
  batchSize?: number;
  headerLine?: string;
  fileHash?: string;
}) => {
  const res = await fetch(`${API_URL}/scraper/companies/import-csv-file/init`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to initialize streaming CSV file upload');
  return data as {
    success: boolean;
    duplicate?: boolean;
    inTrash?: boolean;
    message?: string;
    existingBatch?: ScraperImportBatch;
    batch: ScraperImportBatch;
  };
};

export const appendScraperCsvFileChunk = async (payload: {
  batchId: number;
  chunkText: string;
  chunkIndex: number;
  isFinalChunk: boolean;
}) => {
  const res = await fetch(`${API_URL}/scraper/companies/import-csv-file/chunk`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to upload CSV file chunk');
  return data as {
    success: boolean;
    batch: ScraperImportBatch;
    receivedBytes: number;
    processedBytes: number;
    enqueuedInitial?: number;
  };
};

export const triggerScraperBatchScan = async (
  companyIdsOrFilter: number[] | Record<string, any>,
  label?: string,
  batchSize: number = 100
) => {
  const body = Array.isArray(companyIdsOrFilter)
    ? { companyIds: companyIdsOrFilter, label, batchSize }
    : { filter: companyIdsOrFilter, label, batchSize };
  const res = await fetch(`${API_URL}/scraper/companies/scan-batch`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to start batch scan');
  return data;
};

export const cancelScraperQueue = async () => {
  const res = await fetch(`${API_URL}/scraper/queue/cancel`, {
    method: 'POST',
    headers: authHeaders(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to cancel queue');
  return data;
};

export const pauseScraperQueueBatch = async (batchId: number) => {
  const res = await fetch(`${API_URL}/scraper/queue/batches/${batchId}/pause`, {
    method: 'POST',
    headers: authHeaders(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to pause queue');
  return data as { success: boolean; batch: ScraperImportBatch };
};

export const resumeScraperQueueBatch = async (batchId: number) => {
  const res = await fetch(`${API_URL}/scraper/queue/batches/${batchId}/resume`, {
    method: 'POST',
    headers: authHeaders(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to resume queue');
  return data as { success: boolean; batch: ScraperImportBatch };
};

export const stopScraperQueueBatch = async (batchId: number) => {
  const res = await fetch(`${API_URL}/scraper/queue/batches/${batchId}/stop`, {
    method: 'POST',
    headers: authHeaders(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to stop queue');
  return data as { success: boolean; batch: ScraperImportBatch };
};

export const removeScraperQueueBatch = async (batchId: number) => {
  const res = await fetch(`${API_URL}/scraper/queue/batches/${batchId}/remove`, {
    method: 'POST',
    headers: authHeaders(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to remove queue');
  return data as { success: boolean; batch: ScraperImportBatch };
};

export const restoreScraperQueueBatch = async (batchId: number) => {
  const res = await fetch(`${API_URL}/scraper/queue/batches/${batchId}/restore`, {
    method: 'POST',
    headers: authHeaders(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to restore queue');
  return data as { success: boolean; batch: ScraperImportBatch };
};

export const fetchScraperQueueReport = async (
  batchId: number,
  params?: { tab?: string; page?: number; pageSize?: number; search?: string }
) => {
  const qs = new URLSearchParams();
  if (params?.tab) qs.set('tab', params.tab);
  if (params?.page) qs.set('page', String(params.page));
  if (params?.pageSize) qs.set('pageSize', String(params.pageSize));
  if (params?.search) qs.set('search', params.search);
  const url = qs.toString()
    ? `${API_URL}/scraper/queue/batches/${batchId}/report?${qs.toString()}`
    : `${API_URL}/scraper/queue/batches/${batchId}/report`;
  const res = await fetch(url, {
    headers: authHeaders(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to load queue report');
  return data as { success: boolean; report: ScraperQueueReport };
};

export const sendScraperCompanyEmail = async (payload: {
  to: string;
  subject: string;
  message: string;
}) => {
  const res = await fetch(`${API_URL}/scraper/send-email`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to send email');
  return data as {
    success: boolean;
    sent: boolean;
    provider?: string;
    id?: string | null;
    error?: string | null;
  };
};

export const quickScanSingleCompany = async (payload: {
  name: string;
  website?: string;
  contactEmail?: string;
  keyword?: string;
  location?: string;
}) => {
  const res = await fetch(`${API_URL}/scraper/companies/quick-scan`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.reason || data.error || 'Failed to run manual company scan');
  return data;
};

export const triggerCompanyScan = async (companyId: number, options: { keyword?: string; title?: string; location?: string } = {}) => {
  const res = await fetch(`${API_URL}/scraper/companies/${companyId}/scan`, {
    method: 'POST',
    headers: { ...authHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify(options),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to scan company');
  return data;
};

export const triggerScanAll = async () => {
  const res = await fetch(`${API_URL}/scraper/scan-all`, {
    method: 'POST',
    headers: authHeaders(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to run batch scans');
  return data;
};

export const fetchScraperScans = async (companyId?: number) => {
  const url = companyId ? `${API_URL}/scraper/scans?company_id=${companyId}` : `${API_URL}/scraper/scans`;
  const res = await fetch(url, { headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to fetch scans');
  return data;
};

export const fetchScraperScanDetails = async (scanId: number) => {
  const res = await fetch(`${API_URL}/scraper/scans/${scanId}`, { headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to fetch scan details');
  return data;
};

export const retryScraperPending = async (scanId: number) => {
  const res = await fetch(`${API_URL}/scraper/scans/${scanId}/retry-pending`, {
    method: 'POST',
    headers: authHeaders(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to retry pending');
  return data;
};

export const fetchScraperCompanyOptions = async (q: string = '', limit: number = 40) => {
  const qs = new URLSearchParams();
  if (q.trim()) qs.set('q', q.trim());
  qs.set('limit', String(limit));
  const res = await fetch(`${API_URL}/scraper/companies/search-options?${qs.toString()}`, { headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to search companies');
  return data as { success: boolean; options: ScraperCompanyOption[] };
};

export const fetchScraperCardStats = async (params: {
  period: 'all' | 'today' | 'weekly' | 'monthly' | 'custom';
  from?: string;
  to?: string;
}) => {
  const qs = new URLSearchParams();
  qs.set('period', params.period);
  if (params.from) qs.set('from', params.from);
  if (params.to) qs.set('to', params.to);
  const res = await fetch(`${API_URL}/scraper/analytics-cards?${qs.toString()}`, { headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to load card stats');
  return data as { success: boolean; stats: ScraperCardStats };
};

export const fetchScraperJobs = async (params: {
  company_id?: number;
  company_name?: string;
  company_query?: string;
  title?: string;
  location?: string;
  work_mode?: string;
  status?: string;
  search?: string;
  date_from?: string;
  date_to?: string;
  limit?: number;
  offset?: number;
} = {}) => {
  const query = new URLSearchParams();
  if (params.company_id) query.append('company_id', String(params.company_id));
  if (params.company_name) query.append('company_name', params.company_name);
  if (params.company_query) query.append('company_query', params.company_query);
  if (params.title) query.append('title', params.title);
  if (params.location) query.append('location', params.location);
  if (params.work_mode) query.append('work_mode', params.work_mode);
  if (params.status) query.append('status', params.status);
  if (params.search) query.append('search', params.search);
  if (params.date_from) query.append('date_from', params.date_from);
  if (params.date_to) query.append('date_to', params.date_to);
  if (params.limit) query.append('limit', String(params.limit));
  if (params.offset !== undefined) query.append('offset', String(params.offset));

  const res = await fetch(`${API_URL}/scraper/jobs?${query.toString()}`, { headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to fetch jobs');
  return data;
};

export const toggleScraperJobPublish = async (jobId: number, is_published: boolean) => {
  const res = await fetch(`${API_URL}/scraper/jobs/${jobId}/publish`, {
    method: 'PUT',
    headers: authHeaders(),
    body: JSON.stringify({ is_published }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to toggle job status');
  return data;
};

export const deleteScraperJob = async (jobId: number) => {
  const res = await fetch(`${API_URL}/scraper/jobs/${jobId}`, {
    method: 'DELETE',
    headers: authHeaders(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to delete job');
  return data;
};





// 3. Watchdog Alerts & Background Queue APIs
export interface ScraperAlert {
  id: number;
  company_id: number;
  company_name: string;
  alert_type: 'COUNT_DROP_30' | 'ZERO_JOBS' | 'COUNT_DISCREPANCY';
  severity: 'CRITICAL' | 'WARNING' | 'INFO';
  previous_count: number;
  current_count: number;
  percentage_drop: number;
  message: string;
  status: 'ACTIVE' | 'ACKNOWLEDGED' | 'RESOLVED';
  created_at: string;
  resolved_at?: string;
}

export const fetchScraperAlerts = async (status: string = 'ACTIVE') => {
  const res = await fetch(`${API_URL}/scraper/alerts?status=${status}`, { headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to fetch alerts');
  return data as { success: boolean; alerts: ScraperAlert[]; stats: any };
};

export const resolveScraperAlert = async (alertId: number) => {
  const res = await fetch(`${API_URL}/scraper/alerts/${alertId}/resolve`, {
    method: 'PUT',
    headers: authHeaders()
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to resolve alert');
  return data;
};

export const fetchScraperQueue = async () => {
  const res = await fetch(`${API_URL}/scraper/queue`, { headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to fetch queue stats');
  return data;
};

export const processScraperQueueBatch = async (concurrency: number = 2, maxTasks: number = 4) => {
  const res = await fetch(`${API_URL}/scraper/queue/process-batch`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ concurrency, maxTasks })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to process queue batch');
  return data;
};

export const retryIncompleteScrapes = async () => {
  const res = await fetch(`${API_URL}/scraper/queue/retry-incomplete`, {
    method: 'POST',
    headers: authHeaders()
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to retry incomplete scans');
  return data;
};

export const updateSiteSettings = async (settings: Partial<SiteSettings>): Promise<any> => {
  try {
    const res = await fetch(`${API_URL}/admin/settings`, {
      method: 'PUT',
      headers: authHeaders(),
      body: JSON.stringify(settings)
    });
    const data = await res.json().catch(() => ({}));
    if (settings.freelancers_enabled !== undefined) {
      localStorage.setItem('luco_freelancers_enabled', String(settings.freelancers_enabled));
      // Dispatch storage event so all components/tabs update immediately
      window.dispatchEvent(new Event('luco_settings_updated'));
    }
    return data;
  } catch (err) {
    if (settings.freelancers_enabled !== undefined) {
      localStorage.setItem('luco_freelancers_enabled', String(settings.freelancers_enabled));
      window.dispatchEvent(new Event('luco_settings_updated'));
    }
    return { success: true, freelancers_enabled: settings.freelancers_enabled };
  }
};


// 7. Footer / service pages (admin-managed content)
export interface SitePageRecord {
  slug: string;
  title: string;
  content: string;
  updated_at?: string;
}

/** Public: returns the admin-customised version of a page, or null when the default should be shown */
export const fetchSitePage = async (slug: string): Promise<SitePageRecord | null> => {
  try {
    const res = await fetch(`${API_URL}/pages/${encodeURIComponent(slug)}`);
    if (!res.ok) return null;
    const data = await res.json();
    return data?.page || null;
  } catch {
    return null;
  }
};

export const adminFetchSitePages = async (): Promise<SitePageRecord[]> => {
  const res = await fetch(`${API_URL}/admin/pages`, { headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to load pages');
  return data.pages || [];
};

export const adminSaveSitePage = async (slug: string, payload: { title: string; content: string }): Promise<SitePageRecord> => {
  const res = await fetch(`${API_URL}/admin/pages/${encodeURIComponent(slug)}`, {
    method: 'PUT',
    headers: authHeaders(),
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to save page');
  return data.page;
};

export const adminResetSitePage = async (slug: string): Promise<void> => {
  const res = await fetch(`${API_URL}/admin/pages/${encodeURIComponent(slug)}`, {
    method: 'DELETE',
    headers: authHeaders(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to reset page');
};

/** Admin: upload an image (pasted / dropped / chosen) and get a permanent URL back */
export const adminUploadImage = async (file: File | Blob): Promise<string> => {
  const dataUrl: string = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read the image'));
    reader.readAsDataURL(file);
  });
  const res = await fetch(`${API_URL}/admin/uploads/image`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ data: dataUrl }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.url) throw new Error(data.error || 'Image upload failed');
  return data.url as string;
};

// 8. Contact page (form, details, map, admin inbox)
export interface ContactInfo {
  email: string;
  phone: string;
  whatsapp: string;
  address: string;
  hours: string;
  map_query: string;
}

export interface ContactMessage {
  id: number;
  name: string;
  email: string;
  mobile: string | null;
  topic: string;
  message: string;
  is_read: boolean;
  created_at: string;
}

export const fetchContactInfo = async (): Promise<{ info: ContactInfo; topics: string[] } | null> => {
  try {
    const res = await fetch(`${API_URL}/contact/info`);
    if (!res.ok) return null;
    const data = await res.json();
    return data?.info ? { info: data.info, topics: data.topics || [] } : null;
  } catch {
    return null;
  }
};

export const submitContactForm = async (payload: { name: string; email: string; mobile?: string; topic: string; message: string; website?: string }): Promise<string> => {
  let res: Response;
  try {
    res = await fetch(`${API_URL}/contact`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch {
    throw new Error('Cannot reach server. Please try again.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Could not send your message');
  return data.message || 'Thanks! Your message has been sent.';
};

export const adminSaveContactInfo = async (info: ContactInfo): Promise<ContactInfo> => {
  const res = await fetch(`${API_URL}/admin/contact/info`, { method: 'PUT', headers: authHeaders(), body: JSON.stringify(info) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to save');
  return data.info;
};

export const adminFetchContactMessages = async (): Promise<ContactMessage[]> => {
  const res = await fetch(`${API_URL}/admin/contact/messages`, { headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to load messages');
  return data.messages || [];
};

export const adminMarkContactMessage = async (id: number, isRead: boolean): Promise<void> => {
  const res = await fetch(`${API_URL}/admin/contact/messages/${id}`, { method: 'PATCH', headers: authHeaders(), body: JSON.stringify({ is_read: isRead }) });
  if (!res.ok) throw new Error('Failed to update message');
};

export const adminDeleteContactMessage = async (id: number): Promise<void> => {
  const res = await fetch(`${API_URL}/admin/contact/messages/${id}`, { method: 'DELETE', headers: authHeaders() });
  if (!res.ok) throw new Error('Failed to delete message');
};

// 5. Razorpay Payment Gateway APIs
export interface CreateOrderParams {
  planId?: string | number;
  planName: string;
  amount: number;
  role?: string;
  userEmail?: string;
  guestEmail?: string;
  countryCode?: string;
  currency?: string;
  jobId?: number | string;
}

export interface VerifyPaymentParams {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
  planName?: string;
  planId?: string | number;
  jobId?: number | string;
}

export const getRazorpayKeyId = async (): Promise<string> => {
  try {
    const res = await fetch(`${API_URL}/payment/key`);
    if (res.ok) {
      const data = await res.json();
      if (data.keyId) return data.keyId;
    }
  } catch (e) { }
  return 'rzp_live_TwQkwrg2UgCNh1';
};

export const createPaymentOrder = async (params: CreateOrderParams) => {
  const res = await fetch(`${API_URL}/payment/create-order`, {
    method: 'POST',
    headers: {
      ...authHeaders(),
      ...getFunnelAttributionHeaders(),
    },
    body: JSON.stringify(params)
  });
  const data = await res.json();
  if (!res.ok || !data.success) {
    throw new Error(data.error || 'Failed to create payment order');
  }
  return data;
};

export const verifyPaymentSignature = async (params: VerifyPaymentParams) => {
  const res = await fetch(`${API_URL}/payment/verify`, {
    method: 'POST',
    headers: {
      ...authHeaders(),
      ...getFunnelAttributionHeaders(),
    },
    body: JSON.stringify(params)
  });
  const data = await res.json();
  if (!res.ok || !data.success) {
    throw new Error(data.error || 'Payment verification failed');
  }
  return data;
};

export const claimGuestPayment = async (params: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) => {
  const res = await fetch(`${API_URL}/payment/claim`, {
    method: 'POST',
    headers: {
      ...authHeaders(),
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(params)
  });
  const data = await res.json();
  if (!res.ok || !data.success) {
    throw new Error(data.error || 'Could not apply plan to your account');
  }
  return data;
};

export const loadRazorpayScript = (): Promise<boolean> => {
  return new Promise((resolve) => {
    if (typeof window === 'undefined') {
      return resolve(false);
    }
    if ((window as any).Razorpay) {
      return resolve(true);
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    const nonce = document.querySelector('meta[property="csp-nonce"]')?.getAttribute('content');
    if (nonce && nonce !== '__CSP_NONCE__') script.nonce = nonce;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
};


// 6. Subscriptions & Payments API
export interface SubscriptionItem {
  id: number;
  user_id: number | null;
  user_email: string;
  user_role: string;
  plan_id: string | null;
  plan_name: string;
  amount: number; // in paise
  currency: string;
  razorpay_order_id: string;
  razorpay_payment_id: string | null;
  razorpay_signature: string | null;
  status: 'captured' | 'created' | 'failed' | string;
  receipt: string | null;
  created_at: string;
  updated_at: string;
  user_name: string;
  user_mobile?: string;
  user_city?: string;
  user_state?: string;
  user_field?: string;
  company_name?: string;
  is_auto_renew?: boolean;
  expires_at?: string | null;
  user_auto_renew?: boolean;
}

export interface UserSubscriptionResponse {
  success: boolean;
  activePlan: string | null;
  isPaid: boolean;
  planExpiresAt?: string | null;
  autoRenew?: boolean;
  daysRemaining?: number;
  isExpired?: boolean;
  renewedNow?: boolean;
  payments: SubscriptionItem[];
  latestPayment: SubscriptionItem | null;
}

export const fetchAdminSubscriptions = async (): Promise<SubscriptionItem[]> => {
  const data = await adminApiRequest<{ success: boolean; subscriptions: SubscriptionItem[] }>(
    '/admin/subscriptions'
  );
  return data.subscriptions || [];
};

export const fetchUserSubscriptions = async (email?: string): Promise<UserSubscriptionResponse> => {
  const base = typeof window !== "undefined" ? window.location.origin : "https://www.lucohire.com";
  const url = new URL(`${API_URL}/payment/history`, base);
  if (email) url.searchParams.set('email', email);
  const res = await fetch(url.toString(), {
    headers: {
      ...authHeaders(),
    }
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Failed to fetch user subscriptions');
  }
  return data;
};

export const toggleAutoRenewSubscription = async (
  autoRenew: boolean,
  email?: string
): Promise<{ success: boolean; autoRenew: boolean; expiresAt: string | null; message: string }> => {
  const res = await fetch(API_URL + '/payment/toggle-auto-renew', {
    method: 'POST',
    headers: {
      ...authHeaders(),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ autoRenew, email }),
  });
  const data = await res.json();
  if (!res.ok || !data.success) {
    throw new Error(data.error || 'Failed to update auto-subscription setting');
  }
  return data;
};

export interface LiveStatsAdminSettings {
  mode: 'real' | 'demo';
  jobs_mode?: 'real' | 'demo';
  visitors_mode?: 'real' | 'demo';
  demo_jobs_count: number;
  demo_jobs_min?: number;
  demo_jobs_max?: number;
  demo_jobs_use_range?: boolean;
  demo_visitors_count: number;
  demo_visitors_min: number;
  demo_visitors_max: number;
  demo_use_range: boolean;
  updated_at?: string;
}

export interface LiveStatsAdminResponse {
  success: boolean;
  config: LiveStatsAdminSettings;
  real_preview: {
    jobs: number;
    jobs_formatted: string;
    visitors: number;
    visitors_formatted: string;
  };
  message?: string;
}

export const getAdminLiveStatsSettings = (): Promise<LiveStatsAdminResponse> =>
  adminApiRequest<LiveStatsAdminResponse>('/live-stats/admin/settings');

export const updateAdminLiveStatsSettings = (data: Partial<LiveStatsAdminSettings>): Promise<LiveStatsAdminResponse> =>
  adminApiRequest<LiveStatsAdminResponse>('/live-stats/admin/settings', {
    method: 'PUT',
    body: data,
  });

// ==========================================
// SIGN UP OTP SETTINGS (CANDIDATE & RECRUITER)
// ==========================================

export type OtpVerifyMode = 'email' | 'mobile' | 'both' | 'none';

export interface SignUpOtpSettings {
  candidate_otp_mode: OtpVerifyMode;
  recruiter_otp_mode: OtpVerifyMode;
}

export const getPublicOtpSettings = async (): Promise<SignUpOtpSettings> => {
  try {
    const res = await fetch(`${API_URL}/site/otp-settings`);
    if (res.ok) {
      const data = await res.json();
      return {
        candidate_otp_mode: data.candidate_otp_mode || 'email',
        recruiter_otp_mode: data.recruiter_otp_mode || 'email',
      };
    }
  } catch { }
  return { candidate_otp_mode: 'email', recruiter_otp_mode: 'email' };
};

export const getAdminOtpSettings = (): Promise<{
  success: boolean;
  candidate_otp_mode: OtpVerifyMode;
  recruiter_otp_mode: OtpVerifyMode;
}> => adminApiRequest('/admin/otp-settings');

export const updateAdminOtpSettings = (
  data: SignUpOtpSettings
): Promise<{ success: boolean; message: string; settings: SignUpOtpSettings }> =>
  adminApiRequest('/admin/otp-settings', {
    method: 'PUT',
    body: data,
  });

// ==========================================
// AI PROMPTS TABLE & VERSION HISTORY (ADMIN)
// ==========================================

export interface PromptRecord {
  id: number;
  feature_name: string;
  prompt_text: string;
  version: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  total_versions?: number;
  active_version?: number | null;
}

export const adminGetPrompts = (): Promise<{ success: boolean; prompts: PromptRecord[] }> =>
  adminApiRequest('/admin/prompts');

export const adminGetPromptHistory = (
  featureName: string
): Promise<{ success: boolean; feature_name: string; versions: PromptRecord[] }> =>
  adminApiRequest(`/admin/prompts/${encodeURIComponent(featureName)}/history`);

export const adminSavePromptVersion = (
  featureName: string,
  data: { prompt_text: string; is_active?: boolean }
): Promise<{ success: boolean; message: string; prompt: PromptRecord; versions: PromptRecord[] }> =>
  adminApiRequest(`/admin/prompts/${encodeURIComponent(featureName)}`, {
    method: 'PUT',
    body: data,
  });

export const adminSetPromptVersionStatus = (
  id: number,
  is_active: boolean
): Promise<{ success: boolean; message: string; prompt: PromptRecord; versions: PromptRecord[] }> =>
  adminApiRequest(`/admin/prompts/version/${id}/status`, {
    method: 'PATCH',
    body: { is_active },
  });

// ==========================================
// ATS RESUME BUILDER & AUTOFILL
// ==========================================

export interface BuiltResumeExperience {
  title: string;
  company: string;
  duration: string;
  bullets: string[];
}

export interface BuiltResumeProject {
  name: string;
  tech: string;
  bullets: string[];
}

export interface BuiltResumeEducation {
  degree: string;
  institution: string;
  year: string;
}

export interface BuiltResumeData {
  fullName: string;
  role: string;
  email: string;
  phone: string;
  location: string;
  linkedin: string;
  portfolio: string;
  experienceYears: string;
  summary: string;
  skills: string[];
  workExperience: BuiltResumeExperience[];
  projects: BuiltResumeProject[];
  education: BuiltResumeEducation[];
  certifications: string[];
  atsScore: number;
  improvementsApplied: string[];
  plainText: string;
}

export interface BuildResumePayload {
  mode: 'details' | 'upload';
  formData?: Record<string, any>;
  resume_name?: string;
  resume_base64?: string;
  resume_text?: string;
  job_description?: string;
}

export const buildAtsResume = async (
  payload: BuildResumePayload
): Promise<{ success: boolean; built_resume: BuiltResumeData }> => {
  const res = await fetch(`${API_URL}/resume/build`, {
    method: 'POST',
    headers: {
      ...authHeaders(),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.success || !data.built_resume) {
    throw new Error(data.error || 'Failed to build ATS resume.');
  }
  return data;
};

export const autofillResumeFromFile = async (payload: {
  resume_name: string;
  resume_base64: string;
  resume_text?: string;
}): Promise<any> => {
  const res = await fetch(`${API_URL}/resume/autofill`, {
    method: 'POST',
    headers: {
      ...authHeaders(),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.success) {
    throw new Error(data.error || 'Failed to extract resume details.');
  }
  return data.data;
};

// ==========================================
// ADMIN CMS, SECURITY, USER INSPECTION & RECRUITER JOBS API
// ==========================================

export const adminSaveLandingContent = (content: Record<string, any>) =>
  adminApiRequest<{ success: boolean; content: any; message: string }>('/admin/landing-content', {
    method: 'PUT',
    body: { content },
  });

export const adminUpdateCredentials = async (payload: {
  currentPassword: string;
  newEmail?: string;
  newPassword?: string;
  name?: string;
}) => {
  const data = await adminApiRequest<{ success: boolean; token: string; user: any; message: string }>(
    '/admin/credentials',
    { method: 'PUT', body: payload }
  );
  if (data.token) {
    localStorage.setItem('luco_admin_token', data.token);
    localStorage.setItem('luco_admin_user', JSON.stringify(data.user));
  }
  return data;
};

export const adminRequestForgotOtp = async () => {
  const res = await fetch(`${API_URL}/admin/forgot-password/request`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to send OTP');
  return data as { success: boolean; destination: string; delivered: boolean; message: string };
};

export const adminVerifyResetPassword = async (payload: {
  otp: string;
  newPassword: string;
  newEmail?: string;
}) => {
  const res = await fetch(`${API_URL}/admin/forgot-password/verify-reset`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to reset password');
  return data as { success: boolean; email: string; message: string };
};

export const requestForgotPassword = async (email: string) => {
  const res = await fetch(`${API_URL}/auth/forgot-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to send password reset link');
  return data as { success: boolean; delivered: boolean; message: string };
};

export const resetAccountPassword = async (token: string, newPassword: string) => {
  const res = await fetch(`${API_URL}/auth/reset-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token, newPassword }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to reset account password');
  return data as { success: boolean; email: string; message: string };
};

export const adminGetUserProfile = (role: string, id: number | string) =>
  adminApiRequest<{
    success: boolean;
    user: any;
    payments: any[];
    usage_logs: any[];
    activity_logs: any[];
    admin_messages: any[];
    posted_jobs: any[];
  }>(`/admin/users/${role}/${id}/profile`);

export const adminVerifyUserDocument = (
  role: string,
  id: number | string,
  payload: { docKey?: string; status?: 'verified' | 'pending' | 'rejected' | 'objectionable'; note?: string; overallStatus?: string }
) =>
  adminApiRequest<{ success: boolean; verification_status: string; doc_verifications: Record<string, any>; message: string }>(
    `/admin/users/${role}/${id}/verify-document`,
    { method: 'PATCH', body: payload }
  );

export const adminSendUserMessage = (
  role: string,
  id: number | string,
  payload: { subject?: string; message: string; flaggedField?: string; isObjectionable?: boolean; sendEmailFlag?: boolean }
) =>
  adminApiRequest<{ success: boolean; emailDelivered: boolean; whatsappUrl: string | null; savedMessage: any; message: string }>(
    `/admin/users/${role}/${id}/message`,
    { method: 'POST', body: payload }
  );

export const getMyAdminMessages = async () => {
  const token = typeof window !== 'undefined' ? (localStorage.getItem('luco_token') || localStorage.getItem('token') || '') : '';
  if (!token) return { success: false, messages: [] };
  const res = await fetch(`${API_URL}/auth/messages`, { headers: { Authorization: `Bearer ${token}` } });
  const data = await res.json().catch(() => ({}));
  return res.ok ? data : { success: false, messages: [] };
};

export const markAdminMessageRead = async (id: number) => {
  const token = typeof window !== 'undefined' ? (localStorage.getItem('luco_token') || localStorage.getItem('token') || '') : '';
  if (!token) return;
  await fetch(`${API_URL}/auth/messages/${id}/read`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}` },
  }).catch(() => {});
};

export const getRecruiterDashboard = async () => {
  const token = typeof window !== 'undefined' ? (localStorage.getItem('luco_token') || localStorage.getItem('token') || '') : '';
  const res = await fetch(`${API_URL}/recruiter/dashboard`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to load recruiter dashboard');
  return data;
};

export const createRecruiterJob = async (payload: {
  title: string;
  company?: string;
  location?: string;
  work_mode?: string;
  salary?: string;
  description?: string;
  skills?: string | string[];
}) => {
  const token = typeof window !== 'undefined' ? (localStorage.getItem('luco_token') || localStorage.getItem('token') || '') : '';
  const res = await fetch(`${API_URL}/recruiter/jobs`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to post job');
  return data;
};

export const boostRecruiterJob = async (jobId: number, paymentInfo?: { razorpay_payment_id?: string }) => {
  const token = typeof window !== 'undefined' ? (localStorage.getItem('luco_token') || localStorage.getItem('token') || '') : '';
  const res = await fetch(`${API_URL}/recruiter/jobs/${jobId}/boost`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(paymentInfo || {}),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to boost job');
  return data;
};

export const viewCandidateCv = async (candidateId: number) => {
  const token = typeof window !== 'undefined' ? (localStorage.getItem('luco_token') || localStorage.getItem('token') || '') : '';
  const res = await fetch(`${API_URL}/recruiter/view-cv/${candidateId}`, {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to open candidate CV');
  return data;
};

// ========================================================
// ADMIN: SEO HEALTH & GOOGLE INDEXING SECTION APIS
// ========================================================

export const fetchSeoOverview = async (fresh = false) => {
  const qs = fresh ? '?fresh=1' : '';
  const res = await fetch(`${API_URL}/seo-health/overview${qs}`, { headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to load SEO overview');
  return data;
};

export const fetchSeoJobPages = async (params: {
  page?: number;
  pageSize?: number;
  errorsOnly?: boolean;
  city?: string;
  category?: string;
  search?: string;
} = {}) => {
  const qs = new URLSearchParams();
  if (params.page) qs.set('page', String(params.page));
  if (params.pageSize) qs.set('pageSize', String(params.pageSize));
  if (params.errorsOnly) qs.set('errorsOnly', 'true');
  if (params.city) qs.set('city', params.city);
  if (params.category) qs.set('category', params.category);
  if (params.search) qs.set('search', params.search);
  const res = await fetch(`${API_URL}/seo-health/job-pages?${qs.toString()}`, { headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to load job pages SEO');
  return data;
};

export const fetchSeoStructuredData = async (params: { page?: number; pageSize?: number; status?: string; fresh?: boolean } = {}) => {
  const qs = new URLSearchParams();
  if (params.page) qs.set('page', String(params.page));
  if (params.pageSize) qs.set('pageSize', String(params.pageSize));
  if (params.status) qs.set('status', params.status);
  if (params.fresh) qs.set('fresh', '1');
  const res = await fetch(`${API_URL}/seo-health/structured-data?${qs.toString()}`, { headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to load structured data report');
  return data;
};

export const fetchSeoCityPages = async (params: { status?: string; sort?: 'asc' | 'desc' } = {}) => {
  const qs = new URLSearchParams();
  if (params.status) qs.set('status', params.status);
  if (params.sort) qs.set('sort', params.sort);
  const res = await fetch(`${API_URL}/seo-health/city-pages?${qs.toString()}`, { headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to load city/category pages');
  return data;
};

export const recalculateSeoCityPages = async () => {
  const res = await fetch(`${API_URL}/seo-health/city-pages/recalculate`, {
    method: 'POST',
    headers: authHeaders(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to recalculate city/category pages');
  return data;
};

export const fetchSeoSitemaps = async () => {
  const res = await fetch(`${API_URL}/seo-health/sitemaps`, { headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to load sitemaps & Google status');
  return data;
};

export const retrySeoIndexingLog = async (queueId: number) => {
  const res = await fetch(`${API_URL}/seo-health/indexing-log/${queueId}/retry`, {
    method: 'POST',
    headers: authHeaders(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Retry failed');
  return data;
};

export const processSeoIndexingQueue = async () => {
  const res = await fetch(`${API_URL}/seo-health/indexing-queue/process`, {
    method: 'POST',
    headers: authHeaders(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Queue process failed');
  return data;
};

export const fetchSeoTechnical = async () => {
  const res = await fetch(`${API_URL}/seo-health/technical`, { headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to load technical SEO report');
  return data;
};

export const runSeoTechnicalCheck = async () => {
  const res = await fetch(`${API_URL}/seo-health/technical/run-check`, {
    method: 'POST',
    headers: authHeaders(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to run technical audit');
  return data;
};

export const runSeoPageSpeedCheck = async () => {
  const res = await fetch(`${API_URL}/seo-health/technical/run-pagespeed`, {
    method: 'POST',
    headers: authHeaders(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to run PageSpeed audit');
  return data;
};

// ==========================================
// GROWTH OS - KEYWORD DISCOVERY (PHASE 2)
// ==========================================

export const fetchGrowthKeywords = async (params: {
  page?: number;
  pageSize?: number;
  intent?: string;
  source?: string;
  search?: string;
  sort?: string;
} = {}) => {
  const qs = new URLSearchParams();
  if (params.page) qs.set('page', String(params.page));
  if (params.pageSize) qs.set('pageSize', String(params.pageSize));
  if (params.intent) qs.set('intent', params.intent);
  if (params.source) qs.set('source', params.source);
  if (params.search) qs.set('search', params.search);
  if (params.sort) qs.set('sort', params.sort);
  const res = await fetch(`${API_URL}/growth-os/keywords?${qs.toString()}`, { headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to load discovered keywords');
  return data;
};

export const syncGrowthKeywords = async () => {
  const res = await fetch(`${API_URL}/growth-os/keywords/sync`, {
    method: 'POST',
    headers: authHeaders(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Keyword discovery sync failed');
  return data;
};

export const downloadGrowthKeywordsCsv = async (params: {
  intent?: string;
  source?: string;
  search?: string;
} = {}) => {
  const qs = new URLSearchParams();
  if (params.intent) qs.set('intent', params.intent);
  if (params.source) qs.set('source', params.source);
  if (params.search) qs.set('search', params.search);
  const res = await fetch(`${API_URL}/growth-os/keywords/export?${qs.toString()}`, { headers: authHeaders() });
  if (!res.ok) throw new Error('Failed to export keywords CSV');
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'lucohire-keywords.csv';
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
};

// ==========================================
// GROWTH OS - PHASE 3 PROGRAMMATIC PAGES
// ==========================================

export const fetchGrowthProgrammaticPages = async (params: {
  page?: number;
  pageSize?: number;
  pageType?: string;
  status?: string;
  search?: string;
  sort?: 'asc' | 'desc';
} = {}) => {
  const qs = new URLSearchParams();
  if (params.page) qs.set('page', String(params.page));
  if (params.pageSize) qs.set('pageSize', String(params.pageSize));
  if (params.pageType) qs.set('pageType', params.pageType);
  if (params.status) qs.set('status', params.status);
  if (params.search) qs.set('search', params.search);
  if (params.sort) qs.set('sort', params.sort);
  const res = await fetch(`${API_URL}/growth-os/programmatic-pages?${qs.toString()}`, { headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to load programmatic pages');
  return data;
};

export const recalculateGrowthProgrammaticPages = async () => {
  const res = await fetch(`${API_URL}/growth-os/programmatic-pages/recalculate`, {
    method: 'POST',
    headers: authHeaders(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to recalculate programmatic pages');
  return data;
};

export const fetchGrowthContentPages = async (params: {
  page?: number;
  pageSize?: number;
  pageType?: string;
  qualityStatus?: string;
  search?: string;
} = {}) => {
  const qs = new URLSearchParams();
  if (params.page) qs.set('page', String(params.page));
  if (params.pageSize) qs.set('pageSize', String(params.pageSize));
  if (params.pageType) qs.set('pageType', params.pageType);
  if (params.qualityStatus) qs.set('qualityStatus', params.qualityStatus);
  if (params.search) qs.set('search', params.search);
  const res = await fetch(`${API_URL}/growth-os/content-pages?${qs.toString()}`, { headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to load content pages');
  return data;
};

export const generateGrowthContentPages = async () => {
  const res = await fetch(`${API_URL}/growth-os/content-pages/generate`, {
    method: 'POST',
    headers: authHeaders(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to generate content pages');
  return data;
};

export const downloadGrowthContentPagesCsv = async (params: {
  pageType?: string;
  qualityStatus?: string;
  search?: string;
} = {}) => {
  const qs = new URLSearchParams();
  if (params.pageType) qs.set('pageType', params.pageType);
  if (params.qualityStatus) qs.set('qualityStatus', params.qualityStatus);
  if (params.search) qs.set('search', params.search);
  const res = await fetch(`${API_URL}/growth-os/content-pages/export?${qs.toString()}`, { headers: authHeaders() });
  if (!res.ok) throw new Error('Failed to export all 160 content pages CSV');
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'lucohire-phase4-160-content-pages.csv';
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
};

export const fetchGrowthWeeklyHealth = async (limit = 12) => {
  const res = await fetch(`${API_URL}/growth-os/weekly-health?limit=${limit}`, { headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to load weekly health report');
  return data;
};

export const runGrowthWeeklyHealthCheck = async () => {
  const res = await fetch(`${API_URL}/growth-os/weekly-health/run`, {
    method: 'POST',
    headers: authHeaders(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to run weekly health check');
  return data;
};

export const fetchGrowthBacklinks = async (params: {
  page?: number;
  pageSize?: number;
  category?: string;
  status?: string;
  search?: string;
} = {}) => {
  const qs = new URLSearchParams();
  if (params.page) qs.set('page', String(params.page));
  if (params.pageSize) qs.set('pageSize', String(params.pageSize));
  if (params.category) qs.set('category', params.category);
  if (params.status) qs.set('status', params.status);
  if (params.search) qs.set('search', params.search);
  const res = await fetch(`${API_URL}/growth-os/backlinks?${qs.toString()}`, { headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to load backlink opportunities');
  return data;
};

export const seedGrowthBacklinks = async () => {
  const res = await fetch(`${API_URL}/growth-os/backlinks/seed`, {
    method: 'POST',
    headers: authHeaders(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to seed backlink opportunities');
  return data;
};

export const createGrowthBacklink = async (payload: {
  siteName: string;
  opportunityUrl: string;
  category: string;
  targetLucohireUrl?: string;
  liveBacklinkUrl?: string;
  status?: string;
  anchorText?: string;
}) => {
  const res = await fetch(`${API_URL}/growth-os/backlinks`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to add backlink opportunity');
  return data;
};

export const updateGrowthBacklink = async (
  id: number,
  updates: { status?: string; liveBacklinkUrl?: string; anchorText?: string; notes?: string }
) => {
  const res = await fetch(`${API_URL}/growth-os/backlinks/${id}`, {
    method: 'PATCH',
    headers: authHeaders(),
    body: JSON.stringify(updates),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to update backlink opportunity');
  return data;
};

export const verifyGrowthBacklink = async (id: number) => {
  const res = await fetch(`${API_URL}/growth-os/backlinks/${id}/verify`, {
    method: 'POST',
    headers: authHeaders(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to verify backlink');
  return data;
};

export const importGscBacklinksCsv = async (csvText: string) => {
  const res = await fetch(`${API_URL}/growth-os/backlinks/import-gsc-csv`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ csvText }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to import GSC CSV');
  return data;
};

export const downloadGrowthBacklinksCsv = async (params: {
  category?: string;
  status?: string;
  search?: string;
} = {}) => {
  const qs = new URLSearchParams();
  if (params.category) qs.set('category', params.category);
  if (params.status) qs.set('status', params.status);
  if (params.search) qs.set('search', params.search);
  const res = await fetch(`${API_URL}/growth-os/backlinks/export?${qs.toString()}`, { headers: authHeaders() });
  if (!res.ok) throw new Error('Failed to export backlink CSV');
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `lucohire-backlinks-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
};

export const fetchGrowthCompetitorGap = async () => {
  const res = await fetch(`${API_URL}/growth-os/competitor-gap`, { headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to load competitor gap report');
  return data;
};

export const runGrowthCompetitorGapAudit = async () => {
  const res = await fetch(`${API_URL}/growth-os/competitor-gap/run`, {
    method: 'POST',
    headers: authHeaders(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to run competitor gap audit');
  return data;
};

export const fetchGrowthDistribution = async (params: {
  week?: string;
  status?: string;
  search?: string;
  page?: number;
  pageSize?: number;
} = {}) => {
  const qs = new URLSearchParams();
  if (params.week) qs.set('week', params.week);
  if (params.status) qs.set('status', params.status);
  if (params.search) qs.set('search', params.search);
  if (params.page) qs.set('page', String(params.page));
  if (params.pageSize) qs.set('pageSize', String(params.pageSize));
  const res = await fetch(`${API_URL}/growth-os/distribution?${qs.toString()}`, { headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to load content distribution drafts');
  return data;
};

export const generateGrowthDistributionDrafts = async (addMore = false) => {
  const res = await fetch(`${API_URL}/growth-os/distribution/generate`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ targetCount: 5, addMore }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to generate weekly distribution drafts');
  return data;
};

export const updateGrowthDistributionDraft = async (
  id: number,
  updates: {
    status?: string;
    linkedinDraft?: string;
    instagramDraft?: string;
    quoraQuestion?: string;
    quoraAnswer?: string;
    mediumArticle?: string;
    ownerNotes?: string;
    postedUrls?: Record<string, string>;
  }
) => {
  const res = await fetch(`${API_URL}/growth-os/distribution/${id}`, {
    method: 'PATCH',
    headers: authHeaders(),
    body: JSON.stringify(updates),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to update distribution draft');
  return data;
};

export const updateGrowthBrandAlert = async (
  id: number,
  updates: { status?: string; rssFeedUrl?: string }
) => {
  const res = await fetch(`${API_URL}/growth-os/brand-alerts/${id}`, {
    method: 'PATCH',
    headers: authHeaders(),
    body: JSON.stringify(updates),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to update brand alert');
  return data;
};

export const syncGrowthBrandAlerts = async () => {
  const res = await fetch(`${API_URL}/growth-os/brand-alerts/sync`, {
    method: 'POST',
    headers: authHeaders(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to sync brand alerts RSS');
  return data;
};

export const fetchGrowthRevenue = async (search = '') => {
  const qs = search ? `?search=${encodeURIComponent(search)}` : '';
  const res = await fetch(`${API_URL}/growth-os/revenue${qs}`, { headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to load conversion & revenue report');
  return data;
};

export const syncGrowthRazorpayRevenue = async () => {
  const res = await fetch(`${API_URL}/growth-os/revenue/sync-razorpay`, {
    method: 'POST',
    headers: authHeaders(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to sync Razorpay revenue');
  return data;
};

export const downloadGrowthRevenueCsv = async (search = '') => {
  const qs = search ? `?search=${encodeURIComponent(search)}` : '';
  const res = await fetch(`${API_URL}/growth-os/revenue/export${qs}`, { headers: authHeaders() });
  if (!res.ok) throw new Error('Failed to export revenue CSV');
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `lucohire-conversion-revenue-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
};
