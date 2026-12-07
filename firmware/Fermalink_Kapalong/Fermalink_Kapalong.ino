/*
 * ============================================================================
 * Fermalink Kapalong — ESP32-S3 Single-Probe Temperature Logger
 * ============================================================================
 * Hardware (Verified Hardware Team Pinout):
 *   - Single DS18B20 Probe : GPIO 4 (Mid) [Spare headers: Bottom=6, Top=15]
 *   - 2.8" ILI9341 TFT LCD : SCK=41, MOSI=42, CS=1, DC=2 (Dedicated FSPI)
 *   - 16GB MicroSD Reader  : SCK=10, MOSI=8, MISO=46, CS=17 (Dedicated HSPI)
 *
 * Features:
 *   - Neutral single-probe temperature monitoring (no fermentation range limits)
 *   - 15-minute default logging interval (configurable from Developer Dashboard)
 *   - 16GB MicroSD offline failsafe queue (auto-uploads & deletes when online)
 *   - Permanent Local AP + Captive Portal for NFC / QR offline phone access
 *   - HTTPS Over-The-Air (OTA) firmware updates triggered from Developer Dashboard
 *
 * Open this file in Arduino IDE 2.x — all companion tabs load automatically.
 * Edit config.h before flashing.
 */

#include <Arduino.h>
#include "config.h"
#include "sensors.h"
#include "sd_storage.h"
#include "lcd_ui.h"
#include "cloud_sync.h"
#include "local_portal.h"
#include "ota_updater.h"

static unsigned long lastSensorReadMs = 0;
static unsigned long lastHeartbeatMs  = 0;
static unsigned long lastHistoryLogMs = 0;
static SensorReading latestReading;

static void printReadingToSerial(const SensorReading& r) {
  if (r.probeOk) {
    Serial.printf("[SENSOR] TEMP: %.2fC | TREND: %s | MIN: %.1fC MAX: %.1fC\n",
                  r.temperature, r.trendText, r.sessionMin, r.sessionMax);
  } else {
    Serial.println("[SENSOR] PROBE DISCONNECTED (GPIO 4)");
  }
}

void setup() {
  Serial.begin(115200);
  delay(250);
  Serial.printf("\n=== FERMALINK KAPALONG LOGGER #%d (v%s) ===\n",
                LOGGER_NUMBER, FIRMWARE_VERSION);

  // 1. Initialize 2.8" TFT LCD & show boot screen
  initLcd();
  lcdShowBootScreen();

  // 2. Initialize 16GB MicroSD failsafe storage (dedicated HSPI bus)
  initSdStorage();

  // 3. Initialize single DS18B20 probe (GPIO 4)
  initSensors();

  // 4. Start permanent Local AP (for NFC/QR) & connect Farm Wi-Fi STA if saved
  initCloudSync();

  // 5. Start Local Offline Dashboard + Captive Portal DNS on 192.168.4.1
  initLocalPortal();

  // 6. Draw neutral dashboard & run initial sensor read + cloud sync
  lcdDrawStaticDashboard();
  latestReading = readSensors();
  printReadingToSerial(latestReading);
  syncWithCloud(latestReading, false);
  lcdUpdateDashboard(latestReading, getCloudState(), getCurrentTimeHHMM());

  unsigned long now = millis();
  lastSensorReadMs = now;
  lastHeartbeatMs  = now;
  lastHistoryLogMs = now;
}

void loop() {
  unsigned long now = millis();

  // Serve local NFC/QR offline dashboard & captive portal DNS continuously
  handleLocalPortal(latestReading);

  // Maintain Farm Wi-Fi connection without blocking LCD or local AP
  handleWiFiReconnect();

  // 1. Read single DS18B20 probe & refresh LCD every 2 seconds
  if (now - lastSensorReadMs >= SENSOR_READ_INTERVAL_MS) {
    lastSensorReadMs = now;
    latestReading = readSensors();
    printReadingToSerial(latestReading);
    lcdUpdateDashboard(latestReading, getCloudState(), getCurrentTimeHHMM());
  }

  // 2. Check dynamic history logging interval (default 15 minutes = 900s)
  const CloudState& cloud = getCloudState();
  unsigned long historyIntervalMs = cloud.loggingIntervalSec * 1000UL;
  bool shouldLogHistory = (now - lastHistoryLogMs >= historyIntervalMs);

  if (shouldLogHistory) {
    lastHistoryLogMs = now;
    lastHeartbeatMs  = now;
    syncWithCloud(latestReading, true);
    lcdUpdateDashboard(latestReading, getCloudState(), getCurrentTimeHHMM());
  } else if (now - lastHeartbeatMs >= HEARTBEAT_INTERVAL_MS) {
    // 3. Heartbeat every 30s (live snapshot, SD queue flush, OTA check)
    lastHeartbeatMs = now;
    syncWithCloud(latestReading, false);
    flushSdOfflineQueue();

    const CloudState& updated = getCloudState();
    lcdUpdateDashboard(latestReading, updated, getCurrentTimeHHMM());

    // 4. Trigger HTTPS OTA update if queued by Developer Dashboard
    if (updated.otaAvailable && updated.otaUrl.length() > 0) {
      if (!performHttpsOta(updated.otaUrl, updated.otaVersion)) {
        // Restore dashboard if OTA failed
        lcdDrawStaticDashboard();
        lcdUpdateDashboard(latestReading, getCloudState(), getCurrentTimeHHMM());
      }
    }
  }

  delay(10);
}
