#include "cloud_sync.h"
#include "config.h"
#include "sd_storage.h"

#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <ArduinoJson.h>
#include <Preferences.h>
#include <time.h>
#include <sys/time.h>

static Preferences wifiPrefs;
static String savedSsid = "";
static String savedPass = "";

static CloudState state = {
  false,
  false,
  false,
  DEFAULT_LOGGING_INTERVAL_SEC,
  false,
  "",
  "",
  "",
  "",
  "",
  "--:--",
  false,
  0,
  false,
  "",
  ""
};

static unsigned long lastReconnectAttemptMs = 0;

// ============================================================================
// Time Helpers (NTP + Phone Clock Sync Fallback)
// ============================================================================

static void initNtpTime() {
  configTime(GMT_OFFSET_SEC, DAYLIGHT_OFFSET_SEC, NTP_SERVER);
  struct tm timeinfo;
  unsigned long start = millis();
  while (!getLocalTime(&timeinfo)) {
    if (millis() - start > 5000) {
      Serial.println("[TIME] NTP timeout; waiting for Wi-Fi or phone clock sync.");
      return;
    }
    delay(200);
  }
  state.timeReady = true;
  Serial.printf("[TIME] NTP synced: %s\n", getCurrentIsoTimestamp().c_str());
}

bool syncClockFromEpoch(uint64_t epochSec) {
  if (epochSec < 1700000000ULL) return false; // Sanity check (>= late 2023)
  struct timeval tv;
  tv.tv_sec = (time_t)epochSec;
  tv.tv_usec = 0;
  settimeofday(&tv, nullptr);
  setenv("TZ", "PST-8", 1); // Philippines GMT+8
  tzset();
  state.timeReady = true;
  Serial.printf("[TIME] Clock synced from phone: %s\n", getCurrentIsoTimestamp().c_str());
  return true;
}

String getCurrentTimeHHMM() {
  struct tm timeinfo;
  if (!getLocalTime(&timeinfo)) {
    return "--:--";
  }
  if (timeinfo.tm_year + 1900 < 2023) {
    return "--:--";
  }
  state.timeReady = true;
  char buf[8];
  strftime(buf, sizeof(buf), "%H:%M", &timeinfo);
  return String(buf);
}

String getCurrentIsoTimestamp() {
  struct tm timeinfo;
  if (!getLocalTime(&timeinfo)) {
    return "";
  }
  if (timeinfo.tm_year + 1900 < 2023) {
    return "";
  }
  state.timeReady = true;
  char buf[32];
  strftime(buf, sizeof(buf), "%Y-%m-%dT%H:%M:%S+08:00", &timeinfo);
  return String(buf);
}

// ============================================================================
// Dual-Mode Wi-Fi (Permanent Local AP for NFC/QR + Non-Blocking STA)
// ============================================================================

String getLocalApSsid() {
  return String("Fermalink-Kapalong-") + String(LOGGER_NUMBER);
}

String getSavedWifiSsid() {
  return savedSsid;
}

void saveWifiCredentials(const String& ssid, const String& password) {
  savedSsid = ssid;
  savedPass = password;

  wifiPrefs.begin("fermalink_wifi", false);
  wifiPrefs.putString("ssid", savedSsid);
  wifiPrefs.putString("pass", savedPass);
  wifiPrefs.end();

  Serial.printf("[WIFI] Saved farm Wi-Fi: %s\n", savedSsid.c_str());
  if (savedSsid.length() > 0) {
    WiFi.begin(savedSsid.c_str(), savedPass.c_str());
  }
}

void initCloudSync() {
  // Restore any active local batch from SD card across power cuts
  LocalBatchMeta meta;
  if (sdLoadLocalBatch(meta) && meta.active) {
    state.batchActive       = true;
    state.activeBatchName   = meta.batchName;
    state.activeBatchCode   = meta.batchCode;
    state.activeBatchWeight = meta.weightKg;
    state.activeBatchNotes  = meta.notes;
    Serial.printf("[BATCH] Restored active local batch from SD: %s\n", meta.batchName.c_str());
  }

  state.sdReady = isSdReady();
  state.sdBufferedCount = getSdQueuedCount();

  // Load saved farm Wi-Fi credentials from NVS
  wifiPrefs.begin("fermalink_wifi", true);
  savedSsid = wifiPrefs.getString("ssid", "");
  savedPass = wifiPrefs.getString("pass", "");
  wifiPrefs.end();

  // Always run AP+STA so farmers can connect via NFC/QR even without internet
  WiFi.mode(WIFI_AP_STA);
  WiFi.setAutoReconnect(true);

  String apSsid = getLocalApSsid();
  WiFi.softAP(apSsid.c_str(), LOCAL_AP_PASSWORD);
  Serial.printf("[AP] Local hotspot active: SSID=%s  IP=%s\n",
                apSsid.c_str(), WiFi.softAPIP().toString().c_str());

  if (savedSsid.length() > 0) {
    Serial.printf("[WIFI] Connecting to farm Wi-Fi: %s\n", savedSsid.c_str());
    WiFi.begin(savedSsid.c_str(), savedPass.c_str());

    unsigned long start = millis();
    while (WiFi.status() != WL_CONNECTED && millis() - start < 8000) {
      delay(200);
    }

    if (WiFi.status() == WL_CONNECTED) {
      state.wifiConnected = true;
      Serial.printf("[WIFI] Connected! IP: %s\n", WiFi.localIP().toString().c_str());
      initNtpTime();
    } else {
      state.wifiConnected = false;
      Serial.println("[WIFI] Farm Wi-Fi unreachable; running in offline SD + Local AP mode.");
    }
  } else {
    Serial.println("[WIFI] No farm Wi-Fi configured yet. Connect to local AP to set up.");
  }
}

void handleWiFiReconnect() {
  bool nowConnected = (WiFi.status() == WL_CONNECTED);

  if (nowConnected && !state.wifiConnected) {
    state.wifiConnected = true;
    Serial.printf("[WIFI] Reconnected! IP: %s\n", WiFi.localIP().toString().c_str());
    if (!state.timeReady) {
      initNtpTime();
    }
  } else if (!nowConnected) {
    state.wifiConnected = false;
    state.cloudOnline = false;

    if (savedSsid.length() > 0 && millis() - lastReconnectAttemptMs >= WIFI_RECONNECT_INTERVAL_MS) {
      lastReconnectAttemptMs = millis();
      Serial.printf("[WIFI] Attempting reconnect to %s...\n", savedSsid.c_str());
      WiFi.begin(savedSsid.c_str(), savedPass.c_str());
    }
  }
}

// ============================================================================
// Local Batch Control (called from Offline Phone Dashboard)
// ============================================================================

void startLocalBatch(const String& name, const String& code, const String& weightKg, const String& notes) {
  state.batchActive       = true;
  state.activeBatchId     = "";
  state.activeBatchName   = name;
  state.activeBatchCode   = code;
  state.activeBatchWeight = weightKg;
  state.activeBatchNotes  = notes;

  resetSessionStats();

  LocalBatchMeta meta;
  meta.active       = true;
  meta.batchName    = name;
  meta.batchCode    = code;
  meta.weightKg     = weightKg;
  meta.notes        = notes;
  meta.startedAtIso = getCurrentIsoTimestamp();

  sdSaveLocalBatch(meta);
  sdResetBatchCsv(meta);
  Serial.printf("[BATCH] Local batch started: %s (%s)\n", name.c_str(), code.c_str());
}

void stopLocalBatch() {
  state.batchActive       = false;
  state.activeBatchId     = "";
  state.activeBatchName   = "";
  state.activeBatchCode   = "";
  state.activeBatchWeight = "";
  state.activeBatchNotes  = "";

  sdClearLocalBatch();
  Serial.println("[BATCH] Local batch stopped.");
}

// ============================================================================
// Supabase RPC: POST /rest/v1/rpc/ingest_reading
// ============================================================================

static bool postToSupabaseRpc(
  float temperature,
  bool probeOk,
  const char* trendText,
  bool logHistory,
  const String& recordedAtIso,
  const char* otaStatusOverride,
  const char* otaMessageOverride,
  const String& batchName,
  const String& batchCode,
  const String& batchWeight,
  const String& batchNotes
) {
  if (WiFi.status() != WL_CONNECTED) {
    state.wifiConnected = false;
    state.cloudOnline = false;
    return false;
  }

  WiFiClientSecure client;
  client.setInsecure();
  client.setTimeout(8000);

  HTTPClient http;
  String baseUrl = String(SUPABASE_URL);
  while (baseUrl.endsWith("/")) baseUrl.remove(baseUrl.length() - 1);
  String endpoint = baseUrl + "/rest/v1/rpc/ingest_reading";

  if (!http.begin(client, endpoint)) {
    state.cloudOnline = false;
    return false;
  }

  http.setTimeout(8000);
  http.addHeader("Content-Type", "application/json");
  http.addHeader("apikey", SUPABASE_ANON_KEY);
  if (String(SUPABASE_ANON_KEY).startsWith("eyJ")) {
    http.addHeader("Authorization", String("Bearer ") + SUPABASE_ANON_KEY);
  }

  JsonDocument doc;
  doc["p_logger_number"]     = LOGGER_NUMBER;
  doc["p_device_key"]        = DEVICE_KEY;
  doc["p_probe_ok"]          = probeOk;
  doc["p_trend"]             = trendText ? trendText : "STABLE";
  doc["p_log_history"]       = logHistory;
  doc["p_firmware_version"]  = FIRMWARE_VERSION;
  doc["p_sd_ok"]             = isSdReady();
  doc["p_sd_buffered_count"] = getSdQueuedCount();

  if (probeOk && !isnan(temperature)) {
    doc["p_temperature"] = temperature;
  } else {
    doc["p_temperature"] = nullptr;
  }

  if (recordedAtIso.length() > 0) doc["p_recorded_at"] = recordedAtIso;
  else doc["p_recorded_at"] = nullptr;

  if (otaStatusOverride)  doc["p_ota_status"]  = otaStatusOverride;
  if (otaMessageOverride) doc["p_ota_message"] = otaMessageOverride;

  if (batchName.length() > 0) {
    doc["p_batch_name"]  = batchName;
    doc["p_batch_code"]  = batchCode;
    doc["p_batch_notes"] = batchNotes;
    if (batchWeight.length() > 0) {
      doc["p_batch_weight_kg"] = batchWeight.toFloat();
    }
  }

  String payload;
  serializeJson(doc, payload);

  int httpCode = http.POST(payload);
  String response = http.getString();
  http.end();

  if (httpCode < 200 || httpCode >= 300) {
    Serial.printf("[CLOUD] HTTP %d: %s\n", httpCode, response.c_str());
    state.cloudOnline = false;
    return false;
  }

  JsonDocument respDoc;
  if (deserializeJson(respDoc, response)) {
    state.cloudOnline = false;
    return false;
  }

  if (!(respDoc["ok"] | false)) {
    Serial.printf("[CLOUD] RPC rejected: %s\n", respDoc["error"] | "unknown");
    state.cloudOnline = false;
    return false;
  }

  state.cloudOnline = true;

  // Apply dynamic logging interval from Supabase (default 900s / 15 min)
  unsigned long newInterval = respDoc["logging_interval_sec"] | DEFAULT_LOGGING_INTERVAL_SEC;
  if (newInterval >= 10 && newInterval != state.loggingIntervalSec) {
    Serial.printf("[CLOUD] Interval updated: %lu s -> %lu s\n",
                  state.loggingIntervalSec, newInterval);
    state.loggingIntervalSec = newInterval;
  }

  // Sync active batch state from cloud (unless a local offline batch is still waiting to sync)
  String cloudBatchId   = String(respDoc["active_batch_id"] | "");
  String cloudBatchName = String(respDoc["active_batch_name"] | "");
  String cloudBatchCode = String(respDoc["active_batch_code"] | "");

  if (cloudBatchId.length() > 0) {
    if (cloudBatchId != state.activeBatchId) {
      resetSessionStats();
      LocalBatchMeta meta;
      meta.active       = true;
      meta.batchName    = cloudBatchName;
      meta.batchCode    = cloudBatchCode;
      meta.weightKg     = "";
      meta.notes        = "";
      meta.startedAtIso = getCurrentIsoTimestamp();
      sdSaveLocalBatch(meta);
      sdResetBatchCsv(meta);
    }
    state.batchActive     = true;
    state.activeBatchId   = cloudBatchId;
    state.activeBatchName = cloudBatchName;
    state.activeBatchCode = cloudBatchCode;
  } else if (getSdQueuedCount() == 0 && state.activeBatchId.length() > 0) {
    // Cloud batch was stopped remotely
    stopLocalBatch();
  }

  // Sync OTA availability
  state.otaAvailable = respDoc["ota_available"] | false;
  state.otaVersion   = String(respDoc["ota_version"] | "");
  state.otaUrl       = String(respDoc["ota_url"] | "");

  if (respDoc["logged"] | false) {
    state.lastRecordedStr = getCurrentTimeHHMM();
  }

  // Fallback clock sync from Supabase server_time if NTP failed
  if (!state.timeReady) {
    uint64_t srvEpoch = respDoc["server_time"] | 0ULL;
    if (srvEpoch > 1700000000ULL) {
      syncClockFromEpoch(srvEpoch);
    }
  }

  return true;
}

bool syncWithCloud(const SensorReading& reading, bool logHistory) {
  state.sdReady = isSdReady();
  state.sdBufferedCount = getSdQueuedCount();

  String isoNow = getCurrentIsoTimestamp();

  // Always mirror logged active-batch readings to local SD CSV for offline phone download
  if (logHistory && reading.probeOk && state.batchActive) {
    LocalBatchMeta meta;
    meta.active    = true;
    meta.batchName = state.activeBatchName;
    meta.batchCode = state.activeBatchCode;
    meta.weightKg  = state.activeBatchWeight;
    meta.notes     = state.activeBatchNotes;
    sdAppendBatchCsv(meta, reading.temperature, isoNow);
  }

  bool ok = postToSupabaseRpc(
    reading.temperature,
    reading.probeOk,
    reading.trendText,
    logHistory,
    "",
    nullptr,
    nullptr,
    state.activeBatchName,
    state.activeBatchCode,
    state.activeBatchWeight,
    state.activeBatchNotes
  );

  // Failsafe: if offline during a history log, store on 16GB MicroSD card
  if (!ok && logHistory && reading.probeOk && state.batchActive) {
    QueuedReading qr;
    qr.temperature   = reading.temperature;
    qr.recordedAtIso = isoNow;
    qr.batchName     = state.activeBatchName;
    qr.batchCode     = state.activeBatchCode;
    qr.weightKg      = state.activeBatchWeight;
    qr.notes         = state.activeBatchNotes;

    if (sdEnqueueReading(qr)) {
      state.lastRecordedStr = getCurrentTimeHHMM();
    }
  }

  state.sdBufferedCount = getSdQueuedCount();
  return ok;
}

void flushSdOfflineQueue() {
  if (!isSdReady() || getSdQueuedCount() == 0 || WiFi.status() != WL_CONNECTED) {
    return;
  }

  // Upload up to 3 queued records per tick so LCD & local portal remain snappy
  uint8_t uploaded = 0;
  while (getSdQueuedCount() > 0 && uploaded < 3) {
    QueuedReading item;
    if (!sdPeekFirstQueued(item)) break;

    bool ok = postToSupabaseRpc(
      item.temperature,
      !isnan(item.temperature),
      "STABLE",
      true,
      item.recordedAtIso,
      nullptr,
      nullptr,
      item.batchName,
      item.batchCode,
      item.weightKg,
      item.notes
    );

    if (!ok) {
      break; // Network dropped again; keep remaining items safely on SD
    }

    sdDropFirstQueued();
    uploaded++;
  }

  state.sdBufferedCount = getSdQueuedCount();
  if (uploaded > 0) {
    Serial.printf("[SD] Uploaded %u buffered record(s) to Supabase; %lu remaining.\n",
                  uploaded, (unsigned long)state.sdBufferedCount);
  }
}

void reportOtaStatus(const char* status, const char* message) {
  postToSupabaseRpc(
    NAN, false, "UNKNOWN", false, "",
    status, message, "", "", "", ""
  );
}

const CloudState& getCloudState() {
  return state;
}
