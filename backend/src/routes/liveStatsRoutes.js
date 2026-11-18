import { Router } from 'express';
import {
  getLiveStats,
  recordVisitorHeartbeat,
  getAdminLiveStatsSettings,
  updateAdminLiveStatsSettings,
} from '../controllers/liveStatsController.js';
import { asyncHandler, requireAdmin } from '../middleware/auth.js';

const router = Router();

// Public endpoints for website top bar & visitor tracking
router.get('/', asyncHandler(getLiveStats));
router.post('/heartbeat', asyncHandler(recordVisitorHeartbeat));

// Admin management endpoints
router.get('/admin/settings', requireAdmin, asyncHandler(getAdminLiveStatsSettings));
router.put('/admin/settings', requireAdmin, asyncHandler(updateAdminLiveStatsSettings));

export default router;
