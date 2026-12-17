const VISITOR_ID_KEY = 'luco_visitor_id';
const FIRST_LANDING_KEY = 'luco_first_landing_page';
const UTM_KEY = 'luco_first_utm';

function normalizePath(raw: string): string {
  const clean = String(raw || '').split('?')[0].split('#')[0].trim();
  if (!clean || !clean.startsWith('/')) return '/';
  if (clean.startsWith('/admin') || clean.startsWith('/api')) return '/';
  return clean.length > 1 ? clean.replace(/\/+$/, '') : '/';
}

export function initFirstTouchAttribution(): { visitorId: string; landingPage: string } {
  if (typeof window === 'undefined') {
    return { visitorId: '', landingPage: '/' };
  }

  let visitorId = '';
  try {
    visitorId = localStorage.getItem(VISITOR_ID_KEY) || '';
    if (!visitorId) {
      visitorId = `v_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
      localStorage.setItem(VISITOR_ID_KEY, visitorId);
    }
  } catch {
    visitorId = `v_mem_${Date.now().toString(36)}`;
  }

  const currentPath = normalizePath(window.location.pathname);
  let landingPage = '/';
  try {
    const existing = localStorage.getItem(FIRST_LANDING_KEY);
    if (existing) {
      landingPage = existing;
    } else {
      landingPage = currentPath;
      localStorage.setItem(FIRST_LANDING_KEY, landingPage);
    }

    const qs = new URLSearchParams(window.location.search);
    const utmSource = qs.get('utm_source') || '';
    const utmMedium = qs.get('utm_medium') || '';
    const utmCampaign = qs.get('utm_campaign') || '';
    if ((utmSource || utmMedium || utmCampaign) && !localStorage.getItem(UTM_KEY)) {
      localStorage.setItem(UTM_KEY, JSON.stringify({ utmSource, utmMedium, utmCampaign }));
    }
  } catch {
    landingPage = currentPath;
  }

  return { visitorId, landingPage };
}

export function getFunnelAttributionHeaders(): Record<string, string> {
  const { visitorId, landingPage } = initFirstTouchAttribution();
  return {
    'X-Luco-Landing-Page': landingPage,
    'X-Luco-Visitor-Id': visitorId,
  };
}

export function trackFunnelStage(
  stage: 'VISITOR' | 'SIGNUP' | 'RESUME_JOURNEY' | 'CHECKOUT' | 'PAYMENT',
  extra?: { currentPage?: string; planName?: string }
): void {
  if (typeof window === 'undefined') return;
  const p = window.location.pathname.toLowerCase();
  if (p.startsWith('/admin')) return;

  const { visitorId, landingPage } = initFirstTouchAttribution();
  let utm: { utmSource?: string; utmMedium?: string; utmCampaign?: string } = {};
  try {
    const rawUtm = localStorage.getItem(UTM_KEY);
    if (rawUtm) utm = JSON.parse(rawUtm);
  } catch {}

  const baseApi =
    (import.meta as any).env?.VITE_API_URL ||
    (window.location.hostname === 'localhost' ? 'http://localhost:5050/api' : '/api');

  fetch(`${baseApi}/funnel/track`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Luco-Landing-Page': landingPage,
      'X-Luco-Visitor-Id': visitorId,
    },
    body: JSON.stringify({
      visitorId,
      landingPage,
      currentPage: normalizePath(extra?.currentPage || window.location.pathname),
      stage,
      planName: extra?.planName || '',
      referrer: document.referrer || '',
      utmSource: utm.utmSource || '',
      utmMedium: utm.utmMedium || '',
      utmCampaign: utm.utmCampaign || '',
    }),
    keepalive: true,
  }).catch(() => {});
}
