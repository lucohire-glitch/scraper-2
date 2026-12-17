import React, { useEffect, useRef, useState } from 'react';
import './ResumeBuilderModal.css';
import {
  buildAtsResume,
  autofillResumeFromFile,
  BuiltResumeData,
} from '../api';
import { parseAnyResumeUniversally } from '../utils/resumeParser';
import { generateAtsPdfBlob } from '../utils/atsResumePdf';
import {
  RESUME_TEMPLATES,
  TEMPLATE_CATEGORIES,
  ResumeTemplateSpec,
  TemplateCategory,
} from '../data/resumeTemplates';
import { generateTemplateResumePdfBlob } from '../utils/templateResumePdf';
import { LucoBrand } from './LucoLogo';

interface ResumeBuilderModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser?: any;
  initialMode?: 'details' | 'upload' | 'templates';
  onUseInAnalyzer: (builtResume: BuiltResumeData, pdfFile: File) => void;
}

interface ExpRow {
  title: string;
  company: string;
  duration: string;
  highlights: string;
}

interface ProjRow {
  name: string;
  tech: string;
  highlights: string;
}

interface EduRow {
  degree: string;
  institution: string;
  year: string;
}

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const ALLOWED_EXTS = ['pdf', 'doc', 'docx', 'png', 'jpg', 'jpeg', 'webp'];
const SHOW_DETAILS_TAB = true;

export default function ResumeBuilderModal({
  isOpen,
  onClose,
  currentUser,
  initialMode = 'details',
  onUseInAnalyzer,
}: ResumeBuilderModalProps) {
  const [activeMode, setActiveMode] = useState<'details' | 'upload' | 'templates'>(initialMode);
  const [step, setStep] = useState<'input' | 'preview'>('input');
  const [selectedTemplate, setSelectedTemplate] = useState<ResumeTemplateSpec>(RESUME_TEMPLATES[0]);
  const [templateCategory, setTemplateCategory] = useState<'All' | TemplateCategory>('All');
  const [templateSearch, setTemplateSearch] = useState('');

  // Form state (Details tab)
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [location, setLocation] = useState('');
  const [experienceYears, setExperienceYears] = useState('1-3 yrs');
  const [linkedin, setLinkedin] = useState('');
  const [portfolio, setPortfolio] = useState('');
  const [summary, setSummary] = useState('');
  const [skillsText, setSkillsText] = useState('');
  const [workExperience, setWorkExperience] = useState<ExpRow[]>([
    { title: '', company: '', duration: '', highlights: '' },
  ]);
  const [showProjects, setShowProjects] = useState(false);
  const [projects, setProjects] = useState<ProjRow[]>([
    { name: '', tech: '', highlights: '' },
  ]);
  const [education, setEducation] = useState<EduRow[]>([
    { degree: '', institution: '', year: '' },
  ]);
  const [certifications, setCertifications] = useState('');
  const [jobDescription, setJobDescription] = useState('');

  // Upload & Rebuild tab state
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadBase64, setUploadBase64] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Loading / output state
  const [building, setBuilding] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [builtResume, setBuiltResume] = useState<BuiltResumeData | null>(null);

  const applyProfileToForm = (usr: any) => {
    if (!usr) return;
    const p = usr.profile || {};
    const nameVal = usr.full_name || usr.name || p.name || '';
    const titleVal = usr.title || usr.headline || p.title || p.roleTitle || '';
    const emailVal = usr.email || '';
    const phoneVal = usr.mobile || usr.phone || p.mobile || '';
    const locVal = [usr.city || p.city, usr.state || p.state].filter(Boolean).join(', ');
    const aboutVal = usr.bio || usr.about || p.about || '';
    const expVal = usr.experience || p.experience || '';

    const rawSkills = usr.skills || p.skills;
    const extractedSkillNames = Array.isArray(rawSkills)
      ? rawSkills.map((s: any) => (typeof s === 'string' ? s : s?.name)).filter(Boolean)
      : typeof rawSkills === 'string'
        ? rawSkills.split(',').map((s) => s.trim()).filter(Boolean)
        : [];

    if (nameVal) setFullName((prev) => prev || nameVal);
    if (titleVal) setRole((prev) => prev || titleVal);
    if (emailVal) setEmail((prev) => prev || emailVal);
    if (phoneVal) setPhone((prev) => prev || String(phoneVal));
    if (locVal) setLocation((prev) => prev || locVal);
    if (expVal) setExperienceYears(String(expVal));
    if (aboutVal) setSummary((prev) => prev || aboutVal);
    if (extractedSkillNames.length > 0) {
      setSkillsText((prev) => prev || extractedSkillNames.join(', '));
    }

    const links = p.linksList || usr.links;
    if (Array.isArray(links)) {
      const li = links.find((l: any) => /linkedin/i.test(l?.platform || l?.link || ''));
      const port = links.find((l: any) => /github|portfolio|behance/i.test(l?.platform || l?.link || ''));
      if (li?.link) setLinkedin((prev) => prev || li.link);
      if (port?.link) setPortfolio((prev) => prev || port.link);
    }

    const eduList = p.eduWorkList || usr.education;
    if (Array.isArray(eduList) && eduList.length > 0) {
      const eduRows = eduList
        .filter((e: any) => /education|degree|b\.|m\.|diploma|school/i.test(e?.type || e?.title || e?.degree || ''))
        .map((e: any) => ({
          degree: e.title || e.degree || '',
          institution: e.org || e.institution || '',
          year: e.year || '',
        }));
      if (eduRows.length > 0) {
        setEducation(eduRows);
      }
    }
  };

  useEffect(() => {
    if (isOpen && currentUser && !fullName.trim() && !role.trim()) {
      applyProfileToForm(currentUser);
    }
    if (isOpen) {
      setErrorMsg('');
      if (initialMode) {
        setActiveMode(initialMode);
        setStep('input');
      }
    }
  }, [isOpen, currentUser, initialMode]);

  if (!isOpen) return null;

  const parsedSkillChips = skillsText
    .split(/[,|\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const buildDraftFromForm = (): BuiltResumeData => {
    if (builtResume) return builtResume;
    return {
      fullName: fullName.trim() || currentUser?.name || 'Your Name',
      role: role.trim() || currentUser?.title || 'Target Role',
      email: email.trim() || currentUser?.email || '',
      phone: phone.trim() || currentUser?.mobile || '',
      location: location.trim() || [currentUser?.city, currentUser?.state].filter(Boolean).join(', ') || 'India',
      experienceYears: experienceYears.trim() || '1-3 yrs',
      linkedin: linkedin.trim(),
      portfolio: portfolio.trim(),
      summary:
        summary.trim() ||
        `Motivated ${role.trim() || 'Professional'} with hands-on expertise in ${(parsedSkillChips.slice(0, 5).join(', ')) || 'core industry tools'} delivering measurable business results.`,
      skills: parsedSkillChips.length > 0 ? parsedSkillChips : ['Communication', 'Problem Solving', 'Project Execution'],
      workExperience: workExperience
        .filter((w) => w.title || w.company || w.highlights)
        .map((w) => ({
          title: w.title || role.trim() || 'Specialist',
          company: w.company || 'Organization',
          duration: w.duration || experienceYears,
          bullets: w.highlights.split('\n').map((s) => s.trim()).filter(Boolean),
        })),
      projects: showProjects
        ? projects.filter((p) => p.name || p.highlights).map((p) => ({
            name: p.name || 'Key Project',
            tech: p.tech || '',
            bullets: p.highlights.split('\n').map((s) => s.trim()).filter(Boolean),
          }))
        : [],
      education: education
        .filter((e) => e.degree || e.institution)
        .map((e) => ({ degree: e.degree, institution: e.institution, year: e.year })),
      certifications: certifications.split(',').map((s) => s.trim()).filter(Boolean),
      atsScore: 90,
      improvementsApplied: ['Clean section hierarchy', 'Template typography & layout'],
      plainText: '',
    };
  };

  const filteredTemplates = RESUME_TEMPLATES.filter((t) => {
    if (templateCategory !== 'All' && t.category !== templateCategory) return false;
    if (templateSearch.trim()) {
      const q = templateSearch.trim().toLowerCase();
      return t.name.toLowerCase().includes(q) || t.category.toLowerCase().includes(q) || t.tag.toLowerCase().includes(q);
    }
    return true;
  });

  const handleDownloadTemplatePdf = (tpl: ResumeTemplateSpec = selectedTemplate) => {
    const draft = buildDraftFromForm();
    const { blob, filename } = generateTemplateResumePdfBlob(draft, tpl);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  const handleSelectUploadFile = (file: File) => {
    setErrorMsg('');
    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    if (!ALLOWED_EXTS.includes(ext)) {
      setErrorMsg('Please upload a PDF, Word file (.pdf, .doc, .docx) or resume image (.png, .jpg, .webp).');
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setErrorMsg('File size exceeds 10MB limit. Please upload a smaller file.');
      return;
    }

    setUploadFile(file);
    const reader = new FileReader();
    reader.onload = () => {
      setUploadBase64(typeof reader.result === 'string' ? reader.result : '');
    };
    reader.readAsDataURL(file);
  };

  const handleBuildFromDetails = async () => {
    setErrorMsg('');
    if (fullName.trim().length < 2 || role.trim().length < 2) {
      setErrorMsg('Please enter your Full Name and Target Role to build your resume.');
      return;
    }

    setBuilding(true);
    try {
      const res = await buildAtsResume({
        mode: 'details',
        formData: {
          fullName: fullName.trim(),
          role: role.trim(),
          email: email.trim(),
          phone: phone.trim(),
          location: location.trim(),
          experienceYears: experienceYears.trim(),
          linkedin: linkedin.trim(),
          portfolio: portfolio.trim(),
          summary: summary.trim(),
          skills: parsedSkillChips,
          workExperience,
          projects: showProjects ? projects : [],
          education,
          certifications,
        },
        job_description: jobDescription.trim(),
      });
      setBuiltResume(res.built_resume);
      setStep('preview');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not build resume. Please try again.');
    } finally {
      setBuilding(false);
    }
  };

  const handleRebuildFromUpload = async () => {
    setErrorMsg('');
    if (!uploadFile || !uploadBase64) {
      setErrorMsg('Please select or drop your existing PDF/Word resume first.');
      return;
    }

    setBuilding(true);
    try {
      const res = await buildAtsResume({
        mode: 'upload',
        resume_name: uploadFile.name,
        resume_base64: uploadBase64,
        job_description: jobDescription.trim(),
      });
      setBuiltResume(res.built_resume);
      setStep('preview');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not rebuild uploaded resume. Please try again.');
    } finally {
      setBuilding(false);
    }
  };

  const handleExtractIntoEditor = async () => {
    setErrorMsg('');
    if (!uploadFile || !uploadBase64) {
      setErrorMsg('Please upload a resume file first.');
      return;
    }

    setExtracting(true);
    try {
      let data: any = null;
      try {
        data = await autofillResumeFromFile({
          resume_name: uploadFile.name,
          resume_base64: uploadBase64,
        });
      } catch {
        data = null;
      }

      if (!data) {
        const b64Clean = uploadBase64.replace(/^data:[^;]+;base64,/, '');
        let decoded = '';
        try {
          decoded = atob(b64Clean);
        } catch {
          decoded = '';
        }
        data = parseAnyResumeUniversally(decoded, uploadFile.name, uploadBase64);
      }

      if (data.name && data.name !== 'Candidate Profile') setFullName(data.name);
      if (data.title) setRole(data.title);
      if (data.email) setEmail(data.email);
      if (data.mobile) setPhone(data.mobile);
      const loc = [data.city, data.state].filter(Boolean).join(', ');
      if (loc) setLocation(loc);
      if (data.experience) setExperienceYears(data.experience);
      if (data.about) setSummary(data.about);
      if (Array.isArray(data.skills) && data.skills.length > 0) {
        setSkillsText(data.skills.join(', '));
      }
      if (data.links?.linkedin) setLinkedin(data.links.linkedin);
      if (data.links?.github || data.links?.portfolio) {
        setPortfolio(data.links.github || data.links.portfolio);
      }
      setActiveMode('details');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not extract details from this file.');
    } finally {
      setExtracting(false);
    }
  };

  const handleEditBuiltResume = () => {
    if (!builtResume) {
      setStep('input');
      return;
    }
    setFullName(builtResume.fullName || '');
    setRole(builtResume.role || '');
    setEmail(builtResume.email || '');
    setPhone(builtResume.phone || '');
    setLocation(builtResume.location || '');
    setExperienceYears(builtResume.experienceYears || '1-3 yrs');
    setLinkedin(builtResume.linkedin || '');
    setPortfolio(builtResume.portfolio || '');
    setSummary(builtResume.summary || '');
    setSkillsText((builtResume.skills || []).join(', '));

    if (Array.isArray(builtResume.workExperience) && builtResume.workExperience.length > 0) {
      setWorkExperience(
        builtResume.workExperience.map((e) => ({
          title: e.title || '',
          company: e.company || '',
          duration: e.duration || '',
          highlights: (e.bullets || []).join('\n'),
        }))
      );
    }
    if (Array.isArray(builtResume.projects) && builtResume.projects.length > 0) {
      setShowProjects(true);
      setProjects(
        builtResume.projects.map((p) => ({
          name: p.name || '',
          tech: p.tech || '',
          highlights: (p.bullets || []).join('\n'),
        }))
      );
    }
    if (Array.isArray(builtResume.education) && builtResume.education.length > 0) {
      setEducation(
        builtResume.education.map((ed) => ({
          degree: ed.degree || '',
          institution: ed.institution || '',
          year: ed.year || '',
        }))
      );
    }
    if (Array.isArray(builtResume.certifications) && builtResume.certifications.length > 0) {
      setCertifications(builtResume.certifications.join(', '));
    }

    setActiveMode('details');
    setStep('input');
  };

  const handleDownloadPdf = () => {
    if (!builtResume) return;
    const { blob, filename } = generateAtsPdfBlob(builtResume);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  const handleAnalyzeBuilt = () => {
    if (!builtResume) return;
    const { file } = generateAtsPdfBlob(builtResume);
    onUseInAnalyzer(builtResume, file);
  };

  return (
    <div
      className="rbm-overlay"
      onClick={(e) => {
        if (e.target === e.currentTarget && !building && !extracting) onClose();
      }}
    >
      <div className="rbm-dialog" role="dialog" aria-modal="true" aria-label="ATS Resume Builder">
        <div className="rbm-header">
          <div>
            <div style={{ marginBottom: 6 }}>
              <LucoBrand size="sm" />
            </div>
            <h2 className="rbm-title">
              {step === 'preview' ? 'Your Ready-to-Send Resume' : 'Self-Made Resume Builder & 60+ Templates'}
            </h2>
            <p className="rbm-subtitle">
              Fill your details &amp; download in 60 unique resume design templates — or build a strict ATS-compliant PDF.
            </p>
          </div>
          <button
            type="button"
            className="rbm-close"
            onClick={onClose}
            disabled={building || extracting}
            aria-label="Close Resume Builder"
          >
            ×
          </button>
        </div>

        {step === 'input' && (
          <div className="rbm-tabs">
            <button
              type="button"
              className={`rbm-tab ${activeMode === 'details' ? 'active' : ''}`}
              onClick={() => {
                setErrorMsg('');
                setActiveMode('details');
              }}
            >
              <span>📝</span> 1. Fill Resume Details
            </button>
            <button
              type="button"
              className={`rbm-tab ${activeMode === 'templates' ? 'active' : ''}`}
              onClick={() => {
                setErrorMsg('');
                setActiveMode('templates');
              }}
            >
              <span>🎨</span> 2. 60 Unique Templates ({RESUME_TEMPLATES.length})
            </button>
            <button
              type="button"
              className={`rbm-tab ${activeMode === 'upload' ? 'active' : ''}`}
              onClick={() => {
                setErrorMsg('');
                setActiveMode('upload');
              }}
            >
              <span>📄</span> Upload &amp; Rebuild (PDF/Word/Image)
            </button>
          </div>
        )}

        <div className="rbm-body">
          {errorMsg && <div className="rbm-error">⚠️ {errorMsg}</div>}

          {step === 'input' && activeMode === 'details' && (
            <>
              {currentUser && (
                <div className="rbm-profile-banner">
                  <span className="rbm-profile-banner-text">
                    Logged in as <b>{currentUser.full_name || currentUser.name || currentUser.email}</b> — auto-fill from profile?
                  </span>
                  <button
                    type="button"
                    className="rbm-profile-fill-btn"
                    onClick={() => applyProfileToForm(currentUser)}
                  >
                    Auto-fill from LucoHire Profile
                  </button>
                </div>
              )}

              <div className="rbm-section">
                <div className="rbm-section-head">
                  <h4 className="rbm-section-title">Basic Details</h4>
                </div>
                <div className="rbm-grid-2">
                  <div className="rbm-field">
                    <label className="rbm-label">Full Name *</label>
                    <input
                      className="rbm-input"
                      placeholder="e.g. Rahul Sharma"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                    />
                  </div>
                  <div className="rbm-field">
                    <label className="rbm-label">Target Role *</label>
                    <input
                      className="rbm-input"
                      placeholder="e.g. Full-Stack Developer"
                      value={role}
                      onChange={(e) => setRole(e.target.value)}
                    />
                  </div>
                </div>

                <div className="rbm-grid-2">
                  <div className="rbm-field">
                    <label className="rbm-label">Email</label>
                    <input
                      className="rbm-input"
                      type="email"
                      placeholder="rahul@gmail.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                  </div>
                  <div className="rbm-field">
                    <label className="rbm-label">Mobile Number</label>
                    <input
                      className="rbm-input"
                      type="tel"
                      placeholder="10-digit number"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                    />
                  </div>
                </div>

                <div className="rbm-grid-2">
                  <div className="rbm-field">
                    <label className="rbm-label">City / Location</label>
                    <input
                      className="rbm-input"
                      placeholder="e.g. Bengaluru, Karnataka"
                      value={location}
                      onChange={(e) => setLocation(e.target.value)}
                    />
                  </div>
                  <div className="rbm-field">
                    <label className="rbm-label">Total Experience</label>
                    <select
                      className="rbm-select"
                      value={experienceYears}
                      onChange={(e) => setExperienceYears(e.target.value)}
                    >
                      <option value="Fresher (0-1 yr)">Fresher (0-1 yr)</option>
                      <option value="1-3 yrs">1-3 yrs</option>
                      <option value="3-5 yrs">3-5 yrs</option>
                      <option value="5-8 yrs">5-8 yrs</option>
                      <option value="8+ yrs">8+ yrs</option>
                    </select>
                  </div>
                </div>

                <div className="rbm-grid-2">
                  <div className="rbm-field">
                    <label className="rbm-label">LinkedIn URL (optional)</label>
                    <input
                      className="rbm-input"
                      placeholder="https://linkedin.com/in/..."
                      value={linkedin}
                      onChange={(e) => setLinkedin(e.target.value)}
                    />
                  </div>
                  <div className="rbm-field">
                    <label className="rbm-label">Portfolio / GitHub URL (optional)</label>
                    <input
                      className="rbm-input"
                      placeholder="https://github.com/..."
                      value={portfolio}
                      onChange={(e) => setPortfolio(e.target.value)}
                    />
                  </div>
                </div>
              </div>

              <div className="rbm-section">
                <div className="rbm-field">
                  <label className="rbm-label">Professional Summary (optional)</label>
                  <textarea
                    className="rbm-textarea"
                    placeholder="Leave blank to auto-generate a strong ATS summary from your role & skills..."
                    value={summary}
                    onChange={(e) => setSummary(e.target.value)}
                  />
                </div>

                <div className="rbm-field">
                  <label className="rbm-label">Skills (comma-separated)</label>
                  <input
                    className="rbm-input"
                    placeholder="e.g. React.js, Node.js, TypeScript, PostgreSQL, Docker"
                    value={skillsText}
                    onChange={(e) => setSkillsText(e.target.value)}
                  />
                  {parsedSkillChips.length > 0 && (
                    <div className="rbm-skill-chips">
                      {parsedSkillChips.map((s, idx) => (
                        <span key={idx} className="rbm-skill-chip">{s}</span>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="rbm-section">
                <div className="rbm-section-head">
                  <h4 className="rbm-section-title">Work Experience</h4>
                  <button
                    type="button"
                    className="rbm-add-btn"
                    onClick={() =>
                      setWorkExperience((prev) => [
                        ...prev,
                        { title: '', company: '', duration: '', highlights: '' },
                      ])
                    }
                  >
                    + Add Role
                  </button>
                </div>

                {workExperience.map((exp, idx) => (
                  <div key={idx} className="rbm-card">
                    {workExperience.length > 1 && (
                      <button
                        type="button"
                        className="rbm-card-remove"
                        onClick={() =>
                          setWorkExperience((prev) => prev.filter((_, i) => i !== idx))
                        }
                      >
                        Remove
                      </button>
                    )}
                    <div className="rbm-grid-2">
                      <div className="rbm-field">
                        <label className="rbm-label">Job Title</label>
                        <input
                          className="rbm-input"
                          placeholder="e.g. Software Engineer"
                          value={exp.title}
                          onChange={(e) =>
                            setWorkExperience((prev) =>
                              prev.map((row, i) =>
                                i === idx ? { ...row, title: e.target.value } : row
                              )
                            )
                          }
                        />
                      </div>
                      <div className="rbm-field">
                        <label className="rbm-label">Company</label>
                        <input
                          className="rbm-input"
                          placeholder="e.g. Acme Tech Pvt Ltd"
                          value={exp.company}
                          onChange={(e) =>
                            setWorkExperience((prev) =>
                              prev.map((row, i) =>
                                i === idx ? { ...row, company: e.target.value } : row
                              )
                            )
                          }
                        />
                      </div>
                    </div>
                    <div className="rbm-field">
                      <label className="rbm-label">Duration</label>
                      <input
                        className="rbm-input"
                        placeholder="e.g. Jan 2023 – Present"
                        value={exp.duration}
                        onChange={(e) =>
                          setWorkExperience((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, duration: e.target.value } : row
                            )
                          )
                        }
                      />
                    </div>
                    <div className="rbm-field" style={{ marginBottom: 0 }}>
                      <label className="rbm-label">Key Work / Achievements (one per line)</label>
                      <textarea
                        className="rbm-textarea"
                        placeholder="Built REST APIs serving 20k users&#10;Improved page load speed by 40%"
                        value={exp.highlights}
                        onChange={(e) =>
                          setWorkExperience((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, highlights: e.target.value } : row
                            )
                          )
                        }
                      />
                    </div>
                  </div>
                ))}
              </div>

              <div className="rbm-section">
                <div className="rbm-section-head">
                  <h4 className="rbm-section-title">Projects (Optional)</h4>
                  <button
                    type="button"
                    className="rbm-add-btn"
                    onClick={() => {
                      if (!showProjects) {
                        setShowProjects(true);
                      } else {
                        setProjects((prev) => [...prev, { name: '', tech: '', highlights: '' }]);
                      }
                    }}
                  >
                    + Add Project
                  </button>
                </div>

                {showProjects &&
                  projects.map((proj, idx) => (
                    <div key={idx} className="rbm-card">
                      <button
                        type="button"
                        className="rbm-card-remove"
                        onClick={() => {
                          if (projects.length <= 1) {
                            setShowProjects(false);
                            setProjects([{ name: '', tech: '', highlights: '' }]);
                          } else {
                            setProjects((prev) => prev.filter((_, i) => i !== idx));
                          }
                        }}
                      >
                        Remove
                      </button>
                      <div className="rbm-grid-2">
                        <div className="rbm-field">
                          <label className="rbm-label">Project Name</label>
                          <input
                            className="rbm-input"
                            placeholder="e.g. E-Commerce Checkout Engine"
                            value={proj.name}
                            onChange={(e) =>
                              setProjects((prev) =>
                                prev.map((row, i) =>
                                  i === idx ? { ...row, name: e.target.value } : row
                                )
                              )
                            }
                          />
                        </div>
                        <div className="rbm-field">
                          <label className="rbm-label">Tech / Tools Used</label>
                          <input
                            className="rbm-input"
                            placeholder="e.g. React, Node.js, PostgreSQL"
                            value={proj.tech}
                            onChange={(e) =>
                              setProjects((prev) =>
                                prev.map((row, i) =>
                                  i === idx ? { ...row, tech: e.target.value } : row
                                )
                              )
                            }
                          />
                        </div>
                      </div>
                      <div className="rbm-field" style={{ marginBottom: 0 }}>
                        <label className="rbm-label">Project Highlights</label>
                        <textarea
                          className="rbm-textarea"
                          placeholder="What you built and measurable result..."
                          value={proj.highlights}
                          onChange={(e) =>
                            setProjects((prev) =>
                              prev.map((row, i) =>
                                i === idx ? { ...row, highlights: e.target.value } : row
                              )
                            )
                          }
                        />
                      </div>
                    </div>
                  ))}
              </div>

              <div className="rbm-section">
                <div className="rbm-section-head">
                  <h4 className="rbm-section-title">Education</h4>
                  <button
                    type="button"
                    className="rbm-add-btn"
                    onClick={() =>
                      setEducation((prev) => [...prev, { degree: '', institution: '', year: '' }])
                    }
                  >
                    + Add Education
                  </button>
                </div>

                {education.map((edu, idx) => (
                  <div key={idx} className="rbm-card">
                    {education.length > 1 && (
                      <button
                        type="button"
                        className="rbm-card-remove"
                        onClick={() =>
                          setEducation((prev) => prev.filter((_, i) => i !== idx))
                        }
                      >
                        Remove
                      </button>
                    )}
                    <div className="rbm-grid-2">
                      <div className="rbm-field" style={{ marginBottom: 0 }}>
                        <label className="rbm-label">Degree / Qualification</label>
                        <input
                          className="rbm-input"
                          placeholder="e.g. B.Tech in Computer Science"
                          value={edu.degree}
                          onChange={(e) =>
                            setEducation((prev) =>
                              prev.map((row, i) =>
                                i === idx ? { ...row, degree: e.target.value } : row
                              )
                            )
                          }
                        />
                      </div>
                      <div className="rbm-field" style={{ marginBottom: 0 }}>
                        <label className="rbm-label">Institution &amp; Year</label>
                        <div style={{ display: 'flex', gap: 8 }}>
                          <input
                            className="rbm-input"
                            placeholder="College / University"
                            value={edu.institution}
                            onChange={(e) =>
                              setEducation((prev) =>
                                prev.map((row, i) =>
                                  i === idx ? { ...row, institution: e.target.value } : row
                                )
                              )
                            }
                          />
                          <input
                            className="rbm-input"
                            style={{ width: 92 }}
                            placeholder="2024"
                            value={edu.year}
                            onChange={(e) =>
                              setEducation((prev) =>
                                prev.map((row, i) =>
                                  i === idx ? { ...row, year: e.target.value } : row
                                )
                              )
                            }
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="rbm-grid-2">
                <div className="rbm-field">
                  <label className="rbm-label">Certifications (optional)</label>
                  <input
                    className="rbm-input"
                    placeholder="e.g. AWS Cloud Practitioner, Google UX"
                    value={certifications}
                    onChange={(e) => setCertifications(e.target.value)}
                  />
                </div>
                <div className="rbm-field">
                  <label className="rbm-label">Target Job Description (optional)</label>
                  <input
                    className="rbm-input"
                    placeholder="Paste role / key requirements to boost keyword match..."
                    value={jobDescription}
                    onChange={(e) => setJobDescription(e.target.value)}
                  />
                </div>
              </div>
            </>
          )}

          {step === 'input' && activeMode === 'upload' && (
            <>
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.doc,.docx,.png,.jpg,.jpeg,.webp"
                style={{ display: 'none' }}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleSelectUploadFile(f);
                }}
              />

              <div
                className={`rbm-dropzone ${isDragging ? 'drag' : ''}`}
                onClick={() => fileInputRef.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  const f = e.dataTransfer.files?.[0];
                  if (f) handleSelectUploadFile(f);
                }}
              >
                <div className="rbm-dz-icon">
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M12 16V4M12 4l-4 4M12 4l4 4" />
                    <path d="M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" />
                  </svg>
                </div>
                <p className="rbm-dz-title">Upload your old resume (or resume photo) to rebuild</p>
                <p className="rbm-dz-sub">Drag &amp; drop or click: PDF, Word, or Image (.pdf, .doc, .docx, .png, .jpg · up to 10MB)</p>
              </div>

              {uploadFile && (
                <div className="rbm-file-pill">
                  <div>
                    <div className="rbm-file-name">📄 {uploadFile.name}</div>
                    <div className="rbm-file-meta">
                      {uploadFile.size < 1024 * 1024
                        ? `${Math.max(1, Math.round(uploadFile.size / 1024))} KB`
                        : `${(uploadFile.size / (1024 * 1024)).toFixed(1)} MB`}{' '}
                      · Ready to rebuild
                    </div>
                  </div>
                  <button
                    type="button"
                    className="rbm-card-remove"
                    style={{ position: 'static' }}
                    onClick={() => {
                      setUploadFile(null);
                      setUploadBase64('');
                      if (fileInputRef.current) fileInputRef.current.value = '';
                    }}
                  >
                    Remove
                  </button>
                </div>
              )}

              <div className="rbm-field">
                <label className="rbm-label">Target Job Description (optional)</label>
                <textarea
                  className="rbm-textarea"
                  placeholder="Optional: Paste the job description you are targeting so we inject matching keywords into your rebuilt ATS resume..."
                  value={jobDescription}
                  onChange={(e) => setJobDescription(e.target.value)}
                />
                <p className="rbm-hint">
                  {SHOW_DETAILS_TAB
                    ? 'You can rebuild directly into a new ATS resume OR click "Extract into Editor First" to tweak every section before building.'
                    : 'Your uploaded resume will be cleaned, structured, and rebuilt into a 100% ATS-friendly PDF.'}
                </p>
              </div>
            </>
          )}

          {step === 'input' && activeMode === 'templates' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', justifyContent: 'space-between', background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: 12, padding: 12 }}>
                <div>
                  <div style={{ fontSize: 13.5, fontWeight: 800, color: '#0F172A' }}>
                    {RESUME_TEMPLATES.length} Unique Design Resume Templates Ready for {buildDraftFromForm().fullName}
                  </div>
                  <div style={{ fontSize: 12, color: '#475569' }}>
                    Active Design: <b style={{ color: selectedTemplate.primaryColor }}>{selectedTemplate.name}</b> ({selectedTemplate.tag}) — pick any design below &amp; download PDF instantly!
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleDownloadTemplatePdf(selectedTemplate)}
                  style={{
                    padding: '9px 14px',
                    borderRadius: 10,
                    border: 'none',
                    background: '#4A3AE0',
                    color: '#FFFFFF',
                    fontWeight: 700,
                    fontSize: 12.5,
                    cursor: 'pointer',
                  }}
                >
                  ⬇ Download Selected PDF
                </button>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                <input
                  type="text"
                  className="rbm-input"
                  style={{ flex: '1 1 200px', padding: '8px 12px' }}
                  placeholder="Search templates by name, layout or category (e.g. Oxford, Two-Column, Modern)..."
                  value={templateSearch}
                  onChange={(e) => setTemplateSearch(e.target.value)}
                />
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                <button
                  type="button"
                  onClick={() => setTemplateCategory('All')}
                  style={{
                    padding: '5px 11px',
                    borderRadius: 99,
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: 'pointer',
                    border: templateCategory === 'All' ? '1.5px solid #4A3AE0' : '1px solid #CBD5E1',
                    background: templateCategory === 'All' ? '#EEF2FF' : '#FFFFFF',
                    color: templateCategory === 'All' ? '#4A3AE0' : '#475569',
                  }}
                >
                  All ({RESUME_TEMPLATES.length})
                </button>
                {TEMPLATE_CATEGORIES.map((cat) => {
                  const active = templateCategory === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setTemplateCategory(cat)}
                      style={{
                        padding: '5px 11px',
                        borderRadius: 99,
                        fontSize: 12,
                        fontWeight: 700,
                        cursor: 'pointer',
                        border: active ? '1.5px solid #4A3AE0' : '1px solid #CBD5E1',
                        background: active ? '#EEF2FF' : '#FFFFFF',
                        color: active ? '#4A3AE0' : '#475569',
                      }}
                    >
                      {cat}
                    </button>
                  );
                })}
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(175px, 1fr))', gap: 12, maxHeight: 380, overflowY: 'auto', paddingRight: 4 }}>
                {filteredTemplates.map((tpl) => {
                  const isSel = selectedTemplate.id === tpl.id;
                  const draft = buildDraftFromForm();
                  return (
                    <div
                      key={tpl.id}
                      onClick={() => setSelectedTemplate(tpl)}
                      style={{
                        borderRadius: 12,
                        padding: 10,
                        border: isSel ? `2px solid ${tpl.primaryColor}` : '1px solid #CBD5E1',
                        background: isSel ? tpl.bgTint : '#FFFFFF',
                        cursor: 'pointer',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 8,
                      }}
                    >
                      {/* Mini Visual Layout Thumbnail */}
                      <div style={{ height: 92, borderRadius: 8, border: '1px solid #E2E8F0', background: '#FFFFFF', overflow: 'hidden', display: 'flex', flexDirection: tpl.layout.includes('sidebar') ? 'row' : 'column' }}>
                        {tpl.layout === 'sidebar-left' && (
                          <div style={{ width: '32%', background: tpl.primaryColor, padding: 6, display: 'flex', flexDirection: 'column', gap: 3 }}>
                            <div style={{ width: 16, height: 16, borderRadius: 99, background: 'rgba(255,255,255,0.35)' }} />
                            <div style={{ height: 3, width: '80%', background: 'rgba(255,255,255,0.7)', borderRadius: 2 }} />
                            <div style={{ height: 3, width: '60%', background: 'rgba(255,255,255,0.5)', borderRadius: 2 }} />
                          </div>
                        )}
                        {tpl.layout === 'banner-top' && (
                          <div style={{ background: tpl.primaryColor, padding: '6px 8px', color: '#fff', fontSize: 8.5, fontWeight: 800, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {draft.fullName}
                          </div>
                        )}
                        {tpl.layout === 'accent-stripe' && (
                          <div style={{ height: 6, background: `linear-gradient(90deg, ${tpl.primaryColor}, ${tpl.accentColor})` }} />
                        )}
                        <div style={{ flex: 1, padding: 7, display: 'flex', flexDirection: 'column', gap: 4 }}>
                          {tpl.layout !== 'banner-top' && (
                            <div style={{ fontSize: 9, fontWeight: 800, color: tpl.primaryColor, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                              {draft.fullName}
                            </div>
                          )}
                          <div style={{ fontSize: 7.5, color: '#64748B', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {draft.role}
                          </div>
                          <div style={{ height: 3, width: '90%', background: tpl.bgTint, borderLeft: `2px solid ${tpl.primaryColor}` }} />
                          <div style={{ height: 3, width: '75%', background: '#E2E8F0', borderRadius: 2 }} />
                          <div style={{ height: 3, width: '82%', background: '#E2E8F0', borderRadius: 2 }} />
                        </div>
                        {tpl.layout === 'sidebar-right' && (
                          <div style={{ width: '28%', background: tpl.bgTint, borderLeft: `2px solid ${tpl.primaryColor}`, padding: 5 }} />
                        )}
                      </div>

                      <div>
                        <div style={{ fontSize: 12.5, fontWeight: 800, color: '#0F172A' }}>{tpl.name}</div>
                        <div style={{ fontSize: 11, color: '#64748B' }}>{tpl.tag}</div>
                      </div>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedTemplate(tpl);
                          handleDownloadTemplatePdf(tpl);
                        }}
                        style={{
                          width: '100%',
                          padding: '6px 8px',
                          borderRadius: 8,
                          border: 'none',
                          background: isSel ? tpl.primaryColor : '#EEF2FF',
                          color: isSel ? '#FFFFFF' : '#4A3AE0',
                          fontSize: 11.5,
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        ⬇ Download PDF
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {step === 'preview' && builtResume && (
            <>
              <div className="rbm-opt-banner">
                <div className="rbm-opt-top">
                  <b style={{ fontSize: 13.5, color: '#14532d' }}>✓ ATS Optimization Summary</b>
                  <span className="rbm-score-badge">
                    {builtResume.atsScore}/100 · ATS Ready
                  </span>
                </div>
                <ul className="rbm-opt-list">
                  {(builtResume.improvementsApplied || []).map((imp, i) => (
                    <li key={i}>{imp}</li>
                  ))}
                </ul>
              </div>

              <div className="rbm-sheet">
                <h3 className="rbm-sheet-name">{builtResume.fullName}</h3>
                <p className="rbm-sheet-role">
                  {builtResume.role}
                  {builtResume.experienceYears ? ` · ${builtResume.experienceYears}` : ''}
                </p>
                <div className="rbm-sheet-contact">
                  {[
                    builtResume.email,
                    builtResume.phone,
                    builtResume.location,
                    builtResume.linkedin,
                    builtResume.portfolio,
                  ]
                    .filter(Boolean)
                    .join('  |  ') || 'Verified LucoHire Candidate Profile'}
                </div>

                {builtResume.summary && (
                  <div className="rbm-sheet-sec">
                    <h5>PROFESSIONAL SUMMARY</h5>
                    <p>{builtResume.summary}</p>
                  </div>
                )}

                {Array.isArray(builtResume.skills) && builtResume.skills.length > 0 && (
                  <div className="rbm-sheet-sec">
                    <h5>CORE SKILLS &amp; COMPETENCIES</h5>
                    <p>{builtResume.skills.join('  •  ')}</p>
                  </div>
                )}

                {Array.isArray(builtResume.workExperience) && builtResume.workExperience.length > 0 && (
                  <div className="rbm-sheet-sec">
                    <h5>PROFESSIONAL EXPERIENCE</h5>
                    {builtResume.workExperience.map((exp, idx) => (
                      <div key={idx}>
                        <div className="rbm-sheet-exp-head">
                          <span>{[exp.title, exp.company].filter(Boolean).join(' — ')}</span>
                          <span style={{ fontWeight: 500, color: '#6b7280' }}>{exp.duration}</span>
                        </div>
                        <ul className="rbm-sheet-bullets">
                          {(exp.bullets || []).map((b, bi) => (
                            <li key={bi}>{b}</li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                )}

                {Array.isArray(builtResume.projects) && builtResume.projects.length > 0 && (
                  <div className="rbm-sheet-sec">
                    <h5>KEY PROJECTS</h5>
                    {builtResume.projects.map((proj, idx) => (
                      <div key={idx}>
                        <div className="rbm-sheet-exp-head">
                          <span>{proj.tech ? `${proj.name} (${proj.tech})` : proj.name}</span>
                        </div>
                        <ul className="rbm-sheet-bullets">
                          {(proj.bullets || []).map((b, bi) => (
                            <li key={bi}>{b}</li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                )}

                {Array.isArray(builtResume.education) && builtResume.education.length > 0 && (
                  <div className="rbm-sheet-sec">
                    <h5>EDUCATION</h5>
                    <ul className="rbm-sheet-bullets" style={{ marginBottom: 0 }}>
                      {builtResume.education.map((ed, idx) => (
                        <li key={idx}>
                          {[ed.degree, ed.institution, ed.year].filter(Boolean).join(' — ')}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {Array.isArray(builtResume.certifications) && builtResume.certifications.length > 0 && (
                  <div className="rbm-sheet-sec" style={{ marginBottom: 0 }}>
                    <h5>CERTIFICATIONS</h5>
                    <ul className="rbm-sheet-bullets" style={{ marginBottom: 0 }}>
                      {builtResume.certifications.map((c, idx) => (
                        <li key={idx}>{c}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        <div className="rbm-footer">
          {step === 'input' && activeMode === 'details' && (
            <>
              <button type="button" className="rbm-btn-secondary" onClick={onClose} disabled={building}>
                Cancel
              </button>
              <button
                type="button"
                className="rbm-btn-secondary"
                onClick={() => setActiveMode('templates')}
              >
                🎨 Choose from {RESUME_TEMPLATES.length} Design Templates →
              </button>
              <button
                type="button"
                className="rbm-btn-primary"
                onClick={handleBuildFromDetails}
                disabled={building}
              >
                {building ? 'Building your ATS Resume...' : 'Build My ATS Resume'}
              </button>
            </>
          )}

          {step === 'input' && activeMode === 'templates' && (
            <>
              <button type="button" className="rbm-btn-secondary" onClick={() => setActiveMode('details')}>
                ← Edit Candidate Fields
              </button>
              <button
                type="button"
                className="rbm-btn-primary"
                onClick={() => handleDownloadTemplatePdf(selectedTemplate)}
              >
                ⬇ Download "{selectedTemplate.name}" PDF
              </button>
            </>
          )}

          {step === 'input' && activeMode === 'upload' && (
            <>
              <button
                type="button"
                className="rbm-btn-secondary"
                onClick={handleExtractIntoEditor}
                disabled={!uploadFile || !uploadBase64 || building || extracting}
              >
                {extracting ? 'Extracting with OCR...' : 'Extract into Editor First'}
              </button>
              <button
                type="button"
                className="rbm-btn-primary"
                onClick={handleRebuildFromUpload}
                disabled={!uploadFile || !uploadBase64 || building || extracting}
              >
                {building ? 'Rebuilding ATS Resume...' : 'Rebuild as ATS Resume'}
              </button>
            </>
          )}

          {step === 'preview' && (
            <>
              <button type="button" className="rbm-btn-secondary" onClick={handleEditBuiltResume}>
                ✏️ Edit Details
              </button>
              <button type="button" className="rbm-btn-secondary" onClick={() => { setStep('input'); setActiveMode('templates'); }}>
                🎨 60 Design Templates
              </button>
              <button type="button" className="rbm-btn-secondary" onClick={handleDownloadPdf}>
                ⬇️ Download Strict ATS PDF
              </button>
              <button type="button" className="rbm-btn-secondary" onClick={() => handleDownloadTemplatePdf(selectedTemplate)}>
                ⬇️ Download "{selectedTemplate.name}"
              </button>
              <button type="button" className="rbm-btn-primary" onClick={handleAnalyzeBuilt}>
                Analyze This Built Resume →
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
