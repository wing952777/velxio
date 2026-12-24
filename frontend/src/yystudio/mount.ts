/**
 * YYStudio Overlay Mount for Velxio + ESP-EMU.
 *
 * Called synchronously in `main.tsx` BEFORE React renders so every Velxio
 * subsystem sees YYStudio's 2 boards, 9 modules, ESP-EMU bridge factory,
 * sensor controls, ratings, and MicroPython firmware image from frame 0.
 */

import React from 'react';
import { registerProBoards, type ProBoardDef } from '../lib/proBoardRegistry';
import { installEsp32BridgeFactory } from '../simulation/Esp32BridgeFactory';
import { installEsp32MicroPythonImages } from '../simulation/Esp32MicroPythonLoader';
import { registerSensorControls } from '../simulation/sensorControlConfig';
import { COMPONENT_RATINGS } from '../simulation/verify/componentRatings';
import {
  YY_COMPONENT_RATINGS,
  YY_MICROPYTHON_FIRMWARE_URL,
  YY_SENSOR_CONTROLS,
} from './catalog';
import {
  C003_SIZE,
  SPARK_C3_SIZE,
  c003PinToNumber,
  registerYYBoardElements,
  sparkC3PinToNumber,
} from './elements/boards';
import { registerYYModuleElements } from './elements/modules';
import { EspEmuBridge } from './EspEmuBridge';
import { rebuildYYInitialBoard } from './storeBridge';

const C003_DEFAULT_MPY = `# YYStudio ESP32-C3 TFT Devkit · Quick Start (MicroPython)
# Click Run to execute directly in browser ESP-EMU (no backend needed!)
import machine
import time

blk = machine.Pin(5, machine.Pin.OUT)
i2c = machine.I2C(0, scl=machine.Pin(10), sda=machine.Pin(8), freq=100000)
print("YYStudio ESP32-C3 TFT Devkit booted!")
print("I2C devices on GPIO8/GPIO10:", [hex(a) for a in i2c.scan()])

for n in range(100):
    blk.value(n % 2)
    print("tick:", n, "BLK(GPIO5):", blk.value())
    time.sleep_ms(800)
`;

const C003_DEFAULT_INO = `#include <Arduino.h>
#include <Wire.h>

// YYStudio ESP32-C3 TFT Devkit V3
// I2C Bus (Grove CON1 & FPC2): SDA = GPIO8, SCL = GPIO10
// TFT Backlight: GPIO5, FPC INT: GPIO7
constexpr int TFT_BLK_PIN = 5;
constexpr int I2C_SDA = 8;
constexpr int I2C_SCL = 10;

void setup() {
  Serial.begin(115200);
  pinMode(TFT_BLK_PIN, OUTPUT);
  Wire.begin(I2C_SDA, I2C_SCL);
  Serial.println("YYStudio ESP32-C3 TFT Devkit ready!");
}

void loop() {
  digitalWrite(TFT_BLK_PIN, HIGH);
  Serial.println("BLK ON");
  delay(800);
  digitalWrite(TFT_BLK_PIN, LOW);
  Serial.println("BLK OFF");
  delay(800);
}
`;

const SPARK_DEFAULT_MPY = `# YYStudio Spark-C3 · Quick Start (MicroPython)
# Onboard blue USR LED = GPIO18, USB Power Relay CTRL = GPIO9 (active-LOW)
# I2C pins on 2x4 header: SDA = IO8, SCL = IO2
import machine
import time

usr_led = machine.Pin(18, machine.Pin.OUT)
relay = machine.Pin(9, machine.Pin.OUT)
print("YYStudio Spark-C3 booted!")

step = 0
while True:
    step += 1
    on = (step % 2) == 1
    usr_led.value(1 if on else 0)
    relay.value(0 if on else 1)  # active-LOW PC817 relay
    print("Spark-C3 step:", step, "relay:", "ON" if on else "OFF")
    time.sleep_ms(1000)
`;

const SPARK_DEFAULT_INO = `#include <Arduino.h>

// YYStudio Spark-C3 (ESP01-C3)
// Onboard Blue LED = GPIO18, USB Power Relay CTRL = IO9 (active-LOW)
constexpr int USER_LED_PIN = 18;
constexpr int RELAY_PIN = 9;

void setup() {
  Serial.begin(115200);
  pinMode(USER_LED_PIN, OUTPUT);
  pinMode(RELAY_PIN, OUTPUT);
  digitalWrite(RELAY_PIN, HIGH);
  Serial.println("YYStudio Spark-C3 ready!");
}

void loop() {
  digitalWrite(USER_LED_PIN, HIGH);
  digitalWrite(RELAY_PIN, LOW);
  Serial.println("Spark-C3: LED ON, Relay ON");
  delay(1000);

  digitalWrite(USER_LED_PIN, LOW);
  digitalWrite(RELAY_PIN, HIGH);
  Serial.println("Spark-C3: LED OFF, Relay OFF");
  delay(1000);
}
`;

function createYYBoardDefs(): ProBoardDef[] {
  const c003Def: ProBoardDef = {
    kind: 'esp32-c3-tft-devkit',
    label: 'ESP32-C3 TFT Devkit (YYStudio C003)',
    fqbn: 'esp32:esp32:esp32c3',
    description:
      'YYStudio C003 V3 RISC-V ESP32-C3 · 16P headers + FPC2 3.3V Sensor Port (SDA=8, SCL=10, INT=7) + Grove CON1 5V + CH343P',
    tag: 'yy-esp32-c3-tft-devkit',
    size: C003_SIZE,
    supportsMicroPython: true,
    supportsEspIdf: true,
    espidfFqbn: 'esp32:esp32:esp32c3',
    esp32Family: 'esp32-c3',
    icon: '⬡',
    color: '#38bdf8',
    onboardLeds: [{ id: 'backlight', kind: 'gpio', pin: 5, activeLow: false }],
    pinToNumber: c003PinToNumber,
    adcPins: [
      { pinName: 'GPIO0', channel: 0 },
      { pinName: 'GPIO1', channel: 1 },
      { pinName: 'GPIO2', channel: 2 },
      { pinName: 'GPIO3', channel: 3 },
      { pinName: 'GPIO4', channel: 4 },
    ],
    power: {
      vcc: 3.3,
      gnd: ['GND', 'FPC_GND', 'GROVE_GND'],
      vcc_pins: ['3V3', 'FPC_3V3'],
      aux: { volts: 5.0, pins: ['GROVE_5V'] },
      gpioMax: {
        volts: 3.6,
        chip: 'ESP32-C3',
        rule: 'ESP32-C3 GPIOs are 3.3V only (abs max 3.6V); do not drive 5V logic into GPIO pins.',
      },
    },
    ratings: {
      label: 'YYStudio ESP32-C3 TFT Devkit',
      supplyPins: [
        { name: '3V3', absMaxVoltage: 3.6 },
        { name: 'FPC_3V3', absMaxVoltage: 3.6 },
        { name: 'GROVE_5V', absMaxVoltage: 5.5 },
      ],
      gndPins: ['GND', 'FPC_GND', 'GROVE_GND'],
    },
    render: ({ id, x, y, running, onboardLeds }) =>
      React.createElement('yy-esp32-c3-tft-devkit', {
        id,
        style: { position: 'absolute', left: x, top: y },
        ref: (el: (HTMLElement & { powered?: boolean; onboardLeds?: unknown }) | null) => {
          if (!el) return;
          el.powered = running;
          el.onboardLeds = onboardLeds ?? {};
        },
      }),
    attachBuiltins: ({ el, bridge }) => {
      const emuBridge = bridge instanceof EspEmuBridge ? bridge : null;
      const onReset = () => {
        emuBridge?.triggerHardwareReset();
      };
      const onBoot = (ev: Event) => {
        const pressed = Boolean((ev as CustomEvent<{ pressed?: boolean }>).detail?.pressed);
        // BOOT button pulls GPIO9 LOW when pressed
        emuBridge?.sendPinEvent(9, !pressed);
      };
      el.addEventListener('yy-reset-click', onReset);
      el.addEventListener('yy-boot-change', onBoot);
      return () => {
        el.removeEventListener('yy-reset-click', onReset);
        el.removeEventListener('yy-boot-change', onBoot);
      };
    },
    defaultFiles: {
      micropython: [{ name: 'main.py', content: C003_DEFAULT_MPY }],
      arduino: [{ name: 'sketch.ino', content: C003_DEFAULT_INO }],
    },
  };

  const sparkDef: ProBoardDef = {
    kind: 'spark-c3',
    label: 'Spark-C3 (YYStudio ESP01-C3)',
    fqbn: 'esp32:esp32:esp32c3',
    description:
      'YYStudio ultra-compact 2×4 pin ESP32-C3 stamp board · IO8(SDA)/IO2(SCL)/IO9(Relay)/IO18(Blue USR LED)/RXD(20)/TXD(21)',
    tag: 'yy-spark-c3',
    size: SPARK_C3_SIZE,
    supportsMicroPython: true,
    supportsEspIdf: true,
    espidfFqbn: 'esp32:esp32:esp32c3',
    esp32Family: 'esp32-c3',
    icon: '◈',
    color: '#22c55e',
    onboardLeds: [{ id: 'led', kind: 'gpio', pin: 18, activeLow: false }],
    pinToNumber: sparkC3PinToNumber,
    adcPins: [{ pinName: 'IO2', channel: 2 }],
    power: {
      vcc: 3.3,
      gnd: ['GND'],
      vcc_pins: ['3V3'],
      gpioMax: {
        volts: 3.6,
        chip: 'ESP32-C3',
        rule: 'Spark-C3 runs at 3.3V only; never connect +5V directly to 3V3 or IO pins.',
      },
    },
    ratings: {
      label: 'YYStudio Spark-C3',
      supplyPins: [{ name: '3V3', absMaxVoltage: 3.6 }],
      gndPins: ['GND'],
    },
    render: ({ id, x, y, running, onboardLeds }) =>
      React.createElement('yy-spark-c3', {
        id,
        style: { position: 'absolute', left: x, top: y },
        ref: (el: (HTMLElement & { powered?: boolean; onboardLeds?: unknown }) | null) => {
          if (!el) return;
          el.powered = running;
          el.onboardLeds = onboardLeds ?? {};
        },
      }),
    defaultFiles: {
      micropython: [{ name: 'main.py', content: SPARK_DEFAULT_MPY }],
      arduino: [{ name: 'sketch.ino', content: SPARK_DEFAULT_INO }],
    },
  };

  return [c003Def, sparkDef];
}

let mounted = false;

export function mountYYStudio(): void {
  if (mounted) return;
  mounted = true;

  // 1. Register Web Components (<yy-esp32-c3-tft-devkit>, <yy-spark-c3>, and 9 <yy-*> modules)
  registerYYBoardElements();
  registerYYModuleElements();

  // 2. Register YYStudio's 2 official ESP32-C3 boards via Velxio's proBoardRegistry seam
  registerProBoards(createYYBoardDefs());

  // 3. Register sensor live controls & electrical ratings
  registerSensorControls(YY_SENSOR_CONTROLS);
  Object.assign(COMPONENT_RATINGS, YY_COMPONENT_RATINGS);

  // 4. Route ALL ESP32-C3 boards through browser ESP-EMU WASM (zero QEMU!)
  installEsp32BridgeFactory((boardId, boardKind) => new EspEmuBridge(boardId, boardKind));

  // 5. Serve bundled YYStudio ESP32-C3 MicroPython image directly from /wiki/...
  installEsp32MicroPythonImages((boardKind) => {
    const kind = String(boardKind);
    if (kind === 'esp32-c3-tft-devkit' || kind === 'spark-c3') {
      return {
        url: YY_MICROPYTHON_FIRMWARE_URL,
        cacheKey: 'yystudio-esp32c3-mpy-v1.26.1',
        flashOffset: 0x0,
      };
    }
    return null;
  });

  // 6. Attach EspEmuBridge to the initial ESP32-C3 TFT Devkit board now that the factory is live
  rebuildYYInitialBoard();
}
