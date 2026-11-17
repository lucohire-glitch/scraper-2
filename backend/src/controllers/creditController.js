import { pool } from '../config/db.js';

/**
 * Get current user credit / attempt balance
 */
export async function getUserCreditBalance(req, res) {
  try {
    const user = req.user;
    const queryEmail = (req.query?.email || '').trim().toLowerCase();

    let targetEmail = user?.email || queryEmail;
    let targetUserId = user?.id || null;

    if (!targetEmail && !targetUserId) {
      return res.json({
        success: true,
        hasPlan: false,
        plan: null,
        credits_total: 0,
        credits_used: 0,
        credits_remaining: 0,
      });
    }

    let cand = null;
    if (targetUserId) {
      const { rows } = await pool.query(
        'SELECT id, name, email, plan, is_paid, plan_expires_at, credits_total, credits_used, credits_remaining FROM candidates WHERE id = $1',
        [targetUserId]
      );
      cand = rows[0];
      if (!cand) {
        const { rows: rRows } = await pool.query(
          'SELECT id, name, email, plan, is_paid, plan_expires_at, credits_total, credits_used, credits_remaining FROM recruiters WHERE id = $1',
          [targetUserId]
        );
        cand = rRows[0];
      }
    } else if (targetEmail) {
      const { rows } = await pool.query(
        'SELECT id, name, email, plan, is_paid, plan_expires_at, credits_total, credits_used, credits_remaining FROM candidates WHERE LOWER(email) = $1',
        [targetEmail]
      );
      cand = rows[0];
      if (!cand) {
        const { rows: rRows } = await pool.query(
          'SELECT id, name, email, plan, is_paid, plan_expires_at, credits_total, credits_used, credits_remaining FROM recruiters WHERE LOWER(email) = $1',
          [targetEmail]
        );
        cand = rRows[0];
      }
    }

    if (!cand) {
      return res.json({
        success: true,
        hasPlan: false,
        plan: null,
        credits_total: 0,
        credits_used: 0,
        credits_remaining: 0,
      });
    }

    if ((!cand.credits_total || Number(cand.credits_total) === 0) && cand.is_paid) {
      const { rows: ucRows } = await pool.query(
        'SELECT SUM(total_credits) as total, SUM(used_credits) as used, SUM(remaining_credits) as remaining FROM user_credits WHERE user_id = $1 OR LOWER(user_email) = $2',
        [cand.id, cand.email.toLowerCase()]
      ).catch(() => ({ rows: [] }));
      if (ucRows[0] && ucRows[0].total) {
        cand.credits_total = Number(ucRows[0].total) || 0;
        cand.credits_used = Number(ucRows[0].used) || 0;
        cand.credits_remaining = Number(ucRows[0].remaining) || 0;
      }
    }

    const creditsTotal = Number(cand.credits_total) || 0;
    const creditsUsed = Number(cand.credits_used) || 0;
    const creditsRemaining = Math.max(0, Number(cand.credits_remaining) || 0);

    return res.json({
      success: true,
      hasPlan: Boolean(cand.is_paid),
      plan: cand.plan || (cand.is_paid ? 'Paid Plan' : null),
      plan_expires_at: cand.plan_expires_at,
      credits_total: creditsTotal,
      credits_used: creditsUsed,
      credits_remaining: creditsRemaining,
    });
  } catch (err) {
    console.error('[CREDIT BALANCE ERROR]', err);
    return res.status(500).json({ success: false, error: 'Failed to fetch credit balance' });
  }
}

/**
 * Auto-consume 1 credit / use for an action (e.g. ATS Resume Scan)
 */
export async function consumeCredit(req, res) {
  try {
    const user = req.user;
    const email = (user?.email || req.body?.email || '').trim().toLowerCase();
    const actionType = req.body?.action_type || 'resume_analysis';

    if (!user && !email) {
      return res.status(401).json({
        success: false,
        error: 'Please sign in or provide a verified account to use scans.',
      });
    }

    // Fetch user candidate record
    const { rows } = await pool.query(
      user?.id
        ? 'SELECT id, email, plan, is_paid, credits_total, credits_used, credits_remaining FROM candidates WHERE id = $1'
        : 'SELECT id, email, plan, is_paid, credits_total, credits_used, credits_remaining FROM candidates WHERE LOWER(email) = $1',
      [user?.id || email]
    );

    const cand = rows[0];
    if (!cand) {
      return res.status(404).json({ success: false, error: 'User profile not found.' });
    }

    const remaining = Number(cand.credits_remaining) || 0;
    const total = Number(cand.credits_total) || 0;
    const used = Number(cand.credits_used) || 0;

    // Check if user has ran out of uses
    if (remaining <= 0) {
      return res.status(403).json({
        success: false,
        code: 'CREDITS_EXHAUSTED',
        error: 'Your uses are finished, please upgrade your plan.',
        message: 'Your uses are finished, please upgrade your plan.',
        credits_remaining: 0,
        credits_total: total,
      });
    }

    const newRemaining = remaining - 1;
    const newUsed = used + 1;

    // Deduct credit atomically
    await pool.query(
      'UPDATE candidates SET credits_remaining = $1, credits_used = $2 WHERE id = $3',
      [newRemaining, newUsed, cand.id]
    );

    // Update user_credits active purchase record if exists
    await pool.query(
      `UPDATE user_credits 
       SET remaining_credits = GREATEST(0, remaining_credits - 1),
           used_credits = used_credits + 1,
           updated_at = now()
       WHERE id = (
         SELECT id FROM user_credits 
         WHERE (user_id = $1 OR LOWER(user_email) = $2) AND remaining_credits > 0 
         ORDER BY id ASC LIMIT 1
       )`,
      [cand.id, cand.email.toLowerCase()]
    ).catch(() => {});

    // Log to usage_logs
    await pool.query(
      `INSERT INTO usage_logs (user_id, user_email, action_type, credits_deducted, credits_before, credits_after, metadata)
       VALUES ($1, $2, $3, 1, $4, $5, $6)`,
      [cand.id, cand.email, actionType, remaining, newRemaining, JSON.stringify(req.body?.metadata || {})]
    ).catch(() => {});

    return res.json({
      success: true,
      credits_remaining: newRemaining,
      credits_used: newUsed,
      credits_total: total,
      message: '1 use deducted successfully.',
    });
  } catch (err) {
    console.error('[CONSUME CREDIT ERROR]', err);
    return res.status(500).json({ success: false, error: 'Failed to process credit deduction' });
  }
}

/**
 * Admin: Manually adjust uses / credits for a user
 */
export async function adminAdjustUserCredits(req, res) {
  try {
    const { userId, email, creditsToAdd, setTotalCredits, setRemainingCredits } = req.body || {};

    let cand = null;
    if (userId) {
      const { rows } = await pool.query('SELECT * FROM candidates WHERE id = $1', [userId]);
      cand = rows[0];
    } else if (email) {
      const { rows } = await pool.query('SELECT * FROM candidates WHERE LOWER(email) = $1', [email.trim().toLowerCase()]);
      cand = rows[0];
    }

    if (!cand) {
      return res.status(404).json({ success: false, error: 'Candidate not found.' });
    }

    let newTotal = Number(cand.credits_total) || 0;
    let newRemaining = Number(cand.credits_remaining) || 0;
    let newUsed = Number(cand.credits_used) || 0;

    if (creditsToAdd !== undefined) {
      const add = Number(creditsToAdd) || 0;
      newTotal += add;
      newRemaining = Math.max(0, newRemaining + add);
    }
    if (setTotalCredits !== undefined) {
      newTotal = Math.max(0, Number(setTotalCredits) || 0);
    }
    if (setRemainingCredits !== undefined) {
      newRemaining = Math.max(0, Number(setRemainingCredits) || 0);
    }

    await pool.query(
      'UPDATE candidates SET credits_total = $1, credits_remaining = $2, is_paid = true WHERE id = $3',
      [newTotal, newRemaining, cand.id]
    );

    return res.json({
      success: true,
      message: 'Credits updated successfully.',
      candidate: {
        id: cand.id,
        email: cand.email,
        credits_total: newTotal,
        credits_used: newUsed,
        credits_remaining: newRemaining,
      }
    });
  } catch (err) {
    console.error('[ADMIN ADJUST CREDITS ERROR]', err);
    return res.status(500).json({ success: false, error: 'Failed to adjust credits' });
  }
}
