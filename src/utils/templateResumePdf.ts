import { jsPDF } from 'jspdf';
import type { BuiltResumeData } from '../api';
import type { ResumeTemplateSpec } from '../data/resumeTemplates';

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

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const num = parseInt(full, 16);
  if (isNaN(num)) return [74, 58, 224];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

/**
 * Generates a styled PDF matching any of the 60 resume design templates.
 */
export function generateTemplateResumePdfBlob(
  resume: BuiltResumeData,
  template: ResumeTemplateSpec
): { blob: Blob; filename: string; file: File } {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const fontFamily = template.fontStyle === 'serif' ? 'times' : template.fontStyle === 'mono' ? 'courier' : 'helvetica';
  const primaryRgb = hexToRgb(template.primaryColor);
  const tintRgb = hexToRgb(template.bgTint);

  const isSidebarLeft = template.layout === 'sidebar-left';
  const isSidebarRight = template.layout === 'sidebar-right';
  const isBannerTop = template.layout === 'banner-top';
  const isAccentStripe = template.layout === 'accent-stripe';
  const isBoxedCards = template.layout === 'boxed-cards';

  const fullName = cleanPdfText(resume.fullName || 'Candidate Resume').toUpperCase();
  const roleLine = cleanPdfText(
    `${resume.role || 'Specialist'}${resume.experienceYears ? ` | ${resume.experienceYears}` : ''}`
  );
  const contactParts = [resume.email, resume.phone, resume.location, resume.linkedin, resume.portfolio]
    .map(cleanPdfText)
    .filter(Boolean);

  if (isSidebarLeft || isSidebarRight) {
    // TWO-COLUMN DESIGN LAYOUT
    const sideW = 64;
    const sideX = isSidebarLeft ? 0 : 210 - sideW;
    const mainX = isSidebarLeft ? sideW + 10 : 14;
    const mainW = 210 - sideW - 22;

    // Sidebar fill
    doc.setFillColor(primaryRgb[0], primaryRgb[1], primaryRgb[2]);
    doc.rect(sideX, 0, sideW, 297, 'F');

    let sy = 22;
    doc.setFont(fontFamily, 'bold');
    doc.setFontSize(14);
    doc.setTextColor(255, 255, 255);
    const nameLines: string[] = doc.splitTextToSize(fullName, sideW - 14);
    nameLines.forEach((l) => {
      doc.text(l, sideX + 7, sy);
      sy += 6;
    });
    doc.setFont(fontFamily, 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(225, 228, 255);
    const roleLines: string[] = doc.splitTextToSize(roleLine, sideW - 14);
    roleLines.forEach((l) => {
      doc.text(l, sideX + 7, sy);
      sy += 4.5;
    });

    sy += 6;
    doc.setFont(fontFamily, 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(255, 255, 255);
    doc.text('CONTACT', sideX + 7, sy);
    sy += 4.5;
    doc.setFont(fontFamily, 'normal');
    doc.setFontSize(8.5);
    contactParts.forEach((c) => {
      const cLines: string[] = doc.splitTextToSize(c, sideW - 14);
      cLines.forEach((cl) => {
        if (sy < 280) {
          doc.text(cl, sideX + 7, sy);
          sy += 4;
        }
      });
    });

    if (Array.isArray(resume.skills) && resume.skills.length > 0) {
      sy += 6;
      doc.setFont(fontFamily, 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(255, 255, 255);
      doc.text('SKILLS', sideX + 7, sy);
      sy += 5;
      doc.setFont(fontFamily, 'normal');
      doc.setFontSize(8.6);
      resume.skills.forEach((sk) => {
        const sLines: string[] = doc.splitTextToSize(`- ${cleanPdfText(sk)}`, sideW - 14);
        sLines.forEach((sl) => {
          if (sy < 280) {
            doc.text(sl, sideX + 7, sy);
            sy += 4.2;
          }
        });
      });
    }

    if (Array.isArray(resume.education) && resume.education.length > 0 && sy < 255) {
      sy += 6;
      doc.setFont(fontFamily, 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(255, 255, 255);
      doc.text('EDUCATION', sideX + 7, sy);
      sy += 5;
      doc.setFont(fontFamily, 'normal');
      doc.setFontSize(8.4);
      resume.education.forEach((ed) => {
        const edText = cleanPdfText([ed.degree, ed.institution, ed.year].filter(Boolean).join(' - '));
        const eLines: string[] = doc.splitTextToSize(edText, sideW - 14);
        eLines.forEach((el) => {
          if (sy < 284) {
            doc.text(el, sideX + 7, sy);
            sy += 4;
          }
        });
        sy += 2;
      });
    }

    // Main Right/Left Body
    let y = 22;
    const ensureMain = (need: number) => {
      if (y + need > 278) {
        doc.addPage();
        doc.setFillColor(primaryRgb[0], primaryRgb[1], primaryRgb[2]);
        doc.rect(sideX, 0, sideW, 297, 'F');
        y = 20;
      }
    };
    const mainHeading = (t: string) => {
      ensureMain(12);
      doc.setFont(fontFamily, 'bold');
      doc.setFontSize(10.8);
      doc.setTextColor(primaryRgb[0], primaryRgb[1], primaryRgb[2]);
      doc.text(t, mainX, y);
      y += 2;
      doc.setDrawColor(primaryRgb[0], primaryRgb[1], primaryRgb[2]);
      doc.setLineWidth(0.4);
      doc.line(mainX, y, mainX + mainW, y);
      y += 5;
    };
    const mainWrap = (txt: string, size: number, col: [number, number, number], st: 'normal' | 'bold' = 'normal', indent = 0) => {
      const cleaned = cleanPdfText(txt);
      if (!cleaned) return;
      doc.setFont(fontFamily, st);
      doc.setFontSize(size);
      doc.setTextColor(col[0], col[1], col[2]);
      const lines: string[] = doc.splitTextToSize(cleaned, mainW - indent);
      const lh = size * 0.43;
      lines.forEach((line) => {
        ensureMain(lh + 1.5);
        doc.text(line, mainX + indent, y);
        y += lh + 0.6;
      });
    };

    if (resume.summary?.trim()) {
      mainHeading('PROFILE SUMMARY');
      mainWrap(resume.summary, 9.4, [31, 41, 55]);
      y += 3;
    }

    if (Array.isArray(resume.workExperience) && resume.workExperience.length > 0) {
      mainHeading('WORK EXPERIENCE');
      resume.workExperience.forEach((exp) => {
        ensureMain(12);
        const head = cleanPdfText([exp.title, exp.company, exp.duration].filter(Boolean).join(' | '));
        mainWrap(head, 9.8, [17, 24, 39], 'bold');
        (exp.bullets || []).forEach((b) => mainWrap(`- ${b}`, 9.1, [55, 65, 81], 'normal', 2));
        y += 2;
      });
    }

    if (Array.isArray(resume.projects) && resume.projects.length > 0) {
      mainHeading('PROJECTS');
      resume.projects.forEach((p) => {
        ensureMain(10);
        mainWrap(cleanPdfText(p.tech ? `${p.name} (${p.tech})` : p.name), 9.6, [17, 24, 39], 'bold');
        (p.bullets || []).forEach((b) => mainWrap(`- ${b}`, 9.0, [55, 65, 81], 'normal', 2));
        y += 1.5;
      });
    }

    if (Array.isArray(resume.certifications) && resume.certifications.length > 0) {
      mainHeading('CERTIFICATIONS');
      resume.certifications.forEach((c) => mainWrap(`- ${c}`, 9.1, [31, 41, 55]));
    }
  } else {
    // SINGLE-COLUMN VARIANT DESIGNS (Banner, Accent Stripe, Split Header, Boxed, Editorial, Minimal, Classic)
    const marginX = isAccentStripe ? 22 : 16;
    const maxWidth = 210 - marginX - 16;
    let y = 20;

    if (isAccentStripe) {
      doc.setFillColor(primaryRgb[0], primaryRgb[1], primaryRgb[2]);
      doc.rect(0, 0, 8, 297, 'F');
    }

    if (isBannerTop) {
      doc.setFillColor(primaryRgb[0], primaryRgb[1], primaryRgb[2]);
      doc.rect(0, 0, 210, 42, 'F');
      doc.setFont(fontFamily, 'bold');
      doc.setFontSize(20);
      doc.setTextColor(255, 255, 255);
      doc.text(fullName, marginX, 17);
      doc.setFont(fontFamily, 'normal');
      doc.setFontSize(10.5);
      doc.setTextColor(229, 231, 255);
      doc.text(roleLine, marginX, 24);
      doc.setFontSize(8.8);
      if (contactParts.length) {
        const clines: string[] = doc.splitTextToSize(contactParts.join('  |  '), maxWidth);
        doc.text(clines.slice(0, 2), marginX, 31);
      }
      y = 52;
    } else {
      if (isBoxedCards) {
        doc.setFillColor(tintRgb[0], tintRgb[1], tintRgb[2]);
        doc.rect(marginX - 4, 10, maxWidth + 8, 28, 'F');
      }
      doc.setFont(fontFamily, 'bold');
      doc.setFontSize(19);
      doc.setTextColor(primaryRgb[0], primaryRgb[1], primaryRgb[2]);
      doc.text(fullName, marginX, y);
      y += 6.5;

      doc.setFont(fontFamily, 'bold');
      doc.setFontSize(10.5);
      doc.setTextColor(55, 65, 81);
      doc.text(roleLine, marginX, y);
      y += 5;

      if (contactParts.length > 0) {
        doc.setFont(fontFamily, 'normal');
        doc.setFontSize(8.8);
        doc.setTextColor(91, 97, 104);
        const clines: string[] = doc.splitTextToSize(contactParts.join('  |  '), maxWidth);
        clines.forEach((cl) => {
          doc.text(cl, marginX, y);
          y += 4.2;
        });
      }
      doc.setDrawColor(primaryRgb[0], primaryRgb[1], primaryRgb[2]);
      doc.setLineWidth(0.7);
      doc.line(marginX, y + 1, marginX + maxWidth, y + 1);
      y += 7;
    }

    const ensureSpace = (needed: number) => {
      if (y + needed > 278) {
        doc.addPage();
        if (isAccentStripe) {
          doc.setFillColor(primaryRgb[0], primaryRgb[1], primaryRgb[2]);
          doc.rect(0, 0, 8, 297, 'F');
        }
        y = 20;
      }
    };

    const addHeading = (title: string) => {
      ensureSpace(13);
      y += 2;
      if (isBoxedCards) {
        doc.setFillColor(tintRgb[0], tintRgb[1], tintRgb[2]);
        doc.rect(marginX - 2, y - 4.2, maxWidth + 4, 6.5, 'F');
      }
      doc.setFont(fontFamily, 'bold');
      doc.setFontSize(10.8);
      doc.setTextColor(primaryRgb[0], primaryRgb[1], primaryRgb[2]);
      doc.text(title, marginX, y);
      y += 2;
      if (!isBoxedCards) {
        doc.setDrawColor(215, 218, 226);
        doc.setLineWidth(0.35);
        doc.line(marginX, y, marginX + maxWidth, y);
      }
      y += 4.5;
    };

    const addLines = (txt: string, fs: number, col: [number, number, number], st: 'normal' | 'bold' = 'normal', indent = 0) => {
      const cleaned = cleanPdfText(txt);
      if (!cleaned) return;
      doc.setFont(fontFamily, st);
      doc.setFontSize(fs);
      doc.setTextColor(col[0], col[1], col[2]);
      const lines: string[] = doc.splitTextToSize(cleaned, maxWidth - indent);
      const lh = fs * 0.43;
      lines.forEach((l) => {
        ensureSpace(lh + 1.5);
        doc.text(l, marginX + indent, y);
        y += lh + 0.6;
      });
    };

    if (resume.summary?.trim()) {
      addHeading('PROFESSIONAL SUMMARY');
      addLines(resume.summary, 9.7, [31, 41, 55]);
      y += 2;
    }

    if (Array.isArray(resume.skills) && resume.skills.length > 0) {
      addHeading('SKILLS & CORE COMPETENCIES');
      addLines(resume.skills.map(cleanPdfText).filter(Boolean).join('  |  '), 9.5, [31, 41, 55]);
      y += 2;
    }

    if (Array.isArray(resume.workExperience) && resume.workExperience.length > 0) {
      addHeading('WORK EXPERIENCE');
      resume.workExperience.forEach((exp) => {
        ensureSpace(13);
        const head = cleanPdfText([exp.title, exp.company].filter(Boolean).join(' - '));
        const dur = cleanPdfText(exp.duration);
        doc.setFont(fontFamily, 'bold');
        doc.setFontSize(10);
        doc.setTextColor(17, 24, 39);
        if (dur) {
          const dw = doc.getTextWidth(dur);
          const tLines: string[] = doc.splitTextToSize(head, maxWidth - dw - 6);
          doc.text(tLines[0] || '', marginX, y);
          doc.setFont(fontFamily, 'normal');
          doc.setFontSize(9);
          doc.setTextColor(91, 97, 104);
          doc.text(dur, marginX + maxWidth - dw, y);
          y += 4.6;
          tLines.slice(1).forEach((el) => {
            doc.setFont(fontFamily, 'bold');
            doc.setFontSize(10);
            doc.setTextColor(17, 24, 39);
            doc.text(el, marginX, y);
            y += 4.6;
          });
        } else {
          addLines(head, 10, [17, 24, 39], 'bold');
        }
        (exp.bullets || []).forEach((b) => addLines(`- ${b}`, 9.3, [55, 65, 81], 'normal', 2.5));
        y += 2;
      });
    }

    if (Array.isArray(resume.projects) && resume.projects.length > 0) {
      addHeading('KEY PROJECTS');
      resume.projects.forEach((proj) => {
        ensureSpace(11);
        addLines(cleanPdfText(proj.tech ? `${proj.name} (${proj.tech})` : proj.name), 9.7, [17, 24, 39], 'bold');
        (proj.bullets || []).forEach((b) => addLines(`- ${b}`, 9.2, [55, 65, 81], 'normal', 2.5));
        y += 1.5;
      });
    }

    if (Array.isArray(resume.education) && resume.education.length > 0) {
      addHeading('EDUCATION');
      resume.education.forEach((ed) => {
        const eduText = [ed.degree, ed.institution, ed.year].map(cleanPdfText).filter(Boolean).join(' - ');
        if (eduText) addLines(`- ${eduText}`, 9.5, [31, 41, 55]);
      });
      y += 1.5;
    }

    if (Array.isArray(resume.certifications) && resume.certifications.length > 0) {
      addHeading('CERTIFICATIONS');
      resume.certifications.forEach((c) => addLines(`- ${c}`, 9.4, [31, 41, 55]));
    }
  }

  const slugName = cleanPdfText(resume.fullName || 'Candidate').replace(/[^a-zA-Z0-9]+/g, '_') || 'Candidate';
  const tplSlug = template.name.replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  const filename = `${slugName}_${tplSlug}_Resume.pdf`;
  const blob = doc.output('blob');
  const file = new File([blob], filename, { type: 'application/pdf' });
  return { blob, filename, file };
}
