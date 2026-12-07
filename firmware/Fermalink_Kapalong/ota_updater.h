#ifndef OTA_UPDATER_H
#define OTA_UPDATER_H

#include <Arduino.h>

// Downloads and flashes a new .bin firmware image from Supabase Storage over HTTPS.
// Displays progress on the TFT LCD and reboots automatically on success.
bool performHttpsOta(const String& firmwareUrl, const String& targetVersion);

#endif // OTA_UPDATER_H
