import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { DatabaseSync } from 'node:sqlite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DRIVER = (process.env.DB_DRIVER || 'sqlite').toLowerCase().trim();

let sqliteDb = null;
let mysqlPool = null;
let pgPool = null;

export const SEEDED_15_PORTALS = [
  // A) Fresher
  {
    priority_order: 1,
    group_name: 'Fresher',
    name: 'Internshala',
    slug: 'internshala',
    url: 'https://internshala.com/jobs/',
    extract_mode: 'preset',
    extract_config: {
      extract_fields: ['company_name', 'website', 'city', 'category'],
      notes: 'Stage 1: Fresher companies directory/listings (Monthly, new companies only)',
    },
  },
  {
    priority_order: 2,
    group_name: 'Fresher',
    name: 'Unstop',
    slug: 'unstop',
    url: 'https://unstop.com/api/public/opportunity/search-result?opportunity=jobs&per_page=30&page=1',
    extract_mode: 'json_api',
    extract_config: {
      json_items_path: 'data.data',
      company_field: 'organisation.name',
      website_field: 'organisation.website',
      city_field: 'jobDetail.locations',
      category_field: 'category',
      default_city: 'India',
      default_category: 'Fresher',
      notes: 'Stage 1: Campus & fresher hiring companies via public JSON listing API',
    },
  },
  {
    priority_order: 3,
    group_name: 'Fresher',
    name: 'HelloIntern / LetsIntern',
    slug: 'hellointern-letsintern',
    url: 'https://www.hellointern.com/internships',
    extract_mode: 'preset',
    extract_config: {
      extract_fields: ['company_name', 'website', 'city', 'category'],
      notes: 'Stage 1: Internship & fresher companies',
    },
  },
  {
    priority_order: 4,
    group_name: 'Fresher',
    name: 'Hirist',
    slug: 'hirist',
    url: 'https://www.hirist.tech/c/backend-development-jobs',
    extract_mode: 'preset',
    extract_config: {
      render_js: true,
      extract_fields: ['company_name', 'website', 'city', 'category'],
      default_category: 'Fresher',
      notes: 'Stage 1: Tech fresher & startup companies (JS-rendered, robots.txt compliant)',
    },
  },

  // B) Remote
  {
    priority_order: 5,
    group_name: 'Remote',
    name: 'RemoteOK',
    slug: 'remoteok',
    url: 'https://remoteok.com/api',
    extract_mode: 'json_api',
    extract_config: {
      json_items_path: '',
      company_field: 'company',
      website_field: 'company_url',
      fallback_url_field: 'url',
      city_field: 'location',
      category_field: 'tags',
      default_city: 'Remote',
      default_category: 'Remote',
    },
  },
  {
    priority_order: 6,
    group_name: 'Remote',
    name: 'We Work Remotely',
    slug: 'we-work-remotely',
    url: 'https://weworkremotely.com/remote-jobs.rss',
    extract_mode: 'rss',
    extract_config: {
      default_city: 'Remote',
      default_category: 'Remote',
      split_colon_company: true,
    },
  },
  {
    priority_order: 7,
    group_name: 'Remote',
    name: 'Remotive',
    slug: 'remotive',
    url: 'https://remotive.com/remote-jobs/feed',
    extract_mode: 'rss',
    extract_config: {
      default_city: 'Remote',
      default_category: 'Remote',
    },
  },

  // C) Govt
  {
    priority_order: 8,
    group_name: 'Govt',
    name: 'NCS (ncs.gov.in)',
    slug: 'ncs-gov-in',
    url: 'https://www.ncs.gov.in/job-listing',
    extract_mode: 'preset',
    extract_config: {
      render_js: true,
      extract_fields: ['company_name', 'website', 'city', 'category'],
      default_city: 'India',
      default_category: 'Govt',
    },
  },
  {
    priority_order: 9,
    group_name: 'Govt',
    name: 'Employment News',
    slug: 'employment-news',
    url: 'https://employmentnews.gov.in/',
    extract_mode: 'preset',
    extract_config: {
      extract_fields: ['company_name', 'website', 'city', 'category'],
      default_category: 'Govt',
    },
  },
  {
    priority_order: 10,
    group_name: 'Govt',
    name: 'Sarkari Result',
    slug: 'sarkari-result',
    url: 'https://www.sarkariresult.com/latestjob.php',
    extract_mode: 'preset',
    extract_config: {
      extract_fields: ['company_name', 'website', 'city', 'category'],
      default_category: 'Govt',
    },
  },

  // D) Tech + Design
  {
    priority_order: 11,
    group_name: 'Tech + Design',
    name: 'HackerRank / HackerEarth Jobs',
    slug: 'hackerrank-hackerearth',
    url: 'https://www.hackerearth.com/companies/',
    extract_mode: 'preset',
    extract_config: {
      extract_fields: ['company_name', 'website', 'city', 'category'],
      default_city: 'India',
      default_category: 'Tech + Design',
    },
  },
  {
    priority_order: 12,
    group_name: 'Tech + Design',
    name: 'Dribbble / Behance Jobs',
    slug: 'dribbble-behance',
    url: 'https://dribbble.com/jobs',
    extract_mode: 'preset',
    extract_config: {
      extract_fields: ['company_name', 'website', 'city', 'category'],
      default_category: 'Tech + Design',
    },
  },

  // E) Blue Collar
  {
    priority_order: 13,
    group_name: 'Blue Collar',
    name: 'JobHai',
    slug: 'jobhai',
    url: 'https://www.jobhai.com/',
    extract_mode: 'preset',
    extract_config: {
      extract_fields: ['company_name', 'website', 'city', 'category'],
      default_category: 'Blue Collar',
    },
  },
  {
    priority_order: 14,
    group_name: 'Blue Collar',
    name: 'Hirect',
    slug: 'hirect',
    url: 'https://www.hirect.in/',
    extract_mode: 'preset',
    extract_config: {
      extract_fields: ['company_name', 'website', 'city', 'category'],
      default_category: 'Blue Collar',
    },
  },
  {
    priority_order: 15,
    group_name: 'Blue Collar',
    name: 'Jooble',
    slug: 'jooble',
    url: 'https://in.jooble.org/',
    extract_mode: 'preset',
    extract_config: {
      extract_fields: ['company_name', 'website', 'city', 'category'],
      default_category: 'Blue Collar',
    },
  },
];

function translatePlaceholdersForPg(sql) {
  let idx = 0;
  return sql.replace(/\?/g, () => `$${++idx}`);
}

export function getDbDriver() {
  return DRIVER;
}

export async function queryAll(sql, params = []) {
  if (DRIVER === 'sqlite') {
    const stmt = sqliteDb.prepare(sql);
    return stmt.all(...params).map((r) => ({ ...r }));
  }
  if (DRIVER === 'mysql') {
    const [rows] = await mysqlPool.execute(sql, params);
    return Array.isArray(rows) ? rows.map((r) => ({ ...r })) : [];
  }
  if (DRIVER === 'postgres') {
    const res = await pgPool.query(translatePlaceholdersForPg(sql), params);
    return res.rows.map((r) => ({ ...r }));
  }
  throw new Error(`Unsupported DB_DRIVER: ${DRIVER}`);
}

export async function queryOne(sql, params = []) {
  const rows = await queryAll(sql, params);
  return rows[0] || null;
}

export async function execute(sql, params = []) {
  if (DRIVER === 'sqlite') {
    const stmt = sqliteDb.prepare(sql);
    const res = stmt.run(...params);
    return {
      changes: Number(res.changes || 0),
      lastInsertId: Number(res.lastInsertRowid || 0),
    };
  }
  if (DRIVER === 'mysql') {
    const [res] = await mysqlPool.execute(sql, params);
    return {
      changes: Number(res.affectedRows || 0),
      lastInsertId: Number(res.insertId || 0),
    };
  }
  if (DRIVER === 'postgres') {
    const pgSql = translatePlaceholdersForPg(sql);
    const isInsert = /^\s*insert\s+/i.test(pgSql) && !/\breturning\b/i.test(pgSql);
    const finalSql = isInsert ? `${pgSql} RETURNING id` : pgSql;
    try {
      const res = await pgPool.query(finalSql, params);
      return {
        changes: Number(res.rowCount || 0),
        lastInsertId: Number(res.rows?.[0]?.id || 0),
      };
    } catch {
      const res = await pgPool.query(pgSql, params);
      return {
        changes: Number(res.rowCount || 0),
        lastInsertId: 0,
      };
    }
  }
  throw new Error(`Unsupported DB_DRIVER: ${DRIVER}`);
}

async function createSchema() {
  if (DRIVER === 'sqlite') {
    sqliteDb.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS v2_portals (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        priority_order INTEGER NOT NULL DEFAULT 100,
        group_name TEXT NOT NULL DEFAULT 'Custom',
        name TEXT NOT NULL,
        slug TEXT NOT NULL UNIQUE,
        url TEXT NOT NULL,
        is_enabled INTEGER NOT NULL DEFAULT 1,
        frequency TEXT NOT NULL DEFAULT 'MONTHLY',
        extract_mode TEXT NOT NULL DEFAULT 'preset',
        extract_config TEXT NOT NULL DEFAULT '{}',
        is_builtin INTEGER NOT NULL DEFAULT 0,
        last_run_at TEXT,
        last_status TEXT DEFAULT 'NEVER_RUN',
        last_error TEXT,
        companies_found_count INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS v2_company_master (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        company_name TEXT NOT NULL,
        normalized_name TEXT NOT NULL,
        website TEXT DEFAULT '',
        normalized_domain TEXT DEFAULT '',
        career_url TEXT DEFAULT '',
        city TEXT DEFAULT '',
        category TEXT DEFAULT '',
        source_portal_id INTEGER,
        source_portal_name TEXT DEFAULT '',
        stage2_enabled INTEGER NOT NULL DEFAULT 1,
        last_stage2_run_at TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE INDEX IF NOT EXISTS idx_v2_cm_domain ON v2_company_master(normalized_domain);
      CREATE INDEX IF NOT EXISTS idx_v2_cm_name ON v2_company_master(normalized_name);
      CREATE INDEX IF NOT EXISTS idx_v2_cm_portal ON v2_company_master(source_portal_id);

      CREATE TABLE IF NOT EXISTS v2_stage2_jobs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        company_id INTEGER,
        company_name TEXT NOT NULL,
        title TEXT NOT NULL,
        city TEXT DEFAULT '',
        salary TEXT DEFAULT '',
        original_apply_url TEXT NOT NULL,
        apply_url_hash TEXT NOT NULL UNIQUE,
        source_portal_name TEXT DEFAULT '',
        synced_to_lucohire INTEGER NOT NULL DEFAULT 0,
        discovered_at TEXT NOT NULL DEFAULT (datetime('now')),
        last_seen_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS v2_portal_runs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        portal_id INTEGER,
        portal_name TEXT DEFAULT '',
        stage TEXT NOT NULL DEFAULT 'STAGE_1',
        status TEXT NOT NULL DEFAULT 'SUCCESS',
        items_found INTEGER NOT NULL DEFAULT 0,
        new_items INTEGER NOT NULL DEFAULT 0,
        duplicates_skipped INTEGER NOT NULL DEFAULT 0,
        robots_blocked INTEGER NOT NULL DEFAULT 0,
        notes TEXT DEFAULT '',
        started_at TEXT NOT NULL DEFAULT (datetime('now')),
        finished_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS v2_settings (
        setting_key TEXT PRIMARY KEY,
        setting_value TEXT NOT NULL,
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS v2_college_students (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        college_name TEXT NOT NULL,
        college_url TEXT NOT NULL,
        student_name TEXT NOT NULL,
        course_branch TEXT DEFAULT '',
        batch_year TEXT DEFAULT '',
        roll_or_id TEXT DEFAULT '',
        email TEXT DEFAULT '',
        phone TEXT DEFAULT '',
        profile_url TEXT DEFAULT '',
        skills_or_notes TEXT DEFAULT '',
        source_page_url TEXT NOT NULL,
        dedup_hash TEXT NOT NULL UNIQUE,
        discovered_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE INDEX IF NOT EXISTS idx_v2_cs_college ON v2_college_students(college_name);

      CREATE TABLE IF NOT EXISTS v2_college_directories (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        college_name TEXT NOT NULL,
        directory_url TEXT NOT NULL UNIQUE,
        course_branch TEXT DEFAULT '',
        is_builtin INTEGER NOT NULL DEFAULT 0,
        last_run_at TEXT,
        last_status TEXT DEFAULT 'NEVER_RUN',
        students_found INTEGER NOT NULL DEFAULT 0,
        new_inserted INTEGER NOT NULL DEFAULT 0,
        duplicates_blocked INTEGER NOT NULL DEFAULT 0,
        last_error TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
    `);
    return;
  }

  if (DRIVER === 'mysql') {
    const stmts = [
      `CREATE TABLE IF NOT EXISTS v2_portals (
        id INT AUTO_INCREMENT PRIMARY KEY,
        priority_order INT NOT NULL DEFAULT 100,
        group_name VARCHAR(80) NOT NULL DEFAULT 'Custom',
        name VARCHAR(160) NOT NULL,
        slug VARCHAR(180) NOT NULL UNIQUE,
        url TEXT NOT NULL,
        is_enabled TINYINT(1) NOT NULL DEFAULT 1,
        frequency VARCHAR(20) NOT NULL DEFAULT 'MONTHLY',
        extract_mode VARCHAR(40) NOT NULL DEFAULT 'preset',
        extract_config LONGTEXT NOT NULL,
        is_builtin TINYINT(1) NOT NULL DEFAULT 0,
        last_run_at VARCHAR(40) NULL,
        last_status VARCHAR(40) DEFAULT 'NEVER_RUN',
        last_error TEXT NULL,
        companies_found_count INT NOT NULL DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
      `CREATE TABLE IF NOT EXISTS v2_company_master (
        id INT AUTO_INCREMENT PRIMARY KEY,
        company_name VARCHAR(255) NOT NULL,
        normalized_name VARCHAR(255) NOT NULL,
        website VARCHAR(255) DEFAULT '',
        normalized_domain VARCHAR(191) DEFAULT '',
        career_url TEXT,
        city VARCHAR(160) DEFAULT '',
        category VARCHAR(120) DEFAULT '',
        source_portal_id INT NULL,
        source_portal_name VARCHAR(160) DEFAULT '',
        stage2_enabled TINYINT(1) NOT NULL DEFAULT 1,
        last_stage2_run_at VARCHAR(40) NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_v2_cm_domain (normalized_domain),
        INDEX idx_v2_cm_name (normalized_name(191)),
        INDEX idx_v2_cm_portal (source_portal_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
      `CREATE TABLE IF NOT EXISTS v2_stage2_jobs (
        id INT AUTO_INCREMENT PRIMARY KEY,
        company_id INT NULL,
        company_name VARCHAR(255) NOT NULL,
        title VARCHAR(255) NOT NULL,
        city VARCHAR(160) DEFAULT '',
        salary VARCHAR(160) DEFAULT '',
        original_apply_url TEXT NOT NULL,
        apply_url_hash CHAR(64) NOT NULL UNIQUE,
        source_portal_name VARCHAR(160) DEFAULT '',
        synced_to_lucohire TINYINT(1) NOT NULL DEFAULT 0,
        discovered_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        last_seen_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
      `CREATE TABLE IF NOT EXISTS v2_portal_runs (
        id INT AUTO_INCREMENT PRIMARY KEY,
        portal_id INT NULL,
        portal_name VARCHAR(160) DEFAULT '',
        stage VARCHAR(30) NOT NULL DEFAULT 'STAGE_1',
        status VARCHAR(40) NOT NULL DEFAULT 'SUCCESS',
        items_found INT NOT NULL DEFAULT 0,
        new_items INT NOT NULL DEFAULT 0,
        duplicates_skipped INT NOT NULL DEFAULT 0,
        robots_blocked TINYINT(1) NOT NULL DEFAULT 0,
        notes TEXT,
        started_at VARCHAR(40) NULL,
        finished_at VARCHAR(40) NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
      `CREATE TABLE IF NOT EXISTS v2_settings (
        setting_key VARCHAR(120) PRIMARY KEY,
        setting_value TEXT NOT NULL,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
      `CREATE TABLE IF NOT EXISTS v2_college_students (
        id INT AUTO_INCREMENT PRIMARY KEY,
        college_name VARCHAR(255) NOT NULL,
        college_url TEXT NOT NULL,
        student_name VARCHAR(255) NOT NULL,
        course_branch VARCHAR(200) DEFAULT '',
        batch_year VARCHAR(60) DEFAULT '',
        roll_or_id VARCHAR(120) DEFAULT '',
        email VARCHAR(200) DEFAULT '',
        phone VARCHAR(80) DEFAULT '',
        profile_url TEXT,
        skills_or_notes VARCHAR(300) DEFAULT '',
        source_page_url TEXT NOT NULL,
        dedup_hash CHAR(64) NOT NULL UNIQUE,
        discovered_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_v2_cs_college (college_name(191))
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
      `CREATE TABLE IF NOT EXISTS v2_college_directories (
        id INT AUTO_INCREMENT PRIMARY KEY,
        college_name VARCHAR(255) NOT NULL,
        directory_url VARCHAR(500) NOT NULL UNIQUE,
        course_branch VARCHAR(255) DEFAULT '',
        is_builtin TINYINT(1) NOT NULL DEFAULT 0,
        last_run_at VARCHAR(40) NULL,
        last_status VARCHAR(40) DEFAULT 'NEVER_RUN',
        students_found INT NOT NULL DEFAULT 0,
        new_inserted INT NOT NULL DEFAULT 0,
        duplicates_blocked INT NOT NULL DEFAULT 0,
        last_error TEXT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
    ];
    for (const s of stmts) {
      await mysqlPool.query(s);
    }
    return;
  }

  if (DRIVER === 'postgres') {
    await pgPool.query(`
      CREATE TABLE IF NOT EXISTS v2_portals (
        id SERIAL PRIMARY KEY,
        priority_order INTEGER NOT NULL DEFAULT 100,
        group_name TEXT NOT NULL DEFAULT 'Custom',
        name TEXT NOT NULL,
        slug TEXT NOT NULL UNIQUE,
        url TEXT NOT NULL,
        is_enabled INTEGER NOT NULL DEFAULT 1,
        frequency TEXT NOT NULL DEFAULT 'MONTHLY',
        extract_mode TEXT NOT NULL DEFAULT 'preset',
        extract_config TEXT NOT NULL DEFAULT '{}',
        is_builtin INTEGER NOT NULL DEFAULT 0,
        last_run_at TEXT,
        last_status TEXT DEFAULT 'NEVER_RUN',
        last_error TEXT,
        companies_found_count INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE TABLE IF NOT EXISTS v2_company_master (
        id SERIAL PRIMARY KEY,
        company_name TEXT NOT NULL,
        normalized_name TEXT NOT NULL,
        website TEXT DEFAULT '',
        normalized_domain TEXT DEFAULT '',
        career_url TEXT DEFAULT '',
        city TEXT DEFAULT '',
        category TEXT DEFAULT '',
        source_portal_id INTEGER,
        source_portal_name TEXT DEFAULT '',
        stage2_enabled INTEGER NOT NULL DEFAULT 1,
        last_stage2_run_at TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE INDEX IF NOT EXISTS idx_v2_cm_domain ON v2_company_master(normalized_domain);
      CREATE INDEX IF NOT EXISTS idx_v2_cm_name ON v2_company_master(normalized_name);
      CREATE INDEX IF NOT EXISTS idx_v2_cm_portal ON v2_company_master(source_portal_id);
      CREATE TABLE IF NOT EXISTS v2_stage2_jobs (
        id SERIAL PRIMARY KEY,
        company_id INTEGER,
        company_name TEXT NOT NULL,
        title TEXT NOT NULL,
        city TEXT DEFAULT '',
        salary TEXT DEFAULT '',
        original_apply_url TEXT NOT NULL,
        apply_url_hash TEXT NOT NULL UNIQUE,
        source_portal_name TEXT DEFAULT '',
        synced_to_lucohire INTEGER NOT NULL DEFAULT 0,
        discovered_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE TABLE IF NOT EXISTS v2_portal_runs (
        id SERIAL PRIMARY KEY,
        portal_id INTEGER,
        portal_name TEXT DEFAULT '',
        stage TEXT NOT NULL DEFAULT 'STAGE_1',
        status TEXT NOT NULL DEFAULT 'SUCCESS',
        items_found INTEGER NOT NULL DEFAULT 0,
        new_items INTEGER NOT NULL DEFAULT 0,
        duplicates_skipped INTEGER NOT NULL DEFAULT 0,
        robots_blocked INTEGER NOT NULL DEFAULT 0,
        notes TEXT DEFAULT '',
        started_at TEXT,
        finished_at TEXT
      );
      CREATE TABLE IF NOT EXISTS v2_settings (
        setting_key TEXT PRIMARY KEY,
        setting_value TEXT NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE TABLE IF NOT EXISTS v2_college_students (
        id SERIAL PRIMARY KEY,
        college_name TEXT NOT NULL,
        college_url TEXT NOT NULL,
        student_name TEXT NOT NULL,
        course_branch TEXT DEFAULT '',
        batch_year TEXT DEFAULT '',
        roll_or_id TEXT DEFAULT '',
        email TEXT DEFAULT '',
        phone TEXT DEFAULT '',
        profile_url TEXT DEFAULT '',
        skills_or_notes TEXT DEFAULT '',
        source_page_url TEXT NOT NULL,
        dedup_hash TEXT NOT NULL UNIQUE,
        discovered_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE INDEX IF NOT EXISTS idx_v2_cs_college ON v2_college_students(college_name);

      CREATE TABLE IF NOT EXISTS v2_college_directories (
        id SERIAL PRIMARY KEY,
        college_name TEXT NOT NULL,
        directory_url TEXT NOT NULL UNIQUE,
        course_branch TEXT DEFAULT '',
        is_builtin INTEGER NOT NULL DEFAULT 0,
        last_run_at TEXT,
        last_status TEXT DEFAULT 'NEVER_RUN',
        students_found INTEGER NOT NULL DEFAULT 0,
        new_inserted INTEGER NOT NULL DEFAULT 0,
        duplicates_blocked INTEGER NOT NULL DEFAULT 0,
        last_error TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
    `);
  }
}

async function seedDefaults() {
  for (const p of SEEDED_15_PORTALS) {
    const existing = await queryOne(`SELECT id FROM v2_portals WHERE slug = ?`, [p.slug]);
    if (!existing) {
      await execute(
        `INSERT INTO v2_portals (priority_order, group_name, name, slug, url, is_enabled, frequency, extract_mode, extract_config, is_builtin)
         VALUES (?, ?, ?, ?, ?, 1, 'MONTHLY', ?, ?, 1)`,
        [p.priority_order, p.group_name, p.name, p.slug, p.url, p.extract_mode, JSON.stringify(p.extract_config)]
      );
    }
  }

  // Migrate Remotive from robots-blocked /api/remote-jobs to allowed RSS feed
  const remotiveRow = await queryOne(`SELECT id, url FROM v2_portals WHERE slug = 'remotive'`);
  if (remotiveRow && remotiveRow.url === 'https://remotive.com/api/remote-jobs') {
    await execute(
      `UPDATE v2_portals SET url = ?, extract_mode = ?, extract_config = ?, last_status = 'NEVER_RUN', last_error = NULL WHERE id = ?`,
      [
        'https://remotive.com/remote-jobs/feed',
        'rss',
        JSON.stringify({ default_city: 'Remote', default_category: 'Remote' }),
        remotiveRow.id,
      ]
    );
  }

  // Migrate Unstop & HackerEarth to public JSON endpoints
  const unstopRow = await queryOne(`SELECT id, url FROM v2_portals WHERE slug = 'unstop'`);
  if (unstopRow && unstopRow.url === 'https://unstop.com/jobs') {
    await execute(
      `UPDATE v2_portals SET url = ?, extract_mode = ?, extract_config = ?, last_status = 'NEVER_RUN', last_error = NULL WHERE id = ?`,
      [
        'https://unstop.com/api/public/opportunity/search-result?opportunity=jobs&per_page=30&page=1',
        'json_api',
        JSON.stringify({
          json_items_path: 'data.data',
          company_field: 'organisation.name',
          website_field: 'organisation.website',
          city_field: 'jobDetail.locations',
          category_field: 'category',
          default_city: 'India',
          default_category: 'Fresher',
        }),
        unstopRow.id,
      ]
    );
  }

  const heRow = await queryOne(`SELECT id, url FROM v2_portals WHERE slug = 'hackerrank-hackerearth'`);
  if (
    heRow &&
    (heRow.url === 'https://www.hackerearth.com/jobs/' ||
      heRow.url === 'https://www.hackerearth.com/chrome-extension/events/')
  ) {
    await execute(
      `UPDATE v2_portals SET url = ?, extract_mode = ?, extract_config = ?, last_status = 'NEVER_RUN', last_error = NULL WHERE id = ?`,
      [
        'https://www.hackerearth.com/companies/',
        'preset',
        JSON.stringify({ default_city: 'India', default_category: 'Tech + Design' }),
        heRow.id,
      ]
    );
  }

  const hiristRow = await queryOne(`SELECT id, url FROM v2_portals WHERE slug = 'hirist'`);
  if (hiristRow && hiristRow.url === 'https://www.hirist.tech/') {
    await execute(
      `UPDATE v2_portals SET url = ?, extract_mode = ?, extract_config = ?, last_status = 'NEVER_RUN', last_error = NULL WHERE id = ?`,
      [
        'https://www.hirist.tech/c/backend-development-jobs',
        'preset',
        JSON.stringify({ render_js: true, default_category: 'Fresher' }),
        hiristRow.id,
      ]
    );
  }

  const ncsRow = await queryOne(`SELECT id, url FROM v2_portals WHERE slug = 'ncs-gov-in'`);
  if (ncsRow && ncsRow.url === 'https://www.ncs.gov.in/') {
    await execute(
      `UPDATE v2_portals SET url = ?, extract_mode = ?, extract_config = ?, last_status = 'NEVER_RUN', last_error = NULL WHERE id = ?`,
      [
        'https://www.ncs.gov.in/job-listing',
        'preset',
        JSON.stringify({ render_js: true, default_city: 'India', default_category: 'Govt' }),
        ncsRow.id,
      ]
    );
  }

  const defaultSettings = {
    stage2_enabled: 'false',
    rate_limit_ms: String(Math.max(5000, Number(process.env.RATE_LIMIT_MS || 5000))),
    follow_robots_txt: 'true',
    scraper_server_domain: process.env.SCRAPER_SERVER_DOMAIN || 'localhost:5050',
    scraper_server_ip: process.env.SCRAPER_SERVER_IP || '127.0.0.1',
    lucohire_server_domain: process.env.LUCOHIRE_SERVER_DOMAIN || 'lucohire.com',
    lucohire_server_ip: process.env.LUCOHIRE_SERVER_IP || '2.25.163.175',
  };

  for (const [k, v] of Object.entries(defaultSettings)) {
    const existing = await queryOne(`SELECT setting_key FROM v2_settings WHERE setting_key = ?`, [k]);
    if (!existing) {
      await execute(`INSERT INTO v2_settings (setting_key, setting_value) VALUES (?, ?)`, [k, v]);
    }
  }

  const builtinColleges = [
    {
      college_name: 'IIT Madras (CSE)',
      directory_url: 'https://www.cse.iitm.ac.in/students.php',
      course_branch: 'B.Tech, M.Tech, M.S, Ph.D (CSE)',
    },
    {
      college_name: 'IIT Bombay (IEOR)',
      directory_url: 'https://www.ieor.iitb.ac.in/students',
      course_branch: 'B.Tech, M.Tech, M.Sc, Ph.D (IEOR)',
    },
    {
      college_name: 'IIT Bombay (Mathematics)',
      directory_url: 'https://www.math.iitb.ac.in/People/students.php',
      course_branch: 'B.S, M.Sc, Ph.D (Mathematics)',
    },
  ];
  for (const col of builtinColleges) {
    const existsCol = await queryOne(`SELECT id FROM v2_college_directories WHERE directory_url = ?`, [col.directory_url]);
    if (!existsCol) {
      await execute(
        `INSERT INTO v2_college_directories (college_name, directory_url, course_branch, is_builtin) VALUES (?, ?, ?, 1)`,
        [col.college_name, col.directory_url, col.course_branch]
      );
    }
  }
}

export function isDbInitialized() {
  return Boolean(sqliteDb || mysqlPool || pgPool);
}

export function checkpointSqlite() {
  if (DRIVER === 'sqlite' && sqliteDb) {
    try {
      sqliteDb.exec('PRAGMA wal_checkpoint(TRUNCATE);');
    } catch {
      // Ignore checkpoint errors during shutdown/fallback
    }
  }
}

export function resetSqliteConnection() {
  if (sqliteDb) {
    try {
      sqliteDb.close();
    } catch {
      // Ignore close error
    }
    sqliteDb = null;
  }
}

export async function initDb() {
  if (DRIVER === 'sqlite') {
    const rawPath = process.env.SQLITE_PATH || './data/scraper_v2.sqlite';
    const absPath = path.isAbsolute(rawPath) ? rawPath : path.resolve(__dirname, '..', rawPath);
    fs.mkdirSync(path.dirname(absPath), { recursive: true });
    sqliteDb = new DatabaseSync(absPath);
  } else if (DRIVER === 'mysql') {
    const mysql = (await import('mysql2/promise')).default;
    mysqlPool = mysql.createPool({
      host: process.env.MYSQL_HOST || '127.0.0.1',
      port: Number(process.env.MYSQL_PORT || 3306),
      user: process.env.MYSQL_USER,
      password: process.env.MYSQL_PASSWORD,
      database: process.env.MYSQL_DATABASE,
      waitForConnections: true,
      connectionLimit: 5,
    });
  } else if (DRIVER === 'postgres') {
    const pg = (await import('pg')).default;
    pgPool = new pg.Pool({
      connectionString: process.env.DATABASE_URL,
      max: 10,
    });
  } else {
    throw new Error(`Unsupported DB_DRIVER "${DRIVER}". Use sqlite, mysql, or postgres.`);
  }

  await createSchema();
  await seedDefaults();
}

export async function getSetting(key, fallback = '') {
  const row = await queryOne(`SELECT setting_value FROM v2_settings WHERE setting_key = ?`, [key]);
  return row ? row.setting_value : fallback;
}

export async function setSetting(key, value) {
  const existing = await queryOne(`SELECT setting_key FROM v2_settings WHERE setting_key = ?`, [key]);
  const valStr = String(value);
  if (existing) {
    await execute(`UPDATE v2_settings SET setting_value = ?, updated_at = ? WHERE setting_key = ?`, [
      valStr,
      new Date().toISOString(),
      key,
    ]);
  } else {
    await execute(`INSERT INTO v2_settings (setting_key, setting_value, updated_at) VALUES (?, ?, ?)`, [
      key,
      valStr,
      new Date().toISOString(),
    ]);
  }
}

export async function getAllSettings() {
  const rows = await queryAll(`SELECT setting_key, setting_value FROM v2_settings`);
  const out = {};
  for (const r of rows) {
    out[r.setting_key] = r.setting_value;
  }
  return out;
}
