import { jsPDF } from 'jspdf';
import type { BuiltResumeData } from '../api';

/**
 * Sanitizes Unicode typography (smart quotes, dashes, arrows, non-Latin glyphs)
 * so standard jsPDF Helvetica renders clean ASCII without garbled characters.
 */
function cleanPdfText(str: string | undefined | null): string {
  return String(str || '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2022/g, '-')
    .replace(/\u2192/g, '->')
    .replace(/\u20B9/g, 'Rs. ')
    .replace(/\u00B7/g, ' | ')
    .replace(/[^\x20-\x7E\n]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Converts an analyzed resume object + optional user record into a clean ATS-compliant BuiltResumeData structure.
 */
export function buildStructuredAtsDataFromAnalysis(
  analysis: any,
  fallbackUser?: any,
  fallbackFileName?: string
): BuiltResumeData {
  const cand = analysis?.candidate || {};
  const rawName =
    cand.name ||
    fallbackUser?.full_name ||
    fallbackUser?.name ||
    (fallbackFileName ? fallbackFileName.replace(/\.[^/.]+$/, '').replace(/[-_]+/g, ' ') : 'Candidate');
  const role = cand.role || fallbackUser?.title || 'Professional Specialist';
  const expYears = cand.experience_years || fallbackUser?.profile?.experience || '3+ yrs';
  const skills: string[] = Array.isArray(cand.skills) && cand.skills.length > 0
    ? cand.skills
    : ['Project Delivery', 'Problem Solving', 'Stakeholder Communication', 'Process Optimization'];

  const fixes = Array.isArray(analysis?.fixes) ? analysis.fixes : [];
  const summary =
    analysis?.score?.edge_desc ||
    `Results-driven ${role} with ${expYears} of hands-on experience across ${skills.slice(0, 5).join(', ')}. Proven track record of delivering measurable impact and ATS-aligned outcomes.`;

  const workBullets = fixes.length > 0
    ? fixes.map((f: any) => f.after || f.before).filter(Boolean)
    : [
        `Delivered scalable ${role} solutions leveraging ${skills.slice(0, 3).join(', ')}.`,
        'Streamlined execution workflows and cross-functional collaboration to meet production SLAs.',
      ];

  const location = [fallbackUser?.city, fallbackUser?.state].filter(Boolean).join(', ') || 'India';
  const email = fallbackUser?.email || '';
  const phone = fallbackUser?.mobile || '';

  return {
    fullName: String(rawName),
    role: String(role),
    email: String(email),
    phone: String(phone),
    location,
    linkedin: fallbackUser?.profile?.links?.linkedin || '',
    portfolio: fallbackUser?.profile?.links?.portfolio || fallbackUser?.profile?.links?.github || '',
    experienceYears: String(expYears),
    summary,
    skills,
    workExperience: [
      {
        title: String(role),
        company: fallbackUser?.profile?.company || 'Verified Experience',
        duration: String(expYears),
        bullets: workBullets,
      },
    ],
    projects: [],
    education: [
      {
        degree: fallbackUser?.profile?.education || 'Bachelors / Relevant Technical Qualification',
        institution: '',
        year: '',
      },
    ],
    certifications: [],
    atsScore: Math.max(88, Math.min(96, Number(analysis?.score?.overall) || 90)),
    improvementsApplied: ['Strict single-column ATS structure', 'Standardized headings & sanitized bullets'],
    plainText: analysis?.built_resume_text || '',
  };
}

/**
 * Generates a single-column, multi-page-safe, crisp ATS-parsable PDF from BuiltResumeData.
 */
export function generateAtsPdfBlob(resume: BuiltResumeData): {
  blob: Blob;
  filename: string;
  file: File;
} {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const marginX = 18;
  const maxWidth = 174;
  const pageBottom = 278;
  let y = 20;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > pageBottom) {
      doc.addPage();
      y = 20;
    }
  };

  const addSectionHeading = (title: string) => {
    ensureSpace(14);
    y += 3;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(76, 47, 217); // #4c2fd9 brand accent
    doc.text(title, marginX, y);
    y += 2;
    doc.setDrawColor(210, 208, 224);
    doc.setLineWidth(0.35);
    doc.line(marginX, y, marginX + maxWidth, y);
    y += 5;
  };

  const addWrappedLines = (
    text: string,
    fontSize: number,
    color: [number, number, number],
    fontStyle: 'normal' | 'bold' = 'normal',
    indent = 0
  ) => {
    const cleaned = cleanPdfText(text);
    if (!cleaned) return;
    doc.setFont('helvetica', fontStyle);
    doc.setFontSize(fontSize);
    doc.setTextColor(color[0], color[1], color[2]);
    const lines: string[] = doc.splitTextToSize(cleaned, maxWidth - indent);
    const lineHeight = fontSize * 0.43;
    lines.forEach((line) => {
      ensureSpace(lineHeight + 1.5);
      doc.text(line, marginX + indent, y);
      y += lineHeight + 0.6;
    });
  };

  // Header
  const fullName = cleanPdfText(resume.fullName || 'Candidate Resume').toUpperCase();
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(19);
  doc.setTextColor(27, 31, 35);
  doc.text(fullName, marginX, y);
  y += 6.5;

  const roleLine = cleanPdfText(
    `${resume.role || 'Specialist'}${resume.experienceYears ? ` | ${resume.experienceYears}` : ''}`
  );
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(76, 47, 217);
  doc.text(roleLine, marginX, y);
  y += 5;

  const contactParts = [resume.email, resume.phone, resume.location, resume.linkedin, resume.portfolio]
    .map(cleanPdfText)
    .filter(Boolean);
  if (contactParts.length > 0) {
    addWrappedLines(contactParts.join('  |  '), 9, [91, 97, 104], 'normal', 0);
  }
  doc.setDrawColor(27, 31, 35);
  doc.setLineWidth(0.5);
  doc.line(marginX, y + 1, marginX + maxWidth, y + 1);
  y += 5;

  // 1. Professional Summary
  if (resume.summary?.trim()) {
    addSectionHeading('PROFESSIONAL SUMMARY');
    addWrappedLines(resume.summary, 9.8, [31, 41, 55], 'normal', 0);
    y += 1.5;
  }

  // 2. Core Skills
  if (Array.isArray(resume.skills) && resume.skills.length > 0) {
    addSectionHeading('CORE SKILLS & COMPETENCIES');
    addWrappedLines(resume.skills.map(cleanPdfText).filter(Boolean).join('  |  '), 9.6, [31, 41, 55], 'normal', 0);
    y += 1.5;
  }

  // 3. Work Experience
  if (Array.isArray(resume.workExperience) && resume.workExperience.length > 0) {
    addSectionHeading('PROFESSIONAL EXPERIENCE');
    resume.workExperience.forEach((exp) => {
      ensureSpace(14);
      const titleCompany = cleanPdfText([exp.title, exp.company].filter(Boolean).join(' - '));
      const duration = cleanPdfText(exp.duration);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(27, 31, 35);
      if (duration) {
        const durWidth = doc.getTextWidth(duration);
        const titleLines: string[] = doc.splitTextToSize(titleCompany, maxWidth - durWidth - 6);
        doc.text(titleLines[0] || '', marginX, y);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9);
        doc.setTextColor(91, 97, 104);
        doc.text(duration, marginX + maxWidth - durWidth, y);
        y += 4.6;
        titleLines.slice(1).forEach((extraLine) => {
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(10);
          doc.setTextColor(27, 31, 35);
          doc.text(extraLine, marginX, y);
          y += 4.6;
        });
      } else {
        addWrappedLines(titleCompany, 10, [27, 31, 35], 'bold', 0);
      }

      (exp.bullets || []).forEach((b) => {
        const cleaned = cleanPdfText(b);
        if (!cleaned) return;
        addWrappedLines(`- ${cleaned}`, 9.4, [55, 65, 81], 'normal', 2.5);
      });
      y += 2;
    });
  }

  // 4. Key Projects
  if (Array.isArray(resume.projects) && resume.projects.length > 0) {
    addSectionHeading('KEY PROJECTS');
    resume.projects.forEach((proj) => {
      ensureSpace(12);
      const projTitle = cleanPdfText(proj.tech ? `${proj.name} (${proj.tech})` : proj.name);
      addWrappedLines(projTitle, 9.8, [27, 31, 35], 'bold', 0);
      (proj.bullets || []).forEach((b) => {
        const cleaned = cleanPdfText(b);
        if (!cleaned) return;
        addWrappedLines(`- ${cleaned}`, 9.3, [55, 65, 81], 'normal', 2.5);
      });
      y += 1.5;
    });
  }

  // 5. Education
  if (Array.isArray(resume.education) && resume.education.length > 0) {
    addSectionHeading('EDUCATION');
    resume.education.forEach((ed) => {
      const eduText = [ed.degree, ed.institution, ed.year].map(cleanPdfText).filter(Boolean).join(' - ');
      if (eduText) {
        addWrappedLines(`- ${eduText}`, 9.6, [31, 41, 55], 'normal', 0);
      }
    });
    y += 1.5;
  }

  // 6. Certifications
  if (Array.isArray(resume.certifications) && resume.certifications.length > 0) {
    addSectionHeading('CERTIFICATIONS');
    resume.certifications.forEach((c) => {
      const cleaned = cleanPdfText(c);
      if (cleaned) addWrappedLines(`- ${cleaned}`, 9.5, [31, 41, 55], 'normal', 0);
    });
  }

  const safeSlug = cleanPdfText(resume.fullName || 'Candidate')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'Candidate';
  const filename = `${safeSlug}_ATS_Resume.pdf`;
  const blob = doc.output('blob');
  const file = new File([blob], filename, { type: 'application/pdf' });

  return { blob, filename, file };
}
