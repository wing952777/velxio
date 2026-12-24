import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import '../bootstrap';
import { ComponentRegistry } from '../../services/ComponentRegistry';
import { listProBoards, getProBoard } from '../../lib/proBoardRegistry';
import { createEsp32Bridge } from '../../simulation/Esp32BridgeFactory';
import { getSensorControl } from '../../simulation/sensorControlConfig';
import { COMPONENT_RATINGS } from '../../simulation/verify/componentRatings';
import { useSimulatorStore, getEsp32Bridge } from '../../store/useSimulatorStore';
import { buildStarterSections } from '../../components/editor/NewProjectDialog';
import { exampleProjects } from '../../data/examples';
import {
  YY_BOARD_KINDS,
  YY_DEFAULT_DEMO_FIRMWARE,
  YY_MICROPYTHON_FIRMWARE_URL,
  YY_MODULE_IDS,
  YY_SENSOR_DEMO_FIRMWARE,
} from '../catalog';
import { C003_PIN_INFO, SPARK_C3_PIN_INFO } from '../elements/boards';
import { EspEmuBridge, buildEspEmuSimulationConfig } from '../EspEmuBridge';
import { YY_EXAMPLE_PRECOMPILED_FIRMWARE, YY_EXAMPLES } from '../examples';
import { executeYYTool } from '../ai/yyAgentEngine';
import { useYYBenchStore } from '../benchStore';

const FRONTEND_PUBLIC_DIR = path.resolve(__dirname, '../../../public');

describe('YYStudio Velxio Fork + ESP-EMU Exclusive Integration', () => {
  beforeEach(() => {
    const sim = useSimulatorStore.getState();
    sim.boards.forEach((b) => sim.stopBoard(b.id));
  });

  it('exposes ONLY YYStudio 2 official boards and 6 official sensor modules (no USB tools)', async () => {
    const proBoards = listProBoards();
    expect(proBoards.map((b) => b.kind)).toEqual([...YY_BOARD_KINDS]);

    const sections = buildStarterSections(proBoards);
    const starterKinds = sections.flatMap((s) => s.entries.map((e) => e.kind));
    expect(starterKinds).toEqual(['esp32-c3-tft-devkit', 'spark-c3']);

    const registry = ComponentRegistry.getInstance();
    await registry.load();
    const compIds = registry.getAllComponents().map((c) => c.id);
    expect(compIds).toEqual([...YY_MODULE_IDS]);
    expect(compIds.length).toBe(6);

    // Ensure zero third-party boards/components or excluded USB tools leaked
    for (const forbidden of [
      'arduino-uno',
      'raspberry-pi-pico',
      'raspberry-pi-3',
      'stm32-bluepill',
      'led',
      'dht22',
      'yy-usb-power-module',
      'yy-ch343p',
      'yy-tiny-serial',
    ]) {
      expect(compIds).not.toContain(forbidden);
      expect(starterKinds).not.toContain(forbidden);
    }
  });

  it('routes ALL YYStudio ESP32-C3 boards through browser EspEmuBridge (zero QEMU)', () => {
    // Verify initial board already has EspEmuBridge attached automatically
    expect(getEsp32Bridge('esp32-c3-tft-devkit')).toBeInstanceOf(EspEmuBridge);

    for (const kind of YY_BOARD_KINDS) {
      const def = getProBoard(kind);
      expect(def?.esp32Family).toBe('esp32-c3');
      expect(def?.supportsMicroPython).toBe(true);
      const bridge = createEsp32Bridge(kind, kind as any);
      expect(bridge).toBeInstanceOf(EspEmuBridge);
      expect((bridge as EspEmuBridge).micropythonWifiSupported).toBe(false);
    }
  });

  it('registers live sensor sliders and voltage ratings for all YYStudio modules', () => {
    for (const sensorId of [
      'yy-imu-module',
      'yy-bme690-module',
      'yy-svm41-module',
      'yy-fpc-sht30',
      'yy-fpc-sht40',
      'yy-fpc-opt3001',
    ]) {
      const ctrl = getSensorControl(sensorId);
      expect(ctrl).toBeDefined();
      expect(ctrl!.controls.length).toBeGreaterThan(0);
      expect(COMPONENT_RATINGS[sensorId]).toBeDefined();
    }
    expect(COMPONENT_RATINGS['yy-fpc-sht40'].supplyPins[0].absMaxVoltage).toBe(3.6);
    expect(COMPONENT_RATINGS['yy-fpc-opt3001'].supplyPins[0].absMaxVoltage).toBe(3.6);
    expect(COMPONENT_RATINGS['yy-svm41-module'].supplyPins[0].absMaxVoltage).toBe(3.6);
  });

  it('resolves multi-sensor Grove daisy-chain + FPC2 INT netlist and blocks 5V overvoltage on 3.6V FPC sensors', () => {
    const sim = useSimulatorStore.getState();
    sim.setComponents([
      { id: 'imu-1', metadataId: 'yy-imu-module', x: 280, y: 40, properties: {} },
      { id: 'bme-a', metadataId: 'yy-bme690-module', x: 460, y: 40, properties: { address: '0x76', temperatureC: 26.5 } },
      { id: 'bme-b', metadataId: 'yy-bme690-module', x: 460, y: 160, properties: { address: '0x77', temperatureC: 29.0 } },
      { id: 'opt-ok', metadataId: 'yy-fpc-opt3001', x: 280, y: 220, properties: { lux: 512 } },
      { id: 'sht40-overvolt', metadataId: 'yy-fpc-sht40', x: 280, y: 310, properties: { temperatureC: 25 } },
    ]);
    const mk = (id: string, c1: string, p1: string, c2: string, p2: string) => ({
      id,
      start: { componentId: c1, pinName: p1, x: 0, y: 0 },
      end: { componentId: c2, pinName: p2, x: 0, y: 0 },
      waypoints: [],
      color: '#fff',
    });
    sim.setWires([
      // Board CON1 Grove 5V -> IMU -> BME #1 (0x76) -> BME #2 (0x77)
      mk('w1', 'esp32-c3-tft-devkit', 'GROVE_5V', 'imu-1', 'VCC'),
      mk('w2', 'esp32-c3-tft-devkit', 'GROVE_GND', 'imu-1', 'GND'),
      mk('w3', 'esp32-c3-tft-devkit', 'GROVE_SDA', 'imu-1', 'SDA'),
      mk('w4', 'esp32-c3-tft-devkit', 'GROVE_SCL', 'imu-1', 'SCL'),
      mk('w5', 'imu-1', 'VCC_R', 'bme-a', 'VCC'),
      mk('w6', 'imu-1', 'GND_R', 'bme-a', 'GND'),
      mk('w7', 'imu-1', 'SDA_R', 'bme-a', 'SDA'),
      mk('w8', 'imu-1', 'SCL_R', 'bme-a', 'SCL'),
      mk('w9', 'bme-a', 'VCC_P', 'bme-b', 'VCC'),
      mk('w10', 'bme-a', 'GND_P', 'bme-b', 'GND'),
      mk('w11', 'bme-a', 'SDA_P', 'bme-b', 'SDA'),
      mk('w12', 'bme-a', 'SCL_P', 'bme-b', 'SCL'),
      // Board FPC2 3.3V -> OPT3001 (with INT -> GPIO7)
      mk('w13', 'esp32-c3-tft-devkit', 'FPC_3V3', 'opt-ok', 'VCC'),
      mk('w14', 'esp32-c3-tft-devkit', 'FPC_GND', 'opt-ok', 'GND'),
      mk('w15', 'esp32-c3-tft-devkit', 'FPC_SDA', 'opt-ok', 'SDA'),
      mk('w16', 'esp32-c3-tft-devkit', 'FPC_SCL', 'opt-ok', 'SCL'),
      mk('w17', 'esp32-c3-tft-devkit', 'FPC_INT', 'opt-ok', 'INT'),
      // Deliberate overvoltage fault: FPC-SHT40 (3.6V MAX) wired to 5V Grove!
      mk('w18', 'esp32-c3-tft-devkit', 'GROVE_5V', 'sht40-overvolt', 'VCC'),
      mk('w19', 'esp32-c3-tft-devkit', 'GROVE_GND', 'sht40-overvolt', 'GND'),
      mk('w20', 'esp32-c3-tft-devkit', 'GROVE_SDA', 'sht40-overvolt', 'SDA'),
      mk('w21', 'esp32-c3-tft-devkit', 'GROVE_SCL', 'sht40-overvolt', 'SCL'),
    ]);

    const cfg = buildEspEmuSimulationConfig('esp32-c3-tft-devkit', 'esp32-c3-tft-devkit');
    const ids = cfg.parts.map((p) => p.id);
    expect(ids).toEqual(['imu-1', 'bme-a', 'bme-b', 'opt-ok']);
    expect(ids).not.toContain('sht40-overvolt');

    const bmeA = cfg.parts.find((p) => p.id === 'bme-a')!;
    const bmeB = cfg.parts.find((p) => p.id === 'bme-b')!;
    expect(bmeA.address).toBe('0x76');
    expect(bmeB.address).toBe('0x77');
    expect(bmeB.pins.SDA).toBe('GPIO8');
    expect(bmeB.pins.SCL).toBe('GPIO10');

    const opt = cfg.parts.find((p) => p.id === 'opt-ok')!;
    expect(opt.pins.VCC).toBe('3V3');
    expect(opt.pins.INT).toBe('GPIO7');
    expect(opt.data.lux).toBe(512);
  });

  it('ships valid YYStudio-only examples and existing firmware binaries on disk', () => {
    expect(exampleProjects.length).toBe(YY_EXAMPLES.length);
    const c003Pins = new Set(C003_PIN_INFO.map((p) => p.name));
    const sparkPins = new Set(SPARK_C3_PIN_INFO.map((p) => p.name));
    const validModules = new Set<string>(YY_MODULE_IDS);
    const validBoards = new Set<string>(YY_BOARD_KINDS);

    for (const ex of exampleProjects) {
      expect(validBoards.has(ex.boardType ?? '')).toBe(true);
      for (const comp of ex.components) {
        expect(validModules.has(comp.type)).toBe(true);
      }
      const boardPins = ex.boardType === 'spark-c3' ? sparkPins : c003Pins;
      for (const w of ex.wires) {
        if (w.start.componentId === ex.boardType) {
          expect(boardPins.has(w.start.pinName)).toBe(true);
        }
        if (w.end.componentId === ex.boardType) {
          expect(boardPins.has(w.end.pinName)).toBe(true);
        }
      }
    }

    const allFirmwareUrls = new Set<string>([
      YY_MICROPYTHON_FIRMWARE_URL,
      ...Object.values(YY_DEFAULT_DEMO_FIRMWARE),
      ...Object.values(YY_SENSOR_DEMO_FIRMWARE).filter((u): u is string => Boolean(u)),
      ...Object.values(YY_EXAMPLE_PRECOMPILED_FIRMWARE),
    ]);

    for (const url of allFirmwareUrls) {
      const diskPath = path.join(FRONTEND_PUBLIC_DIR, url.replace(/^\/+/, ''));
      expect(fs.existsSync(diskPath), `Missing firmware binary on disk: ${diskPath}`).toBe(true);
    }
  });

  it('drives live Velxio stores cleanly through YYStudio AI tools', async () => {
    const sw = await executeYYTool('switch_board', { board: 'spark-c3' });
    expect(sw.ok).toBe(true);

    const addBme = await executeYYTool('add_module', { moduleId: 'bme690-module' });
    expect(addBme.ok).toBe(true);

    const addSht = await executeYYTool('add_module', { moduleId: 'yy-fpc-sht40' });
    expect(addSht.ok).toBe(true);

    const upd = await executeYYTool('set_sensor_values', {
      componentId: 'fpc-sht40-1',
      values: { temperatureC: 31.5, humidityRh: 64.0 },
    });
    expect(upd.ok).toBe(true);

    const state = await executeYYTool('get_workspace_state');
    expect(state.ok).toBe(true);
    const data = state.data as any;
    expect(data.board).toBe('spark-c3');
    expect(data.components.map((c: any) => c.type)).toEqual(['yy-bme690-module', 'yy-fpc-sht40']);

    // Verify switched Spark-C3 board has EspEmuBridge attached automatically
    expect(getEsp32Bridge('spark-c3')).toBeInstanceOf(EspEmuBridge);

    // Verify Spark-C3 ESP-EMU simulation config resolves IO8 (SDA) & IO2 (SCL)
    const cfg = buildEspEmuSimulationConfig('spark-c3', 'spark-c3');
    expect(cfg.parts.length).toBe(2);
    const shtPart = cfg.parts.find((p) => p.type === 'fpc-sht40')!;
    expect(shtPart.pins.SDA).toBe('GPIO8');
    expect(shtPart.pins.SCL).toBe('GPIO2');
    expect(shtPart.data.temperatureC).toBe(31.5);
  });

  it('handles MCP Agent Bridge commands cleanly with YYStudio hardware & legacy aliases', async () => {
    const mod: any = await import('../../../server/aiBridgePlugin.mjs');
    const store = mod.createWorkspaceStore({ persist: false });

    const hw = await mod.executeBridgeCommand(store, { action: 'list_hardware' });
    expect(hw.ok).toBe(true);
    expect(hw.data.boards.map((b: any) => b.id)).toEqual(['esp32-c3-tft-devkit', 'spark-c3']);
    expect(hw.data.modules.length).toBe(6);

    const created = await mod.executeBridgeCommand(store, {
      action: 'create_circuit',
      payload: { board: 'spark-c3', parts: ['imu-module', 'yy-fpc-sht40'] },
    });
    expect(created.ok).toBe(true);
    expect(created.broadcast.command.addModules).toEqual(['yy-imu-module', 'yy-fpc-sht40']);

    const ex = await mod.executeBridgeCommand(store, {
      action: 'load_example',
      payload: { exampleId: 'c003-mpy-lab' },
    });
    expect(ex.ok).toBe(true);
    expect(ex.data.exampleId).toBe('yy-c003-mpy-lab');
  });

  it('tracks live 3D hot-unplug/replug state in benchStore and propagates detached flag into ESP-EMU simulation config', () => {
    const sim = useSimulatorStore.getState();
    sim.setComponents([
      { id: 'opt3001-hot', metadataId: 'yy-fpc-opt3001', x: 16, y: 225, properties: { lux: 480 } },
    ]);
    sim.setWires([
      { id: 'wh1', start: { componentId: 'esp32-c3-tft-devkit', pinName: 'FPC_3V3', x: 0, y: 0 }, end: { componentId: 'opt3001-hot', pinName: 'VCC', x: 0, y: 0 }, waypoints: [], color: '#ef4444' },
      { id: 'wh2', start: { componentId: 'esp32-c3-tft-devkit', pinName: 'FPC_GND', x: 0, y: 0 }, end: { componentId: 'opt3001-hot', pinName: 'GND', x: 0, y: 0 }, waypoints: [], color: '#475569' },
      { id: 'wh3', start: { componentId: 'esp32-c3-tft-devkit', pinName: 'FPC_SDA', x: 0, y: 0 }, end: { componentId: 'opt3001-hot', pinName: 'SDA', x: 0, y: 0 }, waypoints: [], color: '#eab308' },
      { id: 'wh4', start: { componentId: 'esp32-c3-tft-devkit', pinName: 'FPC_SCL', x: 0, y: 0 }, end: { componentId: 'opt3001-hot', pinName: 'SCL', x: 0, y: 0 }, waypoints: [], color: '#22c55e' },
    ]);

    const bench = useYYBenchStore.getState();
    bench.setPartDetached('opt3001-hot', false);
    let cfg = buildEspEmuSimulationConfig('esp32-c3-tft-devkit', 'esp32-c3-tft-devkit');
    expect(cfg.parts.find((p) => p.id === 'opt3001-hot')?.detached).toBeUndefined();

    // Unplug module mid-run -> marked detached so ESP-EMU replies NACK until re-attached
    bench.togglePartDetached('opt3001-hot');
    expect(useYYBenchStore.getState().detachedParts['opt3001-hot']).toBe(true);
    cfg = buildEspEmuSimulationConfig('esp32-c3-tft-devkit', 'esp32-c3-tft-devkit');
    expect(cfg.parts.find((p) => p.id === 'opt3001-hot')?.detached).toBe(true);

    // Replug module -> cleared
    bench.togglePartDetached('opt3001-hot');
    expect(useYYBenchStore.getState().detachedParts['opt3001-hot']).toBeUndefined();

    // Verify worker.js ships runtime part_detach & part_attach + powerCycle handlers
    const workerSrc = fs.readFileSync(
      path.join(FRONTEND_PUBLIC_DIR, 'playground-runtime/worker.js'),
      'utf8',
    );
    expect(workerSrc).toContain("case 'part_detach':");
    expect(workerSrc).toContain("case 'part_attach':");
    expect(workerSrc).toContain('part.powerCycle()');
  });
});
