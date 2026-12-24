/**
 * Part simulation registration for YYStudio's 6 official sensor modules.
 *
 * All 6 virtual sensors (`yy-imu-module`, `yy-bme690-module`, `yy-svm41-module`,
 * `yy-fpc-sht30`, `yy-fpc-sht40`, `yy-fpc-opt3001`) subscribe to Velxio's
 * `SensorUpdateRegistry` so dragging sliders in the SensorControlPanel pushes
 * live stimulus values directly into the running ESP-EMU worker AND refreshes
 * each module's on-canvas readout badge.
 */

import { PartSimulationRegistry } from '../simulation/parts/PartSimulationRegistry';
import {
  registerSensorUpdate,
  unregisterSensorUpdate,
} from '../simulation/SensorUpdateRegistry';
import { getYYSimState } from './storeBridge';
import { getYYModuleSpec, YY_MODULE_IDS, type YYModuleId } from './catalog';
import { getAllActiveEspEmuBridges } from './EspEmuBridge';

function formatLiveReadout(metadataId: YYModuleId, values: Record<string, number | boolean>): string {
  const num = (key: string, fallback: number) => {
    const v = values[key];
    return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
  };
  switch (metadataId) {
    case 'yy-imu-module':
      return `${num('accelXG', 0.02).toFixed(2)}, ${num('accelYG', -0.01).toFixed(2)}, ${num('accelZG', 1.0).toFixed(2)} g`;
    case 'yy-bme690-module':
      return `${num('temperatureC', 24.5).toFixed(1)}°C · ${Math.round(num('humidityRh', 48))}% · ${Math.round(num('pressurePa', 101325) / 100)}hPa`;
    case 'yy-svm41-module':
      return `VOC ${Math.round(num('vocIndex', 115))} · NOx ${Math.round(num('noxIndex', 12))}`;
    case 'yy-fpc-sht30':
      return `${num('temperatureC', 25.2).toFixed(1)}°C · ${num('humidityRh', 52.5).toFixed(1)}%RH`;
    case 'yy-fpc-sht40':
      return `${num('temperatureC', 24.8).toFixed(1)}°C · ${num('humidityRh', 49.0).toFixed(1)}%RH`;
    case 'yy-fpc-opt3001': {
      const lux = num('lux', 320);
      return `${lux < 10 ? lux.toFixed(1) : Math.round(lux)} lx`;
    }
  }
}

function registerVirtualSensorPart(metadataId: YYModuleId): void {
  const spec = getYYModuleSpec(metadataId);
  const defaults: Record<string, number | boolean> = {};
  for (const [k, v] of Object.entries(spec?.defaultProperties ?? {})) {
    if (typeof v === 'number' || typeof v === 'boolean') defaults[k] = v;
  }

  PartSimulationRegistry.register(metadataId, {
    attachEvents: (element, _simulator, _getArduinoPinHelper, componentId) => {
      const state: Record<string, number | boolean> = { ...defaults };
      const storeComp = getYYSimState().components.find((c) => c.id === componentId);
      if (storeComp?.properties) {
        for (const [k, v] of Object.entries(storeComp.properties)) {
          if (typeof v === 'number' || typeof v === 'boolean') state[k] = v;
        }
      }
      (element as HTMLElement & { liveReadout?: string }).liveReadout = formatLiveReadout(
        metadataId,
        state,
      );

      registerSensorUpdate(componentId, (patch) => {
        Object.assign(state, patch);
        (element as HTMLElement & { liveReadout?: string }).liveReadout = formatLiveReadout(
          metadataId,
          state,
        );
        for (const bridge of getAllActiveEspEmuBridges()) {
          bridge.updateVirtualSensor(componentId, state);
        }
      });

      return () => {
        unregisterSensorUpdate(componentId);
      };
    },
  });
}

let partsRegistered = false;

export function registerYYStudioParts(): void {
  if (partsRegistered) return;
  partsRegistered = true;

  for (const id of YY_MODULE_IDS) {
    registerVirtualSensorPart(id);
  }
}

// Auto-register when loaded via simulation/parts/index.ts
registerYYStudioParts();
