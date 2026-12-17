import { execFile } from 'child_process';
import fs from 'fs';

const robotsCache = new Map(); // origin -> { disallows, crawlDelayMs, fetchedAt, reachable }
const domainQueues = new Map(); // domain -> Promise chain
const domainLastRequestAt = new Map(); // domain -> timestamp ms

const DEFAULT_RATE_LIMIT_MS = Math.max(5000, Number(process.env.RATE_LIMIT_MS || 5000));
const BOT_USER_AGENT = (process.env.USER_AGENT || 'LucoHireV2Bot/1.0 (+https://lucohire.com)').trim();
const BROWSER_ACCEPT = 'text/html,application/xhtml+xml,application/xml,application/json;q=0.9,*/*;q=0.8';

export function isSafePublicUrl(urlString) {
  try {
    const parsed = new URL(urlString);
    if (!['http:', 'https:'].includes(parsed.protocol)) return false;
    const host = parsed.hostname.toLowerCase();
    if (
      !host ||
      host === 'localhost' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host === '169.254.169.254' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2[0-9]|3[0-1])\./.test(host) ||
      /^fc00:|^fe80:/i.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function parseRobotsTxt(rawText) {
  const lines = String(rawText || '').split(/\r?\n/);
  const disallows = [];
  const allows = [];
  let crawlDelayMs = 0;
  let inStarBlock = false;
  let inBotBlock = false;

  for (const rawLine of lines) {
    const line = rawLine.split('#')[0].trim();
    if (!line) continue;
    const colonIdx = line.indexOf(':');
    if (colonIdx === -1) continue;
    const key = line.slice(0, colonIdx).trim().toLowerCase();
    const val = line.slice(colonIdx + 1).trim();

    if (key === 'user-agent') {
      const ua = val.toLowerCase();
      inStarBlock = ua === '*';
      inBotBlock = ua.includes('lucohire');
      continue;
    }

    if (!inStarBlock && !inBotBlock) continue;

    if (key === 'disallow' && val) {
      disallows.push(val);
    } else if (key === 'allow' && val) {
      allows.push(val);
    } else if (key === 'crawl-delay') {
      const secs = Number(val);
      if (Number.isFinite(secs) && secs > 0) {
        crawlDelayMs = Math.max(crawlDelayMs, Math.round(secs * 1000));
      }
    }
  }

  return { disallows, allows, crawlDelayMs };
}

function pathMatchesRule(pathnameWithSearch, rule) {
  if (!rule) return false;
  if (rule === '/') return true;
  if (rule.includes('*') || rule.endsWith('$')) {
    const escaped = rule
      .replace(/[.+?^{}()|[\]\\]/g, '\\$&')
      .replace(/\*/g, '.*')
      .replace(/\\\$$/, '$');
    try {
      return new RegExp(`^${escaped}`).test(pathnameWithSearch);
    } catch {
      return pathnameWithSearch.startsWith(rule.replace(/\*.*$/, ''));
    }
  }
  return pathnameWithSearch.startsWith(rule);
}

export async function checkRobotsTxt(targetUrl) {
  if (!isSafePublicUrl(targetUrl)) {
    return { allowed: false, reason: 'Unsafe or private URL blocked by SSRF policy', crawlDelayMs: DEFAULT_RATE_LIMIT_MS };
  }

  const parsed = new URL(targetUrl);
  const origin = parsed.origin;
  const cached = robotsCache.get(origin);
  let rules = cached;

  if (!rules || Date.now() - rules.fetchedAt > 3600 * 1000) {
    const robotsUrl = `${origin}/robots.txt`;
    try {
      await enforceRateLimit(parsed.hostname, DEFAULT_RATE_LIMIT_MS);
      const res = await fetch(robotsUrl, {
        headers: { 'User-Agent': BOT_USER_AGENT, Accept: 'text/plain,*/*' },
        signal: AbortSignal.timeout(10000),
      });
      if (res.ok) {
        const txt = await res.text();
        const parsedRules = parseRobotsTxt(txt);
        rules = { ...parsedRules, fetchedAt: Date.now(), reachable: true };
      } else if (res.status === 401 || res.status === 403) {
        rules = { disallows: ['/'], allows: [], crawlDelayMs: DEFAULT_RATE_LIMIT_MS, fetchedAt: Date.now(), reachable: true };
      } else {
        rules = { disallows: [], allows: [], crawlDelayMs: 0, fetchedAt: Date.now(), reachable: false };
      }
    } catch {
      rules = { disallows: [], allows: [], crawlDelayMs: 0, fetchedAt: Date.now(), reachable: false };
    }
    robotsCache.set(origin, rules);
  }

  const pathAndQuery = `${parsed.pathname}${parsed.search}`;
  let longestAllow = -1;
  for (const allowRule of rules.allows) {
    if (pathMatchesRule(pathAndQuery, allowRule) && allowRule.length > longestAllow) {
      longestAllow = allowRule.length;
    }
  }
  let longestDisallow = -1;
  let matchedDisallow = '';
  for (const disallowRule of rules.disallows) {
    if (pathMatchesRule(pathAndQuery, disallowRule) && disallowRule.length > longestDisallow) {
      longestDisallow = disallowRule.length;
      matchedDisallow = disallowRule;
    }
  }

  const allowed = longestDisallow === -1 || longestAllow >= longestDisallow;
  const effectiveDelay = Math.max(DEFAULT_RATE_LIMIT_MS, rules.crawlDelayMs || 0);

  return {
    allowed,
    reason: allowed
      ? `Allowed by robots.txt (rate limit ${Math.round(effectiveDelay / 1000)}s/req)`
      : `Blocked by robots.txt Disallow: ${matchedDisallow}`,
    crawlDelayMs: effectiveDelay,
  };
}

export async function enforceRateLimit(domain, minIntervalMs = DEFAULT_RATE_LIMIT_MS) {
  const key = String(domain || 'global').toLowerCase();
  const prev = domainQueues.get(key) || Promise.resolve();
  const next = prev.then(async () => {
    const last = domainLastRequestAt.get(key) || 0;
    const waitMs = Math.max(0, last + Math.max(DEFAULT_RATE_LIMIT_MS, minIntervalMs) - Date.now());
    if (waitMs > 0) {
      await new Promise((r) => setTimeout(r, waitMs));
    }
    domainLastRequestAt.set(key, Date.now());
  });
  domainQueues.set(key, next.catch(() => {}));
  return next;
}

export async function compliantFetch(targetUrl, options = {}) {
  const { skipRobots = false, accept = BROWSER_ACCEPT, timeoutMs = 15000 } = options;

  if (!isSafePublicUrl(targetUrl)) {
    return {
      ok: false,
      status: 0,
      robotsBlocked: true,
      robotsReason: 'Blocked by SSRF defense',
      contentType: '',
      text: '',
      finalUrl: targetUrl,
      error: 'Unsafe URL',
    };
  }

  let robotsResult = { allowed: true, reason: 'Allowed', crawlDelayMs: DEFAULT_RATE_LIMIT_MS };
  if (!skipRobots) {
    robotsResult = await checkRobotsTxt(targetUrl);
    if (!robotsResult.allowed) {
      return {
        ok: false,
        status: 403,
        robotsBlocked: true,
        robotsReason: robotsResult.reason,
        contentType: '',
        text: '',
        finalUrl: targetUrl,
        error: robotsResult.reason,
      };
    }
  }

  const parsed = new URL(targetUrl);
  await enforceRateLimit(parsed.hostname, robotsResult.crawlDelayMs);

  try {
    const res = await fetch(targetUrl, {
      method: 'GET',
      redirect: 'follow',
      headers: {
        'User-Agent': BOT_USER_AGENT,
        Accept: accept,
        'Accept-Language': 'en-US,en;q=0.9',
      },
      signal: AbortSignal.timeout(timeoutMs),
    });

    const contentType = res.headers.get('content-type') || '';
    const text = await res.text();
    return {
      ok: res.ok,
      status: res.status,
      robotsBlocked: false,
      robotsReason: robotsResult.reason,
      contentType,
      text,
      finalUrl: res.url || targetUrl,
      error: res.ok ? null : `HTTP ${res.status}`,
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      robotsBlocked: false,
      robotsReason: robotsResult.reason,
      contentType: '',
      text: '',
      finalUrl: targetUrl,
      error: err?.message || 'Network error',
    };
  }
}

export function getRateLimitMs() {
  return DEFAULT_RATE_LIMIT_MS;
}

function findInstalledBrowserExecutable() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].filter(Boolean);
  for (const p of candidates) {
    try {
      if (fs.existsSync(p)) return p;
    } catch {}
  }
  return '';
}

export async function compliantBrowserFetch(targetUrl, options = {}) {
  const { virtualTimeBudgetMs = 9500, timeoutMs = 24000 } = options;

  if (!isSafePublicUrl(targetUrl)) {
    return {
      ok: false,
      status: 0,
      robotsBlocked: true,
      robotsReason: 'Blocked by SSRF defense',
      contentType: '',
      text: '',
      finalUrl: targetUrl,
      error: 'Unsafe URL',
    };
  }

  const robotsResult = await checkRobotsTxt(targetUrl);
  if (!robotsResult.allowed) {
    return {
      ok: false,
      status: 403,
      robotsBlocked: true,
      robotsReason: robotsResult.reason,
      contentType: '',
      text: '',
      finalUrl: targetUrl,
      error: robotsResult.reason,
    };
  }

  const browserExe = findInstalledBrowserExecutable();
  if (!browserExe) {
    // Fallback gracefully to standard compliantFetch if no Chromium binary installed
    return compliantFetch(targetUrl, { skipRobots: true });
  }

  const parsed = new URL(targetUrl);
  await enforceRateLimit(parsed.hostname, robotsResult.crawlDelayMs);

  return new Promise((resolve) => {
    const args = [
      '--headless=new',
      '--disable-gpu',
      '--no-sandbox',
      `--virtual-time-budget=${virtualTimeBudgetMs}`,
      '--dump-dom',
      targetUrl,
    ];
    execFile(
      browserExe,
      args,
      { timeout: timeoutMs, maxBuffer: 15 * 1024 * 1024 },
      (err, stdout) => {
        const html = String(stdout || '');
        if (err && html.length < 200) {
          resolve({
            ok: false,
            status: 0,
            robotsBlocked: false,
            robotsReason: robotsResult.reason,
            contentType: '',
            text: '',
            finalUrl: targetUrl,
            error: err.killed ? 'Headless render timed out' : err.message || 'Browser render failed',
          });
          return;
        }
        if (
          html.length < 2000 &&
          /\b(Just a moment|cf-challenge|Access Denied|Attention Required!\s*\|\s*Cloudflare)\b/i.test(html)
        ) {
          resolve({
            ok: false,
            status: 403,
            robotsBlocked: false,
            robotsReason: robotsResult.reason,
            contentType: 'text/html',
            text: '',
            finalUrl: targetUrl,
            error: 'Protected by anti-bot/Cloudflare (not bypassed)',
          });
          return;
        }
        resolve({
          ok: html.length > 0,
          status: html.length > 0 ? 200 : 0,
          robotsBlocked: false,
          robotsReason: robotsResult.reason,
          contentType: 'text/html',
          text: html,
          finalUrl: targetUrl,
          error: html.length > 0 ? null : 'Empty rendered DOM',
        });
      }
    );
  });
}
