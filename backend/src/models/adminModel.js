import { pool } from '../config/db.js';

export const AdminModel = {
  async create({ name, email, passwordHash, role = 'admin' }) {
    const { rows } = await pool.query(
      `INSERT INTO admins (name, email, password_hash, role)
       VALUES ($1, $2, $3, $4) RETURNING *`,
      [name, email.toLowerCase().trim(), passwordHash, role]
    );
    return rows[0];
  },

  async findByEmail(email) {
    if (!email) return null;
    const { rows } = await pool.query('SELECT * FROM admins WHERE email = $1', [email.toLowerCase().trim()]);
    return rows[0];
  },

  async findById(id) {
    const { rows } = await pool.query('SELECT * FROM admins WHERE id = $1', [id]);
    return rows[0];
  },

  async count() {
    const { rows } = await pool.query('SELECT COUNT(*)::int AS count FROM admins');
    return rows[0]?.count || 0;
  },

  async getPrimaryAdmin() {
    const { rows } = await pool.query('SELECT * FROM admins ORDER BY id ASC LIMIT 1');
    return rows[0] || null;
  },

  async updateCredentials(id, { name, email, passwordHash }) {
    const existing = await this.findById(id);
    if (!existing) return null;
    const nextName = name !== undefined && String(name).trim() ? String(name).trim() : existing.name;
    const nextEmail = email !== undefined && String(email).trim() ? String(email).toLowerCase().trim() : existing.email;
    const nextHash = passwordHash || existing.password_hash;
    const { rows } = await pool.query(
      `UPDATE admins SET name = $1, email = $2, password_hash = $3 WHERE id = $4 RETURNING *`,
      [nextName, nextEmail, nextHash, id]
    );
    return rows[0] || null;
  },

  async getAllUsers() {
    // Fetch all candidates and recruiters with activity, subscription & document verification fields
    const candidatesRes = await pool.query(`
      SELECT 
        id, 
        name, 
        email, 
        mobile, 
        title, 
        NULL AS company, 
        city, 
        state, 
        '{}'::jsonb AS profile,
        COALESCE(is_paid, false) AS is_paid,
        plan,
        plan_expires_at,
        COALESCE(credits_remaining, 0) AS credits_remaining,
        COALESCE(last_active_at, created_at) AS last_active_at,
        COALESCE(verification_status, 'pending') AS verification_status,
        COALESCE(doc_verifications, '{}'::jsonb) AS doc_verifications,
        created_at, 
        'candidate' AS role 
      FROM candidates 
      ORDER BY created_at DESC
    `);

    const recruitersRes = await pool.query(`
      SELECT 
        id, 
        name, 
        email, 
        mobile, 
        role_title AS title, 
        company, 
        city, 
        state, 
        '{}'::jsonb AS profile,
        COALESCE(is_paid, false) AS is_paid,
        plan,
        plan_expires_at,
        COALESCE(credits_remaining, 0) AS credits_remaining,
        COALESCE(cv_limit, 5) AS cv_limit,
        COALESCE(cv_viewed, 0) AS cv_viewed,
        COALESCE(last_active_at, created_at) AS last_active_at,
        COALESCE(verification_status, 'pending') AS verification_status,
        COALESCE(doc_verifications, '{}'::jsonb) AS doc_verifications,
        created_at, 
        'recruiter' AS role 
      FROM recruiters 
      ORDER BY created_at DESC
    `);

    const allUsers = [...candidatesRes.rows, ...recruitersRes.rows].sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );

    return allUsers;
  },

  async getUserFullProfile(role, id) {
    if (!['candidate', 'recruiter'].includes(role)) return null;
    const table = role === 'candidate' ? 'candidates' : 'recruiters';
    const uRes = await pool.query(`SELECT * FROM ${table} WHERE id = $1`, [id]);
    const userRow = uRes.rows[0];
    if (!userRow) return null;
    const { password_hash, ...safeUser } = userRow;

    const [paymentsRes, usageRes, activityRes, messagesRes, jobsRes] = await Promise.all([
      pool.query(
        `SELECT id, plan_name, amount, currency, status, razorpay_order_id, razorpay_payment_id, created_at
         FROM payments WHERE (user_id = $1 AND user_role = $2) OR LOWER(user_email) = LOWER($3)
         ORDER BY created_at DESC LIMIT 25`,
        [id, role, userRow.email || '']
      ).catch(() => ({ rows: [] })),
      pool.query(
        `SELECT id, action_type, credits_deducted, credits_before, credits_after, metadata, created_at
         FROM usage_logs WHERE user_id = $1 OR LOWER(user_email) = LOWER($2)
         ORDER BY created_at DESC LIMIT 30`,
        [id, userRow.email || '']
      ).catch(() => ({ rows: [] })),
      pool.query(
        `SELECT id, event_type, details, created_at
         FROM user_activity_logs WHERE (user_id = $1 AND user_role = $2) OR LOWER(user_email) = LOWER($3)
         ORDER BY created_at DESC LIMIT 50`,
        [id, role, userRow.email || '']
      ).catch(() => ({ rows: [] })),
      pool.query(
        `SELECT * FROM admin_user_messages WHERE user_id = $1 AND user_role = $2 ORDER BY created_at DESC LIMIT 30`,
        [id, role]
      ).catch(() => ({ rows: [] })),
      role === 'recruiter'
        ? pool.query(`SELECT * FROM recruiter_jobs WHERE recruiter_id = $1 ORDER BY created_at DESC LIMIT 25`, [id]).catch(() => ({ rows: [] }))
        : Promise.resolve({ rows: [] }),
    ]);

    return {
      user: { ...safeUser, role },
      payments: paymentsRes.rows,
      usage_logs: usageRes.rows,
      activity_logs: activityRes.rows,
      admin_messages: messagesRes.rows,
      posted_jobs: jobsRes.rows,
    };
  },

  async verifyUserDocument(role, id, { docKey, status, note, overallStatus }) {
    if (!['candidate', 'recruiter'].includes(role)) return null;
    const table = role === 'candidate' ? 'candidates' : 'recruiters';
    const curRes = await pool.query(`SELECT doc_verifications, verification_status FROM ${table} WHERE id = $1`, [id]);
    if (!curRes.rows.length) return null;

    const docs = { ...(curRes.rows[0].doc_verifications || {}) };
    if (docKey) {
      docs[docKey] = {
        status: status || 'verified',
        note: note || '',
        updated_at: new Date().toISOString(),
      };
    }

    let nextOverall = overallStatus || curRes.rows[0].verification_status || 'pending';
    if (!overallStatus) {
      const vals = Object.values(docs).map((d) => d?.status);
      if (vals.includes('objectionable')) nextOverall = 'objectionable';
      else if (vals.includes('rejected')) nextOverall = 'rejected';
      else if (vals.length > 0 && vals.every((s) => s === 'verified')) nextOverall = 'verified';
      else if (vals.includes('verified')) nextOverall = 'verified';
    }

    const { rows } = await pool.query(
      `UPDATE ${table}
       SET doc_verifications = $1, verification_status = $2
       WHERE id = $3 RETURNING id, verification_status, doc_verifications`,
      [JSON.stringify(docs), nextOverall, id]
    );
    return rows[0] || null;
  },

  async createUserMessage({ userId, userRole, userEmail, userMobile, subject, message, flaggedField, isObjectionable, emailDelivered }) {
    const { rows } = await pool.query(
      `INSERT INTO admin_user_messages (user_id, user_role, user_email, user_mobile, subject, message, flagged_field, is_objectionable, email_delivered)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING *`,
      [userId, userRole, userEmail || '', userMobile || '', subject || 'LucoHire Admin Notice', message, flaggedField || null, Boolean(isObjectionable), Boolean(emailDelivered)]
    );
    return rows[0];
  },

  async deleteUser(role, id) {
    const table = role === 'candidate' ? 'candidates' : role === 'recruiter' ? 'recruiters' : null;
    if (!table) return null;

    const { rows } = await pool.query(`DELETE FROM ${table} WHERE id = $1 RETURNING id`, [id]);
    return rows[0] || null;
  },

  async getAllSubscriptions() {
    const { rows } = await pool.query(`
      SELECT 
        p.id,
        p.user_id,
        COALESCE(p.user_email, c.email, r.email, 'guest-checkout@lucohire.com') AS user_email,
        COALESCE(p.user_role, CASE WHEN c.id IS NOT NULL THEN 'candidate' WHEN r.id IS NOT NULL THEN 'recruiter' ELSE 'user' END) AS user_role,
        p.plan_id,
        p.plan_name,
        p.amount,
        p.currency,
        p.razorpay_order_id,
        p.razorpay_payment_id,
        p.razorpay_signature,
        p.status,
        p.receipt,
        COALESCE(p.is_auto_renew, false) AS is_auto_renew,
        p.expires_at,
        COALESCE(c.auto_renew, r.auto_renew, true) AS user_auto_renew,
        p.created_at,
        p.updated_at,
        COALESCE(c.name, r.name, CASE WHEN p.user_email IS NOT NULL AND p.user_email != '' THEN split_part(p.user_email, '@', 1) ELSE 'Guest Customer' END) AS user_name,
        COALESCE(c.mobile, r.mobile, '') AS user_mobile,
        COALESCE(NULLIF(c.city, ''), NULLIF(r.city, ''), '') AS user_city,
        COALESCE(NULLIF(c.state, ''), NULLIF(r.state, ''), '') AS user_state,
        COALESCE(NULLIF(c.title, ''), NULLIF(r.role_title, ''), p.plan_name, '') AS user_field,
        COALESCE(r.company, '') AS company_name
      FROM payments p
      LEFT JOIN candidates c ON (p.user_id = c.id OR (p.user_email IS NOT NULL AND LOWER(p.user_email) = LOWER(c.email)))
      LEFT JOIN recruiters r ON (p.user_id = r.id OR (p.user_email IS NOT NULL AND LOWER(p.user_email) = LOWER(r.email)))
      ORDER BY p.created_at DESC
    `);
    return rows;
  },

  async getStats() {
    const [cRes, rRes, aRes] = await Promise.all([
      pool.query('SELECT COUNT(*)::int AS count FROM candidates'),
      pool.query('SELECT COUNT(*)::int AS count FROM recruiters'),
      pool.query('SELECT COUNT(*)::int AS count FROM admins'),
    ]);

    const candidates = cRes.rows[0]?.count || 0;
    const recruiters = rRes.rows[0]?.count || 0;
    const admins = aRes.rows[0]?.count || 0;

    return {
      totalCandidates: candidates,
      totalRecruiters: recruiters,
      totalUsers: candidates + recruiters,
      totalAdmins: admins,
    };
  },

  async getSetting(key, defaultValue = null) {
    try {
      const { rows } = await pool.query('SELECT value FROM site_settings WHERE key = $1', [key]);
      if (rows.length > 0 && rows[0].value !== undefined) {
        return rows[0].value;
      }
      return defaultValue;
    } catch (err) {
      console.warn('AdminModel.getSetting fallback:', err.message);
      return defaultValue;
    }
  },

  async setSetting(key, value) {
    try {
      const { rows } = await pool.query(
        `INSERT INTO site_settings (key, value, updated_at)
         VALUES ($1, $2, now())
         ON CONFLICT (key) DO UPDATE
         SET value = EXCLUDED.value, updated_at = now()
         RETURNING *`,
        [key, JSON.stringify(value)]
      );
      return rows[0]?.value;
    } catch (err) {
      console.error('AdminModel.setSetting error:', err);
      throw err;
    }
  },
};
