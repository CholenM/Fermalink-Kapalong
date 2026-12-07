# Fermalink — Kapalong Cooperative

**Fermalink Kapalong** is a single-probe IoT temperature monitoring platform built for **ESP32-S3 + 1× DS18B20 temperature probe + 2.8" ILI9341 TFT LCD (with onboard 16GB MicroSD reader)**, backed by **Supabase (PostgreSQL + Realtime + Storage)** and a mobile-first **React PWA dashboard** deployed on **Vercel**.

Designed specifically for Kapalong Cooperative's field requirements:
- **Neutral Single-Probe Monitoring**: Records and displays raw temperature without proprietary fermentation ranges or classifications.
- **15-Minute Default Logging Interval**: Configured for Kapalong (editable remotely from the Developer Dashboard).
- **16GB MicroSD Offline Failsafe**: Automatically queues readings onto the MicroSD card when internet is unavailable, uploads them to Supabase once connectivity returns, and deletes the uploaded queue so storage never clogs.
- **Offline Phone Access via NFC & QR**: Broadcasts a permanent local Wi-Fi hotspot (`Fermalink-Kapalong-<N>`) with a **Captive Portal** so farmers can tap an NFC sticker or scan a QR code to view live temperatures, start/stop batches, and download CSV logs even with zero internet.
- **Developer OTA Firmware Manager**: Upload compiled ESP32-S3 `.bin` builds from the Developer-only dashboard and push Over-The-Air updates to loggers remotely (hidden in Client/Admin view).
- **LCD & Dashboard Session Stats + Trend Arrow**: Displays live temperature, rising/falling/stable trend (`↑` / `↓` / `→`), Session Min/Max, duration, reading count, and SD queue health.

---

## Directory Structure

```text
Fermalink-Kapalong/
├── docs/
│   ├── HARDWARE_PINOUT.md      # ESP32-S3 + DS18B20 (GPIO 4) + TFT + Onboard MicroSD
│   ├── SUPABASE_SETUP.md       # Kapalong Supabase DB, Storage (OTA), & Roles
│   ├── FLASHING_GUIDE.md       # Arduino IDE 2.x ESP32-S3 flashing & .bin export
│   ├── DEPLOYMENT_GUIDE.md     # Deploying the Kapalong PWA to Vercel
│   └── NFC_QR_OFFLINE_GUIDE.md # Setting up NFC tags & QR codes for offline phones
├── supabase/
│   └── schema.sql              # Tables, RLS, OTA Storage policies, Realtime & RPC
├── firmware/
│   └── Fermalink_Kapalong/     # Arduino IDE sketch for ESP32-S3
└── web/                        # React + Vite + Tailwind CSS PWA dashboard
```

---

## Quick Start

1. **Set up Supabase**: Follow [docs/SUPABASE_SETUP.md](docs/SUPABASE_SETUP.md) and run [supabase/schema.sql](supabase/schema.sql).
2. **Wire & Flash ESP32-S3**: Follow [docs/HARDWARE_PINOUT.md](docs/HARDWARE_PINOUT.md) and [docs/FLASHING_GUIDE.md](docs/FLASHING_GUIDE.md).
3. **Set up NFC & QR Labels**: Follow [docs/NFC_QR_OFFLINE_GUIDE.md](docs/NFC_QR_OFFLINE_GUIDE.md) to program the enclosure NFC tag and print the Wi-Fi QR code.
4. **Deploy Web Dashboard**: Follow [docs/DEPLOYMENT_GUIDE.md](docs/DEPLOYMENT_GUIDE.md) to deploy to Vercel.
