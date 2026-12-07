#include "lcd_ui.h"
#include "config.h"

#include <SPI.h>
#include <Adafruit_GFX.h>
#include <Adafruit_ILI9341.h>
#include <math.h>

// ============================================================================
// Color Palette (RGB565) — High-Contrast Daylight / Neutral Single-Probe Theme
// No fermentation range colors: emerald/black for valid readings, red for ERR.
// ============================================================================
#define CLR_BG          0xF7BE  // Crisp off-white canvas (#F4F6F4)
#define CLR_HEADER      0x03C7  // Fermalink Emerald (#047838)
#define CLR_CARD        0xFFFF  // Pure white card
#define CLR_CARD_ALT    0xEF7D  // Soft light gray footer / badge
#define CLR_BORDER      0x9CF3  // Slate border
#define CLR_DIVIDER     0xCE79  // Subtle divider
#define CLR_TEXT        0x0000  // Pure black primary text
#define CLR_TEXT_WHITE  0xFFFF  // Pure white
#define CLR_MUTED       0x4208  // Dark slate secondary label
#define CLR_ACCENT      0x03C7  // Neutral brand emerald
#define CLR_RED         0xD000  // Fault / ERR / Offline / REC
#define CLR_AMBER       0xD340  // SD Offline Queue / OTA
#define CLR_BLUE        0x02BF  // Falling trend arrow / info
#define CLR_ONLINE_DOT  0x07E0  // Bright green dot on dark header

static SPIClass tftSPI(FSPI);
static Adafruit_ILI9341 tft = Adafruit_ILI9341(&tftSPI, TFT_DC, TFT_CS, TFT_RST);

// Cached state to prevent flicker
static bool dashboardDrawn = false;
static bool lastOnline = false;
static String lastClock = "";
static float lastTemp = -999.0f;
static bool lastProbeOk = false;
static TempTrend lastTrend = (TempTrend)-1;
static bool lastBatchActive = false;
static String lastBatchName = "__init__";
static String lastBatchCode = "__init__";
static float lastMin = -999.0f;
static float lastMax = -999.0f;
static bool lastHasStats = false;
static bool lastSdReady = false;
static uint32_t lastSdQueued = 999999;
static bool lastFooterActive = false;
static unsigned long lastIntervalSec = 0;
static String lastRecorded = "__init__";

void initLcd() {
  tftSPI.begin(TFT_SCK, -1, TFT_MOSI, TFT_CS);
  tft.begin();
  tft.setRotation(1); // Landscape: 320 x 240
}

void lcdShowBootScreen() {
  dashboardDrawn = false;
  tft.fillScreen(CLR_BG);

  tft.fillRect(0, 0, 320, 48, CLR_HEADER);
  tft.setTextColor(CLR_TEXT_WHITE);
  tft.setTextSize(3);
  tft.setCursor(16, 13);
  tft.print("FERMALINK");

  tft.setTextSize(2);
  tft.setTextColor(CLR_HEADER);
  tft.setCursor(16, 70);
  tft.printf("Kapalong · Logger #%d", LOGGER_NUMBER);

  tft.setTextSize(1);
  tft.setTextColor(CLR_TEXT);
  tft.setCursor(16, 104);
  tft.print("Single-Probe Temperature Monitoring (ESP32-S3)");

  tft.setTextColor(CLR_MUTED);
  tft.setCursor(16, 128);
  tft.print("Initializing probe, MicroSD, & Wi-Fi AP...");

  tft.setCursor(16, 148);
  tft.printf("Local Hotspot: Fermalink-Kapalong-%d", LOGGER_NUMBER);

  tft.setCursor(16, 168);
  tft.printf("Firmware v%s", FIRMWARE_VERSION);
}

void lcdShowOtaScreen(const char* version, int percent, const char* statusMsg) {
  dashboardDrawn = false;
  tft.fillScreen(CLR_BG);

  tft.fillRect(0, 0, 320, 44, CLR_AMBER);
  tft.setTextColor(CLR_TEXT_WHITE);
  tft.setTextSize(2);
  tft.setCursor(16, 14);
  tft.print("OTA FIRMWARE UPDATE");

  tft.setTextColor(CLR_TEXT);
  tft.setTextSize(2);
  tft.setCursor(16, 72);
  tft.printf("Version: v%s", version);

  // Progress bar outline
  tft.drawRoundRect(16, 114, 288, 28, 6, CLR_BORDER);
  int fillW = (percent < 0) ? 0 : (percent > 100 ? 284 : (percent * 284) / 100);
  if (fillW > 0) {
    tft.fillRoundRect(18, 116, fillW, 24, 4, CLR_HEADER);
  }

  tft.setTextSize(2);
  tft.setTextColor(CLR_HEADER);
  tft.setCursor(132, 154);
  tft.printf("%d%%", percent);

  tft.setTextSize(1);
  tft.setTextColor(CLR_MUTED);
  tft.setCursor(16, 196);
  tft.print(statusMsg);
}

void lcdDrawStaticDashboard() {
  tft.fillScreen(CLR_BG);

  // --- Header Bar (320 x 34) ---
  tft.fillRect(0, 0, 320, 34, CLR_HEADER);
  tft.setTextColor(CLR_TEXT_WHITE);
  tft.setTextSize(2);
  tft.setCursor(10, 9);
  tft.print("FERMALINK");

  // White Logger # pill
  tft.fillRoundRect(126, 6, 74, 22, 4, CLR_CARD);
  tft.setTextColor(CLR_HEADER);
  tft.setTextSize(1);
  tft.setCursor(134, 13);
  tft.printf("LOGGER #%d", LOGGER_NUMBER);

  // --- Hero Card: Live Temperature + Trend | Active Batch (y=42, h=92) ---
  tft.fillRoundRect(8, 42, 304, 92, 8, CLR_CARD);
  tft.drawRoundRect(8, 42, 304, 92, 8, CLR_BORDER);

  tft.setTextColor(CLR_MUTED);
  tft.setTextSize(1);
  tft.setCursor(22, 50);
  tft.print("TEMPERATURE");

  // Vertical divider
  tft.drawFastVLine(176, 50, 76, CLR_DIVIDER);

  tft.setTextColor(CLR_HEADER);
  tft.setTextSize(1);
  tft.setCursor(186, 50);
  tft.print("ACTIVE BATCH");

  // --- 3 Bottom Stat Cards: SESSION MIN | SESSION MAX | SD CARD (y=142, h=58) ---
  const char* cardLabels[3] = { "SESSION MIN", "SESSION MAX", "SD FAILSAFE" };
  for (int i = 0; i < 3; i++) {
    int x = 8 + i * 104;
    tft.fillRoundRect(x, 142, 96, 58, 6, CLR_CARD);
    tft.drawRoundRect(x, 142, 96, 58, 6, CLR_BORDER);

    tft.setTextColor(CLR_MUTED);
    tft.setTextSize(1);
    tft.setCursor(x + 8, 149);
    tft.print(cardLabels[i]);
  }

  // --- Footer Bar (y=208, h=32) ---
  tft.fillRect(0, 208, 320, 32, CLR_CARD_ALT);
  tft.drawFastHLine(0, 208, 320, CLR_BORDER);

  // Reset caches
  dashboardDrawn = true;
  lastOnline = false;
  lastClock = "";
  lastTemp = -999.0f;
  lastProbeOk = false;
  lastTrend = (TempTrend)-1;
  lastBatchActive = false;
  lastBatchName = "__init__";
  lastBatchCode = "__init__";
  lastMin = -999.0f;
  lastMax = -999.0f;
  lastHasStats = false;
  lastSdReady = false;
  lastSdQueued = 999999;
  lastFooterActive = false;
  lastIntervalSec = 0;
  lastRecorded = "__init__";
}

static void drawHeaderStatus(bool online, const String& timeHHMM) {
  if (online != lastOnline || timeHHMM != lastClock) {
    tft.fillRect(204, 4, 114, 26, CLR_HEADER);

    uint16_t dotColor = online ? CLR_ONLINE_DOT : CLR_AMBER;
    tft.fillCircle(212, 17, 4, dotColor);
    tft.setTextColor(CLR_TEXT_WHITE);
    tft.setTextSize(1);
    tft.setCursor(220, 13);
    tft.print(online ? "ONLINE" : "LOCAL");

    tft.setCursor(280, 13);
    tft.print(timeHHMM);

    lastOnline = online;
    lastClock = timeHHMM;
  }
}

static void drawTrendBadge(int x, int y, TempTrend trend) {
  if (trend == TREND_RISING) {
    // Upward arrow triangle
    tft.fillTriangle(x + 4, y + 1, x, y + 8, x + 8, y + 8, CLR_AMBER);
    tft.setTextColor(CLR_AMBER);
    tft.setTextSize(1);
    tft.setCursor(x + 13, y + 1);
    tft.print("RISING");
  } else if (trend == TREND_FALLING) {
    // Downward arrow triangle
    tft.fillTriangle(x, y + 1, x + 8, y + 1, x + 4, y + 8, CLR_BLUE);
    tft.setTextColor(CLR_BLUE);
    tft.setTextSize(1);
    tft.setCursor(x + 13, y + 1);
    tft.print("FALLING");
  } else if (trend == TREND_STABLE) {
    tft.fillRect(x, y + 4, 8, 2, CLR_HEADER);
    tft.setTextColor(CLR_HEADER);
    tft.setTextSize(1);
    tft.setCursor(x + 13, y + 1);
    tft.print("STABLE");
  } else {
    tft.setTextColor(CLR_MUTED);
    tft.setTextSize(1);
    tft.setCursor(x, y + 1);
    tft.print("NO SIGNAL");
  }
}

static void drawHero(const SensorReading& r, const CloudState& cloud) {
  float curTemp = r.probeOk ? r.temperature : -999.0f;
  bool tempChanged = (r.probeOk != lastProbeOk ||
                      fabs(curTemp - lastTemp) >= 0.01f ||
                      r.trend != lastTrend);

  bool batchChanged = (cloud.batchActive != lastBatchActive ||
                       cloud.activeBatchName != lastBatchName ||
                       cloud.activeBatchCode != lastBatchCode);

  if (tempChanged) {
    uint16_t accent = r.probeOk ? CLR_ACCENT : CLR_RED;
    tft.fillRoundRect(10, 44, 6, 88, 2, accent);
    tft.fillRect(20, 62, 152, 66, CLR_CARD);

    if (!r.probeOk) {
      tft.setTextColor(CLR_RED);
      tft.setTextSize(3);
      tft.setCursor(22, 72);
      tft.print("--.--C");

      tft.setTextColor(CLR_RED);
      tft.setTextSize(1);
      tft.setCursor(22, 112);
      tft.print("PROBE DISCONNECTED");
    } else {
      tft.setTextColor(CLR_TEXT);
      tft.setTextSize(4);
      tft.setCursor(20, 68);
      tft.printf("%5.2f", r.temperature);

      tft.setTextColor(CLR_HEADER);
      tft.setTextSize(2);
      tft.setCursor(146, 70);
      tft.print("C");

      drawTrendBadge(22, 112, r.trend);
    }

    lastTemp = curTemp;
    lastProbeOk = r.probeOk;
    lastTrend = r.trend;
  }

  if (batchChanged) {
    tft.fillRect(260, 48, 46, 12, CLR_CARD);
    if (cloud.batchActive) {
      tft.fillCircle(266, 53, 3, CLR_RED);
      tft.setTextColor(CLR_RED);
      tft.setTextSize(1);
      tft.setCursor(273, 50);
      tft.print("REC");
    }

    tft.fillRect(184, 64, 122, 64, CLR_CARD);
    tft.fillRoundRect(184, 64, 120, 40, 6, CLR_CARD_ALT);
    tft.drawRoundRect(184, 64, 120, 40, 6, cloud.batchActive ? CLR_HEADER : CLR_BORDER);

    if (cloud.batchActive && cloud.activeBatchName.length() > 0) {
      String bName = cloud.activeBatchName;
      tft.setTextColor(CLR_TEXT);
      if (bName.length() <= 9) {
        tft.setTextSize(2);
        tft.setCursor(190, 77);
        tft.print(bName);
      } else {
        if (bName.length() > 18) bName = bName.substring(0, 17) + ".";
        tft.setTextSize(1);
        tft.setCursor(190, 80);
        tft.print(bName);
      }

      String bCode = cloud.activeBatchCode;
      if (bCode.length() > 19) bCode = bCode.substring(0, 18) + ".";
      tft.setTextColor(CLR_MUTED);
      tft.setTextSize(1);
      tft.setCursor(186, 112);
      tft.print(bCode.length() > 0 ? bCode : "Active Session");
    } else {
      tft.setTextColor(CLR_MUTED);
      tft.setTextSize(2);
      tft.setCursor(196, 77);
      tft.print("IDLE");

      tft.setTextSize(1);
      tft.setCursor(186, 112);
      tft.print("Start on phone/web");
    }

    lastBatchActive = cloud.batchActive;
    lastBatchName = cloud.activeBatchName;
    lastBatchCode = cloud.activeBatchCode;
  }
}

static void drawSessionAndSdCards(const SensorReading& r, const CloudState& cloud) {
  // Card 0: Session Min
  if (r.hasSessionStats != lastHasStats || fabs(r.sessionMin - lastMin) >= 0.05f) {
    int x = 8;
    tft.fillRect(x + 4, 162, 88, 34, CLR_CARD);
    if (!r.hasSessionStats) {
      tft.setTextColor(CLR_MUTED);
      tft.setTextSize(2);
      tft.setCursor(x + 14, 168);
      tft.print("--.-C");
    } else {
      tft.setTextColor(CLR_BLUE);
      tft.setTextSize(2);
      tft.setCursor(x + 8, 168);
      tft.printf("%4.1fC", r.sessionMin);
    }
    lastMin = r.sessionMin;
  }

  // Card 1: Session Max
  if (r.hasSessionStats != lastHasStats || fabs(r.sessionMax - lastMax) >= 0.05f) {
    int x = 112;
    tft.fillRect(x + 4, 162, 88, 34, CLR_CARD);
    if (!r.hasSessionStats) {
      tft.setTextColor(CLR_MUTED);
      tft.setTextSize(2);
      tft.setCursor(x + 14, 168);
      tft.print("--.-C");
    } else {
      tft.setTextColor(CLR_TEXT);
      tft.setTextSize(2);
      tft.setCursor(x + 8, 168);
      tft.printf("%4.1fC", r.sessionMax);
    }
    lastMax = r.sessionMax;
  }
  lastHasStats = r.hasSessionStats;

  // Card 2: SD Failsafe
  if (cloud.sdReady != lastSdReady || cloud.sdBufferedCount != lastSdQueued) {
    int x = 216;
    tft.fillRect(x + 4, 162, 88, 34, CLR_CARD);

    if (!cloud.sdReady) {
      tft.setTextColor(CLR_RED);
      tft.setTextSize(2);
      tft.setCursor(x + 10, 164);
      tft.print("NO SD");
      tft.setTextSize(1);
      tft.setCursor(x + 10, 184);
      tft.print("Insert Card");
    } else if (cloud.sdBufferedCount > 0) {
      tft.setTextColor(CLR_AMBER);
      tft.setTextSize(2);
      tft.setCursor(x + 8, 164);
      tft.printf("Q:%lu", (unsigned long)cloud.sdBufferedCount);
      tft.setTextSize(1);
      tft.setCursor(x + 8, 184);
      tft.print("Pending Sync");
    } else {
      tft.setTextColor(CLR_HEADER);
      tft.setTextSize(2);
      tft.setCursor(x + 10, 164);
      tft.print("READY");
      tft.setTextSize(1);
      tft.setTextColor(CLR_MUTED);
      tft.setCursor(x + 10, 184);
      tft.print("Synced · 0 Q");
    }

    lastSdReady = cloud.sdReady;
    lastSdQueued = cloud.sdBufferedCount;
  }
}

static void drawFooter(const CloudState& cloud) {
  if (cloud.batchActive == lastFooterActive &&
      cloud.loggingIntervalSec == lastIntervalSec &&
      cloud.lastRecordedStr == lastRecorded) {
    return;
  }

  tft.fillRect(0, 210, 320, 30, CLR_CARD_ALT);

  if (cloud.batchActive) {
    tft.fillCircle(12, 224, 4, CLR_RED);
    tft.setTextColor(CLR_TEXT);
    tft.setTextSize(1);
    tft.setCursor(22, 220);
    tft.print("RECORDING");
  } else {
    tft.fillCircle(12, 224, 4, CLR_MUTED);
    tft.setTextColor(CLR_MUTED);
    tft.setTextSize(1);
    tft.setCursor(22, 220);
    tft.print("IDLE");
  }

  tft.setTextColor(CLR_TEXT);
  tft.setTextSize(1);
  tft.setCursor(104, 220);
  if (cloud.loggingIntervalSec % 60 == 0) {
    tft.printf("Int:%lum", cloud.loggingIntervalSec / 60);
  } else {
    tft.printf("Int:%lus", cloud.loggingIntervalSec);
  }

  tft.setCursor(166, 220);
  tft.printf("Last:%s", cloud.lastRecordedStr.c_str());

  tft.setTextColor(CLR_MUTED);
  tft.setCursor(268, 220);
  tft.printf("v%s", FIRMWARE_VERSION);

  lastFooterActive = cloud.batchActive;
  lastIntervalSec = cloud.loggingIntervalSec;
  lastRecorded = cloud.lastRecordedStr;
}

void lcdUpdateDashboard(const SensorReading& reading, const CloudState& cloud, const String& timeHHMM) {
  if (!dashboardDrawn) {
    lcdDrawStaticDashboard();
  }

  drawHeaderStatus(cloud.wifiConnected && cloud.cloudOnline, timeHHMM);
  drawHero(reading, cloud);
  drawSessionAndSdCards(reading, cloud);
  drawFooter(cloud);
}
