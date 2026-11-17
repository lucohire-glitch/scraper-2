import { Router } from 'express';
import { ScraperController } from '../controllers/scraperController.js';
import { asyncHandler, requireAdmin } from '../middleware/auth.js';

const router = Router();

// Public routes for candidates on LucoHire website
router.get('/public-jobs', asyncHandler(ScraperController.getPublicJobs));
router.get('/suggestions', asyncHandler(ScraperController.getSuggestions));
router.get('/filters', asyncHandler(ScraperController.getDynamicFilters));

// Admin & internal management routes
router.post('/companies', requireAdmin, asyncHandler(ScraperController.addCompany));
router.post('/companies/import-csv', requireAdmin, asyncHandler(ScraperController.importCsv));
router.get('/companies', requireAdmin, asyncHandler(ScraperController.getCompanies));
router.get('/companies/:id', requireAdmin, asyncHandler(ScraperController.getCompanyById));
router.put('/companies/:id', requireAdmin, asyncHandler(ScraperController.updateCompany));
router.post('/companies/:id/scan', requireAdmin, asyncHandler(ScraperController.scanCompany));
router.post('/scan-all', requireAdmin, asyncHandler(ScraperController.scanAll));

// Scan runs & debugging panel
router.get('/scans', requireAdmin, asyncHandler(ScraperController.getScanRuns));
router.get('/scans/:id', requireAdmin, asyncHandler(ScraperController.getScanRunById));
router.post('/scans/:id/retry-pending', requireAdmin, asyncHandler(ScraperController.retryPending));

// Background Queue & Incomplete Retry Engine
router.get('/queue', requireAdmin, asyncHandler(ScraperController.getQueueStatus));
router.post('/queue/process-batch', requireAdmin, asyncHandler(ScraperController.processQueueBatch));
router.post('/queue/retry-incomplete', requireAdmin, asyncHandler(ScraperController.retryIncompleteScans));

// Daily Scheduled Rescan & Audit Job (Vercel Cron / External Scheduler / Admin)
router.get('/cron/daily', asyncHandler(ScraperController.triggerDailyCron));
router.post('/cron/daily', asyncHandler(ScraperController.triggerDailyCron));

// Watchdog Alerts (30%+ count drop, zero jobs, discrepancies)
router.get('/alerts', requireAdmin, asyncHandler(ScraperController.getAlerts));
router.put('/alerts/:id/resolve', requireAdmin, asyncHandler(ScraperController.resolveAlert));

// Job management
router.get('/jobs', requireAdmin, asyncHandler(ScraperController.getJobs));
router.put('/jobs/:id/publish', requireAdmin, asyncHandler(ScraperController.toggleJobPublish));

export default router;
