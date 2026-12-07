import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from "recharts";

export default function TemperatureChart({
  readings,
  title = "Temperature History",
}) {
  const chartData = (readings || []).map((r) => {
    const dt = new Date(r.recorded_at);
    return {
      time: dt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      fullTime: dt.toLocaleString(),
      temperature:
        r.temperature !== null && r.temperature !== undefined
          ? Number(r.temperature)
          : null,
    };
  });

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-bold text-slate-900">{title}</h3>
          <p className="text-xs text-slate-500">
            Raw single-probe temperature readings over time (°C)
          </p>
        </div>
        <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">
          {chartData.length} reading{chartData.length === 1 ? "" : "s"}
        </span>
      </div>

      {chartData.length === 0 ? (
        <div className="flex h-64 items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50 text-sm text-slate-400">
          No recorded readings for this batch yet.
        </div>
      ) : (
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              data={chartData}
              margin={{ top: 8, right: 12, left: -12, bottom: 4 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="time" tick={{ fontSize: 11, fill: "#64748b" }} />
              <YAxis
                domain={["auto", "auto"]}
                tick={{ fontSize: 11, fill: "#64748b" }}
                unit="°C"
              />
              <Tooltip
                labelFormatter={(_, payload) =>
                  payload?.[0]?.payload?.fullTime || ""
                }
                formatter={(value) => [
                  `${Number(value).toFixed(2)}°C`,
                  "Temperature",
                ]}
                contentStyle={{
                  borderRadius: "12px",
                  border: "1px solid #e2e8f0",
                  fontSize: "12px",
                }}
              />
              <Line
                type="monotone"
                dataKey="temperature"
                name="Temperature"
                stroke="#047838"
                strokeWidth={2.5}
                dot={false}
                activeDot={{ r: 5 }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}
