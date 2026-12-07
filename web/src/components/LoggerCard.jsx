import {
  ChevronRight,
  Clock,
  Wifi,
  WifiOff,
  Activity,
  HardDrive,
} from "lucide-react";
import {
  formatDateTime,
  formatInterval,
  getLoggerConnectionStatus,
  getTrendMeta,
} from "../lib/temperature";

export default function LoggerCard({ logger, activeBatch, nowMs, onSelect }) {
  const conn = getLoggerConnectionStatus(logger, nowMs);
  const trend = getTrendMeta(logger.trend, Boolean(logger.probe_ok));
  const hasValidTemp =
    logger.probe_ok &&
    logger.temperature !== null &&
    logger.temperature !== undefined;

  return (
    <button
      onClick={() => onSelect(logger.id)}
      className={`group w-full cursor-pointer rounded-2xl border border-slate-200 border-l-4 ${
        conn.online && conn.probeOk
          ? "border-l-emerald-600"
          : "border-l-red-500"
      } bg-white p-5 text-left shadow-xs transition hover:border-slate-300 hover:shadow-md`}
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        {/* Left: Logger identity & health */}
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xl font-bold text-slate-900 group-hover:text-emerald-700">
              Logger #{logger.logger_number}
            </h2>

            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                conn.online && conn.probeOk
                  ? "bg-emerald-50 text-emerald-700"
                  : "bg-red-50 text-red-700"
              }`}
            >
              {conn.online ? (
                <Wifi className="h-3.5 w-3.5" />
              ) : (
                <WifiOff className="h-3.5 w-3.5" />
              )}
              {conn.label}
            </span>

            {activeBatch && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-700 px-2.5 py-0.5 text-xs font-semibold text-white">
                <Activity className="h-3 w-3" />
                REC · {activeBatch.batch_name}
                {activeBatch.batch_code ? ` (${activeBatch.batch_code})` : ""}
              </span>
            )}

            {logger.sd_buffered_count > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-700">
                <HardDrive className="h-3 w-3" />
                SD Queue: {logger.sd_buffered_count}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3.5 w-3.5 text-slate-400" />
              Last Recording:{" "}
              <strong className="font-medium text-slate-700">
                {formatDateTime(logger.last_recorded_at)}
              </strong>
            </span>
            <span>
              Interval:{" "}
              <strong className="font-medium text-slate-700">
                {formatInterval(logger.logging_interval_sec)}
              </strong>
            </span>
            <span>
              MicroSD:{" "}
              <strong
                className={`font-medium ${
                  logger.sd_ok ? "text-emerald-700" : "text-slate-500"
                }`}
              >
                {logger.sd_ok ? "Ready" : "Not detected"}
              </strong>
            </span>
          </div>
        </div>

        {/* Right: Single-probe live temperature & trend */}
        <div className="flex items-center justify-between gap-4 sm:justify-end">
          <div className="sm:text-right">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Current Temp
            </p>
            <p
              className={`mt-0.5 text-3xl font-extrabold tracking-tight sm:text-4xl ${
                hasValidTemp ? "text-slate-900" : "text-red-600"
              }`}
            >
              {hasValidTemp
                ? `${Number(logger.temperature).toFixed(2)}°C`
                : "--.--°C"}
            </p>
            <span
              className={`mt-1.5 inline-block rounded-full border px-2.5 py-0.5 text-xs font-semibold ${trend.badgeClass}`}
            >
              {trend.shortLabel}
            </span>
          </div>

          <ChevronRight className="h-5 w-5 shrink-0 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-emerald-600" />
        </div>
      </div>
    </button>
  );
}
