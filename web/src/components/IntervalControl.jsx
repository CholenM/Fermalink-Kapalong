import { useState, useEffect } from "react";
import { SlidersHorizontal } from "lucide-react";

const PRESETS = [
  { label: "15 min (Kapalong Prod)", seconds: 900 },
  { label: "5 min", seconds: 300 },
  { label: "1 min (QA / Test)", seconds: 60 },
];

export default function IntervalControl({ intervalSec, onSave, saving }) {
  const [customMin, setCustomMin] = useState(
    String(Math.max(1, Math.round((intervalSec || 900) / 60)))
  );

  useEffect(() => {
    setCustomMin(String(Math.max(1, Math.round((intervalSec || 900) / 60))));
  }, [intervalSec]);

  const handleCustomSubmit = (e) => {
    e.preventDefault();
    const mins = Number(customMin);
    if (Number.isNaN(mins) || mins < 1) {
      alert("Enter an interval of at least 1 minute.");
      return;
    }
    onSave(Math.round(mins * 60));
  };

  return (
    <div className="rounded-2xl border border-amber-200 bg-white p-5 shadow-xs">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="h-4 w-4 text-amber-600" />
          <h3 className="text-sm font-bold text-slate-900">
            Logging Frequency
          </h3>
        </div>
        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-800">
          Dev Only
        </span>
      </div>
      <p className="mt-1 text-xs text-slate-500">
        Syncs automatically to the ESP32-S3 on its next 30s heartbeat.
      </p>

      <div className="mt-3 flex flex-wrap gap-2">
        {PRESETS.map((p) => (
          <button
            key={p.seconds}
            type="button"
            disabled={saving}
            onClick={() => onSave(p.seconds)}
            className={`cursor-pointer rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
              intervalSec === p.seconds
                ? "bg-emerald-700 text-white"
                : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>

      <form onSubmit={handleCustomSubmit} className="mt-3 flex gap-2">
        <input
          type="number"
          min="1"
          step="1"
          value={customMin}
          onChange={(e) => setCustomMin(e.target.value)}
          className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs outline-none focus:border-emerald-600"
          placeholder="Minutes"
        />
        <button
          type="submit"
          disabled={saving}
          className="shrink-0 cursor-pointer rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
        >
          {saving ? "Saving..." : "Apply (min)"}
        </button>
      </form>
    </div>
  );
}
