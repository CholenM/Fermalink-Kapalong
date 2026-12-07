#ifndef SD_STORAGE_H
#define SD_STORAGE_H

#include <Arduino.h>

struct LocalBatchMeta {
  bool active;
  String batchName;
  String batchCode;
  String weightKg;
  String notes;
  String startedAtIso;
};

struct QueuedReading {
  float temperature;
  String recordedAtIso;
  String batchName;
  String batchCode;
  String weightKg;
  String notes;
};

bool initSdStorage();
bool isSdReady();
uint32_t getSdQueuedCount();

// Offline failsafe queue (/queue.jsonl) — uploaded when internet returns, then deleted
bool sdEnqueueReading(const QueuedReading& item);
bool sdPeekFirstQueued(QueuedReading& outItem);
bool sdDropFirstQueued();
void sdClearQueue();

// Active batch local metadata & CSV log (for offline phone dashboard download)
bool sdSaveLocalBatch(const LocalBatchMeta& meta);
bool sdLoadLocalBatch(LocalBatchMeta& outMeta);
void sdClearLocalBatch();
bool sdAppendBatchCsv(const LocalBatchMeta& meta, float tempC, const String& isoTime);
void sdResetBatchCsv(const LocalBatchMeta& meta);
String sdGetBatchCsvPath();

#endif // SD_STORAGE_H
