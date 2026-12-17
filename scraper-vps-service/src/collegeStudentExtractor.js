import crypto from 'crypto';
import * as cheerio from 'cheerio';
import { compliantFetch } from './compliance.js';
import { queryOne, execute, setSetting } from './db.js';
import { cleanText, normalizeDomain } from './normalizers.js';

const EMAIL_RE = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/;
const PHONE_RE = /(?:\+?\d{1,3}[\s-]?)?(?:[6-9]\d{9}|\d{3,5}[\s-]?\d{5,8})/;
const COURSE_RE = /\b(B\.?\s?Tech|M\.?\s?Tech|B\.?\s?E\.?|M\.?\s?E\.?|MBA|MCA|BCA|BBA|B\.?\s?Sc|M\.?\s?Sc|B\.?\s?Com|M\.?\s?Com|Ph\.?\s?D|Diploma|PGDM|CSE|ECE|EEE|IT|ME|CE|AI\s*&?\s*DS|Data\s+Science|Computer\s+Science|Information\s+Technology|Mechanical|Electrical|Civil|Electronics)\b/i;
const BATCH_RE = /\b(?:201[5-9]|202\d|2030)(?:\s*[-–/]\s*(?:20)?[23]\d)?\b/;

const STUDENT_CONTEXT_RE = /\b(student|students|scholar|scholars|alumni|placement|placed|graduate|graduating|undergraduate|postgraduate|trainee|intern|batch|roll|enrol|merit|hostel|fellow)\b/i;

const NOISE_NAME_RE = /^(?:home|about|about us|contact|contact us|admission|admissions|faculty|faculties|staff|principal|director|dean|vice\s+chancellor|chancellor|chairman|trustee|registrar|professor|asst\.?\s*prof|associate\s*prof|dr\.|hod|head\s+of\s+department|notice|notices|circular|download|view\s+more|read\s+more|click\s+here|apply|apply\s+now|login|sign\s+in|register|placement\s+cell|training\s*&?\s*placement|copyright|all\s+rights\s+reserved|s\.?\s*no\.?|sr\.?\s*no\.?|name|student\s+name|candidate\s+name|department|course|batch|email|phone|mobile|menu|navigation|search|more|details|profile|linkedin)$/i;

const TITLE_FACULTY_PREFIX_RE = /^(?:prof\.?|dr\.?|mr\.?\s+prof|shri|smt|hon['’]ble|col\.?|brig\.?)\b/i;

const LINK_DISCOVERY_KEYWORDS = [
  'student',
  'students',
  'placed',
  'placement',
  'alumni',
  'directory',
  'scholar',
  'scholars',
  'batch',
  'roll',
  'merit',
  'passout',
  'graduate',
  'interns',
  'fellow',
  'roster',
];

const LINK_REJECT_KEYWORDS = [
  'login',
  'signin',
  'sign-in',
  'signup',
  'register',
  'erp',
  'portal',
  'admin',
  'wp-admin',
  'wp-login',
  'forgot',
  'password',
  'mailto:',
  'tel:',
  'javascript:',
];

const BINARY_EXT_RE = /\.(pdf|docx?|xlsx?|csv|zip|rar|7z|png|jpe?g|gif|webp|svg|ico|mp4|mp3)(?:$|[?#])/i;

function isValidStudentName(rawName) {
  const name = cleanText(rawName, 100).replace(/^[\d.\s)-]+/, '').trim();
  if (!name || name.length < 2 || name.length > 65) return '';
  if (/^\d+$/.test(name)) return '';
  if (EMAIL_RE.test(name) || /^https?:\/\//i.test(name)) return '';
  if (NOISE_NAME_RE.test(name) || TITLE_FACULTY_PREFIX_RE.test(name)) return '';
  if (/\b(professor|lecturer|assistant\s+prof|associate\s+prof|head\s+of\s+dept|placement\s+officer|tpo)\b/i.test(name)) {
    return '';
  }
  const words = name.split(/\s+/).filter(Boolean);
  if (words.length > 6) return '';
  if (!/[a-zA-Z]{2,}/.test(name)) return '';
  return name;
}

function resolveAbsoluteUrl(href, baseUrl) {
  if (!href) return '';
  const s = String(href).trim();
  if (!s || /^(#|javascript:|mailto:|tel:)/i.test(s)) return '';
  try {
    const abs = new URL(s, baseUrl).toString();
    return /^https?:\/\//i.test(abs) ? abs : '';
  } catch {
    return '';
  }
}

function buildDedupHash(collegeDomain, studentName, rollOrId, email) {
  const normRoll = cleanText(rollOrId || '', 80).toLowerCase().replace(/[^a-z0-9]+/g, '');
  if (normRoll) {
    // Strictly block same College + same Roll No even if name casing or whitespace varies
    return crypto.createHash('sha256').update(`${collegeDomain || 'college'}|roll:${normRoll}`).digest('hex');
  }
  const normName = cleanText(studentName, 120).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const normEmail = cleanText(email || '', 120).toLowerCase().trim();
  const key = `${collegeDomain || 'college'}|name:${normName}|${normEmail}`;
  return crypto.createHash('sha256').update(key).digest('hex');
}

function extractEmailAndPhone($el, rawText) {
  let email = '';
  const mailHref = $el.find('a[href^="mailto:"]').first().attr('href') || '';
  if (mailHref) {
    email = cleanText(mailHref.replace(/^mailto:/i, '').split('?')[0], 160);
  }
  if (!email) {
    const m = rawText.match(EMAIL_RE);
    if (m) email = cleanText(m[0], 160);
  }

  let phone = '';
  const telHref = $el.find('a[href^="tel:"]').first().attr('href') || '';
  if (telHref) {
    phone = cleanText(telHref.replace(/^tel:/i, ''), 60);
  }
  if (!phone) {
    const m = rawText.match(PHONE_RE);
    if (m) {
      const candidate = cleanText(m[0], 60);
      // Avoid mistaking plain year ranges like 2020-2024 for a phone number
      const digits = candidate.replace(/\D/g, '');
      if (digits.length >= 10 && digits.length <= 14) {
        phone = candidate;
      }
    }
  }

  return { email, phone };
}

function extractProfileUrl($el, baseUrl) {
  let fallback = '';
  $el.find('a[href]').each((_idx, a) => {
    const href = String($el.find(a).length ? a.attribs?.href || '' : a.attribs?.href || '').trim();
    const abs = resolveAbsoluteUrl(href, baseUrl);
    if (!abs) return;
    if (/linkedin\.com|github\.com|behance\.net|dribbble\.com|kaggle\.com|portfolio/i.test(abs)) {
      if (!fallback || /linkedin\.com/i.test(abs)) fallback = abs;
    } else if (!fallback && /student|profile|alumni|scholar/i.test(abs)) {
      fallback = abs;
    }
  });
  return fallback;
}

export function inferBatchYear(rawBatch, rollOrId = '', _courseBranch = '', email = '', contextText = '') {
  const direct = cleanText(rawBatch || '', 40);
  if (direct && BATCH_RE.test(direct)) {
    return direct;
  }

  const ctx = cleanText(contextText || '', 200);
  if (ctx) {
    const ctxMatch = ctx.match(BATCH_RE);
    if (ctxMatch) return ctxMatch[0];
  }

  const emailLocal = String(email || '').split('@')[0]?.trim() || '';
  const candidateId = cleanText(rollOrId || emailLocal, 60).replace(/\s+/g, '');

  let startYear = null;
  if (candidateId) {
    let m = candidateId.match(/^[A-Z]{2,5}(1[5-9]|2[0-9]|30)[A-Z]{1,3}\d{2,5}$/i);
    if (m) {
      startYear = 2000 + Number(m[1]);
    } else if ((m = candidateId.match(/^(201[5-9]|202[0-9]|2030)[A-Z0-9/-]{2,14}$/i))) {
      startYear = Number(m[1]);
    } else if (
      (m = candidateId.match(/^(1[5-9]|2[0-9]|30)(?:CSE|ECE|EEE|IT|ME|CE|CS|EC|EE|BT|MT|MS|MCA|MBA|BCA|BBA)[A-Z0-9]{2,8}$/i))
    ) {
      startYear = 2000 + Number(m[1]);
    } else if ((m = candidateId.match(/^(1[5-9]|2[0-9])\d{8,12}$/))) {
      startYear = 2000 + Number(m[1]);
    }
  }

  if (!startYear || startYear < 2015 || startYear > 2030) {
    return '';
  }

  // Strictly return ONLY the exact 4-digit year present on the site/ID (no estimated graduation end-year)
  return `${startYear}`;
}

function normalizeStudentRecord(raw, pageUrl, collegeName) {
  const studentName = isValidStudentName(raw.student_name);
  if (!studentName) return null;

  const collegeDomain = normalizeDomain(pageUrl);
  const courseBranch = cleanText(raw.course_branch || '', 160);
  const rollOrId = cleanText(raw.roll_or_id || '', 80);
  const email = cleanText(raw.email || '', 160);
  const batchYear = inferBatchYear(raw.batch_year, rollOrId, courseBranch, email, raw.context_text || '');
  const phone = cleanText(raw.phone || '', 60);
  const profileUrl = cleanText(raw.profile_url || '', 300);
  const skillsOrNotes = cleanText(raw.skills_or_notes || '', 240);

  return {
    college_name: cleanText(collegeName, 180) || collegeDomain || 'College Directory',
    student_name: studentName,
    course_branch: courseBranch,
    batch_year: batchYear,
    roll_or_id: rollOrId,
    email,
    phone,
    profile_url: profileUrl,
    skills_or_notes: skillsOrNotes,
    source_page_url: pageUrl,
    dedup_hash: buildDedupHash(collegeDomain, studentName, rollOrId, email),
  };
}

function extractJsonLdStudents($, pageUrl, collegeName) {
  const out = [];
  const pageTitleAndHeadings = cleanText(`${$('title').text()} ${$('h1, h2').text()}`, 400);
  const pageHasStudentSignal = STUDENT_CONTEXT_RE.test(pageTitleAndHeadings);

  $('script[type="application/ld+json"]').each((_idx, el) => {
    const raw = $(el).html();
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw);
      const nodes = Array.isArray(parsed) ? parsed : parsed['@graph'] ? parsed['@graph'] : [parsed];
      for (const node of nodes) {
        if (!node || typeof node !== 'object') continue;
        const types = Array.isArray(node['@type']) ? node['@type'] : [node['@type']];
        if (!types.some((t) => String(t || '').toLowerCase() === 'person')) continue;

        const roleText = cleanText(
          `${node.jobTitle || ''} ${node.description || ''} ${node.alumniOf?.name || ''} ${node.affiliation?.name || ''}`,
          240
        );
        if (!pageHasStudentSignal && !STUDENT_CONTEXT_RE.test(roleText)) continue;

        const batchMatch = roleText.match(BATCH_RE);
        const courseMatch = roleText.match(COURSE_RE);
        const rec = normalizeStudentRecord(
          {
            student_name: node.name || '',
            course_branch: courseMatch ? courseMatch[0] : '',
            batch_year: batchMatch ? batchMatch[0] : '',
            email: node.email || '',
            phone: node.telephone || '',
            profile_url: node.sameAs || node.url || '',
            skills_or_notes: roleText,
          },
          pageUrl,
          collegeName
        );
        if (rec) out.push(rec);
      }
    } catch {}
  });

  return out;
}

function mapTableColumnRole(headerText) {
  const h = cleanText(headerText, 80).toLowerCase();
  if (!h) return '';
  if (/(student|candidate|scholar|alumni)\s*name|^name$/i.test(h) || (h.includes('name') && !h.includes('college') && !h.includes('company') && !h.includes('course') && !h.includes('dept'))) {
    return 'name';
  }
  if (/roll|enrol|reg(?:istration)?|usn|prn|htno|hall\s*ticket|student\s*id|\bid\b/i.test(h)) return 'roll';
  if (/branch|dept|department|course|program|degree|stream|discipline|specialization/i.test(h)) return 'course';
  if (/batch|year|passout|passing|sem(?:ester)?/i.test(h)) return 'batch';
  if (/e-?mail|mail/i.test(h)) return 'email';
  if (/phone|mobile|contact|tel|whatsapp/i.test(h)) return 'phone';
  if (/linkedin|profile|portfolio|github|resume|link/i.test(h)) return 'profile';
  if (/company|placed|employer|package|ctc|skill|cgpa|remark|achievement|status|role|designation/i.test(h)) return 'notes';
  return '';
}

function extractTableStudents($, pageUrl, collegeName) {
  const out = [];

  $('table').each((_tIdx, table) => {
    const $table = $(table);
    const allRows = $table.find('tr').toArray();
    if (allRows.length < 2) return;

    // Detect header row (prefer thead tr, else first tr with th or student header match)
    let headerRowEl = $table.find('thead tr').first().get(0) || allRows[0];
    const headerCells = $(headerRowEl).find('th, td').toArray();
    const colRoles = headerCells.map((cell) => mapTableColumnRole($(cell).text()));

    const nameIdx = colRoles.indexOf('name');
    const hasStudentColumn =
      nameIdx >= 0 &&
      colRoles.some((r) => r === 'roll' || r === 'course' || r === 'batch' || r === 'email' || r === 'notes');
    if (!hasStudentColumn) return;

    const captionText = cleanText($table.find('caption').first().text(), 140);
    const prevHeadingText = cleanText($table.prevAll('h1, h2, h3, h4').first().text(), 140);
    const tableContextText = `${captionText} ${prevHeadingText}`.trim();

    const startRowIdx = allRows.indexOf(headerRowEl) + 1;
    for (let r = startRowIdx; r < allRows.length; r++) {
      const $tr = $(allRows[r]);
      const cells = $tr.find('td, th').toArray();
      if (cells.length === 0) continue;

      const attrYear = cleanText(
        $tr.attr('data-year') ||
          $tr.attr('data-batch') ||
          $tr.attr('data-joining-year') ||
          $tr.attr('data-admission-year') ||
          $tr.attr('data-passout-year') ||
          '',
        40
      );

      const rowData = {
        student_name: '',
        course_branch: '',
        batch_year: attrYear,
        roll_or_id: '',
        email: '',
        phone: '',
        profile_url: '',
        skills_or_notes: '',
      };
      const extraNotes = [];

      for (let c = 0; c < cells.length; c++) {
        const role = colRoles[c] || '';
        const $cell = $(cells[c]);
        const txt = cleanText($cell.text(), 180);
        if (!txt && $cell.find('a[href]').length === 0) continue;

        if (role === 'name') rowData.student_name = txt;
        else if (role === 'roll') rowData.roll_or_id = txt;
        else if (role === 'course') rowData.course_branch = txt;
        else if (role === 'batch') rowData.batch_year = txt;
        else if (role === 'email') {
          const mailHref = $cell.find('a[href^="mailto:"]').first().attr('href');
          rowData.email = mailHref ? cleanText(mailHref.replace(/^mailto:/i, ''), 160) : txt;
        } else if (role === 'phone') {
          rowData.phone = txt;
        } else if (role === 'profile') {
          const href = $cell.find('a[href]').first().attr('href') || '';
          rowData.profile_url = resolveAbsoluteUrl(href, pageUrl) || (/^https?:\/\//i.test(txt) ? txt : '');
        } else if (role === 'notes') {
          extraNotes.push(txt);
        }

        if (!rowData.profile_url) {
          const anyProfile = extractProfileUrl($cell, pageUrl);
          if (anyProfile) rowData.profile_url = anyProfile;
        }
      }

      if (!rowData.email || !rowData.phone) {
        const { email, phone } = extractEmailAndPhone($(allRows[r]), cleanText($(allRows[r]).text(), 400));
        if (!rowData.email && email) rowData.email = email;
        if (!rowData.phone && phone) rowData.phone = phone;
      }

      rowData.skills_or_notes = extraNotes.filter(Boolean).join(' | ');
      rowData.context_text = tableContextText;
      const rec = normalizeStudentRecord(rowData, pageUrl, collegeName);
      if (rec) out.push(rec);
    }
  });

  return out;
}

function extractCardStudents($, pageUrl, collegeName) {
  const out = [];
  const cardSelector = [
    '[class*="student"]',
    '[class*="alumni"]',
    '[class*="scholar"]',
    '[class*="placed"]',
    '[class*="placement-card"]',
    '[class*="profile-card"]',
    '[class*="member-card"]',
  ].join(', ');

  $(cardSelector).each((_idx, el) => {
    const $el = $(el);
    // Skip large container wrappers that contain nested cards or tables
    if ($el.find('table').length > 0 || $el.find(cardSelector).length > 1) return;

    const rawText = cleanText($el.text(), 500);
    if (!rawText || rawText.length < 4) return;

    const nameCandidate =
      $el.find('h2, h3, h4, h5, .name, .student-name, [class*="name"], strong').first().text() || '';
    const { email, phone } = extractEmailAndPhone($el, rawText);
    const profileUrl = extractProfileUrl($el, pageUrl);

    const rollMatch = rawText.match(/\b(?:Roll(?:\s*No\.?)?|Reg(?:istration)?(?:\s*No\.?)?|Enrol(?:lment)?|USN|PRN|ID)\s*[:#-]?\s*([A-Z0-9/-]{4,24})/i);
    const courseMatch = rawText.match(COURSE_RE);
    const attrYear = cleanText(
      $el.attr('data-year') ||
        $el.attr('data-batch') ||
        $el.attr('data-joining-year') ||
        $el.attr('data-admission-year') ||
        '',
      40
    );
    const batchMatch = rawText.match(BATCH_RE);

    // Require at least one concrete academic/contact metadata signal so plain promo boxes aren't mistaken for students
    const hasMetaSignal = Boolean(email || phone || rollMatch || courseMatch || attrYear || batchMatch || profileUrl);
    if (!hasMetaSignal) return;

    const rec = normalizeStudentRecord(
      {
        student_name: nameCandidate,
        course_branch: courseMatch ? courseMatch[0] : '',
        batch_year: attrYear || (batchMatch ? batchMatch[0] : ''),
        roll_or_id: rollMatch ? rollMatch[1] : '',
        email,
        phone,
        profile_url: profileUrl,
        skills_or_notes: rawText.slice(0, 180),
      },
      pageUrl,
      collegeName
    );
    if (rec) out.push(rec);
  });

  return out;
}

/**
 * Pure HTML -> public college student list extractor (used both in production and tests).
 */
export function extractStudentsFromHtml(htmlText, pageUrl, collegeName = '') {
  const $ = cheerio.load(String(htmlText || ''));
  const derivedCollege =
    cleanText(collegeName, 160) ||
    cleanText($('title').first().text().split(/[|–-]/)[0], 140) ||
    normalizeDomain(pageUrl) ||
    'College Directory';

  const combined = [
    ...extractJsonLdStudents($, pageUrl, derivedCollege),
    ...extractTableStudents($, pageUrl, derivedCollege),
    ...extractCardStudents($, pageUrl, derivedCollege),
  ];

  const unique = [];
  const seenHashes = new Set();
  for (const s of combined) {
    if (!s || seenHashes.has(s.dedup_hash)) continue;
    seenHashes.add(s.dedup_hash);
    unique.push(s);
  }
  return unique;
}

function discoverPublicStudentLinks(htmlText, baseUrl, limit = 4) {
  const $ = cheerio.load(String(htmlText || ''));
  let baseOrigin = '';
  try {
    baseOrigin = new URL(baseUrl).origin;
  } catch {
    return [];
  }

  const found = [];
  const seen = new Set([baseUrl]);

  $('a[href]').each((_idx, el) => {
    if (found.length >= limit) return false;
    const href = $(el).attr('href') || '';
    const linkText = cleanText($(el).text(), 80).toLowerCase();
    const abs = resolveAbsoluteUrl(href, baseUrl);
    if (!abs || seen.has(abs)) return;
    if (!abs.startsWith(baseOrigin)) return;
    if (BINARY_EXT_RE.test(abs)) return;

    const lowerAbs = abs.toLowerCase();
    if (LINK_REJECT_KEYWORDS.some((kw) => lowerAbs.includes(kw) || linkText.includes(kw))) return;

    const matchesKeyword = LINK_DISCOVERY_KEYWORDS.some(
      (kw) => lowerAbs.includes(kw) || linkText.includes(kw)
    );
    if (!matchesKeyword) return;

    seen.add(abs);
    found.push(abs);
  });

  return found;
}

/**
 * Public-pages-only compliant scraper for college websites (robots.txt + 1 req / 5s enforced via compliantFetch).
 */
export async function scrapeCollegePublicStudents({ collegeName = '', collegeUrl, maxPages = 3 }) {
  const rawUrl = String(collegeUrl || '').trim();
  if (!/^https?:\/\//i.test(rawUrl)) {
    throw Object.assign(new Error('Valid http/https College Website URL is required'), { statusCode: 400 });
  }

  const pageCap = Math.min(5, Math.max(1, Number(maxPages) || 3));
  const queue = [rawUrl];
  const visited = new Set();
  const visitedUrls = [];
  const errors = [];
  const collected = [];
  let robotsBlockedCount = 0;
  let resolvedCollegeName = cleanText(collegeName, 180);

  while (queue.length > 0 && visitedUrls.length < pageCap) {
    const currentUrl = queue.shift();
    if (!currentUrl || visited.has(currentUrl)) continue;
    visited.add(currentUrl);

    const res = await compliantFetch(currentUrl);
    if (res.robotsBlocked) {
      robotsBlockedCount++;
      errors.push(`${currentUrl}: ${res.robotsReason}`);
      continue;
    }
    if (!res.ok) {
      errors.push(`${currentUrl}: HTTP ${res.status || 0} ${res.error || ''}`.trim());
      continue;
    }

    const effectivePageUrl = res.finalUrl || currentUrl;
    visitedUrls.push(effectivePageUrl);
    const html = res.text || res.bodyText || '';

    if (!resolvedCollegeName) {
      const $ = cheerio.load(html);
      resolvedCollegeName =
        cleanText($('title').first().text().split(/[|–-]/)[0], 140) ||
        normalizeDomain(effectivePageUrl) ||
        'College Directory';
    }

    const pageStudents = extractStudentsFromHtml(html, effectivePageUrl, resolvedCollegeName);
    collected.push(...pageStudents);

    if (visitedUrls.length === 1 && pageCap > 1) {
      const extraLinks = discoverPublicStudentLinks(html, effectivePageUrl, pageCap - 1);
      for (const link of extraLinks) {
        if (!visited.has(link)) queue.push(link);
      }
    }
  }

  const uniqueMap = new Map();
  for (const s of collected) {
    if (!uniqueMap.has(s.dedup_hash)) {
      uniqueMap.set(s.dedup_hash, s);
    }
  }
  const uniqueStudents = Array.from(uniqueMap.values());

  let newInserted = 0;
  let duplicatesSkipped = 0;
  const nowIso = new Date().toISOString();

  for (const st of uniqueStudents) {
    const existing = await queryOne(`SELECT id FROM v2_college_students WHERE dedup_hash = ?`, [st.dedup_hash]);
    if (existing) {
      duplicatesSkipped++;
      continue;
    }
    await execute(
      `INSERT INTO v2_college_students
       (college_name, college_url, student_name, course_branch, batch_year, roll_or_id, email, phone, profile_url, skills_or_notes, source_page_url, dedup_hash, discovered_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        resolvedCollegeName || st.college_name,
        rawUrl,
        st.student_name,
        st.course_branch,
        st.batch_year,
        st.roll_or_id,
        st.email,
        st.phone,
        st.profile_url,
        st.skills_or_notes,
        st.source_page_url,
        st.dedup_hash,
        nowIso,
      ]
    );
    newInserted++;
  }

  const runStatus =
    robotsBlockedCount > 0 && visitedUrls.length === 0
      ? 'ROBOTS_BLOCKED'
      : uniqueStudents.length > 0
      ? 'SUCCESS'
      : errors.length > 0
      ? 'FAILED'
      : 'NO_DATA';

  await execute(
    `INSERT INTO v2_portal_runs (portal_id, portal_name, stage, status, items_found, new_items, duplicates_skipped, robots_blocked, notes, started_at, finished_at)
     VALUES (NULL, ?, 'STAGE_2_COLLEGE', ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      resolvedCollegeName || normalizeDomain(rawUrl) || 'College Directory',
      runStatus,
      uniqueStudents.length,
      newInserted,
      duplicatesSkipped,
      robotsBlockedCount,
      errors.length > 0 ? errors.slice(0, 2).join(' | ') : `Scanned ${visitedUrls.length} public page(s)`,
      nowIso,
      new Date().toISOString(),
    ]
  );

  return {
    ok: runStatus === 'SUCCESS' || runStatus === 'NO_DATA',
    status: runStatus,
    collegeName: resolvedCollegeName || normalizeDomain(rawUrl) || 'College Directory',
    collegeUrl: rawUrl,
    pagesScanned: visitedUrls.length,
    visitedUrls,
    robotsBlockedCount,
    found: uniqueStudents.length,
    newInserted,
    duplicatesSkipped,
    students: uniqueStudents.slice(0, 25),
    errors,
  };
}

export async function runLiveStudentDedupProof() {
  const collegeName = 'IIT Madras (CSE)';
  const collegeUrl = 'https://www.cse.iitm.ac.in/students.php';
  const collegeDomain = normalizeDomain(collegeUrl);
  const rollNo = `CS26DEDUP${String(Date.now()).slice(-4)}`;
  const dedupHash = buildDedupHash(collegeDomain, 'Student Dedup Proof', rollNo, '');
  const nowIso = new Date().toISOString();

  // Ensure clean start if an old probe existed
  await execute(`DELETE FROM v2_college_students WHERE dedup_hash = ?`, [dedupHash]);

  // Attempt 1: Insert Same College + Same Roll No
  let firstAccepted = 0;
  let firstDup = 0;
  const check1 = await queryOne(`SELECT id FROM v2_college_students WHERE dedup_hash = ?`, [dedupHash]);
  if (!check1) {
    await execute(
      `INSERT INTO v2_college_students
       (college_name, college_url, student_name, course_branch, batch_year, roll_or_id, email, phone, profile_url, skills_or_notes, source_page_url, dedup_hash, discovered_at)
       VALUES (?, ?, ?, 'B.Tech', '2026', ?, '', '', '', 'Dedup verification test', ?, ?, ?)`,
      [collegeName, collegeUrl, 'Student Dedup Proof', rollNo, collegeUrl, dedupHash, nowIso]
    );
    firstAccepted = 1;
  } else {
    firstDup = 1;
  }

  // Attempt 2: Submit the exact Same College + Same Roll No again (must be blocked!)
  let secondAccepted = 0;
  let secondDup = 0;
  const duplicateHash = buildDedupHash(collegeDomain, 'Student Dedup Proof (2nd Time)', rollNo, '');
  const check2 = await queryOne(`SELECT id FROM v2_college_students WHERE dedup_hash = ?`, [duplicateHash]);
  if (check2) {
    secondDup = 1;
  } else {
    secondAccepted = 1;
  }

  // Clean up synthetic probe row so real student table remains 100% authentic
  await execute(`DELETE FROM v2_college_students WHERE dedup_hash = ?`, [dedupHash]);

  const proof = {
    ok: true,
    collegeName,
    rollNo,
    dedupHash,
    firstAttempt: { accepted: firstAccepted, duplicatesSkipped: firstDup },
    secondAttempt: {
      accepted: secondAccepted,
      duplicatesSkipped: secondDup,
      blocked: secondAccepted === 0 && secondDup === 1,
    },
    testedAt: new Date().toISOString(),
  };

  await setSetting('last_student_dedup_proof', JSON.stringify(proof));
  return proof;
}
