# Hardware Pinout & Wiring Guide (ESP32-S3)

These pin assignments match the hardware team's verified ESP32-S3 wiring for **Fermalink Kapalong**.

---

## 1. Single DS18B20 Temperature Probe

> **Important:** The DS18B20 `DATA` line requires a **4.7 kΩ pull-up resistor** between `DATA` and `3.3V`.

| Signal | ESP32-S3 GPIO | Notes |
| :--- | :--- | :--- |
| **Active Probe (`Mid`)** | **`GPIO 4`** | Active single probe (`PROBE_PIN` in `config.h`) |
| Spare Header (`Bottom`) | `GPIO 6` | Reserved / unused in single-probe mode |
| Spare Header (`Top`) | `GPIO 15` | Reserved / unused in single-probe mode |
| `VCC` | `3.3V` | Red wire |
| `GND` | `GND` | Black wire |

---

## 2. 2.8" SPI TFT LCD (`240×320` / ILI9341) — Dedicated `FSPI` Bus

Mounted in **Landscape (`320×240`, rotation `1`)**.

| TFT Pin | ESP32-S3 GPIO | Notes |
| :--- | :--- | :--- |
| `VCC` | `3.3V` (or `5V` if module has regulator) | Check silkscreen |
| `GND` | `GND` | Common ground |
| `SCK` | **`GPIO 41`** | Dedicated `FSPI` SCK |
| `MOSI` (`SDI`) | **`GPIO 42`** | Dedicated `FSPI` MOSI |
| `CS` | **`GPIO 1`** | TFT Chip Select |
| `DC` (`D/C`) | **`GPIO 2`** | Data / Command |
| `RST` | `EN` / `3.3V` | Set `TFT_RST` in `config.h` if wired to a GPIO |
| `LED` (`BL`) | `3.3V` | Backlight power |

---

## 3. Onboard 16GB MicroSD Reader (on 2.8" TFT) — Dedicated `HSPI` Bus

Running the TFT on `FSPI` and the MicroSD reader on `HSPI` prevents SPI bus contention. Format the 16GB MicroSD card as **FAT32**.

| SD Card Pin | ESP32-S3 GPIO | Notes |
| :--- | :--- | :--- |
| `SD_CS` | **`GPIO 17`** | MicroSD Chip Select |
| `SD_MOSI` | **`GPIO 8`** | Dedicated `HSPI` MOSI |
| `SD_MISO` | **`GPIO 46`** | Dedicated `HSPI` MISO *(see strapping-pin warning below)* |
| `SD_SCK` | **`GPIO 10`** | Dedicated `HSPI` SCK |

> **Hardware Team Warning (`GPIO 46`):** On the ESP32-S3, `GPIO 46` is an input-only **strapping pin** with an internal pull-down. Some 2.8" TFT SD card slots include an external 10 kΩ pull-up resistor on `MISO`. **Always test cold-booting and resetting the ESP32-S3 with the 16GB MicroSD card inserted.** If the board fails to boot with the card inserted, move `SD_MISO` to a non-strapping GPIO (e.g. `GPIO 9` or `GPIO 11`) and update `#define SD_MISO` in `config.h`.

---

## Troubleshooting

- **Probe shows `ERR` / Disconnected**: Verify `3.3V`, `GND`, `GPIO 4`, and the **4.7 kΩ pull-up resistor**.
- **`NO SD` on LCD**: Ensure the 16GB MicroSD card is formatted as **FAT32**, seated fully, and wired to `CS=17, MOSI=8, MISO=46, SCK=10`.
- **Blank white TFT**: Verify `SCK=41, MOSI=42, CS=1, DC=2, LED=3.3V, RST=EN/3.3V`.
