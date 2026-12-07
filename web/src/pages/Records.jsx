import { useEffect, useMemo, useState, useCallback } from "react";
import { Download, Trash2, LineChart as ChartIcon, Search } from "lucide-react";

import { supabase } from "../lib/supabase";
import { formatDateTime, formatDuration } from "../lib/temperature";
import { downloadBatchCsv } from "../lib/csv";
import { fetchAllBatchReadings } from "../lib/readings";
import TemperatureChart from "../components/TemperatureChart";

export default function Records() {
  const [batches, setBatches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [loggerFilter, setLoggerFilter] = useState("all");

  const [expandedBatchId, setExpandedBatchId] = useState(null);
  const [readingsByBatch, setReadingsByBatch] = useState({});
  const [exportingId, setExportingId] = useState(null);

  const fetchBatches = useCallback(async () => {
    const { data, error } = await supabase
      .from("batches")
      .select("*, readings(count)")
      .order("started_at", { ascending: false });

    if (!error && data) {
      setBatches(
        data.map((b) => ({
          ...b,
          readingCount: b.readings?.[0]?.count ?? 0,
        }))
      );
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    fetchBatches();
  }, [fetchBatches]);

  const loadBatchReadings = async (batchId, forceRefresh = false) => {
    if (!forceRefresh && readingsByBatch[batchId]) {
      return readingsByBatch[batchId];
    }
    try {
      const data = await fetchAllBatchReadings(batchId);
      setReadingsByBatch((prev) => ({ ...prev, [batchId]: data }));
      return data;
    } catch (err) {
      console.error("Failed to load readings:", err);
      alert("Unable to load readings for this batch.");
      return [];
    }
  };

  const handleToggleChart = async (batchId) => {
    if (expandedBatchId === batchId) {
      setExpandedBatchId(null);
      return;
    }
    setExpandedBatchId(batchId);
    await loadBatchReadings(batchId, true);
  };

  const handleDownloadCsv = async (batch) => {
    setExportingId(batch.id);
    const readings = await loadBatchReadings(batch.id, true);
    downloadBatchCsv(batch, readings);
    setExportingId(null);
  };

  const handleDeleteBatch = async (batch) => {
    if (batch.is_active) {
      alert("Stop logging this batch before deleting it.");
      return;
    }
    const confirmed = window.confirm(
      `Permanently delete batch "${batch.batch_name}" (Logger #${batch.logger_number}) and all its recorded readings?`
    );
    if (!confirmed) return;

    const { error } = await supabase
      .from("batches")
      .delete()
      .eq("id", batch.id);
    if (error) {
      alert(`Unable to delete batch: ${error.message}`);
      return;
    }
    fetchBatches();
  };

  const uniqueLoggers = useMemo(() => {
    return [...new Set(batches.map((b) => b.logger_number))].sort(
      (a, b) => a - b
    );
  }, [batches]);

  const filteredBatches = useMemo(() => {
    const q = search.trim().toLowerCase();
    return batches.filter((b) => {
      const matchesSearch =
        !q ||
        (b.batch_name || "").toLowerCase().includes(q) ||
        (b.batch_code || "").toLowerCase().includes(q) ||
        (b.notes || "").toLowerCase().includes(q) ||
        `logger #${b.logger_number}`.includes(q);

      const matchesStatus =
        statusFilter === "all" ||
        (statusFilter === "active" && b.is_active) ||
        (statusFilter === "completed" && !b.is_active);

      const matchesLogger =
        loggerFilter === "all" || String(b.logger_number) === loggerFilter;

      return matchesSearch && matchesStatus && matchesLogger;
    });
  }, [batches, search, statusFilter, loggerFilter]);

  return (
    <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      <div>
        <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">
          Kapalong Batch History
        </p>
        <h2 className="mt-1 text-2xl font-bold text-slate-900 sm:text-3xl">
          Batch Records &amp; CSV Export
        </h2>
        <p className="mt-1 text-sm text-slate-500">
          Inspect recorded batch temperatures and export complete CSV logs.
        </p>
      </div>

      {/* Filters */}
      <div className="mt-6 grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs md:grid-cols-4">
        <div className="relative md:col-span-2">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search batch name, batch code, or notes..."
            className="w-full rounded-xl border border-slate-300 py-2.5 pr-3.5 pl-10 text-sm outline-none focus:border-emerald-600"
          />
        </div>

        <select
          value={loggerFilter}
          onChange={(e) => setLoggerFilter(e.target.value)}
          className="rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-emerald-600"
        >
          <option value="all">All Loggers</option>
          {uniqueLoggers.map((num) => (
            <option key={num} value={String(num)}>
              Logger #{num}
            </option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-emerald-600"
        >
          <option value="all">All Statuses</option>
          <option value="active">Recording</option>
          <option value="completed">Completed</option>
        </select>
      </div>

      {/* Batch List */}
      <div className="mt-6 space-y-4">
        {loading ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
            Loading batch records...
          </div>
        ) : filteredBatches.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
            No matching batches found.
          </div>
        ) : (
          filteredBatches.map((batch) => (
            <div
              key={batch.id}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs"
            >
              <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-800">
                      Logger #{batch.logger_number}
                    </span>
                    <h3 className="text-lg font-bold text-slate-900">
                      {batch.batch_name}
                    </h3>
                    {batch.batch_code && (
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">
                        {batch.batch_code}
                      </span>
                    )}
                    {batch.is_active ? (
                      <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-700">
                        ● RECORDING
                      </span>
                    ) : (
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-600">
                        COMPLETED
                      </span>
                    )}
                  </div>

                  {batch.notes && (
                    <p className="mt-2 text-sm text-slate-600">{batch.notes}</p>
                  )}

                  <dl className="mt-4 grid grid-cols-2 gap-3 text-xs sm:grid-cols-3 lg:grid-cols-5">
                    <div>
                      <dt className="text-slate-400">Weight</dt>
                      <dd className="mt-0.5 font-semibold text-slate-800">
                        {batch.weight_kg !== null &&
                        batch.weight_kg !== undefined
                          ? `${batch.weight_kg} kg`
                          : "—"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-400">Start Date</dt>
                      <dd className="mt-0.5 font-semibold text-slate-800">
                        {formatDateTime(batch.started_at)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-400">End Date</dt>
                      <dd className="mt-0.5 font-semibold text-slate-800">
                        {batch.is_active
                          ? "In progress"
                          : formatDateTime(batch.ended_at)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-400">Duration</dt>
                      <dd className="mt-0.5 font-semibold text-slate-800">
                        {formatDuration(batch.started_at, batch.ended_at)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-400">Readings</dt>
                      <dd className="mt-0.5 font-semibold text-slate-800">
                        {batch.readingCount}
                      </dd>
                    </div>
                  </dl>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={() => handleToggleChart(batch.id)}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                  >
                    <ChartIcon className="h-4 w-4" />
                    {expandedBatchId === batch.id ? "Hide Chart" : "View Chart"}
                  </button>

                  <button
                    disabled={
                      exportingId === batch.id || batch.readingCount === 0
                    }
                    onClick={() => handleDownloadCsv(batch)}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-800 disabled:opacity-50"
                  >
                    <Download className="h-4 w-4" />
                    {exportingId === batch.id ? "Exporting..." : "Download CSV"}
                  </button>

                  {!batch.is_active && (
                    <button
                      onClick={() => handleDeleteBatch(batch)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-red-200 px-3 py-2 text-xs font-semibold text-red-600 transition hover:bg-red-50"
                      title="Delete completed batch"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>

              {expandedBatchId === batch.id && (
                <div className="mt-5 border-t border-slate-100 pt-5">
                  <TemperatureChart
                    readings={readingsByBatch[batch.id] || []}
                    title={`Logger #${batch.logger_number} — ${batch.batch_name}${
                      batch.batch_code ? ` (${batch.batch_code})` : ""
                    }`}
                  />
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </main>
  );
}
