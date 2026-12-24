/**
 * Part simulation registration for YYStudio's 9 official modules.
 *
 * - 6 virtual sensors (`yy-imu-module`, `yy-bme690-module`, `yy-svm41-module`,
 *   `yy-fpc-sht30`, `yy-fpc-sht40`, `yy-fpc-opt3001`) subscribe to Velxio's
 *   `SensorUpdateRegistry` so dragging sliders in the SensorControlPanel pushes
 *   live stimulus values directly into the running ESP-EMU worker AND refreshes
 *   each module's on-canvas SVG readout.
 * - `yy-usb-power-module` tracks the active-LOW PC817 optocoupler `CTRL` pin
 *   (`IO9 == LOW` energizes the 5V relay & green OUTPUT LED) and wires its
 *   onboard `RST` tactile button to `resetBoard()`.
 */

import { PartSimulationRegistry } from '../simulation/parts/PartSimulationRegistry';
import {
  registerSensorUpdate,
  unregisterSensorUpdate,
} from '../simulation/SensorUpdateRegistry';
import { getYYSimState, resetYYBoard } from './storeBridge';
import { getYYModuleSpec, type YYModuleId } from './catalog';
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
    default:
      return '';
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

  const sensorIds: YYModuleId[] = [
    'yy-imu-module',
    'yy-bme690-module',
    'yy-svm41-module',
    'yy-fpc-sht30',
    'yy-fpc-sht40',
    'yy-fpc-opt3001',
  ];
  for (const id of sensorIds) {
    registerVirtualSensorPart(id);
  }

  // USB Power Relay Module (ESPC3 Relay V01): active-LOW PC817 optocoupler on CTRL (IO9)
  PartSimulationRegistry.register('yy-usb-power-module', {
    onPinStateChange: (pinName, state, element) => {
      if (pinName === 'CTRL') {
        (element as HTMLElement & { relayOn?: boolean }).relayOn = !state;
      }
    },
    attachEvents: (element, simulator, getArduinoPinHelper) => {
      const el = element as HTMLElement & { relayOn?: boolean };
      const ctrlPin = getArduinoPinHelper('CTRL');
      let unsubPin: (() => void) | null = null;

      if (ctrlPin !== null && simulator?.pinManager) {
        const pm = simulator.pinManager;
        const apply = (_pin: number, high: boolean) => {
          el.relayOn = !high;
        };
        if (typeof pm.getPinState === 'function') {
          const initial = pm.getPinState(ctrlPin);
          // Default pull-up/HIGH keeps relay OFF until firmware drives IO9 LOW
          el.relayOn = initial === false;
        }
        if (typeof pm.onPinChange === 'function') {
          unsubPin = pm.onPinChange(ctrlPin, apply);
        }
      }

      const onResetClick = () => {
        resetYYBoard();
      };
      el.addEventListener('yy-reset-click', onResetClick);

      return () => {
        unsubPin?.();
        el.removeEventListener('yy-reset-click', onResetClick);
        el.relayOn = false;
      };
    },
  });

  // Companion USB-UART tools (passive electrical/serial reference modules)
  PartSimulationRegistry.register('yy-ch343p', {});
  PartSimulationRegistry.register('yy-tiny-serial', {});
}

// Auto-register when loaded via simulation/parts/index.ts
registerYYStudioParts();
