import { Router } from 'express';
import {
  getSetupStatus,
  registerAdmin,
  loginAdmin,
  getAdminProfile,
  getAllUsers,
  deleteUser,
  getStats,
  getSiteSettings,
  updateSiteSettings,
  getAllSubscriptions,
  getOtpSettings,
  updateOtpSettings,
  getLandingContent,
  updateLandingContent,
  updateAdminCredentials,
  requestAdminForgotPasswordOtp,
  verifyAndResetAdminPassword,
  getUserFullProfile,
  verifyUserDocument,
  sendUserMessage,
} from '../controllers/adminController.js';
import {
  getAllPlans,
  createPlan,
  updatePlan,
  deletePlan,
} from '../controllers/planController.js';
import {
  getAllPaths,
  createPath,
  updatePath,
  deletePath,
} from '../controllers/careerPathController.js';
import {
  getAdminSkills,
  createSkill,
  updateSkill,
  deleteSkill,
} from '../controllers/resumeSkillController.js';
import { asyncHandler, requireAdmin } from '../middleware/auth.js';
import { listPages, savePage, resetPage } from '../controllers/pageController.js';
import { uploadPageImage } from '../controllers/uploadController.js';
import {
  getContactInfo,
  updateContactInfo,
  listContactMessages,
  markContactMessage,
  deleteContactMessage,
} from '../controllers/contactController.js';
import {
  listPrompts,
  getPromptHistory,
  updatePrompt,
  togglePromptVersion,
} from '../controllers/promptController.js';

const router = Router();

// Public routes for initial setup, login and Admin forgot-password (OTP to lucohire@gmail.com)
router.get('/status', asyncHandler(getSetupStatus));
router.post('/register', asyncHandler(registerAdmin));
router.post('/login', asyncHandler(loginAdmin));
router.post('/forgot-password/request', asyncHandler(requestAdminForgotPasswordOtp));
router.post('/forgot-password/verify-reset', asyncHandler(verifyAndResetAdminPassword));

// Protected admin routes
router.get('/me', requireAdmin, asyncHandler(getAdminProfile));
router.put('/credentials', requireAdmin, asyncHandler(updateAdminCredentials));
router.get('/stats', requireAdmin, asyncHandler(getStats));
router.get('/users', requireAdmin, asyncHandler(getAllUsers));
router.get('/users/:role/:id/profile', requireAdmin, asyncHandler(getUserFullProfile));
router.patch('/users/:role/:id/verify-document', requireAdmin, asyncHandler(verifyUserDocument));
router.post('/users/:role/:id/message', requireAdmin, asyncHandler(sendUserMessage));
router.delete('/users/:role/:id', requireAdmin, asyncHandler(deleteUser));

// Landing Page Editable CMS Content
router.get('/landing-content', asyncHandler(getLandingContent));
router.put('/landing-content', requireAdmin, asyncHandler(updateLandingContent));

// Admin Plan Management (Add, Edit, Delete, View)
router.get('/plans', requireAdmin, asyncHandler(getAllPlans));
router.post('/plans', requireAdmin, asyncHandler(createPlan));
router.put('/plans/:id', requireAdmin, asyncHandler(updatePlan));
router.delete('/plans/:id', requireAdmin, asyncHandler(deletePlan));

// Admin Career Path Management (Choose Your Path CRUD)
router.get('/paths', requireAdmin, asyncHandler(getAllPaths));
router.post('/paths', requireAdmin, asyncHandler(createPath));
router.put('/paths/:id', requireAdmin, asyncHandler(updatePath));
router.delete('/paths/:id', requireAdmin, asyncHandler(deletePath));

// Admin Resume Skills & JD Keywords Management CRUD
router.get('/skills', requireAdmin, asyncHandler(getAdminSkills));
router.post('/skills', requireAdmin, asyncHandler(createSkill));
router.put('/skills/:id', requireAdmin, asyncHandler(updateSkill));
router.delete('/skills/:id', requireAdmin, asyncHandler(deleteSkill));

// Site Settings Management (Freelancer Switch etc.)
router.get('/settings', asyncHandler(getSiteSettings));
router.put('/settings', requireAdmin, asyncHandler(updateSiteSettings));

// Sign Up OTP Control Settings (Candidate & Recruiter)
router.get('/otp-settings', asyncHandler(getOtpSettings));
router.put('/otp-settings', requireAdmin, asyncHandler(updateOtpSettings));

// Footer / service pages content (About, Privacy, Terms, ...)
router.get('/pages', requireAdmin, asyncHandler(listPages));
router.put('/pages/:slug', requireAdmin, asyncHandler(savePage));
router.delete('/pages/:slug', requireAdmin, asyncHandler(resetPage));
router.post('/uploads/image', requireAdmin, asyncHandler(uploadPageImage));

// Contact page: details/map settings + inbox of messages from the contact form
router.get('/contact/info', requireAdmin, asyncHandler(getContactInfo));
router.put('/contact/info', requireAdmin, asyncHandler(updateContactInfo));
router.get('/contact/messages', requireAdmin, asyncHandler(listContactMessages));
router.patch('/contact/messages/:id', requireAdmin, asyncHandler(markContactMessage));
router.delete('/contact/messages/:id', requireAdmin, asyncHandler(deleteContactMessage));

// Subscriptions & Payment Transactions
router.get('/subscriptions', requireAdmin, asyncHandler(getAllSubscriptions));

// AI Prompts Table Management & Version History
router.get('/prompts', requireAdmin, asyncHandler(listPrompts));
router.get('/prompts/:featureName/history', requireAdmin, asyncHandler(getPromptHistory));
router.put('/prompts/:featureName', requireAdmin, asyncHandler(updatePrompt));
router.patch('/prompts/version/:id/status', requireAdmin, asyncHandler(togglePromptVersion));

export default router;


