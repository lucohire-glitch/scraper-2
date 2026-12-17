import { queryAll } from './db.js';

export async function pushCleanDataToLucohire() {
  const baseIngestUrl = (process.env.LUCOHIRE_INGEST_URL || 'http://127.0.0.1:5000/api/v2-scraper/ingest')
    .replace(/\/+$/, '');
  const apiKey = (process.env.SCRAPER_API_KEY || 'lucohire-v2-scraper-shared-secret').trim();

  const companies = await queryAll(
    `SELECT id, company_name, website, city, category, source_portal_name, created_at
     FROM v2_company_master
     ORDER BY id ASC`
  );

  const companyPayload = companies.map((c) => ({
    company_name: c.company_name,
    website: c.website || '',
    city: c.city || '',
    category: c.category || '',
    source_portal_name: c.source_portal_name || '',
  }));

  let companyIngestRes = { accepted: 0, duplicatesSkipped: 0, totalCompanies: 0 };
  if (companyPayload.length > 0) {
    const res = await fetch(`${baseIngestUrl}/companies`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Scraper-Key': apiKey,
      },
      body: JSON.stringify({ companies: companyPayload }),
      signal: AbortSignal.timeout(15000),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `LucoHire company ingest failed (HTTP ${res.status})`);
    }
    companyIngestRes = data;
  }

  // Stage 2 job scraping is permanently closed; always sync companies only
  const jobIngestRes = { accepted: 0, duplicatesSkipped: 0, totalJobs: 0 };

  return {
    ok: true,
    ingestUrl: baseIngestUrl,
    companiesSent: companyPayload.length,
    jobsSent: 0,
    companyIngest: companyIngestRes,
    jobIngest: jobIngestRes,
  };
}
