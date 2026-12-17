import React, { useEffect, useRef, useState } from 'react';
import {
  MapPin,
  Briefcase,
  Clock,
  IndianRupee,
  ExternalLink,
  Bookmark,
  Crown,
  ArrowLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Globe,
} from 'lucide-react';
import {
  PublicJobDetail,
  JobUniqueBlocks,
  JobInsightItem,
  fetchPublicJobBySlug,
  fetchPublicJobInsights,
} from '../publicApi';
import {
  updatePageSeo,
  buildJobPostingSchema,
  buildJobSlug,
  slugifyText,
  formatDisplayLocation,
  formatDisplaySalary,
  formatDisplaySalaryDetailed,
  cleanJobTitleDisplay,
  cleanCompanyNameDisplay,
} from '../utils/seo';
import { formatJobDescriptionHtml } from '../utils/richText';
import './JobDetailPage.css';

interface JobDetailPageProps {
  jobIdOrSlug: string;
  currentUser?: any;
  userRole?: string;
  onBackToJobs: () => void;
  onBackHome: () => void;
  onOpenAuth: () => void;
  onOpenRoleChooser: () => void;
  onOpenResumeCheck: () => void;
  onGoToPricing: () => void;
  onSelectJob: (slug: string) => void;
  onOpenCleanPath?: (path: string) => void;
}

function formatRelativePosted(iso?: string): string {
  if (!iso) return 'Recently';
  const ms = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(ms) || ms < 0) return 'Today';
  const hours = Math.floor(ms / 3600000);
  if (hours < 1) return 'Just now';
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return '1 day ago';
  if (days < 30) return `${days} days ago`;
  const months = Math.floor(days / 30);
  return months === 1 ? '1 month ago' : `${months} months ago`;
}

interface InitialSsrJob {
  job: PublicJobDetail;
  relatedJobs: PublicJobDetail[];
  uniqueBlocks: JobUniqueBlocks | null;
}

function readInitialSsrJob(jobIdOrSlug: string): InitialSsrJob | null {
  if (typeof document === 'undefined') return null;
  try {
    const el = document.getElementById('__LUCO_SSR_DATA__');
    if (!el?.textContent) return null;
    const parsed = JSON.parse(el.textContent);
    if (parsed?.kind !== 'job' || !parsed?.job) return null;
    const reqId = (String(jobIdOrSlug).match(/(\d+)$/) || [])[1];
    const matchesSlug = parsed.slug === jobIdOrSlug;
    const matchesId = reqId && String(parsed.job.id) === reqId;
    if (matchesSlug || matchesId) {
      return {
        job: parsed.job as PublicJobDetail,
        relatedJobs: Array.isArray(parsed.relatedJobs) ? parsed.relatedJobs : [],
        uniqueBlocks: parsed.uniqueBlocks || null,
      };
    }
  } catch {}
  return null;
}

export default function JobDetailPage({
  jobIdOrSlug,
  currentUser,
  onBackToJobs,
  onBackHome,
  onOpenAuth,
  onGoToPricing,
  onSelectJob,
  onOpenCleanPath,
}: JobDetailPageProps) {
  const initialSsrRef = useRef<InitialSsrJob | null>(readInitialSsrJob(jobIdOrSlug));
  const usedInitialSsr = useRef<boolean>(Boolean(initialSsrRef.current));
  const [job, setJob] = useState<PublicJobDetail | null>(() => initialSsrRef.current?.job || null);
  const [relatedJobs, setRelatedJobs] = useState<PublicJobDetail[]>(() => initialSsrRef.current?.relatedJobs || []);
  const [uniqueBlocks, setUniqueBlocks] = useState<JobUniqueBlocks | null>(() => initialSsrRef.current?.uniqueBlocks || null);
  const [isLoading, setIsLoading] = useState<boolean>(() => !initialSsrRef.current);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isExpired, setIsExpired] = useState(false);
  const [insightsLocked, setInsightsLocked] = useState(true);
  const [insights, setInsights] = useState<JobInsightItem[]>([]);
  const [jdExpanded, setJdExpanded] = useState(false);
  const [savedIds, setSavedIds] = useState<number[]>(() => {
    try {
      const raw = localStorage.getItem('luco_saved_jobs');
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    let cancelled = false;
    if (usedInitialSsr.current && initialSsrRef.current?.job) {
      usedInitialSsr.current = false;
      const initialJob = initialSsrRef.current.job;
      fetchPublicJobInsights(initialJob.id)
        .then((ins) => {
          if (cancelled) return;
          setInsightsLocked(Boolean(ins.locked));
          if (Array.isArray(ins.insights)) setInsights(ins.insights);
        })
        .catch(() => {});
      return () => {
        cancelled = true;
      };
    }

    setIsLoading(true);
    setLoadError(null);
    setIsExpired(false);
    setInsightsLocked(true);
    setInsights([]);
    setUniqueBlocks(null);
    setJdExpanded(false);

    fetchPublicJobBySlug(jobIdOrSlug)
      .then((res) => {
        if (cancelled) return;
        setJob(res.job);
        setRelatedJobs(res.relatedJobs || []);
        setUniqueBlocks(res.uniqueBlocks || null);

        const canonicalSlug = res.job.slug || buildJobSlug(res.job);
        const canonicalUrl = `https://lucohire.com/jobs/${encodeURIComponent(canonicalSlug)}`;
        const cleanLocForMeta = formatDisplayLocation(res.job.location, res.job.company_name);
        const city = (cleanLocForMeta || '').split(',')[0].trim();
        const hasSpecificCity = Boolean(city && !/^(india|remote)$/i.test(city));
        const cityBit = city ? ` in ${city}` : '';
        const formattedMetaSal = formatDisplaySalary(res.job.salary, res.job.location);
        const fullRole = cleanJobTitleDisplay(res.job.title || 'Open Role');
        const fullCompany = cleanCompanyNameDisplay(res.job.company_name || 'Employer');
        const trimWord = (s: string, max: number) => {
          const clean = s.replace(/\s+/g, ' ').trim();
          if (clean.length <= max) return clean;
          const sliced = clean.slice(0, max + 1).replace(/\s+\S*$/, '').replace(/[\s\-&,|/:;]+$/, '').trim();
          return sliced.length >= 3 ? sliced : clean.slice(0, max).replace(/[\s\-&,|/:;]+$/, '').trim();
        };

        let metaTitle = `${fullRole} at ${fullCompany}${cityBit} | LucoHire`;
        if (metaTitle.length > 60 && `${fullRole} at ${fullCompany} | LucoHire`.length <= 60) {
          metaTitle = `${fullRole} at ${fullCompany} | LucoHire`;
        }
        if (metaTitle.length > 60) {
          const atComp = ` at ${fullCompany} | LucoHire`;
          const budget = 60 - atComp.length;
          if (budget >= 18) {
            const compactRole = trimWord(fullRole, budget);
            if (compactRole.length >= 10) metaTitle = `${compactRole}${atComp}`;
          }
        }
        if (metaTitle.length > 60 && `${fullRole}${cityBit} | LucoHire`.length <= 60) {
          metaTitle = `${fullRole}${cityBit} | LucoHire`;
        }
        if (metaTitle.length > 60) {
          const suffixTitle = `${cityBit} | LucoHire`;
          const budget = 60 - suffixTitle.length;
          metaTitle = budget >= 16 ? `${trimWord(fullRole, budget)}${suffixTitle}` : `${trimWord(fullRole, 49)} | LucoHire`;
        }

        const salPart = formattedMetaSal ? ` - ${formattedMetaSal}` : '';
        const locBit = hasSpecificCity ? ` in ${city}` : '';
        const suffix = `${salPart}. Apply now. Check skills. | LucoHire`;
        let metaDesc = `${fullRole} at ${fullCompany}${locBit}${suffix}`.replace(/\s+/g, ' ').trim();
        if (metaDesc.length > 155) {
          const compC = fullCompany.length > 26 ? trimWord(fullCompany, 26) : fullCompany;
          const roleBudget = 155 - ` at ${compC}${locBit}${suffix}`.length;
          if (roleBudget >= 14) {
            metaDesc = `${trimWord(fullRole, roleBudget)} at ${compC}${locBit}${suffix}`.replace(/\s+/g, ' ').trim();
          } else {
            const noCityBudget = 155 - ` at ${compC}${suffix}`.length;
            if (noCityBudget >= 14) {
              metaDesc = `${trimWord(fullRole, noCityBudget)} at ${compC}${suffix}`.replace(/\s+/g, ' ').trim();
            }
          }
        }
        if (metaDesc.length > 155) {
          metaDesc = trimWord(metaDesc, 155);
        }

        updatePageSeo({
          title: metaTitle,
          description: metaDesc,
          canonicalUrl,
          jsonLd: buildJobPostingSchema(res.job),
        });

        fetchPublicJobInsights(res.job.id)
          .then((ins) => {
            if (cancelled) return;
            setInsightsLocked(Boolean(ins.locked));
            if (Array.isArray(ins.insights)) setInsights(ins.insights);
          })
          .catch(() => {});
      })
      .catch((err: any) => {
        if (!cancelled) {
          setIsExpired(Boolean(err?.expired));
          setRelatedJobs(Array.isArray(err?.relatedJobs) ? err.relatedJobs : []);
          setLoadError(err?.message || 'This job is no longer available.');
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [jobIdOrSlug, currentUser]);

  const toggleSaveJob = (id: number) => {
    setSavedIds((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      try {
        localStorage.setItem('luco_saved_jobs', JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const handleUnlockAction = () => {
    if (!currentUser) {
      onOpenAuth();
      return;
    }
    onGoToPricing();
  };

  const handleNavigateClean = (e: React.MouseEvent, path: string) => {
    if (onOpenCleanPath && !e.metaKey && !e.ctrlKey && !e.shiftKey) {
      e.preventDefault();
      onOpenCleanPath(path);
    }
  };

  const applyHref = job?.apply_url || job?.original_job_url || '#';
  const isSaved = job ? savedIds.includes(job.id) : false;

  const displaySkillNames: string[] = (() => {
    const own = Array.isArray(job?.skills) ? job.skills.map((s) => String(s || '').trim()).filter(Boolean) : [];
    const dbTop = (uniqueBlocks?.topSkills || []).map((s) => s.name).filter(Boolean);
    const merged = own.length > 0 ? [...own, ...dbTop] : dbTop;
    return Array.from(new Set(merged)).slice(0, 12);
  })();

  const salaryDetail = job ? formatDisplaySalaryDetailed(job.salary, job.location) : null;
  const salaryBlock = uniqueBlocks?.citySalary;
  const hasSalaryCard = Boolean(salaryBlock?.visible && (salaryBlock.sampleCount || 0) >= 3);
  const liveLinks = uniqueBlocks?.liveLinks;
  const companySlug = job?.company_name ? slugifyText(job.company_name, 60) : '';

  const rawJdText = job?.description || '';
  const plainJdText = rawJdText.replace(/<[^>]+>/g, ' ').replace(/[*_`#•]/g, ' ').replace(/\s+/g, ' ').trim();
  const isLongJd = plainJdText.length > 1100;
  const isShortJd = plainJdText.length < 500;

  const qaPreviewSkills = displaySkillNames.slice(0, 2);

  return (
    <div className="jdp-page">
      <div className="jdp-container">
        <div className="jdp-breadcrumb">
          <button type="button" onClick={onBackHome}>Home</button>
          <ChevronRight size={13} />
          <button type="button" onClick={onBackToJobs}>Jobs</button>
          {liveLinks?.cityUrl && (
            <>
              <ChevronRight size={13} />
              <a
                href={liveLinks.cityUrl}
                onClick={(e) => handleNavigateClean(e, liveLinks.cityUrl!)}
                style={{ color: '#4A3AE0', fontWeight: 600, textDecoration: 'none' }}
              >
                {/^bangalore$/i.test(liveLinks.cityLabel || '') ? 'Bengaluru' : liveLinks.cityLabel}
              </a>
            </>
          )}
          <ChevronRight size={13} />
          <span style={{ color: '#111827', fontWeight: 600 }}>{job ? cleanJobTitleDisplay(job.title) : 'Job Opening'}</span>
        </div>

        {isLoading ? (
          <div className="jdp-card" style={{ textAlign: 'center', padding: '56px 24px', color: '#6B7280' }}>
            Loading verified job details...
          </div>
        ) : loadError || !job ? (
          <div style={{ display: 'grid', gap: '16px' }}>
            <div className="jdp-card" style={{ textAlign: 'center', padding: '44px 24px' }}>
              <h1 style={{ fontSize: '21px', fontWeight: 800, margin: '0 0 8px' }}>
                {isExpired ? 'Ye job ab available nahi hai' : 'Job Opening Unavailable'}
              </h1>
              <p style={{ fontSize: '14px', color: '#6B7280', margin: '0 0 18px' }}>
                {isExpired
                  ? 'This job is no longer available. Explore similar active jobs below.'
                  : loadError || 'This role may have expired or been closed by the employer.'}
              </p>
              <button type="button" className="jdp-btn-primary" onClick={onBackToJobs}>
                <ArrowLeft size={15} /> Browse Active Jobs
              </button>
            </div>

            {relatedJobs.length > 0 && (
              <section className="jdp-card" style={{ display: 'grid', gap: '12px' }}>
                <h2 style={{ margin: 0, fontSize: '16px', fontWeight: 800 }}>Similar Active Jobs</h2>
                <div className="jdp-related-grid">
                  {relatedJobs.slice(0, 6).map((rel) => {
                    const rSlug = rel.slug || buildJobSlug(rel);
                    return (
                      <a
                        key={rel.id}
                        href={`/jobs/${encodeURIComponent(rSlug)}`}
                        className="jdp-related-card"
                        style={{ textDecoration: 'none', color: 'inherit' }}
                        onClick={(e) => {
                          if (!e.metaKey && !e.ctrlKey && !e.shiftKey) {
                            e.preventDefault();
                            onSelectJob(rSlug);
                          }
                        }}
                      >
                        <div style={{ fontWeight: 800, fontSize: '14px', color: '#111827', marginBottom: '4px' }}>{rel.title}</div>
                        <div style={{ fontSize: '12.5px', fontWeight: 700, color: '#4A3AE0', marginBottom: '4px' }}>{rel.company_name}</div>
                        <div style={{ fontSize: '12px', color: '#6B7280' }}>{formatDisplayLocation(rel.location, rel.company_name)}</div>
                      </a>
                    );
                  })}
                </div>
              </section>
            )}
          </div>
        ) : (
          <>
            {/* 1. CLEAN HERO HEADER CARD */}
            <section className="jdp-card">
              <div className="jdp-hero-top">
                <div style={{ flex: '1 1 min(100%, 420px)', minWidth: 0 }}>
                  <h1 className="jdp-title">{cleanJobTitleDisplay(job.title)}</h1>
                  <div style={{ fontSize: '13.5px', color: '#6B7280', fontWeight: 600, marginBottom: '14px', display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
                    <strong style={{ color: '#111827', fontSize: '14.5px' }}>{cleanCompanyNameDisplay(job.company_name)}</strong>
                    <span>·</span>
                    <span>Posted {formatRelativePosted(job.last_verified || job.created_at)}</span>
                    {job.company_website && (
                      <a
                        href={job.company_website.startsWith('http') ? job.company_website : `https://${job.company_website}`}
                        target="_blank"
                        rel="noreferrer"
                        style={{ fontSize: '12px', color: '#4A3AE0', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '3px', fontWeight: 600 }}
                      >
                        <Globe size={11} /> Website
                      </a>
                    )}
                  </div>

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                    <span className="jdp-chip-pill" title={job.location || 'India'}>
                      <MapPin size={13} color="#4A3AE0" /> {formatDisplayLocation(job.location, job.company_name)}
                    </span>
                    <span className="jdp-chip-pill">
                      <Briefcase size={13} color="#4A3AE0" /> {job.employment_type || 'Full-time'} · {job.work_mode || 'On-site'}
                    </span>
                    {job.experience && (
                      <span className="jdp-chip-pill">
                        <Clock size={13} color="#4A3AE0" /> {job.experience}
                      </span>
                    )}
                    <span className={`jdp-chip-pill ${salaryDetail ? 'sal' : 'sal-muted'}`}>
                      {salaryDetail ? <><IndianRupee size={13} /> {salaryDetail.lpaText}</> : 'Salary: Not Disclosed'}
                    </span>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="jdp-btn-outline"
                    onClick={() => toggleSaveJob(job.id)}
                  >
                    <Bookmark size={14} fill={isSaved ? '#4A3AE0' : 'none'} color={isSaved ? '#4A3AE0' : 'currentColor'} />
                    {isSaved ? 'Saved' : 'Save'}
                  </button>
                  <a
                    href={applyHref}
                    target="_blank"
                    rel="noreferrer"
                    className="jdp-btn-primary"
                  >
                    Apply now <ExternalLink size={14} />
                  </a>
                </div>
              </div>
            </section>

            {/* 2. TWO-COLUMN BLOCK: FULL JD + JD-EXTRACTED SKILLS | DEDICATED SALARY BOX */}
            <div className="jdp-two-col">
              <section className="jdp-card">
                <h2 style={{ margin: '0 0 12px', fontSize: '17px', fontWeight: 800, color: '#111827' }}>
                  About the role
                </h2>
                <div className={`jdp-desc-wrap ${isLongJd && !jdExpanded ? 'jdp-desc-collapsed' : ''}`}>
                  <div
                    className="jdp-desc-content"
                    dangerouslySetInnerHTML={{
                      __html: formatJobDescriptionHtml(
                        job.description ||
                          `${job.title} at ${job.company_name} (${job.location}). Apply directly on the employer's career site.`
                      ),
                    }}
                  />
                </div>

                {isLongJd && (
                  <button
                    type="button"
                    className="jdp-read-more-btn"
                    onClick={() => setJdExpanded((prev) => !prev)}
                  >
                    {jdExpanded ? (
                      <>Show Less <ChevronUp size={15} /></>
                    ) : (
                      <>Read More <ChevronDown size={15} /></>
                    )}
                  </button>
                )}

                {isShortJd && (
                  <div className="jdp-short-jd-box">
                    <p style={{ margin: '0 0 10px', fontSize: '13.5px', color: '#374151', lineHeight: 1.5 }}>
                      The employer published a brief summary for this role. View the complete job details directly on {cleanCompanyNameDisplay(job.company_name)}'s official career portal.
                    </p>
                    <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
                      <a
                        href={applyHref}
                        target="_blank"
                        rel="noreferrer"
                        className="jdp-btn-outline"
                      >
                        Full JD on Company Website <ExternalLink size={14} />
                      </a>
                      <a
                        href={applyHref}
                        target="_blank"
                        rel="noreferrer"
                        className="jdp-btn-primary"
                      >
                        Apply now <ExternalLink size={14} />
                      </a>
                    </div>
                  </div>
                )}

                {displaySkillNames.length > 0 && (
                  <div style={{ marginTop: '20px', paddingTop: '16px', borderTop: '1px solid #F3F4F6' }}>
                    <h2 style={{ margin: '0 0 10px', fontSize: '15px', fontWeight: 800, color: '#111827' }}>
                      Skills for {cleanJobTitleDisplay(job.title)}
                    </h2>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '7px' }}>
                      {displaySkillNames.map((sk, idx) => (
                        <span key={idx} className="jdp-chip-pill">
                          {sk}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </section>

              <aside className="jdp-card jdp-salary-card">
                <h2 style={{ margin: '0 0 8px', fontSize: '17px', fontWeight: 800, color: '#111827' }}>
                  Salary
                </h2>
                {salaryDetail ? (
                  <>
                    <div style={{ fontSize: '24px', fontWeight: 800, color: '#047857', marginBottom: '6px' }}>
                      {salaryDetail.lpaText}
                    </div>
                    <div style={{ fontSize: '12.5px', color: '#4B5563', lineHeight: 1.5 }}>
                      {salaryDetail.isConverted
                        ? `Source: ${salaryDetail.originalText} (converted to INR LPA)`
                        : `Disclosed by ${cleanCompanyNameDisplay(job.company_name)}`}
                    </div>
                  </>
                ) : (
                  <>
                    <div className="jdp-salary-not-disclosed">
                      Salary: Not Disclosed
                    </div>
                    <p style={{ margin: '8px 0 0', fontSize: '12.5px', color: '#6B7280', lineHeight: 1.5 }}>
                      Employer has not publicly disclosed salary for this position.
                    </p>
                  </>
                )}

                {hasSalaryCard && salaryBlock && (
                  <div style={{ marginTop: '14px', paddingTop: '14px', borderTop: '1px solid #F3F4F6' }}>
                    <div style={{ fontSize: '13px', fontWeight: 800, color: '#111827', marginBottom: '4px' }}>
                      {/^bangalore$/i.test(salaryBlock.cityName || '') ? 'Bengaluru' : salaryBlock.cityName} Market Range ({salaryBlock.roleLabel})
                    </div>
                    <div style={{ fontSize: '18px', fontWeight: 800, color: '#111827', marginBottom: '6px' }}>
                      {salaryBlock.minFormatted} – {salaryBlock.maxFormatted}
                    </div>
                    <div style={{ fontSize: '12.5px', color: '#4B5563', lineHeight: 1.55 }}>
                      City average: <strong>{salaryBlock.avgFormatted}</strong>
                      {Array.isArray(salaryBlock.otherCities) && salaryBlock.otherCities.length > 0 && (
                        <>
                          {salaryBlock.otherCities.map((oc, idx) => (
                            <span key={idx}> · {oc.cityName} {oc.avgFormatted}</span>
                          ))}
                        </>
                      )}
                    </div>
                    <div style={{ marginTop: '8px', fontSize: '11.5px', color: '#9CA3AF' }}>
                      Based on {salaryBlock.sampleCount} active LucoHire jobs with verified salary.
                    </div>
                  </div>
                )}
              </aside>
            </div>

            {/* 3. SLEEK Q&A PREVIEW CARD (FREE PREVIEW + UNLOCK ALL ANSWERS) */}
            <section className="jdp-qa-card" aria-labelledby="jdp-qa-heading">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '6px' }}>
                <h2 id="jdp-qa-heading" style={{ margin: 0, fontSize: '16px', fontWeight: 800, color: '#111827' }}>
                  Questions for this job
                </h2>
                <span style={{ fontSize: '12px', color: '#6B7280', fontWeight: 600 }}>
                  {insightsLocked ? 'Free preview · rest on unlock' : 'Pro answers unlocked'}
                </span>
              </div>

              <div className="jdp-qa-row">
                <div style={{ fontSize: '14px', fontWeight: 700, color: '#111827' }}>
                  Key skills checked for {cleanJobTitleDisplay(job.title)}
                </div>
                {qaPreviewSkills.length > 0 && (
                  <div style={{ marginTop: '4px', fontSize: '13px', color: '#374151' }}>
                    Free: {qaPreviewSkills.join(' and ')} are most frequently requested in this role.
                  </div>
                )}
                {!insightsLocked && insights[4]?.answer ? (
                  <div style={{ marginTop: '5px', fontSize: '13px', color: '#1F2937' }}>{insights[4].answer}</div>
                ) : (
                  <div className="jdp-qa-blur">
                    Based on your profile, see which exact skills you lack and how to close those gaps quickly.
                  </div>
                )}
              </div>

              <div className="jdp-qa-row">
                <div style={{ fontSize: '14px', fontWeight: 700, color: '#111827' }}>
                  Would I get shortlisted for this job?
                </div>
                <div style={{ marginTop: '4px', fontSize: '13px', color: '#374151' }}>
                  Free: Applications matching {job.experience || 'relevant experience'} and core role skills are prioritized for shortlisting.
                </div>
                {!insightsLocked && insights[5]?.answer ? (
                  <div style={{ marginTop: '5px', fontSize: '13px', color: '#1F2937' }}>{insights[5].answer}</div>
                ) : (
                  <div className="jdp-qa-blur">
                    Your estimated shortlist probability score and personalized improvement plan for this opening.
                  </div>
                )}
              </div>

              <div className="jdp-qa-row">
                <div style={{ fontSize: '14px', fontWeight: 700, color: '#111827' }}>
                  What could get my application rejected?
                </div>
                {!insightsLocked && insights[1]?.answer ? (
                  <div style={{ marginTop: '5px', fontSize: '13px', color: '#1F2937' }}>{insights[1].answer}</div>
                ) : (
                  <div className="jdp-qa-blur">
                    Top 3 ATS filtering risks tailored to your current resume and this job description.
                  </div>
                )}
              </div>

              {insightsLocked && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap', marginTop: '14px' }}>
                  <button
                    type="button"
                    className="jdp-btn-primary"
                    style={{ background: '#4A3AE0' }}
                    onClick={handleUnlockAction}
                  >
                    <Crown size={14} color="#FDE047" /> Unlock all answers
                  </button>
                  <button
                    type="button"
                    style={{ background: 'none', border: 'none', color: '#4B5563', fontSize: '13px', fontWeight: 700, cursor: 'pointer' }}
                    onClick={onGoToPricing}
                  >
                    View plans
                  </button>
                </div>
              )}
            </section>

            {/* 4. RELATED ACTIVE JOBS + LIVE INTERNAL LINKS */}
            {(relatedJobs.length > 0 || liveLinks?.cityUrl || companySlug) && (
              <section style={{ display: 'grid', gap: '12px' }}>
                <h2 style={{ margin: 0, fontSize: '16px', fontWeight: 800, color: '#111827' }}>
                  Related Jobs
                </h2>
                {relatedJobs.length > 0 && (
                  <div className="jdp-related-grid">
                    {relatedJobs.slice(0, 6).map((rel) => {
                      const rSlug = rel.slug || buildJobSlug(rel);
                      return (
                        <a
                          key={rel.id}
                          href={`/jobs/${encodeURIComponent(rSlug)}`}
                          className="jdp-related-card"
                          style={{ textDecoration: 'none', color: 'inherit' }}
                          onClick={(e) => {
                            if (!e.metaKey && !e.ctrlKey && !e.shiftKey) {
                              e.preventDefault();
                              onSelectJob(rSlug);
                            }
                          }}
                        >
                          <div style={{ fontWeight: 800, fontSize: '14px', color: '#111827', marginBottom: '4px' }}>
                            {cleanJobTitleDisplay(rel.title)}
                          </div>
                          <div style={{ fontSize: '12.5px', color: '#4B5563' }}>
                            {cleanCompanyNameDisplay(rel.company_name)} · {formatDisplayLocation(rel.location, rel.company_name)}
                          </div>
                        </a>
                      );
                    })}
                  </div>
                )}

                <div className="jdp-internal-links">
                  {companySlug && (
                    <a
                      href={`/jobs/company/${encodeURIComponent(companySlug)}`}
                      onClick={(e) => handleNavigateClean(e, `/jobs/company/${encodeURIComponent(companySlug)}`)}
                    >
                      More jobs by {job.company_name}
                    </a>
                  )}
                  {liveLinks?.cityUrl && (
                    <a
                      href={liveLinks.cityUrl}
                      onClick={(e) => handleNavigateClean(e, liveLinks.cityUrl!)}
                    >
                      Jobs in {liveLinks.cityLabel}
                    </a>
                  )}
                  {liveLinks?.categoryUrl && (
                    <a
                      href={liveLinks.categoryUrl}
                      onClick={(e) => handleNavigateClean(e, liveLinks.categoryUrl!)}
                    >
                      {liveLinks.categoryLabel} jobs in India
                    </a>
                  )}
                </div>
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
}
