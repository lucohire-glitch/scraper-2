import { Router } from 'express';
import {
  candidateSignup,
  recruiterSignup,
  login,
  me,
  sendOtp,
  verifyOtp,
  updateCandidatePathAndPlan,
  getPublicCandidates,
  googleAuth,
  facebookAuth,
  linkedinAuth,
  getSocialConfig,
  forgotPassword,
  resetPassword,
  getMyMessages,
  markMyMessageRead,
} from '../controllers/authController.js';
import { asyncHandler, requireAuth } from '../middleware/auth.js';

const router = Router();

router.post('/send-otp', asyncHandler(sendOtp));
router.post('/verify-otp', asyncHandler(verifyOtp));
router.post('/candidate/signup', asyncHandler(candidateSignup));
router.post('/recruiter/signup', asyncHandler(recruiterSignup));
router.post('/login', asyncHandler(login));
router.post('/forgot-password', asyncHandler(forgotPassword));
router.post('/reset-password', asyncHandler(resetPassword));
router.get('/messages', requireAuth, asyncHandler(getMyMessages));
router.patch('/messages/:id/read', requireAuth, asyncHandler(markMyMessageRead));
router.get('/social-config', asyncHandler(getSocialConfig));
router.post('/google', asyncHandler(googleAuth));
router.post('/facebook', asyncHandler(facebookAuth));
router.post('/linkedin', asyncHandler(linkedinAuth));
router.get('/me', requireAuth, asyncHandler(me));
router.put('/candidate/path-and-plan', requireAuth, asyncHandler(updateCandidatePathAndPlan));
router.get('/public-candidates', asyncHandler(getPublicCandidates));
router.get('/candidates/public', asyncHandler(getPublicCandidates));

export default router;

