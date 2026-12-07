#include "local_portal.h"
#include "config.h"
#include "cloud_sync.h"
#include "sd_storage.h"

#include <WiFi.h>
#include <WebServer.h>
#include <DNSServer.h>
#include <SD.h>
#include <ArduinoJson.h>

static WebServer server(80);
static DNSServer dnsServer;
static const byte DNS_PORT = 53;

static SensorReading cachedReading;

// ============================================================================
// Embedded Mobile-First Local Offline Dashboard (served directly by ESP32-S3)
// Auto-opens when farmers connect via NFC tap or QR code scan.
// ============================================================================

static const char LOCAL_DASHBOARD_HTML[] PROGMEM = R"rawliteral(
<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Fermalink Kapalong — Local Logger</title>
<style>
  :root{--em:#047838;--bg:#f4f6f4;--card:#fff;--bd:#e2e8f0;--tx:#0f172a;--mu:#64748b;--rd:#dc2626;--am:#d97706}
  *{box-sizing:border-box;font-family:system-ui,-apple-system,sans-serif}
  body{margin:0;background:var(--bg);color:var(--tx);padding-bottom:32px}
  header{background:var(--em);color:#fff;padding:14px 16px;display:flex;justify-content:space-between;align-items:center}
  header h1{margin:0;font-size:18px;letter-spacing:.3px}
  .pill{background:rgba(255,255,255,.18);padding:4px 10px;border-radius:99px;font-size:12px;font-weight:700}
  main{max-width:520px;margin:14px auto;padding:0 12px;display:flex;flex-direction:column;gap:12px}
  .card{background:var(--card);border:1px solid var(--bd);border-radius:16px;padding:16px}
  .lbl{font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.6px;color:var(--mu)}
  .temp{font-size:48px;font-weight:900;line-height:1.1;margin:6px 0}
  .row{display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap}
  .grid3{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:12px}
  .stat{background:#f8fafc;border:1px solid var(--bd);border-radius:12px;padding:10px;text-align:center}
  .stat b{display:block;font-size:16px;margin-top:4px}
  .badge{display:inline-block;padding:4px 10px;border-radius:99px;font-size:12px;font-weight:700}
  .ok{background:#ecfdf5;color:var(--em)} .warn{background:#fffbeb;color:var(--am)} .err{background:#fef2f2;color:var(--rd)}
  input,textarea{width:100%;padding:10px 12px;border:1px solid #cbd5e1;border-radius:10px;font-size:14px;margin-top:4px}
  label{display:block;font-size:12px;font-weight:600;color:#334155;margin-top:10px}
  button,.btn{display:inline-flex;justify-content:center;align-items:center;width:100%;padding:11px 14px;border:0;border-radius:12px;font-size:14px;font-weight:700;cursor:pointer;text-decoration:none;margin-top:10px}
  .btn-p{background:var(--em);color:#fff} .btn-r{background:var(--rd);color:#fff} .btn-o{background:#fff;color:var(--tx);border:1px solid #cbd5e1}
  .msg{font-size:12px;margin-top:8px;color:var(--em);font-weight:600}
</style>
</head>
<body>
<header>
  <div>
    <h1>FERMALINK KAPALONG</h1>
    <div style="font-size:12px;opacity:.85" id="hdrSub">Local Offline Dashboard</div>
  </div>
  <span class="pill" id="netBadge">LOCAL</span>
</header>
<main>
  <div class="card">
    <div class="row">
      <span class="lbl">Live Temperature</span>
      <span class="badge ok" id="trendBadge">— STABLE</span>
    </div>
    <div class="temp" id="tempVal">--.-- °C</div>
    <div class="row" style="font-size:12px;color:var(--mu)">
      <span id="clockVal">Time: --:--</span>
      <span id="intVal">Interval: 15 min</span>
    </div>
    <div class="grid3">
      <div class="stat"><span class="lbl">Min</span><b id="minVal">--.-°C</b></div>
      <div class="stat"><span class="lbl">Max</span><b id="maxVal">--.-°C</b></div>
      <div class="stat"><span class="lbl">SD Queue</span><b id="sdVal">--</b></div>
    </div>
  </div>

  <div class="card" id="batchCard">
    <div class="row">
      <span class="lbl">Batch / Session Logging</span>
      <span class="badge" id="batchBadge">IDLE</span>
    </div>
    <div id="activeBatchBox" style="display:none;margin-top:10px">
      <div style="font-size:18px;font-weight:800" id="bName"></div>
      <div style="font-size:13px;color:var(--mu)" id="bCode"></div>
      <a class="btn btn-o" href="/api/csv">Download Batch CSV from SD Card</a>
      <button class="btn-r" onclick="stopBatch()">Stop Logging Batch</button>
    </div>
    <form id="startBatchForm" onsubmit="startBatch(event)" style="display:none;margin-top:6px">
      <label>Batch Name *<input name="batch_name" required placeholder="e.g. Kapalong Batch 01"></label>
      <label>Batch Code<input name="batch_code" placeholder="e.g. KPL-2026-01"></label>
      <label>Weight (kg)<input name="weight_kg" type="number" step="0.01" min="0" placeholder="e.g. 150"></label>
      <label>Notes<textarea name="notes" rows="2" placeholder="Optional harvest / fermentation notes"></textarea></label>
      <button class="btn-p" type="submit">Start Batch Logging</button>
    </form>
    <div class="msg" id="batchMsg"></div>
  </div>

  <div class="card">
    <span class="lbl">Cooperative Wi-Fi (Cloud Sync &amp; OTA)</span>
    <div style="font-size:12px;color:var(--mu);margin-top:4px" id="wifiInfo">Checking Wi-Fi...</div>
    <form onsubmit="saveWifi(event)">
      <label>Wi-Fi Network Name (SSID)<input id="ssid" required placeholder="Cooperative Wi-Fi SSID"></label>
      <label>Wi-Fi Password<input id="pass" type="password" placeholder="Password"></label>
      <button class="btn-o" type="submit">Save &amp; Connect to Cloud</button>
    </form>
    <div class="msg" id="wifiMsg"></div>
  </div>
</main>
<script>
// Auto-sync ESP32-S3 clock from farmer's phone on open (fixes offline timestamps)
fetch('/api/sync-time',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({epoch:Math.floor(Date.now()/1000)})}).catch(()=>{});

async function refresh(){
  try{
    const r = await fetch('/api/status');
    const d = await r.json();
    document.getElementById('hdrSub').textContent = 'Logger #' + d.logger_number + ' · v' + d.firmware_version;
    document.getElementById('netBadge').textContent = d.cloud_online ? 'CLOUD ONLINE' : 'LOCAL ONLY';
    document.getElementById('tempVal').textContent = d.probe_ok ? Number(d.temperature).toFixed(2) + ' °C' : 'ERR (No Probe)';
    document.getElementById('tempVal').style.color = d.probe_ok ? '#0f172a' : '#dc2626';
    const tb = document.getElementById('trendBadge');
    const arrow = d.trend === 'RISING' ? '↑ ' : d.trend === 'FALLING' ? '↓ ' : '→ ';
    tb.textContent = d.probe_ok ? (arrow + d.trend) : 'DISCONNECTED';
    tb.className = 'badge ' + (d.probe_ok ? (d.trend==='RISING'?'warn':'ok') : 'err');
    document.getElementById('clockVal').textContent = 'Time: ' + d.time;
    document.getElementById('intVal').textContent = 'Interval: ' + Math.round(d.interval_sec/60) + ' min';
    document.getElementById('minVal').textContent = d.has_stats ? Number(d.session_min).toFixed(1)+'°C' : '--.-°C';
    document.getElementById('maxVal').textContent = d.has_stats ? Number(d.session_max).toFixed(1)+'°C' : '--.-°C';
    document.getElementById('sdVal').textContent = d.sd_ready ? (d.sd_queued + ' queued') : 'NO SD';

    const bb = document.getElementById('batchBadge');
    if(d.batch_active){
      bb.textContent = '● RECORDING'; bb.className = 'badge ok';
      document.getElementById('activeBatchBox').style.display = 'block';
      document.getElementById('startBatchForm').style.display = 'none';
      document.getElementById('bName').textContent = d.batch_name || 'Active Batch';
      document.getElementById('bCode').textContent = d.batch_code ? ('Code: ' + d.batch_code) : '';
    } else {
      bb.textContent = 'IDLE'; bb.className = 'badge warn';
      document.getElementById('activeBatchBox').style.display = 'none';
      document.getElementById('startBatchForm').style.display = 'block';
    }
    document.getElementById('wifiInfo').textContent = d.wifi_connected
      ? ('Connected to ' + d.saved_ssid + ' (' + d.sta_ip + ')')
      : (d.saved_ssid ? ('Configured: ' + d.saved_ssid + ' (offline — saving to SD)') : 'Not configured — operating offline with SD card');
  }catch(e){}
}

async function startBatch(e){
  e.preventDefault();
  const fd = new FormData(e.target);
  const body = Object.fromEntries(fd.entries());
  const r = await fetch('/api/batch/start',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const d = await r.json();
  document.getElementById('batchMsg').textContent = d.ok ? 'Batch started! Recording to SD & Cloud.' : 'Error starting batch.';
  e.target.reset();
  refresh();
}

async function stopBatch(){
  if(!confirm('Stop recording the active batch?')) return;
  await fetch('/api/batch/stop',{method:'POST'});
  document.getElementById('batchMsg').textContent = 'Batch stopped.';
  refresh();
}

async function saveWifi(e){
  e.preventDefault();
  const ssid = document.getElementById('ssid').value.trim();
  const pass = document.getElementById('pass').value;
  await fetch('/api/wifi',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ssid,pass})});
  document.getElementById('wifiMsg').textContent = 'Wi-Fi saved! Connecting in background...';
  setTimeout(refresh, 3000);
}

refresh();
setInterval(refresh, 3000);
</script>
</body>
</html>
)rawliteral";

static void handleRoot() {
  server.send(200, "text/html", LOCAL_DASHBOARD_HTML);
}

static void handleCaptiveRedirect() {
  server.sendHeader("Location", String("http://") + WiFi.softAPIP().toString() + "/", true);
  server.send(302, "text/plain", "");
}

static void handleApiStatus() {
  const CloudState& cloud = getCloudState();
  JsonDocument doc;

  doc["logger_number"]    = LOGGER_NUMBER;
  doc["firmware_version"] = FIRMWARE_VERSION;
  doc["probe_ok"]         = cachedReading.probeOk;
  if (cachedReading.probeOk) doc["temperature"] = cachedReading.temperature;
  else doc["temperature"] = nullptr;

  doc["trend"]        = cachedReading.trendText;
  doc["has_stats"]    = cachedReading.hasSessionStats;
  doc["session_min"]  = cachedReading.sessionMin;
  doc["session_max"]  = cachedReading.sessionMax;
  doc["time"]         = getCurrentTimeHHMM();
  doc["interval_sec"] = cloud.loggingIntervalSec;
  doc["wifi_connected"] = cloud.wifiConnected;
  doc["cloud_online"]   = cloud.cloudOnline;
  doc["saved_ssid"]     = getSavedWifiSsid();
  doc["sta_ip"]         = cloud.wifiConnected ? WiFi.localIP().toString() : "";
  doc["sd_ready"]       = cloud.sdReady;
  doc["sd_queued"]      = cloud.sdBufferedCount;
  doc["batch_active"]   = cloud.batchActive;
  doc["batch_name"]     = cloud.activeBatchName;
  doc["batch_code"]     = cloud.activeBatchCode;

  String out;
  serializeJson(doc, out);
  server.send(200, "application/json", out);
}

static void handleApiSyncTime() {
  if (!server.hasArg("plain")) {
    server.send(400, "application/json", "{\"ok\":false}");
    return;
  }
  JsonDocument doc;
  if (deserializeJson(doc, server.arg("plain"))) {
    server.send(400, "application/json", "{\"ok\":false}");
    return;
  }
  uint64_t epoch = doc["epoch"] | 0ULL;
  bool ok = syncClockFromEpoch(epoch);
  server.send(200, "application/json", ok ? "{\"ok\":true}" : "{\"ok\":false}");
}

static void handleApiBatchStart() {
  if (!server.hasArg("plain")) {
    server.send(400, "application/json", "{\"ok\":false}");
    return;
  }
  JsonDocument doc;
  if (deserializeJson(doc, server.arg("plain"))) {
    server.send(400, "application/json", "{\"ok\":false}");
    return;
  }
  String name = String(doc["batch_name"] | "");
  name.trim();
  if (name.length() == 0) {
    server.send(400, "application/json", "{\"ok\":false,\"error\":\"batch_name required\"}");
    return;
  }
  String code   = String(doc["batch_code"] | "");
  String weight = String(doc["weight_kg"] | "");
  String notes  = String(doc["notes"] | "");

  startLocalBatch(name, code, weight, notes);
  server.send(200, "application/json", "{\"ok\":true}");
}

static void handleApiBatchStop() {
  stopLocalBatch();
  server.send(200, "application/json", "{\"ok\":true}");
}

static void handleApiWifi() {
  if (!server.hasArg("plain")) {
    server.send(400, "application/json", "{\"ok\":false}");
    return;
  }
  JsonDocument doc;
  if (deserializeJson(doc, server.arg("plain"))) {
    server.send(400, "application/json", "{\"ok\":false}");
    return;
  }
  String ssid = String(doc["ssid"] | "");
  String pass = String(doc["pass"] | "");
  ssid.trim();
  if (ssid.length() == 0) {
    server.send(400, "application/json", "{\"ok\":false}");
    return;
  }
  saveWifiCredentials(ssid, pass);
  server.send(200, "application/json", "{\"ok\":true}");
}

static void handleApiCsv() {
  String path = sdGetBatchCsvPath();
  if (!isSdReady() || !SD.exists(path.c_str())) {
    server.send(404, "text/plain", "No local CSV recorded on SD card yet.");
    return;
  }
  File f = SD.open(path.c_str(), FILE_READ);
  if (!f) {
    server.send(500, "text/plain", "Unable to open CSV file on SD card.");
    return;
  }
  server.sendHeader("Content-Disposition",
                    "attachment; filename=\"Fermalink_Kapalong_Logger" + String(LOGGER_NUMBER) + ".csv\"");
  server.streamFile(f, "text/csv");
  f.close();
}

void initLocalPortal() {
  // Captive portal DNS: redirect all hostnames to the ESP32-S3 SoftAP IP
  dnsServer.start(DNS_PORT, "*", WiFi.softAPIP());

  server.on("/", HTTP_GET, handleRoot);
  server.on("/api/status", HTTP_GET, handleApiStatus);
  server.on("/api/sync-time", HTTP_POST, handleApiSyncTime);
  server.on("/api/batch/start", HTTP_POST, handleApiBatchStart);
  server.on("/api/batch/stop", HTTP_POST, handleApiBatchStop);
  server.on("/api/wifi", HTTP_POST, handleApiWifi);
  server.on("/api/csv", HTTP_GET, handleApiCsv);

  // Android / iOS / Windows captive portal detection routes
  server.on("/generate_204", HTTP_GET, handleCaptiveRedirect);
  server.on("/hotspot-detect.html", HTTP_GET, handleCaptiveRedirect);
  server.on("/fwlink", HTTP_GET, handleCaptiveRedirect);
  server.on("/ncsi.txt", HTTP_GET, handleCaptiveRedirect);
  server.onNotFound(handleCaptiveRedirect);

  server.begin();
  Serial.println("[PORTAL] Local offline dashboard & Captive Portal started on http://192.168.4.1");
}

void handleLocalPortal(const SensorReading& latestReading) {
  cachedReading = latestReading;
  dnsServer.processNextRequest();
  server.handleClient();
}
