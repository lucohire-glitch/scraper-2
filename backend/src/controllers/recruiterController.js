import { pool } from '../config/db.js';

export async function getRecruiterDashboard(req, res) {
  const user = req.user;
  if (!user || user.role !== 'recruiter') {
    return res.status(403).json({ success: false, error: 'Recruiter authorization required.' });
  }

  const rRes = await pool.query(
    `SELECT id, name, email, company, is_paid, plan, plan_expires_at,
            COALESCE(cv_limit, 5) AS cv_limit, COALESCE(cv_viewed, 0) AS cv_viewed
     FROM recruiters WHERE id = $1`,
    [user.id]
  );
  const recruiter = rRes.rows[0];
  if (!recruiter) {
    return res.status(404).json({ success: false, error: 'Recruiter account not found.' });
  }

  const jobsRes = await pool.query(
    `SELECT * FROM recruiter_jobs WHERE recruiter_id = $1 ORDER BY is_boosted DESC, created_at DESC`,
    [user.id]
  );

  const plansRes = await pool.query(
    `SELECT * FROM plans WHERE category = 'recruiter' AND is_active = true ORDER BY sort_order ASC, id ASC`
  );

  const cvLimit = Number(recruiter.cv_limit) || 0;
  const cvViewed = Number(recruiter.cv_viewed) || 0;

  return res.json({
    success: true,
    recruiter: {
      id: recruiter.id,
      name: recruiter.name,
      email: recruiter.email,
      company: recruiter.company,
      is_paid: recruiter.is_paid,
      plan: recruiter.plan,
      plan_expires_at: recruiter.plan_expires_at,
      cv_limit: cvLimit,
      cv_viewed: cvViewed,
      cv_remaining: Math.max(0, cvLimit - cvViewed),
    },
    jobs: jobsRes.rows,
    plans: plansRes.rows,
    boost_plan: plansRes.rows.find((p) => p.is_boost_plan) || plansRes.rows.find((p) => /boost/i.test(p.name)) || null,
  });
}

export async function createRecruiterJob(req, res) {
  const user = req.user;
  if (!user || user.role !== 'recruiter') {
    return res.status(403).json({ success: false, error: 'Recruiter authorization required.' });
  }

  const { title, company, location, work_mode, salary, description, skills } = req.body || {};
  if (!title || typeof title !== 'string' || title.trim().length < 2) {
    return res.status(400).json({ success: false, error: 'Job title is required.' });
  }

  const rRes = await pool.query('SELECT company, email FROM recruiters WHERE id = $1', [user.id]);
  const rRow = rRes.rows[0] || {};
  const parsedSkills = Array.isArray(skills)
    ? skills.map((s) => String(s).trim()).filter(Boolean)
    : String(skills || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

  const { rows } = await pool.query(
    `INSERT INTO recruiter_jobs (recruiter_id, recruiter_email, company, title, location, work_mode, salary, description, skills, status)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'active')
     RETURNING *`,
    [
      user.id,
      rRow.email || user.email || '',
      (company || rRow.company || 'Hiring Company').trim(),
      title.trim(),
      (location || 'India').trim(),
      (work_mode || 'Full-time').trim(),
      (salary || 'Competitive').trim(),
      (description || '').trim(),
      JSON.stringify(parsedSkills),
    ]
  );

  await pool.query(
    `INSERT INTO user_activity_logs (user_id, user_role, user_email, event_type, details)
     VALUES ($1, 'recruiter', $2, 'recruiter_job_posted', $3)`,
    [user.id, rRow.email || user.email || '', JSON.stringify({ job_id: rows[0].id, title: rows[0].title })]
  ).catch(() => {});

  return res.status(201).json({
    success: true,
    job: rows[0],
    message: 'Free job posted successfully! You can boost it anytime.',
  });
}

export async function boostRecruiterJob(req, res) {
  const user = req.user;
  if (!user || user.role !== 'recruiter') {
    return res.status(403).json({ success: false, error: 'Recruiter authorization required.' });
  }

  const jobId = parseInt(req.params.id, 10);
  if (isNaN(jobId)) {
    return res.status(400).json({ success: false, error: 'Invalid job ID.' });
  }

  const jobRes = await pool.query('SELECT * FROM recruiter_jobs WHERE id = $1 AND recruiter_id = $2', [jobId, user.id]);
  if (!jobRes.rows.length) {
    return res.status(404).json({ success: false, error: 'Job not found for your account.' });
  }

  // Verify the recruiter has an active boost payment or paid recruiter subscription
  const { razorpay_payment_id } = req.body || {};
  let allowed = false;
  if (razorpay_payment_id) {
    const pRes = await pool.query(
      `SELECT id FROM payments WHERE razorpay_payment_id = $1 AND status IN ('captured', 'paid') LIMIT 1`,
      [razorpay_payment_id]
    );
    if (pRes.rows.length) allowed = true;
  }
  if (!allowed) {
    const rRes = await pool.query('SELECT is_paid, credits_remaining FROM recruiters WHERE id = $1', [user.id]);
    const rec = rRes.rows[0];
    if (rec?.is_paid && Number(rec.credits_remaining) > 0) {
      allowed = true;
      await pool.query(
        'UPDATE recruiters SET credits_remaining = GREATEST(0, credits_remaining - 1), credits_used = COALESCE(credits_used, 0) + 1 WHERE id = $1',
        [user.id]
      );
    }
  }

  if (!allowed) {
    return res.status(402).json({
      success: false,
      code: 'BOOST_PAYMENT_REQUIRED',
      error: 'Please purchase a Job Boost subscription or plan credit to boost this job.',
    });
  }

  const { rows } = await pool.query(
    `UPDATE recruiter_jobs
     SET is_boosted = true, boosted_until = now() + interval '7 days'
     WHERE id = $1 AND recruiter_id = $2
     RETURNING *`,
    [jobId, user.id]
  );

  await pool.query(
    `INSERT INTO user_activity_logs (user_id, user_role, user_email, event_type, details)
     VALUES ($1, 'recruiter', $2, 'recruiter_job_boosted', $3)`,
    [user.id, user.email || '', JSON.stringify({ job_id: jobId, title: rows[0].title })]
  ).catch(() => {});

  return res.json({
    success: true,
    job: rows[0],
    message: 'Job boosted for 7 days! Ranked at the top.',
  });
}

export async function viewCandidateCv(req, res) {
  const user = req.user;
  if (!user || user.role !== 'recruiter') {
    return res.status(403).json({ success: false, error: 'Recruiter authorization required.' });
  }

  const candidateId = parseInt(req.params.candidateId, 10);
  if (isNaN(candidateId)) {
    return res.status(400).json({ success: false, error: 'Invalid candidate ID.' });
  }

  const rRes = await pool.query('SELECT COALESCE(cv_limit, 5) AS cv_limit, COALESCE(cv_viewed, 0) AS cv_viewed FROM recruiters WHERE id = $1', [user.id]);
  const rec = rRes.rows[0];
  if (!rec) return res.status(404).json({ success: false, error: 'Recruiter not found.' });

  if (Number(rec.cv_viewed) >= Number(rec.cv_limit)) {
    return res.status(403).json({
      success: false,
      code: 'CV_LIMIT_REACHED',
      error: `Your CV viewing limit (${rec.cv_limit}) is reached. Please upgrade your Recruiter plan to view more CVs.`,
      cv_limit: Number(rec.cv_limit),
      cv_viewed: Number(rec.cv_viewed),
    });
  }

  const cRes = await pool.query(
    'SELECT id, name, email, mobile, title, city, state, profile, created_at FROM candidates WHERE id = $1',
    [candidateId]
  );
  if (!cRes.rows.length) {
    return res.status(404).json({ success: false, error: 'Candidate not found.' });
  }

  const upd = await pool.query(
    'UPDATE recruiters SET cv_viewed = COALESCE(cv_viewed, 0) + 1 WHERE id = $1 RETURNING cv_limit, cv_viewed',
    [user.id]
  );

  await pool.query(
    `INSERT INTO user_activity_logs (user_id, user_role, user_email, event_type, details)
     VALUES ($1, 'recruiter', $2, 'recruiter_cv_viewed', $3)`,
    [user.id, user.email || '', JSON.stringify({ candidate_id: candidateId })]
  ).catch(() => {});

  return res.json({
    success: true,
    candidate: cRes.rows[0],
    cv_limit: Number(upd.rows[0]?.cv_limit || rec.cv_limit),
    cv_viewed: Number(upd.rows[0]?.cv_viewed || rec.cv_viewed + 1),
  });
}
