#ifndef SENSORS_H
#define SENSORS_H

#include <Arduino.h>

enum TempTrend {
  TREND_UNKNOWN = 0,
  TREND_STABLE,
  TREND_RISING,
  TREND_FALLING
};

struct SensorReading {
  float temperature;
  bool probeOk;
  TempTrend trend;
  const char* trendText;

  // Session statistics (reset when a new batch starts)
  bool hasSessionStats;
  float sessionMin;
  float sessionMax;
  uint32_t sessionSamples;
};

void initSensors();
SensorReading readSensors();
void resetSessionStats();

#endif // SENSORS_H
