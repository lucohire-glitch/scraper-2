# LucoHire SEO Fix — Phase 1 Proof & Technical Handover Document

- **Website:** https://lucohire.com/
- **Prepared By:** Monika (Developer)
- **Submitted To:** Testing Team & Project Owner
- **Verification Date:** 01 Dec 2026 (verified against live production VPS `2.25.163.175`)
- **Live Canonical Active Jobs Count:** 3,22,523

---

## Part C — Master Proof Summary Table (All 14 Phase 1 Points)

| Feature ID / Task Name | Status | Live URL | Screenshot / Recording | Actual Data / Result | Run ID | Known Limitations |
|---|---|---|---|---|---|---|
| **P1-01** — Rich Results Test (3 templates) + Sitemaps + VHEW Job + view-source | Completed (Attach Screenshots) | https://lucohire.com/jobs/vhew-design-vadodara-127319 | [Screenshot Required: Google Rich Results Test x3 + GSC Sitemaps + VHEW view-source] | VHEW HTTP 200, JobPosting + BreadcrumbList valid, baseSalary INR 4L-10L, directApply: false | `P5-20261130111347-BWPN` | Attach final 3 Rich Results screenshots before sending |
| **P1-02** — Title max 60 chars + Larsen & Toubro cut-word fix | Completed | https://lucohire.com/jobs/business-controller-bengaluru-l-t-tech-par-741249 | [Screenshot Required: view-source showing <title> <= 60 chars] | L&T titles: "Business Controller at Larsen & Toubro Realty \| LucoHire" (56c), "Lead Procurement at Larsen & Toubro Realty \| LucoHire" (53c), "VHEW Design at Larsen & Toubro Limited \| LucoHire" (49c); 0 cut words | `LIVE-01DEC` | None |
| **P1-03** — Meta formula + remove "What skills am I missing?" | Completed | https://lucohire.com/jobs/zonal-sr-manager-agm-sales-ahmedabad-gujarat-more-de-see-listing-748926 | [Screenshot Required: view-source of 3 jobs (std, remote, salary)] | Formula verified on Standard, Remote (TELECOMMUTE), Salary (baseSalary). whatSkillsMissing=false across all 3. | `LIVE-01DEC` | None |
| **P1-04** — Sitemap gap reason + 15 min rule + Single DB Truth | Completed | https://lucohire.com/sitemap.xml | [Screenshot Required: Admin SEO Overview + Top Bar + Sitemaps] | Live DB active jobs = 3,22,523. Server regens sitemap boundaries every 10m & processes indexing/sweep every 15m. | `LIVE-01DEC` | GSC re-read in progress (Submitted Dec 1, 2026) |
| **P1-05** — Keep only sitemap.xml index in Search Console | Completed (Awaiting GSC Re-read) | https://lucohire.com/sitemap.xml | [Screenshot Required: GSC Sitemaps showing only /sitemap.xml after re-read] | Only 1 index (/sitemap.xml) submitted on Dec 1, 2026 with 10 clean child sitemaps (2026-12-01). | `GSC-01DEC` | Googlebot Last read date pending refresh |
| **P1-06** — Priority Queue (Newest first) + URL_DELETED log | Completed | https://lucohire.com/admin (SEO Health -> Indexing) | [Screenshot Required: Admin SEO Health Indexing Log showing URL_DELETED SUCCESS] | Pending: 250, Quota-held: 689, Sent/OK: 1056 (URL_UPDATED: 884, URL_DELETED: 172), Failed: 0 | `LIVE-01DEC` | None |
| **P1-07** — Duplicate multi-city: 1 posting = 1 page + multiple jobLocation | Completed | https://lucohire.com/jobs/data-and-ai-engineering-senior-associate-director-da-hyderabad-748885 | [Screenshot Required: view-source JSON-LD showing 2 Place objects] | Single canonical URL with jobLocation array of 2 Places (Hyderabad + Pune) and sameAs https://hsbc.com | `LIVE-01DEC` | None |
| **P1-08** — City/Category <3 = Noindex, Follow; 0-jobs = HTTP 404 | Completed | https://lucohire.com/software-engineer-jobs-in-jaipur & https://lucohire.com/blockchain-jobs-in-agra | [Screenshot Required: DevTools Network 404 + Noindex view-source] | <3 jobs (https://lucohire.com/software-engineer-jobs-in-jaipur): HTTP 200, robots="noindex, follow". 0 jobs (https://lucohire.com/blockchain-jobs-in-agra): HTTP 404, robots="noindex, nofollow", 0 JSON-LD. | `LIVE-01DEC` | None |
| **P1-09** — HTTPS / WWW single 301 hop (curl -I proof) | Completed | https://lucohire.com/ | [Optional: Terminal curl -I screenshot] | http://, http://www., https://www. all 301 -> https://lucohire.com/ in 1 hop; https://lucohire.com/ -> HTTP 200 OK | `LIVE-01DEC` | None |
| **P1-10** — Expired jobs HTTP 410 + similar jobs + 0 JSON-LD | Completed | https://lucohire.com/jobs/link-to-quality-engineer-f-m-x-details-see-listing-737526 | [Screenshot Required: DevTools Network 410 + Expired page UI] | HTTP 410 Gone, robots="noindex, nofollow", 0 JobPosting JSON-LD, similar active jobs rendered. | `LIVE-01DEC` | None |
| **P1-11** — Admin mobile layout responsive fix | Completed | https://lucohire.com/admin | [Screenshot Required: Admin Portal on 375px mobile viewport] | Responsive CSS media queries at 1240px, 1080px, 900px, 640px, 370px + horizontal table scroll & sidebar collapse. | `LIVE-01DEC` | None |
| **P1-12** — Label "Pages with impressions" (GSC UI clarity) | Completed | https://lucohire.com/admin (SEO Health -> Overview) | [Screenshot Required: Admin SEO Health GSC KPI card] | Verified in AdminSeoHealthView.tsx lines 465-468 & 875: "Pages with impressions" / "Pages with Impressions (28d)". | `LIVE-01DEC` | None |
| **P1-13** — PageSpeed Weekly Auto-Check ON + CLS/Score | Completed | https://lucohire.com/admin (Growth OS -> Phase 5) | [Screenshot Required: Phase 5 Weekly Health GREEN report] | Overall: GREEN, PageSpeed Avg: 99/100, Broken Links: 0/60, Cron: 0 3 * * 0 | `P5-20261130111347-BWPN` | None |
| **P1-14** — Technical Handover (Crons, Credentials, Repo/Server, Restart, Alerts) | Completed | VPS 2.25.163.175 (/var/www/lucohire_glitch) | N/A (Runbook included below) | 10 active node-cron/interval jobs, PM2 process lucohire-glitch-backend, seo_cron_alerts + SMTP/Admin email alerts. | `HANDOVER-01DEC` | Passwords/keys omitted intentionally for security |

---

## Detailed Proof — Points 1 to 13

### Point 1: Rich Results Test (3 Templates) + Sitemaps Page + VHEW Job + View-Source
- **VHEW Live Job URL:** https://lucohire.com/jobs/vhew-design-vadodara-127319
  - **HTTP Status:** `200 OK`
  - **Decoded `<title>`:** `VHEW Design at Larsen & Toubro Limited | LucoHire` (49 chars)
  - **Meta Description:** `VHEW Design at Larsen & Toubro Limited in Vadodara - ₹4–10 LPA. Apply now. Check skills. | LucoHire`
  - **Canonical:** `https://lucohire.com/jobs/vhew-design-vadodara-127319`
  - **JSON-LD Blocks Detected:** `BreadcrumbList`, `JobPosting` (`directApply: false`, `validThrough: 2026-12-30T23:59:00+05:30`, `baseSalary: INR 400000-1000000 YEAR`)
- **3 Job Templates for Google Rich Results Test:**
  1. **Standard Job (On-site):** https://lucohire.com/jobs/zonal-sr-manager-agm-sales-ahmedabad-gujarat-more-de-see-listing-748926
  2. **Remote Job (`TELECOMMUTE`):** https://lucohire.com/jobs/sales-enablement-manager-digital-pathology-gbr-remote-748806
  3. **Salary Job (`baseSalary`):** https://lucohire.com/jobs/lead-editor-healthcare-dive-portland-748909
- **Live Sitemap Index:** https://lucohire.com/sitemap.xml (10 clean sitemaps dated `2026-12-01`)
- **[Screenshot Required]:** Attach screenshots of: (a) Rich Results Test PASS for all 3 templates, (b) GSC Sitemaps page, (c) VHEW job page + `view-source:` showing JSON-LD.

### Point 2: Title Max 60 Chars + `Larsen & Toubr` Cut-Word Fix
- **Fix Applied:** Word-boundary truncation before `| LucoHire` (`<= 60` visible characters) in `backend/src/controllers/seoController.js` and `src/utils/seo.ts`; zero mid-word cuts like `Larsen & Toubr`.
- **Live Production Verification:**
  - https://lucohire.com/jobs/business-controller-bengaluru-l-t-tech-par-741249 → `Business Controller at Larsen & Toubro Realty | LucoHire` (**56 chars**, `hasLarsenCut: false`)
  - https://lucohire.com/jobs/lead-procurement-capital-imports-bengaluru-l-t-tech-par-741248 → `Lead Procurement at Larsen & Toubro Realty | LucoHire` (**53 chars**, `hasLarsenCut: false`)
  - https://lucohire.com/jobs/vhew-design-vadodara-127319 → `VHEW Design at Larsen & Toubro Limited | LucoHire` (**49 chars**, `hasLarsenCut: false`)
- **[Screenshot Required]:** `view-source:` of `https://lucohire.com/jobs/business-controller-bengaluru-l-t-tech-par-741249` highlighting the `<title>` tag.

### Point 3: Meta Description Formula + Remove "What skills am I missing?"
- **Formula Enforced:** `[Job Title] at [Company] in [City] - [Salary if available]. Apply now. Check skills. | LucoHire`
- **Live Verification Across 3 Job Archetypes:**
  1. **Standard:** `Zonal/ Sr. Manager/ AGM - Sales - Ahmedabad Gujarat at Duke Pipes in Ahmedabad Gujarat. Apply now. Check skills. | LucoHire` (`What skills am I missing?` present: **false**, `directApply: false`, `validThrough: 2026-12-31T23:59:00+05:30`)
  2. **Remote (`TELECOMMUTE`):** `Sales Enablement Manager, Digital Pathology at Leica Biosystems in Gbr. Apply now. Check skills. | LucoHire` (`jobLocationType: TELECOMMUTE`, `What skills am I missing?` present: **false**, `directApply: false`)
  3. **Salary (`baseSalary`):** `Lead Editor, Healthcare Dive at Taylor & Francis Group in Portland - ₹79.8–101 LPA. Apply now. Check skills. | LucoHire` (`baseSalary: USD 95000-120000`, `What skills am I missing?` present: **false**)
- **On-page UI:** Replaced heading in `src/components/JobDetailPage.tsx` with `Key skills checked for {job.title}`.
- **[Screenshot Required]:** `view-source:` screenshots of these 3 live job pages.

### Point 4: Sitemap Gap Reason + 15-Minute Indexing Rule + Single Source of Truth
- **Root Cause & Fix:** Previously Top Bar, Admin Overview, Phase 3 Audit, and Sitemaps used mismatched filters / stale duplicate counts. Now all 4 pull from one canonical DB definition (`status = 'ACTIVE' AND is_published = true AND non-expired AND SITEMAP_JOB_WHERE` with `DISTINCT ON (apply_url)` and global cross-shard deduplication). Live canonical count: **3,22,523**.
- **15-Minute Rule (`backend/src/server.js`):**
  - Every **10 minutes**: `invalidateSitemapCache()` + `refreshSitemapBoundaries(true)` regenerates sitemap shard boundaries so newly scraped jobs appear in `sitemap-jobs-*.xml` within <= 10–15 min.
  - Every **15 minutes**: `processIndexingQueue(50)` + `enqueueRecentNewJobsForIndexing(150)` + `enqueueRecentExpiredJobsForIndexing(100)` + `runExpiredJobsSweep()` + `refreshSdSummary()`.
- **[Screenshot Required]:** Top Bar + Admin SEO Overview + Sitemap count matching identically.

### Point 5: Keep Only `sitemap.xml` Index in Search Console
- **Live Index:** https://lucohire.com/sitemap.xml contains 10 clean child sitemaps (`sitemap-static.xml`, `sitemap-cities.xml`, `sitemap-guides.xml`, `sitemap-jobs-1.xml` .. `sitemap-jobs-7.xml`), all dated `2026-12-01`.
- **GSC Action Taken:** Re-submitted `https://lucohire.com/sitemap.xml` on **Dec 1, 2026** (single index entry in GSC; awaiting Googlebot `Last read` update).
- **[Screenshot Required]:** GSC Sitemaps page once `Last read` updates to Dec 1, 2026+.

### Point 6: Priority Queue (Newest First) + `URL_DELETED` Log
- **Queue Priority Rule (`backend/src/services/seoHealthService.js` line 930):**
  - `ORDER BY priority ASC, job_id DESC NULLS LAST, id DESC` — newly added/high-priority jobs (`URL_UPDATED`) are dispatched newest-first alongside expired deletions (`URL_DELETED`).
- **Live Queue & Log Totals (01 Dec 2026):**
  - Pending: **250** | Quota-Held (`QUEUED_QUOTA`): **689** | Succeeded: **1056** (`URL_UPDATED`: **884**, `URL_DELETED`: **172**) | Failed: **0**
- **Recent Live `URL_DELETED` Success Logs:**

| Log ID | Provider | Action | HTTP | URL | Timestamp (UTC) |
|---|---|---|---|---|---|
| 3011 | indexnow | `URL_DELETED` | 200 (OK) | https://lucohire.com/jobs/lead-administrator-l1-bengaluru-495706 (+10 URLs, total 11) | 2026-12-01T05:20:54.874Z |
| 3007 | indexnow | `URL_DELETED` | 200 (OK) | https://lucohire.com/jobs/administrator-l3-chennai-516528 (+49 URLs, total 50) | 2026-12-01T04:42:17.120Z |
| 2999 | indexnow | `URL_DELETED` | 200 (OK) | https://lucohire.com/jobs/lead-administrator-l1-noida-516614 (+11 URLs, total 12) | 2026-12-01T03:57:16.924Z |

- **[Screenshot Required]:** Admin Portal → SEO Health → Indexing Queue / Log tab showing `URL_DELETED` `HTTP 200 OK`.

### Point 7: Duplicate Multi-City Posting — One Page + Multiple `jobLocation`
- **Rule (`backend/src/controllers/seoController.js` lines 762–784):** One job posting generates a single canonical URL and emits `jobLocation` as an array of `Place` objects for multi-city roles instead of duplicating separate thin URLs.
- **Live Verified Multi-City Job:** https://lucohire.com/jobs/data-and-ai-engineering-senior-associate-director-da-hyderabad-748885
  - **Locations Parsed:** `[{"@type":"Place","address":{"@type":"PostalAddress","streetAddress":"Hyderabad, Telangana, India","addressLocality":"Hyderabad","addressCountry":"IN","addressRegion":"Telangana","postalCode":"500001"}},{"@type":"Place","address":{"@type":"PostalAddress","streetAddress":"Pune, Maharashtra, India","addressLocality":"Pune","addressCountry":"IN","addressRegion":"Maharashtra","postalCode":"411001"}}]`
- **[Screenshot Required]:** `view-source:` of `https://lucohire.com/jobs/data-and-ai-engineering-senior-associate-director-da-hyderabad-748885` showing the `"jobLocation": [ ... ]` array.

### Point 8: City/Category `< 3` Jobs = `noindex, follow` vs `0` Jobs = HTTP `404`
- **Real Entity with 1–2 Active Jobs (HTTP `200` + `noindex, follow`):**
  - https://lucohire.com/software-engineer-jobs-in-jaipur → **HTTP `200`**, `<meta name="robots" content="noindex, follow">`, `ItemList` schema present.
  - https://lucohire.com/jobs-in-dhanbad → **HTTP `200`**, `<meta name="robots" content="noindex, follow">`.
- **0 Active Jobs / Non-Existent Entity (HTTP `404` + `noindex, nofollow` + Zero JSON-LD):**
  - https://lucohire.com/company-nonexistent-test-xyz-jobs → **HTTP `404`**, `robots="noindex, nofollow"`, **0 `JobPosting`/`ItemList` JSON-LD**.
  - https://lucohire.com/blockchain-jobs-in-agra → **HTTP `404`**, `robots="noindex, nofollow"`, **0 `JobPosting`/`ItemList` JSON-LD**.
- **[Screenshot Required]:** DevTools Network tab showing `404` on `/blockchain-jobs-in-agra` + `view-source:` on `/software-engineer-jobs-in-jaipur` showing `noindex, follow`.

### Point 9: HTTPS / WWW Single-Hop 301 Redirect (`curl -I` Proof)
```text
$ curl -I http://lucohire.com/
HTTP/1.1 301 Moved Permanently
Location: https://lucohire.com/

$ curl -I http://www.lucohire.com/
HTTP/1.1 301 Moved Permanently
Location: https://lucohire.com/

$ curl -I https://www.lucohire.com/
HTTP/1.1 301 Moved Permanently
location: https://lucohire.com/

$ curl -I https://lucohire.com/
HTTP/1.1 200 OK
```

### Point 10: Expired Jobs — HTTP `410 Gone` + Similar Jobs + No JSON-LD
- **Live Verified URL:** https://lucohire.com/jobs/link-to-quality-engineer-f-m-x-details-see-listing-737526
- **HTTP Status:** `410 Gone`
- **Robots Tag:** `noindex, nofollow`
- **`JobPosting` JSON-LD Count:** `0` (`ldTypes: [null]`)
- **Similar Active Jobs Section Rendered:** `true`
- **[Screenshot Required]:** DevTools Network tab showing `410` status on this URL + rendered Similar Jobs UI.

### Point 11: Admin Mobile Layout Fix
- **Files Updated:** `src/components/AdminPortal.css` (`@media (max-width: 900px)` lines 1929–2150+), `src/components/AdminGrowthOsView.css` (breakpoints at `1240px`, `1080px`, `900px`, `640px`, `370px`), `src/index.css` (`@media (min-width: 768px)`).
- **Behavior:** Sidebar collapses on mobile, horizontal overflow prevented (`overflow-x: hidden` on layout container, `overflow-x: auto` scoped strictly to wide data tables), KPI cards and toolbars wrap cleanly.
- **[Screenshot Required]:** Chrome DevTools Mobile View (e.g., iPhone SE / 375px) on `https://lucohire.com/admin`.

### Point 12: Label Update — "Pages with impressions"
- **File:** `src/components/AdminSeoHealthView.tsx` (lines 465–468 and line 875).
- **Verified Label:** Shows `Pages with impressions` / `Pages with Impressions (28d)` accurately reflecting GSC Search Analytics coverage rather than ambiguous page totals.
- **[Screenshot Required]:** Admin Portal → SEO Health Overview card showing `Pages with impressions`.

### Point 13: PageSpeed Weekly Auto-Check ON
- **Schedule (`backend/src/server.js`):**
  - `cron.schedule('0 3 * * 0', ...)` (Every Sunday 03:00 UTC via `node-cron` inside PM2 `lucohire-glitch-backend`) + 7-day `setInterval` backup audit.
- **Latest Run (`P5-20261130111347-BWPN`, Completed `2026-11-30T11:17:21.632Z`):**
  - Overall Status: **GREEN** | PageSpeed Avg: **99/100** | Broken Links: **0/60** | Sitemaps: **10/10 Valid** | Schema Errors: **0**

| Archetype | URL | Mobile Score | SEO Score | LCP | CLS | Status |
|---|---|---|---|---|---|---|
| Home Page | https://lucohire.com/ | 100/100 | 100/100 | 0.8 s | 0 | GREEN |
| City / Category Page | https://lucohire.com/jobs-in-bangalore | 99/100 | 100/100 | 2.0 s | 0 | GREEN |
| Active Job Detail | https://lucohire.com/jobs/primary-care-portfolio-brand-manager-10-month-second-2-locations-737522 | 99/100 | 100/100 | 2.0 s | 0 | GREEN |
| Content Guide (Phase 4) | https://lucohire.com/resume-examples/software-engineer | 99/100 | 100/100 | 2.0 s | 0.028 | GREEN |

- **[Screenshot Required]:** Admin Portal → Growth OS → Phase 5 tab showing `WEEKLY HEALTH: GREEN` & scores.

---

## Point 14: Technical Handover Document (Production Operations Runbook)

### 14.1 Active Cron & Scheduled Background Jobs (`backend/src/server.js`)

| Job Name | Schedule / Interval | Type | Implementation File & Purpose |
|---|---|---|---|
| **Scraper Queue Drain Worker** | Every **20 seconds** | `setInterval` | `backend/src/server.js` — Recovers stuck locks & drains queued company scans |
| **Smart-Frequency Tier Classification** | Startup + Every **6 hours** | `setInterval` | `backend/src/server.js` — Assigns DAILY / WEEKLY / MONTHLY tiers |
| **Smart-Frequency Auto-Sync Enqueue** | Every **10 minutes** | `setInterval` | `backend/src/server.js` — Enqueues due company career scrapes |
| **Subscription Auto-Renewal Worker** | Every **10 minutes** | `setInterval` | `backend/src/server.js` — Processes due Razorpay/plan renewals |
| **Sitemap Boundary Regeneration** | Every **10 minutes** | `setInterval` | `backend/src/server.js` — Invalidates cache & refreshes job shard IDs |
| **Indexing Queue + Expired Sweep + SD** | Every **15 minutes** | `setInterval` | `backend/src/server.js` — Google Indexing API / IndexNow batching + 410 sweep |
| **Programmatic Landing Page Recalc** | Every **1 hour** | `setInterval` | `backend/src/server.js` — Uncapped DB recalc of City/Category/Company counts |
| **Google Search Console Daily Sync** | Every **24 hours** | `setInterval` | `backend/src/server.js` — Syncs GSC queries, clicks & impressions |
| **Growth OS Phase 2 Keyword Sync** | Startup + Every **24 hours** | `setInterval` | `backend/src/server.js` — Updates `seo_keywords` from GSC, Search Box & DB |
| **Phase 5 Weekly Technical Health** | **Sundays 03:00 UTC** (`0 3 * * 0`) + 7d backup | `node-cron` + `setInterval` | `backend/src/server.js` — PageSpeed API, Cheerio links, Sitemap & Schema check |
| **Phase 7 Weekly Distribution Drafts** | **Mondays 04:00 UTC** (`0 4 * * 1`) | `node-cron` | `backend/src/server.js` — Generates 5 weekly drafts (Manual approval only) |
| **Phase 8 Razorpay Revenue Sync** | **Every 6 hours** (`0 */6 * * *`) | `node-cron` | `backend/src/server.js` — Syncs Razorpay orders & excludes test payments |

### 14.2 Credentials File Locations (Values Omitted for Security)
- **Primary Environment Variables File (VPS):** `/var/www/lucohire_glitch/backend/.env` *(excluded from git & deploy tarballs)*
- **Google Service Account JSON (Indexing & GSC):** `/var/www/lucohire_glitch/backend/google-service-account.json` *(referenced by `GOOGLE_INDEXING_KEY_PATH` in `.env`)*
- **Configured Environment Key Names on VPS (23 keys):**
  `NODE_ENV`, `CORS_ORIGIN`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `CLOUDINARY_UPLOAD_FOLDER`, `GEMINI_API_KEY`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `RESEND_API_KEY`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM`, `PORT`, `DATABASE_URL`, `GOOGLE_INDEXING_KEY_PATH`, `PAGESPEED_API_KEY`

### 14.3 Repository, Server Access & Architecture
- **Git Repository:** `https://github.com/lucohire-glitch/lucohire.git` (branch: `main`)
- **Production VPS Host:** Hostinger VPS `2.25.163.175` (SSH Port `22`, root user; credentials stored securely with Project Owner / `deploy_to_vps.cjs`)
- **Application Directory on VPS:** `/var/www/lucohire_glitch` (Backend: `/var/www/lucohire_glitch/backend`, Built Frontend: `/var/www/lucohire_glitch/dist`)
- **Process Manager:** PM2 (`lucohire-glitch-backend` running Express on internal port `5050`)
- **Web Server / Reverse Proxy & SSL:** Nginx proxying `https://lucohire.com` to `127.0.0.1:5050` (single-hop HTTP/WWW -> HTTPS non-www 301)
- **Database:** Local PostgreSQL instance on VPS (`127.0.0.1:5432`, configured via `DATABASE_URL`)

### 14.4 Restart, Deployment & Health Verification Commands
```bash
# 1. Deploy latest frontend + backend from local workspace to VPS:
node deploy_to_vps.cjs

# 2. Check PM2 status & live logs on VPS:
ssh root@2.25.163.175 "pm2 status && pm2 logs lucohire-glitch-backend --lines 50 --nostream"

# 3. Restart backend process cleanly (loading .env):
ssh root@2.25.163.175 "pm2 restart lucohire-glitch-backend --update-env && nginx -t && systemctl reload nginx"

# 4. Verify live health & canonical job count API:
curl -s https://lucohire.com/api/health
curl -s https://lucohire.com/api/live-stats
```

### 14.5 Failure Alerts & Manual Re-Run Triggers
- **Automatic Failure Handler (`notifyCronFailure` in `backend/src/server.js` lines 281–330):**
  1. Logs failure details into PostgreSQL table `seo_cron_alerts` (`job_name`, `error_message`, `notified_email`, `email_sent`, `created_at`).
  2. Sends immediate alert email via configured SMTP/Resend to `ADMIN_ALERT_EMAIL` / `SMTP_USER` / primary `admins` email with exact UTC timestamp, error message, VPS PM2 restart command, and API re-run endpoints.
- **Manual Re-Run Endpoints (via Admin Portal → Growth OS UI or authenticated `POST`):**
  - Phase 5 Weekly Health: `POST /api/growth-os/weekly-health/run`
  - Phase 7 Distribution Drafts: `POST /api/growth-os/distribution/generate`
  - Phase 8 Razorpay Revenue Sync: `POST /api/growth-os/revenue/sync-razorpay`
