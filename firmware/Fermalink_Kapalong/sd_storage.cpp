#include "sd_storage.h"
#include "config.h"

#include <SPI.h>
#include <SD.h>
#include <ArduinoJson.h>

static SPIClass sdSPI(HSPI);
static bool sdReady = false;
static uint32_t queuedCount = 0;

static const char* QUEUE_FILE      = "/queue.jsonl";
static const char* QUEUE_TEMP_FILE = "/queue.tmp";
static const char* BATCH_META_FILE = "/batch_meta.json";
static const char* BATCH_CSV_FILE  = "/current_batch.csv";

static uint32_t countQueueLines() {
  if (!sdReady || !SD.exists(QUEUE_FILE)) return 0;

  File f = SD.open(QUEUE_FILE, FILE_READ);
  if (!f) return 0;

  uint32_t count = 0;
  while (f.available()) {
    String line = f.readStringUntil('\n');
    line.trim();
    if (line.length() > 0) count++;
  }
  f.close();
  return count;
}

bool initSdStorage() {
  pinMode(SD_CS, OUTPUT);
  digitalWrite(SD_CS, HIGH);
  pinMode(SD_MISO, INPUT_PULLUP);

  sdSPI.begin(SD_SCK, SD_MISO, SD_MOSI, SD_CS);

  // Mount at 1 MHz for reliable operation on 2.8" TFT onboard SD slots
  // (falls back to 400 kHz if wiring/resistors need slower clock).
  uint32_t mountedFreq = 1000000;
  bool ok = SD.begin(SD_CS, sdSPI, mountedFreq);
  if (!ok) {
    Serial.println("[SD] 1 MHz mount failed; retrying at 400 kHz...");
    mountedFreq = 400000;
    ok = SD.begin(SD_CS, sdSPI, mountedFreq);
  }

  if (!ok) {
    Serial.printf("[SD] MicroSD mount failed (CS=%d MOSI=%d MISO=%d SCK=%d). Running without SD failsafe.\n",
                  SD_CS, SD_MOSI, SD_MISO, SD_SCK);
    sdReady = false;
    queuedCount = 0;
    return false;
  }

  uint8_t cardType = SD.cardType();
  if (cardType == CARD_NONE) {
    Serial.println("[SD] No MicroSD card inserted.");
    sdReady = false;
    queuedCount = 0;
    return false;
  }

  sdReady = true;
  queuedCount = countQueueLines();
  uint64_t cardSizeMB = SD.cardSize() / (1024ULL * 1024ULL);
  Serial.printf("[SD] Mounted at %lu Hz (%llu MB). Queued offline readings: %lu\n",
                (unsigned long)mountedFreq, cardSizeMB, (unsigned long)queuedCount);
  return true;
}

bool isSdReady() {
  return sdReady;
}

uint32_t getSdQueuedCount() {
  return queuedCount;
}

// ============================================================================
// Offline Failsafe Queue (/queue.jsonl)
// ============================================================================

bool sdEnqueueReading(const QueuedReading& item) {
  if (!sdReady) return false;

  File f = SD.open(QUEUE_FILE, FILE_APPEND);
  if (!f) {
    Serial.println("[SD] Failed to open queue file for append.");
    return false;
  }

  JsonDocument doc;
  doc["t"] = item.temperature;
  doc["ts"] = item.recordedAtIso;
  doc["bn"] = item.batchName;
  doc["bc"] = item.batchCode;
  doc["w"] = item.weightKg;
  doc["n"] = item.notes;

  String line;
  serializeJson(doc, line);
  f.println(line);
  f.close();

  queuedCount++;
  Serial.printf("[SD] Saved offline reading to SD (%lu queued)\n", (unsigned long)queuedCount);
  return true;
}

bool sdPeekFirstQueued(QueuedReading& outItem) {
  if (!sdReady || !SD.exists(QUEUE_FILE)) {
    queuedCount = 0;
    return false;
  }

  File f = SD.open(QUEUE_FILE, FILE_READ);
  if (!f) return false;

  String line = "";
  while (f.available()) {
    line = f.readStringUntil('\n');
    line.trim();
    if (line.length() > 0) break;
  }
  f.close();

  if (line.length() == 0) {
    SD.remove(QUEUE_FILE);
    queuedCount = 0;
    return false;
  }

  JsonDocument doc;
  DeserializationError err = deserializeJson(doc, line);
  if (err) {
    Serial.println("[SD] Corrupt queue line; dropping.");
    sdDropFirstQueued();
    return false;
  }

  outItem.temperature   = doc["t"] | NAN;
  outItem.recordedAtIso = String(doc["ts"] | "");
  outItem.batchName     = String(doc["bn"] | "");
  outItem.batchCode     = String(doc["bc"] | "");
  outItem.weightKg      = String(doc["w"] | "");
  outItem.notes         = String(doc["n"] | "");
  return true;
}

bool sdDropFirstQueued() {
  if (!sdReady || !SD.exists(QUEUE_FILE)) {
    queuedCount = 0;
    return false;
  }

  File src = SD.open(QUEUE_FILE, FILE_READ);
  if (!src) return false;

  // Skip the first non-empty line
  bool skipped = false;
  uint32_t remaining = 0;

  if (SD.exists(QUEUE_TEMP_FILE)) {
    SD.remove(QUEUE_TEMP_FILE);
  }
  File dst = SD.open(QUEUE_TEMP_FILE, FILE_WRITE);
  if (!dst) {
    src.close();
    return false;
  }

  while (src.available()) {
    String line = src.readStringUntil('\n');
    line.trim();
    if (line.length() == 0) continue;

    if (!skipped) {
      skipped = true;
      continue;
    }
    dst.println(line);
    remaining++;
  }

  src.close();
  dst.close();

  SD.remove(QUEUE_FILE);
  if (remaining == 0) {
    // Queue completely empty — delete temp file so SD stays clean
    SD.remove(QUEUE_TEMP_FILE);
    queuedCount = 0;
    Serial.println("[SD] Offline queue fully uploaded & cleared.");
  } else {
    SD.rename(QUEUE_TEMP_FILE, QUEUE_FILE);
    queuedCount = remaining;
  }

  return true;
}

void sdClearQueue() {
  if (!sdReady) return;
  if (SD.exists(QUEUE_FILE)) SD.remove(QUEUE_FILE);
  if (SD.exists(QUEUE_TEMP_FILE)) SD.remove(QUEUE_TEMP_FILE);
  queuedCount = 0;
}

// ============================================================================
// Local Batch Metadata & CSV Export File
// ============================================================================

bool sdSaveLocalBatch(const LocalBatchMeta& meta) {
  if (!sdReady) return false;

  if (SD.exists(BATCH_META_FILE)) SD.remove(BATCH_META_FILE);
  File f = SD.open(BATCH_META_FILE, FILE_WRITE);
  if (!f) return false;

  JsonDocument doc;
  doc["active"] = meta.active;
  doc["batch_name"] = meta.batchName;
  doc["batch_code"] = meta.batchCode;
  doc["weight_kg"] = meta.weightKg;
  doc["notes"] = meta.notes;
  doc["started_at"] = meta.startedAtIso;

  serializeJson(doc, f);
  f.close();
  return true;
}

bool sdLoadLocalBatch(LocalBatchMeta& outMeta) {
  outMeta.active = false;
  outMeta.batchName = "";
  outMeta.batchCode = "";
  outMeta.weightKg = "";
  outMeta.notes = "";
  outMeta.startedAtIso = "";

  if (!sdReady || !SD.exists(BATCH_META_FILE)) return false;

  File f = SD.open(BATCH_META_FILE, FILE_READ);
  if (!f) return false;

  JsonDocument doc;
  DeserializationError err = deserializeJson(doc, f);
  f.close();
  if (err) return false;

  outMeta.active       = doc["active"] | false;
  outMeta.batchName    = String(doc["batch_name"] | "");
  outMeta.batchCode    = String(doc["batch_code"] | "");
  outMeta.weightKg     = String(doc["weight_kg"] | "");
  outMeta.notes        = String(doc["notes"] | "");
  outMeta.startedAtIso = String(doc["started_at"] | "");
  return outMeta.active;
}

void sdClearLocalBatch() {
  if (!sdReady) return;
  if (SD.exists(BATCH_META_FILE)) SD.remove(BATCH_META_FILE);
}

static String csvEscape(const String& val) {
  String s = val;
  s.replace("\"", "\"\"");
  return "\"" + s + "\"";
}

void sdResetBatchCsv(const LocalBatchMeta& meta) {
  if (!sdReady) return;
  if (SD.exists(BATCH_CSV_FILE)) SD.remove(BATCH_CSV_FILE);

  File f = SD.open(BATCH_CSV_FILE, FILE_WRITE);
  if (!f) return;
  f.println("Logger #,Batch Name,Batch Code,Weight (kg),Notes,Timestamp,Temperature (C)");
  f.close();
}

bool sdAppendBatchCsv(const LocalBatchMeta& meta, float tempC, const String& isoTime) {
  if (!sdReady) return false;
  bool needsHeader = !SD.exists(BATCH_CSV_FILE);

  File f = SD.open(BATCH_CSV_FILE, FILE_APPEND);
  if (!f) return false;

  if (needsHeader) {
    f.println("Logger #,Batch Name,Batch Code,Weight (kg),Notes,Timestamp,Temperature (C)");
  }

  f.printf("\"Logger #%d\",%s,%s,%s,%s,%s,%.2f\n",
           LOGGER_NUMBER,
           csvEscape(meta.batchName).c_str(),
           csvEscape(meta.batchCode).c_str(),
           csvEscape(meta.weightKg).c_str(),
           csvEscape(meta.notes).c_str(),
           csvEscape(isoTime).c_str(),
           tempC);
  f.close();
  return true;
}

String sdGetBatchCsvPath() {
  return String(BATCH_CSV_FILE);
}
