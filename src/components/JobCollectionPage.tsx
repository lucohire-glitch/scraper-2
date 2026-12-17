import React, { useEffect, useRef, useState } from 'react';
import {
  MapPin,
  Briefcase,
  Clock,
  IndianRupee,
  ChevronRight,
  ChevronLeft,
  Sparkles,
  CheckCircle2,
  Building2,
  Search,
  Globe,
} from 'lucide-react';
import {
  fetchPublicJobCollection,
  JobCollectionResponse,
} from '../publicApi';
import { updatePageSeo, buildJobPostingSchema, buildJobSlug, formatDisplayLocation, formatDisplaySalary, cleanJobTitleDisplay, cleanCompanyNameDisplay } from '../utils/seo';
import './JobDetailPage.css';

interface JobCollectionPageProps {
  collectionType: 'company' | 'city' | 'role' | 'category' | 'category_city';
  collectionSlug: string;
  cleanPath?: string;
  citySlug?: string;
  onBackHome: () => void;
  onBackToJobs: () => void;
  onOpenResumeCheck: () => void;
  onSelectJob: (slug: string) => void;
  onSelectCollection: (type: 'company' | 'city' | 'role' | 'category' | 'category_city', slug: string, cleanPath?: string) => void;
}

const POPULAR_ROLES = [
  { label: 'Frontend Developer (Bengaluru)', cleanPath: '/frontend-developer-jobs-in-bangalore', type: 'category_city' as const, slug: 'frontend-developer-in-bangalore', city: 'bangalore' },
  { label: 'Software Engineer (Bengaluru)', cleanPath: '/software-engineer-jobs-in-bangalore', type: 'category_city' as const, slug: 'software-engineer-in-bangalore', city: 'bangalore' },
  { label: 'Software Engineer (Hyderabad)', cleanPath: '/software-engineer-jobs-in-hyderabad', type: 'category_city' as const, slug: 'software-engineer-in-hyderabad', city: 'hyderabad' },
  { label: 'Full Stack Developer', cleanPath: '/full-stack-developer-jobs', type: 'category' as const, slug: 'full-stack-developer' },
  { label: 'React Developer', cleanPath: '/react-developer-jobs', type: 'category' as const, slug: 'react-developer' },
  { label: 'Python Developer', cleanPath: '/python-developer-jobs', type: 'category' as const, slug: 'python-developer' },
  { label: 'Java Developer', cleanPath: '/java-developer-jobs', type: 'category' as const, slug: 'java-developer' },
  { label: 'Data Analyst', cleanPath: '/data-analyst-jobs', type: 'category' as const, slug: 'data-analyst' },
  { label: 'DevOps Engineer', cleanPath: '/devops-engineer-jobs', type: 'category' as const, slug: 'devops-engineer' },
  { label: 'Product Manager', cleanPath: '/product-manager-jobs', type: 'category' as const, slug: 'product-manager' },
];

function readInitialSsrCollection(expectedPage: number): JobCollectionResponse | null {
  if (typeof window === 'undefined' || typeof document === 'undefined') return null;
  try {
    const el = document.getElementById('__LUCO_SSR_DATA__');
    if (!el?.textContent) return null;
    const parsed = JSON.parse(el.textContent);
    const curPath = window.location.pathname.replace(/\/+$/, '') || '/';
    const ssrPath = String(parsed?.pathname || '').replace(/\/+$/, '') || '/';
    if (
      parsed?.kind === 'collection' &&
      ssrPath === curPath &&
      Number(parsed?.page || 1) === expectedPage &&
      parsed?.data
    ) {
      return {
        ...(parsed.data as JobCollectionResponse),
        notFound404: Boolean(parsed.notFound404 || parsed.data?.notFound404 || Number(parsed.data?.totalCount || 0) === 0),
      };
    }
  } catch {}
  return null;
}

export default function JobCollectionPage({
  collectionType,
  collectionSlug,
  cleanPath,
  citySlug,
  onBackHome,
  onBackToJobs,
  onOpenResumeCheck,
  onSelectJob,
  onSelectCollection,
}: JobCollectionPageProps) {
  const [page, setPage] = useState<number>(() => {
    if (typeof window !== 'undefined') {
      const p = parseInt(new URLSearchParams(window.location.search).get('page') || '1', 10);
      return Number.isFinite(p) && p > 0 ? p : 1;
    }
    return 1;
  });
  const initialSsrData = useRef<JobCollectionResponse | null>(readInitialSsrCollection(page));
  const usedInitialSsr = useRef<boolean>(Boolean(initialSsrData.current));
  const [data, setData] = useState<JobCollectionResponse | null>(() => initialSsrData.current);
  const [isLoading, setIsLoading] = useState<boolean>(() => !initialSsrData.current);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const p = typeof window !== 'undefined'
      ? Math.max(1, parseInt(new URLSearchParams(window.location.search).get('page') || '1', 10) || 1)
      : 1;
    setPage(p);
  }, [collectionType, collectionSlug, cleanPath]);

  useEffect(() => {
    if (usedInitialSsr.current && initialSsrData.current) {
      usedInitialSsr.current = false;
      const res = initialSsrData.current;
      const isZero = Boolean(res.notFound404 || Number(res.totalCount || 0) === 0);
      updatePageSeo({
        title: isZero ? '404 Page Not Found | LucoHire' : res.metaTitle,
        description: isZero ? 'No active jobs found for this page. Browse verified active openings on LucoHire.' : res.metaDescription,
        canonicalUrl: isZero ? 'https://lucohire.com/jobs' : res.canonicalUrl,
        robots: isZero ? 'noindex, nofollow' : res.indexable === false ? 'noindex, follow' : '',
        jsonLd: !isZero && res.jobs.length > 0
          ? {
              '@context': 'https://schema.org',
              '@type': 'ItemList',
              itemListElement: res.jobs.slice(0, 10).map((j, idx) => ({
                '@type': 'ListItem',
                position: idx + 1,
                item: buildJobPostingSchema({ ...j, slug: j.slug || buildJobSlug(j) }),
              })),
            }
          : null,
      });
      return;
    }

    let cancelled = false;
    setIsLoading(true);
    setError(null);

    fetchPublicJobCollection(collectionType, collectionSlug, page, 20, { cleanPath, city: citySlug })
      .then((res) => {
        if (cancelled) return;
        const isZero = Boolean(res.notFound404 || Number(res.totalCount || 0) === 0);
        setData(res);
        updatePageSeo({
          title: isZero ? '404 Page Not Found | LucoHire' : res.metaTitle,
          description: isZero ? 'No active jobs found for this page. Browse verified active openings on LucoHire.' : res.metaDescription,
          canonicalUrl: isZero ? 'https://lucohire.com/jobs' : res.canonicalUrl,
          robots: isZero ? 'noindex, nofollow' : res.indexable === false ? 'noindex, follow' : '',
          jsonLd: !isZero && res.jobs.length > 0
            ? {
                '@context': 'https://schema.org',
                '@type': 'ItemList',
                itemListElement: res.jobs.slice(0, 10).map((j, idx) => ({
                  '@type': 'ListItem',
                  position: idx + 1,
                  item: buildJobPostingSchema({ ...j, slug: j.slug || buildJobSlug(j) }),
                })),
              }
            : null,
        });
      })
      .catch((err: any) => {
        if (!cancelled) setError(err?.message || 'Could not load jobs list.');
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [collectionType, collectionSlug, cleanPath, citySlug, page]);

  const totalPages = data?.pagination?.totalPages || 1;
  const totalItems = data?.totalCount || 0;
  const isZeroJobs404 = !isLoading && Boolean(data && (data.notFound404 || Number(data.totalCount || 0) === 0));

  const goToPage = (nextPage: number) => {
    setPage(nextPage);
    if (typeof window !== 'undefined') {
      const basePath = window.location.pathname;
      const nextUrl = nextPage > 1 ? `${basePath}?page=${nextPage}` : basePath;
      window.history.pushState(null, '', nextUrl);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (isZeroJobs404 && data) {
    return (
      <div className="jdp-page">
        <div className="jdp-container">
          <div className="jdp-breadcrumb">
            <button type="button" onClick={onBackHome}>Home</button>
            <ChevronRight size={13} />
            <button type="button" onClick={onBackToJobs}>Jobs</button>
            <ChevronRight size={13} />
            <span style={{ color: '#DC2626', fontWeight: 700 }}>404 Not Found</span>
          </div>

          <section className="jdp-card" style={{ textAlign: 'center', padding: '44px 24px' }}>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '4px 12px', borderRadius: '999px', background: '#FEE2E2', color: '#B91C1C', fontSize: '12px', fontWeight: 800, marginBottom: '12px' }}>
              HTTP 404 &bull; Page Not Found
            </div>
            <h1 className="jdp-title" style={{ marginBottom: '10px' }}>
              404 &mdash; No Active Jobs Found ({data.heading})
            </h1>
            <p style={{ margin: '0 auto 18px', fontSize: '14.5px', color: '#4B5563', maxWidth: '620px', lineHeight: 1.6 }}>
              There are currently 0 active job openings matching this company, city, or category URL. Explore verified live openings across LucoHire below.
            </p>
            <div style={{ display: 'flex', gap: '10px', justifyContent: 'center', flexWrap: 'wrap' }}>
              <button type="button" className="jdp-btn-primary" onClick={onBackToJobs}>
                <Search size={14} /> Browse All Verified Jobs
              </button>
              <button type="button" className="jdp-btn-outline" onClick={onOpenResumeCheck}>
                <Sparkles size={14} /> Free ATS Resume Check
              </button>
            </div>
          </section>

          <section className="jdp-card" style={{ display: 'grid', gap: '14px' }}>
            {Array.isArray(data.nearbyCities) && data.nearbyCities.length > 0 && (
              <div>
                <h2 style={{ margin: '0 0 8px', fontSize: '15px', fontWeight: 800, color: '#111827' }}>
                  Jobs in Active Cities
                </h2>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '7px' }}>
                  {data.nearbyCities.map((c) => (
                    <a
                      key={c.citySlug}
                      href={c.urlPath}
                      className="jdp-btn-outline jdp-chip-link"
                      style={{ padding: '6px 11px', fontSize: '12px' }}
                      onClick={(e) => {
                        if (!e.metaKey && !e.ctrlKey && !e.shiftKey) {
                          e.preventDefault();
                          onSelectCollection('city', c.citySlug, c.urlPath);
                        }
                      }}
                    >
                      {c.cityName} ({c.count.toLocaleString('en-IN')})
                    </a>
                  ))}
                </div>
              </div>
            )}
          </section>
        </div>
      </div>
    );
  }

  return (
    <div className="jdp-page">
      <div className="jdp-container">
        <div className="jdp-breadcrumb">
          <button type="button" onClick={onBackHome}>Home</button>
          <ChevronRight size={13} />
          <button type="button" onClick={onBackToJobs}>Jobs</button>
          <ChevronRight size={13} />
          <span style={{ color: '#111827', fontWeight: 600 }}>
            {data?.heading || `${collectionSlug}`}
          </span>
        </div>

        {/* HERO SUMMARY CARD */}
        <section className="jdp-card">
          <div className="jdp-hero-top">
            <div style={{ flex: '1 1 min(100%, 420px)', minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginBottom: '10px' }}>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '4px 10px', borderRadius: '999px', background: '#EEF2FF', color: '#4338CA', fontSize: '11.5px', fontWeight: 700 }}>
                  <CheckCircle2 size={12} /> Verified Direct Employer Openings
                </div>
                {data && Number(data.totalCount || 0) > 0 && data.indexable === false && (
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '4px 10px', borderRadius: '999px', background: '#FEF3C7', color: '#B45309', fontSize: '11.5px', fontWeight: 700 }}>
                    Noindex, Follow (&lt;3 active jobs)
                  </div>
                )}
              </div>
              <h1 className="jdp-title">{data?.heading || 'Verified Openings'}</h1>
              <p style={{ margin: '0 0 12px', fontSize: '14px', color: '#4B5563', lineHeight: 1.55 }}>
                {data?.subheading || 'Browse verified direct-company jobs on LucoHire.'}
              </p>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap', fontSize: '13px', fontWeight: 700, color: '#1F2937' }}>
                <span style={{ color: '#4A3AE0' }}>
                  {totalItems.toLocaleString('en-IN')} Active Openings
                </span>
                {data?.averageSalary && (
                  <span style={{ color: '#047857' }}>
                    · Avg Salary: {data.averageSalary.avgFormatted} ({data.averageSalary.minFormatted} – {data.averageSalary.maxFormatted})
                  </span>
                )}
                {data?.companyInfo?.website && (
                  <a
                    href={data.companyInfo.website.startsWith('http') ? data.companyInfo.website : `https://${data.companyInfo.website}`}
                    target="_blank"
                    rel="noreferrer"
                    style={{ color: '#15803D', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                  >
                    <Globe size={13} /> {data.companyInfo.website.replace(/^https?:\/\//, '')}
                  </a>
                )}
              </div>
            </div>

            <div className="jdp-hero-actions">
              <button type="button" className="jdp-btn-primary" onClick={onOpenResumeCheck}>
                <Sparkles size={14} /> Free ATS Resume Check
              </button>
              <button type="button" className="jdp-btn-outline" onClick={onBackToJobs}>
                <Search size={14} /> Search All Jobs
              </button>
            </div>
          </div>
        </section>

        {/* TOP HIRING COMPANIES (IF REAL DATA EXISTS) */}
        {Array.isArray(data?.topCompanies) && data.topCompanies.length > 0 && collectionType !== 'company' && (
          <section className="jdp-card" style={{ padding: '16px 20px' }}>
            <h2 style={{ margin: '0 0 10px', fontSize: '14px', fontWeight: 800, color: '#111827' }}>
              Top Companies Hiring Now
            </h2>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '7px' }}>
              {data.topCompanies.map((c) => (
                <button
                  key={c.slug}
                  type="button"
                  className="jdp-btn-outline jdp-chip-link"
                  style={{ padding: '5px 11px', fontSize: '12px' }}
                  onClick={() => onSelectCollection('company', c.slug, `/company-${c.slug}-jobs`)}
                  title={`${c.name} (${c.count})`}
                >
                  {c.name} ({c.count})
                </button>
              ))}
            </div>
          </section>
        )}

        {/* JOBS LISTING GRID */}
        {isLoading ? (
          <div className="jdp-card" style={{ textAlign: 'center', padding: '44px 20px', color: '#6B7280' }}>
            Loading verified openings...
          </div>
        ) : error ? (
          <div className="jdp-card" style={{ textAlign: 'center', padding: '40px 20px', color: '#DC2626' }}>
            {error}
          </div>
        ) : !data || data.jobs.length === 0 ? (
          <div className="jdp-card" style={{ textAlign: 'center', padding: '44px 20px' }}>
            <h2 style={{ margin: '0 0 8px', fontSize: '18px', fontWeight: 800 }}>No exact active openings right now</h2>
            <p style={{ margin: '0 0 16px', fontSize: '13.5px', color: '#6B7280' }}>
              Try exploring another city or search across all verified company jobs.
            </p>
            <button type="button" className="jdp-btn-primary" onClick={onBackToJobs}>
              Browse All Verified Jobs
            </button>
          </div>
        ) : (
          <section style={{ display: 'grid', gap: '12px', minWidth: 0 }}>
            <div className="jdp-collection-grid">
              {data.jobs.map((job) => {
                const slug = job.slug || buildJobSlug(job);
                const cleanLoc = formatDisplayLocation(job.location, job.company_name);
                return (
                  <article key={job.id} className="jdp-card jdp-job-card">
                    <div style={{ minWidth: 0 }}>
                      <h2 style={{ margin: 0, fontSize: '16px', fontWeight: 800, color: '#111827', lineHeight: 1.35 }}>
                        <a
                          href={`/jobs/${encodeURIComponent(slug)}`}
                          className="jdp-job-title-link"
                          title={cleanJobTitleDisplay(job.title)}
                          onClick={(e) => {
                            if (!e.metaKey && !e.ctrlKey && !e.shiftKey) {
                              e.preventDefault();
                              onSelectJob(slug);
                            }
                          }}
                        >
                          {cleanJobTitleDisplay(job.title)}
                        </a>
                      </h2>
                      <div style={{ fontSize: '13.5px', fontWeight: 700, color: '#4A3AE0', marginTop: '5px', display: 'flex', alignItems: 'center', gap: '5px', minWidth: 0, overflowWrap: 'anywhere' }}>
                        <Building2 size={13} style={{ flexShrink: 0 }} /> <span style={{ minWidth: 0 }}>{cleanCompanyNameDisplay(job.company_name)}</span>
                      </div>
                      <div className="jdp-job-meta">
                        <span className="jdp-job-meta-item" title={job.location || cleanLoc}>
                          <MapPin size={13} color="#6B7280" /> <span>{cleanLoc}</span>
                        </span>
                        <span className="jdp-job-meta-item">
                          <Briefcase size={13} color="#6B7280" /> <span>{job.work_mode || 'On-site'}</span>
                        </span>
                        {job.experience && (
                          <span className="jdp-job-meta-item">
                            <Clock size={13} color="#6B7280" /> <span>{job.experience}</span>
                          </span>
                        )}
                        {job.salary && (() => {
                          const displaySal = formatDisplaySalary(job.salary, job.location);
                          return displaySal ? (
                            <span className="jdp-job-meta-item" style={{ color: '#15803D' }}>
                              <IndianRupee size={13} /> <span>{displaySal}</span>
                            </span>
                          ) : null;
                        })()}
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: '8px', alignItems: 'center', justifyContent: 'space-between', paddingTop: '10px', borderTop: '1px solid #F3F4F6' }}>
                      <a
                        href={`/jobs/${encodeURIComponent(slug)}`}
                        className="jdp-btn-primary"
                        style={{ padding: '8px 14px', fontSize: '12.5px', width: '100%', textDecoration: 'none' }}
                        onClick={(e) => {
                          if (!e.metaKey && !e.ctrlKey && !e.shiftKey) {
                            e.preventDefault();
                            onSelectJob(slug);
                          }
                        }}
                      >
                        View Details &amp; Apply <ChevronRight size={14} />
                      </a>
                    </div>
                  </article>
                );
              })}
            </div>

            {totalPages > 1 && (
              <div className="jdp-card" style={{ padding: '12px 16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px' }}>
                <span style={{ fontSize: '13px', fontWeight: 600, color: '#4B5563' }}>
                  Page {page} of {totalPages.toLocaleString()} ({totalItems.toLocaleString()} jobs)
                </span>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button
                    type="button"
                    className="jdp-btn-outline"
                    disabled={page <= 1}
                    onClick={() => goToPage(Math.max(1, page - 1))}
                  >
                    <ChevronLeft size={14} /> Prev
                  </button>
                  <button
                    type="button"
                    className="jdp-btn-outline"
                    disabled={page >= totalPages}
                    onClick={() => goToPage(Math.min(totalPages, page + 1))}
                  >
                    Next <ChevronRight size={14} />
                  </button>
                </div>
              </div>
            )}
          </section>
        )}

        {/* NEARBY LIVE CITIES (ONLY 3+ ACTIVE JOBS) + POPULAR ROLES */}
        <section className="jdp-card" style={{ display: 'grid', gap: '14px' }}>
          {Array.isArray(data?.nearbyCities) && data.nearbyCities.length > 0 && (
            <div>
              <h2 style={{ margin: '0 0 8px', fontSize: '15px', fontWeight: 800, color: '#111827' }}>
                Jobs in Other Active Cities
              </h2>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '7px' }}>
                {data.nearbyCities.map((c) => (
                  <a
                    key={c.citySlug}
                    href={c.urlPath}
                    className="jdp-btn-outline jdp-chip-link"
                    style={{
                      padding: '6px 11px',
                      fontSize: '12px',
                      borderColor: collectionType === 'city' && collectionSlug === c.citySlug ? '#4A3AE0' : undefined,
                      background: collectionType === 'city' && collectionSlug === c.citySlug ? '#EEF2FF' : undefined,
                      color: collectionType === 'city' && collectionSlug === c.citySlug ? '#4A3AE0' : undefined,
                    }}
                    onClick={(e) => {
                      if (!e.metaKey && !e.ctrlKey && !e.shiftKey) {
                        e.preventDefault();
                        onSelectCollection('city', c.citySlug, c.urlPath);
                      }
                    }}
                  >
                    {c.cityName} ({c.count.toLocaleString('en-IN')})
                  </a>
                ))}
              </div>
            </div>
          )}

          <div>
            <h2 style={{ margin: '0 0 8px', fontSize: '15px', fontWeight: 800, color: '#111827' }}>
              Popular Job Categories
            </h2>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '7px' }}>
              {POPULAR_ROLES.map((r) => (
                <a
                  key={r.slug}
                  href={r.cleanPath}
                  className="jdp-btn-outline jdp-chip-link"
                  style={{
                    padding: '6px 11px',
                    fontSize: '12px',
                  }}
                  onClick={(e) => {
                    if (!e.metaKey && !e.ctrlKey && !e.shiftKey) {
                      e.preventDefault();
                      onSelectCollection(r.type, r.slug, r.cleanPath);
                    }
                  }}
                >
                  {r.label}
                </a>
              ))}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
