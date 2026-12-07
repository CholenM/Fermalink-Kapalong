#include "ota_updater.h"
#include "lcd_ui.h"
#include "cloud_sync.h"

#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <Update.h>

bool performHttpsOta(const String& firmwareUrl, const String& targetVersion) {
  if (WiFi.status() != WL_CONNECTED || firmwareUrl.length() == 0) {
    return false;
  }

  Serial.printf("[OTA] Starting update to v%s from %s\n",
                targetVersion.c_str(), firmwareUrl.c_str());
  reportOtaStatus("downloading", ("Downloading v" + targetVersion).c_str());
  lcdShowOtaScreen(targetVersion.c_str(), 0, "Connecting to Supabase Storage...");

  WiFiClientSecure client;
  client.setInsecure();
  client.setTimeout(15000);

  HTTPClient http;
  http.setFollowRedirects(HTTPC_STRICT_FOLLOW_REDIRECTS);
  http.setTimeout(15000);

  if (!http.begin(client, firmwareUrl)) {
    Serial.println("[OTA] HTTP begin failed");
    reportOtaStatus("failed", "HTTP begin failed");
    return false;
  }

  int httpCode = http.GET();
  if (httpCode != HTTP_CODE_OK) {
    String msg = "HTTP " + String(httpCode);
    Serial.printf("[OTA] Download failed: %s\n", msg.c_str());
    reportOtaStatus("failed", msg.c_str());
    http.end();
    return false;
  }

  int contentLength = http.getSize();
  if (contentLength <= 0) {
    Serial.println("[OTA] Invalid firmware size");
    reportOtaStatus("failed", "Invalid firmware content length");
    http.end();
    return false;
  }

  if (!Update.begin((size_t)contentLength)) {
    String errMsg = Update.errorString();
    Serial.printf("[OTA] Update.begin failed: %s\n", errMsg.c_str());
    reportOtaStatus("failed", errMsg.c_str());
    http.end();
    return false;
  }

  WiFiClient* stream = http.getStreamPtr();
  uint8_t buff[1024];
  int written = 0;
  int lastPct = -1;

  while (http.connected() && (written < contentLength)) {
    size_t avail = stream->available();
    if (avail) {
      int readBytes = stream->readBytes(buff, (avail > sizeof(buff)) ? sizeof(buff) : avail);
      if (readBytes > 0) {
        size_t w = Update.write(buff, readBytes);
        if (w != (size_t)readBytes) {
          Serial.println("[OTA] Flash write mismatch");
          Update.abort();
          reportOtaStatus("failed", "Flash write error");
          http.end();
          return false;
        }
        written += readBytes;

        int pct = (written * 100) / contentLength;
        if (pct != lastPct && (pct % 5 == 0 || pct == 100)) {
          lastPct = pct;
          lcdShowOtaScreen(targetVersion.c_str(), pct, "Flashing ESP32-S3... Do not power off");
        }
      }
    }
    delay(1);
  }

  http.end();

  if (written != contentLength || !Update.end(true)) {
    String errMsg = Update.errorString();
    Serial.printf("[OTA] Update.end failed: %s\n", errMsg.c_str());
    reportOtaStatus("failed", errMsg.c_str());
    return false;
  }

  Serial.printf("[OTA] Success! Rebooting into v%s...\n", targetVersion.c_str());
  lcdShowOtaScreen(targetVersion.c_str(), 100, "Update complete! Rebooting...");
  delay(1200);
  ESP.restart();
  return true;
}
