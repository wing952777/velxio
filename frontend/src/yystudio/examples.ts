/**
 * Official YYStudio Example Projects for Velxio + ESP-EMU.
 *
 * Strictly covers YYStudio's 2 official boards (`esp32-c3-tft-devkit`, `spark-c3`)
 * and 6 official electronic sensor modules across Arduino C++ & browser MicroPython.
 */

import type { ExampleProject } from '../data/examples';
import { yyAssetUrl } from './paths';

/** Precompiled ESP32-C3 .bin firmware URLs for zero-backend instant playback in ESP-EMU */
export const YY_EXAMPLE_PRECOMPILED_FIRMWARE: Record<string, string> = {
  'yy-c003-imu': yyAssetUrl('yystudio/firmware/GetSensorData_v1.0_20251004_0x0.bin'),
  'yy-c003-bme690': yyAssetUrl('yystudio/firmware/bme690-esp32c3-sda8-scl10-merged.bin'),
  'yy-c003-fpc-sht30': yyAssetUrl('yystudio/firmware/fpc-sensor-probe-sht30_0x0.bin'),
  'yy-c003-fpc-sht40': yyAssetUrl('yystudio/firmware/fpc-sensor-probe-sht40_0x0.bin'),
};

function makeWire(
  id: string,
  fromComp: string,
  fromPin: string,
  toComp: string,
  toPin: string,
  color: string,
) {
  return {
    id,
    start: { componentId: fromComp, pinName: fromPin },
    end: { componentId: toComp, pinName: toPin },
    color,
  };
}

export const YY_EXAMPLES: ExampleProject[] = [
  // 1. Browser MicroPython Sensor Lab (zero-install, runs user Python code directly in ESP-EMU!)
  {
    id: 'yy-c003-mpy-lab',
    title: 'ESP32-C3 TFT Devkit · MicroPython Sensor Lab (OPT3001 + BME690)',
    description:
      'Runs live MicroPython directly in browser ESP-EMU with zero compiler setup! Scans I²C (GPIO8/GPIO10), reads FPC-OPT3001 (0x44) + BME690 (0x76), and toggles TFT backlight GPIO5. Click sensors while running to drag live sliders.',
    category: 'sensors',
    difficulty: 'beginner',
    boardType: 'esp32-c3-tft-devkit',
    boardFilter: 'esp32-c3-tft-devkit',
    languageMode: 'micropython',
    tags: ['yystudio', 'esp32-c3', 'c003', 'micropython', 'opt3001', 'bme690', 'i2c', 'no-backend'],
    components: [
      {
        id: 'opt3001-1',
        type: 'yy-fpc-opt3001',
        x: 16,
        y: 225,
        properties: { lux: 480 },
      },
      {
        id: 'bme690-1',
        type: 'yy-bme690-module',
        x: 475,
        y: 120,
        properties: {
          address: '0x76',
          temperatureC: 24.5,
          humidityRh: 48.0,
          pressurePa: 101325,
          gasResistanceOhm: 52000,
        },
      },
    ],
    wires: [
      // CON1 Grove 5V → BME690 Left Grove
      makeWire('w-bme-gnd', 'esp32-c3-tft-devkit', 'GROVE_GND', 'bme690-1', 'GND', '#475569'),
      makeWire('w-bme-vcc', 'esp32-c3-tft-devkit', 'GROVE_5V', 'bme690-1', 'VCC', '#ef4444'),
      makeWire('w-bme-sda', 'esp32-c3-tft-devkit', 'GROVE_SDA', 'bme690-1', 'SDA', '#eab308'),
      makeWire('w-bme-scl', 'esp32-c3-tft-devkit', 'GROVE_SCL', 'bme690-1', 'SCL', '#22c55e'),
      // FPC2 3.3V → FPC-OPT3001 (3.6V MAX, straight parallel lines!)
      makeWire('w-opt-gnd', 'esp32-c3-tft-devkit', 'FPC_GND', 'opt3001-1', 'GND', '#475569'),
      makeWire('w-opt-sda', 'esp32-c3-tft-devkit', 'FPC_SDA', 'opt3001-1', 'SDA', '#eab308'),
      makeWire('w-opt-scl', 'esp32-c3-tft-devkit', 'FPC_SCL', 'opt3001-1', 'SCL', '#22c55e'),
      makeWire('w-opt-int', 'esp32-c3-tft-devkit', 'FPC_INT', 'opt3001-1', 'INT', '#60a5fa'),
      makeWire('w-opt-vcc', 'esp32-c3-tft-devkit', 'FPC_3V3', 'opt3001-1', 'VCC', '#ef4444'),
    ],
    code: `# YYStudio ESP32-C3 TFT Devkit · Browser MicroPython Sensor Lab
# Zero install needed — click Run to execute directly in browser ESP-EMU!
# Switch to 3D mode to press RST/BOT buttons or unplug/replug sensors live!

import machine
import time

blk = machine.Pin(5, machine.Pin.OUT)
blk.value(1)

i2c = machine.I2C(0, scl=machine.Pin(10), sda=machine.Pin(8), freq=100000)
opt_ready = False

step = 0
while True:
    step += 1
    blk.value(step % 2)
    found = i2c.scan()

    # OPT3001 (0x44) — handles live hot-unplug & replug gracefully
    if 0x44 in found:
        try:
            if not opt_ready:
                i2c.writeto_mem(0x44, 0x01, bytes([0xCE, 0x10]))
                opt_ready = True
                print("[HOT-PLUG] FPC-OPT3001 (0x44) connected & configured")
            raw = i2c.readfrom_mem(0x44, 0x00, 2)
            word = (raw[0] << 8) | raw[1]
            lux = 0.01 * (1 << ((word >> 12) & 0x0F)) * (word & 0x0FFF)
            lux_str = "{:.2f} lx".format(lux)
        except OSError:
            opt_ready = False
            lux_str = "UNPLUGGED (NACK)"
    else:
        if opt_ready:
            print("[HOT-PLUG] FPC-OPT3001 (0x44) unplugged!")
            opt_ready = False
        lux_str = "UNPLUGGED"

    bme_str = "0x76 OK" if 0x76 in found else "UNPLUGGED"
    print("step={} bus={} opt3001={} bme690={} blk={}".format(
        step, [hex(a) for a in found], lux_str, bme_str, blk.value()
    ))
    time.sleep_ms(700)
`,
  },

  // 2. Spark-C3 MicroPython Live Temp/RH Monitor (FPC-SHT40 + Onboard Blue USR LED)
  {
    id: 'yy-spark-mpy-sht40',
    title: 'Spark-C3 · MicroPython FPC-SHT40 Temp/RH Alert',
    description:
      'Zero-install browser MicroPython on Spark-C3! Reads FPC-SHT40 over I²C (IO8=SDA, IO2=SCL) and lights the onboard blue USR LED (IO18) whenever temperature >= 28 °C.',
    category: 'sensors',
    difficulty: 'beginner',
    boardType: 'spark-c3',
    boardFilter: 'spark-c3',
    languageMode: 'micropython',
    tags: ['yystudio', 'spark-c3', 'micropython', 'sht40', 'temperature', 'humidity', 'i2c'],
    components: [
      {
        id: 'sht40-1',
        type: 'yy-fpc-sht40',
        x: 16,
        y: 175,
        properties: { temperatureC: 30.2, humidityRh: 62.0 },
      },
    ],
    wires: [
      // Spark-C3 -> FPC-SHT40 (3.3V SAFE, SDA=IO8, SCL=IO2)
      makeWire('w-sht-vcc', 'spark-c3', '3V3', 'sht40-1', 'VCC', '#ef4444'),
      makeWire('w-sht-gnd', 'spark-c3', 'GND', 'sht40-1', 'GND', '#475569'),
      makeWire('w-sht-sda', 'spark-c3', 'IO8', 'sht40-1', 'SDA', '#eab308'),
      makeWire('w-sht-scl', 'spark-c3', 'IO2', 'sht40-1', 'SCL', '#22c55e'),
    ],
    code: `# YYStudio Spark-C3 + FPC-SHT40 (Browser MicroPython)
# Switch to 3D mode to adjust Temperature or unplug/replug FPC-SHT40 live!

import machine
import time

usr_led = machine.Pin(18, machine.Pin.OUT)  # Blue Spark-C3 onboard LED
i2c = machine.I2C(0, scl=machine.Pin(2), sda=machine.Pin(8), freq=100000)

while True:
    try:
        i2c.writeto(0x44, bytes([0xFD]))
        time.sleep_ms(20)
        raw = i2c.readfrom(0x44, 6)
        st = (raw[0] << 8) | raw[1]
        srh = (raw[3] << 8) | raw[4]
        temp_c = -45.0 + 175.0 * st / 65535.0
        rh = max(0.0, min(100.0, -6.0 + 125.0 * srh / 65535.0))

        alert = 1 if temp_c >= 28.0 else 0
        usr_led.value(alert)
        print("temp={:.2f}C rh={:.1f}% alert_led={}".format(temp_c, rh, "ON" if alert else "OFF"))
    except OSError:
        usr_led.value(0)
        print("[HOT-PLUG] FPC-SHT40 (0x44) unplugged (I2C NACK)")
    time.sleep_ms(700)
`,
  },

  // 3. C003 + IMU Module (BMI270 + BMM150)
  {
    id: 'yy-c003-imu',
    title: 'ESP32-C3 TFT Devkit · IMU Module (BMI270 + BMM150)',
    description:
      '9-axis accelerometer, gyroscope, and AUX magnetometer on Grove CON1 (SDA=GPIO8, SCL=GPIO10). Includes precompiled GetSensorData firmware for instant ESP-EMU playback.',
    category: 'sensors',
    difficulty: 'beginner',
    boardType: 'esp32-c3-tft-devkit',
    boardFilter: 'esp32-c3-tft-devkit',
    tags: ['yystudio', 'esp32-c3', 'imu', 'bmi270', 'bmm150', '9dof', 'grove', 'arduino'],
    components: [
      {
        id: 'imu-1',
        type: 'yy-imu-module',
        x: 475,
        y: 120,
        properties: {
          accelXG: 0.02,
          accelYG: -0.01,
          accelZG: 1.0,
          gyroXDps: 0.15,
          gyroYDps: -0.1,
          gyroZDps: 0.05,
          magXUt: 22.0,
          magYUt: -6.0,
          magZUt: 41.0,
        },
      },
    ],
    wires: [
      makeWire('w-imu-gnd', 'esp32-c3-tft-devkit', 'GROVE_GND', 'imu-1', 'GND', '#475569'),
      makeWire('w-imu-vcc', 'esp32-c3-tft-devkit', 'GROVE_5V', 'imu-1', 'VCC', '#ef4444'),
      makeWire('w-imu-sda', 'esp32-c3-tft-devkit', 'GROVE_SDA', 'imu-1', 'SDA', '#eab308'),
      makeWire('w-imu-scl', 'esp32-c3-tft-devkit', 'GROVE_SCL', 'imu-1', 'SCL', '#22c55e'),
    ],
    code: `#include <Arduino.h>
#include <Wire.h>
#include "Arduino_BMI270_BMM150.h"

// YYStudio ESP32-C3 TFT Devkit V3 · Grove CON1: SDA=GPIO8, SCL=GPIO10
constexpr int I2C_SDA = 8;
constexpr int I2C_SCL = 10;

void setup() {
  Serial.begin(115200);
  Wire.begin(I2C_SDA, I2C_SCL);

  if (!IMU.begin()) {
    Serial.println("YYStudio IMU Module (BMI270 + BMM150) init failed!");
    while (true) delay(1000);
  }
  Serial.println("YYStudio IMU Module ready");
}

void loop() {
  float ax, ay, az, gx, gy, gz, mx, my, mz;
  if (IMU.accelerationAvailable() && IMU.readAcceleration(ax, ay, az)) {
    Serial.printf("accel: %.2f %.2f %.2f\\n", ax, ay, az);
  }
  if (IMU.gyroscopeAvailable() && IMU.readGyroscope(gx, gy, gz)) {
    Serial.printf("gyro: %.2f %.2f %.2f\\n", gx, gy, gz);
  }
  if (IMU.magneticFieldAvailable() && IMU.readMagneticField(mx, my, mz)) {
    Serial.printf("mag: %.2f %.2f %.2f\\n", mx, my, mz);
  }
  delay(250);
}
`,
  },

  // 4. C003 + BME690 Module
  {
    id: 'yy-c003-bme690',
    title: 'ESP32-C3 TFT Devkit · BME690 Environmental & Gas',
    description:
      'Bosch BME690 temperature, humidity, pressure, and VOC gas resistance sensor on Grove CON1 (0x76). Includes precompiled BSEC3/BME690 firmware for instant ESP-EMU playback.',
    category: 'sensors',
    difficulty: 'beginner',
    boardType: 'esp32-c3-tft-devkit',
    boardFilter: 'esp32-c3-tft-devkit',
    tags: ['yystudio', 'esp32-c3', 'bme690', 'gas', 'temperature', 'pressure', 'grove', 'arduino'],
    components: [
      {
        id: 'bme690-1',
        type: 'yy-bme690-module',
        x: 475,
        y: 120,
        properties: {
          address: '0x76',
          temperatureC: 24.5,
          humidityRh: 48.0,
          pressurePa: 101325,
          gasResistanceOhm: 52000,
        },
      },
    ],
    wires: [
      makeWire('w-bme-gnd', 'esp32-c3-tft-devkit', 'GROVE_GND', 'bme690-1', 'GND', '#475569'),
      makeWire('w-bme-vcc', 'esp32-c3-tft-devkit', 'GROVE_5V', 'bme690-1', 'VCC', '#ef4444'),
      makeWire('w-bme-sda', 'esp32-c3-tft-devkit', 'GROVE_SDA', 'bme690-1', 'SDA', '#eab308'),
      makeWire('w-bme-scl', 'esp32-c3-tft-devkit', 'GROVE_SCL', 'bme690-1', 'SCL', '#22c55e'),
    ],
    code: `#include <Arduino.h>
#include <Wire.h>
#include <bme69xLibrary.h>

constexpr int I2C_SDA = 8;
constexpr int I2C_SCL = 10;

Bme69x bme;

void setup() {
  Serial.begin(115200);
  Wire.begin(I2C_SDA, I2C_SCL);

  bme.begin(BME69X_I2C_ADDR_LOW, Wire); // 0x76 (SDO/TP1 LOW)
  if (bme.checkStatus() == BME69X_ERROR) {
    Serial.println("BME690 init failed — check wiring or 0x76/0x77 address");
    while (true) delay(1000);
  }
  bme.setTPH();
  bme.setHeaterProf(300, 100);
  Serial.println("YYStudio BME690 Module ready");
}

void loop() {
  bme69xData data;
  bme.setOpMode(BME69X_FORCED_MODE);
  delayMicroseconds(bme.getMeasDur());
  if (bme.fetchData()) {
    bme.getData(data);
    Serial.printf("temp: %.2f\\trh: %.2f\\thPa: %.2f\\tgas: %.0f\\n",
                  data.temperature, data.humidity, data.pressure / 100.0f, data.gas_resistance);
  }
  delay(1000);
}
`,
  },

  // 5. C003 + SVM41 Air Quality (3.3V safe header wiring)
  {
    id: 'yy-c003-svm41',
    title: 'ESP32-C3 TFT Devkit · SVM41 Air Quality (VOC/NOx)',
    description:
      'Sensirion SVM41 (SGP41 + SHT41) VOC & NOx air quality module powered safely from the 3V3 header pin (avoiding 5V Grove logic mismatch on ESP32-C3).',
    category: 'sensors',
    difficulty: 'intermediate',
    boardType: 'esp32-c3-tft-devkit',
    boardFilter: 'esp32-c3-tft-devkit',
    tags: ['yystudio', 'esp32-c3', 'svm41', 'sgp41', 'voc', 'nox', 'air-quality', 'arduino'],
    components: [
      {
        id: 'svm41-1',
        type: 'yy-svm41-module',
        x: 475,
        y: 100,
        properties: {
          protocol: 'i2c',
          instantWarmup: true,
          temperatureC: 23.5,
          humidityRh: 45.0,
          vocIndex: 115,
          noxIndex: 12,
        },
      },
    ],
    wires: [
      // Power from 3V3 header so SVM41 I2C logic matches ESP32-C3 3.3V!
      makeWire('w-svm-vcc', 'esp32-c3-tft-devkit', '3V3', 'svm41-1', 'VCC', '#ef4444'),
      makeWire('w-svm-gnd', 'esp32-c3-tft-devkit', 'GND', 'svm41-1', 'GND', '#475569'),
      makeWire('w-svm-sda', 'esp32-c3-tft-devkit', 'GPIO8', 'svm41-1', 'SDA', '#eab308'),
      makeWire('w-svm-scl', 'esp32-c3-tft-devkit', 'GPIO10', 'svm41-1', 'SCL', '#22c55e'),
    ],
    code: `#include <Arduino.h>
#include <SensirionI2CSvm41.h>
#include <Wire.h>

// IMPORTANT: Power SVM41 from 3V3 header (not 5V Grove) on ESP32-C3!
constexpr int I2C_SDA = 8;
constexpr int I2C_SCL = 10;

SensirionI2CSvm41 svm41;

void setup() {
  Serial.begin(115200);
  Wire.begin(I2C_SDA, I2C_SCL);
  Wire.setClock(100000);

  svm41.begin(Wire);
  svm41.deviceReset();
  delay(200);
  svm41.startMeasurement();
  Serial.println("YYStudio SVM41 Module started (I2C 0x6A)");
}

void loop() {
  delay(1000);
  float humidity = 0, temperature = 0, vocIndex = 0, noxIndex = 0;
  if (svm41.readMeasuredValues(humidity, temperature, vocIndex, noxIndex) == 0) {
    Serial.printf("temp: %.2f\\trh: %.2f\\tvoc: %.1f\\tnox: %.1f\\n",
                  temperature, humidity, vocIndex, noxIndex);
  }
}
`,
  },

  // 6. C003 + FPC-SHT30
  {
    id: 'yy-c003-fpc-sht30',
    title: 'ESP32-C3 TFT Devkit · FPC-SHT30 Temp & RH Probe',
    description:
      'Flexible polyimide SHT30 probe connected to the board FPC2 3.3V sensor port (0x44). Includes precompiled probe firmware for instant ESP-EMU playback.',
    category: 'sensors',
    difficulty: 'beginner',
    boardType: 'esp32-c3-tft-devkit',
    boardFilter: 'esp32-c3-tft-devkit',
    tags: ['yystudio', 'esp32-c3', 'fpc', 'sht30', 'temperature', 'humidity', 'arduino'],
    components: [
      {
        id: 'sht30-1',
        type: 'yy-fpc-sht30',
        x: 16,
        y: 225,
        properties: { temperatureC: 25.2, humidityRh: 52.5 },
      },
    ],
    wires: [
      makeWire('w-sht30-gnd', 'esp32-c3-tft-devkit', 'FPC_GND', 'sht30-1', 'GND', '#475569'),
      makeWire('w-sht30-sda', 'esp32-c3-tft-devkit', 'FPC_SDA', 'sht30-1', 'SDA', '#eab308'),
      makeWire('w-sht30-scl', 'esp32-c3-tft-devkit', 'FPC_SCL', 'sht30-1', 'SCL', '#22c55e'),
      makeWire('w-sht30-vcc', 'esp32-c3-tft-devkit', 'FPC_3V3', 'sht30-1', 'VCC', '#ef4444'),
    ],
    code: `#include <Arduino.h>
#include <SensirionI2cSht3x.h>
#include <Wire.h>

constexpr int I2C_SDA = 8;
constexpr int I2C_SCL = 10;

SensirionI2cSht3x sht30;

void setup() {
  Serial.begin(115200);
  Wire.begin(I2C_SDA, I2C_SCL);

  sht30.begin(Wire, SHT30_I2C_ADDR_44);
  sht30.stopMeasurement();
  delay(2);
  sht30.softReset();
  delay(50);
  sht30.startPeriodicMeasurement(REPEATABILITY_MEDIUM, MPS_ONE_PER_SECOND);
  Serial.println("YYStudio FPC-SHT30 (0x44) periodic measurement started");
}

void loop() {
  float temperature = 0.0f, humidity = 0.0f;
  if (sht30.blockingReadMeasurement(temperature, humidity) == 0) {
    Serial.printf("aTemperature: %.2f\\taHumidity: %.2f\\n", temperature, humidity);
  }
  delay(1000);
}
`,
  },

  // 7. C003 + FPC-SHT40
  {
    id: 'yy-c003-fpc-sht40',
    title: 'ESP32-C3 TFT Devkit · FPC-SHT40 Ultra-Low-Power Probe',
    description:
      'Sensirion SHT40 flexible probe powered safely via FPC2 3.3V (max 3.6V). Includes precompiled probe firmware for instant ESP-EMU playback.',
    category: 'sensors',
    difficulty: 'beginner',
    boardType: 'esp32-c3-tft-devkit',
    boardFilter: 'esp32-c3-tft-devkit',
    tags: ['yystudio', 'esp32-c3', 'fpc', 'sht40', 'temperature', 'humidity', 'arduino'],
    components: [
      {
        id: 'sht40-1',
        type: 'yy-fpc-sht40',
        x: 16,
        y: 225,
        properties: { temperatureC: 24.8, humidityRh: 49.0 },
      },
    ],
    wires: [
      makeWire('w-sht40-gnd', 'esp32-c3-tft-devkit', 'FPC_GND', 'sht40-1', 'GND', '#475569'),
      makeWire('w-sht40-sda', 'esp32-c3-tft-devkit', 'FPC_SDA', 'sht40-1', 'SDA', '#eab308'),
      makeWire('w-sht40-scl', 'esp32-c3-tft-devkit', 'FPC_SCL', 'sht40-1', 'SCL', '#22c55e'),
      makeWire('w-sht40-vcc', 'esp32-c3-tft-devkit', 'FPC_3V3', 'sht40-1', 'VCC', '#ef4444'),
    ],
    code: `#include <Arduino.h>
#include <SensirionI2cSht4x.h>
#include <Wire.h>

// FPC-SHT40 requires 1.08–3.6V MAX — use the 3.3V FPC2 sensor port!
constexpr int I2C_SDA = 8;
constexpr int I2C_SCL = 10;

SensirionI2cSht4x sht40;

void setup() {
  Serial.begin(115200);
  Wire.begin(I2C_SDA, I2C_SCL);

  sht40.begin(Wire, SHT40_I2C_ADDR_44);
  sht40.softReset();
  delay(10);

  uint32_t sn = 0;
  if (sht40.serialNumber(sn) == 0) {
    Serial.printf("FPC-SHT40 Serial: 0x%08X\\n", sn);
  }
}

void loop() {
  float temperature = 0.0f, humidity = 0.0f;
  if (sht40.measureHighPrecision(temperature, humidity) == 0) {
    Serial.printf("aTemperature: %.2f\\taHumidity: %.2f\\n", temperature, humidity);
  }
  delay(1000);
}
`,
  },

  // 8. C003 + FPC-OPT3001
  {
    id: 'yy-c003-fpc-opt3001',
    title: 'ESP32-C3 TFT Devkit · FPC-OPT3001 Light & Interrupt',
    description:
      'TI OPT3001 ambient light probe (0.01–83,000 lx) connected via FPC2 3.3V with active-LOW INT alert wired to GPIO7.',
    category: 'sensors',
    difficulty: 'intermediate',
    boardType: 'esp32-c3-tft-devkit',
    boardFilter: 'esp32-c3-tft-devkit',
    tags: ['yystudio', 'esp32-c3', 'fpc', 'opt3001', 'lux', 'light', 'interrupt', 'arduino'],
    components: [
      {
        id: 'opt3001-1',
        type: 'yy-fpc-opt3001',
        x: 16,
        y: 225,
        properties: { lux: 320 },
      },
    ],
    wires: [
      makeWire('w-opt-gnd', 'esp32-c3-tft-devkit', 'FPC_GND', 'opt3001-1', 'GND', '#475569'),
      makeWire('w-opt-sda', 'esp32-c3-tft-devkit', 'FPC_SDA', 'opt3001-1', 'SDA', '#eab308'),
      makeWire('w-opt-scl', 'esp32-c3-tft-devkit', 'FPC_SCL', 'opt3001-1', 'SCL', '#22c55e'),
      makeWire('w-opt-int', 'esp32-c3-tft-devkit', 'FPC_INT', 'opt3001-1', 'INT', '#60a5fa'),
      makeWire('w-opt-vcc', 'esp32-c3-tft-devkit', 'FPC_3V3', 'opt3001-1', 'VCC', '#ef4444'),
    ],
    code: `#include <Arduino.h>
#include <Wire.h>

constexpr int I2C_SDA = 8;
constexpr int I2C_SCL = 10;
constexpr int OPT_INT_PIN = 7;
constexpr uint8_t OPT3001_ADDR = 0x44;
constexpr uint16_t OPT3001_CFG_CONT_AUTO = 0xCE10;

float readOpt3001Lux() {
  Wire.beginTransmission(OPT3001_ADDR);
  Wire.write(0x00);
  Wire.endTransmission();

  Wire.requestFrom(OPT3001_ADDR, (uint8_t)2);
  if (Wire.available() < 2) return -1.0f;
  uint16_t raw = ((uint16_t)Wire.read() << 8) | Wire.read();
  uint8_t exp = (raw >> 12) & 0x0F;
  uint16_t mant = raw & 0x0FFF;
  return 0.01f * (float)(1U << exp) * (float)mant;
}

void setup() {
  Serial.begin(115200);
  pinMode(OPT_INT_PIN, INPUT_PULLUP);
  Wire.begin(I2C_SDA, I2C_SCL, 100000);

  Wire.beginTransmission(OPT3001_ADDR);
  Wire.write(0x01);
  Wire.write(OPT3001_CFG_CONT_AUTO >> 8);
  Wire.write(OPT3001_CFG_CONT_AUTO & 0xFF);
  Wire.endTransmission();
  Serial.println("YYStudio FPC-OPT3001 ready");
}

void loop() {
  float lux = readOpt3001Lux();
  Serial.printf("lux: %.2f\\tintPin: %d\\n", lux, digitalRead(OPT_INT_PIN));
  delay(800);
}
`,
  },

  // 9. C003 Multi-Sensor Station (IMU + Dual BME690 0x76/0x77 + FPC-OPT3001)
  {
    id: 'yy-c003-multi-sensor',
    title: 'ESP32-C3 TFT Devkit · Multi-Sensor Bus (IMU + Dual BME690 + OPT3001)',
    description:
      'Demonstrates zero-conflict YYStudio I²C daisy chaining: IMU (0x68) + BME690 #1 (0x76) + BME690 #2 (0x77) on Grove CON1 + FPC-OPT3001 (0x44) on FPC2.',
    category: 'sensors',
    difficulty: 'advanced',
    boardType: 'esp32-c3-tft-devkit',
    boardFilter: 'esp32-c3-tft-devkit',
    languageMode: 'micropython',
    tags: ['yystudio', 'esp32-c3', 'multi-sensor', 'imu', 'bme690', 'opt3001', 'i2c', 'micropython'],
    components: [
      { id: 'imu-1', type: 'yy-imu-module', x: 475, y: 40, properties: {} },
      {
        id: 'bme690-a',
        type: 'yy-bme690-module',
        x: 705,
        y: 40,
        properties: { address: '0x76', temperatureC: 24.0, humidityRh: 45.0 },
      },
      {
        id: 'bme690-b',
        type: 'yy-bme690-module',
        x: 705,
        y: 200,
        properties: { address: '0x77', temperatureC: 27.5, humidityRh: 55.0 },
      },
      {
        id: 'opt3001-1',
        type: 'yy-fpc-opt3001',
        x: 16,
        y: 225,
        properties: { lux: 650 },
      },
    ],
    wires: [
      // Board Grove -> IMU Left
      makeWire('w-m1', 'esp32-c3-tft-devkit', 'GROVE_GND', 'imu-1', 'GND', '#475569'),
      makeWire('w-m2', 'esp32-c3-tft-devkit', 'GROVE_5V', 'imu-1', 'VCC', '#ef4444'),
      makeWire('w-m3', 'esp32-c3-tft-devkit', 'GROVE_SDA', 'imu-1', 'SDA', '#eab308'),
      makeWire('w-m4', 'esp32-c3-tft-devkit', 'GROVE_SCL', 'imu-1', 'SCL', '#22c55e'),
      // IMU Right -> BME690 #1 (0x76)
      makeWire('w-m5', 'imu-1', 'GND_R', 'bme690-a', 'GND', '#475569'),
      makeWire('w-m6', 'imu-1', 'VCC_R', 'bme690-a', 'VCC', '#ef4444'),
      makeWire('w-m7', 'imu-1', 'SDA_R', 'bme690-a', 'SDA', '#eab308'),
      makeWire('w-m8', 'imu-1', 'SCL_R', 'bme690-a', 'SCL', '#22c55e'),
      // BME690 #1 Pmod -> BME690 #2 (0x77)
      makeWire('w-m9', 'bme690-a', 'GND_P', 'bme690-b', 'GND', '#475569'),
      makeWire('w-m10', 'bme690-a', 'VCC_P', 'bme690-b', 'VCC', '#ef4444'),
      makeWire('w-m11', 'bme690-a', 'SDA_P', 'bme690-b', 'SDA', '#eab308'),
      makeWire('w-m12', 'bme690-a', 'SCL_P', 'bme690-b', 'SCL', '#22c55e'),
      // Board FPC2 -> OPT3001 (0x44)
      makeWire('w-m13', 'esp32-c3-tft-devkit', 'FPC_GND', 'opt3001-1', 'GND', '#475569'),
      makeWire('w-m14', 'esp32-c3-tft-devkit', 'FPC_SDA', 'opt3001-1', 'SDA', '#eab308'),
      makeWire('w-m15', 'esp32-c3-tft-devkit', 'FPC_SCL', 'opt3001-1', 'SCL', '#22c55e'),
      makeWire('w-m16', 'esp32-c3-tft-devkit', 'FPC_INT', 'opt3001-1', 'INT', '#60a5fa'),
      makeWire('w-m17', 'esp32-c3-tft-devkit', 'FPC_3V3', 'opt3001-1', 'VCC', '#ef4444'),
    ],
    code: `# YYStudio Multi-Sensor Bus Scanner (MicroPython in ESP-EMU)
# Expected I2C devices on GPIO8 (SDA) / GPIO10 (SCL):
#   0x44 -> FPC-OPT3001 (3.3V FPC2)
#   0x68 -> IMU Module BMI270 (Grove CON1)
#   0x76 -> BME690 #1 (Grove daisy-chain)
#   0x77 -> BME690 #2 (Grove daisy-chain, SDO=HIGH)

import machine
import time

i2c = machine.I2C(0, scl=machine.Pin(10), sda=machine.Pin(8), freq=100000)

while True:
    found = [hex(a) for a in i2c.scan()]
    print("YYStudio Multi-Sensor Bus:", found)
    time.sleep(2)
`,
  },

  // 10. Spark-C3 + BME690 Environmental Node (MicroPython)
  {
    id: 'yy-spark-bme690',
    title: 'Spark-C3 · BME690 + IMU Compact Sensor Node',
    description:
      'Ultra-compact Spark-C3 (2×4 pin stamp board) wired over I²C (IO8=SDA, IO2=SCL) to a BME690 environmental module (0x76) daisy-chained to an IMU module (0x68).',
    category: 'sensors',
    difficulty: 'intermediate',
    boardType: 'spark-c3',
    boardFilter: 'spark-c3',
    languageMode: 'micropython',
    tags: ['yystudio', 'spark-c3', 'bme690', 'imu', 'i2c', 'micropython'],
    components: [
      {
        id: 'bme690-1',
        type: 'yy-bme690-module',
        x: 425,
        y: 60,
        properties: { address: '0x76', temperatureC: 24.5, humidityRh: 48.0, pressurePa: 101325 },
      },
      {
        id: 'imu-1',
        type: 'yy-imu-module',
        x: 660,
        y: 60,
        properties: {},
      },
    ],
    wires: [
      makeWire('w-sp-gnd', 'spark-c3', 'GND', 'bme690-1', 'GND', '#475569'),
      makeWire('w-sp-vcc', 'spark-c3', '3V3', 'bme690-1', 'VCC', '#ef4444'),
      makeWire('w-sp-sda', 'spark-c3', 'IO8', 'bme690-1', 'SDA', '#eab308'),
      makeWire('w-sp-scl', 'spark-c3', 'IO2', 'bme690-1', 'SCL', '#22c55e'),
      makeWire('w-sp-gnd2', 'bme690-1', 'GND_R', 'imu-1', 'GND', '#475569'),
      makeWire('w-sp-vcc2', 'bme690-1', 'VCC_R', 'imu-1', 'VCC', '#ef4444'),
      makeWire('w-sp-sda2', 'bme690-1', 'SDA_R', 'imu-1', 'SDA', '#eab308'),
      makeWire('w-sp-scl2', 'bme690-1', 'SCL_R', 'imu-1', 'SCL', '#22c55e'),
    ],
    code: `# YYStudio Spark-C3 + BME690 + IMU Compact Sensor Node (MicroPython)
# I2C pins on Spark-C3 2x4 header: SDA = IO8, SCL = IO2 · USR LED = IO18

import machine
import time

usr_led = machine.Pin(18, machine.Pin.OUT)
i2c = machine.I2C(0, scl=machine.Pin(2), sda=machine.Pin(8), freq=100000)

step = 0
while True:
    step += 1
    usr_led.value(step % 2)
    found = [hex(a) for a in i2c.scan()]
    print("step={} Spark-C3 I2C devices: {}".format(step, found))
    time.sleep(1.5)
`,
  },
];
