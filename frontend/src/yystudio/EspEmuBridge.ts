/**
 * EspEmuBridge — Browser-side ESP-EMU WASM implementation of Velxio's Esp32Bridge.
 *
 * Installed via Velxio's `installEsp32BridgeFactory()` seam so ALL ESP32-C3
 * boards (YYStudio ESP32-C3 TFT Devkit & Spark-C3) execute directly in the
 * browser using Espressif's ESP-EMU WASM engine (`/playground-runtime/worker.js`)
 * + our 6 YYStudio virtual sensor models (`imu`, `bme690`, `svm41`, `fpc-sht30`,
 * `fpc-sht40`, `fpc-opt3001`) — completely replacing Velxio's QEMU WebSocket worker!
 */

import type { BoardKind } from '../types/board';
import { Esp32Bridge } from '../simulation/Esp32Bridge';
import { MicroPythonSession, type MpyProgram } from '../simulation/micropythonSession';
import { getLastSensorValues } from '../simulation/SensorUpdateRegistry';
import { getYYSimState } from './storeBridge';
import {
  getYYModuleSpec,
  YY_DEFAULT_DEMO_FIRMWARE,
  YY_SENSOR_DEMO_FIRMWARE,
  type YYBoardKind,
  type YYModuleId,
} from './catalog';
import { c003PinToNumber, sparkC3PinToNumber } from './elements/boards';
import { yyAssetUrl } from './paths';
import { isYYPartDetached, subscribeHotPlug, useYYBenchStore } from './benchStore';

export interface EspEmuSimPart {
  id: string;
  type: 'imu-module' | 'bme690-module' | 'svm41-module' | 'fpc-sht30' | 'fpc-sht40' | 'fpc-opt3001';
  address?: string;
  protocol?: 'i2c' | 'uart';
  instantWarmup?: boolean;
  detached?: boolean;
  pins: {
    VCC: string | null;
    GND: string | null;
    SDA: string | null;
    SCL: string | null;
    INT?: string | null;
    INT1?: string | null;
    INT2?: string | null;
  };
  data: Record<string, number | boolean>;
}

export interface EspEmuSimulationConfig {
  board: string;
  passiveOled0x3c: boolean;
  parts: EspEmuSimPart[];
}

function base64ToUint8Array(b64: string): Uint8Array {
  const clean = b64.trim();
  const bin = atob(clean);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function boardPinToGpio(boardKind: string, pinName: string): number | null {
  if (boardKind === 'spark-c3') return sparkC3PinToNumber(pinName);
  return c003PinToNumber(pinName);
}

function boardPinVoltage(boardKind: string, pinName: string): number | null {
  if (pinName === 'GROVE_5V' || pinName === '5V') return 5.0;
  if (pinName === '3V3' || pinName === 'FPC_3V3' || pinName === 'VCC') return 3.3;
  if (boardKind === 'esp32-c3-tft-devkit' && pinName === 'VBUS_5V') return 5.0;
  return null;
}

function isGroundPin(pinName: string): boolean {
  return pinName === 'GND' || pinName === 'FPC_GND' || pinName === 'GROVE_GND' || pinName.startsWith('GND');
}

/**
 * Walk Velxio's live canvas wire graph for `boardId` and build the exact
 * `simulation.parts` array that `/playground-runtime/worker.js` expects.
 */
export function buildEspEmuSimulationConfig(boardId: string, boardKind: string): EspEmuSimulationConfig {
  const store = getYYSimState();
  const components = store.components;
  const wires = store.wires;

  // Build adjacency map over `(componentId::pinName)` endpoints.
  // Also bridge internal common nets on YYStudio dual-Grove modules (VCC/VCC_R/VCC_P, etc.).
  const adj = new Map<string, Set<string>>();
  const link = (a: string, b: string) => {
    if (!adj.has(a)) adj.set(a, new Set());
    if (!adj.has(b)) adj.set(b, new Set());
    adj.get(a)!.add(b);
    adj.get(b)!.add(a);
  };

  for (const w of wires) {
    const a = `${w.start.componentId}::${w.start.pinName}`;
    const b = `${w.end.componentId}::${w.end.pinName}`;
    link(a, b);
  }

  for (const comp of components) {
    if (['yy-imu-module', 'yy-bme690-module', 'yy-svm41-module'].includes(comp.metadataId)) {
      for (const sig of ['VCC', 'GND', 'SDA', 'SCL']) {
        link(`${comp.id}::${sig}`, `${comp.id}::${sig}_R`);
        link(`${comp.id}::${sig}`, `${comp.id}::${sig}_P`);
      }
    }
  }

  const resolveNetToBoard = (startCompId: string, startPin: string): {
    gpio: number | null;
    voltage: number | null;
    hasGround: boolean;
    boardPinName: string | null;
  } => {
    const visited = new Set<string>();
    const queue = [`${startCompId}::${startPin}`];
    let gpio: number | null = null;
    let voltage: number | null = null;
    let hasGround = false;
    let boardPinName: string | null = null;

    while (queue.length > 0) {
      const cur = queue.shift()!;
      if (visited.has(cur)) continue;
      visited.add(cur);
      const sep = cur.indexOf('::');
      const owner = cur.slice(0, sep);
      const pin = cur.slice(sep + 2);

      if (owner === boardId) {
        const v = boardPinVoltage(boardKind, pin);
        if (v !== null) {
          voltage = voltage === null ? v : Math.max(voltage, v);
          boardPinName = pin;
        }
        if (isGroundPin(pin)) {
          hasGround = true;
          boardPinName = pin;
        }
        const g = boardPinToGpio(boardKind, pin);
        if (g !== null && g >= 0) {
          gpio = g;
          boardPinName = pin;
        }
      }

      for (const next of adj.get(cur) ?? []) {
        if (!visited.has(next)) queue.push(next);
      }
    }

    return { gpio, voltage, hasGround, boardPinName };
  };

  const parts: EspEmuSimPart[] = [];

  for (const comp of components) {
    const spec = getYYModuleSpec(comp.metadataId);
    if (!spec?.virtualPartType) continue;

    const vccInfo = resolveNetToBoard(comp.id, 'VCC');
    const gndInfo = resolveNetToBoard(comp.id, 'GND');
    const sdaInfo = resolveNetToBoard(comp.id, 'SDA');
    const sclInfo = resolveNetToBoard(comp.id, 'SCL');

    if (vccInfo.voltage === null || !gndInfo.hasGround) continue;
    if (sdaInfo.gpio === null || sclInfo.gpio === null || sdaInfo.gpio === sclInfo.gpio) continue;

    // Enforce hardware overvoltage protection for 3.6V-max FPC probes (FPC-SHT40 / FPC-OPT3001)
    if (vccInfo.voltage > spec.vccRange.max + 0.05) continue;

    const cachedSliderValues = getLastSensorValues(comp.id) ?? {};
    const mergedData: Record<string, number | boolean> = {};
    for (const [k, v] of Object.entries({ ...spec.defaultProperties, ...(comp.properties || {}), ...cachedSliderValues })) {
      if (typeof v === 'number' || typeof v === 'boolean') mergedData[k] = v;
    }

    const pins: EspEmuSimPart['pins'] = {
      VCC: vccInfo.voltage >= 4.5 ? '5V' : '3V3',
      GND: 'GND',
      SDA: `GPIO${sdaInfo.gpio}`,
      SCL: `GPIO${sclInfo.gpio}`,
    };

    if (spec.virtualPartType === 'fpc-opt3001') {
      const intInfo = resolveNetToBoard(comp.id, 'INT');
      if (intInfo.gpio !== null) pins.INT = `GPIO${intInfo.gpio}`;
    } else if (spec.virtualPartType === 'imu-module') {
      const int1 = resolveNetToBoard(comp.id, 'INT1');
      const int2 = resolveNetToBoard(comp.id, 'INT2');
      if (int1.gpio !== null) pins.INT1 = `GPIO${int1.gpio}`;
      if (int2.gpio !== null) pins.INT2 = `GPIO${int2.gpio}`;
    }

    const simPart: EspEmuSimPart = {
      id: comp.id,
      type: spec.virtualPartType,
      pins,
      data: mergedData,
      ...(isYYPartDetached(comp.id) ? { detached: true } : {}),
    };

    if (spec.virtualPartType === 'bme690-module') {
      simPart.address = comp.properties?.address === '0x77' ? '0x77' : '0x76';
    } else if (spec.virtualPartType === 'svm41-module') {
      simPart.protocol = comp.properties?.protocol === 'uart' ? 'uart' : 'i2c';
      simPart.instantWarmup = comp.properties?.instantWarmup !== false;
    } else if (
      spec.virtualPartType === 'fpc-sht30' ||
      spec.virtualPartType === 'fpc-sht40' ||
      spec.virtualPartType === 'fpc-opt3001'
    ) {
      simPart.address = '0x44';
    }

    parts.push(simPart);
  }

  return {
    board: boardKind,
    passiveOled0x3c: true,
    parts,
  };
}

/**
 * Pick an appropriate precompiled demo firmware URL for static/zero-backend
 * execution when the user clicks Run without compiling C++ via FastAPI.
 */
export function resolveDefaultDemoFirmwareUrl(boardId: string, boardKind: string): string {
  const sim = buildEspEmuSimulationConfig(boardId, boardKind);
  const store = getYYSimState();
  for (const part of sim.parts) {
    const comp = store.components.find((c) => c.id === part.id);
    const demoUrl = comp ? YY_SENSOR_DEMO_FIRMWARE[comp.metadataId as YYModuleId] : undefined;
    if (demoUrl) return demoUrl;
  }
  return (
    YY_DEFAULT_DEMO_FIRMWARE[(boardKind as YYBoardKind) || 'esp32-c3-tft-devkit'] ??
    yyAssetUrl('playground-runtime/arduino-demo.bin')
  );
}

const activeEspEmuBridges = new Map<string, EspEmuBridge>();

export function getActiveEspEmuBridge(boardId: string): EspEmuBridge | undefined {
  return activeEspEmuBridges.get(boardId);
}

export function getAllActiveEspEmuBridges(): EspEmuBridge[] {
  return Array.from(activeEspEmuBridges.values());
}

export class EspEmuBridge extends Esp32Bridge {
  /** Signal to Velxio's loadMicroPythonProgram to stub WiFi rather than stall esp_wifi_init */
  readonly micropythonWifiSupported = false;

  private worker: Worker | null = null;
  private workerReady = false;
  private emuConnected = false;
  private firmwareBytes: Uint8Array | null = null;
  private firmwareB64: string | null = null;
  private mpyProgram: MpyProgram | null = null;
  private mpySession: MicroPythonSession | null = null;
  private lastOutLo = 0;
  private lastEnLo = 0;
  private hasInitialGpio = false;
  private bootRunId = 0;

  constructor(boardId: string, boardKind: BoardKind) {
    super(boardId, boardKind);
  }

  override get connected(): boolean {
    return this.emuConnected;
  }

  override hasFirmware(): boolean {
    return (this.firmwareBytes !== null && this.firmwareBytes.length > 0) || Boolean(this.firmwareB64);
  }

  override loadFirmware(firmwareBase64: string): void {
    this.firmwareB64 = firmwareBase64;
    try {
      this.firmwareBytes = base64ToUint8Array(firmwareBase64);
    } catch {
      this.firmwareBytes = null;
    }
    if (this.emuConnected && this.firmwareBytes) {
      this._bootWorkerWithFirmware(this.firmwareBytes);
    }
  }

  /** Direct binary loader used by precompiled YYStudio demo examples */
  async loadFirmwareFromUrl(url: string): Promise<void> {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Failed to fetch firmware ${url} (HTTP ${res.status})`);
    const bytes = new Uint8Array(await res.arrayBuffer());
    this.firmwareBytes = bytes;
    this.firmwareB64 = null;
  }

  override setPendingMicroPythonProgram(program: MpyProgram): void {
    this.mpyProgram = program;
    this.micropythonMode = true;
    this._armMpySession();
  }

  override setPendingMicroPythonCode(code: string): void {
    this.setPendingMicroPythonProgram({ files: [], main: code });
  }

  private _armMpySession(): void {
    this.mpySession?.dispose();
    this.mpySession = this.mpyProgram
      ? new MicroPythonSession(
          (bytes) => this.sendSerialBytes(bytes),
          this.mpyProgram,
          {
            tag: `EspEmuBridge:${this.boardId}`,
            pokeDelayMs: 350,
            stageDelayMs: 120,
            onNotice: (line) => {
              for (const ch of line) this.onSerialData?.(ch, 0);
            },
          },
        )
      : null;
  }

  override connect(): void {
    const runId = ++this.bootRunId;
    this._teardownWorker();
    this.emuConnected = true;
    activeEspEmuBridges.set(this.boardId, this);
    this.hasInitialGpio = false;
    this.lastOutLo = 0;
    this.lastEnLo = 0;

    if (this.micropythonMode && this.mpyProgram) {
      this._armMpySession();
    }

    const startAsync = async () => {
      try {
        let bytes = this.firmwareBytes;
        if (!bytes && this.firmwareB64) {
          bytes = base64ToUint8Array(this.firmwareB64);
          this.firmwareBytes = bytes;
        }
        if (!bytes) {
          // Zero-backend fallback: load matching precompiled YYStudio firmware!
          const demoUrl = resolveDefaultDemoFirmwareUrl(this.boardId, this.boardKind);
          this.onNote?.(
            `[ESP-EMU] Running precompiled YYStudio firmware: ${demoUrl.split('/').pop()} (start FastAPI backend to compile custom Arduino/ESP-IDF sketches, or switch to MicroPython for instant code execution).`,
          );
          await this.loadFirmwareFromUrl(demoUrl);
          bytes = this.firmwareBytes!;
        }
        if (runId !== this.bootRunId || !this.emuConnected) return;
        this.onConnected?.();
        await this._bootWorkerWithFirmware(bytes);
      } catch (err) {
        if (runId !== this.bootRunId) return;
        const msg = err instanceof Error ? err.message : String(err);
        this.emuConnected = false;
        this.onError?.(`ESP-EMU startup failed: ${msg}`);
      }
    };

    void startAsync();
  }

  override disconnect(): void {
    this.bootRunId += 1;
    this.mpySession?.dispose();
    this.mpySession = null;
    this._teardownWorker();
    if (activeEspEmuBridges.get(this.boardId) === this) {
      activeEspEmuBridges.delete(this.boardId);
    }
    if (this.emuConnected) {
      this.emuConnected = false;
      this.onDisconnected?.();
    }
  }

  override sendSerialByte(byte: number, uart = 0): void {
    if (uart !== 0 || !this.worker) return;
    this.worker.postMessage({ type: 'uart_input', data: [byte & 0xff] });
  }

  override sendSerialBytes(bytes: number[], uart = 0): void {
    if (uart !== 0 || !this.worker || bytes.length === 0) return;
    // worker.js internally queues and paces chunks of 48 bytes against the CPU loop
    this.worker.postMessage({
      type: 'uart_input',
      data: bytes.map((b) => b & 0xff),
    });
  }

  override sendPinEvent(gpioPin: number, state: boolean): void {
    if (!this.worker || gpioPin < 0) return;
    this.worker.postMessage({ type: 'gpio_input', pin: gpioPin, high: Boolean(state) });
  }

  override releasePinEvent(gpioPin: number, pull?: boolean): void {
    if (pull !== undefined) this.sendPinEvent(gpioPin, pull);
  }

  /** Push live slider stimulus values directly into a running virtual sensor */
  updateVirtualSensor(componentId: string, patch: Record<string, number | boolean>): void {
    if (!this.worker || !this.emuConnected) return;
    this.worker.postMessage({ type: 'part_update', peer: componentId, data: patch });
  }

  /** Dynamically unplug or replug a virtual sensor while ESP-EMU is running */
  setPartAttached(componentId: string, attached: boolean, data?: Record<string, number | boolean>): void {
    if (!this.worker || !this.emuConnected) return;
    this.worker.postMessage({
      type: attached ? 'part_attach' : 'part_detach',
      peer: componentId,
      ...(attached && data ? { data } : {}),
    });
  }

  /** Trigger hardware reset inside ESP-EMU */
  triggerHardwareReset(): void {
    if (!this.worker || !this.emuConnected) return;
    this.worker.postMessage({ type: 'reset' });
  }

  private _teardownWorker(): void {
    if (this.worker) {
      try {
        this.worker.postMessage({ type: 'stop' });
        this.worker.terminate();
      } catch {
        /* ignore */
      }
      this.worker = null;
      this.workerReady = false;
    }
  }

  private async _bootWorkerWithFirmware(firmware: Uint8Array): Promise<void> {
    this._teardownWorker();
    const simulation = buildEspEmuSimulationConfig(this.boardId, this.boardKind);

    const worker = new Worker(yyAssetUrl('playground-runtime/worker.js'), { type: 'module' });
    this.worker = worker;

    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('ESP-EMU worker init timed out')), 25_000);

      worker.onmessage = (event: MessageEvent) => {
        const msg = event.data;
        if (!msg || typeof msg !== 'object') return;

        switch (msg.type) {
          case 'ready': {
            this.workerReady = true;
            clearTimeout(timeout);
            const copy = new Uint8Array(firmware.byteLength);
            copy.set(firmware);
            worker.postMessage(
              {
                type: 'load',
                chip: 'esp32c3',
                firmware: copy.buffer,
                simulation,
              },
              [copy.buffer],
            );
            resolve();
            break;
          }

          case 'loaded': {
            worker.postMessage({ type: 'start', speed: 1 });
            this.onSerialLink?.({
              source: 'uart',
              baud: 115200,
              dataBits: 8,
              parity: 'none',
              stopBits: 1,
            });
            break;
          }

          case 'uart_output':
          case 'uart': {
            const text =
              typeof msg.data === 'string'
                ? msg.data
                : typeof msg.text === 'string'
                  ? msg.text
                  : '';
            if (!text) break;
            useYYBenchStore.getState().recordUartTx(this.boardId);
            if (this.onUartTxBytes) {
              const raw = Uint8Array.from(text, (ch: string) => ch.charCodeAt(0) & 0xff);
              this.onUartTxBytes(0, raw);
            }
            if (this.onPinChangeWithTime) {
              const bitMs = 1000 / (this.uartBaudRate || 115200);
              const startMs = performance.now();
              this.onPinChangeWithTime(21, true, Math.max(0, startMs - bitMs));
              for (let idx = 0; idx < Math.min(text.length, 8); idx++) {
                const byte = text.charCodeAt(idx) & 0xff;
                const base = startMs + idx * 10 * bitMs;
                this.onPinChangeWithTime(21, false, base);
                let prev = false;
                for (let b = 0; b < 8; b++) {
                  const bit = ((byte >> b) & 1) !== 0;
                  if (bit !== prev) {
                    this.onPinChangeWithTime(21, bit, base + (b + 1) * bitMs);
                    prev = bit;
                  }
                }
                if (!prev) this.onPinChangeWithTime(21, true, base + 9 * bitMs);
              }
            }

            let shown = text;
            if (this.mpySession) {
              shown = this.mpySession.feed(text);
            }
            if (this.onSerialData && shown) {
              for (const ch of shown) this.onSerialData(ch, 0);
            }
            break;
          }

          case 'state':
          case 'snapshot': {
            if (Array.isArray(msg.gpio) || ArrayBuffer.isView(msg.gpio)) {
              this._processGpioState(msg.gpio as ArrayLike<number>);
            }
            if (Array.isArray(msg.busEvents)) {
              const bench = useYYBenchStore.getState();
              for (const ev of msg.busEvents) {
                if (ev?.peer) {
                  bench.recordBusActivity(String(ev.peer), {
                    ack: Boolean(ev.ack),
                    address: String(ev.address ?? ''),
                    bus: ev.bus === 'uart' ? 'uart' : 'i2c',
                  });
                }
                if (ev?.bus === 'i2c' && ev?.address && this.onI2cTransaction) {
                  const addrNum = Number.parseInt(String(ev.address), 16);
                  if (Number.isFinite(addrNum)) {
                    this.onI2cTransaction(addrNum, [], ev.peer ? String(ev.peer) : undefined);
                  }
                }
              }
            }
            break;
          }

          case 'error': {
            clearTimeout(timeout);
            const message = typeof msg.message === 'string' ? msg.message : 'ESP-EMU runtime error';
            this.onError?.(message);
            if (!this.workerReady) reject(new Error(message));
            break;
          }

          case 'reset': {
            if (msg.reloaded && this.emuConnected) {
              worker.postMessage({ type: 'start', speed: 1 });
            }
            break;
          }

          case 'stopped': {
            break;
          }
        }
      };

      worker.onerror = (err) => {
        clearTimeout(timeout);
        const message = err.message || 'ESP-EMU worker crashed';
        this.onError?.(message);
        if (!this.workerReady) reject(new Error(message));
      };

      const wasmUrl = new URL(yyAssetUrl('playground-runtime/pkg/esp_emu.js'), window.location.origin).href;
      worker.postMessage({ type: 'init', wasmUrl });
    });
  }

  private _processGpioState(words: ArrayLike<number>): void {
    const outLo = (Number(words[0] || 0) >>> 0);
    const enLo = (Number(words[2] || 0) >>> 0);
    const nowMs = performance.now();

    for (let pin = 0; pin <= 21; pin++) {
      const bit = 1 << pin;
      const en = (enLo & bit) !== 0;
      const prevEn = (this.lastEnLo & bit) !== 0;
      const high = (outLo & bit) !== 0;
      const prevHigh = (this.lastOutLo & bit) !== 0;

      if (!this.hasInitialGpio || en !== prevEn) {
        if (en || this.hasInitialGpio) {
          this.onPinDir?.(pin, en ? 1 : 0);
        }
      }
      if (en && (!this.hasInitialGpio || !prevEn || high !== prevHigh)) {
        this.onPinChange?.(pin, high);
        this.onPinChangeWithTime?.(pin, high, nowMs);
      }
    }

    this.lastOutLo = outLo;
    this.lastEnLo = enLo;
    this.hasInitialGpio = true;
  }
}

// Forward live 3D/2D hot-unplug & hot-replug actions immediately into all running ESP-EMU workers
subscribeHotPlug((componentId, attached) => {
  const latestData = attached ? getLastSensorValues(componentId) : undefined;
  for (const bridge of getAllActiveEspEmuBridges()) {
    bridge.setPartAttached(componentId, attached, latestData);
  }
});
