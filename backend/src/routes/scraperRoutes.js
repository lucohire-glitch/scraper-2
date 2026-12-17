import { Router } from 'express';
import { ScraperController } from '../controllers/scraperController.js';
import { asyncHandler, optionalAuth, requireAdmin } from '../middleware/auth.js';

const router = Router();

// Public routes for candidates on LucoHire website
router.get('/public-jobs', asyncHandler(ScraperController.getPublicJobs));
router.get('/public-jobs-collection/:type/:slug', asyncHandler(ScraperController.getPublicJobCollection));
router.get('/public-jobs/:idOrSlug', asyncHandler(ScraperController.getPublicJobById));
router.post('/public-jobs/:id/insights', optionalAuth, asyncHandler(ScraperController.getPublicJobInsights));
router.get('/suggestions', asyncHandler(ScraperController.getSuggestions));
router.get('/filters', asyncHandler(ScraperController.getDynamicFilters));

// Admin & internal management routes
router.get('/settings', requireAdmin, asyncHandler(ScraperController.getSettings));
router.put('/settings', requireAdmin, asyncHandler(ScraperController.updateSettings));
router.post('/settings/apply-smart-frequency', requireAdmin, asyncHandler(ScraperController.applySmartFrequency));
router.get('/analytics-cards', requireAdmin, asyncHandler(ScraperController.getAnalyticsCards));

router.post('/companies', requireAdmin, asyncHandler(ScraperController.addCompany));
router.post('/companies/quick-scan', requireAdmin, asyncHandler(ScraperController.quickScanSingleCompany));
router.post('/companies/import-csv', requireAdmin, asyncHandler(ScraperController.importCsv));
router.post('/companies/import-csv-file/init', requireAdmin, asyncHandler(ScraperController.initCsvFileUpload));
router.post('/companies/import-csv-file/chunk', requireAdmin, asyncHandler(ScraperController.appendCsvFileChunk));
router.post('/companies/scan-batch', requireAdmin, asyncHandler(ScraperController.scanBatch));
router.get('/companies/search-options', requireAdmin, asyncHandler(ScraperController.searchCompanyOptions));
router.get('/companies', requireAdmin, asyncHandler(ScraperController.getCompanies));
router.get('/companies/:id', requireAdmin, asyncHandler(ScraperController.getCompanyById));
router.put('/companies/:id', requireAdmin, asyncHandler(ScraperController.updateCompany));
router.put('/companies/:id/schedule', requireAdmin, asyncHandler(ScraperController.updateCompanySchedule));
router.post('/companies/:id/scan', requireAdmin, asyncHandler(ScraperController.scanCompany));
router.post('/scan-all', requireAdmin, asyncHandler(ScraperController.scanAll));

// Scan runs & debugging panel
router.get('/scans', requireAdmin, asyncHandler(ScraperController.getScanRuns));
router.get('/scans/:id', requireAdmin, asyncHandler(ScraperController.getScanRunById));
router.post('/scans/:id/retry-pending', requireAdmin, asyncHandler(ScraperController.retryPending));

// Background Queue, Multi-List Smart Queue Controls & Incomplete Retry Engine
router.get('/queue', requireAdmin, asyncHandler(ScraperController.getQueueStatus));
router.post('/queue/batches/:id/pause', requireAdmin, asyncHandler(ScraperController.pauseQueueBatch));
router.post('/queue/batches/:id/resume', requireAdmin, asyncHandler(ScraperController.resumeQueueBatch));
router.post('/queue/batches/:id/stop', requireAdmin, asyncHandler(ScraperController.stopQueueBatch));
router.post('/queue/batches/:id/remove', requireAdmin, asyncHandler(ScraperController.removeQueueBatch));
router.post('/queue/batches/:id/restore', requireAdmin, asyncHandler(ScraperController.restoreQueueBatch));
router.get('/queue/batches/:id/report', requireAdmin, asyncHandler(ScraperController.getQueueBatchReport));
router.post('/queue/process-batch', requireAdmin, asyncHandler(ScraperController.processQueueBatch));
router.post('/queue/retry-incomplete', requireAdmin, asyncHandler(ScraperController.retryIncompleteScans));
router.post('/queue/cancel', requireAdmin, asyncHandler(ScraperController.cancelQueue));

// Daily Scheduled Rescan & Audit Job (Vercel Cron / External Scheduler / Admin)
router.get('/cron/daily', asyncHandler(ScraperController.triggerDailyCron));
router.post('/cron/daily', asyncHandler(ScraperController.triggerDailyCron));

// Watchdog Alerts (30%+ count drop, zero jobs, discrepancies)
router.get('/alerts', requireAdmin, asyncHandler(ScraperController.getAlerts));
router.put('/alerts/:id/resolve', requireAdmin, asyncHandler(ScraperController.resolveAlert));

// Job management
router.get('/jobs', requireAdmin, asyncHandler(ScraperController.getJobs));
router.put('/jobs/:id/publish', requireAdmin, asyncHandler(ScraperController.toggleJobPublish));
router.delete('/jobs/:id', requireAdmin, asyncHandler(ScraperController.deleteJob));
router.post('/send-email', requireAdmin, asyncHandler(ScraperController.sendCompanyEmail));

// SEO indexing status & instant ping
router.get('/seo/status', requireAdmin, asyncHandler(ScraperController.getSeoStatus));
router.post('/seo/ping', requireAdmin, asyncHandler(ScraperController.triggerSeoPing));

export default router;
