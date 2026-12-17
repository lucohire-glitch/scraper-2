import { Router } from 'express';
import {
  getRecruiterDashboard,
  createRecruiterJob,
  boostRecruiterJob,
  viewCandidateCv,
} from '../controllers/recruiterController.js';
import { asyncHandler, requireAuth } from '../middleware/auth.js';

const router = Router();

router.get('/dashboard', requireAuth, asyncHandler(getRecruiterDashboard));
router.post('/jobs', requireAuth, asyncHandler(createRecruiterJob));
router.post('/jobs/:id/boost', requireAuth, asyncHandler(boostRecruiterJob));
router.post('/view-cv/:candidateId', requireAuth, asyncHandler(viewCandidateCv));

export default router;
