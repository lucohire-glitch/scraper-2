import { Router } from 'express';
import { analyzeResume, parseResumeAutofill, buildResume } from '../controllers/resumeAnalysisController.js';
import { optionalAuth } from '../middleware/auth.js';

const router = Router();

router.post('/analyze', optionalAuth, analyzeResume);
router.post('/autofill', optionalAuth, parseResumeAutofill);
router.post('/build', optionalAuth, buildResume);

export default router;
