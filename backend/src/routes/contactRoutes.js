import { Router } from 'express';
import { getContactInfo, submitContactMessage } from '../controllers/contactController.js';
import { asyncHandler } from '../middleware/auth.js';

const router = Router();

router.get('/info', asyncHandler(getContactInfo));
router.post('/', asyncHandler(submitContactMessage));

export default router;
