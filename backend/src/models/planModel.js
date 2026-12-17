import { pool } from '../config/db.js';

export const PlanModel = {
  async initTableAndSeed() {
    const ready = await pool.query(`
      SELECT
        to_regclass('public.plans') IS NOT NULL AS has_tbl,
        EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = 'plans' AND column_name = 'is_boost_plan'
        ) AS has_col
    `);
    if (ready.rows[0]?.has_tbl && ready.rows[0]?.has_col) {
      const hasRow = await pool.query(`SELECT 1 FROM plans LIMIT 1`);
      if (hasRow.rows.length > 0) return;
    }

    await pool.query(`
      CREATE TABLE IF NOT EXISTS plans (
        id SERIAL PRIMARY KEY,
        name TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'candidate',
        price_amount TEXT NOT NULL,
        price_unit TEXT NOT NULL DEFAULT '/month',
        description TEXT,
        features JSONB DEFAULT '[]'::jsonb,
        badge TEXT,
        cta_text TEXT DEFAULT 'Choose Plan',
        why_text TEXT,
        is_popular BOOLEAN DEFAULT false,
        is_active BOOLEAN DEFAULT true,
        sort_order INTEGER DEFAULT 0,
        total_uses INTEGER DEFAULT 5,
        country_prices JSONB DEFAULT '{}'::jsonb,
        cv_limit INTEGER DEFAULT 0,
        is_custom BOOLEAN DEFAULT false,
        is_boost_plan BOOLEAN DEFAULT false,
        created_at TIMESTAMPTZ DEFAULT now(),
        updated_at TIMESTAMPTZ DEFAULT now()
      );
      ALTER TABLE plans ADD COLUMN IF NOT EXISTS total_uses INTEGER DEFAULT 5;
      ALTER TABLE plans ADD COLUMN IF NOT EXISTS country_prices JSONB DEFAULT '{}'::jsonb;
      ALTER TABLE plans ADD COLUMN IF NOT EXISTS cv_limit INTEGER DEFAULT 0;
      ALTER TABLE plans ADD COLUMN IF NOT EXISTS is_custom BOOLEAN DEFAULT false;
      ALTER TABLE plans ADD COLUMN IF NOT EXISTS is_boost_plan BOOLEAN DEFAULT false;
    `);

    const defaultCandidatePlans = [
      {
        name: 'Basic',
        category: 'candidate',
        price_amount: '₹499',
        price_unit: 'one-time',
        total_uses: 5,
        cv_limit: 0,
        is_custom: false,
        is_boost_plan: false,
        country_prices: {
          US: { amount: 9, currency: 'USD', symbol: '$' },
          GB: { amount: 7, currency: 'GBP', symbol: '£' },
          AE: { amount: 29, currency: 'AED', symbol: 'AED ' },
        },
        description: 'Essential ATS resume diagnostics and keyword matching to kickstart job applications.',
        features: [
          '5 ATS Resume Scans & Deep Diagnostics',
          'Recruiter score & hiring verdict',
          'Missing JD keyword identification',
          'Line-by-line bullet fix recommendations',
          'Instant PDF download & WhatsApp report',
        ],
        badge: 'STARTER',
        cta_text: 'Choose Basic — ₹499',
        why_text: '<b>5 Uses</b> · Essential ATS optimization to get your resume past initial filters.',
        is_popular: false,
        is_active: true,
        sort_order: 1,
      },
      {
        name: 'Standard',
        category: 'candidate',
        price_amount: '₹999',
        price_unit: 'one-time',
        total_uses: 15,
        cv_limit: 0,
        is_custom: false,
        is_boost_plan: false,
        country_prices: {
          US: { amount: 15, currency: 'USD', symbol: '$' },
          GB: { amount: 12, currency: 'GBP', symbol: '£' },
          AE: { amount: 49, currency: 'AED', symbol: 'AED ' },
        },
        description: 'Complete resume overhaul with 15 scans, recruiter simulation and 30-day skill roadmap.',
        features: [
          '15 ATS Resume Scans & Deep Diagnostics',
          'Complete line-by-line ATS resume rewrite',
          'Recruiter 6-second scan simulation',
          '30-day salary-boosting skill roadmap',
          'Matching top job openings priority index',
          'Priority WhatsApp support',
        ],
        badge: 'MOST POPULAR',
        cta_text: 'Choose Standard — ₹999',
        why_text: '<b>15 Uses</b> · Complete resume transformation with 3x higher callback rate.',
        is_popular: true,
        is_active: true,
        sort_order: 2,
      },
      {
        name: 'Premium',
        category: 'candidate',
        price_amount: '₹1,499',
        price_unit: 'one-time',
        total_uses: 30,
        cv_limit: 0,
        is_custom: false,
        is_boost_plan: false,
        country_prices: {
          US: { amount: 25, currency: 'USD', symbol: '$' },
          GB: { amount: 19, currency: 'GBP', symbol: '£' },
          AE: { amount: 79, currency: 'AED', symbol: 'AED ' },
        },
        description: 'Maximum career boost with 30 scans, cover letter, and direct recruiter visibility.',
        features: [
          '30 ATS Resume Scans & Unlimited Tweaks',
          'Executive resume rewrite & custom cover letter',
          'Profile boosted to top of recruiter searches',
          'Unlimited recruiter inquiries & job alerts',
          '1-on-1 interview preparation guide',
          '100% Verified candidate badge',
        ],
        badge: 'BEST VALUE',
        cta_text: 'Choose Premium — ₹1,499',
        why_text: '<b>30 Uses</b> · Full career acceleration with dedicated placement support.',
        is_popular: false,
        is_active: true,
        sort_order: 3,
      },
    ];

    for (const p of defaultCandidatePlans) {
      const { rows } = await pool.query(
        'SELECT id FROM plans WHERE LOWER(name) = LOWER($1) AND category = $2 LIMIT 1',
        [p.name, p.category]
      );
      if (rows.length === 0) {
        await pool.query(
          `INSERT INTO plans (name, category, price_amount, price_unit, total_uses, description, features, badge, cta_text, why_text, is_popular, is_active, sort_order, country_prices, cv_limit, is_custom, is_boost_plan)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)`,
          [
            p.name,
            p.category,
            p.price_amount,
            p.price_unit,
            p.total_uses,
            p.description,
            JSON.stringify(p.features),
            p.badge,
            p.cta_text,
            p.why_text,
            p.is_popular,
            p.is_active,
            p.sort_order,
            JSON.stringify(p.country_prices),
            p.cv_limit,
            p.is_custom,
            p.is_boost_plan,
          ]
        );
      } else {
        // Preserve admin edits; only backfill missing defaults
        await pool.query(
          `UPDATE plans SET total_uses = COALESCE(total_uses, $1) WHERE id = $2`,
          [p.total_uses, rows[0].id]
        );
      }
    }

    // Seed 4 Recruiter Plan cards (including Custom Plan) + Job Boost Plan idempotently
    const defaultRecruiterPlans = [
      {
        name: 'Recruiter Starter',
        category: 'recruiter',
        price_amount: '₹499',
        price_unit: '/month',
        total_uses: 15,
        cv_limit: 15,
        is_custom: false,
        is_boost_plan: false,
        country_prices: { US: { amount: 9, currency: 'USD', symbol: '$' }, GB: { amount: 7, currency: 'GBP', symbol: '£' }, AE: { amount: 29, currency: 'AED', symbol: 'AED ' } },
        description: 'Essential hiring starter pack for small teams & immediate openings.',
        features: [
          'View up to 15 candidate CVs per cycle',
          'Post unlimited free job listings',
          'Direct WhatsApp & Email candidate contact',
          'Basic ATS match filtering',
        ],
        badge: 'STARTER',
        cta_text: 'Choose Starter — ₹499',
        why_text: 'Unlock <b>15 Verified CVs</b> and hire fast.',
        is_popular: false,
        is_active: true,
        sort_order: 1,
      },
      {
        name: 'Recruiter Growth',
        category: 'recruiter',
        price_amount: '₹1,499',
        price_unit: '/month',
        total_uses: 50,
        cv_limit: 50,
        is_custom: false,
        is_boost_plan: false,
        country_prices: { US: { amount: 24, currency: 'USD', symbol: '$' }, GB: { amount: 19, currency: 'GBP', symbol: '£' }, AE: { amount: 79, currency: 'AED', symbol: 'AED ' } },
        description: 'Most popular plan for active hiring teams with AI shortlist ranking.',
        features: [
          'View up to 50 candidate CVs per cycle',
          'AI-shortlisted top 5–6 matches per job',
          'Verified Employer badge on job cards',
          'Priority recruiter support',
        ],
        badge: 'MOST POPULAR',
        cta_text: 'Upgrade Growth — ₹1,499',
        why_text: 'Unlock <b>50 Verified CVs</b> with AI candidate ranking.',
        is_popular: true,
        is_active: true,
        sort_order: 2,
      },
      {
        name: 'Enterprise Hiring',
        category: 'recruiter',
        price_amount: '₹3,999',
        price_unit: '/month',
        total_uses: 200,
        cv_limit: 200,
        is_custom: false,
        is_boost_plan: false,
        country_prices: { US: { amount: 59, currency: 'USD', symbol: '$' }, GB: { amount: 45, currency: 'GBP', symbol: '£' }, AE: { amount: 199, currency: 'AED', symbol: 'AED ' } },
        description: 'High-volume hiring suite with deep talent search & 200 CV unlocks.',
        features: [
          'View up to 200 candidate CVs per cycle',
          'Bulk candidate outreach & interview scheduling',
          'Featured company placement on LucoHire',
          'Dedicated hiring account assistance',
        ],
        badge: 'HIGH VOLUME',
        cta_text: 'Go Enterprise — ₹3,999',
        why_text: 'Unlock <b>200 CVs</b> for rapid multi-role hiring.',
        is_popular: false,
        is_active: true,
        sort_order: 3,
      },
      {
        name: 'Custom Plan',
        category: 'recruiter',
        price_amount: '₹2,499',
        price_unit: '/month',
        total_uses: 100,
        cv_limit: 100,
        is_custom: true,
        is_boost_plan: false,
        country_prices: { US: { amount: 39, currency: 'USD', symbol: '$' }, GB: { amount: 29, currency: 'GBP', symbol: '£' }, AE: { amount: 129, currency: 'AED', symbol: 'AED ' } },
        description: 'Tailored CV quota configured from Admin Panel for custom hiring volumes.',
        features: [
          'Custom Admin-configured CV viewing allowance (100 CVs)',
          'Flexible role & location targeting',
          'Direct recruiter phone & email unlock',
          'Priority ATS candidate sorting',
        ],
        badge: 'CUSTOM PLAN',
        cta_text: 'Choose Custom Plan',
        why_text: 'Tailored <b>CV limit</b> set dynamically by Admin.',
        is_popular: false,
        is_active: true,
        sort_order: 4,
      },
      {
        name: 'Job Boost Plan',
        category: 'recruiter',
        price_amount: '₹299',
        price_unit: 'per job / 7 days',
        total_uses: 1,
        cv_limit: 0,
        is_custom: false,
        is_boost_plan: true,
        country_prices: { US: { amount: 5, currency: 'USD', symbol: '$' }, GB: { amount: 4, currency: 'GBP', symbol: '£' }, AE: { amount: 19, currency: 'AED', symbol: 'AED ' } },
        description: 'Boost any posted free job to top search & candidate alerts for 7 days.',
        features: [
          'Pin your free job listing to top of search results',
          '⚡ Highlighted Boosted Job badge for 7 days',
          'Instant alert to matching verified candidates',
          'Up to 3x more qualified applications',
        ],
        badge: 'JOB BOOST',
        cta_text: 'Boost My Job — ₹299',
        why_text: 'Promote any free job listing to rank #1 immediately.',
        is_popular: false,
        is_active: true,
        sort_order: 5,
      },
    ];

    const existingRec = await pool.query(`SELECT COUNT(*)::int AS cnt FROM plans WHERE category = 'recruiter'`);
    if ((existingRec.rows[0]?.cnt || 0) === 0) {
      for (const p of defaultRecruiterPlans) {
        await pool.query(
          `INSERT INTO plans (name, category, price_amount, price_unit, total_uses, description, features, badge, cta_text, why_text, is_popular, is_active, sort_order, country_prices, cv_limit, is_custom, is_boost_plan)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)`,
          [
            p.name,
            p.category,
            p.price_amount,
            p.price_unit,
            p.total_uses,
            p.description,
            JSON.stringify(p.features),
            p.badge,
            p.cta_text,
            p.why_text,
            p.is_popular,
            p.is_active,
            p.sort_order,
            JSON.stringify(p.country_prices),
            p.cv_limit,
            p.is_custom,
            p.is_boost_plan,
          ]
        );
      }
    } else {
      // Ensure at least Custom Plan & Job Boost Plan exist if recruiter plans already existed from earlier builds
      for (const p of defaultRecruiterPlans.filter((x) => x.is_custom || x.is_boost_plan)) {
        const checkCol = p.is_boost_plan ? 'is_boost_plan = true' : 'is_custom = true';
        const { rows } = await pool.query(
          `SELECT id FROM plans WHERE category = 'recruiter' AND (${checkCol} OR LOWER(name) = LOWER($1)) LIMIT 1`,
          [p.name]
        );
        if (rows.length === 0) {
          await pool.query(
            `INSERT INTO plans (name, category, price_amount, price_unit, total_uses, description, features, badge, cta_text, why_text, is_popular, is_active, sort_order, country_prices, cv_limit, is_custom, is_boost_plan)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)`,
            [
              p.name,
              p.category,
              p.price_amount,
              p.price_unit,
              p.total_uses,
              p.description,
              JSON.stringify(p.features),
              p.badge,
              p.cta_text,
              p.why_text,
              p.is_popular,
              p.is_active,
              p.sort_order,
              JSON.stringify(p.country_prices),
              p.cv_limit,
              p.is_custom,
              p.is_boost_plan,
            ]
          );
        }
      }
      await pool.query(`
        UPDATE plans
        SET cv_limit = CASE WHEN LOWER(name) LIKE '%free%' OR price_amount IN ('₹0', '0') THEN 5 ELSE 50 END
        WHERE category = 'recruiter' AND COALESCE(cv_limit, 0) = 0 AND is_boost_plan = false
      `);
    }
  },

  async getAll(activeOnly = false, category = null) {
    let query = 'SELECT * FROM plans WHERE 1=1';
    const params = [];

    if (activeOnly) {
      params.push(true);
      query += ` AND is_active = $${params.length}`;
    }

    if (category && category !== 'all') {
      params.push(category);
      query += ` AND category = $${params.length}`;
    }

    query += ' ORDER BY category ASC, sort_order ASC, id ASC';
    const { rows } = await pool.query(query, params);
    return rows;
  },

  async getById(id) {
    const { rows } = await pool.query('SELECT * FROM plans WHERE id = $1', [id]);
    return rows[0] || null;
  },

  async create(data) {
    const {
      name,
      category = 'candidate',
      price_amount,
      price_unit = 'one-time',
      total_uses = 5,
      description = '',
      features = [],
      badge = '',
      cta_text = 'Choose Plan',
      why_text = '',
      is_popular = false,
      is_active = true,
      sort_order = 0,
      country_prices = {},
      cv_limit = 0,
      is_custom = false,
      is_boost_plan = false,
    } = data;

    const featuresJson = typeof features === 'string' ? features : JSON.stringify(features || []);
    const countryPricesJson = typeof country_prices === 'string' ? country_prices : JSON.stringify(country_prices || {});

    const { rows } = await pool.query(
      `INSERT INTO plans (name, category, price_amount, price_unit, total_uses, description, features, badge, cta_text, why_text, is_popular, is_active, sort_order, country_prices, cv_limit, is_custom, is_boost_plan)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)
       RETURNING *`,
      [
        name,
        category,
        price_amount,
        price_unit,
        Number(total_uses) || 0,
        description,
        featuresJson,
        badge,
        cta_text,
        why_text,
        Boolean(is_popular),
        Boolean(is_active),
        Number(sort_order) || 0,
        countryPricesJson,
        Math.max(0, Number(cv_limit) || 0),
        Boolean(is_custom),
        Boolean(is_boost_plan),
      ]
    );
    return rows[0];
  },

  async update(id, data) {
    const existing = await this.getById(id);
    if (!existing) return null;

    const name = data.name !== undefined ? data.name : existing.name;
    const category = data.category !== undefined ? data.category : existing.category;
    const price_amount = data.price_amount !== undefined ? data.price_amount : existing.price_amount;
    const price_unit = data.price_unit !== undefined ? data.price_unit : existing.price_unit;
    const total_uses = data.total_uses !== undefined ? Math.max(0, Number(data.total_uses) || 0) : (existing.total_uses || 5);
    const description = data.description !== undefined ? data.description : existing.description;
    const badge = data.badge !== undefined ? data.badge : existing.badge;
    const cta_text = data.cta_text !== undefined ? data.cta_text : existing.cta_text;
    const why_text = data.why_text !== undefined ? data.why_text : existing.why_text;
    const is_popular = data.is_popular !== undefined ? Boolean(data.is_popular) : existing.is_popular;
    const is_active = data.is_active !== undefined ? Boolean(data.is_active) : existing.is_active;
    const sort_order = data.sort_order !== undefined ? Number(data.sort_order) : existing.sort_order;
    const cv_limit = data.cv_limit !== undefined ? Math.max(0, Number(data.cv_limit) || 0) : (existing.cv_limit || 0);
    const is_custom = data.is_custom !== undefined ? Boolean(data.is_custom) : Boolean(existing.is_custom);
    const is_boost_plan = data.is_boost_plan !== undefined ? Boolean(data.is_boost_plan) : Boolean(existing.is_boost_plan);

    let featuresJson = existing.features;
    if (data.features !== undefined) {
      featuresJson = typeof data.features === 'string' ? data.features : JSON.stringify(data.features || []);
    }

    let countryPricesJson = existing.country_prices || {};
    if (data.country_prices !== undefined) {
      countryPricesJson = typeof data.country_prices === 'string'
        ? data.country_prices
        : JSON.stringify(data.country_prices || {});
    } else if (typeof countryPricesJson !== 'string') {
      countryPricesJson = JSON.stringify(countryPricesJson);
    }

    const { rows } = await pool.query(
      `UPDATE plans
       SET name = $1, category = $2, price_amount = $3, price_unit = $4,
           total_uses = $5, description = $6, features = $7, badge = $8,
           cta_text = $9, why_text = $10, is_popular = $11, is_active = $12,
           sort_order = $13, country_prices = $14, cv_limit = $15,
           is_custom = $16, is_boost_plan = $17, updated_at = now()
       WHERE id = $18
       RETURNING *`,
      [
        name,
        category,
        price_amount,
        price_unit,
        total_uses,
        description,
        featuresJson,
        badge,
        cta_text,
        why_text,
        is_popular,
        is_active,
        sort_order,
        countryPricesJson,
        cv_limit,
        is_custom,
        is_boost_plan,
        id,
      ]
    );
    return rows[0];
  },

  async delete(id) {
    const { rowCount } = await pool.query('DELETE FROM plans WHERE id = $1', [id]);
    return rowCount > 0;
  },
};
