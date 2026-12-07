#ifndef CONFIG_H
#define CONFIG_H

// ============================================================================
// Fermalink Kapalong — ESP32-S3 Configuration Template
// Copy this file to config.h and fill in your Supabase & Logger credentials.
// ============================================================================

// --- Firmware Semantic Version (bump before exporting .bin for OTA) ---
#define FIRMWARE_VERSION        "1.0.0"

// --- Logger Identity (match your Supabase `loggers` table) ---
#define LOGGER_NUMBER           1
#define DEVICE_KEY              "kapalong-logger-01-key"

// --- Local Offline Hotspot (for NFC / QR Phone Access) ---
// SSID is automatically formatted as: Fermalink-Kapalong-<LOGGER_NUMBER>
#define LOCAL_AP_PASSWORD       "fermalink123"

// --- Supabase Cloud Credentials (Kapalong Supabase Project) ---
#define SUPABASE_URL            "https://YOUR_KAPALONG_PROJECT_ID.supabase.co"
#define SUPABASE_ANON_KEY       "YOUR_KAPALONG_SUPABASE_ANON_KEY"

// --- Single DS18B20 Temperature Probe Pin (Hardware Team Pinout) ---
// Active single probe uses the Middle header (GPIO 4).
// Bottom (GPIO 6) and Top (GPIO 15) are reserved spare headers.
#define PROBE_PIN               4
#define PROBE_SPARE_BOTTOM_PIN  6
#define PROBE_SPARE_TOP_PIN     15

// --- 2.8" ILI9341 SPI TFT LCD Pins (Dedicated FSPI Bus) ---
#define TFT_SCK                 41
#define TFT_MOSI                42
#define TFT_CS                  1
#define TFT_DC                  2
#define TFT_RST                 -1

// --- Onboard 16GB MicroSD Reader Pins (Dedicated HSPI Bus) ---
// NOTE: GPIO 46 is an ESP32-S3 strapping pin. Test booting with the SD card
// inserted; if the board stalls on boot, relocate SD_MISO to GPIO 9 or 11.
#define SD_SCK                  10
#define SD_MOSI                 8
#define SD_MISO                 46
#define SD_CS                   17

// --- Timing Defaults (Kapalong: 15-minute logging interval) ---
#define SENSOR_READ_INTERVAL_MS       2000UL
#define HEARTBEAT_INTERVAL_MS         30000UL
#define DEFAULT_LOGGING_INTERVAL_SEC  900UL   // 15 minutes
#define WIFI_RECONNECT_INTERVAL_MS    20000UL

// --- Trend Detection (compares current temp vs ~30s rolling window) ---
#define TREND_DELTA_THRESHOLD_C       0.15f

// --- NTP Time (Philippines GMT+8) ---
#define NTP_SERVER              "pool.ntp.org"
#define GMT_OFFSET_SEC          (8 * 3600)
#define DAYLIGHT_OFFSET_SEC     0

#endif // CONFIG_H
