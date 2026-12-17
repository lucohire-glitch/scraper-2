/**
 * Shared CSV / TSV / Company List parser used by both ScraperController (HTTP upload)
 * and ScraperQueueService (SSD byte-offset streaming refill).
 * Extracted to avoid circular imports between controller & queueService.
 */

export function splitCsvLine(line) {
  const delimiter = line.includes('\t')
    ? '\t'
    : line.includes(';') && !line.includes(',')
      ? ';'
      : ',';
  const out = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

export function looksLikeDomainOrUrl(val = '') {
  const s = String(val || '').trim();
  if (!s || /\s/.test(s)) return false;
  return /^(https?:\/\/)?([a-z0-9-]+\.)+[a-z]{2,}([/:?#].*)?$/i.test(s);
}

export function looksLikeEmail(val = '') {
  const s = String(val || '').trim();
  if (!s || /\s/.test(s)) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
}

export function looksLikeHeaderlessNseRow(cols = []) {
  if (!Array.isArray(cols) || cols.length < 2) return false;
  const sym = String(cols[0] || '').trim();
  const comp = String(cols[1] || '').trim();
  if (!/^[A-Z0-9&-]{2,20}$/.test(sym) || comp.length < 3) return false;
  if (looksLikeDomainOrUrl(comp) || looksLikeEmail(comp)) return false;
  const seriesOk = cols.length >= 3 && /^(EQ|BE|BZ|SM|ST|BL|IL|BO|GS)$/i.test(String(cols[2] || '').trim());
  const isinOk = cols.length >= 7 && /^IN[A-Z0-9]{10}$/i.test(String(cols[6] || '').trim());
  return seriesOk || isinOk;
}

/**
 * Check if a trimmed first CSV line looks like a column header row.
 */
export function isCsvHeaderLine(line = '') {
  const cols = splitCsvLine(String(line || '').trim()).map((h) => h.toUpperCase());
  if (cols.length === 0) return false;
  const isHdr = (h) =>
    /^(symbol|ticker|name of company|company(\s*name)?|employer(\s*name)?|organization|org(\s*name)?|name|website|site|domain|url|career\s*url|careers?|country|location|email|contact\s*email)$/i.test(
      h.trim()
    );
  return cols.some(isHdr);
}

/**
 * Parse raw CSV / TSV text supporting:
 * 1) Official NSE Equity List (`SYMBOL,NAME OF COMPANY, SERIES, ...` or headerless pasted NSE rows)
 * 2) Standard CSV / TSV (`Company Name, Website, Country, Contact Email`)
 * 3) Plain newline list of company names or URLs
 */
export function parseCsvPayload(rawCsvText = '') {
  const cleaned = String(rawCsvText || '').replace(/^\uFEFF/, '');
  const lines = cleaned
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return { rows: [], detectedFormat: 'EMPTY' };

  const headerCols = splitCsvLine(lines[0]).map((h) => h.toUpperCase());
  const symbolIdx = headerCols.findIndex((h) => h === 'SYMBOL' || h.includes('TICKER'));
  const nseNameIdx = headerCols.findIndex((h) => h === 'NAME OF COMPANY' || h === 'COMPANY NAME');

  // 1) NSE Equity CSV format (with header)
  if (symbolIdx >= 0 && nseNameIdx >= 0) {
    const rows = [];
    for (let i = 1; i < lines.length; i++) {
      const cols = splitCsvLine(lines[i]);
      const name = (cols[nseNameIdx] || '').trim();
      const symbol = (cols[symbolIdx] || '').trim().toUpperCase();
      if (!name) continue;
      rows.push({
        symbol,
        name,
        website: '',
        country: 'India',
        contactEmail: '',
      });
    }
    return { rows, detectedFormat: 'NSE_EQUITY_CSV' };
  }

  // 2) Standard header detection
  const isHeaderCell = (h) =>
    /^(company(\s*name)?|employer(\s*name)?|organization|org(\s*name)?|name|name of company|website|site|domain|url|career\s*url|careers?|country|location|email|contact\s*email|symbol|ticker)$/i.test(
      h.trim()
    );
  const hasStandardHeader = headerCols.some(isHeaderCell);

  // 1b) Headerless NSE row paste (e.g. copying data rows directly from Excel / NSE CSV)
  const firstCols = splitCsvLine(lines[0]);
  if (!hasStandardHeader && looksLikeHeaderlessNseRow(firstCols)) {
    const rows = [];
    for (let i = 0; i < lines.length; i++) {
      const cols = splitCsvLine(lines[i]);
      const symbol = (cols[0] || '').trim().toUpperCase();
      const name = (cols[1] || '').trim();
      if (!name) continue;
      rows.push({
        symbol,
        name,
        website: '',
        country: 'India',
        contactEmail: '',
      });
    }
    return { rows, detectedFormat: 'NSE_EQUITY_CSV' };
  }

  if (hasStandardHeader) {
    const findIdx = (pred, fallback) => {
      const idx = headerCols.findIndex(pred);
      return idx >= 0 ? idx : fallback;
    };
    const nameIdx = findIdx(
      (h) => h === 'COMPANY NAME' || h === 'COMPANY' || h === 'NAME' || h === 'EMPLOYER' || h === 'ORGANIZATION' || h.includes('COMPANY') || (h.includes('NAME') && !h.includes('DOMAIN')),
      0
    );
    const websiteIdx = findIdx((h) => h.includes('WEBSITE') || h.includes('DOMAIN') || h === 'URL' || h.includes('SITE') || h.includes('CAREER'), 1);
    const countryIdx = findIdx((h) => h.includes('COUNTRY') || h.includes('LOCATION'), 2);
    const emailIdx = findIdx((h) => h.includes('EMAIL'), 3);
    const hdrSymbolIdx = headerCols.findIndex((h) => h === 'SYMBOL' || h.includes('TICKER'));

    const rows = [];
    for (let i = 1; i < lines.length; i++) {
      const cols = splitCsvLine(lines[i]);
      const nameVal = (cols[nameIdx] || '').trim();
      if (!nameVal) continue;
      const rawWebsite = (cols[websiteIdx] || '').trim();
      const rawEmail = (cols[emailIdx] || '').trim();
      const rawCountry = (cols[countryIdx] || '').trim();
      rows.push({
        name: nameVal,
        website: looksLikeDomainOrUrl(rawWebsite) ? rawWebsite : '',
        country: looksLikeDomainOrUrl(rawCountry) || looksLikeEmail(rawCountry) ? '' : rawCountry,
        contactEmail: looksLikeEmail(rawEmail) ? rawEmail : (looksLikeEmail(rawWebsite) ? rawWebsite : ''),
        symbol: hdrSymbolIdx >= 0 ? (cols[hdrSymbolIdx] || '').trim().toUpperCase() : '',
      });
    }
    return { rows, detectedFormat: 'STANDARD_CSV' };
  }

  // 3) Headerless company list / multi-column paste / plain URLs
  const rows = [];
  for (let i = 0; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    if (!cols[0]) continue;

    if (cols.length === 1 && looksLikeDomainOrUrl(cols[0])) {
      try {
        const u = new URL(cols[0].startsWith('http') ? cols[0] : `https://${cols[0]}`);
        const hostBase = u.hostname.replace(/^(www|careers|jobs|apply|career)\./i, '').split('.')[0];
        const derivedName = hostBase.charAt(0).toUpperCase() + hostBase.slice(1);
        rows.push({ name: derivedName || cols[0], website: cols[0], country: '', contactEmail: '', symbol: '' });
      } catch {
        rows.push({ name: cols[0], website: cols[0], country: '', contactEmail: '', symbol: '' });
      }
      continue;
    }

    let website = '';
    let country = '';
    let contactEmail = '';
    for (const extra of cols.slice(1)) {
      if (!extra) continue;
      if (looksLikeEmail(extra) && !contactEmail) {
        contactEmail = extra;
      } else if (looksLikeDomainOrUrl(extra) && !website) {
        website = extra;
      } else if (!country) {
        country = extra;
      }
    }
    rows.push({
      name: cols[0],
      website,
      country,
      contactEmail,
      symbol: '',
    });
  }
  return { rows, detectedFormat: 'COMPANY_LIST' };
}

/**
 * Validate against 3rd-party job portals and pre-enrich from curated NSE directory.
 */
export function prepareCsvCompanies(rawItems = [], DiscoveryService, lookupNseCompany) {
  const prepared = [];
  const rejectedPortals = [];

  for (const item of rawItems) {
    const itemName = String(item.name || '').trim();
    const itemSymbol = String(item.symbol || '').trim().toUpperCase();
    const itemWebsite = String(item.website || '').trim();
    const itemCareer = String(item.careerUrl || '').trim();
    const itemEmail = String(item.contactEmail || '').trim();

    if (!itemName) continue;

    const portal =
      DiscoveryService.isJobPortal(itemName) ||
      DiscoveryService.isJobPortal(itemWebsite) ||
      DiscoveryService.isJobPortal(itemCareer) ||
      DiscoveryService.isJobPortal(itemEmail);

    if (portal) {
      rejectedPortals.push({
        input: itemName || itemWebsite,
        portal,
        reason: `Rejected 3rd-party job aggregator "${portal}". Only direct employers allowed.`,
      });
      continue;
    }

    const nseMatch = lookupNseCompany(itemName, itemSymbol);
    const resolvedCountry = item.country || (nseMatch || itemSymbol ? 'India' : '');

    prepared.push({
      name: itemName,
      symbol: itemSymbol || nseMatch?.symbol || '',
      website: itemWebsite || nseMatch?.website || '',
      careerUrl: itemCareer || nseMatch?.careerUrl || '',
      contactEmail: itemEmail,
      country: resolvedCountry,
      atsProvider: nseMatch?.ats || '',
    });
  }

  return { prepared, rejectedPortals };
}
