import { pool } from '../config/db.js';

export const PlanModel = {
  async initTableAndSeed() {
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
        created_at TIMESTAMPTZ DEFAULT now(),
        updated_at TIMESTAMPTZ DEFAULT now()
      );
      ALTER TABLE plans ADD COLUMN IF NOT EXISTS total_uses INTEGER DEFAULT 5;
    `);

    // Ensure the 3 core Landing Page plans (Basic - Rs.499, Standard - Rs.999, Premium - Rs.1499) exist
    const defaultLandingPlans = [
      {
        name: 'Basic',
        category: 'candidate',
        price_amount: '₹499',
        price_unit: 'one-time',
        total_uses: 5,
        description: 'Essential ATS resume diagnostics and keyword matching to kickstart job applications.',
        features: JSON.stringify([
          '5 ATS Resume Scans & Deep Diagnostics',
          'Recruiter score & hiring verdict',
          'Missing JD keyword identification',
          'Line-by-line bullet fix recommendations',
          'Instant PDF download & WhatsApp report'
        ]),
        badge: 'STARTER',
        cta_text: 'Choose Basic — ₹499',
        why_text: '<b>5 Uses</b> · Essential ATS optimization to get your resume past initial filters.',
        is_popular: false,
        is_active: true,
        sort_order: 1
      },
      {
        name: 'Standard',
        category: 'candidate',
        price_amount: '₹999',
        price_unit: 'one-time',
        total_uses: 15,
        description: 'Complete resume overhaul with 15 scans, recruiter simulation and 30-day skill roadmap.',
        features: JSON.stringify([
          '15 ATS Resume Scans & Deep Diagnostics',
          'Complete line-by-line ATS resume rewrite',
          'Recruiter 6-second scan simulation',
          '30-day salary-boosting skill roadmap',
          'Matching top job openings priority index',
          'Priority WhatsApp support'
        ]),
        badge: 'MOST POPULAR',
        cta_text: 'Choose Standard — ₹999',
        why_text: '<b>15 Uses</b> · Complete resume transformation with 3x higher callback rate.',
        is_popular: true,
        is_active: true,
        sort_order: 2
      },
      {
        name: 'Premium',
        category: 'candidate',
        price_amount: '₹1,499',
        price_unit: 'one-time',
        total_uses: 30,
        description: 'Maximum career boost with 30 scans, cover letter, and direct recruiter visibility.',
        features: JSON.stringify([
          '30 ATS Resume Scans & Unlimited Tweaks',
          'Executive resume rewrite & custom cover letter',
          'Profile boosted to top of recruiter searches',
          'Unlimited recruiter inquiries & job alerts',
          '1-on-1 interview preparation guide',
          '100% Verified candidate badge'
        ]),
        badge: 'BEST VALUE',
        cta_text: 'Choose Premium — ₹1,499',
        why_text: '<b>30 Uses</b> · Full career acceleration with dedicated placement support.',
        is_popular: false,
        is_active: true,
        sort_order: 3
      }
    ];

    for (const p of defaultLandingPlans) {
      const { rows } = await pool.query(
        'SELECT id FROM plans WHERE (name = $1 AND category = $2) OR (price_amount = $3 AND category = $2) LIMIT 1',
        [p.name, p.category, p.price_amount]
      );
      if (rows.length === 0) {
        await pool.query(
          `INSERT INTO plans (name, category, price_amount, price_unit, total_uses, description, features, badge, cta_text, why_text, is_popular, is_active, sort_order)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
          [p.name, p.category, p.price_amount, p.price_unit, p.total_uses, p.description, p.features, p.badge, p.cta_text, p.why_text, p.is_popular, p.is_active, p.sort_order]
        );
      } else {
        // Ensure total_uses and price are set correctly
        await pool.query(
          `UPDATE plans 
           SET total_uses = COALESCE(total_uses, $1), price_amount = $2, is_active = true, sort_order = $3
           WHERE id = $4`,
          [p.total_uses, p.price_amount, p.sort_order, rows[0].id]
        );
      }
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
    } = data;

    const featuresJson = typeof features === 'string' ? features : JSON.stringify(features || []);

    const { rows } = await pool.query(
      `INSERT INTO plans (name, category, price_amount, price_unit, total_uses, description, features, badge, cta_text, why_text, is_popular, is_active, sort_order)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
       RETURNING *`,
      [
        name,
        category,
        price_amount,
        price_unit,
        Number(total_uses) || 5,
        description,
        featuresJson,
        badge,
        cta_text,
        why_text,
        Boolean(is_popular),
        Boolean(is_active),
        Number(sort_order) || 0,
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
    const total_uses = data.total_uses !== undefined ? (Number(data.total_uses) || 0) : (existing.total_uses || 5);
    const description = data.description !== undefined ? data.description : existing.description;
    const badge = data.badge !== undefined ? data.badge : existing.badge;
    const cta_text = data.cta_text !== undefined ? data.cta_text : existing.cta_text;
    const why_text = data.why_text !== undefined ? data.why_text : existing.why_text;
    const is_popular = data.is_popular !== undefined ? Boolean(data.is_popular) : existing.is_popular;
    const is_active = data.is_active !== undefined ? Boolean(data.is_active) : existing.is_active;
    const sort_order = data.sort_order !== undefined ? Number(data.sort_order) : existing.sort_order;

    let featuresJson = existing.features;
    if (data.features !== undefined) {
      featuresJson = typeof data.features === 'string' ? data.features : JSON.stringify(data.features || []);
    }

    const { rows } = await pool.query(
      `UPDATE plans
       SET name = $1, category = $2, price_amount = $3, price_unit = $4,
           total_uses = $5, description = $6, features = $7, badge = $8,
           cta_text = $9, why_text = $10, is_popular = $11, is_active = $12,
           sort_order = $13, updated_at = now()
       WHERE id = $14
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
