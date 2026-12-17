import { Router } from 'express';
import { asyncHandler, optionalAuth } from '../middleware/auth.js';
import {
  extractAttributionFromRequest,
  normalizeLandingPath,
  recordFunnelEvent,
} from '../services/revenueAttributionService.js';
import {
  robotsTxt,
  sitemapXml,
  sitemapStaticXml,
  sitemapCollectionsXml,
  sitemapCitiesXml,
  sitemapPriorityXml,
  sitemapJobsShardXml,
  renderJobsListPage,
  renderJobCollectionPage,
  renderCleanSeoLandingPage,
  renderJobDetailPage,
  renderResumeCheckPage,
  sitemapGuidesXml,
  apiListContentHub,
  apiGetContentGuide,
  renderContentHubPage,
  renderContentDetailPage,
} from '../controllers/seoController.js';

const router = Router();

router.get('/robots.txt', robotsTxt);
router.get('/sitemap.xml', asyncHandler(sitemapXml));
router.get('/sitemap-static.xml', sitemapStaticXml);
router.get('/sitemap-collections.xml', asyncHandler(sitemapCollectionsXml));
router.get('/sitemap-cities.xml', asyncHandler(sitemapCitiesXml));
router.get('/sitemap-priority.xml', asyncHandler(sitemapPriorityXml));
router.get('/sitemap-guides.xml', asyncHandler(sitemapGuidesXml));
router.get('/sitemap-jobs-:shard.xml', asyncHandler(sitemapJobsShardXml));
router.get('/api/content-pages/:type', asyncHandler(apiListContentHub));
router.get('/api/content-pages/:type/:slug', asyncHandler(apiGetContentGuide));
router.post(
  '/api/funnel/track',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const { landingPage, visitorId } = extractAttributionFromRequest(req);
    const stage = String(req.body?.stage || 'VISITOR').toUpperCase();
    const currentPage = normalizeLandingPath(req.body?.currentPage || landingPage);
    const result = await recordFunnelEvent({
      visitorId,
      landingPage,
      currentPage,
      stage,
      userId: req.user?.id || null,
      userEmail: req.user?.email || '',
      userRole: req.user?.role || '',
      planName: req.body?.planName || '',
      referrer: req.body?.referrer || req.headers.referer || '',
      utmSource: req.body?.utmSource || '',
      utmMedium: req.body?.utmMedium || '',
      utmCampaign: req.body?.utmCampaign || '',
      meta: req.body?.meta || {},
    });
    return res.json(result);
  })
);
router.get('/jobs', asyncHandler(renderJobsListPage));
router.get('/jobs/company/:slug', asyncHandler(renderJobCollectionPage('company')));
router.get('/jobs/city/:slug', asyncHandler(renderJobCollectionPage('city')));
router.get('/jobs/role/:slug', asyncHandler(renderJobCollectionPage('role')));
router.get('/jobs/:id', asyncHandler(renderJobDetailPage));
router.get('/resume-check', renderResumeCheckPage);

// Phase 4: Original Content Guides (Hub + Detail SSR)
router.get('/resume-examples', asyncHandler(renderContentHubPage('resume_example')));
router.get('/resume-examples/:slug', asyncHandler(renderContentDetailPage('resume_example')));
router.get('/interview-questions', asyncHandler(renderContentHubPage('interview_questions')));
router.get('/interview-questions/:slug', asyncHandler(renderContentDetailPage('interview_questions')));
router.get('/salary-guide', asyncHandler(renderContentHubPage('salary_guide')));
router.get('/salary-guide/:slug', asyncHandler(renderContentDetailPage('salary_guide')));
router.get('/career-guide', asyncHandler(renderContentHubPage('career_guide')));
router.get('/career-guide/:slug', asyncHandler(renderContentDetailPage('career_guide')));

// Section 3 clean SEO landing page URLs (/jobs-in-{city}, /{category}-jobs-in-{city}, /company-{company}-jobs, /{category}-jobs)
router.get(/^\/jobs-in-([a-z0-9-]+)\/?$/i, (req, res, next) => {
  req.params.city = req.params[0];
  return asyncHandler(renderCleanSeoLandingPage('city'))(req, res, next);
});
router.get(/^\/([a-z0-9-]+)-jobs-in-([a-z0-9-]+)\/?$/i, (req, res, next) => {
  req.params.category = req.params[0];
  req.params.city = req.params[1];
  return asyncHandler(renderCleanSeoLandingPage('category_city'))(req, res, next);
});
router.get(/^\/company-([a-z0-9-]+)-jobs\/?$/i, (req, res, next) => {
  req.params.company = req.params[0];
  return asyncHandler(renderCleanSeoLandingPage('company'))(req, res, next);
});
router.get(/^\/([a-z0-9-]+)-jobs\/?$/i, (req, res, next) => {
  req.params.category = req.params[0];
  return asyncHandler(renderCleanSeoLandingPage('category'))(req, res, next);
});

export default router;
