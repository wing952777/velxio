/**
 * YYStudio Official Hardware Catalog for Velxio + ESP-EMU.
 *
 * Strictly exposes YYStudio's 2 official ESP32-C3 development boards and
 * 6 official electronic sensor modules (no USB programmers/dongles or tools).
 */

import type { ComponentMetadata } from '../types/component-metadata';
import type { SensorControlDef } from '../simulation/sensorControlConfig';
import type { ComponentRating } from '../simulation/verify/componentRatings';
import { yyAssetUrl } from './paths';

export const YY_BOARD_KINDS = ['esp32-c3-tft-devkit', 'spark-c3'] as const;
export type YYBoardKind = (typeof YY_BOARD_KINDS)[number];

export const YY_BOARD_KIND_SET = new Set<string>(YY_BOARD_KINDS);

export const YY_MODULE_IDS = [
  'yy-imu-module',
  'yy-bme690-module',
  'yy-svm41-module',
  'yy-fpc-sht30',
  'yy-fpc-sht40',
  'yy-fpc-opt3001',
] as const;
export type YYModuleId = (typeof YY_MODULE_IDS)[number];

export const YY_MODULE_ID_SET = new Set<string>(YY_MODULE_IDS);

export const YY_MICROPYTHON_FIRMWARE_URL = yyAssetUrl(
  'yystudio/firmware/ESP32_GENERIC_C3-20250911-v1.26.1.bin',
);

export const YY_DEFAULT_DEMO_FIRMWARE: Record<YYBoardKind, string> = {
  'esp32-c3-tft-devkit': yyAssetUrl('playground-runtime/arduino-demo.bin'),
  'spark-c3': yyAssetUrl('playground-runtime/arduino-demo.bin'),
};

export const YY_SENSOR_DEMO_FIRMWARE: Partial<Record<YYModuleId, string>> = {
  'yy-imu-module': yyAssetUrl('yystudio/firmware/GetSensorData_v1.0_20251004_0x0.bin'),
  'yy-bme690-module': yyAssetUrl('yystudio/firmware/bme690-esp32c3-sda8-scl10-merged.bin'),
  'yy-fpc-sht30': yyAssetUrl('yystudio/firmware/fpc-sensor-probe-sht30_0x0.bin'),
  'yy-fpc-sht40': yyAssetUrl('yystudio/firmware/fpc-sensor-probe-sht40_0x0.bin'),
};

export interface YYModuleSpec {
  id: YYModuleId;
  tagName: string;
  name: string;
  nameZh: string;
  shortLabel: string;
  category: ComponentMetadata['category'];
  description: string;
  descriptionZh: string;
  docsPath: string;
  vccRange: { min: number; max: number };
  logicFollowsSupply?: boolean;
  virtualPartType: 'imu-module' | 'bme690-module' | 'svm41-module' | 'fpc-sht30' | 'fpc-sht40' | 'fpc-opt3001';
  defaultProperties: Record<string, unknown>;
  tags: string[];
  pinCount: number;
  thumbnailSvg: string;
}

function makeGrovePcbThumb(
  variant: 'imu' | 'bme690' | 'svm41',
  label: string,
): string {
  const detail =
    variant === 'bme690'
      ? `<path d="M25 14 A7 7 0 0 0 39 14" fill="none" stroke="#e2e8f0" stroke-width="1.6"/>
         <rect x="28" y="14" width="8" height="8" rx="1" fill="#d1d5db" stroke="#4b5563" stroke-width="0.7"/>
         <circle cx="33.5" cy="17" r="1" fill="#111827"/>`
      : variant === 'svm41'
        ? `<path d="M29 14 A5.5 5.5 0 0 0 40 14" fill="none" stroke="#e2e8f0" stroke-width="1.4"/>
           <rect x="32.5" y="14.5" width="4" height="4" rx="0.6" fill="#111827"/>
           <rect x="24" y="25" width="11" height="9" rx="1" fill="#111827" stroke="#64748b" stroke-width="0.6"/>
           <rect x="37" y="34" width="9" height="4.5" rx="0.8" fill="#1f2937" stroke="#facc15" stroke-width="0.7"/>`
        : `<rect x="26" y="24" width="8" height="8" rx="1" fill="#111827" stroke="#64748b" stroke-width="0.6"/>
           <rect x="36" y="25" width="5" height="5" rx="0.8" fill="#94a3b8"/>`;
  return `<svg width="64" height="64" viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">
    <rect x="4" y="13" width="56" height="36" rx="4.5" fill="#156c38" stroke="#0c4422" stroke-width="1.4"/>
    <circle cx="10" cy="19" r="2.3" fill="#0f172a" stroke="#d4af37" stroke-width="1.1"/>
    <circle cx="54" cy="19" r="2.3" fill="#0f172a" stroke="#d4af37" stroke-width="1.1"/>
    <circle cx="10" cy="43" r="2.3" fill="#0f172a" stroke="#d4af37" stroke-width="1.1"/>
    <circle cx="54" cy="43" r="2.3" fill="#0f172a" stroke="#d4af37" stroke-width="1.1"/>
    <rect x="3.5" y="23" width="9" height="16" rx="1.2" fill="#e8dfc8" stroke="#b8ae96" stroke-width="0.7"/>
    <rect x="51.5" y="23" width="9" height="16" rx="1.2" fill="#e8dfc8" stroke="#b8ae96" stroke-width="0.7"/>
    ${detail}
    <rect x="20" y="42" width="24" height="4.5" rx="0.8" fill="none" stroke="#e2e8f0" stroke-width="0.7" opacity="0.85"/>
    <text x="32" y="59" text-anchor="middle" font-family="ui-monospace, monospace" font-size="7.2" font-weight="700" fill="#e2e8f0">${label}</text>
  </svg>`;
}

function makeFpcProbeThumb(label: string, optical: boolean): string {
  return `<svg width="64" height="64" viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">
    <path d="M18 25 H46 L50 20 H59 V40 H50 L46 35 H18 Z" fill="#c77d12" stroke="#854d0e" stroke-width="1.1"/>
    <circle cx="15" cy="30" r="10.5" fill="#c77d12" stroke="#854d0e" stroke-width="1.2"/>
    <rect x="10.5" y="25.5" width="9" height="9" rx="1.2" fill="${optical ? '#451a03' : '#1c1917'}" stroke="${optical ? '#fde047' : '#57534e'}" stroke-width="0.9"/>
    ${optical ? '<rect x="12.5" y="27.5" width="5" height="5" rx="0.6" fill="#d97706" opacity="0.85"/>' : '<circle cx="15" cy="30" r="1.4" fill="#d6d3d1"/>'}
    <g fill="#facc15">
      <rect x="51" y="22" width="7" height="1.6" rx="0.4"/>
      <rect x="51" y="25" width="7" height="1.6" rx="0.4"/>
      <rect x="51" y="28" width="7" height="1.6" rx="0.4"/>
      <rect x="51" y="31" width="7" height="1.6" rx="0.4"/>
      <rect x="51" y="34" width="7" height="1.6" rx="0.4"/>
      <rect x="51" y="37" width="7" height="1.6" rx="0.4"/>
    </g>
    <text x="32" y="57" text-anchor="middle" font-family="ui-monospace, monospace" font-size="7.2" font-weight="700" fill="#fde68a">${label}</text>
  </svg>`;
}

export const YY_MODULES: readonly YYModuleSpec[] = [
  {
    id: 'yy-imu-module',
    tagName: 'yy-imu-module',
    name: 'YYStudio IMU Module (BMI270 + BMM150)',
    nameZh: 'IMU Module（9 轴姿态传感器）',
    shortLabel: 'IMU',
    category: 'sensors',
    description:
      'YYStudio 9-DoF IMU module: Bosch BMI270 (I²C 0x68) + AUX BMM150 magnetometer (0x10), dual Grove 4P + 6P Pmod Type-6 (INT1/INT2), 3.3–5.0 V.',
    descriptionZh: 'Bosch BMI270 (0x68) + AUX 级联 BMM150 地磁 (0x10)，双 Grove 4P + Pmod (含 INT1/INT2)，3.3–5 V。',
    docsPath: '/wiki/module-series/imu-module/',
    vccRange: { min: 3.3, max: 5.0 },
    virtualPartType: 'imu-module',
    defaultProperties: {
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
    tags: ['yystudio', 'imu', 'bmi270', 'bmm150', '9dof', 'accel', 'gyro', 'mag', 'i2c', '0x68', 'motion'],
    pinCount: 14,
    thumbnailSvg: makeGrovePcbThumb('imu', 'IMU 9-DoF'),
  },
  {
    id: 'yy-bme690-module',
    tagName: 'yy-bme690-module',
    name: 'YYStudio BME690 Module (Temp/RH/Press/Gas)',
    nameZh: 'BME690 Module（四合一环境与气体）',
    shortLabel: 'BME690',
    category: 'sensors',
    description:
      'YYStudio Bosch BME690 4-in-1 environmental & gas module. Switchable I²C address 0x76 / 0x77 (SDO/TP1), dual Grove 4P + Pmod, 3.3–5.0 V.',
    descriptionZh: 'Bosch BME690 温度/湿度/气压/气体模块，SDO 可切换 0x76/0x77，支持同总线双实例，3.3–5 V。',
    docsPath: '/wiki/module-series/bme690-module/',
    vccRange: { min: 3.3, max: 5.0 },
    virtualPartType: 'bme690-module',
    defaultProperties: {
      address: '0x76',
      temperatureC: 24.5,
      humidityRh: 48.0,
      pressurePa: 101325,
      gasResistanceOhm: 52000,
    },
    tags: ['yystudio', 'bme690', 'bsec3', 'temperature', 'humidity', 'pressure', 'gas', 'air', 'i2c', '0x76', '0x77'],
    pinCount: 12,
    thumbnailSvg: makeGrovePcbThumb('bme690', 'BME690'),
  },
  {
    id: 'yy-svm41-module',
    tagName: 'yy-svm41-module',
    name: 'YYStudio SVM41 Module (SGP41 + SHT41 VOC/NOx)',
    nameZh: 'SVM41 Module（VOC/NOx 空气质量）',
    shortLabel: 'SVM41',
    category: 'sensors',
    description:
      'YYStudio Sensirion SVM41 (SGP41 + SHT41) VOC/NOx & temp/humidity sensor. SW1 selects I²C 0x6A or UART 115200 SHDLC. Power from 3.3 V header (logic tracks VCC)!',
    descriptionZh: 'Sensirion SGP41+SHT41 空气质量模块，SW1 切换 I²C (0x6A) 或 UART (115200 SHDLC)，须接 3.3V 供电避免 5V 电平冲突。',
    docsPath: '/wiki/module-series/svm41-module/',
    vccRange: { min: 3.3, max: 5.0 },
    logicFollowsSupply: true,
    virtualPartType: 'svm41-module',
    defaultProperties: {
      protocol: 'i2c',
      instantWarmup: true,
      temperatureC: 23.5,
      humidityRh: 45.0,
      vocIndex: 115,
      noxIndex: 12,
    },
    tags: ['yystudio', 'svm41', 'sgp41', 'sht41', 'voc', 'nox', 'air quality', 'gas', 'shdlc', 'i2c', 'uart', '0x6a'],
    pinCount: 12,
    thumbnailSvg: makeGrovePcbThumb('svm41', 'SVM41'),
  },
  {
    id: 'yy-fpc-sht30',
    tagName: 'yy-fpc-sht30',
    name: 'YYStudio FPC-SHT30 Flexible Temp/RH Probe',
    nameZh: 'FPC-SHT30（柔性宽压温湿度探头）',
    shortLabel: 'FPC-SHT30',
    category: 'sensors',
    description:
      'YYStudio 0.5mm-6P flexible polyimide SHT30-DIS probe. Fixed I²C 0x44, wide 2.15–5.5 V supply, ±0.2 °C / ±2 %RH.',
    descriptionZh: 'Sensirion SHT30-DIS 柔性 6P FPC 温湿度探头，I²C 0x44，宽压 2.15–5.5 V。',
    docsPath: '/wiki/fpc-sensor/fpc-sht30/',
    vccRange: { min: 2.15, max: 5.5 },
    virtualPartType: 'fpc-sht30',
    defaultProperties: {
      temperatureC: 25.2,
      humidityRh: 52.5,
    },
    tags: ['yystudio', 'fpc', 'sht30', 'temperature', 'humidity', 'probe', 'i2c', '0x44'],
    pinCount: 4,
    thumbnailSvg: makeFpcProbeThumb('FPC-SHT30', false),
  },
  {
    id: 'yy-fpc-sht40',
    tagName: 'yy-fpc-sht40',
    name: 'YYStudio FPC-SHT40 Flexible Temp/RH Probe (3.3V)',
    nameZh: 'FPC-SHT40（低压柔性温湿度探头）',
    shortLabel: 'FPC-SHT40',
    category: 'sensors',
    description:
      'YYStudio 4th-gen Sensirion SHT40-AD1B flexible FPC probe. Fixed I²C 0x44, 1.08–3.6 V MAX (do NOT connect 5 V!).',
    descriptionZh: 'Sensirion SHT40-AD1B 第四代超低功耗柔性探头，I²C 0x44，仅支持 1.08–3.6 V（严禁接 5 V）。',
    docsPath: '/wiki/fpc-sensor/fpc-sht40/',
    vccRange: { min: 1.08, max: 3.6 },
    virtualPartType: 'fpc-sht40',
    defaultProperties: {
      temperatureC: 24.8,
      humidityRh: 49.0,
    },
    tags: ['yystudio', 'fpc', 'sht40', 'env2', 'temperature', 'humidity', 'probe', 'i2c', '0x44'],
    pinCount: 4,
    thumbnailSvg: makeFpcProbeThumb('FPC-SHT40', false),
  },
  {
    id: 'yy-fpc-opt3001',
    tagName: 'yy-fpc-opt3001',
    name: 'YYStudio FPC-OPT3001 Ambient Light Probe (3.3V)',
    nameZh: 'FPC-OPT3001（柔性环境光照探头）',
    shortLabel: 'OPT3001',
    category: 'sensors',
    description:
      'YYStudio TI OPT3001DNPR flexible ambient light sensor (0.01–83,000 Lux). Fixed I²C 0x44 + active-LOW INT alert pin, 1.6–3.6 V MAX.',
    descriptionZh: 'TI OPT3001 柔性光照探头（0.01–83,000 lx），I²C 0x44 + 低有效 INT 中断输出，仅支持 1.6–3.6 V。',
    docsPath: '/wiki/fpc-sensor/fpc-opt3001/',
    vccRange: { min: 1.6, max: 3.6 },
    virtualPartType: 'fpc-opt3001',
    defaultProperties: {
      lux: 320.0,
    },
    tags: ['yystudio', 'fpc', 'opt3001', 'light', 'lux', 'ambient', 'int', 'i2c', '0x44'],
    pinCount: 5,
    thumbnailSvg: makeFpcProbeThumb('OPT3001', true),
  },
];

export function getYYModuleSpec(id: string): YYModuleSpec | undefined {
  return YY_MODULES.find((m) => m.id === id);
}

export function buildYYComponentMetadataList(): ComponentMetadata[] {
  return YY_MODULES.map((m) => ({
    id: m.id,
    tagName: m.tagName,
    name: m.name,
    category: m.category,
    description: m.description,
    thumbnail: m.thumbnailSvg,
    properties:
      m.id === 'yy-bme690-module'
        ? [
            {
              name: 'address',
              type: 'string',
              defaultValue: '0x76',
              description: 'I²C SDO/TP1 address (0x76 or 0x77)',
              options: ['0x76', '0x77'],
            },
          ]
        : m.id === 'yy-svm41-module'
          ? [
              {
                name: 'protocol',
                type: 'string',
                defaultValue: 'i2c',
                description: 'SW1 protocol switch (i2c = 0x6A, uart = 115200 SHDLC)',
                options: ['i2c', 'uart'],
              },
              {
                name: 'instantWarmup',
                type: 'boolean',
                defaultValue: true,
                description: 'Output VOC/NOx indices immediately (uncheck for authentic 45s warm-up)',
              },
            ]
          : [],
    defaultValues: { ...m.defaultProperties },
    pinCount: m.pinCount,
    tags: [...m.tags],
  }));
}

export const YY_SENSOR_CONTROLS: Record<string, SensorControlDef> = {
  'yy-imu-module': {
    title: 'IMU Module (BMI270 + BMM150)',
    controls: [
      { type: 'slider', key: 'accelXG', label: 'Accel X', min: -4, max: 4, step: 0.02, unit: 'g', defaultValue: 0.02, formatValue: (v) => v.toFixed(2) },
      { type: 'slider', key: 'accelYG', label: 'Accel Y', min: -4, max: 4, step: 0.02, unit: 'g', defaultValue: -0.01, formatValue: (v) => v.toFixed(2) },
      { type: 'slider', key: 'accelZG', label: 'Accel Z', min: -4, max: 4, step: 0.02, unit: 'g', defaultValue: 1.0, formatValue: (v) => v.toFixed(2) },
      { type: 'slider', key: 'gyroXDps', label: 'Gyro X', min: -500, max: 500, step: 1, unit: '°/s', defaultValue: 0.15, formatValue: (v) => v.toFixed(1) },
      { type: 'slider', key: 'gyroYDps', label: 'Gyro Y', min: -500, max: 500, step: 1, unit: '°/s', defaultValue: -0.1, formatValue: (v) => v.toFixed(1) },
      { type: 'slider', key: 'gyroZDps', label: 'Gyro Z', min: -500, max: 500, step: 1, unit: '°/s', defaultValue: 0.05, formatValue: (v) => v.toFixed(1) },
      { type: 'slider', key: 'magXUt', label: 'Mag X', min: -100, max: 100, step: 0.5, unit: 'µT', defaultValue: 22.0, formatValue: (v) => v.toFixed(1) },
      { type: 'slider', key: 'magYUt', label: 'Mag Y', min: -100, max: 100, step: 0.5, unit: 'µT', defaultValue: -6.0, formatValue: (v) => v.toFixed(1) },
      { type: 'slider', key: 'magZUt', label: 'Mag Z', min: -100, max: 100, step: 0.5, unit: 'µT', defaultValue: 41.0, formatValue: (v) => v.toFixed(1) },
    ],
    defaultValues: {
      accelXG: 0.02, accelYG: -0.01, accelZG: 1.0,
      gyroXDps: 0.15, gyroYDps: -0.1, gyroZDps: 0.05,
      magXUt: 22.0, magYUt: -6.0, magZUt: 41.0,
    },
  },
  'yy-bme690-module': {
    title: 'BME690 Environmental & Gas',
    controls: [
      { type: 'slider', key: 'temperatureC', label: 'Temperature', min: -20, max: 85, step: 0.5, unit: '°C', defaultValue: 24.5, formatValue: (v) => v.toFixed(1) },
      { type: 'slider', key: 'humidityRh', label: 'Humidity', min: 0, max: 100, step: 1, unit: '%RH', defaultValue: 48.0, formatValue: (v) => v.toFixed(0) },
      { type: 'slider', key: 'pressurePa', label: 'Pressure', min: 85000, max: 108000, step: 50, unit: 'Pa', defaultValue: 101325, formatValue: (v) => Math.round(v).toString() },
      { type: 'slider', key: 'gasResistanceOhm', label: 'Gas Resistance', min: 2000, max: 250000, step: 1000, unit: 'Ω', defaultValue: 52000, formatValue: (v) => Math.round(v).toString() },
    ],
    defaultValues: { temperatureC: 24.5, humidityRh: 48.0, pressurePa: 101325, gasResistanceOhm: 52000 },
  },
  'yy-svm41-module': {
    title: 'SVM41 Air Quality (SGP41 + SHT41)',
    controls: [
      { type: 'slider', key: 'vocIndex', label: 'VOC Index', min: 1, max: 500, step: 1, unit: '', defaultValue: 115, formatValue: (v) => Math.round(v).toString() },
      { type: 'slider', key: 'noxIndex', label: 'NOx Index', min: 1, max: 500, step: 1, unit: '', defaultValue: 12, formatValue: (v) => Math.round(v).toString() },
      { type: 'slider', key: 'temperatureC', label: 'Temperature', min: -20, max: 70, step: 0.5, unit: '°C', defaultValue: 23.5, formatValue: (v) => v.toFixed(1) },
      { type: 'slider', key: 'humidityRh', label: 'Humidity', min: 0, max: 100, step: 1, unit: '%RH', defaultValue: 45.0, formatValue: (v) => v.toFixed(0) },
    ],
    defaultValues: { vocIndex: 115, noxIndex: 12, temperatureC: 23.5, humidityRh: 45.0 },
  },
  'yy-fpc-sht30': {
    title: 'FPC-SHT30 Temp / RH Probe',
    controls: [
      { type: 'slider', key: 'temperatureC', label: 'Temperature', min: -40, max: 125, step: 0.2, unit: '°C', defaultValue: 25.2, formatValue: (v) => v.toFixed(1) },
      { type: 'slider', key: 'humidityRh', label: 'Humidity', min: 0, max: 100, step: 0.5, unit: '%RH', defaultValue: 52.5, formatValue: (v) => v.toFixed(1) },
    ],
    defaultValues: { temperatureC: 25.2, humidityRh: 52.5 },
  },
  'yy-fpc-sht40': {
    title: 'FPC-SHT40 Temp / RH Probe (3.3V)',
    controls: [
      { type: 'slider', key: 'temperatureC', label: 'Temperature', min: -40, max: 125, step: 0.2, unit: '°C', defaultValue: 24.8, formatValue: (v) => v.toFixed(1) },
      { type: 'slider', key: 'humidityRh', label: 'Humidity', min: 0, max: 100, step: 0.5, unit: '%RH', defaultValue: 49.0, formatValue: (v) => v.toFixed(1) },
    ],
    defaultValues: { temperatureC: 24.8, humidityRh: 49.0 },
  },
  'yy-fpc-opt3001': {
    title: 'FPC-OPT3001 Ambient Light (Lux)',
    controls: [
      { type: 'slider', key: 'lux', label: 'Illuminance', min: 0, max: 83000, step: 5, unit: 'lx', scale: 'log', defaultValue: 320, formatValue: (v) => (v < 10 ? v.toFixed(1) : Math.round(v).toString()) },
    ],
    defaultValues: { lux: 320 },
  },
};

export const YY_COMPONENT_RATINGS: Record<string, ComponentRating> = {
  'yy-imu-module': {
    label: 'YYStudio IMU Module',
    supplyPins: [
      { name: 'VCC', absMaxVoltage: 5.5 },
      { name: 'VCC_R', absMaxVoltage: 5.5 },
      { name: 'VCC_P', absMaxVoltage: 5.5 },
    ],
    gndPins: ['GND', 'GND_R', 'GND_P'],
  },
  'yy-bme690-module': {
    label: 'YYStudio BME690 Module',
    supplyPins: [
      { name: 'VCC', absMaxVoltage: 5.5 },
      { name: 'VCC_R', absMaxVoltage: 5.5 },
      { name: 'VCC_P', absMaxVoltage: 5.5 },
    ],
    gndPins: ['GND', 'GND_R', 'GND_P'],
  },
  'yy-svm41-module': {
    label: 'YYStudio SVM41 Module (3.3V logic on ESP32-C3)',
    supplyPins: [
      { name: 'VCC', absMaxVoltage: 3.6 },
      { name: 'VCC_R', absMaxVoltage: 3.6 },
      { name: 'VCC_P', absMaxVoltage: 3.6 },
    ],
    gndPins: ['GND', 'GND_R', 'GND_P'],
  },
  'yy-fpc-sht30': {
    label: 'YYStudio FPC-SHT30 Probe',
    supplyPins: [{ name: 'VCC', absMaxVoltage: 5.5 }],
    gndPins: ['GND'],
  },
  'yy-fpc-sht40': {
    label: 'YYStudio FPC-SHT40 Probe (3.6V MAX)',
    supplyPins: [{ name: 'VCC', absMaxVoltage: 3.6 }],
    gndPins: ['GND'],
  },
  'yy-fpc-opt3001': {
    label: 'YYStudio FPC-OPT3001 Probe (3.6V MAX)',
    supplyPins: [{ name: 'VCC', absMaxVoltage: 3.6 }],
    gndPins: ['GND'],
  },
};
