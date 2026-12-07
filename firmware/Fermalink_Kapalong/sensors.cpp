#include "sensors.h"
#include "config.h"

#include <OneWire.h>
#include <DallasTemperature.h>
#include <math.h>

static OneWire oneWire(PROBE_PIN);
static DallasTemperature probe(&oneWire);

// Rolling window of recent valid samples for trend arrow calculation (~30s at 2s/sample)
#define TREND_WINDOW_SIZE 15
static float trendWindow[TREND_WINDOW_SIZE];
static uint8_t trendCount = 0;
static uint8_t trendIndex = 0;

// Session statistics
static bool sessionStatsReady = false;
static float sessionMinTemp = 999.0f;
static float sessionMaxTemp = -999.0f;
static uint32_t sessionSampleCount = 0;

static bool isValidTemp(float tempC) {
  if (tempC == DEVICE_DISCONNECTED_C) return false;
  if (isnan(tempC)) return false;
  if (tempC < -55.0f || tempC > 125.0f) return false;
  // Filter DS18B20 power-on reset default value (85.0°C)
  if (fabs(tempC - 85.0f) < 0.01f) return false;
  return true;
}

static TempTrend computeTrend(float currentTemp) {
  if (trendCount < 3) {
    return TREND_STABLE;
  }

  // Oldest sample in circular buffer
  uint8_t oldestIdx = (trendCount < TREND_WINDOW_SIZE) ? 0 : trendIndex;
  float delta = currentTemp - trendWindow[oldestIdx];

  if (delta >= TREND_DELTA_THRESHOLD_C) return TREND_RISING;
  if (delta <= -TREND_DELTA_THRESHOLD_C) return TREND_FALLING;
  return TREND_STABLE;
}

static const char* trendToText(TempTrend trend) {
  switch (trend) {
    case TREND_RISING:  return "RISING";
    case TREND_FALLING: return "FALLING";
    case TREND_STABLE:  return "STABLE";
    default:            return "UNKNOWN";
  }
}

void initSensors() {
  probe.begin();
  probe.setResolution(12);
  Serial.printf("[SENSOR] Single DS18B20 on GPIO %d: %d device(s) found\n",
                PROBE_PIN, probe.getDeviceCount());
}

void resetSessionStats() {
  sessionStatsReady = false;
  sessionMinTemp = 999.0f;
  sessionMaxTemp = -999.0f;
  sessionSampleCount = 0;
}

SensorReading readSensors() {
  SensorReading r;
  r.temperature = NAN;
  r.probeOk = false;
  r.trend = TREND_UNKNOWN;
  r.trendText = "UNKNOWN";
  r.hasSessionStats = sessionStatsReady;
  r.sessionMin = sessionMinTemp;
  r.sessionMax = sessionMaxTemp;
  r.sessionSamples = sessionSampleCount;

  probe.requestTemperatures();
  float t = probe.getTempCByIndex(0);

  if (isValidTemp(t)) {
    r.temperature = t;
    r.probeOk = true;

    // Update rolling trend buffer
    trendWindow[trendIndex] = t;
    trendIndex = (trendIndex + 1) % TREND_WINDOW_SIZE;
    if (trendCount < TREND_WINDOW_SIZE) trendCount++;

    r.trend = computeTrend(t);
    r.trendText = trendToText(r.trend);

    // Update session min/max
    if (!sessionStatsReady) {
      sessionMinTemp = t;
      sessionMaxTemp = t;
      sessionStatsReady = true;
    } else {
      if (t < sessionMinTemp) sessionMinTemp = t;
      if (t > sessionMaxTemp) sessionMaxTemp = t;
    }
    sessionSampleCount++;

    r.hasSessionStats = true;
    r.sessionMin = sessionMinTemp;
    r.sessionMax = sessionMaxTemp;
    r.sessionSamples = sessionSampleCount;
  }

  return r;
}
