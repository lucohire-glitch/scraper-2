import { queryAll } from './db.js';
import { runStage1ForPortal } from './stage1Extractor.js';
import { pushCleanDataToLucohire } from './lucohireClient.js';

const FREQUENCY_MS = {
  DAILY: 24 * 60 * 60 * 1000,
  WEEKLY: 7 * 24 * 60 * 60 * 1000,
  MONTHLY: 30 * 24 * 60 * 60 * 1000,
};

let schedulerTimer = null;
let isTickRunning = false;

function isPortalDue(portal) {
  if (!portal.is_enabled) return false;
  if (!portal.last_run_at) return false; // Manual first run or API trigger runs initial Stage 1 cleanly
  const lastMs = Date.parse(portal.last_run_at);
  if (Number.isNaN(lastMs)) return false;
  const freq = String(portal.frequency || 'MONTHLY').toUpperCase();
  const intervalMs = FREQUENCY_MS[freq] || FREQUENCY_MS.MONTHLY;
  return Date.now() - lastMs >= intervalMs;
}

export async function runSchedulerTick() {
  if (isTickRunning) return;
  isTickRunning = true;
  try {
    const portals = await queryAll(`SELECT * FROM v2_portals WHERE is_enabled = 1 ORDER BY priority_order ASC`);
    let anyChanged = false;
    for (const portal of portals) {
      if (isPortalDue(portal)) {
        await runStage1ForPortal(portal.id).catch((err) => {
          console.warn(`[V2 Scheduler Stage 1] ${portal.name} failed:`, err.message);
        });
        anyChanged = true;
      }
    }

    if (anyChanged) {
      await pushCleanDataToLucohire().catch((err) => {
        console.warn('[V2 Scheduler Sync] warning:', err.message);
      });
    }
  } finally {
    isTickRunning = false;
  }
}

export function startScheduler() {
  if (schedulerTimer) return;
  // Check due portals every 15 minutes
  schedulerTimer = setInterval(runSchedulerTick, 15 * 60 * 1000);
  console.log('[V2 Scheduler] Active (15m check loop: Stage 1 Company Discovery only; Job Scraping CLOSED)');
}
