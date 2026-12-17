import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  BookOpen,
  Briefcase,
  CheckCircle2,
  Compass,
  DollarSign,
  FileText,
  HelpCircle,
  Layers,
  MapPin,
  Search,
  Sparkles,
  Wrench,
} from 'lucide-react';
import { API_URL } from '../api';
import { updatePageSeo } from '../utils/seo';
import './ContentGuidePage.css';

export type ContentPageType =
  | 'resume_example'
  | 'interview_questions'
  | 'salary_guide'
  | 'career_guide';

interface ContentHubMeta {
  type: ContentPageType;
  hubPath: string;
  hubTitle: string;
  hubHeading: string;
  hubSubheading: string;
}

interface ContentHubItem {
  slug: string;
  url_path: string;
  h1: string;
  title: string;
  meta_description: string;
  category_label: string;
  word_count: number;
  updated_at?: string;
}

interface ContentGuideDetail {
  page_type: ContentPageType;
  slug: string;
  url_path: string;
  title: string;
  meta_description: string;
  h1: string;
  primary_keyword: string;
  category_label: string;
  content_json: any;
  word_count: number;
  max_similarity_pct: number;
  keyword_density_pct: number;
  broken_links_count: number;
  quality_status: string;
  created_at?: string;
  updated_at?: string;
  author_name?: string;
  publishedDateIso?: string;
  updatedDateIso?: string;
  canonicalUrl: string;
  hubMeta: ContentHubMeta;
}

interface Props {
  pageType: ContentPageType;
  slug?: string;
  onNavigate: (path: string) => void;
  onBackHome: () => void;
  onOpenResumeCheck: () => void;
}

const HUB_TABS: Array<{ type: ContentPageType; path: string; label: string }> = [
  { type: 'resume_example', path: '/resume-examples', label: 'Resume Examples (50)' },
  { type: 'interview_questions', path: '/interview-questions', label: 'Interview Questions (50)' },
  { type: 'salary_guide', path: '/salary-guide', label: 'Salary Guides (30)' },
  { type: 'career_guide', path: '/career-guide', label: 'Career Guides (30)' },
];

function readSsrPayload(): any {
  try {
    const el = document.getElementById('__LUCO_SSR_DATA__');
    if (!el || !el.textContent) return null;
    return JSON.parse(el.textContent);
  } catch {
    return null;
  }
}

export const ContentGuidePage: React.FC<Props> = ({
  pageType,
  slug = '',
  onNavigate,
  onBackHome,
  onOpenResumeCheck,
}) => {
  const ssr = useMemo(() => readSsrPayload(), []);
  const isDetail = Boolean(slug);

  const initialHub =
    !isDetail && ssr?.kind === 'content_hub' && ssr?.pageType === pageType ? ssr.hub : null;
  const initialGuide =
    isDetail && ssr?.kind === 'content_detail' && ssr?.pageType === pageType && ssr?.slug === slug
      ? ssr.guide
      : null;

  const [hubData, setHubData] = useState<{ meta: ContentHubMeta; canonicalUrl: string; items: ContentHubItem[] } | null>(
    initialHub
  );
  const [guide, setGuide] = useState<ContentGuideDetail | null>(initialGuide);
  const [loading, setLoading] = useState<boolean>(isDetail ? !initialGuide : !initialHub);
  const [notFound, setNotFound] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');

  useEffect(() => {
    let active = true;
    setNotFound(false);

    if (isDetail) {
      if (ssr?.kind === 'content_detail' && ssr?.pageType === pageType && ssr?.slug === slug && ssr.guide) {
        setGuide(ssr.guide);
        setLoading(false);
        return;
      }
      setLoading(true);
      fetch(`${API_URL}/content-pages/${encodeURIComponent(pageType)}/${encodeURIComponent(slug)}`)
        .then(async (res) => {
          if (!res.ok) throw new Error('Not found');
          return res.json();
        })
        .then((data) => {
          if (!active) return;
          if (!data?.guide) {
            setNotFound(true);
          } else {
            setGuide(data.guide);
          }
        })
        .catch(() => {
          if (active) setNotFound(true);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    } else {
      if (ssr?.kind === 'content_hub' && ssr?.pageType === pageType && ssr.hub) {
        setHubData(ssr.hub);
        setLoading(false);
        return;
      }
      setLoading(true);
      fetch(`${API_URL}/content-pages/${encodeURIComponent(pageType)}`)
        .then(async (res) => {
          if (!res.ok) throw new Error('Failed to load hub');
          return res.json();
        })
        .then((data) => {
          if (!active) return;
          setHubData({
            meta: data.meta,
            canonicalUrl: data.canonicalUrl,
            items: Array.isArray(data.items) ? data.items : [],
          });
        })
        .catch(() => {
          if (active) setNotFound(true);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }

    return () => {
      active = false;
    };
  }, [pageType, slug, isDetail, ssr]);

  useEffect(() => {
    if (notFound) {
      updatePageSeo({
        title: 'Guide Not Found | LucoHire',
        description: 'The requested LucoHire career guide could not be found.',
        canonicalUrl: `https://lucohire.com${HUB_TABS.find((t) => t.type === pageType)?.path || '/jobs'}`,
        robots: 'noindex, nofollow',
      });
      return;
    }
    if (isDetail && guide) {
      updatePageSeo({
        title: guide.title,
        description: guide.meta_description,
        canonicalUrl: guide.canonicalUrl || `https://lucohire.com${guide.url_path}`,
        robots: 'index, follow',
      });
    } else if (!isDetail && hubData?.meta) {
      updatePageSeo({
        title: hubData.meta.hubTitle,
        description: hubData.meta.hubSubheading.slice(0, 155),
        canonicalUrl: hubData.canonicalUrl || `https://lucohire.com${hubData.meta.hubPath}`,
        robots: 'index, follow',
      });
    }
  }, [isDetail, guide, hubData, notFound, pageType]);

  const categories = useMemo(() => {
    if (!hubData?.items) return ['ALL'];
    const set = new Set<string>(['ALL']);
    hubData.items.forEach((it) => {
      if (it.category_label) set.add(it.category_label);
    });
    return Array.from(set);
  }, [hubData]);

  const filteredItems = useMemo(() => {
    if (!hubData?.items) return [];
    const q = searchQuery.trim().toLowerCase();
    return hubData.items.filter((it) => {
      if (categoryFilter !== 'ALL' && it.category_label !== categoryFilter) return false;
      if (!q) return true;
      return (
        it.h1.toLowerCase().includes(q) ||
        it.meta_description.toLowerCase().includes(q) ||
        it.category_label.toLowerCase().includes(q)
      );
    });
  }, [hubData, searchQuery, categoryFilter]);

  const handleLinkClick = (e: React.MouseEvent, href: string) => {
    e.preventDefault();
    if (href === '/resume-check') {
      onOpenResumeCheck();
      return;
    }
    onNavigate(href);
  };

  const currentTab = HUB_TABS.find((t) => t.type === pageType) || HUB_TABS[0];

  if (loading) {
    return (
      <div className="cg-wrap">
        <div className="cg-hero">
          <div className="cg-badge">LucoHire Career Library</div>
          <h1>Loading Verified Guide...</h1>
          <p>Fetching structured Indian role skills, compensation benchmarks, and live hiring links.</p>
        </div>
      </div>
    );
  }

  if (notFound) {
    return (
      <div className="cg-wrap">
        <div className="cg-hero">
          <div className="cg-badge">404 &bull; Guide Not Found</div>
          <h1>This Guide Is Not Available</h1>
          <p>Browse our verified resume examples, interview prep questions, salary benchmarks, and career roadmaps below.</p>
          <div className="cg-hero-actions">
            <button type="button" className="cg-btn primary" onClick={() => onNavigate(currentTab.path)}>
              Browse {currentTab.label}
            </button>
            <button type="button" className="cg-btn" onClick={onBackHome}>
              Back to Home
            </button>
          </div>
        </div>
      </div>
    );
  }

  // DETAIL PAGE
  if (isDetail && guide) {
    const cj = guide.content_json || {};
    const hub = guide.hubMeta || currentTab;
    const links: Array<{ label: string; href: string }> = Array.isArray(cj.internalLinks) ? cj.internalLinks : [];
    const authorName = guide.author_name || 'LucoHire Research Team';
    const pubRaw = guide.publishedDateIso || guide.created_at || guide.updated_at || '2026-11-30';
    const updRaw = guide.updatedDateIso || guide.updated_at || pubRaw;
    const pubDate = !Number.isNaN(Date.parse(pubRaw)) ? new Date(pubRaw) : new Date('2026-11-30T00:00:00Z');
    const updDate = !Number.isNaN(Date.parse(updRaw)) ? new Date(updRaw) : pubDate;
    const pubIso = pubDate.toISOString().slice(0, 10);
    const updIso = updDate.toISOString().slice(0, 10);
    const fmtDate = (d: Date) => d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });

    return (
      <div className="cg-wrap">
        <div className="cg-hub-nav">
          <div className="cg-breadcrumb">
            <button type="button" onClick={onBackHome}>Home</button>
            <span>&rsaquo;</span>
            <button type="button" onClick={() => onNavigate(hub.hubPath || currentTab.path)}>
              {hub.hubHeading || currentTab.label}
            </button>
            <span>&rsaquo;</span>
            <span>{guide.h1}</span>
          </div>
          <div className="cg-hub-pills">
            {HUB_TABS.map((t) => (
              <a
                key={t.type}
                href={t.path}
                onClick={(e) => handleLinkClick(e, t.path)}
                className={`cg-hub-pill ${t.type === pageType ? 'active' : ''}`}
              >
                {t.label}
              </a>
            ))}
          </div>
        </div>

        <section className="cg-hero">
          <div className="cg-badge">
            <Sparkles size={13} /> {guide.category_label} &bull; {guide.word_count} words &bull; Verified Original Guide
          </div>
          <h1>{guide.h1}</h1>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center', fontSize: '12.5px', color: '#475569', fontWeight: 600, marginBottom: '12px' }}>
            <span>Author: <strong style={{ color: '#0f172a' }}>{authorName}</strong></span>
            <span>&bull;</span>
            <span>Published: <time dateTime={pubIso}>{fmtDate(pubDate)}</time></span>
            <span>&bull;</span>
            <span>Updated: <time dateTime={updIso}>{fmtDate(updDate)}</time></span>
          </div>
          <p>{cj.intro || guide.meta_description}</p>
          <div className="cg-hero-actions">
            {links[0] && (
              <a
                href={links[0].href}
                onClick={(e) => handleLinkClick(e, links[0].href)}
                className="cg-btn primary"
              >
                <Briefcase size={15} /> {links[0].label}
              </a>
            )}
            <button type="button" className="cg-btn" onClick={onOpenResumeCheck}>
              <FileText size={15} /> Check Your Resume ATS Score
            </button>
            <button type="button" className="cg-btn" onClick={() => onNavigate(currentTab.path)}>
              <ArrowLeft size={14} /> All {currentTab.label.split(' (')[0]}
            </button>
          </div>
        </section>

        {/* RESUME EXAMPLE SECTIONS */}
        {pageType === 'resume_example' && (
          <>
            {cj.sampleSummary && (
              <section className="cg-section">
                <h2><FileText size={18} color="#4A3AE0" /> ATS-Ready Professional Summary Sample</h2>
                <div className="cg-summary-box">{cj.sampleSummary}</div>
                {Array.isArray(cj.multiLevelSummaries) && cj.multiLevelSummaries.length > 0 && (
                  <div className="cg-bands-grid" style={{ marginTop: 14 }}>
                    {cj.multiLevelSummaries.map((m: { level: string; text: string }) => (
                      <div key={m.level} className="cg-band-card">
                        <div className="cg-band-level" style={{ color: '#4338ca' }}>{m.level}</div>
                        <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.55, color: '#334155' }}>{m.text}</p>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {Array.isArray(cj.coreSkills) && (
              <section className="cg-section">
                <h2><Award size={18} color="#4A3AE0" /> High-Impact Core Skills &amp; Tool Stack</h2>
                <div className="cg-chip-grid" style={{ marginBottom: 12 }}>
                  {cj.coreSkills.map((sk: string) => (
                    <span key={sk} className="cg-chip accent">{sk}</span>
                  ))}
                </div>
                {Array.isArray(cj.tools) && (
                  <div className="cg-chip-grid" style={{ marginBottom: 14 }}>
                    {cj.tools.map((tl: string) => (
                      <span key={tl} className="cg-chip">{tl}</span>
                    ))}
                  </div>
                )}
                {Array.isArray(cj.skillMatrix) && cj.skillMatrix.length > 0 && (
                  <div className="cg-table-wrap">
                    <table className="cg-table">
                      <thead>
                        <tr>
                          <th>Skill</th>
                          <th>Paired Tool</th>
                          <th>Resume Execution Benchmark</th>
                        </tr>
                      </thead>
                      <tbody>
                        {cj.skillMatrix.map((sm: { skill: string; toolPaired: string; impactCue: string }) => (
                          <tr key={sm.skill}>
                            <td><strong>{sm.skill}</strong></td>
                            <td>{sm.toolPaired}</td>
                            <td>{sm.impactCue}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            )}

            {Array.isArray(cj.achievements) && (
              <section className="cg-section">
                <h2><CheckCircle2 size={18} color="#15803D" /> Quantified Experience Bullet Examples</h2>
                <ul className="cg-list">
                  {cj.achievements.map((b: string, i: number) => (
                    <li key={i}>{b}</li>
                  ))}
                </ul>
              </section>
            )}

            {Array.isArray(cj.projectIdeas) && cj.projectIdeas.length > 0 && (
              <section className="cg-section">
                <h2><Wrench size={18} color="#4A3AE0" /> Portfolio &amp; Project Proof Ideas</h2>
                <ul className="cg-list">
                  {cj.projectIdeas.map((p: string, i: number) => (
                    <li key={i}>{p}</li>
                  ))}
                </ul>
                {Array.isArray(cj.toolDeepDive) && cj.toolDeepDive.length > 0 && (
                  <ul className="cg-list" style={{ marginTop: 12 }}>
                    {cj.toolDeepDive.map((td: string, i: number) => (
                      <li key={i}>{td}</li>
                    ))}
                  </ul>
                )}
              </section>
            )}

            {Array.isArray(cj.citySalarySnapshot) && cj.citySalarySnapshot.length > 0 && (
              <section className="cg-section">
                <h2><DollarSign size={18} color="#15803D" /> India Compensation Snapshot ({cj.roleName})</h2>
                <div className="cg-table-wrap">
                  <table className="cg-table">
                    <thead>
                      <tr>
                        <th>Metro Hub</th>
                        <th>Entry (0–2 Yrs)</th>
                        <th>Mid (2–6 Yrs)</th>
                        <th>Senior (6+ Yrs)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {cj.citySalarySnapshot.map((c: any) => (
                        <tr key={c.city}>
                          <td><strong>{c.city}</strong></td>
                          <td>{c.entry}</td>
                          <td><strong>{c.mid}</strong></td>
                          <td>{c.senior}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {Array.isArray(cj.atsChecklist) && (
              <section className="cg-section">
                <h2><Layers size={18} color="#4A3AE0" /> ATS Formatting &amp; Recruiter Verification Checklist</h2>
                <ul className="cg-list">
                  {cj.atsChecklist.map((c: string, i: number) => (
                    <li key={i}>{c}</li>
                  ))}
                </ul>
              </section>
            )}

            {Array.isArray(cj.faqs) && cj.faqs.length > 0 && (
              <section className="cg-section">
                <h2><HelpCircle size={18} color="#4A3AE0" /> Frequently Asked Resume Questions</h2>
                <div className="cg-qa-list">
                  {cj.faqs.map((f: { q: string; a: string }, idx: number) => (
                    <div key={idx} className="cg-qa-item">
                      <p className="cg-qa-q">{f.q}</p>
                      <p className="cg-qa-a">{f.a}</p>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </>
        )}

        {/* INTERVIEW QUESTIONS SECTIONS */}
        {pageType === 'interview_questions' && (
          <>
            {Array.isArray(cj.keyTopics) && (
              <section className="cg-section">
                <h2><Wrench size={18} color="#4A3AE0" /> Topics &amp; Tools Assessed in Interviews</h2>
                <div className="cg-chip-grid">
                  {cj.keyTopics.map((t: string) => (
                    <span key={t} className="cg-chip accent">{t}</span>
                  ))}
                  {Array.isArray(cj.toolsTested) &&
                    cj.toolsTested.map((tl: string) => (
                      <span key={tl} className="cg-chip">{tl}</span>
                    ))}
                </div>
              </section>
            )}

            {Array.isArray(cj.interviewLoops) && cj.interviewLoops.length > 0 && (
              <section className="cg-section">
                <h2><Layers size={18} color="#4A3AE0" /> Structured Interview Loop Breakdown</h2>
                <div className="cg-bands-grid">
                  {cj.interviewLoops.map((lp: { stage: string; focus: string; tip: string }) => (
                    <div key={lp.stage} className="cg-band-card">
                      <div className="cg-band-level" style={{ color: '#4338ca' }}>{lp.stage}</div>
                      <p style={{ margin: '0 0 6px', fontSize: 13.5, color: '#1e293b' }}>{lp.focus}</p>
                      <div style={{ fontSize: 12.5, fontWeight: 700, color: '#15803d' }}>Strategy: {lp.tip}</div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {Array.isArray(cj.questions) && (
              <section className="cg-section">
                <h2><HelpCircle size={18} color="#4A3AE0" /> High-Frequency Interview Questions &amp; Winning Approaches</h2>
                <div className="cg-qa-list">
                  {cj.questions.map((item: { q: string; focus: string; answer: string; followUp?: string }, idx: number) => (
                    <div key={idx} className="cg-qa-item">
                      <p className="cg-qa-q">Q{idx + 1}. {item.q}</p>
                      <div className="cg-qa-focus">What Interviewers Look For: {item.focus}</div>
                      <p className="cg-qa-a">{item.answer}</p>
                      {item.followUp && (
                        <div style={{ marginTop: 8, fontSize: 12.5, color: '#475569', fontStyle: 'italic' }}>
                          Follow-Up Probe: {item.followUp}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            )}

            {Array.isArray(cj.prepChecklist) && cj.prepChecklist.length > 0 && (
              <section className="cg-section">
                <h2><Compass size={18} color="#4A3AE0" /> 7-Day Pre-Interview Sprint Plan</h2>
                <ul className="cg-list">
                  {cj.prepChecklist.map((st: string, idx: number) => (
                    <li key={idx}>{st}</li>
                  ))}
                </ul>
              </section>
            )}

            {Array.isArray(cj.mistakesToAvoid) && (
              <section className="cg-section">
                <h2><CheckCircle2 size={18} color="#DC2626" /> Common Interview Mistakes to Avoid</h2>
                <ul className="cg-list">
                  {cj.mistakesToAvoid.map((m: string, idx: number) => (
                    <li key={idx}>{m}</li>
                  ))}
                </ul>
              </section>
            )}

            {Array.isArray(cj.faqs) && cj.faqs.length > 0 && (
              <section className="cg-section">
                <h2><HelpCircle size={18} color="#4A3AE0" /> Frequently Asked Interview Questions</h2>
                <div className="cg-qa-list">
                  {cj.faqs.map((f: { q: string; a: string }, idx: number) => (
                    <div key={idx} className="cg-qa-item">
                      <p className="cg-qa-q">{f.q}</p>
                      <p className="cg-qa-a">{f.a}</p>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </>
        )}

        {/* SALARY GUIDE SECTIONS */}
        {pageType === 'salary_guide' && (
          <>
            {cj.dataSource && (
              <section className="cg-section" style={{ background: '#F0FDF4', borderColor: '#86EFAC' }}>
                <h2 style={{ color: '#14532D' }}>
                  <CheckCircle2 size={18} color="#15803D" /> Verified Data Source &amp; Methodology ({cj.dataSource.benchmarkYear || 2026})
                </h2>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10, fontSize: 13.5, color: '#1e293b' }}>
                  <div><strong>Primary Data Source:</strong> {cj.dataSource.primarySource}</div>
                  <div><strong>Cross-Benchmarks:</strong> {cj.dataSource.crossBenchmarks}</div>
                  <div><strong>Benchmark Year:</strong> {cj.dataSource.benchmarkYear || 2026} &middot; <strong>Last Updated:</strong> {cj.dataSource.lastUpdatedDate || '30 Nov 2026'}</div>
                </div>
                {cj.dataSource.methodologyNote && (
                  <p style={{ margin: '10px 0 0', fontSize: 13, color: '#334155', lineHeight: 1.55 }}>{cj.dataSource.methodologyNote}</p>
                )}
              </section>
            )}

            {Array.isArray(cj.experienceBands) && (
              <section className="cg-section">
                <h2><DollarSign size={18} color="#15803D" /> Experience-Wise Salary Range in India (INR LPA)</h2>
                <div className="cg-bands-grid">
                  {cj.experienceBands.map((b: { level: string; range: string; focus: string }) => (
                    <div key={b.level} className="cg-band-card">
                      <div className="cg-band-level">{b.level}</div>
                      <div className="cg-band-range">{b.range}</div>
                      <p style={{ margin: 0, fontSize: 13, color: '#475569', lineHeight: 1.5 }}>{b.focus}</p>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {Array.isArray(cj.cityBreakdown) && (
              <section className="cg-section">
                <h2><MapPin size={18} color="#4A3AE0" /> Major Indian City Compensation Comparison</h2>
                <div className="cg-table-wrap">
                  <table className="cg-table">
                    <thead>
                      <tr>
                        <th>City Hub</th>
                        <th>Entry (0–2 Yrs)</th>
                        <th>Mid-Level (2–6 Yrs)</th>
                        <th>Senior (6+ Yrs)</th>
                        <th>Open Jobs</th>
                      </tr>
                    </thead>
                    <tbody>
                      {cj.cityBreakdown.map((c: any) => (
                        <tr key={c.city}>
                          <td><strong>{c.city}</strong></td>
                          <td>{c.entry}</td>
                          <td><strong>{c.mid}</strong></td>
                          <td>{c.senior}</td>
                          <td>
                            <a
                              href={c.jobsUrl}
                              onClick={(e) => handleLinkClick(e, c.jobsUrl)}
                              style={{ color: '#4A3AE0', fontWeight: 700, textDecoration: 'none' }}
                            >
                              View Jobs &rarr;
                            </a>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {Array.isArray(cj.companyTierMatrix) && cj.companyTierMatrix.length > 0 && (
              <section className="cg-section">
                <h2><Briefcase size={18} color="#4A3AE0" /> Company-Tier Compensation Matrix (IT Services vs Startups vs GCCs)</h2>
                <div className="cg-table-wrap">
                  <table className="cg-table">
                    <thead>
                      <tr>
                        <th>Employer Tier</th>
                        <th>Fresher</th>
                        <th>Mid-Level</th>
                        <th>Senior</th>
                        <th>Compensation Mix</th>
                      </tr>
                    </thead>
                    <tbody>
                      {cj.companyTierMatrix.map((t: any) => (
                        <tr key={t.tier}>
                          <td><strong>{t.tier}</strong></td>
                          <td>{t.fresher}</td>
                          <td><strong>{t.mid}</strong></td>
                          <td>{t.senior}</td>
                          <td>{t.notes}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {Array.isArray(cj.ctcVsInHand) && cj.ctcVsInHand.length > 0 && (
              <section className="cg-section">
                <h2><FileText size={18} color="#15803D" /> CTC vs Monthly In-Hand Breakdown &amp; Equity Rules</h2>
                <ul className="cg-list">
                  {[...cj.ctcVsInHand, ...(Array.isArray(cj.equityTaxTips) ? cj.equityTaxTips : [])].map((d: string, i: number) => (
                    <li key={i}>{d}</li>
                  ))}
                </ul>
              </section>
            )}

            {Array.isArray(cj.salaryDrivers) && (
              <section className="cg-section">
                <h2><Compass size={18} color="#4A3AE0" /> Key Pay Accelerators &amp; Negotiation Playbook</h2>
                <ul className="cg-list">
                  {[...(Array.isArray(cj.driverDeepDives) ? cj.driverDeepDives : cj.salaryDrivers), ...(Array.isArray(cj.negotiationPlaybook) ? cj.negotiationPlaybook : [])].map((d: string, i: number) => (
                    <li key={i}>{d}</li>
                  ))}
                </ul>
              </section>
            )}

            {Array.isArray(cj.faqs) && cj.faqs.length > 0 && (
              <section className="cg-section">
                <h2><HelpCircle size={18} color="#4A3AE0" /> Frequently Asked Salary Questions</h2>
                <div className="cg-qa-list">
                  {cj.faqs.map((f: { q: string; a: string }, idx: number) => (
                    <div key={idx} className="cg-qa-item">
                      <p className="cg-qa-q">{f.q}</p>
                      <p className="cg-qa-a">{f.a}</p>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </>
        )}

        {/* CAREER GUIDE SECTIONS */}
        {pageType === 'career_guide' && (
          <>
            {Array.isArray(cj.steps) && (
              <section className="cg-section">
                <h2><BookOpen size={18} color="#4A3AE0" /> Actionable Step-by-Step Playbook</h2>
                <div className="cg-qa-list">
                  {cj.steps.map((s: { heading: string; detail: string; actionTip: string }, idx: number) => (
                    <div key={idx} className="cg-step-card">
                      <div className="cg-step-head">
                        <span className="cg-step-num">{idx + 1}</span>
                        <strong style={{ fontSize: 15.5, color: '#0f172a' }}>{s.heading}</strong>
                      </div>
                      <p style={{ margin: '0 0 8px', fontSize: 14, lineHeight: 1.6, color: '#334155' }}>{s.detail}</p>
                      <div style={{ fontSize: 13, fontWeight: 600, color: '#4338ca' }}>
                        Action Checklist: {s.actionTip}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {Array.isArray(cj.plan306090) && cj.plan306090.length > 0 && (
              <section className="cg-section">
                <h2><Compass size={18} color="#4A3AE0" /> 30-60-90 Day Implementation Plan</h2>
                <div className="cg-bands-grid">
                  {cj.plan306090.map((p: { window: string; goal: string; tasks: string }) => (
                    <div key={p.window} className="cg-band-card">
                      <div className="cg-band-level" style={{ color: '#4338ca' }}>{p.window}</div>
                      <p style={{ margin: '0 0 6px', fontSize: 13.5, fontWeight: 700, color: '#0f172a' }}>{p.goal}</p>
                      <p style={{ margin: 0, fontSize: 13, color: '#475569', lineHeight: 1.5 }}>{p.tasks}</p>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {cj.caseStudy && (
              <section className="cg-section">
                <h2><Award size={18} color="#15803D" /> {cj.caseStudy.scenario}</h2>
                <div className="cg-qa-list">
                  <div className="cg-qa-item"><strong>Before:</strong> {cj.caseStudy.before}</div>
                  <div className="cg-qa-item" style={{ background: '#F0FDF4', borderColor: '#86EFAC' }}><strong>After:</strong> {cj.caseStudy.after}</div>
                </div>
              </section>
            )}

            {Array.isArray(cj.pitfalls) && (
              <section className="cg-section">
                <h2><CheckCircle2 size={18} color="#DC2626" /> Common Pitfalls to Avoid</h2>
                <ul className="cg-list">
                  {cj.pitfalls.map((p: string, idx: number) => (
                    <li key={idx}>{p}</li>
                  ))}
                </ul>
              </section>
            )}

            {Array.isArray(cj.faqs) && (
              <section className="cg-section">
                <h2><HelpCircle size={18} color="#4A3AE0" /> Frequently Asked Questions</h2>
                <div className="cg-qa-list">
                  {cj.faqs.map((f: { q: string; a: string }, idx: number) => (
                    <div key={idx} className="cg-qa-item">
                      <p className="cg-qa-q">{f.q}</p>
                      <p className="cg-qa-a">{f.a}</p>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </>
        )}

        {/* INTERNAL LINKS */}
        {links.length > 0 && (
          <section className="cg-section">
            <h2><ArrowRight size={18} color="#4A3AE0" /> Verified Next Steps &amp; Related Guides</h2>
            <div className="cg-links-grid">
              {links.map((l) => (
                <a
                  key={l.href + l.label}
                  href={l.href}
                  onClick={(e) => handleLinkClick(e, l.href)}
                  className="cg-link-btn"
                >
                  {l.label} <ArrowRight size={14} />
                </a>
              ))}
            </div>
          </section>
        )}
      </div>
    );
  }

  // HUB DIRECTORY PAGE
  const meta = hubData?.meta;
  return (
    <div className="cg-wrap">
      <div className="cg-hub-nav">
        <div className="cg-breadcrumb">
          <button type="button" onClick={onBackHome}>Home</button>
          <span>&rsaquo;</span>
          <span>{meta?.hubHeading || currentTab.label}</span>
        </div>
        <div className="cg-hub-pills">
          {HUB_TABS.map((t) => (
            <a
              key={t.type}
              href={t.path}
              onClick={(e) => handleLinkClick(e, t.path)}
              className={`cg-hub-pill ${t.type === pageType ? 'active' : ''}`}
            >
              {t.label}
            </a>
          ))}
        </div>
      </div>

      <section className="cg-hero">
        <div className="cg-badge">
          <Sparkles size={13} /> {hubData?.items.length || 0} Published Original Guides
        </div>
        <h1>{meta?.hubHeading || currentTab.label}</h1>
        <p>{meta?.hubSubheading}</p>
        <div className="cg-hero-actions">
          <button type="button" className="cg-btn primary" onClick={onOpenResumeCheck}>
            <FileText size={15} /> Free ATS Resume Check
          </button>
          <a href="/jobs" onClick={(e) => handleLinkClick(e, '/jobs')} className="cg-btn">
            <Briefcase size={15} /> Browse Verified Jobs
          </a>
        </div>
      </section>

      <div className="cg-search-bar">
        <div style={{ position: 'relative', flex: 1, minWidth: 240 }}>
          <Search
            size={16}
            style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: '#64748b' }}
          />
          <input
            type="text"
            className="cg-search-input"
            style={{ width: '100%', paddingLeft: 36, boxSizing: 'border-box' }}
            placeholder="Filter by role, skill, topic, or guide title..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>
        <select
          className="cg-search-input"
          style={{ flex: '0 0 auto', minWidth: 180 }}
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
        >
          {categories.map((cat) => (
            <option key={cat} value={cat}>
              {cat === 'ALL' ? 'All Categories' : cat}
            </option>
          ))}
        </select>
      </div>

      <div className="cg-hub-grid">
        {filteredItems.map((item) => (
          <a
            key={item.url_path}
            href={item.url_path}
            onClick={(e) => handleLinkClick(e, item.url_path)}
            className="cg-card-link"
          >
            <div>
              <div className="cg-badge" style={{ marginBottom: 8 }}>{item.category_label}</div>
              <h3>{item.h1}</h3>
              <p style={{ marginTop: 6 }}>{item.meta_description}</p>
            </div>
            <div className="cg-card-meta">
              <span>{item.word_count} words</span>
              <span style={{ color: '#4a3ae0', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                Read Guide <ArrowRight size={13} />
              </span>
            </div>
          </a>
        ))}
      </div>
    </div>
  );
};
