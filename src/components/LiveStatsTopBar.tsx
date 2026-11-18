import React, { useEffect, useState } from 'react';
import './LiveStatsTopBar.css';
import { fetchLiveStats, sendVisitorHeartbeat, LiveStatsData } from '../api';

export default function LiveStatsTopBar() {
  const [stats, setStats] = useState<LiveStatsData>({
    success: true,
    mode: 'real',
    live_jobs: 17939,
    live_jobs_formatted: '17,939',
    live_visitors: 142,
    live_visitors_formatted: '142',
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

    // 1. Initial Heartbeat & Live Stats fetch
    sendVisitorHeartbeat(visitorId);
    fetchLiveStats().then((data) => {
      if (data && data.success) {
        setStats(data);
      }
    });

    // 2. Poll live stats and ping heartbeat every 45 seconds
    const interval = setInterval(() => {
      sendVisitorHeartbeat(visitorId);
      fetchLiveStats().then((data) => {
        if (data && data.success) {
          setStats(data);
        }
      });
    }, 45000);

    return () => clearInterval(interval);
  }, []);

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
