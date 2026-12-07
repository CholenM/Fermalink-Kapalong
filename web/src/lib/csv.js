function escapeCsv(value) {
  const str = String(value ?? "").replace(/"/g, '""');
  return `"${str}"`;
}

export function downloadBatchCsv(batch, readings) {
  if (!readings || readings.length === 0) {
    alert("This batch has no logged temperature readings yet.");
    return;
  }

  const headers = [
    "Logger #",
    "Batch Name",
    "Batch Code",
    "Weight (kg)",
    "Start Date",
    "End Date",
    "Notes",
    "Date",
    "Time",
    "Temperature (C)",
  ];

  const batchStartStr = batch.started_at
    ? new Date(batch.started_at).toLocaleString()
    : "";
  const batchEndStr = batch.ended_at
    ? new Date(batch.ended_at).toLocaleString()
    : "In progress";

  const rows = readings.map((r) => {
    const dt = new Date(r.recorded_at);
    return [
      `Logger #${batch.logger_number}`,
      batch.batch_name || "",
      batch.batch_code || "",
      batch.weight_kg ?? "",
      batchStartStr,
      batchEndStr,
      batch.notes || "",
      dt.toLocaleDateString(),
      dt.toLocaleTimeString(),
      r.temperature ?? "",
    ];
  });

  const csvContent = [headers, ...rows]
    .map((row) => row.map(escapeCsv).join(","))
    .join("\n");

  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  const safeCode = (batch.batch_code || batch.batch_name || "batch").replace(
    /[^a-zA-Z0-9_-]+/g,
    "_"
  );
  link.href = url;
  link.download = `Fermalink_Kapalong_Logger${batch.logger_number}_${safeCode}.csv`;

  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
