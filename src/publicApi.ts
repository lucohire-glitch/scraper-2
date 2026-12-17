/**
 * Lightweight public/initial-load API helpers & session utilities.
 * Kept separate from src/api.ts so homepage initial bundle does not pull admin/auth/scraper/payment modules.
 */

export const API_URL: string = (import.meta as any).env?.VITE_API_URL || '/api';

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

export interface CountryPriceEntry {
  amount: number;
  currency: string;
  symbol?: string;
}

export interface PlanItem {
  id: number;
  name: string;
  category: 'freelancer' | 'recruiter' | 'candidate' | string;
  price_amount: string;
  price_unit: string;
  total_uses?: number;
  cv_limit?: number;
  is_custom?: boolean;
  is_boost_plan?: boolean;
  country_prices?: Record<string, CountryPriceEntry>;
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

export const getLandingContent = async (): Promise<any | null> => {
  try {
    const res = await fetch(`${API_URL}/site/landing-content`);
    if (res.ok) {
      const data = await res.json();
      return data?.content || null;
    }
  } catch {}
  return null;
};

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

export const getPublicPlans = async (category?: string): Promise<{ success: boolean; plans: PlanItem[] }> => {
  try {
    const res = await fetch(`${API_URL}/plans${category && category !== 'all' ? `?category=${category}` : ''}`);
    if (!res.ok) throw new Error('Failed to fetch public plans');
    return await res.json();
  } catch {
    return { success: false, plans: [] };
  }
};

export interface ScrapedPublicJob {
  id: number;
  slug?: string;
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

export interface LiveStatsDemoRanges {
  jobs_min: number;
  jobs_max: number;
  jobs_use_range: boolean;
  jobs_base: number;
  visitors_min: number;
  visitors_max: number;
  visitors_use_range: boolean;
  visitors_base: number;
}

export interface LiveStatsData {
  success: boolean;
  mode: 'real' | 'demo';
  jobs_mode?: 'real' | 'demo';
  visitors_mode?: 'real' | 'demo';
  demo_ranges?: LiveStatsDemoRanges;
  live_jobs: number;
  live_jobs_formatted: string;
  live_visitors: number;
  live_visitors_formatted: string;
  updated_at?: string;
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

export interface JobUniqueBlocks {
  citySalary: {
    visible: boolean;
    sampleCount: number;
    cityName?: string;
    roleLabel?: string;
    minFormatted?: string;
    maxFormatted?: string;
    avgFormatted?: string;
    otherCities?: Array<{ cityName: string; urlPath: string; avgFormatted: string }>;
  };
  topSkills: Array<{ name: string; count: number }>;
  liveLinks?: {
    cityUrl?: string | null;
    cityLabel?: string;
    categoryUrl?: string | null;
    categoryLabel?: string;
    categoryCityUrl?: string | null;
  };
}

export interface PublicJobDetail {
  id: number;
  slug: string;
  title: string;
  company: string;
  company_name: string;
  company_website?: string;
  company_email?: string;
  location: string;
  locations?: string[];
  work_mode?: string;
  employment_type?: string;
  department?: string;
  salary?: string;
  experience?: string;
  skills?: string[];
  description?: string;
  valid_through?: string | null;
  apply_url?: string;
  original_job_url?: string;
  last_verified?: string;
  created_at?: string;
}

export interface JobInsightItem {
  num: number;
  question: string;
  answer: string;
}

export const fetchPublicJobBySlug = async (idOrSlug: string) => {
  const res = await fetch(`${API_URL}/scraper/public-jobs/${encodeURIComponent(idOrSlug)}`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err: any = new Error(data.error || 'Job not found');
    err.status = res.status;
    err.expired = Boolean(data.expired || res.status === 410);
    err.relatedJobs = Array.isArray(data.relatedJobs) ? data.relatedJobs : [];
    throw err;
  }
  return data as {
    success: boolean;
    job: PublicJobDetail;
    relatedJobs: PublicJobDetail[];
    uniqueBlocks?: JobUniqueBlocks;
  };
};

export const fetchPublicJobInsights = async (jobId: number) => {
  const token = typeof window !== 'undefined' ? localStorage.getItem('luco_token') : null;
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API_URL}/scraper/public-jobs/${jobId}/insights`, {
    method: 'POST',
    headers,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to load insights');
  return data as { success: boolean; locked: boolean; jobId: number; insights: JobInsightItem[] };
};

export interface JobCollectionResponse {
  success: boolean;
  type: 'company' | 'city' | 'role' | 'category' | 'category_city';
  slug: string;
  heading: string;
  subheading: string;
  metaTitle: string;
  metaDescription: string;
  canonicalUrl: string;
  indexable?: boolean;
  notFound404?: boolean;
  companyInfo?: { id: number; name: string; website?: string; ats_provider?: string } | null;
  totalCount: number;
  jobs: PublicJobDetail[];
  topCompanies?: Array<{ name: string; slug: string; count: number }>;
  averageSalary?: { sampleCount: number; minFormatted: string; maxFormatted: string; avgFormatted: string } | null;
  nearbyCities?: Array<{ citySlug: string; cityName: string; urlPath: string; count: number }>;
  pagination: {
    page: number;
    pageSize: number;
    totalItems: number;
    totalPages: number;
  };
}

export const fetchPublicJobCollection = async (
  type: 'company' | 'city' | 'role' | 'category' | 'category_city',
  slug: string,
  page = 1,
  pageSize = 20,
  options?: { cleanPath?: string; city?: string }
) => {
  const qs = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
  if (options?.cleanPath) qs.set('cleanPath', options.cleanPath);
  if (options?.city) qs.set('city', options.city);
  const res = await fetch(
    `${API_URL}/scraper/public-jobs-collection/${encodeURIComponent(type)}/${encodeURIComponent(slug)}?${qs.toString()}`
  );
  const data = await res.json().catch(() => ({}));
  if (res.status === 404 && data && (data.notFound404 || Number(data.totalCount || 0) === 0)) {
    return { ...data, notFound404: true, totalCount: 0, jobs: [] } as JobCollectionResponse;
  }
  if (!res.ok) throw new Error(data.error || 'Failed to load job collection');
  return data as JobCollectionResponse;
};
