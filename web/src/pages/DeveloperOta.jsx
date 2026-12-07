import { useEffect, useState, useCallback } from "react";
import {
  UploadCloud,
  Rocket,
  Cpu,
  Trash2,
  RefreshCw,
  HardDrive,
  CheckCircle2,
  AlertCircle,
  Clock,
} from "lucide-react";

import { supabase } from "../lib/supabase";
import { formatDateTime, getLoggerConnectionStatus } from "../lib/temperature";

export default function DeveloperOta({ userEmail }) {
  const [releases, setReleases] = useState([]);
  const [loggers, setLoggers] = useState([]);
  const [loading, setLoading] = useState(true);

  // Upload form state
  const [version, setVersion] = useState("");
  const [notes, setNotes] = useState("");
  const [file, setFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [deployingId, setDeployingId] = useState(null);
  const [feedback, setFeedback] = useState("");

  const loadData = useCallback(async () => {
    const [{ data: rels }, { data: logs }] = await Promise.all([
      supabase
        .from("firmware_releases")
        .select("*")
        .order("created_at", { ascending: false }),
      supabase
        .from("loggers")
        .select("*")
        .order("logger_number", { ascending: true }),
    ]);
    if (rels) setReleases(rels);
    if (logs) setLoggers(logs);
    setLoading(false);
  }, []);

  useEffect(() => {
    loadData();
    const ch = supabase
      .channel("kapalong-ota-live")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "loggers" },
        () => loadData()
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "firmware_releases" },
        () => loadData()
      )
      .subscribe();

    return () => {
      supabase.removeChannel(ch);
    };
  }, [loadData]);

  const handleUploadRelease = async (e) => {
    e.preventDefault();
    setFeedback("");

    const cleanVer = version.trim().replace(/^v/i, "");
    if (!cleanVer) {
      alert("Enter a firmware version (e.g. 1.0.1).");
      return;
    }
    if (!file || !file.name.toLowerCase().endsWith(".bin")) {
      alert("Select a compiled ESP32-S3 .bin firmware file.");
      return;
    }

    setUploading(true);
    try {
      const storagePath = `esp32s3/fermalink-kapalong-v${cleanVer}-${Date.now()}.bin`;

      const { error: upErr } = await supabase.storage
        .from("firmware")
        .upload(storagePath, file, {
          contentType: "application/octet-stream",
          upsert: false,
        });

      if (upErr) throw upErr;

      const { data: pubData } = supabase.storage
        .from("firmware")
        .getPublicUrl(storagePath);

      const { error: dbErr } = await supabase.from("firmware_releases").insert({
        version: cleanVer,
        notes: notes.trim(),
        file_path: storagePath,
        download_url: pubData.publicUrl,
        file_size_bytes: file.size,
        created_by: userEmail || "developer",
      });

      if (dbErr) throw dbErr;

      setVersion("");
      setNotes("");
      setFile(null);
      setFeedback(`Uploaded firmware v${cleanVer} successfully.`);
      await loadData();
    } catch (err) {
      alert(`Upload failed: ${err.message}`);
    } finally {
      setUploading(false);
    }
  };

  const handleDeployToLogger = async (loggerId, release) => {
    setDeployingId(`${loggerId}-${release.id}`);
    const { error } = await supabase
      .from("loggers")
      .update({
        target_firmware_id: release.id,
        ota_status: "queued",
        ota_message: `Queued v${release.version}`,
        ota_updated_at: new Date().toISOString(),
      })
      .eq("id", loggerId);

    if (error) {
      alert(`Failed to queue OTA: ${error.message}`);
    } else {
      setFeedback(
        `Queued v${release.version}. The ESP32-S3 will download & reboot on its next heartbeat.`
      );
      await loadData();
    }
    setDeployingId(null);
  };

  const handleDeployAll = async (release) => {
    if (
      !window.confirm(
        `Deploy firmware v${release.version} to ALL ${loggers.length} Kapalong ESP32-S3 loggers?`
      )
    ) {
      return;
    }
    setDeployingId(`all-${release.id}`);
    const { error } = await supabase
      .from("loggers")
      .update({
        target_firmware_id: release.id,
        ota_status: "queued",
        ota_message: `Queued v${release.version}`,
        ota_updated_at: new Date().toISOString(),
      })
      .neq("id", "00000000-0000-0000-0000-000000000000");

    if (error) {
      alert(`Fleet deploy failed: ${error.message}`);
    } else {
      setFeedback(`Queued v${release.version} for all loggers.`);
      await loadData();
    }
    setDeployingId(null);
  };

  const handleDeleteRelease = async (release) => {
    if (!window.confirm(`Delete firmware release v${release.version}?`)) return;
    await supabase.storage.from("firmware").remove([release.file_path]);
    await supabase.from("firmware_releases").delete().eq("id", release.id);
    await loadData();
  };

  const latestRelease = releases[0] || null;

  return (
    <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-amber-800">
            <Cpu className="h-3.5 w-3.5" />
            Developer Only — Hidden from Client View
          </span>
          <h2 className="mt-2 text-2xl font-bold text-slate-900 sm:text-3xl">
            ESP32-S3 OTA Firmware &amp; Fleet Manager
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Upload compiled Arduino IDE{" "}
            <code className="rounded bg-slate-100 px-1">.bin</code> builds and
            push Over-The-Air updates to Kapalong loggers remotely.
          </p>
        </div>

        <button
          onClick={loadData}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh Fleet
        </button>
      </div>

      {feedback && (
        <div className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
          {feedback}
        </div>
      )}

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Upload New Firmware Binary */}
        <section className="rounded-2xl border border-amber-200 bg-white p-5 shadow-xs">
          <div className="flex items-center gap-2">
            <UploadCloud className="h-5 w-5 text-amber-600" />
            <h3 className="text-base font-bold text-slate-900">
              Upload Firmware (.bin)
            </h3>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            In Arduino IDE: bump{" "}
            <code className="rounded bg-slate-100 px-1">FIRMWARE_VERSION</code>{" "}
            in <code className="rounded bg-slate-100 px-1">config.h</code>, then
            run <strong>Sketch → Export Compiled Binary</strong> and upload the{" "}
            <code className="rounded bg-slate-100 px-1">.ino.bin</code> file.
          </p>

          <form onSubmit={handleUploadRelease} className="mt-4 space-y-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Version *
              </label>
              <input
                type="text"
                required
                value={version}
                onChange={(e) => setVersion(e.target.value)}
                placeholder="e.g. 1.0.1"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Release Notes
              </label>
              <textarea
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Experimental feature or bug fix summary..."
                className="mt-1 w-full resize-none rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Compiled ESP32-S3 Binary (.bin) *
              </label>
              <input
                type="file"
                accept=".bin"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
                className="mt-1 block w-full text-xs text-slate-600 file:mr-3 file:cursor-pointer file:rounded-lg file:border-0 file:bg-emerald-50 file:px-3 file:py-2 file:text-xs file:font-semibold file:text-emerald-700 hover:file:bg-emerald-100"
              />
            </div>

            <button
              type="submit"
              disabled={uploading}
              className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-800 disabled:opacity-50"
            >
              <UploadCloud className="h-4 w-4" />
              {uploading ? "Uploading to Supabase..." : "Publish Release"}
            </button>
          </form>
        </section>

        {/* Fleet Status & Per-Device OTA Push */}
        <section className="space-y-4 lg:col-span-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-bold text-slate-900">
                ESP32-S3 Fleet Status
              </h3>
              {latestRelease && loggers.length > 0 && (
                <button
                  disabled={deployingId === `all-${latestRelease.id}`}
                  onClick={() => handleDeployAll(latestRelease)}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-bold text-slate-950 transition hover:bg-amber-400 disabled:opacity-50"
                >
                  <Rocket className="h-3.5 w-3.5" />
                  Deploy v{latestRelease.version} to All Loggers
                </button>
              )}
            </div>

            {loading ? (
              <p className="mt-4 text-sm text-slate-500">Loading loggers...</p>
            ) : (
              <div className="mt-4 space-y-3">
                {loggers.map((l) => {
                  const conn = getLoggerConnectionStatus(l);
                  return (
                    <div
                      key={l.id}
                      className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-slate-900">
                            Logger #{l.logger_number}
                          </span>
                          <span className="rounded-md bg-emerald-100 px-2 py-0.5 text-xs font-bold text-emerald-800">
                            v{l.firmware_version || "1.0.0"}
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                              conn.online
                                ? "bg-emerald-50 text-emerald-700"
                                : "bg-slate-200 text-slate-600"
                            }`}
                          >
                            {conn.online ? "Online" : "Offline"}
                          </span>
                          <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                            <HardDrive className="h-3 w-3" />
                            SD: {l.sd_ok ? `${l.sd_buffered_count} Q` : "None"}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          {l.ota_status === "updated" ? (
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                          ) : l.ota_status === "failed" ? (
                            <AlertCircle className="h-3.5 w-3.5 text-red-600" />
                          ) : (
                            <Clock className="h-3.5 w-3.5 text-slate-400" />
                          )}
                          <span>
                            OTA:{" "}
                            <strong className="uppercase text-slate-700">
                              {l.ota_status || "idle"}
                            </strong>
                            {l.ota_message ? ` — ${l.ota_message}` : ""}
                          </span>
                        </div>
                      </div>

                      {latestRelease && (
                        <button
                          disabled={
                            deployingId === `${l.id}-${latestRelease.id}` ||
                            l.firmware_version === latestRelease.version
                          }
                          onClick={() =>
                            handleDeployToLogger(l.id, latestRelease)
                          }
                          className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-40"
                        >
                          <Rocket className="h-3.5 w-3.5" />
                          {l.firmware_version === latestRelease.version
                            ? "Up to date"
                            : `Push v${latestRelease.version}`}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Release History */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <h3 className="text-base font-bold text-slate-900">
              Published Firmware Releases
            </h3>
            {releases.length === 0 ? (
              <p className="mt-3 text-sm text-slate-500">
                No firmware releases uploaded yet.
              </p>
            ) : (
              <div className="mt-4 space-y-2.5">
                {releases.map((rel) => (
                  <div
                    key={rel.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 px-4 py-3 text-sm"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-slate-900">
                          v{rel.version}
                        </span>
                        <span className="text-xs text-slate-400">
                          {rel.file_size_bytes
                            ? `${(rel.file_size_bytes / 1024).toFixed(0)} KB`
                            : ""}
                        </span>
                        <span className="text-xs text-slate-400">
                          · {formatDateTime(rel.created_at)}
                        </span>
                      </div>
                      {rel.notes && (
                        <p className="mt-0.5 text-xs text-slate-600">
                          {rel.notes}
                        </p>
                      )}
                    </div>

                    <button
                      onClick={() => handleDeleteRelease(rel)}
                      className="cursor-pointer rounded-lg border border-red-200 p-2 text-red-600 hover:bg-red-50"
                      title="Delete release"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
