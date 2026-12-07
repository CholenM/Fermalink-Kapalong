#ifndef CLOUD_SYNC_H
#define CLOUD_SYNC_H

#include <Arduino.h>
#include "sensors.h"
#include "sd_storage.h"

struct CloudState {
  bool wifiConnected;
  bool cloudOnline;
  bool timeReady;
  unsigned long loggingIntervalSec;

  bool batchActive;
  String activeBatchId;
  String activeBatchName;
  String activeBatchCode;
  String activeBatchWeight;
  String activeBatchNotes;
  String lastRecordedStr;

  bool sdReady;
  uint32_t sdBufferedCount;

  // Queued OTA update returned by Supabase RPC
  bool otaAvailable;
  String otaVersion;
  String otaUrl;
};

void initCloudSync();
void handleWiFiReconnect();
bool syncWithCloud(const SensorReading& reading, bool logHistory);
void flushSdOfflineQueue();
void reportOtaStatus(const char* status, const char* message);

// Time helpers (NTP or synced from farmer's phone via local portal)
String getCurrentTimeHHMM();
String getCurrentIsoTimestamp();
bool syncClockFromEpoch(uint64_t epochSec);

// Local AP / Offline portal integration
String getLocalApSsid();
String getSavedWifiSsid();
void saveWifiCredentials(const String& ssid, const String& password);
void startLocalBatch(const String& name, const String& code, const String& weightKg, const String& notes);
void stopLocalBatch();

const CloudState& getCloudState();

#endif // CLOUD_SYNC_H
