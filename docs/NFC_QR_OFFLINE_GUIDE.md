# Offline Phone Access: NFC Tag & QR Code Guide

Because Kapalong Cooperative has inconsistent internet connectivity, every ESP32-S3 logger permanently broadcasts a local Wi-Fi hotspot (`WIFI_AP_STA` mode) with a **Captive Portal** serving a lightweight offline dashboard at `http://192.168.4.1`.

---

## How It Works in the Field

1. **Farmer taps the NFC sticker** (Android) **or scans the QR code** (iOS & Android) on the logger enclosure.
2. The phone automatically joins **`Fermalink-Kapalong-1`** (matching `LOGGER_NUMBER`).
3. The ESP32-S3's **Captive Portal DNS** automatically pops open the local Fermalink dashboard on the phone (no internet required).
4. In the background, the phone **automatically syncs its real clock** to the ESP32-S3 so offline MicroSD recordings still have accurate timestamps.
5. From the local dashboard, farmers can:
   - View live temperature, trend arrow (`↑` / `↓` / `→`), Session Min/Max, and SD queue count.
   - **Start or Stop a Batch** offline (automatically synced to Supabase once internet returns).
   - **Download the active batch CSV** directly from the 16GB MicroSD card.
   - Update the cooperative's Farm Wi-Fi credentials.

---

## 1. Programming the NFC Sticker (Android Auto-Connect)

Use **NTAG215** or **NTAG216** waterproof/anti-metal NFC stickers on the enclosure.

1. Install **NFC Tools** (by wakdev) on an Android phone.
2. Tap **Write → Add a record → Wi-Fi network**.
3. Enter:
   - **Authentication**: `WPA2-Personal`
   - **Encryption**: `AES`
   - **SSID**: `Fermalink-Kapalong-1` *(match `LOGGER_NUMBER`)*
   - **Password**: `fermalink123` *(match `LOCAL_AP_PASSWORD` in `config.h`)*
4. Tap **OK → Write** and hold the phone to the NFC sticker.

> **iOS Note:** Apple iPhones do not allow NFC tags to auto-join Wi-Fi networks. Always place the **QR code label right next to the NFC sticker** so iPhone users and non-NFC Android phones get the exact same 1-scan experience.

---

## 2. Generating the Wi-Fi QR Code (iOS & Non-NFC Android)

Generate a standard Wi-Fi QR code using the payload below (print & laminate on the logger box):

```text
WIFI:T:WPA;S:Fermalink-Kapalong-1;P:fermalink123;;
```

*(For Logger #2, change the SSID to `Fermalink-Kapalong-2`, etc.)*

If a phone's captive portal popup is dismissed, farmers can also open **`http://192.168.4.1`** in Chrome/Safari at any time while connected to `Fermalink-Kapalong-1`.

---

## 3. MicroSD Failsafe & Auto-Cleanup Behavior

- Whenever internet is down during a scheduled 15-minute log, the ESP32-S3 saves the reading to `/queue.jsonl` on the 16GB MicroSD card and increments `SD Queue` on the LCD.
- When Farm Wi-Fi returns, the ESP32-S3 uploads queued readings to Supabase (`ingest_reading`) in small batches and **deletes `/queue.jsonl` once all readings are confirmed uploaded**, keeping the SD card clean.
