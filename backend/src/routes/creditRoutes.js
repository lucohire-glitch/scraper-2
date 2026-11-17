import { Router } from 'express';
import { getUserCreditBalance, consumeCredit, adminAdjustUserCredits } from '../controllers/creditController.js';
import { optionalAuth, requireAuth } from '../middleware/auth.js';

const router = Router();

// Public / User Credit Balance check
router.get('/balance', optionalAuth, getUserCreditBalance);

// Consume 1 use/credit
router.post('/consume', optionalAuth, consumeCredit);

// Admin adjust credits
router.post('/admin/adjust', requireAuth, adminAdjustUserCredits);

export default router;
