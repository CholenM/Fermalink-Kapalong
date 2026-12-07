// ============================================================================
// Single-Probe Temperature, Trend, Session Stats & Connectivity Helpers
// Neutral presentation — no fermentation range classification.
// ============================================================================

export const ONLINE_THRESHOLD_SEC = 90;

export function getTrendMeta(trend, probeOk = true) {
  if (!probeOk) {
    return {
      key: "UNKNOWN",
      label: "Probe Disconnected",
      shortLabel: "No Signal",
      arrow: "!",
      badgeClass: "bg-red-50 text-red-700 border-red-200",
    };
  }

  switch (String(trend || "STABLE").toUpperCase()) {
    case "RISING":
      return {
        key: "RISING",
        label: "Rising",
        shortLabel: "↑ Rising",
        arrow: "↑",
        badgeClass: "bg-amber-50 text-amber-700 border-amber-200",
      };
    case "FALLING":
      return {
        key: "FALLING",
        label: "Falling",
        shortLabel: "↓ Falling",
        arrow: "↓",
        badgeClass: "bg-sky-50 text-sky-700 border-sky-200",
      };
    default:
      return {
        key: "STABLE",
        label: "Stable",
        shortLabel: "→ Stable",
        arrow: "→",
        badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
      };
  }
}

export function getLoggerConnectionStatus(logger, nowMs = Date.now()) {
  if (!logger?.last_seen_at) {
    return {
      online: false,
      probeOk: false,
      label: "Offline",
      detail: "Never connected to cloud",
    };
  }

  const lastSeenMs = new Date(logger.last_seen_at).getTime();
  const ageSec = Math.max(0, Math.floor((nowMs - lastSeenMs) / 1000));
  const deviceOnline = ageSec <= ONLINE_THRESHOLD_SEC;

  if (!deviceOnline) {
    return {
      online: false,
      probeOk: Boolean(logger.probe_ok),
      label: "Offline",
      detail: "Saving to MicroSD if batch is active",
    };
  }

  if (!logger.probe_ok) {
    return {
      online: true,
      probeOk: false,
      label: "Online (Probe ERR)",
      detail: "Check single DS18B20 probe on GPIO 4",
    };
  }

  return {
    online: true,
    probeOk: true,
    label: "Online",
    detail: "Probe connected & syncing",
  };
}

export function computeSessionStats(readings) {
  if (!readings || readings.length === 0) {
    return {
      count: 0,
      min: null,
      max: null,
      latest: null,
    };
  }

  let min = Infinity;
  let max = -Infinity;
  let latest = null;

  for (const r of readings) {
    const val = Number(r.temperature);
    if (Number.isNaN(val)) continue;
    if (val < min) min = val;
    if (val > max) max = val;
    latest = val;
  }

  if (min === Infinity) {
    return { count: 0, min: null, max: null, latest: null };
  }

  return {
    count: readings.length,
    min,
    max,
    latest,
  };
}

export function formatDateTime(isoString) {
  if (!isoString) return "No recording yet";
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatInterval(seconds) {
  if (!seconds) return "15 min";
  if (seconds % 60 === 0) {
    return `${seconds / 60} min`;
  }
  return `${seconds} sec`;
}

export function formatDuration(startedAt, endedAt) {
  if (!startedAt) return "—";
  const startMs = new Date(startedAt).getTime();
  const endMs = endedAt ? new Date(endedAt).getTime() : Date.now();
  const totalSec = Math.max(0, Math.floor((endMs - startMs) / 1000));

  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);

  if (days > 0) return `${days}d ${hours}h ${mins}m`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${mins} min`;
}
