import { Router } from 'express';
import { listPages, getPage } from '../controllers/pageController.js';
import { asyncHandler } from '../middleware/auth.js';

const router = Router();

// Public: website reads the admin-managed footer pages from here
router.get('/', asyncHandler(listPages));
router.get('/:slug', asyncHandler(getPage));

export default router;
