const getApiUrl = (): string => {
  if (typeof window !== 'undefined' && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')) {
    return 'http://localhost:5000/api';
  }
  return (import.meta as any).env?.VITE_API_URL || 'https://lucohire.onrender.com/api';
};

export const API_URL: string = getApiUrl();

async function request<T = any>(path: string, body: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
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
export const googleLogin = (payload: { credential?: string; access_token?: string; user_info?: any; role?: string }) =>
  request<{ token: string; role: string; user: any }>('/auth/google', payload);

export const logout = () => {
  localStorage.removeItem('luco_token');
  localStorage.removeItem('luco_role');
  localStorage.removeItem('luco_user');
  localStorage.removeItem('luco_plan_upgraded');
  localStorage.removeItem('luco_is_premium');
  localStorage.removeItem('luco_selected_plan');
  localStorage.removeItem('luco_selected_path');
  localStorage.removeItem('luco_resume_data');
  localStorage.removeItem('token');
  localStorage.removeItem('user');
};

export const getCurrentUser = () => {
  try {
    const raw = localStorage.getItem('luco_user');
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

export const getUserRole = () => localStorage.getItem('luco_role') || '';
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
  options: { method?: 'GET' | 'POST' | 'DELETE' | 'PUT'; body?: unknown } = {}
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

export interface PlanItem {
  id: number;
  name: string;
  category: 'freelancer' | 'recruiter' | 'candidate' | string;
  price_amount: string;
  price_unit: string;
  total_uses?: number;
  description?: string;
  features?: string[];
  badge?: string;
  cta_text?: string;
  why_text?: string;
  is_popular?: boolean;
  is_active?: boolean;
  sort_order?: number;
  created_at?: string;
  updated_at?: string;
}

export interface UserCreditBalance {
  success: boolean;
  hasPlan: boolean;
  plan: string | null;
  credits_total: number;
  credits_used: number;
  credits_remaining: number;
  plan_expires_at?: string;
}

export const fetchCreditBalance = async (email?: string): Promise<UserCreditBalance | null> => {
  try {
    const token = typeof window !== 'undefined' ? (localStorage.getItem('token') || localStorage.getItem('luco_token')) : null;
    const url = `${API_URL}/credits/balance${email ? `?email=${encodeURIComponent(email)}` : ''}`;
    const headers: Record<string, string> = {};
    if (token) headers['Authorization'] = `Bearer ${token}`;
    const res = await fetch(url, { headers });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
};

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

export const getPublicPlans = async (category?: string): Promise<{ success: boolean; plans: PlanItem[] }> => {
  try {
    const res = await fetch(`${API_URL}/plans${category && category !== 'all' ? `?category=${category}` : ''}`);
    if (!res.ok) throw new Error('Failed to fetch public plans');
    return await res.json();
  } catch {
    return { success: false, plans: [] };
  }
};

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
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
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
  website: string;
  career_url: string;
  contact_email: string;
  ats_provider: string;
  access_status: 'ALLOWED' | 'ALLOWED_API_ONLY' | 'RESTRICTED' | 'BLOCKED_BY_OWNER' | 'UNDER_REVIEW';
  verification_status: 'Verified' | 'Needs review';
  country?: string;
  last_scanned_at?: string;
  structure_memory?: any;
  active_jobs_count?: number;
  latest_scan_status?: string;
  latest_scan_coverage?: string;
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

export interface ScrapedPublicJob {
  id: number;
  title: string;
  company: string;
  company_website?: string;
  company_email?: string;
  location: string;
  work_mode: string;
  employment_type: string;
  department?: string;
  salary?: string;
  experience?: string;
  skills?: string[];
  description?: string;
  external_job_id?: string;
  ats_provider?: string;
  apply_url: string;
  last_verified?: string;
  created_at?: string;
}

export interface JobSuggestionItem {
  type: 'job' | 'company' | 'skill' | 'location';
  title: string;
  count?: number;
  icon?: string;
}

export interface JobSuggestionsResponse {
  success: boolean;
  query: string;
  correctedQuery?: string | null;
  isCorrected?: boolean;
  suggestions: JobSuggestionItem[];
  grouped: {
    jobs: JobSuggestionItem[];
    companies: JobSuggestionItem[];
    skills: JobSuggestionItem[];
    locations: JobSuggestionItem[];
  };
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

// 1. Candidate Public Jobs API (Live Jobs on LucoHire with Typo-Tolerance & Dynamic Filters)
export const fetchPublicScrapedJobs = async (
  params: {
    search?: string;
    location?: string;
    work_mode?: string;
    category?: string;
    experience?: string;
    employment_type?: string;
    limit?: number;
    offset?: number;
  } = {}
) => {
  const query = new URLSearchParams();
  if (params.search) query.append('search', params.search);
  if (params.location) query.append('location', params.location);
  if (params.work_mode) query.append('work_mode', params.work_mode);
  if (params.category) query.append('category', params.category);
  if (params.experience) query.append('experience', params.experience);
  if (params.employment_type) query.append('employment_type', params.employment_type);
  if (params.limit) query.append('limit', String(params.limit));
  if (params.offset) query.append('offset', String(params.offset));

  const res = await fetch(`${API_URL}/scraper/public-jobs?${query.toString()}`);
  return (await res.json()) as {
    success: boolean;
    jobs: ScrapedPublicJob[];
    count: number;
    totalCount?: number;
    officialTotalCount?: number;
    didYouMean?: string | null;
    isCorrected?: boolean;
  };
};

// 1b. Smart Search Auto-Suggestions API
export const fetchJobSuggestions = async (q: string): Promise<JobSuggestionsResponse> => {
  try {
    const res = await fetch(`${API_URL}/scraper/suggestions?q=${encodeURIComponent(q.trim())}`);
    if (!res.ok) throw new Error('Failed to fetch suggestions');
    return (await res.json()) as JobSuggestionsResponse;
  } catch {
    return {
      success: false,
      query: q,
      suggestions: [],
      grouped: { jobs: [], companies: [], skills: [], locations: [] }
    };
  }
};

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

export const fetchScraperCompanies = async () => {
  const res = await fetch(`${API_URL}/scraper/companies`, { headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to fetch companies');
  return data;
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

export const importScraperCsv = async (companies: Array<{ name: string; website?: string; country?: string; contactEmail?: string }>) => {
  const res = await fetch(`${API_URL}/scraper/companies/import-csv`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ companies }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to import CSV');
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

export const fetchScraperJobs = async (params: { company_id?: number; company_name?: string; title?: string; location?: string; status?: string; search?: string } = {}) => {
  const query = new URLSearchParams();
  if (params.company_id) query.append('company_id', String(params.company_id));
  if (params.company_name) query.append('company_name', params.company_name);
  if (params.title) query.append('title', params.title);
  if (params.location) query.append('location', params.location);
  if (params.status) query.append('status', params.status);
  if (params.search) query.append('search', params.search);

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

// 4. Site Settings APIs (Freelancer Toggle etc.)
export interface SiteSettings {
  freelancers_enabled: boolean;
}

export const getSiteSettings = async (): Promise<SiteSettings> => {
  try {
    const res = await fetch(`${API_URL}/settings`);
    if (res.ok) {
      const data = await res.json();
      if (data && typeof data.freelancers_enabled === 'boolean') {
        localStorage.setItem('luco_freelancers_enabled', String(data.freelancers_enabled));
        return data;
      }
    }
  } catch (err) {
    console.warn('Could not fetch settings from API, using fallback:', err);
  }
  const cached = localStorage.getItem('luco_freelancers_enabled');
  return {
    freelancers_enabled: cached !== null ? cached === 'true' : true
  };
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
}

export interface VerifyPaymentParams {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
  planName?: string;
  planId?: string | number;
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
      'Content-Type': 'application/json'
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
      'Content-Type': 'application/json'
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

export const fetchPublicCandidates = async (params: { search?: string; category?: string; city?: string; limit?: number; offset?: number } = {}) => {
  const query = new URLSearchParams();
  if (params.search) query.append('search', params.search);
  if (params.category) query.append('category', params.category);
  if (params.city) query.append('city', params.city);
  if (params.limit) query.append('limit', String(params.limit));
  if (params.offset) query.append('offset', String(params.offset));
  const res = await fetch(API_URL + '/auth/public-candidates?' + query.toString());
  return (await res.json()) as { success: boolean; candidates: any[]; totalCount: number };
};

// ==========================================
// LIVE STATS (JOBS & VISITORS) TOP BAR & ADMIN SETTINGS
// ==========================================

export interface LiveStatsData {
  success: boolean;
  mode: 'real' | 'demo';
  live_jobs: number;
  live_jobs_formatted: string;
  live_visitors: number;
  live_visitors_formatted: string;
  updated_at?: string;
}

export interface LiveStatsAdminSettings {
  mode: 'real' | 'demo';
  demo_jobs_count: number;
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

export const fetchLiveStats = async (): Promise<LiveStatsData> => {
  try {
    const res = await fetch(`${API_URL}/live-stats`);
    if (!res.ok) throw new Error('Failed to fetch live stats');
    return await res.json();
  } catch {
    return {
      success: false,
      mode: 'demo',
      live_jobs: 17939,
      live_jobs_formatted: '17,939',
      live_visitors: 142,
      live_visitors_formatted: '142',
    };
  }
};

export const sendVisitorHeartbeat = async (visitorId?: string): Promise<void> => {
  try {
    await fetch(`${API_URL}/live-stats/heartbeat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ visitorId }),
    });
  } catch {}
};

export const getAdminLiveStatsSettings = (): Promise<LiveStatsAdminResponse> =>
  adminApiRequest<LiveStatsAdminResponse>('/live-stats/admin/settings');

export const updateAdminLiveStatsSettings = (data: Partial<LiveStatsAdminSettings>): Promise<LiveStatsAdminResponse> =>
  adminApiRequest<LiveStatsAdminResponse>('/live-stats/admin/settings', {
    method: 'PUT',
    body: JSON.stringify(data),
  });
