import { useState } from "react";
import { X, Plus } from "lucide-react";

export default function AddLoggerModal({ nextNumber, onClose, onAddLogger }) {
  const [loggerNumber, setLoggerNumber] = useState(String(nextNumber || 1));
  const [intervalSec, setIntervalSec] = useState("900");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    const num = Number(loggerNumber);
    const interval = Number(intervalSec);
    if (!Number.isInteger(num) || num < 1) {
      setError("Logger # must be a positive whole number.");
      return;
    }
    if (Number.isNaN(interval) || interval < 10) {
      setError("Logging interval must be at least 10 seconds.");
      return;
    }

    setSubmitting(true);
    try {
      await onAddLogger({ loggerNumber: num, intervalSec: interval });
      onClose();
    } catch (err) {
      setError(err.message || "Unable to register logger.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
      <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-amber-700">
              Developer Action
            </p>
            <h2 className="mt-0.5 text-xl font-bold text-slate-900">
              Register ESP32-S3 Logger
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-full p-2 text-slate-400 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label className="block text-sm font-semibold text-slate-700">
              Logger #
            </label>
            <input
              type="number"
              min="1"
              value={loggerNumber}
              onChange={(e) => setLoggerNumber(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-600"
            />
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-700">
              Default Logging Interval
            </label>
            <select
              value={intervalSec}
              onChange={(e) => setIntervalSec(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-emerald-600"
            >
              <option value="900">15 minutes (Kapalong Production)</option>
              <option value="300">5 minutes</option>
              <option value="60">1 minute (QA / Testing)</option>
            </select>
          </div>

          <p className="text-xs text-slate-500">
            A unique <code className="rounded bg-slate-100 px-1">DEVICE_KEY</code>{" "}
            is generated automatically. Copy it from the Logger Detail view into{" "}
            <code className="rounded bg-slate-100 px-1">config.h</code> before
            flashing the ESP32-S3.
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
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              {submitting ? "Adding..." : "Register Logger"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
