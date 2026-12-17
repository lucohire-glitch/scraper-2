import bcrypt from 'bcryptjs';
import { AdminModel } from '../models/adminModel.js';
import { signToken, publicUser } from '../utils/token.js';
import { pool } from '../config/db.js';
import { sendEmail } from '../services/mailService.js';

const ADMIN_RECOVERY_EMAIL = 'lucohire@gmail.com';

const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
const emailOk = (e) => EMAIL_REGEX.test((e || '').trim());
const normEmail = (e) => (e || '').toLowerCase().trim();

export const getSetupStatus = async (_req, res) => {
  const count = await AdminModel.count();
  res.json({
    hasAdmin: count > 0,
    adminCount: count,
  });
};

export const registerAdmin = async (req, res) => {
  const count = await AdminModel.count();
  if (count > 0) {
    return res.status(403).json({
      error: 'Admin registration is closed. The primary administrator account is already set up. Please sign in.',
    });
  }

  const { name, email, password } = req.body || {};

  if (!name || typeof name !== 'string' || name.trim().length < 2) {
    return res.status(400).json({ error: 'Full name is required (at least 2 characters).' });
  }

  const cleanEmail = normEmail(email);
  if (!emailOk(cleanEmail)) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }

  if (!password || password.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters long.' });
  }

  const existing = await AdminModel.findByEmail(cleanEmail);
  if (existing) {
    return res.status(409).json({ error: 'An admin with this email already exists. Please sign in.' });
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const row = await AdminModel.create({
    name: name.trim(),
    email: cleanEmail,
    passwordHash,
    role: 'admin',
  });

  const token = signToken('admin', row);
  res.status(201).json({
    token,
    role: 'admin',
    user: publicUser(row),
    message: 'Admin account created successfully.',
  });
};

export const loginAdmin = async (req, res) => {
  const { email, password } = req.body || {};

  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required.' });
  }

  const cleanEmail = normEmail(email);
  const admin = await AdminModel.findByEmail(cleanEmail);

  if (!admin) {
    return res.status(401).json({ error: 'Invalid admin credentials.' });
  }

  const isMatch = await bcrypt.compare(password, admin.password_hash);
  if (!isMatch) {
    return res.status(401).json({ error: 'Invalid admin credentials.' });
  }

  const token = signToken('admin', admin);
  res.json({
    token,
    role: 'admin',
    user: publicUser(admin),
    message: 'Admin signed in successfully.',
  });
};

export const getAdminProfile = async (req, res) => {
  const admin = await AdminModel.findById(req.user.id);
  if (!admin) {
    return res.status(404).json({ error: 'Admin account not found.' });
  }
  res.json({
    role: 'admin',
    user: publicUser(admin),
  });
};

export const getAllUsers = async (_req, res) => {
  const users = await AdminModel.getAllUsers();
  res.json({
    count: users.length,
    users,
  });
};

export const deleteUser = async (req, res) => {
  const { role, id } = req.params;

  if (!['candidate', 'recruiter'].includes(role)) {
    return res.status(400).json({ error: 'Invalid role specified. Must be candidate or recruiter.' });
  }

  const parsedId = parseInt(id, 10);
  if (isNaN(parsedId)) {
    return res.status(400).json({ error: 'Invalid user ID.' });
  }

  const deleted = await AdminModel.deleteUser(role, parsedId);
  if (!deleted) {
    return res.status(404).json({ error: 'User not found or already deleted.' });
  }

  res.json({
    success: true,
    message: `${role === 'candidate' ? 'Candidate' : 'Recruiter'} deleted successfully.`,
    deletedId: parsedId,
    role,
  });
};

export const getStats = async (_req, res) => {
  const stats = await AdminModel.getStats();
  res.json(stats);
};

export const getSiteSettings = async (_req, res) => {
  const val = await AdminModel.getSetting('freelancers_enabled', true);
  const enabled = val === true || val === 'true' || val === 1;
  res.json({
    freelancers_enabled: enabled,
  });
};

export const updateSiteSettings = async (req, res) => {
  const { freelancers_enabled } = req.body;
  const isEnabled = freelancers_enabled === true || freelancers_enabled === 'true' || freelancers_enabled === 1;
  await AdminModel.setSetting('freelancers_enabled', isEnabled);
  res.json({
    success: true,
    freelancers_enabled: isEnabled,
    message: `Freelancer section is now ${isEnabled ? 'enabled' : 'disabled'}.`,
  });
};

export const getAllSubscriptions = async (_req, res) => {
  const subscriptions = await AdminModel.getAllSubscriptions();
  res.json({
    success: true,
    subscriptions,
  });
};

const ALLOWED_OTP_MODES = ['email', 'mobile', 'both', 'none'];

export const getOtpSettings = async (_req, res) => {
  const defaultSettings = {
    candidate_otp_mode: 'email',
    recruiter_otp_mode: 'email',
  };
  let settings = await AdminModel.getSetting('signup_otp_settings', defaultSettings);
  if (typeof settings === 'string') {
    try {
      settings = JSON.parse(settings);
    } catch {}
  }
  const candidateMode = ALLOWED_OTP_MODES.includes(settings?.candidate_otp_mode)
    ? settings.candidate_otp_mode
    : 'email';
  const recruiterMode = ALLOWED_OTP_MODES.includes(settings?.recruiter_otp_mode)
    ? settings.recruiter_otp_mode
    : 'email';

  res.json({
    success: true,
    candidate_otp_mode: candidateMode,
    recruiter_otp_mode: recruiterMode,
  });
};

export const updateOtpSettings = async (req, res) => {
  const body = req.body || {};
  const rawCandidate = body.candidate_otp_mode;
  const rawRecruiter = body.recruiter_otp_mode;

  const candidateMode = ALLOWED_OTP_MODES.includes(rawCandidate) ? rawCandidate : 'email';
  const recruiterMode = ALLOWED_OTP_MODES.includes(rawRecruiter) ? rawRecruiter : 'email';

  const newSettings = {
    candidate_otp_mode: candidateMode,
    recruiter_otp_mode: recruiterMode,
    updated_at: new Date().toISOString(),
  };

  await AdminModel.setSetting('signup_otp_settings', newSettings);

  res.json({
    success: true,
    message: 'OTP settings saved successfully in database.',
    settings: {
      candidate_otp_mode: candidateMode,
      recruiter_otp_mode: recruiterMode,
    },
  });
};

// ==========================================
// TASK #1: EDITABLE LANDING PAGE CMS
// ==========================================
export const getLandingContent = async (_req, res) => {
  let content = await AdminModel.getSetting('landing_page_content', null);
  if (typeof content === 'string') {
    try { content = JSON.parse(content); } catch {}
  }
  res.json({
    success: true,
    content: content || null,
  });
};

export const updateLandingContent = async (req, res) => {
  const { content } = req.body || {};
  if (!content || typeof content !== 'object') {
    return res.status(400).json({ error: 'Valid landing page content object is required.' });
  }
  const saved = await AdminModel.setSetting('landing_page_content', content);
  res.json({
    success: true,
    content: saved,
    message: 'Landing page content updated successfully.',
  });
};

// ==========================================
// TASK #3: ADMIN CHANGE USER ID / PASSWORD & FORGOT PASSWORD (OTP -> lucohire@gmail.com)
// ==========================================
export const updateAdminCredentials = async (req, res) => {
  const { currentPassword, newEmail, newPassword, name } = req.body || {};
  if (!currentPassword) {
    return res.status(400).json({ error: 'Current password is required to verify your identity.' });
  }

  const admin = await AdminModel.findById(req.user.id);
  if (!admin) {
    return res.status(404).json({ error: 'Admin account not found.' });
  }

  const valid = await bcrypt.compare(String(currentPassword), admin.password_hash);
  if (!valid) {
    return res.status(401).json({ error: 'Current password is incorrect.' });
  }

  let cleanNewEmail = admin.email;
  if (newEmail !== undefined && String(newEmail).trim()) {
    cleanNewEmail = normEmail(newEmail);
    if (!emailOk(cleanNewEmail)) {
      return res.status(400).json({ error: 'Please enter a valid new email / User ID.' });
    }
    if (cleanNewEmail !== admin.email) {
      const taken = await AdminModel.findByEmail(cleanNewEmail);
      if (taken && taken.id !== admin.id) {
        return res.status(409).json({ error: 'This Admin User ID / Email is already in use.' });
      }
    }
  }

  let nextHash = admin.password_hash;
  if (newPassword !== undefined && String(newPassword).trim()) {
    if (String(newPassword).length < 6) {
      return res.status(400).json({ error: 'New password must be at least 6 characters long.' });
    }
    nextHash = await bcrypt.hash(String(newPassword), 10);
  }

  const updated = await AdminModel.updateCredentials(admin.id, {
    name: name !== undefined ? String(name).trim() : admin.name,
    email: cleanNewEmail,
    passwordHash: nextHash,
  });

  const token = signToken('admin', updated);
  return res.json({
    success: true,
    token,
    user: publicUser(updated),
    message: 'Admin User ID & Password updated successfully.',
  });
};

export const requestAdminForgotPasswordOtp = async (_req, res) => {
  const admin = await AdminModel.getPrimaryAdmin();
  if (!admin) {
    return res.status(404).json({ error: 'No administrator account configured yet.' });
  }

  const otp = String(Math.floor(100000 + Math.random() * 900000));
  const otpHash = await bcrypt.hash(otp, 10);
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

  await pool.query(
    `UPDATE admin_password_otps SET used = true WHERE used = false`
  ).catch(() => {});

  await pool.query(
    `INSERT INTO admin_password_otps (email, otp_hash, expires_at) VALUES ($1, $2, $3)`,
    [ADMIN_RECOVERY_EMAIL, otpHash, expiresAt]
  );

  const mailRes = await sendEmail({
    to: ADMIN_RECOVERY_EMAIL,
    subject: 'LucoHire Admin Password Reset OTP',
    html: `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;padding:24px;border:1px solid #E5E7EB;border-radius:12px;">
      <h2 style="color:#4A3AE0;margin-top:0;">LucoHire Admin Security Verification</h2>
      <p>Your 6-digit OTP to reset the LucoHire Admin Panel password / User ID is:</p>
      <div style="font-size:32px;font-weight:800;letter-spacing:6px;background:#F5F3FF;color:#4A3AE0;padding:16px 24px;border-radius:10px;text-align:center;margin:16px 0;">${otp}</div>
      <p style="font-size:13px;color:#4B5563;">This OTP expires in 10 minutes. Current Admin ID: <b>${admin.email}</b>.</p>
    </div>`,
    text: `LucoHire Admin Password Reset OTP: ${otp} (Valid 10 minutes). Current Admin ID: ${admin.email}`,
  });

  return res.json({
    success: true,
    destination: ADMIN_RECOVERY_EMAIL,
    delivered: Boolean(mailRes.sent),
    provider: mailRes.provider,
    message: mailRes.sent
      ? `OTP sent to ${ADMIN_RECOVERY_EMAIL}. Please check inbox / spam and enter it below.`
      : `OTP generated for ${ADMIN_RECOVERY_EMAIL}, but email transport could not deliver right now (${mailRes.error || 'SMTP/Resend error'}).`,
  });
};

export const verifyAndResetAdminPassword = async (req, res) => {
  const { otp, newPassword, newEmail } = req.body || {};
  if (!otp || !String(otp).trim()) {
    return res.status(400).json({ error: 'OTP is required.' });
  }
  if (!newPassword || String(newPassword).length < 6) {
    return res.status(400).json({ error: 'New password must be at least 6 characters.' });
  }

  const otpRes = await pool.query(
    `SELECT * FROM admin_password_otps
     WHERE email = $1 AND used = false AND expires_at > now()
     ORDER BY created_at DESC LIMIT 1`,
    [ADMIN_RECOVERY_EMAIL]
  );
  const record = otpRes.rows[0];
  if (!record) {
    return res.status(400).json({ error: 'Invalid or expired OTP. Please request a new OTP.' });
  }

  const valid = await bcrypt.compare(String(otp).trim(), record.otp_hash);
  if (!valid) {
    return res.status(400).json({ error: 'Incorrect OTP. Please try again.' });
  }

  const admin = await AdminModel.getPrimaryAdmin();
  if (!admin) {
    return res.status(404).json({ error: 'Primary admin account not found.' });
  }

  let cleanEmail = admin.email;
  if (newEmail && String(newEmail).trim()) {
    cleanEmail = normEmail(newEmail);
    if (!emailOk(cleanEmail)) {
      return res.status(400).json({ error: 'Invalid new Admin email format.' });
    }
  }

  const passwordHash = await bcrypt.hash(String(newPassword), 10);
  await AdminModel.updateCredentials(admin.id, { email: cleanEmail, passwordHash });
  await pool.query(`UPDATE admin_password_otps SET used = true WHERE id = $1`, [record.id]);

  return res.json({
    success: true,
    email: cleanEmail,
    message: 'Admin password reset successfully! You can now sign in.',
  });
};

// ==========================================
// TASK #18: USER PROFILE INSPECTION, DOC VERIFICATION & MESSAGING
// ==========================================
export const getUserFullProfile = async (req, res) => {
  const { role, id } = req.params;
  const parsedId = parseInt(id, 10);
  if (!['candidate', 'recruiter'].includes(role) || isNaN(parsedId)) {
    return res.status(400).json({ error: 'Valid user role and ID required.' });
  }

  const data = await AdminModel.getUserFullProfile(role, parsedId);
  if (!data) {
    return res.status(404).json({ error: 'User not found.' });
  }
  return res.json({ success: true, ...data });
};

export const verifyUserDocument = async (req, res) => {
  const { role, id } = req.params;
  const parsedId = parseInt(id, 10);
  if (!['candidate', 'recruiter'].includes(role) || isNaN(parsedId)) {
    return res.status(400).json({ error: 'Valid user role and ID required.' });
  }

  const { docKey, status, note, overallStatus } = req.body || {};
  const allowedStatuses = ['verified', 'pending', 'rejected', 'objectionable'];
  if (status && !allowedStatuses.includes(status)) {
    return res.status(400).json({ error: 'Invalid verification status.' });
  }

  const updated = await AdminModel.verifyUserDocument(role, parsedId, {
    docKey,
    status,
    note,
    overallStatus,
  });
  if (!updated) {
    return res.status(404).json({ error: 'User not found.' });
  }

  return res.json({
    success: true,
    verification_status: updated.verification_status,
    doc_verifications: updated.doc_verifications,
    message: `Document status updated to "${status || updated.verification_status}".`,
  });
};

export const sendUserMessage = async (req, res) => {
  const { role, id } = req.params;
  const parsedId = parseInt(id, 10);
  if (!['candidate', 'recruiter'].includes(role) || isNaN(parsedId)) {
    return res.status(400).json({ error: 'Valid user role and ID required.' });
  }

  const { subject, message, flaggedField, isObjectionable, sendEmailFlag = true } = req.body || {};
  if (!message || !String(message).trim()) {
    return res.status(400).json({ error: 'Message content is required.' });
  }

  const profileData = await AdminModel.getUserFullProfile(role, parsedId);
  if (!profileData?.user) {
    return res.status(404).json({ error: 'User not found.' });
  }

  const targetUser = profileData.user;
  let emailDelivered = false;
  if (sendEmailFlag !== false && targetUser.email) {
    const mailRes = await sendEmail({
      to: targetUser.email,
      subject: subject || (isObjectionable ? 'LucoHire Action Required: Update Your Profile / Document' : 'Message from LucoHire Admin'),
      html: `<div style="font-family:Arial,sans-serif;max-width:540px;margin:auto;padding:24px;border:1px solid #E5E7EB;border-radius:12px;">
        <h2 style="color:#4A3AE0;margin-top:0;">LucoHire Verification &amp; Support</h2>
        <p>Hi ${targetUser.name || 'User'},</p>
        ${flaggedField ? `<p style="background:#FEF2F2;color:#991B1B;padding:10px 14px;border-radius:8px;font-weight:600;">Flagged Item: ${flaggedField}</p>` : ''}
        <p style="font-size:15px;line-height:1.6;color:#1F2937;">${String(message).replace(/\n/g, '<br/>')}</p>
        <p style="margin-top:20px;"><a href="https://lucohire.com/" style="background:#4A3AE0;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:700;">Open LucoHire Account</a></p>
      </div>`,
      text: `Hi ${targetUser.name || 'User'},\n\n${message}\n\nOpen https://lucohire.com/`,
    });
    emailDelivered = Boolean(mailRes.sent);
  }

  if (isObjectionable) {
    await AdminModel.verifyUserDocument(role, parsedId, {
      docKey: flaggedField || 'profile_document',
      status: 'objectionable',
      note: String(message).trim(),
      overallStatus: 'objectionable',
    });
  }

  const savedMsg = await AdminModel.createUserMessage({
    userId: parsedId,
    userRole: role,
    userEmail: targetUser.email,
    userMobile: targetUser.mobile,
    subject: subject || (isObjectionable ? 'Action Required: Objectionable Document Flagged' : 'Message from LucoHire Admin'),
    message: String(message).trim(),
    flaggedField: flaggedField || null,
    isObjectionable: Boolean(isObjectionable),
    emailDelivered,
  });

  const digits = String(targetUser.mobile || '').replace(/\D/g, '').slice(-10);
  const whatsappUrl = digits.length === 10
    ? `https://wa.me/91${digits}?text=${encodeURIComponent(`Hi ${targetUser.name || ''}, LucoHire Admin Notice: ${String(message).trim()}`)}`
    : null;

  return res.json({
    success: true,
    emailDelivered,
    whatsappUrl,
    savedMessage: savedMsg,
    message: emailDelivered
      ? `Notice delivered to ${targetUser.email} and saved to user's LucoHire inbox.`
      : `Saved to user's LucoHire inbox (email delivery unavailable — use WhatsApp link if needed).`,
  });
};
