#ifndef LCD_UI_H
#define LCD_UI_H

#include <Arduino.h>
#include "sensors.h"
#include "cloud_sync.h"

void initLcd();
void lcdShowBootScreen();
void lcdShowOtaScreen(const char* version, int percent, const char* statusMsg);
void lcdDrawStaticDashboard();
void lcdUpdateDashboard(const SensorReading& reading, const CloudState& cloud, const String& timeHHMM);

#endif // LCD_UI_H
