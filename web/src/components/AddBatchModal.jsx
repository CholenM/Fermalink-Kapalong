import { useState } from "react";
import { X, Play } from "lucide-react";

function getLocalDateTimeInputValue(date = new Date()) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate()
  )}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export default function AddBatchModal({
  loggers,
  defaultLoggerId,
  onClose,
  onStartBatch,
}) {
  const availableLoggers = loggers.filter((l) => !l.active_batch_id);
  const initialId =
    availableLoggers.find((l) => l.id === defaultLoggerId)?.id ||
    availableLoggers[0]?.id ||
    "";

  const [loggerId, setLoggerId] = useState(initialId);
  const [batchName, setBatchName] = useState("");
  const [batchCode, setBatchCode] = useState("");
  const [weightKg, setWeightKg] = useState("");
  const [startDate, setStartDate] = useState(() =>
    getLocalDateTimeInputValue()
  );
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    const selectedLogger = loggers.find((l) => l.id === loggerId);
    if (!selectedLogger) {
      setError("Please select an available Logger #.");
      return;
    }
    if (!batchName.trim()) {
      setError("Please enter a Batch Name.");
      return;
    }

    let parsedWeight = null;
    if (weightKg.trim() !== "") {
      parsedWeight = Number(weightKg);
      if (Number.isNaN(parsedWeight) || parsedWeight < 0) {
        setError("Please enter a valid Weight (kg).");
        return;
      }
    }

    const parsedStart = new Date(startDate);
    if (!startDate || Number.isNaN(parsedStart.getTime())) {
      setError("Please select a valid Start Date.");
      return;
    }

    setSubmitting(true);
    try {
      await onStartBatch({
        logger: selectedLogger,
        batchName: batchName.trim(),
        batchCode: batchCode.trim(),
        weightKg: parsedWeight,
        startedAt: parsedStart.toISOString(),
        notes: notes.trim(),
      });
      onClose();
    } catch (err) {
      setError(err.message || "Unable to start batch logging.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
      <div className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">
              Kapalong Cooperative
            </p>
            <h2 className="mt-0.5 text-xl font-bold text-slate-900">
              Start New Batch
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-full p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {availableLoggers.length === 0 ? (
          <div className="mt-5 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
            All registered loggers currently have an active batch. Stop an
            active batch or register a new Logger # first.
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div>
              <label className="block text-sm font-semibold text-slate-700">
                Logger #
              </label>
              <select
                value={loggerId}
                onChange={(e) => setLoggerId(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-emerald-600"
              >
                {availableLoggers.map((l) => (
                  <option key={l.id} value={l.id}>
                    Logger #{l.logger_number}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-sm font-semibold text-slate-700">
                  Batch Name *
                </label>
                <input
                  type="text"
                  value={batchName}
                  onChange={(e) => setBatchName(e.target.value)}
                  placeholder="e.g. Kapalong Batch 01"
                  className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-600"
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-slate-700">
                  Batch Code
                </label>
                <input
                  type="text"
                  value={batchCode}
                  onChange={(e) => setBatchCode(e.target.value)}
                  placeholder="e.g. KPL-2026-001"
                  className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-600"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-sm font-semibold text-slate-700">
                  Weight (kg)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={weightKg}
                  onChange={(e) => setWeightKg(e.target.value)}
                  placeholder="e.g. 120.5"
                  className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-600"
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-slate-700">
                  Start Date
                </label>
                <input
                  type="datetime-local"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-600"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-700">
                Notes
              </label>
              <textarea
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional cooperative notes, box location, harvest details..."
                className="mt-1.5 w-full resize-none rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-600"
              />
            </div>

            <p className="text-xs text-slate-400">
              End Date will be recorded automatically when you stop logging this
              batch.
            </p>

            {error && (
              <p className="rounded-xl bg-red-50 px-3.5 py-2 text-sm font-medium text-red-600">
                {error}
              </p>
            )}

            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="cursor-pointer rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-800 disabled:opacity-50"
              >
                <Play className="h-4 w-4" />
                {submitting ? "Starting..." : "Start Logging"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
