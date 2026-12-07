import { useEffect, useState, useCallback } from "react";
import {
  ArrowLeft,
  Plus,
  Play,
  Square,
  Wifi,
  WifiOff,
  Clock,
  Copy,
  Check,
  KeyRound,
  Download,
  HardDrive,
  Thermometer,
} from "lucide-react";

import { supabase } from "../lib/supabase";
import {
  computeSessionStats,
  formatDateTime,
  formatDuration,
  getLoggerConnectionStatus,
  getTrendMeta,
} from "../lib/temperature";
import { downloadBatchCsv } from "../lib/csv";
import { fetchAllBatchReadings } from "../lib/readings";

import LoggerCard from "../components/LoggerCard";
import IntervalControl from "../components/IntervalControl";
import TemperatureChart from "../components/TemperatureChart";
import AddBatchModal from "../components/AddBatchModal";
import AddLoggerModal from "../components/AddLoggerModal";

export default function Dashboard({ onOpenRecords, isDeveloper = false }) {
  const [loggers, setLoggers] = useState([]);
  const [activeBatchesById, setActiveBatchesById] = useState({});
  const [selectedLoggerId, setSelectedLoggerId] = useState(null);
  const [batchReadings, setBatchReadings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [nowMs, setNowMs] = useState(Date.now());

  const [showAddBatch, setShowAddBatch] = useState(false);
  const [showAddLogger, setShowAddLogger] = useState(false);
  const [savingInterval, setSavingInterval] = useState(false);
  const [copiedKey, setCopiedKey] = useState(false);

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 10000);
    return () => clearInterval(timer);
  }, []);

  const fetchLoggersAndBatches = useCallback(async () => {
    const [{ data: loggerRows, error: lErr }, { data: batchRows, error: bErr }] =
      await Promise.all([
        supabase
          .from("loggers")
          .select("*")
          .order("logger_number", { ascending: true }),
        supabase.from("batches").select("*").eq("is_active", true),
      ]);

    if (!lErr && loggerRows) setLoggers(loggerRows);
    if (!bErr && batchRows) {
      const map = {};
      for (const b of batchRows) map[b.id] = b;
      setActiveBatchesById(map);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    fetchLoggersAndBatches();

    const channel = supabase
      .channel("kapalong-dashboard-live")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "loggers" },
        () => fetchLoggersAndBatches()
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "batches" },
        () => fetchLoggersAndBatches()
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [fetchLoggersAndBatches]);

  const selectedLogger =
    loggers.find((l) => l.id === selectedLoggerId) || null;
  const selectedActiveBatch = selectedLogger?.active_batch_id
    ? activeBatchesById[selectedLogger.active_batch_id] || null
    : null;

  useEffect(() => {
    if (!selectedActiveBatch?.id) {
      setBatchReadings([]);
      return;
    }

    const batchId = selectedActiveBatch.id;

    const loadReadings = async () => {
      try {
        const data = await fetchAllBatchReadings(batchId);
        setBatchReadings(data);
      } catch (err) {
        console.error("Failed to load batch readings:", err);
      }
    };

    loadReadings();

    const sub = supabase
      .channel(`readings-${batchId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "readings",
          filter: `batch_id=eq.${batchId}`,
        },
        (payload) => {
          setBatchReadings((prev) => [...prev, payload.new]);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(sub);
    };
  }, [selectedActiveBatch?.id]);

  // ============================================================================
  // Actions
  // ============================================================================

  const handleStartBatch = async ({
    logger,
    batchName,
    batchCode,
    weightKg,
    startedAt,
    notes,
  }) => {
    const { data: batch, error: insertErr } = await supabase
      .from("batches")
      .insert({
        logger_id: logger.id,
        logger_number: logger.logger_number,
        batch_name: batchName,
        batch_code: batchCode,
        weight_kg: weightKg,
        started_at: startedAt || new Date().toISOString(),
        notes,
        is_active: true,
      })
      .select()
      .single();

    if (insertErr) throw insertErr;

    const { error: updateErr } = await supabase
      .from("loggers")
      .update({ active_batch_id: batch.id })
      .eq("id", logger.id);

    if (updateErr) throw updateErr;

    await fetchLoggersAndBatches();
    setSelectedLoggerId(logger.id);
  };

  const handleStopBatch = async (logger, batch) => {
    const confirmed = window.confirm(
      `Stop logging batch "${batch.batch_name}" on Logger #${logger.logger_number}?`
    );
    if (!confirmed) return;

    await supabase
      .from("batches")
      .update({ is_active: false, ended_at: new Date().toISOString() })
      .eq("id", batch.id);

    await supabase
      .from("loggers")
      .update({ active_batch_id: null })
      .eq("id", logger.id);

    await fetchLoggersAndBatches();
  };

  const handleSaveInterval = async (newIntervalSec) => {
    if (!selectedLogger) return;
    setSavingInterval(true);
    const { error } = await supabase
      .from("loggers")
      .update({ logging_interval_sec: newIntervalSec })
      .eq("id", selectedLogger.id);

    if (error) {
      alert(`Failed to update logging frequency: ${error.message}`);
    } else {
      await fetchLoggersAndBatches();
    }
    setSavingInterval(false);
  };

  const handleAddLogger = async ({ loggerNumber, intervalSec }) => {
    const { error } = await supabase.from("loggers").insert({
      logger_number: loggerNumber,
      name: `Logger #${loggerNumber}`,
      logging_interval_sec: intervalSec,
    });
    if (error) {
      if (error.code === "23505") {
        throw new Error(`Logger #${loggerNumber} already exists.`);
      }
      throw error;
    }
    await fetchLoggersAndBatches();
  };

  const copyDeviceKey = async (key) => {
    try {
      await navigator.clipboard.writeText(key);
      setCopiedKey(true);
      setTimeout(() => setCopiedKey(false), 2000);
    } catch {
      alert(`Device Key: ${key}`);
    }
  };

  const nextLoggerNumber =
    loggers.length > 0
      ? Math.max(...loggers.map((l) => l.logger_number)) + 1
      : 1;

  // ============================================================================
  // Render: Single-Probe Logger Detail View
  // ============================================================================
  if (selectedLogger) {
    const conn = getLoggerConnectionStatus(selectedLogger, nowMs);
    const trend = getTrendMeta(
      selectedLogger.trend,
      Boolean(selectedLogger.probe_ok)
    );
    const stats = computeSessionStats(batchReadings);
    const hasValidTemp =
      selectedLogger.probe_ok &&
      selectedLogger.temperature !== null &&
      selectedLogger.temperature !== undefined;

    return (
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        <button
          onClick={() => setSelectedLoggerId(null)}
          className="mb-5 inline-flex cursor-pointer items-center gap-1.5 text-sm font-semibold text-emerald-700 hover:text-emerald-800"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to All Loggers
        </button>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          {/* Left / Main Column */}
          <div className="space-y-6 lg:col-span-2">
            {/* Hero Single-Probe Card */}
            <section
              className={`rounded-3xl border border-slate-200 border-l-4 ${
                conn.online && conn.probeOk
                  ? "border-l-emerald-600"
                  : "border-l-red-500"
              } bg-white p-6 shadow-xs`}
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h2 className="text-2xl font-bold text-slate-900 sm:text-3xl">
                      Logger #{selectedLogger.logger_number}
                    </h2>
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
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
                  </div>
                  <p className="mt-1 text-xs text-slate-500">{conn.detail}</p>
                </div>

                <div className="text-left sm:text-right">
                  <p className="text-xs font-medium text-slate-400">
                    Last Recorded Reading
                  </p>
                  <p className="mt-0.5 inline-flex items-center gap-1 text-sm font-semibold text-slate-700">
                    <Clock className="h-3.5 w-3.5 text-slate-400" />
                    {formatDateTime(selectedLogger.last_recorded_at)}
                  </p>
                </div>
              </div>

              {/* Single Probe Temperature + Trend Arrow */}
              <div className="mt-6 flex flex-wrap items-end justify-between gap-4 border-y border-slate-100 py-6">
                <div>
                  <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
                    <Thermometer className="h-3.5 w-3.5" />
                    Current Probe Temperature
                    {isDeveloper && (
                      <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                        GPIO 4
                      </span>
                    )}
                  </p>
                  <p
                    className={`mt-1 text-5xl font-black tracking-tight sm:text-6xl ${
                      hasValidTemp ? "text-slate-900" : "text-red-600"
                    }`}
                  >
                    {hasValidTemp
                      ? `${Number(selectedLogger.temperature).toFixed(2)}°C`
                      : "--.--°C"}
                  </p>
                </div>

                <div className="flex flex-col items-start gap-2 sm:items-end">
                  <span
                    className={`rounded-full border px-4 py-1.5 text-sm font-bold ${trend.badgeClass}`}
                  >
                    {trend.shortLabel}
                  </span>
                  <p className="inline-flex items-center gap-1.5 text-xs text-slate-500">
                    <HardDrive className="h-3.5 w-3.5 text-slate-400" />
                    MicroSD Failsafe:{" "}
                    <strong
                      className={
                        selectedLogger.sd_ok
                          ? "text-emerald-700"
                          : "text-red-600"
                      }
                    >
                      {selectedLogger.sd_ok
                        ? selectedLogger.sd_buffered_count > 0
                          ? `${selectedLogger.sd_buffered_count} queued`
                          : "Ready (0 queued)"
                        : "Not detected"}
                    </strong>
                  </p>
                </div>
              </div>

              {/* Session Stats Strip */}
              <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Session Min
                  </p>
                  <p className="mt-1 text-xl font-extrabold text-slate-900">
                    {stats.min !== null ? `${stats.min.toFixed(2)}°C` : "--.--°C"}
                  </p>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Session Max
                  </p>
                  <p className="mt-1 text-xl font-extrabold text-slate-900">
                    {stats.max !== null ? `${stats.max.toFixed(2)}°C` : "--.--°C"}
                  </p>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Duration
                  </p>
                  <p className="mt-1 text-xl font-extrabold text-slate-900">
                    {selectedActiveBatch
                      ? formatDuration(selectedActiveBatch.started_at, null)
                      : "—"}
                  </p>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Readings
                  </p>
                  <p className="mt-1 text-xl font-extrabold text-slate-900">
                    {stats.count}
                  </p>
                </div>
              </div>
            </section>

            {/* Plain Temperature vs. Time Chart (Option A — No Fermentation Ranges) */}
            <TemperatureChart
              readings={batchReadings}
              title={
                selectedActiveBatch
                  ? `Active Batch — ${selectedActiveBatch.batch_name}${
                      selectedActiveBatch.batch_code
                        ? ` (${selectedActiveBatch.batch_code})`
                        : ""
                    }`
                  : "Batch Temperature History"
              }
            />
          </div>

          {/* Right Column: Batch Controls & Dev-Only Tools */}
          <div className="space-y-6">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                Batch Logging
              </p>

              {selectedActiveBatch ? (
                <div className="mt-3 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-lg font-bold text-slate-900">
                      {selectedActiveBatch.batch_name}
                    </h3>
                    <span className="shrink-0 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-700">
                      ● RECORDING
                    </span>
                  </div>

                  <dl className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-3 text-xs">
                    <div>
                      <dt className="text-slate-400">Batch Code</dt>
                      <dd className="font-semibold text-slate-800">
                        {selectedActiveBatch.batch_code || "—"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-400">Weight</dt>
                      <dd className="font-semibold text-slate-800">
                        {selectedActiveBatch.weight_kg !== null &&
                        selectedActiveBatch.weight_kg !== undefined
                          ? `${selectedActiveBatch.weight_kg} kg`
                          : "—"}
                      </dd>
                    </div>
                    <div className="col-span-2">
                      <dt className="text-slate-400">Start Date</dt>
                      <dd className="font-semibold text-slate-800">
                        {formatDateTime(selectedActiveBatch.started_at)}
                      </dd>
                    </div>
                    {selectedActiveBatch.notes && (
                      <div className="col-span-2">
                        <dt className="text-slate-400">Notes</dt>
                        <dd className="text-slate-700">
                          {selectedActiveBatch.notes}
                        </dd>
                      </div>
                    )}
                  </dl>

                  <div className="flex flex-col gap-2 pt-1">
                    <button
                      onClick={() =>
                        downloadBatchCsv(selectedActiveBatch, batchReadings)
                      }
                      className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm font-semibold text-emerald-800 transition hover:bg-emerald-100"
                    >
                      <Download className="h-4 w-4" />
                      Download CSV ({batchReadings.length})
                    </button>

                    <button
                      onClick={() =>
                        handleStopBatch(selectedLogger, selectedActiveBatch)
                      }
                      className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-red-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-red-700"
                    >
                      <Square className="h-4 w-4" />
                      Stop Logging
                    </button>
                  </div>
                </div>
              ) : (
                <div className="mt-3">
                  <p className="text-sm text-slate-500">
                    No active batch on Logger #{selectedLogger.logger_number}.
                  </p>
                  <button
                    onClick={() => setShowAddBatch(true)}
                    className="mt-4 inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-800"
                  >
                    <Play className="h-4 w-4" />
                    Start New Batch
                  </button>
                </div>
              )}
            </div>

            {isDeveloper && (
              <>
                <IntervalControl
                  intervalSec={selectedLogger.logging_interval_sec}
                  onSave={handleSaveInterval}
                  saving={savingInterval}
                />

                <div className="rounded-2xl border border-amber-200 bg-white p-5 shadow-xs">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <KeyRound className="h-4 w-4 text-amber-600" />
                      <h3 className="text-sm font-bold text-slate-900">
                        ESP32-S3 Config Values
                      </h3>
                    </div>
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-800">
                      Dev Only
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    Paste into{" "}
                    <code className="rounded bg-slate-100 px-1">config.h</code>{" "}
                    before flashing this ESP32-S3.
                  </p>

                  <div className="mt-3 space-y-2 text-xs">
                    <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2">
                      <span className="text-slate-500">LOGGER_NUMBER</span>
                      <code className="font-bold text-slate-800">
                        {selectedLogger.logger_number}
                      </code>
                    </div>
                    <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2">
                      <span className="text-slate-500">FIRMWARE</span>
                      <code className="font-bold text-emerald-700">
                        v{selectedLogger.firmware_version || "1.0.0"}
                      </code>
                    </div>
                    <div className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2">
                      <span className="shrink-0 text-slate-500">
                        DEVICE_KEY
                      </span>
                      <div className="flex min-w-0 items-center gap-1.5">
                        <code className="truncate font-mono text-slate-800">
                          {selectedLogger.device_key}
                        </code>
                        <button
                          type="button"
                          onClick={() =>
                            copyDeviceKey(selectedLogger.device_key)
                          }
                          className="shrink-0 cursor-pointer rounded p-1 text-slate-500 hover:bg-slate-200"
                          title="Copy Device Key"
                        >
                          {copiedKey ? (
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>

        {showAddBatch && (
          <AddBatchModal
            loggers={loggers}
            defaultLoggerId={selectedLogger.id}
            onClose={() => setShowAddBatch(false)}
            onStartBatch={handleStartBatch}
          />
        )}
      </main>
    );
  }

  // ============================================================================
  // Render: Multi-Logger Overview
  // ============================================================================
  const onlineCount = loggers.filter(
    (l) => getLoggerConnectionStatus(l, nowMs).online
  ).length;
  const activeBatchCount = loggers.filter((l) =>
    Boolean(l.active_batch_id)
  ).length;

  return (
    <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">
            Kapalong Cooperative Overview
          </p>
          <h2 className="mt-1 text-2xl font-bold text-slate-900 sm:text-3xl">
            Live Temperature Loggers
          </h2>
        </div>

        <div className="flex flex-wrap gap-2.5">
          {isDeveloper && (
            <button
              onClick={() => setShowAddLogger(true)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-2xs transition hover:bg-slate-50"
            >
              <Plus className="h-4 w-4" />
              Add Logger
            </button>
          )}

          <button
            onClick={() => setShowAddBatch(true)}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white shadow-2xs transition hover:bg-emerald-800"
          >
            <Play className="h-4 w-4" />
            Add Batch
          </button>
        </div>
      </div>

      {/* Quick Stats */}
      <div className="mt-6 grid grid-cols-3 gap-3 sm:gap-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <p className="text-xs font-medium text-slate-500">Total Loggers</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">
            {loggers.length}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <p className="text-xs font-medium text-slate-500">Online Now</p>
          <p className="mt-1 text-2xl font-bold text-emerald-600">
            {onlineCount}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <p className="text-xs font-medium text-slate-500">Active Batches</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">
            {activeBatchCount}
          </p>
        </div>
      </div>

      {/* Logger List */}
      <div className="mt-6 space-y-4">
        {loading ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
            Loading loggers...
          </div>
        ) : loggers.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center">
            <p className="font-semibold text-slate-800">
              No loggers registered yet
            </p>
            <p className="mt-1 text-sm text-slate-500">
              Switch to Developer View and click &ldquo;Add Logger&rdquo; to
              register Logger #1.
            </p>
          </div>
        ) : (
          loggers.map((logger) => (
            <LoggerCard
              key={logger.id}
              logger={logger}
              activeBatch={
                logger.active_batch_id
                  ? activeBatchesById[logger.active_batch_id] || null
                  : null
              }
              nowMs={nowMs}
              onSelect={setSelectedLoggerId}
            />
          ))
        )}
      </div>

      {/* Quick Link to Records */}
      <div className="mt-8 flex flex-col items-start justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 sm:flex-row sm:items-center">
        <div>
          <h3 className="text-base font-bold text-slate-900">
            Batch History &amp; CSV Exports
          </h3>
          <p className="mt-0.5 text-sm text-slate-500">
            Review past batches, inspect temperature logs, and download CSV
            files.
          </p>
        </div>
        <button
          onClick={onOpenRecords}
          className="cursor-pointer rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800"
        >
          Open Records →
        </button>
      </div>

      {showAddBatch && (
        <AddBatchModal
          loggers={loggers}
          defaultLoggerId={null}
          onClose={() => setShowAddBatch(false)}
          onStartBatch={handleStartBatch}
        />
      )}

      {showAddLogger && (
        <AddLoggerModal
          nextNumber={nextLoggerNumber}
          onClose={() => setShowAddLogger(false)}
          onAddLogger={handleAddLogger}
        />
      )}
    </main>
  );
}
