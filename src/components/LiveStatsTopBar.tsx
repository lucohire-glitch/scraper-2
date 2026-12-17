import React, { useEffect, useState } from 'react';
import './LiveStatsTopBar.css';
import { fetchLiveStats, sendVisitorHeartbeat, LiveStatsData } from '../publicApi';

export default function LiveStatsTopBar() {
  const [stats, setStats] = useState<LiveStatsData>(() => {
    let cachedJobsFmt = '...';
    let cachedJobsNum = 0;
    try {
      const saved = localStorage.getItem('luco_live_jobs_fmt');
      if (saved) {
        cachedJobsFmt = saved;
        cachedJobsNum = parseInt(saved.replace(/,/g, ''), 10) || 0;
      }
    } catch {}
    return {
      success: true,
      mode: 'real',
      live_jobs: cachedJobsNum,
      live_jobs_formatted: cachedJobsFmt,
      live_visitors: 142,
      live_visitors_formatted: '142',
    };
  });

  useEffect(() => {
    // Generate or retrieve persistent visitor UUID for real visitor count
    let visitorId = '';
    try {
      visitorId = localStorage.getItem('luco_visitor_id') || '';
      if (!visitorId) {
        visitorId = 'v_' + Math.random().toString(36).substring(2, 11) + '_' + Date.now().toString(36);
        localStorage.setItem('luco_visitor_id', visitorId);
      }
    } catch {
      visitorId = 'anon_' + Date.now();
    }

    // 1. Trigger first heartbeat on genuine user interaction (avoids blocking initial page load idle), & fetch live stats
    let interactionHandled = false;
    const onFirstInteraction = () => {
      if (interactionHandled) return;
      interactionHandled = true;
      sendVisitorHeartbeat(visitorId);
      window.removeEventListener('pointerdown', onFirstInteraction);
      window.removeEventListener('keydown', onFirstInteraction);
      window.removeEventListener('scroll', onFirstInteraction);
    };
    window.addEventListener('pointerdown', onFirstInteraction, { once: true, passive: true });
    window.addEventListener('keydown', onFirstInteraction, { once: true, passive: true });
    window.addEventListener('scroll', onFirstInteraction, { once: true, passive: true });

    fetchLiveStats().then((data) => {
      if (data && data.success) {
        setStats(data);
        try {
          if (data.live_jobs_formatted) {
            localStorage.setItem('luco_live_jobs_fmt', data.live_jobs_formatted);
          }
        } catch {}
      }
    });

    // 2. Poll live stats and ping heartbeat every 45 seconds when tab is visible
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      sendVisitorHeartbeat(visitorId);
      fetchLiveStats().then((data) => {
        if (data && data.success) {
          setStats(data);
          try {
            if (data.live_jobs_formatted) {
              localStorage.setItem('luco_live_jobs_fmt', data.live_jobs_formatted);
            }
          } catch {}
        }
      });
    }, 45000);

    return () => {
      window.removeEventListener('pointerdown', onFirstInteraction);
      window.removeEventListener('keydown', onFirstInteraction);
      window.removeEventListener('scroll', onFirstInteraction);
      clearInterval(interval);
    };
  }, []);

  // Auto-update demo counters every 2 seconds without page reload
  useEffect(() => {
    const jobsIsDemo = (stats.jobs_mode || stats.mode) === 'demo';
    const visitorsIsDemo = (stats.visitors_mode || stats.mode) === 'demo';
    if (!jobsIsDemo && !visitorsIsDemo) return;

    const stepMetric = (current: number, min: number, max: number, maxStep: number) => {
      const lo = Math.min(min, max);
      const hi = Math.max(min, max);
      if (hi <= lo) return lo;
      const delta = Math.max(1, Math.floor(Math.random() * maxStep) + 1) * (Math.random() < 0.5 ? -1 : 1);
      let next = Math.min(hi, Math.max(lo, current + delta));
      if (next === current) next = current < hi ? current + 1 : current - 1;
      return next;
    };

    const tick = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      setStats((prev) => {
        const jDemo = (prev.jobs_mode || prev.mode) === 'demo';
        const vDemo = (prev.visitors_mode || prev.mode) === 'demo';
        if (!jDemo && !vDemo) return prev;
        const r = prev.demo_ranges;

        let nextJobs = prev.live_jobs;
        if (jDemo) {
          const jMin = r?.jobs_use_range ? r.jobs_min : Math.max(1, (r?.jobs_base || prev.live_jobs) - 4);
          const jMax = r?.jobs_use_range ? r.jobs_max : (r?.jobs_base || prev.live_jobs) + 4;
          nextJobs = stepMetric(prev.live_jobs, jMin, jMax, r?.jobs_use_range ? 18 : 3);
        }

        let nextVisitors = prev.live_visitors;
        if (vDemo) {
          const vMin = r?.visitors_use_range ? r.visitors_min : Math.max(1, (r?.visitors_base || prev.live_visitors) - 3);
          const vMax = r?.visitors_use_range ? r.visitors_max : (r?.visitors_base || prev.live_visitors) + 3;
          nextVisitors = stepMetric(prev.live_visitors, vMin, vMax, 5);
        }

        return {
          ...prev,
          live_jobs: nextJobs,
          live_jobs_formatted: nextJobs.toLocaleString(),
          live_visitors: nextVisitors,
          live_visitors_formatted: nextVisitors.toLocaleString(),
        };
      });
    }, 2000);

    return () => clearInterval(tick);
  }, [stats.mode, stats.jobs_mode, stats.visitors_mode]);

  return (
    <div className="luco-live-stats-bar" role="region" aria-label="Live Platform Activity">
      <div className="luco-live-stats-inner">
        <div className="live-pulse-wrapper">
          <span className="live-pulse-dot" aria-hidden="true" />
          <span className="live-pulse-badge">Live</span>
        </div>
        <span className="live-stat-item">
          <span className="live-label">Live Jobs:</span>
          <span className="live-value">{stats.live_jobs_formatted}</span>
        </span>
        <span className="live-stat-divider" aria-hidden="true">|</span>
        <span className="live-stat-item">
          <span className="live-label">Live Visitors:</span>
          <span className="live-value">{stats.live_visitors_formatted}</span>
        </span>
      </div>
    </div>
  );
}
