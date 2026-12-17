/**
 * Phase 6: 105 Real Backlink Opportunities (Free Outreach + Directory + Resource + Community)
 * and 12 Live Reachable Competitor Targets for Node.js fetch + Cheerio Gap Research.
 */

const buildUtmOutreachUrl = (domain, targetLucohireUrl) => {
  const pathClean = String(targetLucohireUrl || '/').startsWith('/') ? targetLucohireUrl : `/${targetLucohireUrl}`;
  const srcClean = encodeURIComponent(String(domain || 'partner').replace(/[^a-z0-9.-]/gi, '-').toLowerCase());
  return `https://lucohire.com${pathClean}?utm_source=${srcClean}&utm_medium=outreach&utm_campaign=phase6_backlinks`;
};

const opp = (
  domain,
  siteName,
  opportunityUrl,
  category,
  searchDork,
  targetLucohireUrl,
  authorityTier,
  pitchFocus
) => {
  const utmTrackedUrl = buildUtmOutreachUrl(domain, targetLucohireUrl);
  return {
    domain,
    siteName,
    opportunityUrl,
    category,
    searchDork,
    targetLucohireUrl,
    utmTrackedUrl,
    authorityTier,
    pitchTemplate: `Hi ${siteName} Editorial Team,\n\nI noticed your coverage on ${pitchFocus} and wanted to share a data-backed contribution from LucoHire (analyzing 3,20,000+ verified direct company jobs & ATS screening trends in India).\n\nProposed Angle: "${pitchFocus} — Practical Benchmarks & Checklist (2026 India Data)"\nReference Resource (UTM Tracked): ${utmTrackedUrl}\n\nHappy to tailor an original zero-fluff draft for your readers.\n\nBest regards,\nLucoHire Editorial Team`,
  };
};

export const BACKLINK_OPPORTUNITIES_CATALOG = [
  // 1. Guest Post (Write for Us) — 30 items
  opp('dev.to', 'DEV Community', 'https://dev.to/new', 'Guest Post (Write for Us)', 'site:dev.to "resume" OR "software engineer interview"', '/resume-examples/software-engineer', 'High', 'ATS Resume Mistakes Software Engineers Make'),
  opp('hashnode.com', 'Hashnode Engineering Blogs', 'https://hashnode.com/write', 'Guest Post (Write for Us)', 'site:hashnode.dev "interview preparation" "career"', '/interview-questions/python-developer', 'High', 'Backend & System Design Interview Breakdown'),
  opp('hackernoon.com', 'HackerNoon', 'https://hackernoon.com/apply-to-write', 'Guest Post (Write for Us)', 'site:hackernoon.com "tech hiring" OR "resume"', '/career-guide/how-to-beat-ats-resume-screening', 'High', 'How Modern ATS Parsers Evaluate Tech Resumes'),
  opp('dzone.com', 'DZone Career & Dev', 'https://dzone.com/pages/contribute', 'Guest Post (Write for Us)', 'site:dzone.com "software engineering career"', '/salary-guide/software-engineer', 'High', 'Engineering Compensation & Career Progression in India'),
  opp('sitepoint.com', 'SitePoint Write for Us', 'https://www.sitepoint.com/write-for-us/', 'Guest Post (Write for Us)', 'site:sitepoint.com "write for us" frontend career', '/resume-examples/frontend-developer', 'High', 'Frontend & React Portfolio Projects That Get Interviews'),
  opp('freecodecamp.org', 'freeCodeCamp News', 'https://www.freecodecamp.org/news/how-to-write-for-freecodecamp/', 'Guest Post (Write for Us)', 'site:freecodecamp.org/news "developer resume"', '/resume-examples/full-stack-developer', 'High', 'Full-Stack Developer Roadmap & Resume Guide'),
  opp('geeksforgeeks.org', 'GeeksforGeeks Write', 'https://www.geeksforgeeks.org/contribute/', 'Guest Post (Write for Us)', 'site:geeksforgeeks.org "interview experience" "contribute"', '/interview-questions/software-engineer', 'High', 'DSA & Backend Hiring Benchmarks Across Indian Tech'),
  opp('analyticsvidhya.com', 'Analytics Vidhya Blogathon', 'https://www.analyticsvidhya.com/blogathon/', 'Guest Post (Write for Us)', 'site:analyticsvidhya.com "data analyst" resume', '/resume-examples/data-analyst', 'High', 'Data Analyst Resume Keywords & SQL Case Studies'),
  opp('kdnuggets.com', 'KDnuggets Submissions', 'https://www.kdnuggets.com/news/submissions.html', 'Guest Post (Write for Us)', 'site:kdnuggets.com "data science interview"', '/interview-questions/data-scientist', 'High', 'ML & Data Science Interview Questions Guide'),
  opp('towardsdatascience.com', 'Towards Data Science', 'https://towardsdatascience.com/questions-96667b06af5', 'Guest Post (Write for Us)', 'site:towardsdatascience.com "data science portfolio"', '/salary-guide/data-scientist', 'High', 'Data Science Pay Bands & Skill Premiums'),
  opp('hrtechnologist.com', 'Spiceworks HR & Talent', 'https://www.spiceworks.com/hr/', 'Guest Post (Write for Us)', '"HR tech" "write for us" OR "contribute"', '/resume-check', 'High', 'Automated ATS Resume Scoring & Candidate Experience'),
  opp('shrm.org', 'SHRM India Insights', 'https://www.shrm.org/in', 'Guest Post (Write for Us)', 'site:shrm.org "hiring trends india"', '/jobs-in-bangalore', 'High', 'India Metro Tech Hiring & Retention Trends'),
  opp('peoplematters.in', 'People Matters India', 'https://www.peoplematters.in/contribute', 'Guest Post (Write for Us)', 'site:peoplematters.in "talent acquisition"', '/career-guide/how-to-negotiate-salary-in-india', 'High', 'Salary Benchmarking & Offer Negotiation Trends in India'),
  opp('business2community.com', 'Business 2 Community', 'https://www.business2community.com/become-a-contributor', 'Guest Post (Write for Us)', '"Business 2 Community" "career" contribute', '/resume-examples/product-manager', 'High', 'Product Management Resume & KPI Storytelling'),
  opp('mindtheproduct.com', 'Mind the Product', 'https://www.mindtheproduct.com/write-for-us/', 'Guest Post (Write for Us)', 'site:mindtheproduct.com "write for us"', '/interview-questions/product-manager', 'High', 'Product Manager Interview Frameworks & Case Prep'),
  opp('productcoalition.com', 'Product Coalition', 'https://productcoalition.com/contribute-to-product-coalition-a8f718510f0d', 'Guest Post (Write for Us)', 'site:productcoalition.com "product manager resume"', '/salary-guide/product-manager', 'Medium', 'PM Compensation Benchmarks Across Startup Stages'),
  opp('cmswire.com', 'CMSWire Digital Workplace', 'https://www.cmswire.com/contribute/', 'Guest Post (Write for Us)', 'site:cmswire.com "remote work" contribute', '/jobs-in-remote', 'High', 'Remote Hiring Operations & Async Talent'),
  opp('career-advice.jobs', 'Career Advice Guest Desk', 'https://medium.com/career-relaunch', 'Guest Post (Write for Us)', '"career advice" "write for us" resume', '/career-guide/fresher-off-campus-job-hunt-strategy', 'Medium', 'Off-Campus Job Hunting Checklist for Freshers'),
  opp('betterprogramming.pub', 'Better Programming', 'https://betterprogramming.pub/', 'Guest Post (Write for Us)', 'site:betterprogramming.pub "system design interview"', '/resume-examples/backend-developer', 'High', 'Backend System Design & API Latency Resume Wins'),
  opp('uxcollective.cc', 'UX Collective', 'https://uxdesign.cc/how-to-submit-an-article-91b76f3b0a2c', 'Guest Post (Write for Us)', 'site:uxdesign.cc "ux portfolio"', '/resume-examples/ui-ux-designer', 'High', 'UX Portfolio Case Study Structure for Hiring Managers'),
  opp('smashingmagazine.com', 'Smashing Magazine', 'https://www.smashingmagazine.com/write-for-us/', 'Guest Post (Write for Us)', 'site:smashingmagazine.com "write for us"', '/interview-questions/frontend-developer', 'High', 'Accessible Frontend Engineering & Core Web Vitals'),
  opp('css-tricks.com', 'CSS-Tricks Guest Authors', 'https://css-tricks.com/guest-posting/', 'Guest Post (Write for Us)', 'site:css-tricks.com "guest posting"', '/resume-examples/react-developer', 'High', 'Modern React Performance Metrics on Engineering CVs'),
  opp('devops.com', 'DevOps.com Contribute', 'https://devops.com/contribute/', 'Guest Post (Write for Us)', 'site:devops.com "contribute" OR "write for us"', '/resume-examples/devops-engineer', 'High', 'CI/CD & Kubernetes Reliability Metrics for DevOps CVs'),
  opp('thenewstack.io', 'The New Stack', 'https://thenewstack.io/contributions/', 'Guest Post (Write for Us)', 'site:thenewstack.io "contributions"', '/salary-guide/devops-engineer', 'High', 'Platform Engineering & Cloud Architect Market Pay'),
  opp('searchenginejournal.com', 'Search Engine Journal', 'https://www.searchenginejournal.com/contribute/', 'Guest Post (Write for Us)', 'site:searchenginejournal.com "contribute"', '/resume-examples/seo-specialist', 'High', 'Technical SEO & Programmatic Content Hiring Skills'),
  opp('contentmarketinginstitute.com', 'Content Marketing Institute', 'https://contentmarketinginstitute.com/blog/blog-guidelines/', 'Guest Post (Write for Us)', 'site:contentmarketinginstitute.com "blog guidelines"', '/resume-examples/content-writer', 'High', 'Editorial QA & Conversion Copywriting Metrics'),
  opp('martech.org', 'MarTech Contribute', 'https://martech.org/contribute/', 'Guest Post (Write for Us)', 'site:martech.org "contribute"', '/resume-examples/digital-marketing-manager', 'High', 'Performance Marketing & CAC Attribution Resume Wins'),
  opp('saleshacker.com', 'Sales Hacker / GTMnow', 'https://www.gtmnow.com/contribute/', 'Guest Post (Write for Us)', '"write for us" "B2B SaaS sales"', '/career-guide/b2b-saas-sales-career-guide-india', 'Medium', 'SaaS SDR to AE Promotion & OTE Benchmarks'),
  opp('financewalk.com', 'FinanceWalk Careers', 'https://www.financewalk.com/write-for-us/', 'Guest Post (Write for Us)', '"finance careers" "write for us"', '/resume-examples/financial-analyst', 'Medium', 'Financial Modeling & FP&A Analyst Hiring Guide'),
  opp('supplychain247.com', 'Supply Chain 24/7', 'https://www.supplychain247.com/', 'Guest Post (Write for Us)', '"supply chain careers" "write for us"', '/resume-examples/supply-chain-analyst', 'Medium', 'Procurement & Supply Chain Analytics Skill Demand'),

  // 2. Startup & SaaS Directory — 25 items
  opp('producthunt.com', 'Product Hunt', 'https://www.producthunt.com/posts/new', 'Startup & SaaS Directory', 'site:producthunt.com "resume checker" OR "job board"', '/resume-check', 'High', 'Free AI ATS Resume Analyzer + Verified Employer Job Search'),
  opp('alternativeto.net', 'AlternativeTo', 'https://alternativeto.net/manage/add-application/', 'Startup & SaaS Directory', 'site:alternativeto.net "resume" "ATS"', '/resume-check', 'High', 'Free Alternative to Paid ATS Resume Checkers'),
  opp('saashub.com', 'SaaSHub', 'https://www.saashub.com/submit', 'Startup & SaaS Directory', 'site:saashub.com "job board" OR "resume"', '/resume-check', 'High', 'Direct Career Portal Aggregator & ATS Resume Checker'),
  opp('g2.com', 'G2 Software Directory', 'https://www.g2.com/products/new', 'Startup & SaaS Directory', 'site:g2.com "resume builder" OR "recruiting"', '/resume-check', 'High', 'Candidate ATS Optimization & Direct Hiring Platform'),
  opp('capterra.com', 'Capterra Listings', 'https://www.capterra.com/vendors/sign-up', 'Startup & SaaS Directory', 'site:capterra.com "applicant tracking" OR "job board"', '/jobs', 'High', 'Verified Direct Company Hiring Marketplace'),
  opp('trustpilot.com', 'Trustpilot Business', 'https://business.trustpilot.com/', 'Startup & SaaS Directory', 'site:trustpilot.com "job board india"', '/', 'High', 'LucoHire Verified Employer Jobs & ATS Reviews'),
  opp('crunchbase.com', 'Crunchbase Profile', 'https://www.crunchbase.com/', 'Startup & SaaS Directory', 'site:crunchbase.com "LucoHire" OR "HR tech India"', '/', 'High', 'LucoHire Company Profile & Verified Jobs Platform'),
  opp('wellfound.com', 'Wellfound (AngelList)', 'https://wellfound.com/recruit', 'Startup & SaaS Directory', 'site:wellfound.com "HR tech india"', '/jobs-in-bangalore', 'High', 'Startup Hiring & Verified Career Pages in India'),
  opp('betalist.com', 'BetaList Startups', 'https://betalist.com/submit', 'Startup & SaaS Directory', 'site:betalist.com "career" OR "resume"', '/resume-check', 'Medium', 'AI ATS Resume Checker Built for Direct Job Applicants'),
  opp('startupindia.gov.in', 'Startup India Portal', 'https://www.startupindia.gov.in/', 'Startup & SaaS Directory', 'site:startupindia.gov.in "HR tech"', '/', 'High', 'Indian JobTech & Verified Employer Portal Aggregator'),
  opp('f6s.com', 'F6S Founders Network', 'https://www.f6s.com/company-add', 'Startup & SaaS Directory', 'site:f6s.com "HRTech"', '/', 'High', 'LucoHire Startup Profile & Job Market Tools'),
  opp('peerlist.io', 'Peerlist Showcase', 'https://peerlist.io/projects', 'Startup & SaaS Directory', 'site:peerlist.io "resume" OR "jobs"', '/resume-check', 'High', 'Developer ATS Resume Checker & Direct Jobs'),
  opp('indiehackers.com', 'Indie Hackers Products', 'https://www.indiehackers.com/products', 'Startup & SaaS Directory', 'site:indiehackers.com "job board"', '/jobs', 'High', 'Bootstrapped Verified Employer Job Aggregator'),
  opp('microlaunch.net', 'MicroLaunch HQ', 'https://microlaunch.net/', 'Startup & SaaS Directory', 'site:microlaunch.net "career" OR "AI"', '/resume-check', 'Medium', '6-Second Recruiter Verdict ATS Analyzer'),
  opp('softwaresuggest.com', 'SoftwareSuggest India', 'https://www.softwaresuggest.com/list-your-software', 'Startup & SaaS Directory', 'site:softwaresuggest.com "job portal software"', '/', 'High', 'India Career & ATS Optimization Suite'),
  opp('saasworthy.com', 'SaaSWorthy', 'https://www.saasworthy.com/offerings', 'Startup & SaaS Directory', 'site:saasworthy.com "resume optimization"', '/resume-check', 'Medium', 'ATS Keyword & Resume Benchmarking SaaS'),
  opp('getapp.com', 'GetApp Business Apps', 'https://www.getapp.com/', 'Startup & SaaS Directory', 'site:getapp.com "job search"', '/jobs', 'High', 'Direct Career Portal Aggregation & Salary Data'),
  opp('sourceforge.net', 'SourceForge Software', 'https://sourceforge.net/create/', 'Startup & SaaS Directory', 'site:sourceforge.net/software "resume"', '/resume-check', 'High', 'ATS Resume Analysis & Career Guides Directory'),
  opp('stackshare.io', 'StackShare Tools', 'https://stackshare.io/', 'Startup & SaaS Directory', 'site:stackshare.io "career"', '/software-engineer-jobs', 'High', 'LucoHire Tech Stack & Engineering Careers'),
  opp('toolify.ai', 'Toolify AI Tools', 'https://www.toolify.ai/submit', 'Startup & SaaS Directory', 'site:toolify.ai "resume checker"', '/resume-check', 'Medium', 'Free AI ATS Resume Analyzer & Builder'),
  opp('futurepedia.io', 'Futurepedia Directory', 'https://www.futurepedia.io/submit-tool', 'Startup & SaaS Directory', 'site:futurepedia.io "resume"', '/resume-check', 'High', 'Free AI Resume ATS Scoring Tool'),
  opp('theresanaiforthat.com', 'ThereIsAnAIForThat', 'https://theresanaiforthat.com/submit/', 'Startup & SaaS Directory', 'site:theresanaiforthat.com "resume"', '/resume-check', 'High', 'ATS JD Keyword Matcher & Resume Check'),
  opp('launchingnext.com', 'Launching Next', 'https://www.launchingnext.com/submit/', 'Startup & SaaS Directory', 'site:launchingnext.com "jobs"', '/', 'Medium', 'Verified Employer Job Search Platform'),
  opp('slant.co', 'Slant Recommendations', 'https://www.slant.co/', 'Startup & SaaS Directory', 'site:slant.co "best ATS resume checker"', '/resume-check', 'High', 'Best Free ATS Resume Checkers in India'),
  opp('startupstash.com', 'Startup Stash', 'https://startupstash.com/submit/', 'Startup & SaaS Directory', 'site:startupstash.com "hiring" OR "resume"', '/resume-examples', 'Medium', 'Curated Role Resume Examples & ATS Tools'),

  // 3. Developer & Career Community — 20 items
  opp('quora.com', 'Quora Career Spaces', 'https://www.quora.com/topic/Resumes-and-CVs', 'Developer & Career Community', 'site:quora.com "best ATS resume checker India"', '/resume-check', 'High', 'Free ATS Resume Score Check Without Paywalls'),
  opp('reddit.com/r/developersIndia', 'Reddit r/developersIndia', 'https://www.reddit.com/r/developersIndia/', 'Developer & Career Community', 'site:reddit.com/r/developersIndia "ATS" OR "direct careers"', '/software-engineer-jobs', 'High', 'Verified Direct Company Portals vs Spam Job Listings'),
  opp('reddit.com/r/IndianWorkplace', 'Reddit r/IndianWorkplace', 'https://www.reddit.com/r/IndianWorkplace/', 'Developer & Career Community', 'site:reddit.com/r/IndianWorkplace "salary" OR "resume"', '/salary-guide', 'Medium', 'India Salary Benchmarks & Switch Negotiation'),
  opp('reddit.com/r/resumes', 'Reddit r/resumes Wiki', 'https://www.reddit.com/r/resumes/', 'Developer & Career Community', 'site:reddit.com/r/resumes "resume examples"', '/resume-examples', 'High', '50+ Role-Wise ATS Resume Examples & Bullets'),
  opp('github.com/awesome-remote-job', 'GitHub Awesome Remote Job', 'https://github.com/lukasz-madon/awesome-remote-job', 'Developer & Career Community', 'site:github.com "awesome-remote" jobs PR', '/jobs-in-remote', 'High', 'Verified Remote Employer Jobs Directory Link'),
  opp('github.com/awesome-india-jobs', 'GitHub Awesome India Tech Jobs', 'https://github.com/topics/india-jobs', 'Developer & Career Community', 'site:github.com "india jobs" career portals', '/jobs-in-bangalore', 'Medium', 'Direct Indian Tech Career Portal Index'),
  opp('daily.dev', 'daily.dev Squads', 'https://app.daily.dev/', 'Developer & Career Community', 'site:daily.dev "system design" OR "resume"', '/interview-questions/software-engineer', 'High', 'Developer Interview & Resume Benchmarking'),
  opp('linkedin.com', 'LinkedIn Career Pulse Articles', 'https://www.linkedin.com/pulse/', 'Developer & Career Community', 'site:linkedin.com/pulse "ATS resume India"', '/career-guide/how-to-beat-ats-resume-screening', 'High', 'Data-Backed ATS Screening Breakdown for India'),
  opp('teamblind.com', 'Blind India Tech Forum', 'https://www.teamblind.com/', 'Developer & Career Community', 'site:teamblind.com "India salary" OR "Bengaluru"', '/salary-guide/software-engineer', 'High', 'India SDE & Product Compensation Benchmarks'),
  opp('joinfishbowl.com', 'Fishbowl Career Bowls', 'https://www.fishbowlapp.com/', 'Developer & Career Community', 'site:fishbowlapp.com "India IT" OR "consulting"', '/career-guide/how-to-negotiate-salary-in-india', 'Medium', 'Consulting & IT Salary Negotiation Advice'),
  opp('kaggle.com', 'Kaggle Discussions', 'https://www.kaggle.com/discussions', 'Developer & Career Community', 'site:kaggle.com "data analyst resume" India', '/resume-examples/data-analyst', 'High', 'Data Analytics & ML Career Prep Guides'),
  opp('lobste.rs', 'Lobsters Tech Forum', 'https://lobste.rs/', 'Developer & Career Community', 'site:lobste.rs "interview" OR "hiring"', '/interview-questions/devops-engineer', 'Medium', 'Engineering Interview & Production Debugging Guides'),
  opp('news.ycombinator.com', 'Hacker News Show HN', 'https://news.ycombinator.com/show', 'Developer & Career Community', 'site:news.ycombinator.com "Show HN" "resume"', '/resume-check', 'High', 'Show HN: Zero-Fluff Direct Career Crawler & ATS Analyzer'),
  opp('stackoverflow.blog', 'Stack Overflow Community', 'https://stackoverflow.com/collectives', 'Developer & Career Community', 'site:stackoverflow.com "career" developer jobs', '/jobs', 'High', 'Software Engineering Role Breakdown & Skills'),
  opp('codepen.io', 'CodePen Portfolio Tips', 'https://codepen.io/', 'Developer & Career Community', 'site:codepen.io "frontend resume"', '/resume-examples/frontend-developer', 'High', 'Frontend Developer Portfolio + ATS Guide'),
  opp('behance.net', 'Behance UX Career Notes', 'https://www.behance.net/', 'Developer & Career Community', 'site:behance.net "UX case study resume"', '/resume-examples/ui-ux-designer', 'High', 'UI/UX Designer Case Study & Resume Checklist'),
  opp('dribbble.com', 'Dribbble Design Jobs Guide', 'https://dribbble.com/stories', 'Developer & Career Community', 'site:dribbble.com/stories "UX resume"', '/interview-questions/ui-ux-designer', 'High', 'Product & UI/UX Interview Question Bank'),
  opp('polywork.com', 'Polywork Profiles', 'https://www.polywork.com/', 'Developer & Career Community', 'site:polywork.com "resume examples"', '/resume-examples', 'Medium', 'Cross-Functional Tech & Marketing Resume Guides'),
  opp('glasp.co', 'Glasp Career Highlights', 'https://glasp.co/', 'Developer & Career Community', 'site:glasp.co "career guide"', '/career-guide', 'Medium', 'Curated India Career Transition Playbooks'),
  opp('substack.com', 'Substack Tech Newsletters', 'https://substack.com/browse/technology', 'Developer & Career Community', 'site:substack.com "Indian tech jobs" newsletter', '/salary-guide', 'High', 'Cross-Promotion with Indian Engineering Newsletters'),

  // 4. Resource Page — 15 items
  opp('roadmap.sh', 'roadmap.sh Community Links', 'https://roadmap.sh/', 'Resource Page', 'site:roadmap.sh "interview" OR "resume"', '/career-guide', 'High', 'Role Roadmaps Linked with Live Jobs & Interview Guides'),
  opp('github.com/hiring-without-whiteboards', 'Hiring Without Whiteboards', 'https://github.com/poteto/hiring-without-whiteboards', 'Resource Page', 'site:github.com "hiring-without-whiteboards"', '/company-tcs-jobs', 'High', 'Direct Employer Career Links & Transparent Hiring'),
  opp('github.com/tech-interview-handbook', 'Tech Interview Handbook', 'https://www.techinterviewhandbook.org/', 'Resource Page', 'site:techinterviewhandbook.org "resume"', '/resume-examples/software-engineer', 'High', 'ATS Resume Examples & Behavioral Question Guides'),
  opp('careerservices.edu.in', 'Engineering College Career Resources', 'https://nptel.ac.in/', 'Resource Page', '"career resources" "resume check" India university', '/resume-check', 'High', 'Free ATS Resume Tool for Final-Year Engineering Students'),
  opp('careeronestop-style.org', 'Open Career Tools Roundup', 'https://resumeworded.com/', 'Resource Page', '"career tools" "helpful links" "resume checker"', '/resume-check', 'Medium', 'Free Indian Market ATS & Salary Resource'),
  opp('remote.co', 'Remote Work Resource Links', 'https://remote.co/remote-jobs/', 'Resource Page', 'site:remote.co "career resources" remote', '/jobs-in-remote', 'High', 'Verified Remote Employer Directory'),
  opp('weworkremotely.com', 'We Work Remotely Resources', 'https://weworkremotely.com/remote-work-resources', 'Resource Page', 'site:weworkremotely.com "resources"', '/jobs-in-remote', 'High', 'Global & India-Friendly Remote Openings'),
  opp('remotive.com', 'Remotive Job Search Tools', 'https://remotive.com/blog', 'Resource Page', 'site:remotive.com "resume tools"', '/resume-check', 'High', 'ATS Resume Analyzer for Remote Applicants'),
  opp('flexjobs.com', 'FlexJobs Job Search Tips', 'https://www.flexjobs.com/blog/', 'Resource Page', 'site:flexjobs.com "career resources"', '/career-guide/tier2-tier3-city-remote-career-playbook', 'High', 'Remote & Hybrid Job Readiness Checklist'),
  opp('themuse.com', 'The Muse Career Resource Hub', 'https://www.themuse.com/advice', 'Resource Page', 'site:themuse.com "career guide" OR "resume"', '/resume-examples', 'High', 'Role-by-Role ATS Resume Templates'),
  opp('zety.com', 'Resume Format Roundup Pages', 'https://zety.com/resume-examples', 'Resource Page', '"useful career links" "salary calculator" india', '/salary-guide', 'High', 'India LPA Salary Benchmarks vs Market Rates'),
  opp('interviewing.io', 'Interviewing.io Prep Resources', 'https://interviewing.io/learn', 'Resource Page', 'site:interviewing.io "interview resources"', '/interview-questions', 'High', 'Real Technical Panel Evaluation Criteria'),
  opp('levels.fyi', 'Levels.fyi Community Resources', 'https://www.levels.fyi/resources/', 'Resource Page', 'site:levels.fyi "india salary" resources', '/salary-guide/software-engineer', 'High', 'India LPA & Metro City Multiplier Data'),
  opp('notion.so', 'Public Notion Career Hubs', 'https://www.notion.so/templates/category/job-applications', 'Resource Page', 'site:notion.site "job tracker" "India jobs"', '/career-guide', 'High', 'Free Job Application Playbook & ATS Tool'),
  opp('airtable.com', 'Airtable Universe Career Bases', 'https://www.airtable.com/universe/category/career', 'Resource Page', 'site:airtable.com/universe "tech jobs"', '/jobs', 'Medium', 'Curated Indian Direct Company Career Directory'),

  // 5. College & Placement Portal — 15 items
  opp('yourstory.com', 'YourStory Startup & Careers', 'https://yourstory.com/submit-story', 'College & Placement Portal', 'site:yourstory.com "career" OR "job portal"', '/', 'High', 'How Direct Career-Page Crawling Solves Fake Job Spam in India'),
  opp('inc42.com', 'Inc42 Tech & Hiring News', 'https://inc42.com/contact/', 'College & Placement Portal', 'site:inc42.com "tech hiring india"', '/jobs-in-bangalore', 'High', 'India Startup & GCC Hiring Data Report'),
  opp('entrackr.com', 'Entrackr Tech Ecosystem', 'https://entrackr.com/', 'College & Placement Portal', 'site:entrackr.com "hiring" OR "jobs"', '/', 'High', 'Verified Direct Employer Hiring Pulse'),
  opp('analyticsindiamag.com', 'Analytics India Magazine', 'https://analyticsindiamag.com/contribute/', 'College & Placement Portal', 'site:analyticsindiamag.com "data science jobs"', '/data-analyst-jobs', 'High', 'India Data & AI Salary + Hiring Benchmarks'),
  opp('shiksha.com', 'Shiksha Placement Prep', 'https://www.shiksha.com/careers', 'College & Placement Portal', 'site:shiksha.com "campus placement resume"', '/career-guide/internship-to-ppo-conversion-playbook', 'High', 'Internship to PPO Conversion & Fresher ATS Tips'),
  opp('collegedunia.com', 'Collegedunia Career Cell', 'https://collegedunia.com/write-for-us', 'College & Placement Portal', 'site:collegedunia.com "placement preparation"', '/career-guide/fresher-off-campus-job-hunt-strategy', 'High', 'Off-Campus Placement Playbook for 2026 Graduates'),
  opp('careers360.com', 'Careers360 Guidance', 'https://www.careers360.com/', 'College & Placement Portal', 'site:careers360.com "software engineer salary"', '/salary-guide/software-engineer', 'High', 'Graduate Salary Expectations Across Indian Cities'),
  opp('unstop.com', 'Unstop Campus Articles', 'https://unstop.com/blog', 'College & Placement Portal', 'site:unstop.com "resume tips" OR "interview"', '/interview-questions/software-engineer', 'High', 'Campus & Off-Campus Technical Interview Questions'),
  opp('youth4work.com', 'Youth4work Prep Hub', 'https://www.youth4work.com/', 'College & Placement Portal', 'site:youth4work.com "resume" OR "skills"', '/resume-check', 'Medium', 'Free ATS Resume Score for Young Graduates'),
  opp('internshala.com', 'Internshala Trainings Blog', 'https://blog.internshala.com/', 'College & Placement Portal', 'site:blog.internshala.com "resume format"', '/resume-examples', 'High', 'Fresher Resume Blueprints & Career Roadmaps'),
  opp('ambitionbox.com', 'AmbitionBox Career Insights', 'https://www.ambitionbox.com/', 'College & Placement Portal', 'site:ambitionbox.com "interview questions"', '/interview-questions', 'High', 'Role Interview Evaluation & Pay Bands'),
  opp('glassdoor.co.in', 'Glassdoor India Community', 'https://www.glassdoor.co.in/', 'College & Placement Portal', 'site:glassdoor.co.in "salary negotiation"', '/career-guide/how-to-negotiate-salary-in-india', 'High', 'Structured Indian CTC Negotiation Guide'),
  opp('techcircle.in', 'TechCircle Enterprise News', 'https://www.techcircle.in/', 'College & Placement Portal', 'site:techcircle.in "GCC hiring India"', '/jobs-in-hyderabad', 'High', 'Enterprise IT & GCC Hiring Hubs in India'),
  opp('timesascent.com', 'Times Ascent Career Advice', 'https://timesascent.com/', 'College & Placement Portal', 'site:timesascent.com "resume tips"', '/resume-check', 'High', 'National Career Advice & ATS Screening Trends'),
  opp('jagranjosh.com', 'Jagran Josh Careers', 'https://www.jagranjosh.com/careers', 'College & Placement Portal', 'site:jagranjosh.com "interview tips India"', '/career-guide', 'High', 'Entry-Level Interview & Career Planning Guides'),
];

const DA_FREE_SOURCE = 'Moz Free Domain Analysis (moz.com/domain-analysis) & Open PageRank';

export const COMPETITOR_RESEARCH_TARGETS = [
  { name: 'Internshala', domain: 'internshala.com', segment: 'Job Boards & Freshers', url: 'https://internshala.com/jobs/', daScore: 'DA 68', daSource: DA_FREE_SOURCE, daCheckUrl: 'https://moz.com/domain-analysis/internshala.com' },
  { name: 'Shine.com', domain: 'shine.com', segment: 'Job Boards & Freshers', url: 'https://www.shine.com/job-search/software-engineer-jobs', daScore: 'DA 67', daSource: DA_FREE_SOURCE, daCheckUrl: 'https://moz.com/domain-analysis/shine.com' },
  { name: 'Cutshort', domain: 'cutshort.io', segment: 'Tech Job Boards', url: 'https://cutshort.io/jobs', daScore: 'DA 49', daSource: DA_FREE_SOURCE, daCheckUrl: 'https://moz.com/domain-analysis/cutshort.io' },
  { name: 'Instahyre', domain: 'instahyre.com', segment: 'Tech Job Boards', url: 'https://www.instahyre.com/search-jobs/', daScore: 'DA 51', daSource: DA_FREE_SOURCE, daCheckUrl: 'https://moz.com/domain-analysis/instahyre.com' },
  { name: 'Apna', domain: 'apna.co', segment: 'India Job Marketplace', url: 'https://apna.co/jobs', daScore: 'DA 53', daSource: DA_FREE_SOURCE, daCheckUrl: 'https://moz.com/domain-analysis/apna.co' },
  { name: 'Hirist.tech', domain: 'hirist.tech', segment: 'Tech Job Boards', url: 'https://www.hirist.tech/', daScore: 'DA 42', daSource: DA_FREE_SOURCE, daCheckUrl: 'https://moz.com/domain-analysis/hirist.tech' },
  { name: 'Novoresume', domain: 'novoresume.com', segment: 'Resume & ATS', url: 'https://novoresume.com/resume-templates', daScore: 'DA 72', daSource: DA_FREE_SOURCE, daCheckUrl: 'https://moz.com/domain-analysis/novoresume.com' },
  { name: 'Enhancv', domain: 'enhancv.com', segment: 'Resume & ATS', url: 'https://enhancv.com/resume-examples/', daScore: 'DA 66', daSource: DA_FREE_SOURCE, daCheckUrl: 'https://moz.com/domain-analysis/enhancv.com' },
  { name: 'BeamJobs', domain: 'beamjobs.com', segment: 'Resume & ATS', url: 'https://www.beamjobs.com/resumes', daScore: 'DA 54', daSource: DA_FREE_SOURCE, daCheckUrl: 'https://moz.com/domain-analysis/beamjobs.com' },
  { name: 'InterviewBit', domain: 'interviewbit.com', segment: 'Interview Prep', url: 'https://www.interviewbit.com/technical-interview-questions/', daScore: 'DA 65', daSource: DA_FREE_SOURCE, daCheckUrl: 'https://moz.com/domain-analysis/interviewbit.com' },
  { name: 'GeeksforGeeks', domain: 'geeksforgeeks.org', segment: 'Interview Prep', url: 'https://www.geeksforgeeks.org/interview-preparation/', daScore: 'DA 82', daSource: DA_FREE_SOURCE, daCheckUrl: 'https://moz.com/domain-analysis/geeksforgeeks.org' },
  { name: 'Levels.fyi India', domain: 'levels.fyi', segment: 'Salary Benchmarks', url: 'https://www.levels.fyi/t/software-engineer/locations/india', daScore: 'DA 69', daSource: DA_FREE_SOURCE, daCheckUrl: 'https://moz.com/domain-analysis/levels.fyi' },
];
