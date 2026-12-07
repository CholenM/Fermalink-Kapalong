# ESP32-S3 Flashing & OTA Release Guide (Arduino IDE)

## 1. Install Arduino IDE & ESP32 Board Package

1. Install **Arduino IDE 2.x** from [arduino.cc](https://www.arduino.cc/en/software).
2. Open **File → Preferences** and add to *Additional Boards Manager URLs*:
   ```text
   https://raw.githubusercontent.com/espressif/arduino-esp32/gh-pages/package_esp32_index.json
   ```
3. Open **Tools → Board → Boards Manager**, search **esp32** (by Espressif Systems), and install v3.x (or latest v2.x).

---

## 2. Install Required Libraries

Open **Sketch → Include Library → Manage Libraries...** and install:

1. **OneWire** (by Jim Studt, Tom Pollard, et al.)
2. **DallasTemperature** (by Miles Burton)
3. **Adafruit GFX Library** (by Adafruit)
4. **Adafruit ILI9341** (by Adafruit)
5. **ArduinoJson** (by Benoit Blanchon — v7.x)

*(Built-in ESP32 libraries used automatically: `WiFi`, `WebServer`, `DNSServer`, `WiFiClientSecure`, `HTTPClient`, `Update`, `Preferences`, `SPI`, `SD`.)*

---

## 3. Configure `config.h`

1. Open `firmware/Fermalink_Kapalong/Fermalink_Kapalong.ino` in Arduino IDE.
2. Edit the **`config.h`** tab:
   ```cpp
   #define FIRMWARE_VERSION   "1.0.0"
   #define LOGGER_NUMBER      1
   #define DEVICE_KEY         "kapalong-logger-01-key"
   #define LOCAL_AP_PASSWORD  "fermalink123"
   #define SUPABASE_URL       "https://YOUR_KAPALONG_PROJECT_ID.supabase.co"
   #define SUPABASE_ANON_KEY  "YOUR_KAPALONG_SUPABASE_ANON_KEY"
   ```

---

## 4. ESP32-S3 Board Settings & First USB Flash

1. Connect the ESP32-S3 via USB-C.
2. Under **Tools**, select:
   - **Board**: `ESP32S3 Dev Module`
   - **USB CDC On Boot**: `Enabled` *(required to see Serial Monitor output over native USB-C)*
   - **Partition Scheme**: `Default 4MB with spiffs (1.2MB APP/1.5MB SPIFFS)` or `8M/16M with OTA` *(must include 2× OTA app partitions!)*
   - **Port**: your ESP32-S3 COM port
3. Click **Upload** and open **Serial Monitor (`115200` baud)** to verify:
   - `[SD] Mounted (...)`
   - `[SENSOR] Single DS18B20 on GPIO 4: 1 device(s) found`
   - `[AP] Local hotspot active: SSID=Fermalink-Kapalong-1`

---

## 5. Deploying Future Updates Over-The-Air (OTA)

Once deployed at Kapalong Cooperative, you no longer need a USB cable for experimental updates:

1. Bump `#define FIRMWARE_VERSION` in `config.h` (e.g., `"1.0.1"`).
2. In Arduino IDE, click **Sketch → Export Compiled Binary** (`Ctrl+Alt+S`).
3. Locate the generated `Fermalink_Kapalong.ino.bin` inside the sketch's `build/` folder.
4. Open the Fermalink Kapalong web app in **DEV VIEW → OTA & Dev**.
5. Upload the `.bin` file with version `1.0.1` and release notes, then click **Push v1.0.1** (or **Deploy to All Loggers**).
6. On its next 30-second heartbeat, the ESP32-S3 shows the **OTA FIRMWARE UPDATE** progress bar on the LCD, flashes itself, reboots, and reports `v1.0.1` back to Supabase.
