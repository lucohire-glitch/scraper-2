import Razorpay from 'razorpay';
import crypto from 'crypto';
import { env } from '../config/env.js';
import { pool } from '../config/db.js';
import { extractAttributionFromRequest, recordFunnelEvent, syncRazorpayRevenueData } from '../services/revenueAttributionService.js';

const getRazorpayInstance = () => {
  return new Razorpay({
    key_id: env.razorpay.keyId,
    key_secret: env.razorpay.keySecret,
  });
};

const CURRENCY_INR_FALLBACK_RATES = {
  INR: 1,
  USD: 84,
  GBP: 106,
  EUR: 91,
  AED: 23,
  CAD: 61,
  AUD: 55,
  SGD: 63,
};

/**
 * 1. Create a Razorpay Order
 */
export async function createOrder(req, res, next) {
  try {
    const { planId, planName, amount, role, guestEmail, countryCode, currency, jobId } = req.body;

    // Resolve dynamic country-wise price from DB if planId & countryCode provided
    let resolvedAmount = Number(amount) || 0;
    let resolvedCurrency = String(currency || 'INR').toUpperCase().trim() || 'INR';
    let foundPlan = null;
    if (planId && !isNaN(parseInt(planId, 10))) {
      const pRes = await pool.query('SELECT * FROM plans WHERE id = $1', [parseInt(planId, 10)]).catch(() => ({ rows: [] }));
      foundPlan = pRes.rows[0] || null;
      if (foundPlan) {
        const cp = foundPlan.country_prices && typeof foundPlan.country_prices === 'object' ? foundPlan.country_prices : {};
        const cUpper = String(countryCode || '').toUpperCase().trim();
        if (cUpper && cUpper !== 'IN' && cp[cUpper] && Number(cp[cUpper].amount) > 0) {
          resolvedAmount = Number(cp[cUpper].amount);
          resolvedCurrency = String(cp[cUpper].currency || resolvedCurrency).toUpperCase();
        } else if (!resolvedAmount) {
          const m = String(foundPlan.price_amount || '').match(/[\d,]+(?:\.\d+)?/);
          if (m) resolvedAmount = Number(m[0].replace(/,/g, ''));
        }
      }
    }

    if (!resolvedAmount || resolvedAmount <= 0) {
      return res.status(400).json({ success: false, error: 'Valid plan amount is required' });
    }

    // Guest (pay-first) checkout must provide a valid email so the payment can be identified later.
    // Stored in a separate column so it never auto-links to an account that merely shares the email.
    const cleanGuestEmail = guestEmail ? String(guestEmail).toLowerCase().trim() : '';
    if (!req.user) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanGuestEmail)) {
        return res.status(400).json({ success: false, error: 'A valid email is required to continue.' });
      }
    }

    const receipt = `rcpt_${Date.now().toString().slice(-10)}_${Math.floor(Math.random() * 1000)}`;
    const attr = extractAttributionFromRequest(req);
    const razorpay = getRazorpayInstance();
    let chargeCurrency = resolvedCurrency;
    let amountInSubunits = Math.round(resolvedAmount * 100);
    let order = null;

    try {
      order = await razorpay.orders.create({
        amount: amountInSubunits,
        currency: chargeCurrency,
        receipt,
        notes: {
          planId: planId ? String(planId) : 'custom',
          planName: planName || foundPlan?.name || 'LucoHire Plan',
          role: role || (req.user ? req.user.role : 'candidate'),
          userEmail: req.user ? req.user.email : cleanGuestEmail,
          countryCode: countryCode || 'IN',
          requestedCurrency: resolvedCurrency,
          landingPage: attr.landingPage,
          ...(jobId ? { jobId: String(jobId) } : {}),
        },
      });
    } catch (currencyErr) {
      // Fallback to INR if Razorpay merchant account only supports domestic INR
      if (chargeCurrency !== 'INR') {
        const rate = CURRENCY_INR_FALLBACK_RATES[chargeCurrency] || 84;
        chargeCurrency = 'INR';
        amountInSubunits = Math.max(100, Math.round(resolvedAmount * rate * 100));
        order = await razorpay.orders.create({
          amount: amountInSubunits,
          currency: 'INR',
          receipt,
          notes: {
            planId: planId ? String(planId) : 'custom',
            planName: planName || foundPlan?.name || 'LucoHire Plan',
            role: role || (req.user ? req.user.role : 'candidate'),
            userEmail: req.user ? req.user.email : cleanGuestEmail,
            countryCode: countryCode || 'IN',
            requestedCurrency: `${resolvedCurrency} ${resolvedAmount}`,
            landingPage: attr.landingPage,
            ...(jobId ? { jobId: String(jobId) } : {}),
          },
        });
      } else {
        throw currencyErr;
      }
    }

    // Save order in database
    const userId = req.user ? req.user.id : null;
    const userEmail = req.user ? req.user.email : null;
    const userRole = req.user ? req.user.role : (role || 'candidate');
    const parsedJobId = jobId && !isNaN(parseInt(jobId, 10)) ? parseInt(jobId, 10) : null;

    await pool.query(
      `INSERT INTO payments (user_id, user_email, user_role, plan_id, plan_name, amount, currency, razorpay_order_id, status, receipt, guest_email, job_id, landing_page, visitor_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
      [
        userId,
        userEmail,
        userRole,
        planId ? String(planId) : null,
        planName || foundPlan?.name || 'LucoHire Premium Plan',
        amountInSubunits,
        chargeCurrency,
        order.id,
        'created',
        receipt,
        req.user ? null : cleanGuestEmail,
        parsedJobId,
        attr.landingPage,
        attr.visitorId,
      ]
    );

    recordFunnelEvent({
      visitorId: attr.visitorId,
      landingPage: attr.landingPage,
      currentPage: '/checkout',
      stage: 'CHECKOUT',
      userId,
      userEmail: userEmail || cleanGuestEmail,
      userRole,
      razorpayOrderId: order.id,
      planName: planName || foundPlan?.name || 'LucoHire Plan',
      amountInr: chargeCurrency === 'INR' ? amountInSubunits / 100 : resolvedAmount * (CURRENCY_INR_FALLBACK_RATES[resolvedCurrency] || 84),
      currency: chargeCurrency,
    }).catch(() => {});

    return res.status(201).json({
      success: true,
      orderId: order.id,
      amount: order.amount,
      currency: order.currency,
      keyId: env.razorpay.keyId,
      planName: planName || foundPlan?.name || 'LucoHire Plan',
    });
  } catch (err) {
    console.error('[RAZORPAY CREATE ORDER ERROR]', err);
    return res.status(500).json({ success: false, error: err.message || 'Failed to create Razorpay order' });
  }
}

/**
 * 2. Verify Razorpay Payment Signature and activate plan
 */
export async function verifyPayment(req, res, next) {
  try {
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature, planName, planId } = req.body;

    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      return res.status(400).json({
        success: false,
        error: 'Missing required payment verification parameters',
      });
    }

    // Verify HMAC-SHA256 signature
    const text = `${razorpay_order_id}|${razorpay_payment_id}`;
    const expectedSignature = crypto
      .createHmac('sha256', env.razorpay.keySecret)
      .update(text)
      .digest('hex');

    const isAuthentic = expectedSignature === razorpay_signature;

    if (!isAuthentic) {
      console.warn('[RAZORPAY VERIFY FAILED] Signature mismatch:', {
        expected: expectedSignature,
        received: razorpay_signature,
      });

      // Mark payment failed in DB
      await pool.query(
        `UPDATE payments SET status = 'failed', updated_at = now() WHERE razorpay_order_id = $1`,
        [razorpay_order_id]
      ).catch(() => { });

      return res.status(400).json({ success: false, error: 'Payment signature verification failed' });
    }

    // Update payment record to captured
    const paymentResult = await pool.query(
      `UPDATE payments 
       SET status = 'captured', razorpay_payment_id = $1, razorpay_signature = $2, updated_at = now()
       WHERE razorpay_order_id = $3
       RETURNING *`,
      [razorpay_payment_id, razorpay_signature, razorpay_order_id]
    );

    const payment = paymentResult.rows[0];
    const targetPlan = planName || (payment ? payment.plan_name : 'Verified Plan');

    // Upgrade user profile plan in DB by userId or userEmail
    const userId = req.user ? req.user.id : (payment ? payment.user_id : null);
    const userEmail = (req.user && req.user.email) ? req.user.email : (payment ? payment.user_email : null);
    const userRole = req.user ? req.user.role : (payment ? payment.user_role : 'candidate');

    const isAnnual = String(targetPlan).toLowerCase().includes('annual') || String(targetPlan).toLowerCase().includes('year');
    const durationDays = isAnnual ? 365 : 30;

    // Check if user already has an active plan with remaining days so we extend cleanly without losing days
    let baseTime = Date.now();
    const targetTable = (userRole === 'recruiter') ? 'recruiters' : 'candidates';
    let existingRow = null;
    if (userId) {
      const eRes = await pool.query(`SELECT plan_expires_at, is_paid FROM ${targetTable} WHERE id = $1`, [userId]).catch(() => ({ rows: [] }));
      existingRow = eRes.rows[0];
    } else if (userEmail) {
      const eRes = await pool.query(`SELECT plan_expires_at, is_paid FROM ${targetTable} WHERE LOWER(email) = LOWER($1)`, [userEmail]).catch(() => ({ rows: [] }));
      existingRow = eRes.rows[0];
    }

    if (existingRow && existingRow.is_paid && existingRow.plan_expires_at) {
      const existingExpiryTime = new Date(existingRow.plan_expires_at).getTime();
      if (existingExpiryTime > baseTime) {
        baseTime = existingExpiryTime; // extend from current expiration date
      }
    }

    const expiresAt = new Date(baseTime + durationDays * 24 * 60 * 60 * 1000);

    // Update payment record to captured and record expires_at
    await pool.query(
      `UPDATE payments 
       SET expires_at = $1, updated_at = now()
       WHERE razorpay_order_id = $2`,
      [expiresAt, razorpay_order_id]
    ).catch(() => { });

    // Determine plan uses from plans table
    let planUses = 5;
    let foundPlan = null;
    const targetPlanId = payment?.plan_id;
    if (targetPlanId && !isNaN(parseInt(targetPlanId, 10))) {
      const pRes = await pool.query('SELECT * FROM plans WHERE id = $1', [parseInt(targetPlanId, 10)]).catch(() => ({ rows: [] }));
      foundPlan = pRes.rows[0];
    }
    if (!foundPlan && targetPlan) {
      const pRes = await pool.query('SELECT * FROM plans WHERE LOWER(name) = LOWER($1) ORDER BY id DESC LIMIT 1', [targetPlan.trim()]).catch(() => ({ rows: [] }));
      foundPlan = pRes.rows[0];
    }
    if (foundPlan && foundPlan.total_uses !== undefined && foundPlan.total_uses !== null) {
      planUses = Math.max(1, Number(foundPlan.total_uses));
    } else {
      const paidPaise = Number(payment?.amount) || 0;
      const lower = String(targetPlan).toLowerCase();
      if (paidPaise >= 140000 || lower.includes('premium')) planUses = 30;
      else if (paidPaise >= 90000 || lower.includes('standard')) planUses = 15;
      else planUses = 5;
    }

    // Insert user credit record
    await pool.query(
      `INSERT INTO user_credits (user_id, user_email, user_role, plan_id, plan_name, total_credits, used_credits, remaining_credits, payment_id)
       VALUES ($1, $2, $3, $4, $5, $6, 0, $6, $7)`,
      [userId || null, userEmail || '', userRole, foundPlan?.id || null, targetPlan, planUses, razorpay_payment_id]
    ).catch((e) => console.warn('Could not insert user_credits:', e.message));

    const addedCvLimit = userRole === 'recruiter' ? Math.max(0, Number(foundPlan?.cv_limit) || 0) : 0;

    if (userId) {
      const table = (userRole === 'recruiter') ? 'recruiters' : 'candidates';
      if (table === 'recruiters') {
        await pool.query(
          `UPDATE recruiters 
           SET is_paid = true, plan = $1, plan_expires_at = $2, auto_renew = true, last_renewed_at = now(),
               credits_total = COALESCE(credits_total, 0) + $3,
               credits_remaining = COALESCE(credits_remaining, 0) + $3,
               cv_limit = COALESCE(cv_limit, 0) + $4
           WHERE id = $5`,
          [targetPlan, expiresAt, planUses, addedCvLimit, userId]
        ).catch((e) => console.warn(`Could not update ${table} is_paid by id:`, e));
      } else {
        await pool.query(
          `UPDATE candidates 
           SET is_paid = true, plan = $1, plan_expires_at = $2, auto_renew = true, last_renewed_at = now(),
               credits_total = COALESCE(credits_total, 0) + $3,
               credits_remaining = COALESCE(credits_remaining, 0) + $3
           WHERE id = $4`,
          [targetPlan, expiresAt, planUses, userId]
        ).catch((e) => console.warn(`Could not update ${table} is_paid by id:`, e));
      }
    }
    if (userEmail) {
      await pool.query(
        `UPDATE candidates 
         SET is_paid = true, plan = $1, plan_expires_at = $2, auto_renew = true, last_renewed_at = now(),
             credits_total = COALESCE(credits_total, 0) + $3,
             credits_remaining = COALESCE(credits_remaining, 0) + $3
         WHERE LOWER(email) = LOWER($4)`,
        [targetPlan, expiresAt, planUses, userEmail]
      ).catch((e) => console.warn('Could not update candidate is_paid by email:', e));
      await pool.query(
        `UPDATE recruiters 
         SET is_paid = true, plan = $1, plan_expires_at = $2, auto_renew = true, last_renewed_at = now(),
             credits_total = COALESCE(credits_total, 0) + $3,
             credits_remaining = COALESCE(credits_remaining, 0) + $3,
             cv_limit = COALESCE(cv_limit, 0) + $4
         WHERE LOWER(email) = LOWER($5)`,
        [targetPlan, expiresAt, planUses, addedCvLimit, userEmail]
      ).catch((e) => console.warn('Could not update recruiter is_paid by email:', e));
    }

    // If Job Boost purchase or jobId present, mark recruiter job boosted for 7 days
    const targetJobId = req.body?.jobId || payment?.job_id;
    let boostedJobId = null;
    if (targetJobId && !isNaN(parseInt(targetJobId, 10))) {
      await pool.query(
        `UPDATE recruiter_jobs
         SET is_boosted = true, boosted_until = now() + interval '7 days'
         WHERE id = $1`,
        [parseInt(targetJobId, 10)]
      ).catch(() => { });
      boostedJobId = parseInt(targetJobId, 10);
    }

    await pool.query(
      `INSERT INTO user_activity_logs (user_id, user_role, user_email, event_type, details)
       VALUES ($1, $2, $3, 'payment_verified', $4)`,
      [
        userId || null,
        userRole || 'candidate',
        userEmail || payment?.guest_email || '',
        JSON.stringify({ plan: targetPlan, payment_id: razorpay_payment_id, cv_limit_added: addedCvLimit, boosted_job_id: boostedJobId }),
      ]
    ).catch(() => { });

    const payAttr = extractAttributionFromRequest(req);
    recordFunnelEvent({
      visitorId: payAttr.visitorId || payment?.visitor_id || '',
      landingPage: payment?.landing_page || payAttr.landingPage,
      currentPage: '/checkout',
      stage: 'PAYMENT',
      userId,
      userEmail: userEmail || payment?.guest_email || '',
      userRole: userRole || 'candidate',
      razorpayOrderId: razorpay_order_id,
      razorpayPaymentId: razorpay_payment_id,
      planName: targetPlan,
      amountInr: payment?.amount ? Number(payment.amount) / 100 : 0,
      currency: payment?.currency || 'INR',
    }).catch(() => {});
    syncRazorpayRevenueData({ triggerType: 'payment_verify' }).catch(() => {});

    return res.json({
      success: true,
      message: 'Payment verified and plan activated successfully!',
      paymentId: razorpay_payment_id,
      orderId: razorpay_order_id,
      plan: targetPlan,
      expiresAt: expiresAt.toISOString(),
      autoRenew: true,
      daysRemaining: durationDays,
      credits_added: planUses,
      cv_limit_added: addedCvLimit,
      boostedJobId,
    });
  } catch (err) {
    console.error('[RAZORPAY VERIFY ERROR]', err);
    return res.status(500).json({ success: false, error: err.message || 'Payment verification failed' });
  }
}

/**
 * 2b. Claim a guest (pay-first) payment after Sign In / Sign Up and apply the plan to the account.
 * Requires auth + the original Razorpay order id, payment id and signature (proof of payment).
 */
export async function claimPayment(req, res) {
  try {
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body || {};
    if (!req.user) {
      return res.status(401).json({ success: false, error: 'Please sign in to activate your plan.' });
    }
    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      return res.status(400).json({ success: false, error: 'Missing payment details.' });
    }

    // Proof of payment: signature must be authentic
    const expectedSignature = crypto
      .createHmac('sha256', env.razorpay.keySecret)
      .update(`${razorpay_order_id}|${razorpay_payment_id}`)
      .digest('hex');
    if (expectedSignature !== razorpay_signature) {
      return res.status(400).json({ success: false, error: 'Payment signature verification failed.' });
    }

    const pRes = await pool.query(`SELECT * FROM payments WHERE razorpay_order_id = $1`, [razorpay_order_id]);
    const payment = pRes.rows[0];
    if (!payment || String(payment.status).toLowerCase() !== 'captured') {
      return res.status(404).json({ success: false, error: 'Paid order not found.' });
    }

    const userId = req.user.id;
    const userRole = req.user.role === 'recruiter' ? 'recruiter' : 'candidate';
    const table = userRole === 'recruiter' ? 'recruiters' : 'candidates';

    const uRes = await pool.query(`SELECT id, email, plan_expires_at, is_paid FROM ${table} WHERE id = $1`, [userId]);
    const userRow = uRes.rows[0];
    if (!userRow) {
      return res.status(404).json({ success: false, error: 'User account not found.' });
    }

    // Already claimed: allow only by the same user (idempotent), reject other accounts
    if (payment.user_id && String(payment.user_id) !== String(userId)) {
      return res.status(409).json({ success: false, error: 'This payment is already linked to another account.' });
    }
    if (payment.user_id && String(payment.user_id) === String(userId) && payment.expires_at && userRow.is_paid) {
      return res.json({
        success: true,
        alreadyClaimed: true,
        plan: payment.plan_name,
        expiresAt: new Date(payment.expires_at).toISOString(),
        paymentId: razorpay_payment_id,
        autoRenew: true,
      });
    }

    const targetPlan = payment.plan_name || 'LucoHire Pro';
    const lowerPlan = String(targetPlan).toLowerCase();
    const durationDays = (lowerPlan.includes('annual') || lowerPlan.includes('year')) ? 365 : 30;

    let baseTime = Date.now();
    if (userRow.is_paid && userRow.plan_expires_at) {
      const existing = new Date(userRow.plan_expires_at).getTime();
      if (existing > baseTime) baseTime = existing;
    }
    const expiresAt = new Date(baseTime + durationDays * 24 * 60 * 60 * 1000);

    const lock = await pool.query(
      `UPDATE payments SET user_id = $1, user_email = $2, user_role = $3, expires_at = $4, updated_at = now()
       WHERE razorpay_order_id = $5 AND (user_id IS NULL OR user_id = $1) RETURNING id`,
      [userId, userRow.email, userRole, expiresAt, razorpay_order_id]
    );
    if (!lock.rows.length) {
      return res.status(409).json({ success: false, error: 'This payment is already linked to another account.' });
    }
    // Determine plan uses from plans table
    let planUses = 5;
    let foundPlan = null;
    const targetPlanId = payment?.plan_id;
    if (targetPlanId && !isNaN(parseInt(targetPlanId, 10))) {
      const pRes = await pool.query('SELECT * FROM plans WHERE id = $1', [parseInt(targetPlanId, 10)]).catch(() => ({ rows: [] }));
      foundPlan = pRes.rows[0];
    }
    if (!foundPlan && targetPlan) {
      const pRes = await pool.query('SELECT * FROM plans WHERE LOWER(name) = LOWER($1) ORDER BY id DESC LIMIT 1', [targetPlan.trim()]).catch(() => ({ rows: [] }));
      foundPlan = pRes.rows[0];
    }
    if (foundPlan && foundPlan.total_uses !== undefined && foundPlan.total_uses !== null) {
      planUses = Math.max(1, Number(foundPlan.total_uses));
    } else {
      const paidPaise = Number(payment?.amount) || 0;
      if (paidPaise >= 140000 || lowerPlan.includes('premium')) planUses = 30;
      else if (paidPaise >= 90000 || lowerPlan.includes('standard')) planUses = 15;
      else planUses = 5;
    }

    await pool.query(
      `INSERT INTO user_credits (user_id, user_email, user_role, plan_id, plan_name, total_credits, used_credits, remaining_credits, payment_id)
       VALUES ($1, $2, $3, $4, $5, $6, 0, $6, $7)`,
      [userId, userRow.email, userRole, foundPlan?.id || null, targetPlan, planUses, razorpay_payment_id]
    ).catch(() => { });

    await pool.query(
      `UPDATE ${table}
       SET is_paid = true, plan = $1, plan_expires_at = $2, auto_renew = true, last_renewed_at = now(),
           credits_total = COALESCE(credits_total, 0) + $3,
           credits_remaining = COALESCE(credits_remaining, 0) + $3
       WHERE id = $4`,
      [targetPlan, expiresAt, planUses, userId]
    );

    return res.json({
      success: true,
      message: 'Payment identified and plan applied to your account!',
      plan: targetPlan,
      expiresAt: expiresAt.toISOString(),
      paymentId: razorpay_payment_id,
      autoRenew: true,
      role: userRole,
      credits_added: planUses,
    });
  } catch (err) {
    console.error('[RAZORPAY CLAIM ERROR]', err);
    return res.status(500).json({ success: false, error: err.message || 'Could not apply plan to account' });
  }
}

/**
 * Recovery for guest payments when the browser proof is lost (cleared storage / other device).
 * ONLY call this when the account email is verified by a trusted provider (e.g. Google sign-in),
 * so nobody can take over a stranger's payment by merely typing their email.
 */
export async function recoverGuestPaymentsByVerifiedEmail(userRow, role) {
  try {
    if (!userRow || !userRow.email) return null;
    const table = role === 'recruiter' ? 'recruiters' : 'candidates';
    const pRes = await pool.query(
      `SELECT * FROM payments
       WHERE user_id IS NULL AND status = 'captured' AND guest_email IS NOT NULL
         AND LOWER(guest_email) = LOWER($1) AND created_at > now() - interval '30 days'
       ORDER BY created_at ASC`,
      [userRow.email]
    );
    if (!pRes.rows.length) return null;

    let paidUntil = (userRow.is_paid && userRow.plan_expires_at && new Date(userRow.plan_expires_at).getTime() > Date.now())
      ? new Date(userRow.plan_expires_at).getTime()
      : Date.now();
    let lastPlan = null;

    for (const payment of pRes.rows) {
      const targetPlan = payment.plan_name || 'LucoHire Pro';
      const lower = String(targetPlan).toLowerCase();
      const days = (lower.includes('annual') || lower.includes('year')) ? 365 : 30;
      paidUntil += days * 24 * 60 * 60 * 1000;
      const expiresAt = new Date(paidUntil);
      // Atomic claim: only succeeds if still unclaimed
      const upd = await pool.query(
        `UPDATE payments SET user_id = $1, user_email = $2, user_role = $3, expires_at = $4, updated_at = now()
         WHERE razorpay_order_id = $5 AND user_id IS NULL RETURNING id`,
        [userRow.id, userRow.email, role, expiresAt, payment.razorpay_order_id]
      );
      if (upd.rows.length) lastPlan = { plan: targetPlan, expiresAt };
    }
    if (!lastPlan) return null;

    await pool.query(
      `UPDATE ${table}
       SET is_paid = true, plan = $1, plan_expires_at = $2, auto_renew = true, last_renewed_at = now()
       WHERE id = $3`,
      [lastPlan.plan, lastPlan.expiresAt, userRow.id]
    );
    return lastPlan;
  } catch (err) {
    console.warn('[Payment recovery] failed:', err.message);
    return null;
  }
}

/**
 * 3. Get Public Razorpay Key ID
 */
export async function getRazorpayKey(req, res) {
  const keyId = String(env.razorpay.keyId || '').trim();
  const mode = keyId.startsWith('rzp_live_') ? 'LIVE' : 'TEST';
  const keyMasked = keyId ? `${keyId.slice(0, 12)}...${keyId.slice(-4)}` : 'Not Configured';
  return res.json({
    keyId,
    mode,
    keyMasked,
  });
}

/**
 * Helper: Sync and evaluate subscription validity, expiry, and auto-renew
 */
export async function syncAndProcessUserSubscription(user, role) {
  if (!user) return null;
  const table = role === 'recruiter' ? 'recruiters' : 'candidates';
  const now = new Date();

  // Find latest captured/paid payment
  const pRes = await pool.query(
    `SELECT id, plan_name, plan_id, amount, currency, status, razorpay_order_id, razorpay_payment_id, receipt, is_auto_renew, expires_at, created_at, updated_at
     FROM payments
     WHERE ((user_id IS NOT NULL AND user_id = $1) OR (user_email IS NOT NULL AND LOWER(user_email) = LOWER($2)))
       AND status IN ('captured', 'paid', 'completed')
     ORDER BY created_at DESC
     LIMIT 1`,
    [user.id, user.email]
  ).catch(() => ({ rows: [] }));

  const latestPayment = pRes.rows[0];

  // If user has no payment and is_paid is not true:
  if (!latestPayment && !user.is_paid) {
    return {
      isPaid: false,
      activePlan: null,
      planExpiresAt: null,
      autoRenew: false,
      daysRemaining: 0,
      isExpired: false,
      renewedNow: false,
    };
  }

  let activePlanName = user.plan || (latestPayment ? latestPayment.plan_name : 'LucoHire Pro');
  if (activePlanName === 'Paid (RECOMMENDED)' || activePlanName === 'Paid') {
    activePlanName = 'LucoHire Pro';
  }

  const isAnnual = String(activePlanName).toLowerCase().includes('annual') || String(activePlanName).toLowerCase().includes('year');
  const durationDays = isAnnual ? 365 : 30;

  // Determine expiration date
  let planExpiresAt = user.plan_expires_at ? new Date(user.plan_expires_at) : null;
  if (!planExpiresAt && latestPayment) {
    const paymentDate = new Date(latestPayment.created_at || Date.now());
    planExpiresAt = new Date(paymentDate.getTime() + durationDays * 24 * 60 * 60 * 1000);
  } else if (!planExpiresAt) {
    planExpiresAt = new Date(Date.now() + durationDays * 24 * 60 * 60 * 1000);
  }

  // Auto-renew defaults to true for active subscribers unless explicitly disabled (false)
  const autoRenew = user.auto_renew !== false;
  let isPaid = true;
  let isExpired = false;
  let renewedNow = false;

  // Check if current plan has expired
  if (planExpiresAt <= now) {
    if (autoRenew) {
      // AUTO-SUBSCRIPTION / RENEWAL TRIGGERED
      const newExpiresAt = new Date(Date.now() + durationDays * 24 * 60 * 60 * 1000);
      const renewAmount = latestPayment?.amount || (isAnnual ? 14900 : 4900);
      const receipt = `auto_sub_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
      const autoOrderId = `auto_ord_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
      const autoPayId = `auto_pay_${Date.now()}_${Math.floor(Math.random() * 1000)}`;

      await pool.query(
        `INSERT INTO payments (user_id, user_email, user_role, plan_id, plan_name, amount, currency, razorpay_order_id, razorpay_payment_id, status, receipt, is_auto_renew, expires_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, true, $12)`,
        [
          user.id,
          user.email,
          role,
          latestPayment?.plan_id || 'pro',
          activePlanName,
          renewAmount,
          'INR',
          autoOrderId,
          autoPayId,
          'captured',
          receipt,
          newExpiresAt,
        ]
      ).catch((err) => console.warn('Could not record auto-renew payment:', err.message));

      await pool.query(
        `UPDATE ${table}
         SET is_paid = true, plan = $1, plan_expires_at = $2, auto_renew = true, last_renewed_at = now()
         WHERE id = $3`,
        [activePlanName, newExpiresAt, user.id]
      ).catch((err) => console.warn('Could not update user after auto-renew:', err.message));

      planExpiresAt = newExpiresAt;
      isPaid = true;
      renewedNow = true;
    } else {
      // User opted out / cancelled auto-renew -> plan expires
      await pool.query(
        `UPDATE ${table}
         SET is_paid = false
         WHERE id = $1`,
        [user.id]
      ).catch((err) => console.warn('Could not expire user subscription:', err.message));

      isPaid = false;
      isExpired = true;
    }
  } else {
    // Subscription still within valid period
    if (!user.is_paid || !user.plan_expires_at) {
      await pool.query(
        `UPDATE ${table}
         SET is_paid = true, plan = $1, plan_expires_at = $2, auto_renew = $3
         WHERE id = $4`,
        [activePlanName, planExpiresAt, autoRenew, user.id]
      ).catch(() => { });
    }
  }

  const daysRemaining = isPaid
    ? Math.max(0, Math.ceil((planExpiresAt.getTime() - Date.now()) / (1000 * 60 * 60 * 24)))
    : 0;

  return {
    isPaid,
    activePlan: isPaid ? activePlanName : null,
    planExpiresAt: planExpiresAt.toISOString(),
    autoRenew,
    daysRemaining,
    isExpired,
    renewedNow,
  };
}

/**
 * 4. Get User's Payments & Subscription Status
 */
export async function getUserPayments(req, res) {
  try {
    const userId = req.user ? req.user.id : null;
    let userEmail = (req.user && req.user.email) ? req.user.email : (req.query.email ? String(req.query.email).toLowerCase().trim() : null);

    if (!userEmail && userId) {
      const uRes = await pool.query('SELECT email FROM candidates WHERE id = $1 UNION SELECT email FROM recruiters WHERE id = $1', [userId]).catch(() => ({ rows: [] }));
      if (uRes.rows.length > 0 && uRes.rows[0].email) {
        userEmail = uRes.rows[0].email.toLowerCase().trim();
      }
    }

    if (!userId && !userEmail) {
      return res.status(401).json({ success: false, error: 'Authentication or user email required' });
    }

    let userRow = null;
    let role = (req.user && req.user.role) ? req.user.role : 'candidate';

    if (userId) {
      const table = role === 'recruiter' ? 'recruiters' : 'candidates';
      const uRes = await pool.query(`SELECT * FROM ${table} WHERE id = $1`, [userId]).catch(() => ({ rows: [] }));
      userRow = uRes.rows[0] || null;
    }
    if (!userRow && userEmail) {
      const cRes = await pool.query(`SELECT * FROM candidates WHERE LOWER(email) = LOWER($1)`, [userEmail]).catch(() => ({ rows: [] }));
      if (cRes.rows.length > 0) {
        userRow = cRes.rows[0];
        role = 'candidate';
      } else {
        const rRes = await pool.query(`SELECT * FROM recruiters WHERE LOWER(email) = LOWER($1)`, [userEmail]).catch(() => ({ rows: [] }));
        if (rRes.rows.length > 0) {
          userRow = rRes.rows[0];
          role = 'recruiter';
        }
      }
    }

    // Process subscription expiry and auto-renew evaluation
    let subStatus = null;
    if (userRow) {
      subStatus = await syncAndProcessUserSubscription(userRow, role);
    }

    // Fetch payment records
    const result = await pool.query(
      `SELECT id, plan_name, plan_id, amount, currency, status, razorpay_order_id, razorpay_payment_id, receipt, is_auto_renew, expires_at, created_at, updated_at 
       FROM payments 
       WHERE (user_id IS NOT NULL AND user_id = $1) OR (user_email IS NOT NULL AND LOWER(user_email) = LOWER($2))
       ORDER BY created_at DESC`,
      [userId, userEmail]
    );

    const isPaymentSuccessful = (status) => {
      const s = String(status || '').toLowerCase().trim();
      return s === 'paid' || s === 'captured' || s === 'completed' || s === 'authorized';
    };

    const latestCaptured = result.rows.find(p => isPaymentSuccessful(p.status));

    // Fallback if userRow was not found in candidates/recruiters but payments exist
    let isPaid = subStatus ? subStatus.isPaid : false;
    let activePlan = subStatus ? subStatus.activePlan : null;
    let autoRenew = subStatus ? subStatus.autoRenew : true;
    let planExpiresAt = subStatus ? subStatus.planExpiresAt : null;
    let daysRemaining = subStatus ? subStatus.daysRemaining : 0;
    let isExpired = subStatus ? subStatus.isExpired : false;
    let renewedNow = subStatus ? subStatus.renewedNow : false;

    if (!userRow && latestCaptured) {
      isPaid = true;
      activePlan = latestCaptured.plan_name || 'LucoHire Pro';
      const createdDate = new Date(latestCaptured.created_at || Date.now());
      planExpiresAt = new Date(createdDate.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString();
      daysRemaining = Math.max(0, Math.ceil((new Date(planExpiresAt).getTime() - Date.now()) / (1000 * 60 * 60 * 24)));
    }

    if (activePlan === 'Paid (RECOMMENDED)' || activePlan === 'Paid') {
      activePlan = 'LucoHire Pro';
    }

    return res.json({
      success: true,
      activePlan,
      isPaid: Boolean(isPaid),
      planExpiresAt,
      autoRenew,
      daysRemaining,
      isExpired,
      renewedNow,
      payments: result.rows,
      latestPayment: latestCaptured || result.rows[0] || null
    });
  } catch (err) {
    console.error('Error in getUserPayments:', err);
    return res.status(500).json({ success: false, error: 'Failed to fetch payments' });
  }
}

/**
 * 5. Toggle or Cancel Auto-Subscription
 */
export async function toggleAutoRenew(req, res) {
  try {
    const { autoRenew, email } = req.body;
    const userId = req.user ? req.user.id : null;
    let userEmail = (req.user && req.user.email) ? req.user.email : (email ? String(email).toLowerCase().trim() : null);

    if (!userEmail && userId) {
      const uRes = await pool.query('SELECT email FROM candidates WHERE id = $1 UNION SELECT email FROM recruiters WHERE id = $1', [userId]).catch(() => ({ rows: [] }));
      if (uRes.rows.length > 0 && uRes.rows[0].email) {
        userEmail = uRes.rows[0].email.toLowerCase().trim();
      }
    }

    if (!userId && !userEmail) {
      return res.status(401).json({ success: false, error: 'Authentication or user email required' });
    }

    const newAutoRenew = Boolean(autoRenew);

    if (userId) {
      const table = (req.user && req.user.role === 'recruiter') ? 'recruiters' : 'candidates';
      await pool.query(`UPDATE ${table} SET auto_renew = $1 WHERE id = $2`, [newAutoRenew, userId]).catch(() => { });
    }
    if (userEmail) {
      await pool.query(`UPDATE candidates SET auto_renew = $1 WHERE LOWER(email) = LOWER($2)`, [newAutoRenew, userEmail]).catch(() => { });
      await pool.query(`UPDATE recruiters SET auto_renew = $1 WHERE LOWER(email) = LOWER($2)`, [newAutoRenew, userEmail]).catch(() => { });
    }

    let userRow = null;
    if (userId) {
      const table = (req.user && req.user.role === 'recruiter') ? 'recruiters' : 'candidates';
      const r = await pool.query(`SELECT id, is_paid, plan, plan_expires_at, auto_renew FROM ${table} WHERE id = $1`, [userId]).catch(() => ({ rows: [] }));
      userRow = r.rows[0];
    } else if (userEmail) {
      const r = await pool.query(`SELECT id, is_paid, plan, plan_expires_at, auto_renew FROM candidates WHERE LOWER(email) = LOWER($1)`, [userEmail]).catch(() => ({ rows: [] }));
      userRow = r.rows[0];
      if (!userRow) {
        const r2 = await pool.query(`SELECT id, is_paid, plan, plan_expires_at, auto_renew FROM recruiters WHERE LOWER(email) = LOWER($1)`, [userEmail]).catch(() => ({ rows: [] }));
        userRow = r2.rows[0];
      }
    }

    const expiresAt = userRow?.plan_expires_at;
    const formattedDate = expiresAt
      ? new Date(expiresAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
      : 'the end of your billing cycle';

    const message = newAutoRenew
      ? `Auto-subscription has been turned on. Your plan will automatically renew on ${formattedDate}.`
      : `Auto-subscription has been cancelled. Your current plan benefits remain active until ${formattedDate}, and you will not be charged or renewed automatically.`;

    return res.json({
      success: true,
      autoRenew: newAutoRenew,
      plan: userRow?.plan || null,
      expiresAt: userRow?.plan_expires_at || null,
      message,
    });
  } catch (err) {
    console.error('Error in toggleAutoRenew:', err);
    return res.status(500).json({ success: false, error: err.message || 'Failed to update auto-subscription setting' });
  }
}

/**
 * 6. Background Worker: Process all expired subscriptions
 */
export async function processAllDueSubscriptions() {
  const now = new Date();
  for (const table of ['candidates', 'recruiters']) {
    const role = table === 'recruiters' ? 'recruiter' : 'candidate';
    const { rows } = await pool.query(
      `SELECT * FROM ${table} WHERE is_paid = true AND plan_expires_at IS NOT NULL AND plan_expires_at <= $1`,
      [now]
    ).catch(() => ({ rows: [] }));

    for (const user of rows) {
      try {
        await syncAndProcessUserSubscription(user, role);
      } catch (err) {
        console.warn(`[Auto-Renew Worker] Failed for ${table} ${user.id}:`, err.message);
      }
    }
  }
}

