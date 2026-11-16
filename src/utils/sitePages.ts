/**
 * Footer / service pages: default content + safe renderer helpers.
 * The admin can override any page from Admin → Footer Pages. Pages never edited
 * (or reset) fall back to the defaults below, so every footer link always opens a real page.
 *
 * Content format (plain text, no HTML): `# Heading`, `## Sub heading`, `- bullet`,
 * blank line = new paragraph, `**bold**`, `[label](https://link)`.
 */

export interface SitePageDef {
  slug: string;
  /** Label used in the footer / admin list */
  label: string;
  title: string;
  content: string;
}

export const SITE_PAGES: SitePageDef[] = [
  {
    slug: 'career-tips',
    label: 'Career Tips',
    title: 'Career Tips',
    content: `Practical advice to help you get shortlisted faster.

## Make your resume ATS-friendly
- Use a simple single-column layout with standard headings (Experience, Education, Skills).
- Mirror important keywords from the job description in your skills and experience.
- Add numbers to your achievements, for example "reduced load time by 40%".

## Apply smarter
- Check your resume against the job before applying and fix missing keywords.
- Apply early. Fresh openings get the most recruiter attention.
- Keep your profile, phone number and email up to date so recruiters can reach you.

## Prepare for interviews
- Revise the basics of the skills you list on your resume.
- Prepare two or three short stories about problems you solved.
- Research the company and have questions ready for the interviewer.`,
  },
  {
    slug: 'help-center',
    label: 'Help Center',
    title: 'Help Center',
    content: `Find quick answers to common questions.

## Getting started
- **Create an account:** click Sign Up, choose Candidate or Recruiter and complete the short form.
- **Upload your resume:** upload a PDF or Word file and we will fill most of your profile for you.

## Plans and payments
- Choose a plan from the Pricing section. You can pay first and then sign in or register, and the plan is applied to your account automatically.
- You can switch auto-renewal on or off any time from your dashboard.

## Account and security
- Use "Forgot password" on the Sign In screen if you cannot log in.
- Never share your OTP or password with anyone.

Still need help? Visit the **Contact Us** page.`,
  },
  {
    slug: 'resources',
    label: 'Resources',
    title: 'Resources',
    content: `Guides and tools for recruiters and hiring teams.

## Hiring guides
- Writing a clear job requirement that attracts the right candidates.
- Shortlisting faster with verified profiles.
- Running structured interviews.

## Tools
- Post a requirement and receive matching profiles.
- Search and browse candidate profiles.
- Upgrade for AI-shortlisted matches and unlimited messaging.

New resources are added regularly.`,
  },
  {
    slug: 'about-us',
    label: 'About Us',
    title: 'About LucoHire',
    content: `LucoHire is an AI-assisted hiring and career platform that helps people find the right jobs and helps companies hire verified candidates.

## What we do
- Free ATS resume check and job-readiness guidance for job seekers.
- A searchable board of live job openings collected from official company career pages.
- Tools for recruiters to post requirements and connect with verified candidates.

## Our approach
We believe hiring should be fast, transparent and fair. We focus on verified profiles, clear information and WhatsApp-first support so that both sides can move quickly.`,
  },
  {
    slug: 'privacy-policy',
    label: 'Privacy Policy',
    title: 'Privacy Policy',
    content: `This policy explains how LucoHire collects, uses and protects your information.

## Information we collect
- **Account details:** name, email address, mobile number and password (stored in encrypted form).
- **Profile details:** resume, skills, experience, location and other information you choose to add.
- **Usage and payment information:** pages visited and payment status. Card and UPI details are handled by our payment partner and are not stored by us.

## How we use your information
- To create and manage your account and show your profile to recruiters.
- To analyse resumes, suggest jobs and provide support.
- To process payments and send important service messages.

## Sharing
We do not sell your personal information. Your profile may be visible to recruiters on the platform. We share data with service providers only as needed to run the service, or when required by law.

## Your choices
You can update or delete your profile from your dashboard, or contact us to request deletion of your account and data.

## Security
We use reasonable technical and organisational measures to protect your data. No online service can be guaranteed to be 100% secure.

## Changes
We may update this policy from time to time. The latest version is always available on this page.`,
  },
  {
    slug: 'terms-conditions',
    label: 'Terms & Conditions',
    title: 'Terms & Conditions',
    content: `By using LucoHire you agree to these terms.

## Using the platform
- You must provide accurate information and keep your account secure.
- You must not post false, misleading or unlawful content, or misuse the platform.
- Recruiters must post genuine requirements and must not charge candidates for jobs.

## Plans and payments
- Paid plans are billed in advance for the selected period (monthly or yearly).
- Plans may renew automatically. You can turn auto-renewal off any time from your dashboard; benefits then continue until the end of the paid period.
- Prices may change with notice. See the **Refund Policy** for refunds.

## Job listings
Job openings shown on LucoHire may be collected from third-party company websites. We do not guarantee the availability of any job or the outcome of any application.

## Limitation of liability
LucoHire is provided "as is". To the extent permitted by law, we are not liable for indirect or consequential losses arising from use of the platform.

## Termination
We may suspend or remove accounts that violate these terms.`,
  },
  {
    slug: 'contact-us',
    label: 'Contact Us',
    title: 'Contact Us',
    content: `We would love to hear from you.

## How we can help
- Questions about your account, plan or payment
- Feedback and suggestions
- Reporting a problem or a suspicious job post
- Partnerships and hiring enquiries

## Reach us
Sign in and use support from your dashboard, or message us on WhatsApp. Our team usually replies within one working day.

Please include your registered email address and, for payment queries, your payment ID so that we can help you faster.`,
  },
  {
    slug: 'refund-policy',
    label: 'Refund Policy',
    title: 'Refund Policy',
    content: `We want you to be happy with LucoHire. This policy explains when a refund is possible.

## Eligible cases
- You were charged more than once for the same plan (duplicate payment).
- You paid but the plan was not activated and we could not fix it.
- A technical error on our side prevented you from using the service.

## Not eligible
- Change of mind after the plan has been used.
- Partially used billing periods.
- Dissatisfaction with job outcomes, since we cannot guarantee interviews or offers.

## How to request
Contact us within 7 days of the payment with your registered email and payment ID. Approved refunds are returned to the original payment method, usually within 5 to 7 working days.

## Cancelling auto-renewal
You can turn off auto-renewal any time from your dashboard. You will not be charged again, and your plan stays active until the end of the paid period.`,
  },
];

export const getDefaultPage = (slug: string): SitePageDef | undefined =>
  SITE_PAGES.find((p) => p.slug === slug);

/** Footer links use hash routes so pages are shareable and the browser Back button works. */
export const pageHref = (slug: string) => `#/p/${slug}`;

export const slugFromHash = (hash: string): string | null => {
  const m = /^#\/p\/([a-z0-9-]+)\/?$/i.exec(hash || '');
  if (!m) return null;
  return getDefaultPage(m[1].toLowerCase()) ? m[1].toLowerCase() : null;
};
