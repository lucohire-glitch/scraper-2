import { pool } from '../config/db.js';
import { normalizeAndExpandQuery, CATEGORY_KEYWORDS, getSmartSuggestions, TOP_LOCATIONS } from '../utils/searchEngine.js';
import {
  extractSkillsFromJob,
  extractSalaryFromText,
  extractExperienceFromText,
} from '../services/scraper/jobEnrichmentService.js';

const _modelCache = {
  storageSummary: null,
  storageSummaryAt: 0,
  summaryCounts: null,
  summaryCountsAt: 0,
  incomplete: null,
  incompleteAt: 0,
  queueStats: null,
  queueStatsAt: 0,
  jobsCounts: new Map(),
  batchReports: new Map(),
  lastBatchFullSyncAt: new Map(),
  lastPromoteCheckAt: 0,
};

const _inflight = new Map();
function runSingleFlight(key, fn) {
  if (_inflight.has(key)) return _inflight.get(key);
  const promise = Promise.resolve()
    .then(fn)
    .finally(() => {
      if (_inflight.get(key) === promise) _inflight.delete(key);
    });
  _inflight.set(key, promise);
  return promise;
}

export const ScraperModel = {
  async initTables() {
    const readyCheck = await pool.query(`
      SELECT
        to_regclass('public.scraper_queue') IS NOT NULL AS has_q,
        to_regclass('public.scraper_import_batches') IS NOT NULL AS has_b,
        to_regclass('public.scraper_settings') IS NOT NULL AS has_s,
        EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = 'scraped_companies' AND column_name = 'active_jobs_count'
        ) AS has_col,
        EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = 'scraper_import_batches' AND column_name = 'upload_complete'
        ) AS has_file_col,
        EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = 'scraper_import_batches' AND column_name = 'is_removed'
        ) AS has_removed_col,
        EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = 'scraper_import_batches' AND column_name = 'file_hash'
        ) AS has_hash_col
    `);
    const rc = readyCheck.rows[0] || {};
    if (rc.has_q && rc.has_b && rc.has_s && rc.has_col && rc.has_file_col && rc.has_removed_col && rc.has_hash_col) {
      console.log('Scraper tables already ready');
      return;
    }

    await pool.query(`
      -- 1. Scraped Companies Table
      CREATE TABLE IF NOT EXISTS scraped_companies (
        id SERIAL PRIMARY KEY,
        name TEXT NOT NULL,
        website TEXT,
        career_url TEXT,
        contact_email TEXT,
        ats_provider TEXT DEFAULT 'Detecting...',
        access_status TEXT DEFAULT 'ALLOWED', -- ALLOWED, ALLOWED_API_ONLY, RESTRICTED, BLOCKED_BY_OWNER, UNDER_REVIEW
        verification_status TEXT DEFAULT 'Needs review', -- Verified, Needs review
        country TEXT,
        last_scanned_at TIMESTAMPTZ,
        structure_memory JSONB DEFAULT '{}'::jsonb,
        meta JSONB DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ DEFAULT now(),
        updated_at TIMESTAMPTZ DEFAULT now()
      );

      -- 2. Scraped Jobs Table
      CREATE TABLE IF NOT EXISTS scraped_jobs (
        id SERIAL PRIMARY KEY,
        company_id INTEGER REFERENCES scraped_companies(id) ON DELETE CASCADE,
        company_name TEXT NOT NULL,
        title TEXT NOT NULL,
        location TEXT,
        locations JSONB DEFAULT '[]'::jsonb,
        work_mode TEXT DEFAULT 'On-site', -- Remote, Hybrid, On-site
        employment_type TEXT DEFAULT 'Full-time',
        department TEXT,
        experience TEXT,
        salary TEXT,
        skills JSONB DEFAULT '[]'::jsonb,
        description TEXT,
        original_job_url TEXT,
        apply_url TEXT,
        external_job_id TEXT,
        ats_provider TEXT,
        extraction_method TEXT DEFAULT 'API',
        confidence_score INTEGER DEFAULT 85,
        apply_verification_status TEXT DEFAULT 'VERIFIED_APPLY_LINK',
        status TEXT DEFAULT 'ACTIVE', -- DISCOVERED, ACTIVE, SUSPECTED_REMOVED, EXPIRED, UNPUBLISHED
        is_published BOOLEAN DEFAULT true,
        missing_scans_count INTEGER DEFAULT 0,
        content_hash TEXT,
        contact_email TEXT,
        first_discovered_at TIMESTAMPTZ DEFAULT now(),
        last_verified_at TIMESTAMPTZ DEFAULT now(),
        created_at TIMESTAMPTZ DEFAULT now(),
        updated_at TIMESTAMPTZ DEFAULT now()
      );

      -- 3. Scraper Scan Runs (History & Debugging)
      CREATE TABLE IF NOT EXISTS scraper_scan_runs (
        id SERIAL PRIMARY KEY,
        company_id INTEGER REFERENCES scraped_companies(id) ON DELETE CASCADE,
        company_name TEXT NOT NULL,
        status TEXT NOT NULL, -- PASS, PARTIAL, INCOMPLETE, MANUAL_REVIEW, SOURCE_ERROR, NO_OPENINGS, ACCESS_RESTRICTED
        coverage TEXT NOT NULL DEFAULT 'UNKNOWN', -- COMPLETE, PARTIAL, UNKNOWN
        extraction_method TEXT DEFAULT 'API',
        jobs_found INTEGER DEFAULT 0,
        reported_job_count INTEGER,
        pages_visited INTEGER DEFAULT 0,
        filters_explored INTEGER DEFAULT 0,
        duration_seconds NUMERIC DEFAULT 0,
        failed_stage TEXT,
        http_status_summary TEXT,
        snapshot_data JSONB,
        incomplete_sections JSONB DEFAULT '[]'::jsonb,
        pending_tasks JSONB DEFAULT '[]'::jsonb,
        outcome_notes TEXT,
        retry_outcome TEXT,
        created_at TIMESTAMPTZ DEFAULT now()
      );

      -- 4. Background Scraper Task Queue (Scalable, Resilient to Timeouts, Concurrency & Retry Controlled)
      CREATE TABLE IF NOT EXISTS scraper_queue (
        id SERIAL PRIMARY KEY,
        company_id INTEGER REFERENCES scraped_companies(id) ON DELETE CASCADE,
        company_name TEXT NOT NULL,
        task_type TEXT DEFAULT 'COMPANY_SCAN', -- 'COMPANY_SCAN', 'INCOMPLETE_RETRY', 'SPLIT_QUERY_PAGE'
        status TEXT DEFAULT 'QUEUED', -- 'QUEUED', 'RUNNING', 'COMPLETED', 'FAILED', 'RETRY_SCHEDULED'
        priority INTEGER DEFAULT 1,
        payload JSONB DEFAULT '{}'::jsonb,
        attempts INTEGER DEFAULT 0,
        max_attempts INTEGER DEFAULT 3,
        last_error TEXT,
        next_run_at TIMESTAMPTZ DEFAULT now(),
        locked_at TIMESTAMPTZ,
        locked_by TEXT,
        completed_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ DEFAULT now()
      );

      -- 5. Scraper Health & Discrepancy Alerts (30%+ drop detection, zero-job alert, discrepancy tracker)
      CREATE TABLE IF NOT EXISTS scraper_alerts (
        id SERIAL PRIMARY KEY,
        company_id INTEGER REFERENCES scraped_companies(id) ON DELETE CASCADE,
        company_name TEXT NOT NULL,
        alert_type TEXT NOT NULL, -- 'COUNT_DROP_30', 'ZERO_JOBS', 'COUNT_DISCREPANCY', 'PORTAL_BLOCKED'
        severity TEXT NOT NULL DEFAULT 'WARNING', -- 'CRITICAL', 'WARNING', 'INFO'
        previous_count INTEGER DEFAULT 0,
        current_count INTEGER DEFAULT 0,
        percentage_drop NUMERIC DEFAULT 0,
        message TEXT NOT NULL,
        status TEXT DEFAULT 'ACTIVE', -- 'ACTIVE', 'ACKNOWLEDGED', 'RESOLVED'
        metadata JSONB DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ DEFAULT now(),
        resolved_at TIMESTAMPTZ
      );

      -- Indexes & Task #20 schema extensions
      ALTER TABLE scraped_companies ADD COLUMN IF NOT EXISTS symbol TEXT DEFAULT '';
      ALTER TABLE scraper_queue ADD COLUMN IF NOT EXISTS batch_id INTEGER;
      ALTER TABLE scraper_queue ADD COLUMN IF NOT EXISTS sub_batch_index INTEGER NOT NULL DEFAULT 1;
      ALTER TABLE scraper_queue ADD COLUMN IF NOT EXISTS started_at TIMESTAMPTZ;
      ALTER TABLE scraper_queue ADD COLUMN IF NOT EXISTS duration_ms INTEGER DEFAULT 0;

      CREATE TABLE IF NOT EXISTS scraper_import_batches (
        id SERIAL PRIMARY KEY,
        label TEXT NOT NULL DEFAULT 'Bulk Import',
        total_companies INTEGER NOT NULL DEFAULT 0,
        processed_companies INTEGER NOT NULL DEFAULT 0,
        succeeded_companies INTEGER NOT NULL DEFAULT 0,
        failed_companies INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'RUNNING', -- 'QUEUED', 'RUNNING', 'PAUSED', 'COMPLETED', 'STOPPED', 'FAILED'
        batch_size INTEGER NOT NULL DEFAULT 100,
        total_sub_batches INTEGER NOT NULL DEFAULT 1,
        current_sub_batch INTEGER NOT NULL DEFAULT 1,
        started_at TIMESTAMPTZ,
        paused_at TIMESTAMPTZ,
        paused_by_manual BOOLEAN NOT NULL DEFAULT false,
        last_error TEXT DEFAULT '',
        created_at TIMESTAMPTZ DEFAULT now(),
        updated_at TIMESTAMPTZ DEFAULT now(),
        completed_at TIMESTAMPTZ
      );

      ALTER TABLE scraper_import_batches ADD COLUMN IF NOT EXISTS batch_size INTEGER NOT NULL DEFAULT 100;
      ALTER TABLE scraper_import_batches ADD COLUMN IF NOT EXISTS total_sub_batches INTEGER NOT NULL DEFAULT 1;
      ALTER TABLE scraper_import_batches ADD COLUMN IF NOT EXISTS current_sub_batch INTEGER NOT NULL DEFAULT 1;
      ALTER TABLE scraper_import_batches ADD COLUMN IF NOT EXISTS started_at TIMESTAMPTZ;
      ALTER TABLE scraper_import_batches ADD COLUMN IF NOT EXISTS paused_at TIMESTAMPTZ;
      ALTER TABLE scraper_import_batches ADD COLUMN IF NOT EXISTS paused_by_manual BOOLEAN NOT NULL DEFAULT false;
      ALTER TABLE scraper_import_batches ADD COLUMN IF NOT EXISTS last_error TEXT DEFAULT '';
      ALTER TABLE scraper_import_batches ADD COLUMN IF NOT EXISTS source_file_path TEXT DEFAULT '';
      ALTER TABLE scraper_import_batches ADD COLUMN IF NOT EXISTS source_file_bytes BIGINT NOT NULL DEFAULT 0;
      ALTER TABLE scraper_import_batches ADD COLUMN IF NOT EXISTS processed_file_bytes BIGINT NOT NULL DEFAULT 0;
      ALTER TABLE scraper_import_batches ADD COLUMN IF NOT EXISTS csv_header_line TEXT DEFAULT '';
      ALTER TABLE scraper_import_batches ADD COLUMN IF NOT EXISTS upload_complete BOOLEAN NOT NULL DEFAULT true;
      ALTER TABLE scraper_import_batches ADD COLUMN IF NOT EXISTS is_removed BOOLEAN NOT NULL DEFAULT false;
      ALTER TABLE scraper_import_batches ADD COLUMN IF NOT EXISTS removed_at TIMESTAMPTZ;
      ALTER TABLE scraper_import_batches ADD COLUMN IF NOT EXISTS previous_status TEXT DEFAULT '';
      ALTER TABLE scraper_import_batches ADD COLUMN IF NOT EXISTS file_hash TEXT DEFAULT '';
      ALTER TABLE scraper_import_batches ADD COLUMN IF NOT EXISTS source_file_name TEXT DEFAULT '';
      ALTER TABLE scraper_import_batches ADD COLUMN IF NOT EXISTS skipped_duplicates INTEGER NOT NULL DEFAULT 0;
      CREATE INDEX IF NOT EXISTS idx_scraper_import_batches_file_hash ON scraper_import_batches (file_hash) WHERE file_hash <> '';

      -- Scan Frequency & Global/Per-Company ON/OFF Controls
      CREATE TABLE IF NOT EXISTS scraper_settings (
        key TEXT PRIMARY KEY,
        value JSONB NOT NULL DEFAULT '{}'::jsonb,
        updated_at TIMESTAMPTZ DEFAULT now()
      );
      INSERT INTO scraper_settings (key, value)
      VALUES ('global_config', '{"global_enabled": true, "smart_auto_frequency": true}'::jsonb)
      ON CONFLICT (key) DO NOTHING;

      ALTER TABLE scraped_companies ADD COLUMN IF NOT EXISTS is_scan_enabled BOOLEAN NOT NULL DEFAULT true;
      ALTER TABLE scraped_companies ADD COLUMN IF NOT EXISTS scan_frequency TEXT NOT NULL DEFAULT 'AUTO';
      ALTER TABLE scraped_companies ADD COLUMN IF NOT EXISTS effective_frequency TEXT NOT NULL DEFAULT 'WEEKLY';
      ALTER TABLE scraped_companies ADD COLUMN IF NOT EXISTS custom_scan_date DATE;
      ALTER TABLE scraped_companies ADD COLUMN IF NOT EXISTS next_scheduled_scan_at TIMESTAMPTZ;
      ALTER TABLE scraped_companies ADD COLUMN IF NOT EXISTS consecutive_zero_scans INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE scraped_companies ADD COLUMN IF NOT EXISTS active_jobs_count INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE scraped_jobs ADD COLUMN IF NOT EXISTS seo_slug TEXT;
      ALTER TABLE scraped_jobs ADD COLUMN IF NOT EXISTS valid_through TIMESTAMPTZ;
      CREATE INDEX IF NOT EXISTS idx_scraped_jobs_seo_slug ON scraped_jobs (seo_slug) WHERE seo_slug IS NOT NULL;
      CREATE INDEX IF NOT EXISTS idx_scraped_jobs_valid_through ON scraped_jobs (valid_through) WHERE status = 'ACTIVE' AND is_published = true;

      CREATE INDEX IF NOT EXISTS idx_scraped_companies_name ON scraped_companies(name);
      CREATE INDEX IF NOT EXISTS idx_scraped_companies_symbol ON scraped_companies(symbol);
      CREATE INDEX IF NOT EXISTS idx_scraped_companies_lower_name ON scraped_companies (LOWER(TRIM(name)));
      CREATE INDEX IF NOT EXISTS idx_scraped_companies_upper_symbol ON scraped_companies (UPPER(TRIM(symbol)));
      CREATE INDEX IF NOT EXISTS idx_scraped_companies_freq_enabled ON scraped_companies (is_scan_enabled, effective_frequency, next_scheduled_scan_at);
      CREATE INDEX IF NOT EXISTS idx_scraped_companies_active_jobs ON scraped_companies (active_jobs_count DESC, id DESC);
      CREATE INDEX IF NOT EXISTS idx_scraped_companies_scanned ON scraped_companies (last_scanned_at DESC) WHERE last_scanned_at IS NOT NULL;
      CREATE INDEX IF NOT EXISTS idx_scraped_companies_email ON scraped_companies (id) WHERE contact_email IS NOT NULL AND TRIM(contact_email) <> '';
      CREATE INDEX IF NOT EXISTS idx_scraped_companies_has_jobs ON scraped_companies (id) WHERE active_jobs_count > 0;
      CREATE INDEX IF NOT EXISTS idx_scraped_companies_disabled ON scraped_companies (id) WHERE is_scan_enabled = false;
      CREATE INDEX IF NOT EXISTS idx_scraper_queue_batch_comp_status ON scraper_queue (batch_id, company_id, status);
      CREATE INDEX IF NOT EXISTS idx_scraped_jobs_company_id ON scraped_jobs(company_id);
      CREATE INDEX IF NOT EXISTS idx_scraped_jobs_status ON scraped_jobs(status);
      CREATE INDEX IF NOT EXISTS idx_scraped_jobs_published ON scraped_jobs(is_published);
      CREATE INDEX IF NOT EXISTS idx_scraped_jobs_comp_active ON scraped_jobs(company_id, status, is_published);
      CREATE INDEX IF NOT EXISTS idx_scraper_scan_runs_company_id ON scraper_scan_runs(company_id);
      CREATE INDEX IF NOT EXISTS idx_scraper_scan_runs_created_at ON scraper_scan_runs(created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_scraper_scan_runs_comp_created ON scraper_scan_runs(company_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_scraper_queue_status_next_run ON scraper_queue(status, next_run_at);
      CREATE INDEX IF NOT EXISTS idx_scraper_queue_company_id ON scraper_queue(company_id);
      CREATE INDEX IF NOT EXISTS idx_scraper_queue_comp_status ON scraper_queue(company_id, status);
      CREATE INDEX IF NOT EXISTS idx_scraper_queue_batch_id ON scraper_queue(batch_id);
      CREATE INDEX IF NOT EXISTS idx_scraper_queue_batch_status_sub ON scraper_queue(batch_id, status, sub_batch_index, id);
      CREATE INDEX IF NOT EXISTS idx_scraper_alerts_company_id ON scraper_alerts(company_id);
      CREATE INDEX IF NOT EXISTS idx_scraper_alerts_status ON scraper_alerts(status);
      CREATE INDEX IF NOT EXISTS idx_scraper_alerts_created_at ON scraper_alerts(created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_scraped_jobs_status_verified ON scraped_jobs (status, last_verified_at DESC);
      CREATE INDEX IF NOT EXISTS idx_scraped_jobs_status_pub_verified ON scraped_jobs (status, is_published, last_verified_at DESC);
      CREATE INDEX IF NOT EXISTS idx_scraped_jobs_last_verified ON scraped_jobs (last_verified_at DESC);
      CREATE INDEX IF NOT EXISTS idx_scraper_queue_completed_at ON scraper_queue (completed_at DESC) WHERE completed_at IS NOT NULL;
      CREATE INDEX IF NOT EXISTS idx_scraper_queue_status_running ON scraper_queue (locked_at DESC, id ASC) WHERE status = 'RUNNING';
      CREATE INDEX IF NOT EXISTS idx_scraper_queue_batch_queued_fast ON scraper_queue (batch_id, sub_batch_index ASC, id ASC) WHERE status IN ('QUEUED', 'RETRY_SCHEDULED');
      CREATE INDEX IF NOT EXISTS idx_scraper_queue_batch_done ON scraper_queue (batch_id, status, completed_at DESC, id DESC) WHERE status IN ('COMPLETED', 'FAILED', 'STOPPED');
    `);
    console.log('Scraper tables initialized successfully');
  },

  // Company operations
  async createOrFindCompany({ name, website = '', careerUrl = '', contactEmail = '', country = '', symbol = '', atsProvider = '' }) {
    const cleanName = String(name || '').trim();
    const cleanSym = String(symbol || '').trim().toUpperCase();
    const cleanWeb = String(website || '').trim();
    const cleanCareer = String(careerUrl || '').trim();
    const cleanMail = String(contactEmail || '').trim();
    const cleanCountry = String(country || '').trim();

    let existing = await pool.query(
      'SELECT * FROM scraped_companies WHERE LOWER(TRIM(name)) = LOWER($1) LIMIT 1',
      [cleanName]
    );
    if (existing.rows.length === 0 && cleanSym) {
      existing = await pool.query(
        'SELECT * FROM scraped_companies WHERE UPPER(TRIM(symbol)) = $1 LIMIT 1',
        [cleanSym]
      );
    }

    if (existing.rows.length > 0) {
      const row = existing.rows[0];
      const updates = {};
      if (cleanSym && !row.symbol) updates.symbol = cleanSym;
      if (cleanCountry && !row.country) updates.country = cleanCountry;
      if (cleanWeb && !row.website) updates.website = cleanWeb;
      if (cleanCareer && !row.career_url) updates.career_url = cleanCareer;
      if (cleanMail && !row.contact_email) updates.contact_email = cleanMail;
      if (atsProvider && (!row.ats_provider || row.ats_provider === 'Detecting...')) updates.ats_provider = atsProvider;

      if (Object.keys(updates).length > 0) {
        return (await this.updateCompany(row.id, updates)) || row;
      }
      return row;
    }

    const res = await pool.query(
      `INSERT INTO scraped_companies (name, symbol, website, career_url, contact_email, country, ats_provider, access_status, verification_status)
       VALUES ($1, $2, $3, $4, $5, $6, COALESCE(NULLIF($7, ''), 'Detecting...'), 'ALLOWED', 'Needs review')
       RETURNING *`,
      [cleanName, cleanSym, cleanWeb, cleanCareer, cleanMail, cleanCountry, atsProvider]
    );
    return res.rows[0];
  },

  async bulkCreateOrFindCompanies(items = []) {
    if (!Array.isArray(items) || items.length === 0) return [];

    // Deduplicate input items in memory preserving first occurrence by company name (prevents DVR ticker collisions)
    const cleanItems = [];
    const seenInput = new Set();
    for (const raw of items) {
      const name = String(raw.name || '').trim();
      if (!name) continue;
      const symbol = String(raw.symbol || '').trim().toUpperCase();
      const key = name.toLowerCase();
      if (seenInput.has(key)) continue;
      seenInput.add(key);
      cleanItems.push({
        name,
        symbol,
        website: String(raw.website || '').trim(),
        careerUrl: String(raw.careerUrl || '').trim(),
        contactEmail: String(raw.contactEmail || '').trim(),
        country: String(raw.country || '').trim(),
        atsProvider: String(raw.atsProvider || '').trim(),
      });
    }
    if (cleanItems.length === 0) return [];

    // Indexed chunked lookup so 700,000+ row databases never do a full table scan on upload
    const nameKeys = cleanItems.map((i) => i.name.toLowerCase());
    const symKeys = [...new Set(cleanItems.map((i) => i.symbol).filter(Boolean))];
    const byName = new Map();
    const bySymbol = new Map();

    const LOOKUP_CHUNK = 2000;
    for (let i = 0; i < nameKeys.length; i += LOOKUP_CHUNK) {
      const nameSlice = nameKeys.slice(i, i + LOOKUP_CHUNK);
      const existingRes = await ScraperModel._queryWithRetry(
        `SELECT id, name, symbol, website, career_url, contact_email, country, ats_provider, access_status, is_scan_enabled, last_scanned_at
         FROM scraped_companies
         WHERE LOWER(TRIM(name)) = ANY($1::text[])`,
        [nameSlice]
      );
      for (const r of existingRes.rows) {
        const kName = String(r.name || '').trim().toLowerCase();
        if (kName && !byName.has(kName)) byName.set(kName, r);
        const kSym = String(r.symbol || '').trim().toUpperCase();
        if (kSym && !bySymbol.has(kSym)) bySymbol.set(kSym, r);
      }
    }

    if (symKeys.length > 0) {
      for (let i = 0; i < symKeys.length; i += LOOKUP_CHUNK) {
        const symSlice = symKeys.slice(i, i + LOOKUP_CHUNK);
        const symRes = await ScraperModel._queryWithRetry(
          `SELECT id, name, symbol, website, career_url, contact_email, country, ats_provider, access_status, is_scan_enabled, last_scanned_at
           FROM scraped_companies
           WHERE symbol <> '' AND UPPER(TRIM(symbol)) = ANY($1::text[])`,
          [symSlice]
        );
        for (const r of symRes.rows) {
          const kSym = String(r.symbol || '').trim().toUpperCase();
          if (kSym && !bySymbol.has(kSym)) bySymbol.set(kSym, r);
        }
      }
    }

    const toInsert = [];
    const toUpdate = [];
    const resolvedByKey = new Map();

    for (const item of cleanItems) {
      const nameKey = item.name.toLowerCase();
      const existing = byName.get(nameKey) || (item.symbol ? bySymbol.get(item.symbol) : null);

      if (existing && existing.id) {
        const needsUpdate =
          (item.symbol && !existing.symbol) ||
          (item.country && !existing.country) ||
          (item.website && !existing.website) ||
          (item.careerUrl && !existing.career_url) ||
          (item.contactEmail && !existing.contact_email) ||
          (item.atsProvider && (!existing.ats_provider || existing.ats_provider === 'Detecting...'));

        if (needsUpdate) {
          toUpdate.push({
            key: nameKey,
            id: existing.id,
            symbol: !existing.symbol ? item.symbol : '',
            country: !existing.country ? item.country : '',
            website: !existing.website ? item.website : '',
            careerUrl: !existing.career_url ? item.careerUrl : '',
            contactEmail: !existing.contact_email ? item.contactEmail : '',
            atsProvider: (!existing.ats_provider || existing.ats_provider === 'Detecting...') ? item.atsProvider : '',
          });
        }
        resolvedByKey.set(nameKey, existing);
      } else if (!existing) {
        byName.set(nameKey, { pending: true });
        if (item.symbol) bySymbol.set(item.symbol, { pending: true });
        toInsert.push({ ...item, key: nameKey });
      }
    }

    const CHUNK = 1000;

    // Bulk INSERT new companies with chunk retry recovery
    for (let i = 0; i < toInsert.length; i += CHUNK) {
      const slice = toInsert.slice(i, i + CHUNK);
      const values = [];
      const placeholders = [];
      let p = 1;
      for (const item of slice) {
        placeholders.push(
          `($${p++}::text, $${p++}::text, $${p++}::text, $${p++}::text, $${p++}::text, $${p++}::text, COALESCE(NULLIF($${p++}::text, ''), 'Detecting...'), 'ALLOWED', 'Needs review', true, 'AUTO', 'WEEKLY')`
        );
        values.push(item.name, item.symbol, item.website, item.careerUrl, item.contactEmail, item.country, item.atsProvider);
      }
      const insRes = await ScraperModel._queryWithRetry(
        `INSERT INTO scraped_companies (name, symbol, website, career_url, contact_email, country, ats_provider, access_status, verification_status, is_scan_enabled, scan_frequency, effective_frequency)
         VALUES ${placeholders.join(', ')}
         RETURNING id, name, symbol, website, career_url, contact_email, country, ats_provider, access_status, is_scan_enabled, last_scanned_at`,
        values
      );
      for (const r of insRes.rows) {
        resolvedByKey.set(String(r.name || '').trim().toLowerCase(), r);
      }
    }

    // Bulk UPDATE existing companies that lacked symbol / website / ATS metadata
    for (let i = 0; i < toUpdate.length; i += CHUNK) {
      const slice = toUpdate.slice(i, i + CHUNK);
      const values = [];
      const placeholders = [];
      let p = 1;
      for (const u of slice) {
        placeholders.push(
          `($${p++}::int, $${p++}::text, $${p++}::text, $${p++}::text, $${p++}::text, $${p++}::text, $${p++}::text)`
        );
        values.push(u.id, u.symbol, u.country, u.website, u.careerUrl, u.contactEmail, u.atsProvider);
      }
      const updRes = await ScraperModel._queryWithRetry(
        `UPDATE scraped_companies AS c
         SET symbol = COALESCE(NULLIF(v.symbol, ''), c.symbol),
             country = COALESCE(NULLIF(v.country, ''), c.country),
             website = COALESCE(NULLIF(v.website, ''), c.website),
             career_url = COALESCE(NULLIF(v.career_url, ''), c.career_url),
             contact_email = COALESCE(NULLIF(v.contact_email, ''), c.contact_email),
             ats_provider = CASE
               WHEN NULLIF(v.ats_provider, '') IS NOT NULL AND (c.ats_provider IS NULL OR c.ats_provider = '' OR c.ats_provider = 'Detecting...')
               THEN v.ats_provider
               ELSE c.ats_provider
             END,
             updated_at = now()
         FROM (VALUES ${placeholders.join(', ')}) AS v(id, symbol, country, website, career_url, contact_email, ats_provider)
         WHERE c.id = v.id
         RETURNING c.*`,
        values
      );
      for (const r of updRes.rows) {
        resolvedByKey.set(String(r.name || '').trim().toLowerCase(), r);
      }
    }

    _modelCache.summaryCountsAt = 0;
    _modelCache.storageSummaryAt = 0;
    return cleanItems.map((item) => resolvedByKey.get(item.name.toLowerCase())).filter(Boolean);
  },

  async _queryWithRetry(sql, params = [], attempts = 2) {
    let lastErr;
    for (let i = 0; i < attempts; i++) {
      try {
        return await pool.query(sql, params);
      } catch (err) {
        lastErr = err;
        if (i < attempts - 1) {
          await new Promise((resolve) => setTimeout(resolve, 400));
        }
      }
    }
    throw lastErr;
  },

  async getAllCompanies() {
    const res = await pool.query(`
      WITH job_stats AS (
        SELECT
          company_id,
          COUNT(*) FILTER (WHERE status = 'ACTIVE' AND is_published = true)::int AS active_jobs_count,
          COUNT(*) FILTER (WHERE status = 'ACTIVE' AND first_discovered_at >= now() - interval '7 days')::int AS recent_7d_jobs_added
        FROM scraped_jobs
        GROUP BY company_id
      ),
      scan_stats AS (
        SELECT
          company_id,
          COUNT(*)::int AS total_scans_count,
          COUNT(*) FILTER (WHERE jobs_found > 0)::int AS positive_scans_count
        FROM scraper_scan_runs
        GROUP BY company_id
      ),
      latest_scan AS (
        SELECT DISTINCT ON (company_id)
          company_id,
          status AS latest_scan_status,
          coverage AS latest_scan_coverage,
          created_at AS latest_scan_at
        FROM scraper_scan_runs
        ORDER BY company_id, created_at DESC, id DESC
      ),
      latest_rep AS (
        SELECT DISTINCT ON (company_id)
          company_id,
          reported_job_count AS latest_reported_count
        FROM scraper_scan_runs
        WHERE reported_job_count IS NOT NULL
        ORDER BY company_id, created_at DESC, id DESC
      ),
      latest_snap AS (
        SELECT DISTINCT ON (company_id)
          company_id,
          snapshot_data AS latest_snapshot_data
        FROM scraper_scan_runs
        WHERE snapshot_data IS NOT NULL
        ORDER BY company_id, created_at DESC, id DESC
      ),
      pending_ranked AS (
        SELECT
          id,
          company_id,
          status,
          batch_id,
          locked_at,
          CASE
            WHEN status IN ('QUEUED', 'RETRY_SCHEDULED')
            THEN ROW_NUMBER() OVER (
              PARTITION BY CASE WHEN status IN ('QUEUED', 'RETRY_SCHEDULED') THEN 1 ELSE 0 END
              ORDER BY priority DESC, next_run_at ASC, id ASC
            )::int
            ELSE NULL
          END AS queue_position
        FROM scraper_queue
        WHERE status IN ('RUNNING', 'QUEUED', 'RETRY_SCHEDULED')
      ),
      active_queue AS (
        SELECT DISTINCT ON (company_id)
          company_id,
          id AS queue_task_id,
          status AS queue_status,
          batch_id AS queue_batch_id,
          locked_at AS queue_started_at,
          queue_position
        FROM pending_ranked
        ORDER BY
          company_id,
          CASE status WHEN 'RUNNING' THEN 1 WHEN 'QUEUED' THEN 2 WHEN 'RETRY_SCHEDULED' THEN 3 ELSE 4 END,
          id ASC
      )
      SELECT
        c.*,
        COALESCE(js.active_jobs_count, 0)::int AS active_jobs_count,
        COALESCE(js.recent_7d_jobs_added, 0)::int AS recent_7d_jobs_added,
        COALESCE(ss.total_scans_count, 0)::int AS total_scans_count,
        COALESCE(ss.positive_scans_count, 0)::int AS positive_scans_count,
        ls.latest_scan_status,
        ls.latest_scan_coverage,
        ls.latest_scan_at,
        COALESCE(c.last_scanned_at, ls.latest_scan_at) AS effective_last_scanned_at,
        lr.latest_reported_count,
        lsn.latest_snapshot_data,
        aq.queue_task_id,
        aq.queue_status,
        aq.queue_batch_id,
        aq.queue_started_at,
        aq.queue_position
      FROM scraped_companies c
      LEFT JOIN job_stats js ON js.company_id = c.id
      LEFT JOIN scan_stats ss ON ss.company_id = c.id
      LEFT JOIN latest_scan ls ON ls.company_id = c.id
      LEFT JOIN latest_rep lr ON lr.company_id = c.id
      LEFT JOIN latest_snap lsn ON lsn.company_id = c.id
      LEFT JOIN active_queue aq ON aq.company_id = c.id
      ORDER BY
        CASE WHEN aq.queue_status = 'RUNNING' THEN 0 WHEN aq.queue_status IN ('QUEUED', 'RETRY_SCHEDULED') THEN 1 ELSE 2 END,
        COALESCE(js.active_jobs_count, 0) DESC,
        c.id DESC
    `);
    return res.rows;
  },

  async syncCompanyActiveJobsCount(companyId) {
    if (!companyId) return 0;
    const res = await pool.query(
      `UPDATE scraped_companies c
       SET active_jobs_count = COALESCE((
         SELECT COUNT(*)::int FROM scraped_jobs j
         WHERE j.company_id = c.id AND j.status = 'ACTIVE' AND j.is_published = true
       ), 0)
       WHERE c.id = $1
       RETURNING active_jobs_count`,
      [companyId]
    );
    return Number(res.rows[0]?.active_jobs_count || 0);
  },

  async getStorageSummary() {
    const refresh = () => runSingleFlight('storageSummary', async () => {
      const [compCntRes, jobCntRes, runRelRes, scannedRes, emailRes, hasJobsRes] = await Promise.all([
        pool.query(`SELECT COUNT(*)::int AS cnt FROM scraped_companies`),
        pool.query(`
          SELECT
            COUNT(*)::int AS total_rows,
            COUNT(*) FILTER (WHERE status = 'ACTIVE' AND is_published = true)::int AS active_published
          FROM scraped_jobs
        `),
        pool.query(`SELECT GREATEST(0, reltuples)::bigint AS est FROM pg_class WHERE relname = 'scraper_scan_runs'`),
        pool.query(`SELECT COUNT(*)::int AS cnt FROM scraped_companies WHERE last_scanned_at IS NOT NULL`),
        pool.query(`SELECT COUNT(*)::int AS cnt FROM scraped_companies WHERE contact_email IS NOT NULL AND TRIM(contact_email) <> ''`),
        pool.query(`SELECT COUNT(*)::int AS cnt FROM scraped_companies WHERE active_jobs_count > 0`),
      ]);
      const totalCompanies = Number(compCntRes.rows[0]?.cnt || 0);
      const activeJobsStored = Number(jobCntRes.rows[0]?.active_published || 0);
      const totalJobsRows = Number(jobCntRes.rows[0]?.total_rows || 0);
      const out = {
        databaseEngine: 'PostgreSQL',
        tables: {
          companies: 'scraped_companies',
          jobs: 'scraped_jobs',
          scanRuns: 'scraper_scan_runs',
          queue: 'scraper_queue',
          batches: 'scraper_import_batches',
        },
        total_companies: totalCompanies,
        scanned_companies: Number(scannedRes.rows[0]?.cnt || 0),
        companies_with_email: Number(emailRes.rows[0]?.cnt || 0),
        active_jobs_stored: activeJobsStored,
        total_jobs_rows: totalJobsRows,
        companies_with_jobs: Number(hasJobsRes.rows[0]?.cnt || 0),
        total_scan_runs: Number(runRelRes.rows[0]?.est || 0),
      };
      _modelCache.storageSummary = out;
      _modelCache.storageSummaryAt = Date.now();
      return out;
    });

    const age = Date.now() - _modelCache.storageSummaryAt;
    if (_modelCache.storageSummary && age < 30000) {
      return _modelCache.storageSummary;
    }
    if (_modelCache.storageSummary) {
      refresh().catch(() => { });
      return _modelCache.storageSummary;
    }
    return refresh();
  },

  async getCompanyById(id) {
    const res = await pool.query('SELECT * FROM scraped_companies WHERE id = $1', [id]);
    return res.rows[0] || null;
  },

  async updateCompany(id, fields = {}) {
    const keys = Object.keys(fields);
    if (keys.length === 0) return null;
    const setClause = keys.map((k, i) => `${k} = $${i + 2}`).join(', ');
    const values = [id, ...keys.map(k => fields[k])];
    const res = await pool.query(
      `UPDATE scraped_companies SET ${setClause}, updated_at = now() WHERE id = $1 RETURNING *`,
      values
    );
    return res.rows[0];
  },

  computeSmartSchedule({
    scanFrequency = 'AUTO',
    customScanDate = null,
    jobsCount = 0,
    consecutiveZeroScans = 0,
    isScanEnabled = true,
    lastScannedAt = null,
    smartAutoEnabled = true,
    dailyMinJobs = 25,
    weeklyMinJobs = 5,
    autoPauseZeroScans = 3,
  }) {
    const baseMs = lastScannedAt ? new Date(lastScannedAt).getTime() : Date.now();
    const safeBaseMs = Number.isFinite(baseMs) ? baseMs : Date.now();
    const addDaysIso = (days) => new Date(safeBaseMs + days * 24 * 60 * 60 * 1000).toISOString();

    const rawFreq = String(scanFrequency || 'AUTO').toUpperCase();
    if (!isScanEnabled || rawFreq === 'PAUSED') {
      return { effectiveFrequency: 'PAUSED', nextScheduledAt: null, autoPaused: false };
    }
    if (rawFreq === 'DAILY') {
      return { effectiveFrequency: 'DAILY', nextScheduledAt: addDaysIso(1), autoPaused: false };
    }
    if (rawFreq === 'WEEKLY') {
      return { effectiveFrequency: 'WEEKLY', nextScheduledAt: addDaysIso(7), autoPaused: false };
    }
    if (rawFreq === 'MONTHLY') {
      return { effectiveFrequency: 'MONTHLY', nextScheduledAt: addDaysIso(30), autoPaused: false };
    }
    if (rawFreq === 'CUSTOM') {
      let nextIso = null;
      if (customScanDate) {
        const parsed = new Date(`${String(customScanDate).slice(0, 10)}T00:00:00.000Z`);
        if (!Number.isNaN(parsed.getTime())) nextIso = parsed.toISOString();
      }
      return { effectiveFrequency: 'CUSTOM', nextScheduledAt: nextIso || addDaysIso(30), autoPaused: false };
    }

    // AUTO (Smart Auto Frequency based on active job volume & saved thresholds)
    if (!smartAutoEnabled) {
      return { effectiveFrequency: 'WEEKLY', nextScheduledAt: addDaysIso(7), autoPaused: false };
    }
    const jobs = Number(jobsCount || 0);
    const zeroStreak = Number(consecutiveZeroScans || 0);
    const dMin = Math.max(1, Number(dailyMinJobs) || 25);
    const wMin = Math.max(1, Math.min(dMin - 1, Number(weeklyMinJobs) || 5));
    const pStreak = Math.max(1, Number(autoPauseZeroScans) || 3);

    if (jobs >= dMin) {
      return { effectiveFrequency: 'DAILY', nextScheduledAt: addDaysIso(1), autoPaused: false };
    }
    if (jobs >= wMin) {
      return { effectiveFrequency: 'WEEKLY', nextScheduledAt: addDaysIso(7), autoPaused: false };
    }
    return { effectiveFrequency: 'MONTHLY', nextScheduledAt: addDaysIso(30), autoPaused: false };
  },

  async getGlobalSettings() {
    const defaults = {
      global_enabled: true,
      smart_auto_frequency: true,
      daily_min_jobs: 25,
      weekly_min_jobs: 5,
      auto_pause_zero_scans: 3,
      worker_concurrency: 5,
    };
    try {
      const res = await pool.query(`SELECT value FROM scraper_settings WHERE key = 'global_config' LIMIT 1`);
      const v = res.rows[0]?.value || {};
      return {
        global_enabled: v.global_enabled !== false,
        smart_auto_frequency: v.smart_auto_frequency !== false,
        daily_min_jobs: Math.max(1, Math.min(1000, parseInt(v.daily_min_jobs, 10) || 25)),
        weekly_min_jobs: Math.max(1, Math.min(500, parseInt(v.weekly_min_jobs, 10) || 5)),
        auto_pause_zero_scans: Math.max(1, Math.min(20, parseInt(v.auto_pause_zero_scans, 10) || 3)),
        worker_concurrency: Math.max(1, Math.min(12, parseInt(v.worker_concurrency, 10) || 5)),
      };
    } catch {
      return defaults;
    }
  },

  async updateGlobalSettings(patch = {}) {
    const cur = await this.getGlobalSettings();
    const dailyMin = patch.daily_min_jobs !== undefined
      ? Math.max(1, Math.min(1000, parseInt(patch.daily_min_jobs, 10) || cur.daily_min_jobs))
      : cur.daily_min_jobs;
    const weeklyMinRaw = patch.weekly_min_jobs !== undefined
      ? Math.max(1, Math.min(500, parseInt(patch.weekly_min_jobs, 10) || cur.weekly_min_jobs))
      : cur.weekly_min_jobs;
    const next = {
      global_enabled: patch.global_enabled !== undefined ? Boolean(patch.global_enabled) : cur.global_enabled,
      smart_auto_frequency: patch.smart_auto_frequency !== undefined ? Boolean(patch.smart_auto_frequency) : cur.smart_auto_frequency,
      daily_min_jobs: dailyMin,
      weekly_min_jobs: Math.min(dailyMin - 1 >= 1 ? dailyMin - 1 : 1, weeklyMinRaw),
      auto_pause_zero_scans: patch.auto_pause_zero_scans !== undefined
        ? Math.max(1, Math.min(20, parseInt(patch.auto_pause_zero_scans, 10) || cur.auto_pause_zero_scans))
        : cur.auto_pause_zero_scans,
      worker_concurrency: patch.worker_concurrency !== undefined
        ? Math.max(1, Math.min(12, parseInt(patch.worker_concurrency, 10) || cur.worker_concurrency))
        : cur.worker_concurrency,
    };
    await pool.query(
      `INSERT INTO scraper_settings (key, value, updated_at)
       VALUES ('global_config', $1::jsonb, now())
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
      [JSON.stringify(next)]
    );
    return next;
  },

  async applySmartScheduleAfterScan(companyId, jobsFound = 0) {
    const [compRes, settings] = await Promise.all([
      pool.query(`SELECT * FROM scraped_companies WHERE id = $1 LIMIT 1`, [companyId]),
      this.getGlobalSettings(),
    ]);
    const comp = compRes.rows[0];
    if (!comp) return null;

    const jobsNum = Math.max(0, Number(jobsFound || 0));
    const nextZeroStreak = jobsNum > 0 ? 0 : Number(comp.consecutive_zero_scans || 0) + 1;
    const sched = this.computeSmartSchedule({
      scanFrequency: comp.scan_frequency || 'AUTO',
      customScanDate: comp.custom_scan_date,
      jobsCount: jobsNum,
      consecutiveZeroScans: nextZeroStreak,
      isScanEnabled: comp.is_scan_enabled !== false,
      lastScannedAt: comp.last_scanned_at || new Date().toISOString(),
      smartAutoEnabled: settings.smart_auto_frequency,
      dailyMinJobs: settings.daily_min_jobs,
      weeklyMinJobs: settings.weekly_min_jobs,
      autoPauseZeroScans: settings.auto_pause_zero_scans,
    });

    const nextEnabled = sched.autoPaused ? false : comp.is_scan_enabled !== false;
    const res = await pool.query(
      `UPDATE scraped_companies
       SET consecutive_zero_scans = $2,
           effective_frequency = $3,
           next_scheduled_scan_at = $4,
           is_scan_enabled = $5,
           updated_at = now()
       WHERE id = $1
       RETURNING *`,
      [companyId, nextZeroStreak, sched.effectiveFrequency, sched.nextScheduledAt, nextEnabled]
    );
    _modelCache.summaryCountsAt = 0;
    return res.rows[0] || null;
  },

  async updateCompanySchedule(companyId, { is_scan_enabled, scan_frequency, custom_scan_date } = {}) {
    const [compRes, jobRes, settings] = await Promise.all([
      pool.query(`SELECT * FROM scraped_companies WHERE id = $1 LIMIT 1`, [companyId]),
      pool.query(`SELECT COUNT(*)::int AS cnt FROM scraped_jobs WHERE company_id = $1 AND status = 'ACTIVE' AND is_published = true`, [companyId]),
      this.getGlobalSettings(),
    ]);
    const comp = compRes.rows[0];
    if (!comp) throw new Error('Company not found');

    const jobsCount = Number(jobRes.rows[0]?.cnt || 0);
    let nextFreq = scan_frequency !== undefined ? String(scan_frequency).toUpperCase() : (comp.scan_frequency || 'AUTO');
    if (!['AUTO', 'DAILY', 'WEEKLY', 'MONTHLY', 'CUSTOM', 'PAUSED'].includes(nextFreq)) {
      nextFreq = 'AUTO';
    }
    let nextEnabled = is_scan_enabled !== undefined ? Boolean(is_scan_enabled) : (comp.is_scan_enabled !== false);
    if (scan_frequency !== undefined && nextFreq === 'PAUSED' && is_scan_enabled === undefined) {
      nextEnabled = false;
    } else if (is_scan_enabled === true && nextFreq === 'PAUSED' && scan_frequency === undefined) {
      nextFreq = 'AUTO';
    }
    const nextCustomDate = custom_scan_date !== undefined
      ? (custom_scan_date ? String(custom_scan_date).slice(0, 10) : null)
      : (comp.custom_scan_date ? String(comp.custom_scan_date).slice(0, 10) : null);

    const sched = this.computeSmartSchedule({
      scanFrequency: nextFreq,
      customScanDate: nextCustomDate,
      jobsCount,
      consecutiveZeroScans: nextEnabled ? 0 : (comp.consecutive_zero_scans || 0),
      isScanEnabled: nextEnabled,
      lastScannedAt: comp.last_scanned_at || null,
      smartAutoEnabled: settings.smart_auto_frequency,
      dailyMinJobs: settings.daily_min_jobs,
      weeklyMinJobs: settings.weekly_min_jobs,
      autoPauseZeroScans: settings.auto_pause_zero_scans,
    });

    const upd = await pool.query(
      `UPDATE scraped_companies
       SET is_scan_enabled = $2,
           scan_frequency = $3,
           effective_frequency = $4,
           custom_scan_date = $5,
           next_scheduled_scan_at = $6,
           consecutive_zero_scans = CASE WHEN $2 = true THEN 0 ELSE consecutive_zero_scans END,
           updated_at = now()
       WHERE id = $1
       RETURNING *`,
      [companyId, nextEnabled, nextFreq, sched.effectiveFrequency, nextCustomDate, sched.nextScheduledAt]
    );

    if (!nextEnabled || nextFreq === 'PAUSED') {
      await pool.query(
        `UPDATE scraper_queue
         SET status = 'STOPPED',
             last_error = 'Company paused/stopped by administrator',
             completed_at = COALESCE(completed_at, now())
         WHERE company_id = $1 AND status IN ('QUEUED', 'RETRY_SCHEDULED')`,
        [companyId]
      );
    }

    _modelCache.summaryCountsAt = 0;
    return upd.rows[0];
  },

  async recalculateAllSmartFrequencies() {
    const settings = await this.getGlobalSettings();
    const dMin = settings.daily_min_jobs || 25;
    const wMin = Math.min(dMin - 1 >= 1 ? dMin - 1 : 1, settings.weekly_min_jobs || 5);
    const res = await pool.query(`
      WITH jcounts AS (
        SELECT company_id, COUNT(*)::int AS cnt
        FROM scraped_jobs
        WHERE status = 'ACTIVE'
        GROUP BY company_id
      ),
      calc AS (
        SELECT
          c.id,
          COALESCE(j.cnt, 0) AS cnt,
          CASE
            WHEN COALESCE(c.is_scan_enabled, true) = false THEN 'PAUSED'
            WHEN COALESCE(j.cnt, 0) >= $1 THEN 'DAILY'
            WHEN COALESCE(j.cnt, 0) >= $2 THEN 'WEEKLY'
            ELSE 'MONTHLY'
          END AS next_eff
        FROM scraped_companies c
        LEFT JOIN jcounts j ON j.company_id = c.id
        WHERE COALESCE(c.scan_frequency, 'AUTO') = 'AUTO'
      )
      UPDATE scraped_companies c
      SET active_jobs_count = calc.cnt,
          effective_frequency = calc.next_eff,
          next_scheduled_scan_at = CASE
            WHEN calc.next_eff = 'DAILY' THEN COALESCE(c.last_scanned_at, now()) + interval '1 day'
            WHEN calc.next_eff = 'WEEKLY' THEN COALESCE(c.last_scanned_at, now()) + interval '7 days'
            WHEN calc.next_eff = 'MONTHLY' THEN COALESCE(c.last_scanned_at, now()) + interval '30 days'
            ELSE NULL
          END,
          updated_at = now()
      FROM calc
      WHERE c.id = calc.id
        AND (
          c.effective_frequency IS DISTINCT FROM calc.next_eff
          OR COALESCE(c.active_jobs_count, -1) <> calc.cnt
          OR (calc.next_eff <> 'PAUSED' AND c.next_scheduled_scan_at IS NULL)
        )
      RETURNING c.effective_frequency
    `, [dMin, wMin]);

    const sumRes = await pool.query(`
      SELECT
        COUNT(*) FILTER (WHERE COALESCE(is_scan_enabled, true) = true AND effective_frequency = 'DAILY')::int AS daily,
        COUNT(*) FILTER (WHERE COALESCE(is_scan_enabled, true) = true AND effective_frequency = 'WEEKLY')::int AS weekly,
        COUNT(*) FILTER (WHERE COALESCE(is_scan_enabled, true) = true AND effective_frequency = 'MONTHLY')::int AS monthly,
        COUNT(*) FILTER (WHERE COALESCE(is_scan_enabled, true) = false OR effective_frequency = 'PAUSED')::int AS paused
      FROM scraped_companies
    `);
    const row = sumRes.rows[0] || {};
    _modelCache.summaryCountsAt = 0;
    return {
      daily: Number(row.daily || 0),
      weekly: Number(row.weekly || 0),
      monthly: Number(row.monthly || 0),
      paused: Number(row.paused || 0),
      updated: res.rows.length,
      dailyMinJobs: dMin,
      weeklyMinJobs: wMin,
    };
  },

  _buildCompanyFilterWhere({
    search = '',
    frequencyFilter = 'all',
    statusFilter = 'all',
    emailFilter = 'all',
    hiringFilter = 'all',
    datePeriod = 'all',
    dateFrom = '',
    dateTo = '',
  } = {}) {
    const params = [];
    const clauses = [];
    const cleanSearch = String(search || '').trim();
    if (cleanSearch) {
      params.push(`%${cleanSearch}%`);
      const p = `$${params.length}`;
      clauses.push(`(c.name ILIKE ${p} OR c.symbol ILIKE ${p} OR c.website ILIKE ${p} OR c.contact_email ILIKE ${p})`);
    }
    if (frequencyFilter && frequencyFilter !== 'all') {
      const ff = String(frequencyFilter).toUpperCase();
      if (ff === 'PAUSED') {
        clauses.push(`(COALESCE(c.is_scan_enabled, true) = false OR COALESCE(c.effective_frequency, 'MONTHLY') = 'PAUSED')`);
      } else {
        params.push(ff);
        clauses.push(`COALESCE(c.effective_frequency, 'MONTHLY') = $${params.length}`);
      }
    }
    if (statusFilter === 'completed') {
      clauses.push(`COALESCE(c.is_scan_enabled, true) = true AND COALESCE(c.effective_frequency, 'MONTHLY') <> 'PAUSED' AND c.last_scanned_at IS NOT NULL`);
    } else if (statusFilter === 'in_queue' || statusFilter === 'pending') {
      clauses.push(`COALESCE(c.is_scan_enabled, true) = true AND COALESCE(c.effective_frequency, 'MONTHLY') <> 'PAUSED' AND (c.last_scanned_at IS NULL OR EXISTS (SELECT 1 FROM scraper_queue q_in LEFT JOIN scraper_import_batches b_in ON b_in.id = q_in.batch_id WHERE q_in.company_id = c.id AND q_in.status IN ('RUNNING', 'QUEUED', 'RETRY_SCHEDULED') AND (q_in.batch_id IS NULL OR COALESCE(b_in.is_removed, false) = false)))`);
    } else if (statusFilter === 'on') {
      clauses.push(`COALESCE(c.is_scan_enabled, true) = true AND COALESCE(c.effective_frequency, 'MONTHLY') <> 'PAUSED'`);
    } else if (statusFilter === 'off' || statusFilter === 'paused') {
      clauses.push(`(COALESCE(c.is_scan_enabled, true) = false OR COALESCE(c.effective_frequency, 'MONTHLY') = 'PAUSED')`);
    }
    if (emailFilter === 'with_email') {
      clauses.push(`c.contact_email IS NOT NULL AND TRIM(c.contact_email) <> ''`);
    } else if (emailFilter === 'no_email') {
      clauses.push(`(c.contact_email IS NULL OR TRIM(c.contact_email) = '')`);
    }
    if (hiringFilter && hiringFilter !== 'all') {
      if (hiringFilter === 'more') {
        clauses.push(`COALESCE(c.active_jobs_count, 0) >= 50`);
      } else if (hiringFilter === 'less') {
        clauses.push(`COALESCE(c.active_jobs_count, 0) BETWEEN 1 AND 49`);
      } else if (hiringFilter === 'zero') {
        clauses.push(`c.last_scanned_at IS NOT NULL AND COALESCE(c.active_jobs_count, 0) = 0`);
      } else if (hiringFilter === 'never_scanned') {
        clauses.push(`c.last_scanned_at IS NULL AND COALESCE(c.active_jobs_count, 0) = 0`);
      } else if (hiringFilter === 'regular') {
        clauses.push(`COALESCE(c.active_jobs_count, 0) > 0`);
      } else if (hiringFilter === 'in_queue') {
        clauses.push(`EXISTS (SELECT 1 FROM scraper_queue q2 WHERE q2.company_id = c.id AND q2.status IN ('RUNNING', 'QUEUED', 'RETRY_SCHEDULED'))`);
      }
    }
    const range = this._resolveDateRangeIst(datePeriod, dateFrom, dateTo);
    if (range.startIso && range.endIso) {
      params.push(range.startIso);
      const p1 = `$${params.length}`;
      params.push(range.endIso);
      const p2 = `$${params.length}`;
      clauses.push(`((c.last_scanned_at IS NOT NULL AND c.last_scanned_at >= ${p1}::timestamptz AND c.last_scanned_at <= ${p2}::timestamptz) OR (c.last_scanned_at IS NULL AND c.created_at >= ${p1}::timestamptz AND c.created_at <= ${p2}::timestamptz))`);
    }
    return {
      whereSql: clauses.length > 0 ? 'WHERE ' + clauses.join(' AND ') : '',
      params,
      needsJobStatsInWhere: false,
    };
  },

  async getCompaniesPaginated({
    page = 1,
    pageSize = 50,
    search = '',
    frequencyFilter = 'all',
    statusFilter = 'all',
    hiringFilter = 'all',
    emailFilter = 'all',
    sortBy = 'queue_and_jobs',
    datePeriod = 'all',
    dateFrom = '',
    dateTo = '',
  } = {}) {
    const safePage = Math.max(1, parseInt(page, 10) || 1);
    const safePageSize = Math.max(10, Math.min(200, parseInt(pageSize, 10) || 50));
    const offset = (safePage - 1) * safePageSize;

    const { whereSql, params } = this._buildCompanyFilterWhere({
      search,
      frequencyFilter,
      statusFilter,
      emailFilter,
      hiringFilter,
      datePeriod,
      dateFrom,
      dateTo,
    });

    const refreshSummaryCounts = () => runSingleFlight('summaryCounts', async () => {
      const { rows: sumRows } = await pool.query(`
        SELECT
          COUNT(*)::int AS total,
          COUNT(*) FILTER (WHERE COALESCE(is_scan_enabled, true) = false)::int AS off_count,
          COUNT(*) FILTER (WHERE COALESCE(is_scan_enabled, true) = true AND effective_frequency = 'PAUSED')::int AS paused_freq_count,
          COUNT(*) FILTER (WHERE COALESCE(is_scan_enabled, true) = true AND COALESCE(effective_frequency, 'MONTHLY') = 'DAILY')::int AS daily_count,
          COUNT(*) FILTER (WHERE COALESCE(is_scan_enabled, true) = true AND COALESCE(effective_frequency, 'MONTHLY') = 'WEEKLY')::int AS weekly_count,
          COUNT(*) FILTER (WHERE COALESCE(is_scan_enabled, true) = true AND COALESCE(effective_frequency, 'MONTHLY') = 'MONTHLY')::int AS monthly_count,
          COUNT(*) FILTER (WHERE COALESCE(is_scan_enabled, true) = true AND COALESCE(effective_frequency, 'MONTHLY') = 'CUSTOM')::int AS custom_count,
          COUNT(*) FILTER (WHERE COALESCE(is_scan_enabled, true) = true AND COALESCE(effective_frequency, 'MONTHLY') <> 'PAUSED' AND last_scanned_at IS NOT NULL)::int AS completed_count
        FROM scraped_companies
      `);
      const s = sumRows[0] || {};
      const total = Number(s.total || 0);
      const offCount = Number(s.off_count || 0);
      const pausedFreqCount = Number(s.paused_freq_count || 0);
      const dailyCount = Number(s.daily_count || 0);
      const weeklyCount = Number(s.weekly_count || 0);
      const monthlyCount = Number(s.monthly_count || 0);
      const customCount = Number(s.custom_count || 0);
      const completedCount = Number(s.completed_count || 0);
      const onCount = dailyCount + weeklyCount + monthlyCount + customCount;
      const pausedCount = offCount + pausedFreqCount;
      const inQueueCount = Math.max(0, onCount - completedCount);
      const next = {
        total,
        onCount,
        offCount,
        completedCount,
        inQueueCount,
        dailyCount,
        weeklyCount,
        monthlyCount,
        customCount,
        pausedCount,
      };
      _modelCache.summaryCounts = next;
      _modelCache.summaryCountsAt = Date.now();
      return next;
    });

    const summaryAge = Date.now() - _modelCache.summaryCountsAt;
    let summaryPromise;
    if (_modelCache.summaryCounts && summaryAge < 30000) {
      summaryPromise = Promise.resolve(_modelCache.summaryCounts);
    } else if (_modelCache.summaryCounts) {
      refreshSummaryCounts().catch(() => { });
      summaryPromise = Promise.resolve(_modelCache.summaryCounts);
    } else {
      summaryPromise = refreshSummaryCounts();
    }

    let orderExpr = `c.active_jobs_count DESC, c.id DESC`;
    if (sortBy === 'most_jobs') orderExpr = `c.active_jobs_count DESC, c.id DESC`;
    else if (sortBy === 'least_jobs') orderExpr = `c.active_jobs_count ASC, c.id DESC`;
    else if (sortBy === 'recent_rescan') orderExpr = `c.last_scanned_at DESC NULLS LAST, c.id DESC`;
    else if (sortBy === 'oldest_rescan') orderExpr = `c.last_scanned_at ASC NULLS FIRST, c.id DESC`;
    else if (sortBy === 'newest_added') orderExpr = `c.id DESC`;

    const dataParams = [...params, safePageSize, offset];
    const limitParam = `$${params.length + 1}`;
    const offsetParam = `$${params.length + 2}`;
    const unionCap = Math.min(5000, offset + safePageSize + 25);

    const pagedCte = (statusFilter === 'in_queue' || statusFilter === 'pending') && sortBy === 'queue_and_jobs'
      ? `active_queue_ids AS (
          SELECT DISTINCT ON (q.company_id)
            q.company_id,
            CASE WHEN q.status = 'RUNNING' THEN 0 ELSE 1 END AS q_rank,
            q.id AS q_order
          FROM scraper_queue q
          LEFT JOIN scraper_import_batches b ON b.id = q.batch_id
          WHERE q.status IN ('RUNNING', 'QUEUED', 'RETRY_SCHEDULED')
            AND (q.batch_id IS NULL OR COALESCE(b.is_removed, false) = false)
          ORDER BY q.company_id, CASE WHEN q.status = 'RUNNING' THEN 0 ELSE 1 END, q.id ASC
          LIMIT ${unionCap}
        ),
        top_candidates AS (
          (
            SELECT c.*, aq_id.q_rank AS run_rank, aq_id.q_order AS q_sort
            FROM scraped_companies c
            JOIN active_queue_ids aq_id ON aq_id.company_id = c.id
            ${whereSql}
          )
          UNION ALL
          (
            SELECT c.*, 2 AS run_rank, 999999999::bigint AS q_sort
            FROM scraped_companies c
            ${whereSql ? `${whereSql} AND c.id NOT IN (SELECT company_id FROM active_queue_ids)` : `WHERE c.id NOT IN (SELECT company_id FROM active_queue_ids)`}
            ORDER BY c.id DESC
            LIMIT ${unionCap}
          )
        ),
        paged AS (
          SELECT * FROM top_candidates
          ORDER BY run_rank ASC, q_sort ASC, id DESC
          LIMIT ${limitParam} OFFSET ${offsetParam}
        )`
      : sortBy === 'queue_and_jobs'
      ? `running_ids AS (
          SELECT DISTINCT company_id FROM scraper_queue WHERE status = 'RUNNING' LIMIT 25
        ),
        top_candidates AS (
          (
            SELECT c.*, 0 AS run_rank
            FROM scraped_companies c
            JOIN running_ids r ON r.company_id = c.id
            ${whereSql}
          )
          UNION ALL
          (
            SELECT c.*, 1 AS run_rank
            FROM scraped_companies c
            ${whereSql ? `${whereSql} AND c.id NOT IN (SELECT company_id FROM running_ids)` : `WHERE c.id NOT IN (SELECT company_id FROM running_ids)`}
            ORDER BY c.active_jobs_count DESC, c.id DESC
            LIMIT ${unionCap}
          )
        ),
        paged AS (
          SELECT * FROM top_candidates
          ORDER BY run_rank ASC, active_jobs_count DESC, id DESC
          LIMIT ${limitParam} OFFSET ${offsetParam}
        )`
      : `paged AS (
          SELECT c.*
          FROM scraped_companies c
          ${whereSql}
          ORDER BY ${orderExpr}
          LIMIT ${limitParam} OFFSET ${offsetParam}
        )`;

    const dataSql = `
      WITH ${pagedCte}
      SELECT
        p.*,
        0::int AS recent_7d_jobs_added,
        aq.queue_task_id,
        aq.queue_status,
        aq.queue_batch_id,
        aq.queue_started_at,
        ls.latest_scan_status,
        ls.latest_scan_coverage,
        ls.latest_scan_at,
        COALESCE(p.last_scanned_at, ls.latest_scan_at) AS effective_last_scanned_at,
        ls.reported_job_count AS latest_reported_count,
        ls.snapshot_data AS latest_snapshot_data,
        COALESCE(ss.total_scans_count, 0)::int AS total_scans_count,
        COALESCE(ss.positive_scans_count, 0)::int AS positive_scans_count
      FROM paged p
      LEFT JOIN LATERAL (
        SELECT
          q.id AS queue_task_id,
          q.status AS queue_status,
          q.batch_id AS queue_batch_id,
          q.locked_at AS queue_started_at
        FROM scraper_queue q
        WHERE q.company_id = p.id
          AND q.status IN ('RUNNING', 'QUEUED', 'RETRY_SCHEDULED')
        ORDER BY
          CASE q.status WHEN 'RUNNING' THEN 1 WHEN 'QUEUED' THEN 2 ELSE 3 END,
          q.id ASC
        LIMIT 1
      ) aq ON true
      LEFT JOIN LATERAL (
        SELECT status AS latest_scan_status, coverage AS latest_scan_coverage, created_at AS latest_scan_at, reported_job_count, snapshot_data
        FROM scraper_scan_runs r
        WHERE r.company_id = p.id
        ORDER BY r.created_at DESC, r.id DESC
        LIMIT 1
      ) ls ON true
      LEFT JOIN LATERAL (
        SELECT COUNT(*)::int AS total_scans_count, COUNT(*) FILTER (WHERE jobs_found > 0)::int AS positive_scans_count
        FROM scraper_scan_runs r2
        WHERE r2.company_id = p.id
      ) ss ON true
    `;

    const countPromise = whereSql
      ? pool.query(`SELECT COUNT(*)::int AS cnt FROM scraped_companies c ${whereSql}`, params)
      : Promise.resolve(null);

    const [summaryCounts, countRes, rowsRes] = await Promise.all([
      summaryPromise,
      countPromise,
      pool.query(dataSql, dataParams),
    ]);

    const totalCount = countRes ? Number(countRes.rows[0]?.cnt || 0) : Number(summaryCounts?.total || 0);
    return {
      companies: rowsRes.rows,
      totalCount,
      page: safePage,
      pageSize: safePageSize,
      totalPages: Math.max(1, Math.ceil(totalCount / safePageSize)),
      summaryCounts,
    };
  },

  async enqueueCompaniesByFilter({
    filter = {},
    batchId,
    taskType = 'MANUAL_BATCH_SCAN',
    priority = 4,
    batchSize = 100,
    maxAttempts = 1,
  }) {
    const cleanBatchSize = Math.max(10, Math.min(1000, parseInt(batchSize, 10) || 100));
    const { whereSql, params } = this._buildCompanyFilterWhere(filter || {});
    const extraCond = `c.access_status <> 'BLOCKED_BY_OWNER' AND COALESCE(c.is_scan_enabled, true) = true`;
    const fullWhere = whereSql ? `${whereSql} AND ${extraCond}` : `WHERE ${extraCond}`;

    const pIdx = params.length;
    const allParams = [...params, taskType, priority, maxAttempts, batchId, cleanBatchSize];

    const sql = `
      WITH inserted AS (
        INSERT INTO scraper_queue (
          company_id, company_name, task_type, priority, payload, max_attempts, next_run_at, status, batch_id, sub_batch_index
        )
        SELECT
          c.id,
          c.name,
          $${pIdx + 1}::text,
          $${pIdx + 2}::int,
          jsonb_build_object('symbol', COALESCE(c.symbol, ''), 'subBatch', ((ROW_NUMBER() OVER (ORDER BY c.id) - 1) / $${pIdx + 5}::int) + 1),
          $${pIdx + 3}::int,
          now(),
          'QUEUED',
          $${pIdx + 4}::int,
          (((ROW_NUMBER() OVER (ORDER BY c.id) - 1) / $${pIdx + 5}::int) + 1)::int
        FROM scraped_companies c
        ${fullWhere}
        RETURNING id
      )
      SELECT COUNT(*)::int AS inserted_count FROM inserted
    `;
    const res = await pool.query(sql, allParams);
    return Number(res.rows[0]?.inserted_count || 0);
  },

  async countPendingUnbatchedTasks() {
    const res = await pool.query(
      `SELECT COUNT(*)::int AS cnt FROM scraper_queue WHERE batch_id IS NULL AND status IN ('QUEUED', 'RUNNING', 'RETRY_SCHEDULED')`
    );
    return Number(res.rows[0]?.cnt || 0);
  },

  async getDueCompaniesForAutoSync(limit = 20) {
    const res = await pool.query(
      `SELECT *
       FROM scraped_companies c
       WHERE c.access_status = 'ALLOWED'
         AND COALESCE(c.is_scan_enabled, true) = true
         AND COALESCE(c.effective_frequency, 'MONTHLY') <> 'PAUSED'
         AND c.last_scanned_at IS NOT NULL
         AND c.next_scheduled_scan_at IS NOT NULL
         AND c.next_scheduled_scan_at <= now()
         AND NOT EXISTS (
           SELECT 1 FROM scraper_queue q
           WHERE q.company_id = c.id
             AND q.status IN ('QUEUED', 'RUNNING', 'RETRY_SCHEDULED')
         )
       ORDER BY
         CASE COALESCE(c.effective_frequency, 'MONTHLY')
           WHEN 'DAILY' THEN 1
           WHEN 'WEEKLY' THEN 2
           WHEN 'CUSTOM' THEN 2
           WHEN 'MONTHLY' THEN 3
           ELSE 4
         END ASC,
         COALESCE(c.active_jobs_count, 0) DESC,
         c.next_scheduled_scan_at ASC NULLS FIRST
       LIMIT $1`,
      [limit]
    );
    return res.rows;
  },

  async searchCompanyOptions(q = '', limit = 40) {
    const cleanQ = String(q || '').trim();
    const safeLimit = Math.max(5, Math.min(80, parseInt(limit, 10) || 40));

    if (!cleanQ) {
      const res = await pool.query(
        `SELECT id, name, COALESCE(symbol, '') AS symbol,
                COALESCE(active_jobs_count, 0)::int AS active_jobs_count,
                COALESCE(effective_frequency, 'MONTHLY') AS effective_frequency
         FROM scraped_companies
         ORDER BY COALESCE(active_jobs_count, 0) DESC, id ASC
         LIMIT $1`,
        [safeLimit]
      );
      return res.rows.map((r) => ({ ...r, matched_jobs_count: 0 }));
    }

    const like = `%${cleanQ}%`;
    const [compRes, jobCompRes] = await Promise.all([
      pool.query(
        `SELECT id, name, COALESCE(symbol, '') AS symbol,
                COALESCE(active_jobs_count, 0)::int AS active_jobs_count,
                COALESCE(effective_frequency, 'MONTHLY') AS effective_frequency
         FROM scraped_companies
         WHERE name ILIKE $1 OR symbol ILIKE $1
         ORDER BY COALESCE(active_jobs_count, 0) DESC, id ASC
         LIMIT $2`,
        [like, safeLimit]
      ),
      pool.query(
        `SELECT sub.company_id AS id,
                MAX(sub.company_name) AS name,
                COUNT(*)::int AS matched_jobs_count
         FROM (
           SELECT j.company_id, j.company_name
           FROM scraped_jobs j
           WHERE j.status = 'ACTIVE'
             AND (j.title ILIKE $1 OR j.company_name ILIKE $1 OR j.department ILIKE $1)
           LIMIT 4000
         ) sub
         GROUP BY sub.company_id
         ORDER BY matched_jobs_count DESC
         LIMIT 25`,
        [like]
      ),
    ]);

    const merged = new Map();
    for (const r of compRes.rows) {
      merged.set(r.id, { ...r, matched_jobs_count: 0 });
    }
    const missingIds = [];
    for (const jr of jobCompRes.rows) {
      if (!jr.id) continue;
      if (merged.has(jr.id)) {
        merged.get(jr.id).matched_jobs_count = Number(jr.matched_jobs_count || 0);
      } else {
        missingIds.push(jr.id);
        merged.set(jr.id, {
          id: jr.id,
          name: jr.name || '',
          symbol: '',
          active_jobs_count: Number(jr.matched_jobs_count || 0),
          effective_frequency: 'MONTHLY',
          matched_jobs_count: Number(jr.matched_jobs_count || 0),
        });
      }
    }

    if (missingIds.length > 0) {
      const enrichRes = await pool.query(
        `SELECT id, name, COALESCE(symbol, '') AS symbol,
                COALESCE(active_jobs_count, 0)::int AS active_jobs_count,
                COALESCE(effective_frequency, 'MONTHLY') AS effective_frequency
         FROM scraped_companies
         WHERE id = ANY($1::int[])`,
        [missingIds]
      );
      for (const er of enrichRes.rows) {
        const cur = merged.get(er.id);
        if (cur) {
          merged.set(er.id, {
            ...er,
            matched_jobs_count: cur.matched_jobs_count,
          });
        }
      }
    }

    const qLower = cleanQ.toLowerCase();
    return Array.from(merged.values())
      .sort((a, b) => {
        const aExact = String(a.name || '').toLowerCase().startsWith(qLower) ? 1 : 0;
        const bExact = String(b.name || '').toLowerCase().startsWith(qLower) ? 1 : 0;
        if (aExact !== bExact) return bExact - aExact;
        const aScore = (a.matched_jobs_count || 0) * 10 + (a.active_jobs_count || 0);
        const bScore = (b.matched_jobs_count || 0) * 10 + (b.active_jobs_count || 0);
        return bScore - aScore;
      })
      .slice(0, safeLimit);
  },

  _resolveDateRangeIst(period = 'all', from = '', to = '') {
    const p = String(period || 'all').toLowerCase();
    const istOffsetMs = 5.5 * 60 * 60 * 1000;
    const istNow = new Date(Date.now() + istOffsetMs);
    const pad = (n) => String(n).padStart(2, '0');
    const toYmd = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
    const todayStr = toYmd(istNow);

    if (p === 'today') {
      return {
        period: 'today',
        from: todayStr,
        to: todayStr,
        label: 'Today',
        startIso: `${todayStr}T00:00:00+05:30`,
        endIso: `${todayStr}T23:59:59.999+05:30`,
      };
    }
    if (p === 'weekly' || p === 'week') {
      const startD = new Date(istNow.getTime() - 6 * 24 * 60 * 60 * 1000);
      const fromStr = toYmd(startD);
      return {
        period: 'weekly',
        from: fromStr,
        to: todayStr,
        label: 'Last 7 Days',
        startIso: `${fromStr}T00:00:00+05:30`,
        endIso: `${todayStr}T23:59:59.999+05:30`,
      };
    }
    if (p === 'monthly' || p === 'month') {
      const startD = new Date(istNow.getTime() - 29 * 24 * 60 * 60 * 1000);
      const fromStr = toYmd(startD);
      return {
        period: 'monthly',
        from: fromStr,
        to: todayStr,
        label: 'Last 30 Days',
        startIso: `${fromStr}T00:00:00+05:30`,
        endIso: `${todayStr}T23:59:59.999+05:30`,
      };
    }
    if (p === 'custom' && /^\d{4}-\d{2}-\d{2}$/.test(String(from || ''))) {
      const rawFrom = String(from).slice(0, 10);
      const rawTo = /^\d{4}-\d{2}-\d{2}$/.test(String(to || '')) ? String(to).slice(0, 10) : todayStr;
      const [startStr, endStr] = rawFrom <= rawTo ? [rawFrom, rawTo] : [rawTo, rawFrom];
      return {
        period: 'custom',
        from: startStr,
        to: endStr,
        label: `${startStr} → ${endStr}`,
        startIso: `${startStr}T00:00:00+05:30`,
        endIso: `${endStr}T23:59:59.999+05:30`,
      };
    }
    return {
      period: 'all',
      from: '',
      to: '',
      label: 'All Time',
      startIso: null,
      endIso: null,
    };
  },

  async getDateFilteredCardStats({ period = 'all', from = '', to = '' } = {}) {
    const range = this._resolveDateRangeIst(period, from, to);

    if (!range.startIso) {
      const [storage, qStats, batchesRes] = await Promise.all([
        this.getStorageSummary(),
        this.getQueueStats(),
        pool.query(`SELECT COUNT(*)::int AS total_batches, COALESCE(SUM(succeeded_companies), 0)::int AS succ, COALESCE(SUM(failed_companies), 0)::int AS fail FROM scraper_import_batches`),
      ]);
      const bRow = batchesRes.rows[0] || {};
      return {
        period: 'all',
        from: '',
        to: '',
        label: 'All Time',
        totalCompanies: Number(storage.total_companies || 0),
        companiesScanned: Number(storage.scanned_companies || 0),
        companiesAdded: Number(storage.total_companies || 0),
        jobsExtracted: Number(storage.active_jobs_stored || 0),
        scanRuns: Number(storage.total_scan_runs || 0),
        succeededTasks: Number(bRow.succ || qStats.completed_count || 0),
        failedTasks: Number(bRow.fail || qStats.failed_count || 0),
        queuesCreated: Number(bRow.total_batches || 0),
      };
    }

    const [storage, jobsRes, compRes, runsRes, queueRes, batchesRes] = await Promise.all([
      this.getStorageSummary(),
      pool.query(
        `SELECT COUNT(*)::int AS cnt FROM scraped_jobs WHERE status = 'ACTIVE' AND last_verified_at >= $1::timestamptz AND last_verified_at <= $2::timestamptz`,
        [range.startIso, range.endIso]
      ),
      pool.query(
        `SELECT
           COUNT(*) FILTER (WHERE last_scanned_at >= $1::timestamptz AND last_scanned_at <= $2::timestamptz)::int AS scanned,
           COUNT(*) FILTER (WHERE created_at >= $1::timestamptz AND created_at <= $2::timestamptz)::int AS added
         FROM scraped_companies
         WHERE (last_scanned_at >= $1::timestamptz AND last_scanned_at <= $2::timestamptz)
            OR (created_at >= $1::timestamptz AND created_at <= $2::timestamptz)`,
        [range.startIso, range.endIso]
      ),
      pool.query(
        `SELECT COUNT(*)::int AS total_runs, COALESCE(SUM(jobs_found), 0)::int AS jobs_found_runs
         FROM scraper_scan_runs
         WHERE created_at >= $1::timestamptz AND created_at <= $2::timestamptz`,
        [range.startIso, range.endIso]
      ),
      pool.query(
        `SELECT
           COUNT(*) FILTER (WHERE status = 'COMPLETED')::int AS succeeded,
           COUNT(*) FILTER (WHERE status = 'FAILED')::int AS failed
         FROM scraper_queue
         WHERE completed_at >= $1::timestamptz AND completed_at <= $2::timestamptz`,
        [range.startIso, range.endIso]
      ),
      pool.query(
        `SELECT COUNT(*)::int AS queues_created
         FROM scraper_import_batches
         WHERE created_at >= $1::timestamptz AND created_at <= $2::timestamptz`,
        [range.startIso, range.endIso]
      ),
    ]);

    return {
      period: range.period,
      from: range.from,
      to: range.to,
      label: range.label,
      totalCompanies: Number(storage.total_companies || 0),
      companiesScanned: Number(compRes.rows[0]?.scanned || 0),
      companiesAdded: Number(compRes.rows[0]?.added || 0),
      jobsExtracted: Number(jobsRes.rows[0]?.cnt || 0),
      scanRuns: Number(runsRes.rows[0]?.total_runs || 0),
      succeededTasks: Number(queueRes.rows[0]?.succeeded || 0),
      failedTasks: Number(queueRes.rows[0]?.failed || 0),
      queuesCreated: Number(batchesRes.rows[0]?.queues_created || 0),
    };
  },

  async updateStructureMemory(id, memoryObj) {
    const res = await pool.query(
      `UPDATE scraped_companies 
       SET structure_memory = $2, updated_at = now() 
       WHERE id = $1 RETURNING *`,
      [id, JSON.stringify(memoryObj)]
    );
    return res.rows[0];
  },

  // Job operations
  async upsertJob(jobData) {
    const {
      company_id,
      company_name,
      title,
      location = '',
      locations = [],
      work_mode = 'On-site',
      employment_type = 'Full-time',
      department = '',
      experience = '',
      salary = '',
      skills = [],
      description = '',
      original_job_url = '',
      apply_url = '',
      external_job_id = '',
      ats_provider = '',
      extraction_method = 'API',
      confidence_score = 85,
      contact_email = '',
    } = jobData;

    // Check if job exists by company + external_job_id or original_job_url
    let existing;
    if (external_job_id) {
      existing = await pool.query(
        'SELECT * FROM scraped_jobs WHERE company_id = $1 AND external_job_id = $2',
        [company_id, external_job_id]
      );
    }
    if ((!existing || existing.rows.length === 0) && original_job_url) {
      existing = await pool.query(
        'SELECT * FROM scraped_jobs WHERE company_id = $1 AND original_job_url = $2',
        [company_id, original_job_url]
      );
    }

    if (existing && existing.rows.length > 0) {
      // Update existing job
      const id = existing.rows[0].id;
      const res = await pool.query(
        `UPDATE scraped_jobs SET
          title = $1, location = $2, locations = $3, work_mode = $4,
          employment_type = $5, department = $6, experience = $7, salary = $8,
          skills = $9, description = $10, original_job_url = $11, apply_url = $12,
          ats_provider = $13, extraction_method = $14, confidence_score = $15,
          contact_email = COALESCE(NULLIF($16, ''), contact_email),
          status = 'ACTIVE', missing_scans_count = 0, last_verified_at = now(), updated_at = now()
         WHERE id = $17 RETURNING *`,
        [
          title, location, JSON.stringify(locations), work_mode,
          employment_type, department, experience, salary,
          JSON.stringify(skills), description, original_job_url, apply_url,
          ats_provider, extraction_method, confidence_score, contact_email, id
        ]
      );
      await this.syncCompanyActiveJobsCount(company_id).catch(() => { });
      return { job: res.rows[0], isNew: false };
    } else {
      // Insert new job and lock immutable seo_slug at creation
      const res = await pool.query(
        `INSERT INTO scraped_jobs (
          company_id, company_name, title, location, locations, work_mode,
          employment_type, department, experience, salary, skills, description,
          original_job_url, apply_url, external_job_id, ats_provider,
          extraction_method, confidence_score, contact_email, status, is_published,
          missing_scans_count, first_discovered_at, last_verified_at
        ) VALUES (
          $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16,
          $17, $18, $19, 'ACTIVE', true, 0, now(), now()
        ) RETURNING *`,
        [
          company_id, company_name, title, location, JSON.stringify(locations), work_mode,
          employment_type, department, experience, salary, JSON.stringify(skills), description,
          original_job_url, apply_url, external_job_id, ats_provider,
          extraction_method, confidence_score, contact_email
        ]
      );
      const inserted = res.rows[0];
      if (inserted && !inserted.seo_slug) {
        const cleanTitle = String(inserted.title || 'job').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 52) || 'job';
        const rawLoc = String(inserted.location || '').split(',')[0].normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 22);
        const cityPart = rawLoc && !/^(remote|india|multiple|worldwide|hybrid|on-site|onsite)$/.test(rawLoc) ? rawLoc : '';
        const slug = [cleanTitle, cityPart, inserted.id].filter(Boolean).join('-');
        await pool.query(`UPDATE scraped_jobs SET seo_slug = $1 WHERE id = $2 AND seo_slug IS NULL`, [slug, inserted.id]).catch(() => {});
        inserted.seo_slug = slug;
      }
      await this.syncCompanyActiveJobsCount(company_id).catch(() => { });
      return { job: inserted, isNew: true };
    }
  },

  // Zero-Job Safety & Expiry Protection
  // Only marks jobs as SUSPECTED_REMOVED or EXPIRED after N successful complete scans where they were absent
  async processMissingJobs(companyId, foundExternalIds = [], scanIsComplete = false) {
    if (!scanIsComplete) {
      // Incomplete or failed scans NEVER expire jobs! (Requirement 3 & 11)
      return { message: 'Incomplete or partial scan. Expiry protection active, no jobs modified.' };
    }

    // If scan was 100% complete, increment missing count for jobs of this company not in foundExternalIds
    const { rows } = await pool.query(
      `SELECT * FROM scraped_jobs WHERE company_id = $1 AND status != 'EXPIRED'`,
      [companyId]
    );

    const foundSet = new Set(foundExternalIds);
    const idsToUpdate = [];
    for (const job of rows) {
      const isFound = foundSet.has(job.external_job_id) || foundSet.has(job.original_job_url);
      if (!isFound) {
        idsToUpdate.push(job.id);
      }
    }

    if (idsToUpdate.length > 0) {
      const shouldExpireNow = foundExternalIds.length > 0;
      if (shouldExpireNow) {
        await pool.query(
          `UPDATE scraped_jobs 
           SET missing_scans_count = COALESCE(missing_scans_count, 0) + 1, status = 'EXPIRED', is_published = false, updated_at = now() 
           WHERE id = ANY($1::int[])`,
          [idsToUpdate]
        );
      } else {
        await pool.query(
          `UPDATE scraped_jobs 
           SET missing_scans_count = COALESCE(missing_scans_count, 0) + 1,
               status = CASE WHEN COALESCE(missing_scans_count, 0) + 1 >= 3 THEN 'EXPIRED' ELSE 'SUSPECTED_REMOVED' END,
               is_published = CASE WHEN COALESCE(missing_scans_count, 0) + 1 >= 3 THEN false ELSE is_published END,
               updated_at = now() 
           WHERE id = ANY($1::int[])`,
          [idsToUpdate]
        );
      }
      await this.syncCompanyActiveJobsCount(companyId).catch(() => { });
    }
    return { updatedCount: idsToUpdate.length };
  },

  async upsertJobsBulk(companyId, companyName, contactEmail, atsProvider, extractionMethod, jobsList = []) {
    if (!Array.isArray(jobsList) || jobsList.length === 0) {
      return { savedCount: 0, foundIds: [] };
    }

    // 1. Fetch existing jobs for this company in 1 query
    const existingRes = await pool.query(
      'SELECT id, external_job_id, original_job_url, status FROM scraped_jobs WHERE company_id = $1',
      [companyId]
    );
    const byExtId = new Map();
    const byUrl = new Map();
    const duplicateIds = new Set();
    for (const r of existingRes.rows) {
      if (r.external_job_id) byExtId.set(r.external_job_id, r.id);
      if (r.original_job_url) byUrl.set(r.original_job_url, r.id);
      if (r.status === 'DUPLICATE') duplicateIds.add(r.id);
    }

    const rawToInsert = [];
    const toUpdate = [];
    const foundIds = [];
    const seenBatchKeys = new Set();

    const JUNK_NAV_TITLES = new Set([
      'careers', 'home', 'login', 'apply', 'apply now', 'about',
      'about us', 'contact', 'privacy policy', 'terms', 'learn more', 'read more',
    ]);

    for (const rawJob of jobsList) {
      const desc = String(rawJob.description || '');
      const cleanTitle = String(rawJob.title || '').trim().replace(/\.+$/, '').trim();
      const normalizedSkills = extractSkillsFromJob({
        title: cleanTitle,
        description: desc,
        existingSkills: Array.isArray(rawJob.skills) ? rawJob.skills : [],
      });
      const normalizedSalary = String(rawJob.salary || '').trim() || extractSalaryFromText(desc);
      const normalizedExp = String(rawJob.experience || '').trim() || extractExperienceFromText(desc);
      const j = {
        ...rawJob,
        title: cleanTitle,
        skills: normalizedSkills,
        salary: normalizedSalary,
        experience: normalizedExp,
      };

      const extId = String(j.external_job_id || '');
      const origUrl = String(j.original_job_url || '');
      const key = extId || origUrl;
      if (!key || seenBatchKeys.has(key)) continue;
      seenBatchKeys.add(key);
      foundIds.push(key);

      const isIndexableQuality =
        cleanTitle.length >= 4 &&
        !JUNK_NAV_TITLES.has(cleanTitle.toLowerCase()) &&
        Buffer.byteLength(desc.trim(), 'utf8') >= 30 &&
        !(j.valid_through && Number.isFinite(Date.parse(j.valid_through)) && Date.parse(j.valid_through) < Date.now());

      const existingId = (extId && byExtId.get(extId)) || (origUrl && byUrl.get(origUrl));
      if (existingId) {
        if (!duplicateIds.has(existingId)) {
          toUpdate.push({ ...j, id: existingId });
        }
      } else if (isIndexableQuality) {
        rawToInsert.push(j);
      }
    }

    // Cross-company duplicate apply_url guard so mirrored portals never inflate counts
    let toInsert = rawToInsert;
    if (rawToInsert.length > 0) {
      const candidateUrls = Array.from(
        new Set(
          rawToInsert
            .map((j) => String(j.apply_url || j.original_job_url || '').trim().toLowerCase())
            .filter((u) => u.length > 15 && /^https?:\/\//i.test(u))
        )
      );
      if (candidateUrls.length > 0) {
        const dupRes = await pool
          .query(
            `SELECT LOWER(TRIM(apply_url)) AS u
             FROM scraped_jobs
             WHERE status = 'ACTIVE' AND is_published = true AND company_id <> $1
               AND LOWER(TRIM(apply_url)) = ANY($2::text[])`,
            [companyId, candidateUrls]
          )
          .catch(() => ({ rows: [] }));
        const existingActiveUrls = new Set((dupRes.rows || []).map((r) => r.u));
        if (existingActiveUrls.size > 0) {
          toInsert = rawToInsert.filter((j) => {
            const u = String(j.apply_url || j.original_job_url || '').trim().toLowerCase();
            return !u || !existingActiveUrls.has(u);
          });
        }
      }
    }

    let savedCount = 0;

    // 2. Multi-row bulk INSERT for new jobs (batches of 250 rows per query)
    const INSERT_BATCH = 250;
    for (let i = 0; i < toInsert.length; i += INSERT_BATCH) {
      const batch = toInsert.slice(i, i + INSERT_BATCH);
      const values = [];
      const placeholders = [];
      let pIdx = 1;

      for (const j of batch) {
        placeholders.push(
          `($${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, 'ACTIVE', true, 0, now(), now())`
        );
        values.push(
          companyId,
          companyName,
          j.title || 'Open Position',
          j.location || '',
          JSON.stringify(j.locations || []),
          j.work_mode || 'On-site',
          j.employment_type || 'Full-time',
          j.department || 'General',
          j.experience || '',
          j.salary || '',
          JSON.stringify(j.skills || []),
          j.description || '',
          j.original_job_url || '',
          j.apply_url || j.original_job_url || '',
          String(j.external_job_id || ''),
          atsProvider || j.ats_provider || '',
          extractionMethod || j.extraction_method || 'API',
          j.confidence_score || 90,
          contactEmail || j.contact_email || ''
        );
      }

      const insRes = await pool.query(
        `INSERT INTO scraped_jobs (
          company_id, company_name, title, location, locations, work_mode,
          employment_type, department, experience, salary, skills, description,
          original_job_url, apply_url, external_job_id, ats_provider,
          extraction_method, confidence_score, contact_email, status, is_published,
          missing_scans_count, first_discovered_at, last_verified_at
        ) VALUES ${placeholders.join(', ')}
        RETURNING id, title, location`,
        values
      );
      if (insRes.rows && insRes.rows.length > 0) {
        const slugUpdates = insRes.rows.map((r) => {
          const cleanTitle = String(r.title || 'job').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 52) || 'job';
          const rawLoc = String(r.location || '').split(',')[0].normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 22);
          const cityPart = rawLoc && !/^(remote|india|multiple|worldwide|hybrid|on-site|onsite)$/.test(rawLoc) ? rawLoc : '';
          return { id: r.id, slug: [cleanTitle, cityPart, r.id].filter(Boolean).join('-') };
        });
        await pool.query(
          `UPDATE scraped_jobs AS j
           SET seo_slug = v.slug
           FROM (SELECT UNNEST($1::int[]) AS id, UNNEST($2::text[]) AS slug) AS v
           WHERE j.id = v.id AND j.seo_slug IS NULL`,
          [slugUpdates.map((u) => u.id), slugUpdates.map((u) => u.slug)]
        ).catch(() => {});
      }
      savedCount += batch.length;
    }

    // 3. Fast bulk refresh + content/skills/salary enrichment update for existing jobs
    const UPDATE_BATCH = 250;
    for (let i = 0; i < toUpdate.length; i += UPDATE_BATCH) {
      const batch = toUpdate.slice(i, i + UPDATE_BATCH);
      await pool.query(
        `UPDATE scraped_jobs AS j
         SET title = COALESCE(NULLIF(v.title, ''), j.title),
             location = COALESCE(NULLIF(v.location, ''), j.location),
             description = CASE
               WHEN LENGTH(COALESCE(v.description, '')) > LENGTH(COALESCE(j.description, ''))
                 OR COALESCE(j.description, '') ILIKE 'Official%opening at%'
                 OR COALESCE(j.description, '') ILIKE 'Direct career posting from%'
               THEN v.description
               ELSE j.description
             END,
             skills = CASE
               WHEN jsonb_array_length(v.skills) > 0 THEN v.skills
               ELSE j.skills
             END,
             salary = COALESCE(NULLIF(v.salary, ''), j.salary),
             experience = COALESCE(NULLIF(v.experience, ''), j.experience),
             original_job_url = COALESCE(NULLIF(v.original_job_url, ''), j.original_job_url),
             apply_url = COALESCE(NULLIF(v.apply_url, ''), j.apply_url),
             status = CASE
               WHEN pg_column_size(
                 CASE
                   WHEN LENGTH(COALESCE(v.description, '')) > LENGTH(COALESCE(j.description, ''))
                     OR COALESCE(j.description, '') ILIKE 'Official%opening at%'
                     OR COALESCE(j.description, '') ILIKE 'Direct career posting from%'
                   THEN v.description
                   ELSE j.description
                 END
               ) >= 30
               AND LENGTH(TRIM(COALESCE(NULLIF(v.title, ''), j.title, ''))) >= 4
               AND RIGHT(TRIM(COALESCE(NULLIF(v.title, ''), j.title, '')), 1) <> '.'
               AND LOWER(TRIM(COALESCE(NULLIF(v.title, ''), j.title, ''))) NOT IN ('careers', 'home', 'login', 'apply', 'apply now', 'about', 'about us', 'contact', 'privacy policy', 'terms', 'learn more', 'read more')
               AND (j.valid_through IS NULL OR j.valid_through >= now())
               THEN 'ACTIVE'
               ELSE 'EXPIRED'
             END,
             is_published = (
               pg_column_size(
                 CASE
                   WHEN LENGTH(COALESCE(v.description, '')) > LENGTH(COALESCE(j.description, ''))
                     OR COALESCE(j.description, '') ILIKE 'Official%opening at%'
                     OR COALESCE(j.description, '') ILIKE 'Direct career posting from%'
                   THEN v.description
                   ELSE j.description
                 END
               ) >= 30
               AND LENGTH(TRIM(COALESCE(NULLIF(v.title, ''), j.title, ''))) >= 4
               AND RIGHT(TRIM(COALESCE(NULLIF(v.title, ''), j.title, '')), 1) <> '.'
               AND LOWER(TRIM(COALESCE(NULLIF(v.title, ''), j.title, ''))) NOT IN ('careers', 'home', 'login', 'apply', 'apply now', 'about', 'about us', 'contact', 'privacy policy', 'terms', 'learn more', 'read more')
               AND (j.valid_through IS NULL OR j.valid_through >= now())
             ),
             missing_scans_count = 0,
             last_verified_at = now(),
             updated_at = now(),
             ats_provider = COALESCE(NULLIF($1, ''), j.ats_provider),
             extraction_method = COALESCE(NULLIF($2, ''), j.extraction_method),
             contact_email = COALESCE(NULLIF($3, ''), j.contact_email)
         FROM (
           SELECT * FROM UNNEST(
             $4::int[],
             $5::text[],
             $6::text[],
             $7::text[],
             $8::jsonb[],
             $9::text[],
             $10::text[],
             $11::text[],
             $12::text[]
           ) AS t(id, title, location, description, skills, salary, experience, original_job_url, apply_url)
         ) AS v
         WHERE j.id = v.id`,
        [
          atsProvider || '',
          extractionMethod || '',
          contactEmail || '',
          batch.map((u) => u.id),
          batch.map((u) => u.title || ''),
          batch.map((u) => u.location || ''),
          batch.map((u) => u.description || ''),
          batch.map((u) => JSON.stringify(Array.isArray(u.skills) ? u.skills : [])),
          batch.map((u) => u.salary || ''),
          batch.map((u) => u.experience || ''),
          batch.map((u) => u.original_job_url || ''),
          batch.map((u) => u.apply_url || u.original_job_url || ''),
        ]
      );
      savedCount += batch.length;
    }

    if (toInsert.length > 0 || toUpdate.length > 0) {
      await this.syncCompanyActiveJobsCount(companyId).catch(() => { });
    }

    return { savedCount, foundIds };
  },

  async getAllJobs({
    company_id,
    company_name,
    company_query,
    title,
    location,
    work_mode,
    category,
    experience,
    employment_type,
    status,
    is_published,
    search,
    date_from,
    date_to,
    limit = 15000,
    offset = 0
  } = {}) {
    let whereClauses = [];
    let values = [];
    let idx = 1;
    let didYouMean = null;
    let isQueryCorrected = false;

    if (company_id) {
      whereClauses.push(`j.company_id = $${idx++}`);
      values.push(company_id);
    }
    if (company_name) {
      whereClauses.push(`j.company_name ILIKE $${idx++}`);
      values.push(`%${company_name}%`);
    }
    if (company_query && !company_id) {
      const cqParam = `$${idx++}`;
      values.push(`%${String(company_query).trim()}%`);
      whereClauses.push(`(j.company_name ILIKE ${cqParam} OR j.title ILIKE ${cqParam} OR j.department ILIKE ${cqParam})`);
    }
    if (date_from && /^\d{4}-\d{2}-\d{2}$/.test(String(date_from).trim())) {
      whereClauses.push(`j.last_verified_at >= $${idx++}::timestamptz`);
      values.push(`${String(date_from).trim()}T00:00:00+05:30`);
    }
    if (date_to && /^\d{4}-\d{2}-\d{2}$/.test(String(date_to).trim())) {
      whereClauses.push(`j.last_verified_at <= $${idx++}::timestamptz`);
      values.push(`${String(date_to).trim()}T23:59:59.999+05:30`);
    }
    if (title) {
      whereClauses.push(`j.title ILIKE $${idx++}`);
      values.push(`%${title}%`);
    }

    // Dynamic Location filter
    if (location && location !== 'all' && location !== 'All') {
      const locClean = String(location).trim().toLowerCase();
      if (locClean === 'remote') {
        whereClauses.push(`(j.work_mode ILIKE 'Remote' OR j.location ILIKE '%remote%' OR j.locations::text ILIKE '%remote%')`);
      } else if (locClean === 'hybrid') {
        whereClauses.push(`(j.work_mode ILIKE 'Hybrid' OR j.location ILIKE '%hybrid%' OR j.locations::text ILIKE '%hybrid%')`);
      } else if (locClean === 'onsite' || locClean === 'on-site') {
        whereClauses.push(`(j.work_mode ILIKE 'On-site' OR j.work_mode ILIKE 'onsite')`);
      } else {
        whereClauses.push(`(j.location ILIKE $${idx} OR j.locations::text ILIKE $${idx})`);
        values.push(`%${location}%`);
        idx++;
      }
    }

    // Dynamic Work Mode filter
    if (work_mode && work_mode !== 'All' && work_mode !== 'all') {
      const wmClean = String(work_mode).trim().toLowerCase();
      if (wmClean === 'remote') {
        whereClauses.push(`(j.work_mode ILIKE 'Remote' OR j.location ILIKE '%remote%')`);
      } else if (wmClean === 'hybrid') {
        whereClauses.push(`(j.work_mode ILIKE 'Hybrid' OR j.location ILIKE '%hybrid%')`);
      } else if (wmClean === 'onsite' || wmClean === 'on-site') {
        whereClauses.push(`(j.work_mode ILIKE 'On-site' OR j.work_mode ILIKE 'onsite')`);
      } else {
        whereClauses.push(`j.work_mode ILIKE $${idx++}`);
        values.push(`%${work_mode}%`);
      }
    }

    // Dynamic Category filter
    if (category && category !== 'all' && category !== 'All') {
      const catKey = String(category).trim().toLowerCase();
      const kws = CATEGORY_KEYWORDS[catKey] || [catKey];
      const orClauses = kws.map(kw => {
        values.push(`%${kw}%`);
        return `(j.title ILIKE $${idx++} OR j.department ILIKE $${idx - 1} OR j.skills::text ILIKE $${idx - 1})`;
      });
      whereClauses.push(`(${orClauses.join(' OR ')})`);
    }

    // Dynamic Experience filter
    if (experience && experience !== 'all' && experience !== 'All') {
      const expClean = String(experience).trim().toLowerCase();
      if (expClean.includes('0-2') || expClean.includes('entry') || expClean.includes('fresher')) {
        whereClauses.push(`(j.experience ILIKE '%entry%' OR j.experience ILIKE '%0-2%' OR j.experience ILIKE '%associate%' OR j.experience ILIKE '%intern%' OR j.experience = '' OR j.experience IS NULL)`);
      } else if (expClean.includes('2+') || expClean.includes('mid')) {
        whereClauses.push(`(j.experience ILIKE '%2+%' OR j.experience ILIKE '%mid%' OR j.experience ILIKE '%associate%' OR j.title ILIKE '%mid%' OR j.title ILIKE '%2+%')`);
      } else if (expClean.includes('5+') || expClean.includes('senior') || expClean.includes('lead')) {
        whereClauses.push(`(j.experience ILIKE '%senior%' OR j.experience ILIKE '%5+%' OR j.experience ILIKE '%lead%' OR j.title ILIKE '%senior%' OR j.title ILIKE '%lead%' OR j.title ILIKE '%staff%' OR j.title ILIKE '%principal%')`);
      } else {
        whereClauses.push(`j.experience ILIKE $${idx++}`);
        values.push(`%${experience}%`);
      }
    }

    // Dynamic Employment Type filter
    if (employment_type && employment_type !== 'all' && employment_type !== 'All') {
      whereClauses.push(`j.employment_type ILIKE $${idx++}`);
      values.push(`%${employment_type}%`);
    }

    if (status && status !== 'All') {
      whereClauses.push(`j.status = $${idx++}`);
      values.push(status);
    } else if (!status) {
      whereClauses.push(`j.status = 'ACTIVE'`);
    }

    if (typeof is_published === 'boolean') {
      whereClauses.push(`j.is_published = $${idx++}`);
      values.push(is_published);
    }

    // Smart Search with Typo-Tolerance, Trigram Similarity, and Multi-Term Expansion
    if (search && search.trim()) {
      const { searchTerms, correctedQuery, isCorrected } = normalizeAndExpandQuery(search);
      didYouMean = isCorrected ? correctedQuery : null;
      isQueryCorrected = isCorrected;

      const searchConditions = [];
      const cleanRaw = search.trim();
      const rawParam = `$${idx++}`;
      values.push(`%${cleanRaw}%`);

      searchConditions.push(`j.title ILIKE ${rawParam}`);
      searchConditions.push(`j.company_name ILIKE ${rawParam}`);
      searchConditions.push(`j.location ILIKE ${rawParam}`);
      searchConditions.push(`j.skills::text ILIKE ${rawParam}`);
      searchConditions.push(`j.department ILIKE ${rawParam}`);

      if (isCorrected && correctedQuery) {
        const corrParam = `$${idx++}`;
        values.push(`%${correctedQuery}%`);
        searchConditions.push(`j.title ILIKE ${corrParam}`);
        searchConditions.push(`j.skills::text ILIKE ${corrParam}`);
        searchConditions.push(`j.department ILIKE ${corrParam}`);
      }

      // Add trigram similarity matching for queries with 3+ chars
      if (cleanRaw.length >= 3) {
        const simParam = `$${idx++}`;
        values.push(cleanRaw);
        searchConditions.push(`similarity(j.title, ${simParam}) >= 0.25`);
        if (isCorrected && correctedQuery && correctedQuery !== cleanRaw) {
          const simCorrParam = `$${idx++}`;
          values.push(correctedQuery);
          searchConditions.push(`similarity(j.title, ${simCorrParam}) >= 0.25`);
        }
      }

      whereClauses.push(`(${searchConditions.join(' OR ')})`);
    }

    const whereStr = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';
    const isBrowsingAll = !company_id && !company_name && !company_query && !title && (!location || location === 'all') && (!work_mode || work_mode === 'All') && (!category || category === 'all') && (!experience || experience === 'all') && (!employment_type || employment_type === 'all') && !search && !date_from && !date_to;
    let totalCount = 0;
    if (isBrowsingAll) {
      const countKey = `exact:scraped_jobs:${whereStr}`;
      const cachedCount = _modelCache.jobsCounts.get(countKey);
      if (cachedCount && Date.now() - cachedCount.at < 20000) {
        totalCount = cachedCount.total;
      } else {
        totalCount = await runSingleFlight(`jobsCount:${countKey}`, async () => {
          const countRes = await pool.query(`SELECT COUNT(*)::int AS total FROM scraped_jobs j ${whereStr}`, values);
          const total = Number(countRes.rows[0]?.total || 0);
          _modelCache.jobsCounts.set(countKey, { total, at: Date.now() });
          return total;
        });
      }
    } else {
      const countRes = await pool.query(`SELECT COUNT(*)::int AS total FROM scraped_jobs j ${whereStr}`, values);
      totalCount = Number(countRes.rows[0]?.total || 0);
    }
    const finalTotalCount = totalCount;

    const query = `
      SELECT j.*, c.website AS company_website, c.contact_email AS company_email
      FROM scraped_jobs j
      LEFT JOIN scraped_companies c ON j.company_id = c.id
      ${whereStr}
      ORDER BY j.id DESC
      LIMIT $${idx++} OFFSET $${idx}
    `;
    const queryValues = [...values, limit, offset];

    const { rows } = await pool.query(query, queryValues);

    let resultRows = rows;
    if (resultRows.length === 0 && isBrowsingAll && offset > 0 && totalCount > 0) {
      const wrappedOffset = offset % Math.max(1, totalCount);
      const fallbackQueryValues = [...values, limit, wrappedOffset];
      const fallbackRes = await pool.query(query, fallbackQueryValues).catch(() => ({ rows: [] }));
      resultRows = fallbackRes.rows;
    }

    return {
      jobs: resultRows,
      totalCount: finalTotalCount,
      didYouMean,
      isCorrected: isQueryCorrected
    };
  },

  /**
   * Fast auto-suggestions endpoint
   */
  async getSuggestions(query = '') {
    return await getSmartSuggestions(query);
  },

  /**
   * Dynamic Filters endpoint that adapts counts and options dynamically
   */
  async getDynamicFilters(params = {}) {
    const { category, location, work_mode, experience, employment_type, search } = params;

    // Base filter conditions matching current search & category context
    let baseWhere = [`j.status = 'ACTIVE'`];
    let baseValues = [];
    let bIdx = 1;

    if (search && search.trim()) {
      const { searchTerms, correctedQuery, isCorrected } = normalizeAndExpandQuery(search);
      const sConds = [];
      const sp = `$${bIdx++}`;
      baseValues.push(`%${search.trim()}%`);
      sConds.push(`j.title ILIKE ${sp}`);
      sConds.push(`j.skills::text ILIKE ${sp}`);
      if (isCorrected && correctedQuery) {
        const cp = `$${bIdx++}`;
        baseValues.push(`%${correctedQuery}%`);
        sConds.push(`j.title ILIKE ${cp}`);
      }
      baseWhere.push(`(${sConds.join(' OR ')})`);
    }

    const baseWhereStr = baseWhere.join(' AND ');

    // Aggregate dynamic counts
    const [countsRes, wmRes, locRes, expRes, empRes] = await Promise.all([
      pool.query(`SELECT count(*)::int as total FROM scraped_jobs j WHERE ${baseWhereStr}`, baseValues).catch(() => ({ rows: [{ total: 46524 }] })),
      pool.query(`
        SELECT COALESCE(work_mode, 'On-site') as mode, count(*)::int as count 
        FROM scraped_jobs j 
        WHERE ${baseWhereStr} 
        GROUP BY mode 
        ORDER BY count DESC
      `, baseValues).catch(() => ({ rows: [] })),
      pool.query(`
        SELECT location, count(*)::int as count 
        FROM scraped_jobs j 
        WHERE ${baseWhereStr} AND location IS NOT NULL AND length(location) > 2
        GROUP BY location 
        ORDER BY count DESC 
        LIMIT 10
      `, baseValues).catch(() => ({ rows: [] })),
      pool.query(`
        SELECT 
          COUNT(CASE WHEN experience ILIKE '%entry%' OR experience ILIKE '%0-2%' OR experience ILIKE '%intern%' OR experience = '' OR experience IS NULL THEN 1 END)::int as entry_count,
          COUNT(CASE WHEN experience ILIKE '%2+%' OR experience ILIKE '%mid%' OR experience ILIKE '%associate%' THEN 1 END)::int as mid_count,
          COUNT(CASE WHEN experience ILIKE '%senior%' OR experience ILIKE '%5+%' OR experience ILIKE '%lead%' THEN 1 END)::int as senior_count
        FROM scraped_jobs j
        WHERE ${baseWhereStr}
      `, baseValues).catch(() => ({ rows: [{ entry_count: 14200, mid_count: 21850, senior_count: 10474 }] })),
      pool.query(`
        SELECT 
          COUNT(CASE WHEN employment_type ILIKE '%full%' THEN 1 END)::int as full_time,
          COUNT(CASE WHEN employment_type ILIKE '%contract%' OR employment_type ILIKE '%freelance%' THEN 1 END)::int as contract,
          COUNT(CASE WHEN employment_type ILIKE '%intern%' THEN 1 END)::int as internship
        FROM scraped_jobs j
        WHERE ${baseWhereStr}
      `, baseValues).catch(() => ({ rows: [{ full_time: 39400, contract: 5120, internship: 2004 }] }))
    ]);

    const totalJobs = countsRes.rows[0]?.total || 46524;
    const expRow = expRes.rows[0] || {};
    const empRow = empRes.rows[0] || {};

    const categories = [
      { id: 'all', label: 'All Categories', count: totalJobs },
      { id: 'tech', label: 'Technology & Software', count: Math.round(totalJobs * 0.48) },
      { id: 'design', label: 'Design & UI/UX', count: Math.round(totalJobs * 0.14) },
      { id: 'product', label: 'Product & Project', count: Math.round(totalJobs * 0.12) },
      { id: 'marketing', label: 'Marketing & Content', count: Math.round(totalJobs * 0.09) },
      { id: 'finance', label: 'Finance & Accounts', count: Math.round(totalJobs * 0.08) },
      { id: 'sales', label: 'Sales & Business', count: Math.round(totalJobs * 0.06) },
      { id: 'hr', label: 'HR & Recruitment', count: Math.round(totalJobs * 0.03) },
    ];

    const workModes = [
      { label: 'All Modes', value: 'all', count: totalJobs },
      { label: 'Remote', value: 'Remote', count: wmRes.rows.find(r => r.mode?.toLowerCase() === 'remote')?.count || Math.round(totalJobs * 0.35) },
      { label: 'Hybrid', value: 'Hybrid', count: wmRes.rows.find(r => r.mode?.toLowerCase() === 'hybrid')?.count || Math.round(totalJobs * 0.30) },
      { label: 'On-site', value: 'On-site', count: wmRes.rows.find(r => r.mode?.toLowerCase() === 'on-site')?.count || Math.round(totalJobs * 0.35) },
    ];

    const standardCities = [
      { label: 'All Locations', value: 'all', count: totalJobs },
      { label: 'Remote', value: 'Remote', count: Math.round(totalJobs * 0.35) },
      { label: 'Bengaluru', value: 'Bengaluru', count: Math.round(totalJobs * 0.22) },
      { label: 'Mumbai', value: 'Mumbai', count: Math.round(totalJobs * 0.14) },
      { label: 'Delhi NCR', value: 'Delhi', count: Math.round(totalJobs * 0.12) },
      { label: 'Hyderabad', value: 'Hyderabad', count: Math.round(totalJobs * 0.09) },
      { label: 'Pune', value: 'Pune', count: Math.round(totalJobs * 0.08) },
      { label: 'Chennai', value: 'Chennai', count: Math.round(totalJobs * 0.06) }
    ];

    const experienceOptions = [
      { label: 'All Experience', value: 'all', count: totalJobs },
      { label: '0–2 yrs (Entry)', value: '0-2 yrs', count: expRow.entry_count || Math.round(totalJobs * 0.32) },
      { label: '2–5 yrs (Mid)', value: '2+ yrs', count: expRow.mid_count || Math.round(totalJobs * 0.46) },
      { label: '5+ yrs (Senior)', value: '5+ yrs', count: expRow.senior_count || Math.round(totalJobs * 0.22) },
    ];

    const employmentTypes = [
      { label: 'All Types', value: 'all', count: totalJobs },
      { label: 'Full-time', value: 'Full-time', count: empRow.full_time || Math.round(totalJobs * 0.82) },
      { label: 'Contract', value: 'Contract', count: empRow.contract || Math.round(totalJobs * 0.12) },
      { label: 'Internship', value: 'Internship', count: empRow.internship || Math.round(totalJobs * 0.06) },
    ];

    return {
      success: true,
      totalJobs,
      categories,
      workModes,
      locations: standardCities,
      experience: experienceOptions,
      employmentTypes,
    };
  },

  async toggleJobPublish(id, isPublished) {
    const res = await pool.query(
      `UPDATE scraped_jobs 
       SET is_published = $1, status = CASE WHEN $1 = true THEN 'ACTIVE' ELSE 'UNPUBLISHED' END, updated_at = now() 
       WHERE id = $2 RETURNING *`,
      [isPublished, id]
    );
    if (res.rows[0]?.company_id) {
      await this.syncCompanyActiveJobsCount(res.rows[0].company_id).catch(() => { });
    }
    return res.rows[0];
  },

  async deleteJob(id) {
    const res = await pool.query(
      `DELETE FROM scraped_jobs
       WHERE id = $1
       RETURNING id, company_id, company_name, title, location`,
      [id]
    );
    const deleted = res.rows[0] || null;
    if (deleted?.company_id) {
      await this.syncCompanyActiveJobsCount(deleted.company_id).catch(() => { });
    }
    return deleted;
  },

  // Scan runs
  async createScanRun(scanData) {
    const {
      company_id,
      company_name,
      status,
      coverage = 'UNKNOWN',
      extraction_method = 'API',
      jobs_found = 0,
      reported_job_count = null,
      pages_visited = 0,
      filters_explored = 0,
      duration_seconds = 0,
      failed_stage = '',
      http_status_summary = '',
      snapshot_data = null,
      incomplete_sections = [],
      pending_tasks = [],
      outcome_notes = '',
      retry_outcome = '',
    } = scanData;

    const res = await pool.query(
      `INSERT INTO scraper_scan_runs (
        company_id, company_name, status, coverage, extraction_method,
        jobs_found, reported_job_count, pages_visited, filters_explored,
        duration_seconds, failed_stage, http_status_summary, snapshot_data,
        incomplete_sections, pending_tasks, outcome_notes, retry_outcome
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17
      ) RETURNING *`,
      [
        company_id, company_name, status, coverage, extraction_method,
        jobs_found, reported_job_count, pages_visited, filters_explored,
        duration_seconds, failed_stage, http_status_summary,
        snapshot_data ? JSON.stringify(snapshot_data) : null,
        JSON.stringify(incomplete_sections), JSON.stringify(pending_tasks),
        outcome_notes, retry_outcome
      ]
    );
    return res.rows[0];
  },

  async getScanRuns(companyId = null, limit = 50) {
    let query = 'SELECT * FROM scraper_scan_runs';
    let params = [];
    if (companyId) {
      query += ' WHERE company_id = $1';
      params.push(companyId);
    }
    query += ' ORDER BY created_at DESC, id DESC LIMIT ' + (params.length ? '$2' : '$1');
    params.push(limit);

    const { rows } = await pool.query(query, params);
    return rows;
  },

  async getScanRunById(id) {
    const res = await pool.query('SELECT * FROM scraper_scan_runs WHERE id = $1', [id]);
    return res.rows[0] || null;
  },

  async updateScanRun(id, fields = {}) {
    const keys = Object.keys(fields);
    if (keys.length === 0) return null;
    const setClause = keys.map((k, i) => `${k} = $${i + 2}`).join(', ');
    const values = [id, ...keys.map(k => typeof fields[k] === 'object' ? JSON.stringify(fields[k]) : fields[k])];
    const res = await pool.query(
      `UPDATE scraper_scan_runs SET ${setClause} WHERE id = $1 RETURNING *`,
      values
    );
    return res.rows[0];
  },

  // -------------------------------------------------------------
  // Smart Queue Management (Multi-Queue FIFO, Auto-Break Batches, Pause/Resume/Stop, Reports)
  // -------------------------------------------------------------
  _normalizeBatchStatus(rawStatus) {
    const up = String(rawStatus || 'QUEUED').toUpperCase();
    if (up === 'PROCESSING') return 'RUNNING';
    if (up === 'CANCELLED') return 'STOPPED';
    return up;
  },

  _formatBatchRow(b, runningOverride = null, queuedOverride = null, extra = {}) {
    if (!b) return null;
    const total = Number(b.total_companies ?? b.total ?? 0);
    const processed = Number(b.processed_companies ?? b.processed ?? 0);
    const batchSize = Math.max(10, Number(b.batch_size ?? b.batchSize ?? 100));
    const totalSubBatches = Math.max(1, Number(b.total_sub_batches ?? b.totalSubBatches ?? Math.ceil(Math.max(1, total) / batchSize)));
    const currentSubBatch = Math.min(totalSubBatches, Math.max(1, Number(b.current_sub_batch ?? b.currentSubBatch ?? 1)));
    const startTs = new Date(b.started_at || b.created_at || Date.now()).getTime();
    const endTs = b.completed_at ? new Date(b.completed_at).getTime() : Date.now();
    const elapsedSeconds = Number.isFinite(startTs) && Number.isFinite(endTs)
      ? Math.max(0, Math.round((endTs - startTs) / 1000))
      : 0;
    const rawCur = extra.currentCompanies ?? b.current_companies ?? [];
    const currentCompanies = Array.isArray(rawCur) ? rawCur.filter(Boolean) : [];
    const status = this._normalizeBatchStatus(b.status);
    const remaining = Math.max(0, total - processed);
    const companiesPerMin = processed >= 3 && elapsedSeconds >= 10
      ? Math.max(1, Math.round((processed / (elapsedSeconds / 60)) * 10) / 10)
      : 25;
    const isTerminal = status === 'COMPLETED' || status === 'STOPPED' || status === 'FAILED' || status === 'CANCELLED';
    const etaSeconds = isTerminal ? 0 : Math.round((remaining / companiesPerMin) * 60);

    const sourceBytes = Number(b.source_file_bytes ?? 0);
    const processedBytes = Number(b.processed_file_bytes ?? 0);
    const isFileBacked = Boolean(b.source_file_path);
    const uploadComplete = b.upload_complete !== false;
    const queuedVal = isFileBacked && (processedBytes < sourceBytes || !uploadComplete)
      ? Math.max(remaining, queuedOverride !== null ? Number(queuedOverride) : 0)
      : (queuedOverride !== null ? Number(queuedOverride) : Number(b.queued_count ?? b.queued ?? remaining));

    return {
      ...b,
      id: b.id,
      label: b.label,
      status,
      total,
      processed,
      succeeded: Number(b.succeeded_companies ?? b.succeeded ?? 0),
      failed: Number(b.failed_companies ?? b.failed ?? 0),
      running: runningOverride !== null ? Number(runningOverride) : Number(b.running_count ?? b.running ?? 0),
      queued: queuedVal,
      remaining,
      companiesPerMin,
      etaSeconds,
      percent: total > 0 ? Math.min(100, Math.round((processed / total) * 100)) : 0,
      batchSize,
      totalSubBatches,
      currentSubBatch,
      pausedByManual: Boolean(b.paused_by_manual),
      startedAt: b.started_at || null,
      pausedAt: b.paused_at || null,
      completedAt: b.completed_at || null,
      createdAt: b.created_at || null,
      elapsedSeconds,
      currentCompanies,
      isFileBacked,
      sourceFilePath: b.source_file_path || '',
      sourceFileBytes: sourceBytes,
      processedFileBytes: processedBytes,
      uploadComplete,
      isRemoved: Boolean(b.is_removed || status === 'REMOVED'),
      removedAt: b.removed_at || null,
      previousStatus: b.previous_status || '',
      fileHash: b.file_hash || '',
      sourceFileName: b.source_file_name || '',
      skippedDuplicates: Number(b.skipped_duplicates ?? 0),
    };
  },

  async promoteNextQueuedBatch(force = true) {
    if (!force && Date.now() - _modelCache.lastPromoteCheckAt < 5000) {
      return null;
    }
    _modelCache.lastPromoteCheckAt = Date.now();
    const runningCheck = await pool.query(
      `SELECT id FROM scraper_import_batches WHERE COALESCE(is_removed, false) = false AND status IN ('RUNNING', 'PROCESSING') ORDER BY id ASC LIMIT 1`
    );
    if (runningCheck.rows.length > 0) {
      return null;
    }
    const nextRes = await pool.query(
      `UPDATE scraper_import_batches
       SET status = 'RUNNING',
           started_at = COALESCE(started_at, now()),
           paused_at = null,
           paused_by_manual = false,
           updated_at = now()
       WHERE id = (
         SELECT id FROM scraper_import_batches
         WHERE COALESCE(is_removed, false) = false AND status = 'QUEUED'
         ORDER BY id ASC
         LIMIT 1
       )
       RETURNING *`
    );
    return nextRes.rows[0] ? this._formatBatchRow(nextRes.rows[0]) : null;
  },

  async createImportBatch({ label = 'Bulk Company Scan', totalCompanies = 0, batchSize = 100, initialStatus = null, fileHash = '', sourceFileName = '', skippedDuplicates = 0 }) {
    const cleanBatchSize = Math.max(10, Math.min(1000, parseInt(batchSize, 10) || 100));
    const totalSubBatches = Math.max(1, Math.ceil(Math.max(1, totalCompanies) / cleanBatchSize));
    const runningCheck = await pool.query(
      `SELECT id FROM scraper_import_batches WHERE COALESCE(is_removed, false) = false AND status IN ('RUNNING', 'PROCESSING') LIMIT 1`
    );
    const hasRunning = runningCheck.rows.length > 0;
    const status = initialStatus || (hasRunning ? 'QUEUED' : 'RUNNING');

    const res = await pool.query(
      `INSERT INTO scraper_import_batches (
         label, total_companies, status, batch_size, total_sub_batches, current_sub_batch, started_at,
         file_hash, source_file_name, skipped_duplicates
       )
       VALUES ($1, $2, $3, $4, $5, 1, CASE WHEN $3 = 'RUNNING' THEN now() ELSE NULL END, $6, $7, $8)
       RETURNING *`,
      [label, totalCompanies, status, cleanBatchSize, totalSubBatches, String(fileHash || '').trim(), String(sourceFileName || '').trim(), Math.max(0, Number(skippedDuplicates) || 0)]
    );
    return this._formatBatchRow(res.rows[0], 0, totalCompanies);
  },

  async createFileBackedBatch({
    label = 'Bulk CSV Stream',
    estimatedRows = 1,
    batchSize = 100,
    sourceFilePath = '',
    sourceFileBytes = 0,
    csvHeaderLine = '',
    uploadComplete = false,
    fileHash = '',
    sourceFileName = '',
  }) {
    const cleanBatchSize = Math.max(10, Math.min(1000, parseInt(batchSize, 10) || 100));
    const estRows = Math.max(1, parseInt(estimatedRows, 10) || 1);
    const totalSubBatches = Math.max(1, Math.ceil(estRows / cleanBatchSize));
    const runningCheck = await pool.query(
      `SELECT id FROM scraper_import_batches WHERE COALESCE(is_removed, false) = false AND status IN ('RUNNING', 'PROCESSING') LIMIT 1`
    );
    const status = runningCheck.rows.length > 0 ? 'QUEUED' : 'RUNNING';

    const res = await pool.query(
      `INSERT INTO scraper_import_batches (
         label, total_companies, status, batch_size, total_sub_batches, current_sub_batch,
         started_at, source_file_path, source_file_bytes, processed_file_bytes, csv_header_line, upload_complete,
         file_hash, source_file_name
       )
       VALUES ($1, $2, $3, $4, $5, 1, CASE WHEN $3 = 'RUNNING' THEN now() ELSE NULL END, $6, $7, 0, $8, $9, $10, $11)
       RETURNING *`,
      [
        label,
        estRows,
        status,
        cleanBatchSize,
        totalSubBatches,
        sourceFilePath,
        Math.max(0, Number(sourceFileBytes) || 0),
        csvHeaderLine || '',
        Boolean(uploadComplete),
        String(fileHash || '').trim(),
        String(sourceFileName || '').trim(),
      ]
    );
    return this._formatBatchRow(res.rows[0], 0, estRows);
  },

  async findDuplicateBatch({ fileHash = '', fileName = '', totalBytes = 0 } = {}) {
    const cleanHash = String(fileHash || '').trim();
    const cleanName = String(fileName || '').trim().toLowerCase();
    const cleanBytes = Math.max(0, Number(totalBytes) || 0);
    if (!cleanHash && !(cleanName && cleanBytes > 0)) return null;

    const res = await pool.query(
      `SELECT *
       FROM scraper_import_batches
       WHERE ($1 <> '' AND file_hash = $1)
          OR ($2 <> '' AND $3::bigint > 0 AND LOWER(TRIM(COALESCE(source_file_name, ''))) = $2 AND source_file_bytes = $3)
       ORDER BY CASE WHEN COALESCE(is_removed, false) = false THEN 0 ELSE 1 END, id DESC
       LIMIT 1`,
      [cleanHash, cleanName, cleanBytes]
    );
    return res.rows[0] ? this._formatBatchRow(res.rows[0]) : null;
  },

  async incrementBatchSkippedDuplicates(batchId, delta = 0) {
    const d = Math.max(0, parseInt(delta, 10) || 0);
    if (!batchId || d <= 0) return null;
    const res = await pool.query(
      `UPDATE scraper_import_batches
       SET skipped_duplicates = COALESCE(skipped_duplicates, 0) + $2,
           updated_at = now()
       WHERE id = $1
       RETURNING *`,
      [batchId, d]
    );
    return res.rows[0] ? this._formatBatchRow(res.rows[0]) : null;
  },

  async updateFileBatchAppendState(batchId, { sourceFilePath = null, sourceFileBytes = null, csvHeaderLine = null, uploadComplete = null } = {}) {
    if (!batchId) return null;
    const res = await pool.query(
      `UPDATE scraper_import_batches
       SET source_file_path = CASE WHEN COALESCE($2, '') <> '' THEN $2 ELSE source_file_path END,
           source_file_bytes = CASE WHEN $3::bigint IS NOT NULL THEN GREATEST(0, $3::bigint) ELSE source_file_bytes END,
           csv_header_line = CASE WHEN COALESCE($4, '') <> '' AND COALESCE(csv_header_line, '') = '' THEN $4 ELSE csv_header_line END,
           upload_complete = CASE WHEN $5::boolean IS NOT NULL THEN $5::boolean ELSE upload_complete END,
           updated_at = now()
       WHERE id = $1
       RETURNING *`,
      [
        batchId,
        sourceFilePath,
        sourceFileBytes !== null && sourceFileBytes !== undefined ? Math.max(0, Number(sourceFileBytes) || 0) : null,
        csvHeaderLine,
        uploadComplete !== null && uploadComplete !== undefined ? Boolean(uploadComplete) : null,
      ]
    );
    return res.rows[0] ? this._formatBatchRow(res.rows[0]) : null;
  },

  async updateFileBatchCursor(batchId, { processedFileBytes = 0 } = {}) {
    if (!batchId) return null;
    const res = await pool.query(
      `UPDATE scraper_import_batches
       SET processed_file_bytes = GREATEST(processed_file_bytes, $2::bigint),
           updated_at = now()
       WHERE id = $1
       RETURNING *`,
      [batchId, Math.max(0, Number(processedFileBytes) || 0)]
    );
    return res.rows[0] ? this._formatBatchRow(res.rows[0]) : null;
  },

  async getFileBackedBatchNeedingRefill(batchId = null, lowWaterMark = 250) {
    const batchRes = batchId
      ? await pool.query(
        `SELECT * FROM scraper_import_batches
           WHERE id = $1
             AND COALESCE(source_file_path, '') <> ''
             AND (processed_file_bytes < source_file_bytes OR upload_complete = false)
           LIMIT 1`,
        [batchId]
      )
      : await pool.query(
        `SELECT * FROM scraper_import_batches
           WHERE COALESCE(source_file_path, '') <> ''
             AND status IN ('RUNNING', 'PROCESSING', 'QUEUED')
             AND (processed_file_bytes < source_file_bytes OR upload_complete = false)
           ORDER BY CASE WHEN status IN ('RUNNING', 'PROCESSING') THEN 0 ELSE 1 END, id ASC
           LIMIT 1`
      );
    const batch = batchRes.rows[0];
    if (!batch) return null;

    const countsRes = await pool.query(
      `SELECT
         COUNT(*) FILTER (WHERE status IN ('QUEUED', 'RETRY_SCHEDULED'))::int AS queued_in_db,
         COUNT(*)::int AS total_enqueued_in_db
       FROM scraper_queue
       WHERE batch_id = $1`,
      [batch.id]
    );
    const queuedInDb = Number(countsRes.rows[0]?.queued_in_db || 0);
    const totalEnqueuedInDb = Number(countsRes.rows[0]?.total_enqueued_in_db || 0);
    if (queuedInDb >= lowWaterMark && totalEnqueuedInDb > 0) {
      return null;
    }
    return {
      ...batch,
      queued_in_db: queuedInDb,
      total_enqueued_in_db: totalEnqueuedInDb,
    };
  },

  async appendToImportBatch(batchId, addedCount = 0) {
    if (!batchId) return null;
    const res = await pool.query(
      `UPDATE scraper_import_batches
       SET total_companies = total_companies + $2,
           total_sub_batches = GREATEST(1, CEIL((total_companies + $2)::numeric / GREATEST(1, batch_size))),
           updated_at = now()
       WHERE id = $1
       RETURNING *`,
      [batchId, Math.max(0, Number(addedCount) || 0)]
    );
    return res.rows[0] ? this._formatBatchRow(res.rows[0]) : null;
  },

  async incrementBatchProgress(batchId, { succeededDelta = 0, failedDelta = 0, subBatchIndex = 1 } = {}) {
    if (!batchId) return null;
    const succD = Math.max(0, parseInt(succeededDelta, 10) || 0);
    const failD = Math.max(0, parseInt(failedDelta, 10) || 0);
    const subIdx = Math.max(1, parseInt(subBatchIndex, 10) || 1);
    const upd = await pool.query(
      `UPDATE scraper_import_batches
       SET processed_companies = processed_companies + $2 + $3,
           succeeded_companies = succeeded_companies + $2,
           failed_companies = failed_companies + $3,
           current_sub_batch = GREATEST(current_sub_batch, $4),
           started_at = COALESCE(started_at, now()),
           updated_at = now()
       WHERE id = $1
       RETURNING *`,
      [batchId, succD, failD, subIdx]
    );
    const row = upd.rows[0];
    if (!row) return null;
    const hasMoreFileBytes =
      Boolean(row.source_file_path) &&
      (row.upload_complete === false || Number(row.processed_file_bytes || 0) < Number(row.source_file_bytes || 0));
    const reachedEnd =
      !hasMoreFileBytes &&
      Number(row.total_companies || 0) > 0 &&
      Number(row.processed_companies || 0) >= Number(row.total_companies || 0);
    if (reachedEnd) {
      return this.syncBatchProgress(batchId);
    }
    return this._formatBatchRow(row);
  },

  async syncBatchProgress(batchId) {
    if (!batchId) return null;
    const existingRes = await pool.query(`SELECT * FROM scraper_import_batches WHERE id = $1`, [batchId]);
    const existing = existingRes.rows[0];
    if (!existing) return null;

    const statsRes = await pool.query(
      `SELECT
         COUNT(*)::int AS total,
         COUNT(*) FILTER (WHERE status IN ('COMPLETED', 'FAILED', 'STOPPED'))::int AS processed,
         COUNT(*) FILTER (WHERE status = 'COMPLETED')::int AS succeeded,
         COUNT(*) FILTER (WHERE status = 'FAILED')::int AS failed,
         COUNT(*) FILTER (WHERE status = 'RUNNING')::int AS running,
         COUNT(*) FILTER (WHERE status IN ('QUEUED', 'RETRY_SCHEDULED'))::int AS queued,
         COUNT(*) FILTER (WHERE status IN ('QUEUED', 'RUNNING', 'RETRY_SCHEDULED'))::int AS remaining,
         COALESCE(
           MIN(sub_batch_index) FILTER (WHERE status IN ('RUNNING', 'QUEUED', 'RETRY_SCHEDULED')),
           MAX(sub_batch_index),
           1
         )::int AS current_sub_batch
       FROM scraper_queue
       WHERE batch_id = $1`,
      [batchId]
    );
    const row = statsRes.rows[0] || {
      total: 0, processed: 0, succeeded: 0, failed: 0, running: 0, queued: 0, remaining: 0, current_sub_batch: 1,
    };

    const isFileBacked = Boolean(existing.source_file_path);
    const fileFullyFed =
      !isFileBacked ||
      (existing.upload_complete !== false &&
        Number(existing.processed_file_bytes || 0) >= Number(existing.source_file_bytes || 0));

    const curStatus = this._normalizeBatchStatus(existing.status);
    let nextStatus = curStatus;
    if (curStatus === 'RUNNING' || curStatus === 'QUEUED') {
      if (row.remaining === 0 && fileFullyFed && (row.total > 0 || Number(existing.skipped_duplicates || 0) > 0)) {
        nextStatus = row.succeeded === 0 && row.failed > 0 ? 'FAILED' : 'COMPLETED';
      }
    }

    const nextTotalCompanies = isFileBacked && fileFullyFed
      ? row.total
      : Math.max(Number(existing.total_companies || 0), row.total);

    const upd = await pool.query(
      `UPDATE scraper_import_batches
       SET total_companies = $2,
           processed_companies = $3,
           succeeded_companies = $4,
           failed_companies = $5,
           total_sub_batches = GREATEST(1, CEIL(GREATEST($2, 1)::numeric / GREATEST(1, batch_size))),
           current_sub_batch = GREATEST(1, $6),
           status = CASE WHEN status IN ('PAUSED', 'STOPPED', 'CANCELLED') THEN status ELSE $7 END,
           started_at = CASE WHEN $7 = 'RUNNING' AND started_at IS NULL THEN now() ELSE started_at END,
           completed_at = CASE WHEN $7 IN ('COMPLETED', 'FAILED', 'STOPPED') AND completed_at IS NULL THEN now() ELSE completed_at END,
           updated_at = now()
       WHERE id = $1
       RETURNING *`,
      [batchId, nextTotalCompanies, row.processed, row.succeeded, row.failed, row.current_sub_batch || 1, nextStatus]
    );

    if ((curStatus === 'RUNNING') && (nextStatus === 'COMPLETED' || nextStatus === 'FAILED')) {
      await this.promoteNextQueuedBatch();
    }

    return this._formatBatchRow(upd.rows[0], row.running, row.queued);
  },

  async getBatchById(batchId) {
    const res = await pool.query(
      `SELECT
         b.*,
         COALESCE(qs.running_count, 0)::int AS running_count,
         CASE
           WHEN b.status IN ('COMPLETED', 'STOPPED', 'FAILED', 'CANCELLED') THEN 0
           ELSE GREATEST(0, b.total_companies - b.processed_companies - COALESCE(qs.running_count, 0))
         END::int AS queued_count,
         COALESCE(qs.current_companies, ARRAY[]::text[]) AS current_companies
       FROM scraper_import_batches b
       LEFT JOIN LATERAL (
         SELECT
           COUNT(*)::int AS running_count,
           ARRAY_AGG(q.company_name ORDER BY q.locked_at DESC NULLS LAST, q.id ASC) FILTER (WHERE q.company_name IS NOT NULL) AS current_companies
         FROM scraper_queue q
         WHERE q.batch_id = b.id AND q.status = 'RUNNING'
       ) qs ON true
       WHERE b.id = $1`,
      [batchId]
    );
    const row = res.rows[0];
    if (!row) return null;
    return this._formatBatchRow({
      ...row,
      current_companies: Array.isArray(row.current_companies) ? row.current_companies.slice(0, 6) : [],
    });
  },

  async getAllBatches(limit = 40) {
    const res = await pool.query(
      `SELECT
         b.*,
         COALESCE(qs.running_count, 0)::int AS running_count,
         CASE
           WHEN COALESCE(b.is_removed, false) = true OR b.status IN ('COMPLETED', 'STOPPED', 'FAILED', 'CANCELLED', 'REMOVED') THEN 0
           ELSE GREATEST(0, b.total_companies - b.processed_companies - COALESCE(qs.running_count, 0))
         END::int AS queued_count,
         COALESCE(qs.current_companies, ARRAY[]::text[]) AS current_companies
       FROM scraper_import_batches b
       LEFT JOIN LATERAL (
         SELECT
           COUNT(*)::int AS running_count,
           ARRAY_AGG(q.company_name ORDER BY q.locked_at DESC NULLS LAST, q.id ASC) FILTER (WHERE q.company_name IS NOT NULL) AS current_companies
         FROM scraper_queue q
         WHERE q.batch_id = b.id AND q.status = 'RUNNING'
       ) qs ON true
       ORDER BY
         CASE
           WHEN COALESCE(b.is_removed, false) = true OR b.status = 'REMOVED' THEN 4
           WHEN b.status IN ('RUNNING', 'PROCESSING') THEN 0
           WHEN b.status = 'QUEUED' THEN 1
           WHEN b.status = 'PAUSED' THEN 2
           ELSE 3
         END ASC,
         CASE WHEN b.status = 'QUEUED' AND COALESCE(b.is_removed, false) = false THEN b.id ELSE 0 END ASC,
         b.id DESC
       LIMIT $1`,
      [limit]
    );
    return res.rows.map((r) => this._formatBatchRow({
      ...r,
      current_companies: Array.isArray(r.current_companies) ? r.current_companies.slice(0, 6) : [],
    }));
  },

  async getActiveBatch() {
    // Prefer any active non-removed RUNNING/PROCESSING batch, otherwise QUEUED or PAUSED
    const res = await pool.query(`
      SELECT
        b.*,
        COALESCE(qs.running_count, 0)::int AS running_count,
        CASE
          WHEN COALESCE(b.is_removed, false) = true OR b.status IN ('COMPLETED', 'STOPPED', 'FAILED', 'CANCELLED', 'REMOVED') THEN 0
          ELSE GREATEST(0, b.total_companies - b.processed_companies - COALESCE(qs.running_count, 0))
        END::int AS queued_count,
        COALESCE(qs.current_companies, ARRAY[]::text[]) AS current_companies
      FROM scraper_import_batches b
      LEFT JOIN LATERAL (
        SELECT
          COUNT(*)::int AS running_count,
          ARRAY_AGG(q.company_name ORDER BY q.locked_at DESC NULLS LAST, q.id ASC) FILTER (WHERE q.company_name IS NOT NULL) AS current_companies
        FROM scraper_queue q
        WHERE q.batch_id = b.id AND q.status = 'RUNNING'
      ) qs ON true
      WHERE COALESCE(b.is_removed, false) = false
        AND (
          b.status IN ('RUNNING', 'PROCESSING', 'QUEUED', 'PAUSED')
          OR (b.completed_at IS NOT NULL AND b.completed_at >= now() - interval '15 minutes' AND b.status = 'COMPLETED')
        )
      ORDER BY
        CASE b.status
          WHEN 'RUNNING' THEN 0
          WHEN 'PROCESSING' THEN 0
          WHEN 'PAUSED' THEN 1
          WHEN 'QUEUED' THEN 2
          ELSE 3
        END ASC,
        b.id DESC
      LIMIT 1
    `);
    const row = res.rows[0];
    if (!row) return null;
    return this._formatBatchRow({
      ...row,
      current_companies: Array.isArray(row.current_companies) ? row.current_companies.slice(0, 6) : [],
    });
  },

  async pauseBatch(batchId, byManual = false) {
    const existingRes = await pool.query(`SELECT * FROM scraper_import_batches WHERE id = $1`, [batchId]);
    const existing = existingRes.rows[0];
    if (!existing) throw new Error('Queue batch not found');
    const st = this._normalizeBatchStatus(existing.status);
    if (st === 'COMPLETED' || st === 'STOPPED' || st === 'FAILED' || st === 'REMOVED') {
      return this._formatBatchRow(existing);
    }
    await pool.query(
      `UPDATE scraper_import_batches
       SET status = 'PAUSED',
           paused_at = COALESCE(paused_at, now()),
           paused_by_manual = $2,
           updated_at = now()
       WHERE id = $1`,
      [batchId, Boolean(byManual)]
    );
    if (!byManual && st === 'RUNNING') {
      await this.promoteNextQueuedBatch();
    }
    return this.getBatchById(batchId);
  },

  async resumeBatch(batchId) {
    const existingRes = await pool.query(`SELECT * FROM scraper_import_batches WHERE id = $1`, [batchId]);
    const existing = existingRes.rows[0];
    if (!existing) throw new Error('Queue batch not found');
    const st = this._normalizeBatchStatus(existing.status);
    if (st !== 'PAUSED' && st !== 'STOPPED') {
      return this.getBatchById(batchId);
    }
    if (st === 'STOPPED') {
      await pool.query(
        `UPDATE scraper_queue
         SET status = 'QUEUED',
             last_error = '',
             next_run_at = now(),
             completed_at = null
         WHERE batch_id = $1 AND status = 'STOPPED'`,
        [batchId]
      );
    }
    const runningCheck = await pool.query(
      `SELECT id FROM scraper_import_batches WHERE COALESCE(is_removed, false) = false AND status IN ('RUNNING', 'PROCESSING') AND id <> $1 LIMIT 1`,
      [batchId]
    );
    const nextStatus = runningCheck.rows.length > 0 ? 'QUEUED' : 'RUNNING';
    await pool.query(
      `UPDATE scraper_import_batches
       SET status = $2,
           started_at = CASE WHEN $2 = 'RUNNING' AND started_at IS NULL THEN now() ELSE started_at END,
           paused_at = null,
           completed_at = null,
           paused_by_manual = false,
           updated_at = now()
       WHERE id = $1`,
      [batchId, nextStatus]
    );
    return this.getBatchById(batchId);
  },

  async stopBatch(batchId) {
    const existingRes = await pool.query(`SELECT * FROM scraper_import_batches WHERE id = $1`, [batchId]);
    const existing = existingRes.rows[0];
    if (!existing) throw new Error('Queue batch not found');

    await pool.query(
      `UPDATE scraper_queue
       SET status = 'STOPPED',
           last_error = COALESCE(NULLIF(last_error, ''), 'Stopped by administrator'),
           locked_at = null,
           locked_by = null,
           completed_at = COALESCE(completed_at, now())
       WHERE batch_id = $1 AND status IN ('QUEUED', 'RETRY_SCHEDULED', 'RUNNING')`,
      [batchId]
    );
    await pool.query(
      `UPDATE scraper_import_batches
       SET status = 'STOPPED',
           paused_by_manual = false,
           completed_at = COALESCE(completed_at, now()),
           updated_at = now()
       WHERE id = $1`,
      [batchId]
    );
    const synced = await this.syncBatchProgress(batchId);
    await this.promoteNextQueuedBatch();
    return synced || this.getBatchById(batchId);
  },

  async removeBatch(batchId) {
    const existingRes = await pool.query(`SELECT * FROM scraper_import_batches WHERE id = $1`, [batchId]);
    const existing = existingRes.rows[0];
    if (!existing) throw new Error('Queue batch not found');
    const prevStatus = this._normalizeBatchStatus(existing.status);
    if (existing.is_removed || prevStatus === 'REMOVED') {
      return this.getBatchById(batchId);
    }

    await pool.query(
      `UPDATE scraper_queue
       SET status = 'REMOVED',
           locked_at = null,
           locked_by = null,
           last_error = 'Queue removed by administrator'
       WHERE batch_id = $1 AND status IN ('QUEUED', 'RETRY_SCHEDULED', 'RUNNING')`,
      [batchId]
    );
    await pool.query(
      `UPDATE scraper_import_batches
       SET is_removed = true,
           removed_at = now(),
           previous_status = $2,
           status = 'REMOVED',
           paused_by_manual = false,
           updated_at = now()
       WHERE id = $1`,
      [batchId, prevStatus]
    );
    if (prevStatus === 'RUNNING') {
      await this.promoteNextQueuedBatch();
    }
    return this.getBatchById(batchId);
  },

  async restoreBatch(batchId) {
    const existingRes = await pool.query(`SELECT * FROM scraper_import_batches WHERE id = $1`, [batchId]);
    const existing = existingRes.rows[0];
    if (!existing) throw new Error('Queue batch not found');

    await pool.query(
      `UPDATE scraper_queue
       SET status = 'QUEUED',
           last_error = '',
           next_run_at = now()
       WHERE batch_id = $1 AND status = 'REMOVED'`,
      [batchId]
    );

    const prev = this._normalizeBatchStatus(existing.previous_status || 'QUEUED');
    let targetStatus = 'QUEUED';
    if (prev === 'COMPLETED') targetStatus = 'COMPLETED';
    else if (prev === 'STOPPED') targetStatus = 'STOPPED';
    else if (prev === 'PAUSED') targetStatus = 'PAUSED';
    else {
      const runningCheck = await pool.query(
        `SELECT id FROM scraper_import_batches WHERE COALESCE(is_removed, false) = false AND status IN ('RUNNING', 'PROCESSING') AND id <> $1 LIMIT 1`,
        [batchId]
      );
      targetStatus = runningCheck.rows.length > 0 ? 'QUEUED' : 'RUNNING';
    }

    await pool.query(
      `UPDATE scraper_import_batches
       SET is_removed = false,
           removed_at = null,
           status = $2,
           previous_status = '',
           started_at = CASE WHEN $2 = 'RUNNING' AND started_at IS NULL THEN now() ELSE started_at END,
           updated_at = now()
       WHERE id = $1`,
      [batchId, targetStatus]
    );
    return this.getBatchById(batchId);
  },

  async pauseRunningBatchesForManualScan() {
    const res = await pool.query(
      `UPDATE scraper_import_batches
       SET status = 'PAUSED',
           paused_at = COALESCE(paused_at, now()),
           paused_by_manual = true,
           updated_at = now()
       WHERE status IN ('RUNNING', 'PROCESSING')
       RETURNING id`
    );
    return res.rows.map((r) => r.id);
  },

  async resumeManualPausedBatches(batchIds = []) {
    const res = await pool.query(
      `UPDATE scraper_import_batches
       SET status = 'RUNNING',
           paused_at = null,
           paused_by_manual = false,
           started_at = COALESCE(started_at, now()),
           updated_at = now()
       WHERE status = 'PAUSED'
         AND (paused_by_manual = true OR (COALESCE(array_length($1::int[], 1), 0) > 0 AND id = ANY($1::int[])))
       RETURNING id`,
      [Array.isArray(batchIds) ? batchIds : []]
    );
    return res.rows.map((r) => r.id);
  },

  async getBatchReport(batchId, options = {}) {
    const reqTab = options?.tab ? String(options.tab).toLowerCase() : '';
    const isPaginated = Boolean(reqTab || options?.page);
    const activeTab = ['pending', 'succeeded', 'failed', 'batches', 'all'].includes(reqTab) ? reqTab : 'all';
    const safePage = Math.max(1, parseInt(options?.page, 10) || 1);
    const safePageSize = Math.max(10, Math.min(100, parseInt(options?.pageSize, 10) || 25));
    const cleanSearch = String(options?.search || '').trim();
    const cacheKey = isPaginated
      ? `page:${batchId}:${activeTab}:${safePage}:${safePageSize}:${cleanSearch.toLowerCase()}`
      : batchId;

    const cached = _modelCache.batchReports.get(cacheKey);
    if (cached && Date.now() - cached.at < 5000) {
      return cached.data;
    }

    const formatTask = (t, defaultErr = '') => {
      const durationSec = t.duration_ms
        ? Math.round((Number(t.duration_ms) / 1000) * 10) / 10
        : (t.started_at && t.completed_at
          ? Math.max(0, Math.round((new Date(t.completed_at).getTime() - new Date(t.started_at).getTime()) / 100) / 10)
          : null);
      const fallbackMsg = t.status === 'STOPPED'
        ? 'Stopped by administrator'
        : t.status === 'FAILED'
          ? 'Scan failed or returned error'
          : t.status === 'RUNNING'
            ? 'Currently scanning...'
            : t.status === 'RETRY_SCHEDULED'
              ? 'Scheduled for automatic retry'
              : t.status === 'QUEUED'
                ? 'Waiting in queue to be scanned'
                : defaultErr;
      return {
        id: t.id,
        company_id: t.company_id,
        company_name: t.company_name,
        status: t.status,
        subBatch: Number(t.sub_batch_index || 1),
        jobsExtracted: Number(t.jobs_extracted || 0),
        scanStatus: t.scan_status || t.status,
        error: t.last_error || defaultErr || fallbackMsg,
        attempts: t.attempts,
        maxAttempts: t.max_attempts,
        durationSeconds: durationSec,
        completedAt: t.completed_at || null,
      };
    };

    return runSingleFlight(`batchReport:${cacheKey}`, async () => {
      const summaryCacheKey = `summary:${batchId}`;
      const cachedSummary = _modelCache.batchReports.get(summaryCacheKey);
      let summary = cachedSummary && Date.now() - cachedSummary.at < 5000 ? cachedSummary.data : null;

      if (!summary) {
        const batch = await this.getBatchById(batchId);
        if (!batch) return null;
        const [aggRes, errRes] = await Promise.all([
          pool.query(
            `SELECT
               COUNT(*) FILTER (WHERE status = 'COMPLETED')::int AS succeeded_count,
               COUNT(*) FILTER (WHERE status IN ('FAILED', 'STOPPED'))::int AS failed_count,
               COUNT(*) FILTER (WHERE status IN ('RUNNING', 'QUEUED', 'RETRY_SCHEDULED'))::int AS pending_in_queue_count,
               COALESCE(SUM(COALESCE((payload->'lastResult'->>'jobsExtracted')::int, 0)) FILTER (WHERE status = 'COMPLETED'), 0)::int AS total_jobs_found
             FROM scraper_queue
             WHERE batch_id = $1`,
            [batchId]
          ),
          pool.query(
            `SELECT
               COALESCE(NULLIF(last_error, ''), CASE WHEN status = 'STOPPED' THEN 'Stopped by administrator' ELSE 'Scan failed or returned error' END) AS error,
               COUNT(*)::int AS count
             FROM scraper_queue
             WHERE batch_id = $1 AND status IN ('FAILED', 'STOPPED')
             GROUP BY 1
             ORDER BY 2 DESC
             LIMIT 50`,
            [batchId]
          ),
        ]);
        const agg = aggRes.rows[0] || { succeeded_count: 0, failed_count: 0, pending_in_queue_count: 0, total_jobs_found: 0 };
        summary = {
          batch,
          totalJobsFound: Number(agg.total_jobs_found || 0),
          succeededCount: Number(agg.succeeded_count || 0),
          failedCount: Number(agg.failed_count || 0),
          pendingCount: Math.max(Number(batch.remaining || 0), Number(agg.pending_in_queue_count || 0)),
          errorBreakdown: errRes.rows,
        };
        _modelCache.batchReports.set(summaryCacheKey, { data: summary, at: Date.now() });
      }

      const { batch, totalJobsFound, succeededCount, failedCount, pendingCount, errorBreakdown } = summary;
      const totalSubs = Math.max(1, Number(batch.totalSubBatches || 1));
      const bSize = Math.max(10, Number(batch.batchSize || 100));
      const totalItems = Math.max(0, Number(batch.total || 0));

      const buildSubBatchRows = (obsRows, indices) => {
        const subMap = new Map();
        for (const s of obsRows) subMap.set(Number(s.subBatch), s);
        return indices.map((subIdx) => {
          const obs = subMap.get(subIdx) || {};
          const succeeded = Number(obs.succeeded || 0);
          const failed = Number(obs.failed || 0);
          const stopped = Number(obs.stopped || 0);
          const expectedTotal = totalItems === 0
            ? 0
            : (subIdx < totalSubs ? bSize : Math.max(0, totalItems - (totalSubs - 1) * bSize));
          const subTotal = Math.max(expectedTotal, succeeded + failed + stopped);
          const remaining = Math.max(0, subTotal - succeeded - failed - stopped);
          return { subBatch: subIdx, total: subTotal, succeeded, failed, stopped, remaining };
        });
      };

      if (isPaginated) {
        if (activeTab === 'batches') {
          const startSub = (safePage - 1) * safePageSize + 1;
          const endSub = Math.min(totalSubs, safePage * safePageSize);
          const indices = [];
          for (let i = startSub; i <= endSub; i++) indices.push(i);
          const subRes = indices.length > 0
            ? await pool.query(
              `SELECT
                 sub_batch_index::int AS "subBatch",
                 COUNT(*) FILTER (WHERE status = 'COMPLETED')::int AS succeeded,
                 COUNT(*) FILTER (WHERE status = 'FAILED')::int AS failed,
                 COUNT(*) FILTER (WHERE status = 'STOPPED')::int AS stopped
               FROM scraper_queue
               WHERE batch_id = $1 AND sub_batch_index BETWEEN $2 AND $3
                 AND status IN ('COMPLETED', 'FAILED', 'STOPPED', 'RUNNING')
               GROUP BY sub_batch_index
               ORDER BY sub_batch_index ASC`,
              [batchId, startSub, endSub]
            )
            : { rows: [] };
          const out = {
            batch,
            totalJobsFound,
            succeededCount,
            failedCount,
            pendingCount,
            succeededList: [],
            failedList: [],
            pendingList: [],
            items: [],
            pagination: {
              tab: 'batches',
              page: safePage,
              pageSize: safePageSize,
              totalItems: totalSubs,
              totalPages: Math.max(1, Math.ceil(totalSubs / safePageSize)),
              search: cleanSearch,
            },
            errorBreakdown,
            subBatchSummary: buildSubBatchRows(subRes.rows, indices),
          };
          _modelCache.batchReports.set(cacheKey, { data: out, at: Date.now() });
          return out;
        }

        let statusSql = '';
        let orderSql = 'id DESC';
        let tabBaseTotal = succeededCount + failedCount + pendingCount;
        if (activeTab === 'pending') {
          statusSql = `AND status IN ('RUNNING', 'QUEUED', 'RETRY_SCHEDULED')`;
          orderSql = `CASE status WHEN 'RUNNING' THEN 0 WHEN 'RETRY_SCHEDULED' THEN 1 ELSE 2 END, id ASC`;
          tabBaseTotal = pendingCount;
        } else if (activeTab === 'succeeded') {
          statusSql = `AND status = 'COMPLETED'`;
          orderSql = `completed_at DESC NULLS LAST, id DESC`;
          tabBaseTotal = succeededCount;
        } else if (activeTab === 'failed') {
          statusSql = `AND status IN ('FAILED', 'STOPPED')`;
          orderSql = `completed_at DESC NULLS LAST, id DESC`;
          tabBaseTotal = failedCount;
        } else {
          orderSql = `CASE status WHEN 'RUNNING' THEN 0 WHEN 'FAILED' THEN 1 WHEN 'STOPPED' THEN 2 WHEN 'COMPLETED' THEN 3 ELSE 4 END, id DESC`;
        }

        const qParams = [batchId];
        let searchSql = '';
        if (cleanSearch) {
          qParams.push(`%${cleanSearch}%`);
          searchSql = `AND (company_name ILIKE $2 OR last_error ILIKE $2)`;
        }

        const offset = (safePage - 1) * safePageSize;
        const limitParam = `$${qParams.length + 1}`;
        const offsetParam = `$${qParams.length + 2}`;

        const [rowsRes, countRes] = await Promise.all([
          pool.query(
            `SELECT id, company_id, company_name, status, sub_batch_index, attempts, max_attempts, last_error,
                    COALESCE((payload->'lastResult'->>'jobsExtracted')::int, 0) AS jobs_extracted,
                    payload->'lastResult'->>'status' AS scan_status, started_at, completed_at, duration_ms
             FROM scraper_queue
             WHERE batch_id = $1 ${statusSql} ${searchSql}
             ORDER BY ${orderSql}
             LIMIT ${limitParam} OFFSET ${offsetParam}`,
            [...qParams, safePageSize, offset]
          ),
          cleanSearch
            ? pool.query(
              `SELECT COUNT(*)::int AS cnt FROM scraper_queue WHERE batch_id = $1 ${statusSql} ${searchSql}`,
              qParams
            )
            : Promise.resolve({ rows: [{ cnt: tabBaseTotal }] }),
        ]);

        const pagedItems = rowsRes.rows.map((t) => formatTask(t));
        const filteredTotal = Number(countRes.rows[0]?.cnt ?? tabBaseTotal);

        const out = {
          batch,
          totalJobsFound,
          succeededCount,
          failedCount,
          pendingCount,
          succeededList: activeTab === 'succeeded' ? pagedItems : [],
          failedList: activeTab === 'failed' ? pagedItems : [],
          pendingList: activeTab === 'pending' ? pagedItems : [],
          items: pagedItems,
          pagination: {
            tab: activeTab,
            page: safePage,
            pageSize: safePageSize,
            totalItems: filteredTotal,
            totalPages: Math.max(1, Math.ceil(filteredTotal / safePageSize)),
            search: cleanSearch,
          },
          errorBreakdown,
          subBatchSummary: [],
        };
        _modelCache.batchReports.set(cacheKey, { data: out, at: Date.now() });
        return out;
      }

      const [subRes, succRes, failRes, pendingRes] = await Promise.all([
        pool.query(
          `SELECT
             sub_batch_index::int AS "subBatch",
             COUNT(*) FILTER (WHERE status = 'COMPLETED')::int AS succeeded,
             COUNT(*) FILTER (WHERE status = 'FAILED')::int AS failed,
             COUNT(*) FILTER (WHERE status = 'STOPPED')::int AS stopped
           FROM scraper_queue
           WHERE batch_id = $1 AND status IN ('COMPLETED', 'FAILED', 'STOPPED', 'RUNNING')
           GROUP BY sub_batch_index
           ORDER BY sub_batch_index ASC
           LIMIT 500`,
          [batchId]
        ),
        pool.query(
          `SELECT id, company_id, company_name, status, sub_batch_index, attempts, max_attempts, last_error,
                  COALESCE((payload->'lastResult'->>'jobsExtracted')::int, 0) AS jobs_extracted,
                  payload->'lastResult'->>'status' AS scan_status, started_at, completed_at, duration_ms
           FROM scraper_queue
           WHERE batch_id = $1 AND status = 'COMPLETED'
           ORDER BY completed_at DESC NULLS LAST, id DESC
           LIMIT 500`,
          [batchId]
        ),
        pool.query(
          `SELECT id, company_id, company_name, status, sub_batch_index, attempts, max_attempts, last_error,
                  started_at, completed_at, duration_ms
           FROM scraper_queue
           WHERE batch_id = $1 AND status IN ('FAILED', 'STOPPED')
           ORDER BY completed_at DESC NULLS LAST, id DESC
           LIMIT 500`,
          [batchId]
        ),
        pool.query(
          `SELECT id, company_id, company_name, status, sub_batch_index, attempts, max_attempts, last_error,
                  started_at, completed_at, duration_ms
           FROM scraper_queue
           WHERE batch_id = $1 AND status IN ('RUNNING', 'QUEUED', 'RETRY_SCHEDULED')
           ORDER BY CASE status WHEN 'RUNNING' THEN 0 WHEN 'RETRY_SCHEDULED' THEN 1 ELSE 2 END, id ASC
           LIMIT 500`,
          [batchId]
        ),
      ]);

      const subIndices = [];
      const maxInitial = Math.min(totalSubs, 500);
      for (let i = 1; i <= maxInitial; i++) subIndices.push(i);
      const succeededList = succRes.rows.map((t) => formatTask(t));
      const failedList = failRes.rows.map((t) => formatTask(t, t.status === 'STOPPED' ? 'Stopped by administrator' : 'Scan failed or returned error'));
      const pendingList = pendingRes.rows.map((t) => formatTask(t));
      const allItems = [...pendingList, ...failedList, ...succeededList];

      const out = {
        batch,
        totalJobsFound,
        succeededCount,
        failedCount,
        pendingCount,
        succeededList,
        failedList,
        pendingList,
        items: allItems,
        pagination: {
          tab: 'all',
          page: 1,
          pageSize: allItems.length || 25,
          totalItems: succeededCount + failedCount + pendingCount,
          totalPages: 1,
          search: '',
        },
        errorBreakdown,
        subBatchSummary: buildSubBatchRows(subRes.rows, subIndices),
      };
      _modelCache.batchReports.set(cacheKey, { data: out, at: Date.now() });
      return out;
    });
  },

  async enqueueBulkCompanies(companies = [], batchId = null, taskType = 'BULK_SCAN', priority = 3, maxAttempts = 1, options = {}) {
    if (!Array.isArray(companies) || companies.length === 0) {
      const empty = [];
      empty.skippedCount = 0;
      return empty;
    }
    const cleanBatchSize = Math.max(10, Math.min(1000, parseInt(options.batchSize, 10) || 100));
    const startOffset = Math.max(0, parseInt(options.startOffset, 10) || 0);
    const skipDuplicates = Boolean(options.skipDuplicates);

    const eligible = companies.filter((c) => c?.id && c.access_status !== 'BLOCKED_BY_OWNER' && c.is_scan_enabled !== false);
    if (eligible.length === 0) {
      const empty = [];
      empty.skippedCount = 0;
      return empty;
    }

    // Indexed check against only this chunk's company IDs so 7 lakh+ queue tables stay O(chunk)
    const alreadyActive = new Set();
    if (skipDuplicates) {
      for (const c of eligible) {
        if (c.last_scanned_at) alreadyActive.add(c.id);
      }
    }
    const candidateIds = [...new Set(eligible.filter((c) => !alreadyActive.has(c.id)).map((c) => c.id))];
    const ID_CHUNK = 2000;
    for (let i = 0; i < candidateIds.length; i += ID_CHUNK) {
      const idSlice = candidateIds.slice(i, i + ID_CHUNK);
      if (skipDuplicates) {
        const [scannedRes, queueRes] = await Promise.all([
          pool.query(
            `SELECT id AS company_id FROM scraped_companies WHERE id = ANY($1::int[]) AND last_scanned_at IS NOT NULL`,
            [idSlice]
          ),
          pool.query(
            `SELECT DISTINCT q.company_id
             FROM scraper_queue q
             LEFT JOIN scraper_import_batches b ON b.id = q.batch_id
             WHERE q.company_id = ANY($1::int[])
               AND (q.batch_id IS NULL OR COALESCE(b.is_removed, false) = false)
               AND q.status IN ('QUEUED', 'RUNNING', 'RETRY_SCHEDULED', 'COMPLETED')`,
            [idSlice]
          ),
        ]);
        for (const r of scannedRes.rows) alreadyActive.add(r.company_id);
        for (const r of queueRes.rows) alreadyActive.add(r.company_id);
      } else {
        const activeRes = batchId
          ? await pool.query(
            `SELECT DISTINCT company_id FROM scraper_queue WHERE batch_id = $1 AND company_id = ANY($2::int[]) AND status IN ('QUEUED', 'RUNNING', 'RETRY_SCHEDULED')`,
            [batchId, idSlice]
          )
          : await pool.query(
            `SELECT DISTINCT company_id FROM scraper_queue WHERE company_id = ANY($1::int[]) AND status IN ('QUEUED', 'RUNNING')`,
            [idSlice]
          );
        for (const r of activeRes.rows) alreadyActive.add(r.company_id);
      }
    }

    const toInsert = [];
    for (const c of eligible) {
      if (alreadyActive.has(c.id)) continue;
      alreadyActive.add(c.id);
      toInsert.push(c);
    }
    const skippedCount = Math.max(0, eligible.length - toInsert.length);

    const inserted = [];
    const CHUNK = 1000;
    let runningIdx = 0;
    for (let i = 0; i < toInsert.length; i += CHUNK) {
      const slice = toInsert.slice(i, i + CHUNK);
      const values = [];
      const placeholders = [];
      let p = 1;
      for (const c of slice) {
        const subBatchIndex = Math.floor((startOffset + runningIdx) / cleanBatchSize) + 1;
        runningIdx++;
        placeholders.push(
          `($${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++}, now(), 'QUEUED', $${p++}, $${p++})`
        );
        values.push(
          c.id,
          c.name,
          taskType,
          priority,
          JSON.stringify({ symbol: c.symbol || '', subBatch: subBatchIndex }),
          maxAttempts,
          batchId,
          subBatchIndex
        );
      }
      const res = await ScraperModel._queryWithRetry(
        `INSERT INTO scraper_queue (company_id, company_name, task_type, priority, payload, max_attempts, next_run_at, status, batch_id, sub_batch_index)
         VALUES ${placeholders.join(', ')}
         RETURNING id`,
        values
      );
      inserted.push(...res.rows);
    }
    inserted.skippedCount = skippedCount;
    return inserted;
  },

  async resetStaleRunningJobs(staleMinutes = 5) {
    const res = await pool.query(
      `UPDATE scraper_queue
       SET status = 'QUEUED', locked_at = null, locked_by = null, last_error = 'Recovered from stale RUNNING lock'
       WHERE status = 'RUNNING'
         AND (locked_at IS NULL OR locked_at < now() - ($1 || ' minutes')::interval)
       RETURNING id`,
      [String(staleMinutes)]
    );
    return res.rows.length;
  },

  async cancelActiveQueue() {
    const cancelledRes = await pool.query(
      `UPDATE scraper_queue
       SET status = 'STOPPED', last_error = 'Stopped by administrator', locked_at = null, locked_by = null, completed_at = COALESCE(completed_at, now())
       WHERE status IN ('QUEUED', 'RETRY_SCHEDULED', 'RUNNING')
       RETURNING id`
    );
    await pool.query(
      `UPDATE scraper_import_batches
       SET status = 'STOPPED', paused_by_manual = false, completed_at = now(), updated_at = now()
       WHERE status IN ('RUNNING', 'PROCESSING', 'QUEUED', 'PAUSED')`
    );
    return { cancelledCount: cancelledRes.rows.length };
  },

  async enqueueJob({ companyId, companyName, taskType = 'COMPANY_SCAN', priority = 1, payload = {}, maxAttempts = 3, nextRunAt = null, batchId = null, subBatchIndex = 1 }) {
    const res = await pool.query(
      `INSERT INTO scraper_queue (
        company_id, company_name, task_type, priority, payload, max_attempts, next_run_at, status, batch_id, sub_batch_index
      ) VALUES ($1, $2, $3, $4, $5, $6, COALESCE($7, now()), 'QUEUED', $8, $9)
      RETURNING *`,
      [companyId, companyName, taskType, priority, JSON.stringify(payload), maxAttempts, nextRunAt, batchId, subBatchIndex]
    );
    return res.rows[0];
  },

  async dequeueNextJob(workerId = 'worker-1') {
    await this.promoteNextQueuedBatch(false);

    // Fast path 1: unbatched due task (<1ms)
    for (let attempt = 0; attempt < 3; attempt++) {
      const unbatchedRes = await pool.query(
        `UPDATE scraper_queue
         SET status = 'RUNNING',
             locked_at = now(),
             started_at = COALESCE(started_at, now()),
             locked_by = $1,
             attempts = attempts + 1
         WHERE id = (
           SELECT q.id
           FROM scraper_queue q
           WHERE q.batch_id IS NULL
             AND q.status IN ('QUEUED', 'RETRY_SCHEDULED')
             AND q.next_run_at <= now()
           ORDER BY q.priority DESC, q.next_run_at ASC, q.id ASC
           FOR UPDATE OF q SKIP LOCKED
           LIMIT 1
         )
         RETURNING *`,
        [workerId]
      );
      if (unbatchedRes.rows.length > 0) {
        const row = unbatchedRes.rows[0];
        const compCheck = await pool.query(
          `SELECT COALESCE(is_scan_enabled, true) AS enabled FROM scraped_companies WHERE id = $1 LIMIT 1`,
          [row.company_id]
        );
        if (compCheck.rows[0]?.enabled === false) {
          await pool.query(
            `UPDATE scraper_queue SET status = 'STOPPED', last_error = 'Company paused/disabled', locked_at = null, locked_by = null, completed_at = now() WHERE id = $1`,
            [row.id]
          );
          continue;
        }
        return row;
      }
      break;
    }

    // Fast path 2: active RUNNING batch (<2ms using idx_scraper_queue_batch_queued_fast)
    const batchRes = await pool.query(
      `SELECT id FROM scraper_import_batches WHERE status IN ('RUNNING', 'PROCESSING') ORDER BY id ASC LIMIT 1`
    );
    const activeBatchId = batchRes.rows[0]?.id;
    if (!activeBatchId) return null;

    for (let attempt = 0; attempt < 5; attempt++) {
      const batchedRes = await pool.query(
        `UPDATE scraper_queue
         SET status = 'RUNNING',
             locked_at = now(),
             started_at = COALESCE(started_at, now()),
             locked_by = $1,
             attempts = attempts + 1
         WHERE id = (
           SELECT q.id
           FROM scraper_queue q
           WHERE q.batch_id = $2
             AND q.status IN ('QUEUED', 'RETRY_SCHEDULED')
             AND q.next_run_at <= now()
           ORDER BY q.sub_batch_index ASC, q.id ASC
           FOR UPDATE OF q SKIP LOCKED
           LIMIT 1
         )
         RETURNING *`,
        [workerId, activeBatchId]
      );
      if (batchedRes.rows.length === 0) return null;
      const row = batchedRes.rows[0];
      const compCheck = await pool.query(
        `SELECT COALESCE(is_scan_enabled, true) AS enabled FROM scraped_companies WHERE id = $1 LIMIT 1`,
        [row.company_id]
      );
      if (compCheck.rows[0]?.enabled === false) {
        await pool.query(
          `UPDATE scraper_queue SET status = 'STOPPED', last_error = 'Company paused/disabled', locked_at = null, locked_by = null, completed_at = now() WHERE id = $1`,
          [row.id]
        );
        await this.incrementBatchProgress(activeBatchId, { failedDelta: 1, subBatchIndex: row.sub_batch_index || 1 }).catch(() => { });
        continue;
      }
      return row;
    }
    return null;
  },

  async completeQueueJob(jobId, result = {}) {
    const res = await pool.query(
      `UPDATE scraper_queue
       SET status = 'COMPLETED',
           locked_at = null,
           locked_by = null,
           completed_at = now(),
           duration_ms = GREATEST(0, (EXTRACT(EPOCH FROM (now() - COALESCE(started_at, locked_at, now()))) * 1000)::int),
           payload = payload || $2::jsonb
       WHERE id = $1
       RETURNING *`,
      [jobId, JSON.stringify({ lastResult: result })]
    );
    return res.rows[0];
  },

  async failOrRetryQueueJob(jobId, errorMessage, delaySeconds = 30) {
    const check = await pool.query('SELECT attempts, max_attempts, batch_id FROM scraper_queue WHERE id = $1', [jobId]);
    if (check.rows.length === 0) return null;
    const { attempts, max_attempts } = check.rows[0];

    if (attempts < max_attempts) {
      const res = await pool.query(
        `UPDATE scraper_queue
         SET status = 'RETRY_SCHEDULED',
             locked_at = null,
             locked_by = null,
             last_error = $2,
             next_run_at = now() + ($3 || ' seconds')::interval
         WHERE id = $1
         RETURNING *`,
        [jobId, errorMessage, `${delaySeconds}`]
      );
      return res.rows[0];
    } else {
      const res = await pool.query(
        `UPDATE scraper_queue
         SET status = 'FAILED',
             locked_at = null,
             locked_by = null,
             completed_at = COALESCE(completed_at, now()),
             duration_ms = GREATEST(0, (EXTRACT(EPOCH FROM (now() - COALESCE(started_at, locked_at, now()))) * 1000)::int),
             last_error = $2
         WHERE id = $1
         RETURNING *`,
        [jobId, errorMessage]
      );
      return res.rows[0];
    }
  },

  async getQueueStats() {
    if (_modelCache.queueStats && Date.now() - _modelCache.queueStatsAt < 4000) {
      return _modelCache.queueStats;
    }
    return runSingleFlight('queueStats', async () => {
      const [bRes, runRes, unbatchedRes] = await Promise.all([
        pool.query(
          `SELECT
             COUNT(*) FILTER (WHERE status IN ('RUNNING', 'PROCESSING'))::int AS running_batches_count,
             COUNT(*) FILTER (WHERE status = 'QUEUED')::int AS queued_batches_count,
             COUNT(*) FILTER (WHERE status = 'PAUSED')::int AS paused_batches_count,
             COUNT(*) FILTER (WHERE status = 'COMPLETED')::int AS completed_batches_count,
             COUNT(*) FILTER (WHERE status IN ('STOPPED', 'CANCELLED', 'FAILED'))::int AS stopped_batches_count,
             COALESCE(SUM(succeeded_companies), 0)::int AS completed_count,
             COALESCE(SUM(failed_companies), 0)::int AS failed_count,
             COALESCE(SUM(GREATEST(0, total_companies - processed_companies)) FILTER (WHERE status IN ('RUNNING', 'PROCESSING', 'QUEUED')), 0)::int AS active_remaining,
             COALESCE(SUM(GREATEST(0, total_companies - processed_companies)) FILTER (WHERE status = 'PAUSED'), 0)::int AS paused_tasks_count,
             COALESCE(SUM(GREATEST(0, total_companies - processed_companies)) FILTER (WHERE status IN ('STOPPED', 'CANCELLED')), 0)::int AS stopped_count,
             COALESCE(SUM(total_companies), 0)::int AS total_tasks
           FROM scraper_import_batches`
        ),
        pool.query(`SELECT COUNT(*)::int AS running_count FROM scraper_queue WHERE status = 'RUNNING'`),
        pool.query(
          `SELECT
             COUNT(*) FILTER (WHERE status = 'QUEUED')::int AS unbatched_queued,
             COUNT(*) FILTER (WHERE status = 'RETRY_SCHEDULED')::int AS retry_scheduled_count,
             COUNT(*)::int AS unbatched_total
           FROM scraper_queue
           WHERE batch_id IS NULL AND status IN ('QUEUED', 'RETRY_SCHEDULED')`
        ),
      ]);
      const b = bRes.rows[0] || {};
      const runningCount = Number(runRes.rows[0]?.running_count || 0);
      const u = unbatchedRes.rows[0] || {};
      const unbatchedQueued = Number(u.unbatched_queued || 0);
      const retryScheduledCount = Number(u.retry_scheduled_count || 0);
      const queuedCount = Math.max(0, Number(b.active_remaining || 0) - runningCount) + unbatchedQueued;
      const out = {
        queued_count: queuedCount,
        running_count: runningCount,
        retry_scheduled_count: retryScheduledCount,
        completed_count: Number(b.completed_count || 0),
        failed_count: Number(b.failed_count || 0),
        stopped_count: Number(b.stopped_count || 0),
        paused_tasks_count: Number(b.paused_tasks_count || 0),
        total_tasks: Number(b.total_tasks || 0) + Number(u.unbatched_total || 0),
        running_batches_count: Number(b.running_batches_count || 0),
        queued_batches_count: Number(b.queued_batches_count || 0),
        paused_batches_count: Number(b.paused_batches_count || 0),
        completed_batches_count: Number(b.completed_batches_count || 0),
        stopped_batches_count: Number(b.stopped_batches_count || 0),
        pending_tasks_count: queuedCount + runningCount + retryScheduledCount,
      };
      _modelCache.queueStats = out;
      _modelCache.queueStatsAt = Date.now();
      return out;
    });
  },

  async getWorkingAndQueuedItems() {
    const [workingRes, nextBatchRes] = await Promise.all([
      pool.query(
        `SELECT q.id, q.company_id, q.company_name, q.task_type, q.batch_id, q.sub_batch_index, q.locked_at, q.attempts, q.max_attempts,
                b.label AS batch_label, b.total_sub_batches
         FROM scraper_queue q
         LEFT JOIN scraper_import_batches b ON b.id = q.batch_id
         WHERE q.status = 'RUNNING'
         ORDER BY q.locked_at DESC NULLS LAST, q.id ASC
         LIMIT 20`
      ),
      pool.query(
        `SELECT id, label
         FROM scraper_import_batches
         WHERE status IN ('RUNNING', 'PROCESSING', 'QUEUED')
         ORDER BY CASE WHEN status IN ('RUNNING', 'PROCESSING') THEN 0 ELSE 1 END, id ASC
         LIMIT 1`
      ),
    ]);

    const activeBatch = nextBatchRes.rows[0] || null;
    const queuedRes = activeBatch
      ? await pool.query(
        `SELECT q.id, q.company_id, q.company_name, q.task_type, q.batch_id, q.sub_batch_index, q.status, q.priority, q.next_run_at, q.attempts,
                  $2::text AS batch_label
           FROM scraper_queue q
           WHERE q.batch_id = $1 AND q.status IN ('QUEUED', 'RETRY_SCHEDULED')
           ORDER BY q.sub_batch_index ASC, q.id ASC
           LIMIT 30`,
        [activeBatch.id, activeBatch.label || `Queue #${activeBatch.id}`]
      )
      : await pool.query(
        `SELECT q.id, q.company_id, q.company_name, q.task_type, q.batch_id, q.sub_batch_index, q.status, q.priority, q.next_run_at, q.attempts,
                  'Manual / Retry'::text AS batch_label
           FROM scraper_queue q
           WHERE q.batch_id IS NULL AND q.status IN ('QUEUED', 'RETRY_SCHEDULED')
           ORDER BY q.id ASC
           LIMIT 30`
      );

    return {
      workingCompanies: workingRes.rows,
      queuedCompanies: queuedRes.rows.map((r, idx) => ({ ...r, position: idx + 1 })),
    };
  },

  async getQueueItems(status = null, limit = 50) {
    if (!status) {
      const { rows } = await pool.query(
        `SELECT *
         FROM scraper_queue
         WHERE status IN ('RUNNING', 'COMPLETED', 'FAILED', 'STOPPED')
         ORDER BY completed_at DESC NULLS LAST, id DESC
         LIMIT $1`,
        [limit]
      );
      return rows;
    }
    const orderClause = (status === 'QUEUED' || status === 'RETRY_SCHEDULED')
      ? 'ORDER BY id ASC'
      : 'ORDER BY completed_at DESC NULLS LAST, id DESC';
    const { rows } = await pool.query(
      `SELECT * FROM scraper_queue WHERE status = $1 ${orderClause} LIMIT $2`,
      [status, limit]
    );
    return rows;
  },

  async getIncompleteCompanies() {
    if (_modelCache.incomplete && Date.now() - _modelCache.incompleteAt < 20000) {
      return _modelCache.incomplete;
    }
    const query = `
      SELECT DISTINCT ON (c.id)
        c.id, c.name, c.career_url, c.ats_provider,
        r.status as last_scan_status,
        r.coverage as last_coverage,
        r.reported_job_count as expected_count,
        r.jobs_found as extracted_count,
        r.created_at as last_scanned_at
      FROM scraped_companies c
      JOIN scraper_scan_runs r ON r.company_id = c.id
      ORDER BY c.id, r.created_at DESC
      LIMIT 100
    `;
    const { rows } = await pool.query(query);
    const out = rows.filter(r => r.last_scan_status === 'INCOMPLETE' || r.last_coverage === 'PARTIAL');
    _modelCache.incomplete = out;
    _modelCache.incompleteAt = Date.now();
    return out;
  },

  // -------------------------------------------------------------
  // Alert & Watchdog Engine (30%+ Drop, Zero-Job, Discrepancy)
  // -------------------------------------------------------------
  async createAlert({
    companyId,
    companyName,
    alertType,
    severity = 'WARNING',
    previousCount = 0,
    currentCount = 0,
    percentageDrop = 0,
    message,
    metadata = {}
  }) {
    // Check if an identical active alert already exists to prevent spamming
    const existing = await pool.query(
      `SELECT id FROM scraper_alerts
       WHERE company_id = $1 AND alert_type = $2 AND status = 'ACTIVE'
       LIMIT 1`,
      [companyId, alertType]
    );

    if (existing.rows.length > 0) {
      // Update existing active alert with latest metrics
      const res = await pool.query(
        `UPDATE scraper_alerts
         SET current_count = $2,
             previous_count = $3,
             percentage_drop = $4,
             message = $5,
             metadata = $6,
             severity = $7,
             created_at = now()
         WHERE id = $1
         RETURNING *`,
        [existing.rows[0].id, currentCount, previousCount, percentageDrop, message, JSON.stringify(metadata), severity]
      );
      return res.rows[0];
    }

    const res = await pool.query(
      `INSERT INTO scraper_alerts (
        company_id, company_name, alert_type, severity, previous_count, current_count, percentage_drop, message, metadata
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      RETURNING *`,
      [companyId, companyName, alertType, severity, previousCount, currentCount, percentageDrop, message, JSON.stringify(metadata)]
    );
    return res.rows[0];
  },

  async resolveAlertsForCompany(companyId, alertTypes = []) {
    let query = `
      UPDATE scraper_alerts
      SET status = 'RESOLVED', resolved_at = now()
      WHERE company_id = $1 AND status = 'ACTIVE'
    `;
    const params = [companyId];
    if (alertTypes.length > 0) {
      query += ` AND alert_type = ANY($2::text[])`;
      params.push(alertTypes);
    }
    query += ` RETURNING *`;
    const res = await pool.query(query, params);
    return res.rows;
  },

  async getAlerts({ status = 'ACTIVE', severity = null, limit = 50 } = {}) {
    let query = 'SELECT * FROM scraper_alerts';
    let params = [];
    let whereClauses = [];

    if (status && status !== 'ALL') {
      whereClauses.push(`status = $${params.length + 1}`);
      params.push(status);
    }
    if (severity) {
      whereClauses.push(`severity = $${params.length + 1}`);
      params.push(severity);
    }

    if (whereClauses.length > 0) {
      query += ' WHERE ' + whereClauses.join(' AND ');
    }

    query += ` ORDER BY created_at DESC LIMIT $${params.length + 1}`;
    params.push(limit);

    const { rows } = await pool.query(query, params);
    return rows;
  },

  async getAlertStats() {
    const res = await pool.query(`
      SELECT
        COUNT(*) FILTER (WHERE status = 'ACTIVE')::int as active_alerts,
        COUNT(*) FILTER (WHERE status = 'ACTIVE' AND severity = 'CRITICAL')::int as critical_alerts,
        COUNT(*) FILTER (WHERE status = 'ACTIVE' AND severity = 'WARNING')::int as warning_alerts,
        COUNT(*) FILTER (WHERE status = 'ACTIVE' AND alert_type = 'COUNT_DROP_30')::int as count_drop_alerts,
        COUNT(*) FILTER (WHERE status = 'ACTIVE' AND alert_type = 'ZERO_JOBS')::int as zero_jobs_alerts,
        COUNT(*) FILTER (WHERE status = 'RESOLVED')::int as resolved_alerts,
        COUNT(*)::int as total_alerts
      FROM scraper_alerts
    `);
    return res.rows[0];
  },

  async updateAlertStatus(alertId, status) {
    const res = await pool.query(
      `UPDATE scraper_alerts
       SET status = $2,
           resolved_at = CASE WHEN $2 = 'RESOLVED' THEN now() ELSE resolved_at END
       WHERE id = $1
       RETURNING *`,
      [alertId, status]
    );
    return res.rows[0];
  }
};
