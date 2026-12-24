/**
 * High-fidelity 2D physical Web Components for YYStudio's 2 official ESP32-C3
 * development boards, faithfully modeled from physical product photography and
 * CAD dimension drawings:
 *
 *   1. <yy-esp32-c3-tft-devkit> (C003 V3, 30.48 × 57.97 mm green FR-4 PCB)
 *   2. <yy-spark-c3>            (ESP01-C3, 14.4 × 24.6 mm green FR-4 stamp PCB)
 *
 * Exposes `pinInfo` in the exact shape Velxio's SimulatorCanvas, PinOverlay,
 * WireLayer, and PinTrace read off board custom elements.
 */

import type { OnboardLedVisual } from '../../types/board';
import { ledVisualColor } from '../../components/velxio-components/ledVisual';

export interface BoardPinInfo {
  name: string;
  x: number;
  y: number;
  number?: number;
  signals: Array<{ type: string; signal?: string }>;
}

// ── 1. ESP32-C3 TFT Devkit (C003 V3) ─────────────────────────────────────────
// Physical PCB: 30.48 × 57.97 mm (drawn 156 × 296 px inside 176 × 332 px canvas,
// with the underside PORT A Grove HY2.0-4P breakout strip cleanly exposed below USB-C).
export const C003_SIZE = { w: 176, h: 332 };

export const C003_PIN_INFO: BoardPinInfo[] = [
  // Left 8-pin 2.54mm header (top → bottom: IO0..IO5, VCC/3V3, GND)
  { name: 'GPIO0', x: 19, y: 36, signals: [] },
  { name: 'GPIO1', x: 19, y: 49, signals: [] },
  { name: 'GPIO2', x: 19, y: 62, signals: [] },
  { name: 'GPIO3', x: 19, y: 75, signals: [] },
  { name: 'GPIO4', x: 19, y: 88, signals: [] },
  { name: 'GPIO5', x: 19, y: 101, signals: [] },
  { name: '3V3', x: 19, y: 114, signals: [{ type: 'power', signal: 'VCC' }] },
  { name: 'GND', x: 19, y: 127, signals: [{ type: 'power', signal: 'GND' }] },

  // Right 8-pin 2.54mm header (top → bottom: TXD, RXD, IO6, IO7, IO8, IO10, IO18, IO19)
  { name: 'GPIO21', x: 157, y: 36, signals: [{ type: 'uart', signal: 'TX' }] },
  { name: 'GPIO20', x: 157, y: 49, signals: [{ type: 'uart', signal: 'RX' }] },
  { name: 'GPIO6', x: 157, y: 62, signals: [] },
  { name: 'GPIO7', x: 157, y: 75, signals: [] },
  { name: 'GPIO8', x: 157, y: 88, signals: [{ type: 'i2c', signal: 'SDA' }] },
  { name: 'GPIO10', x: 157, y: 101, signals: [{ type: 'i2c', signal: 'SCL' }] },
  { name: 'GPIO18', x: 157, y: 114, signals: [] },
  { name: 'GPIO19', x: 157, y: 127, signals: [] },

  // Middle-left Sensor FPC2 0.5mm-6P socket (real top→bottom order: GND, SDA, SCL, INT/IO7, [GND], 3V3)
  { name: 'FPC_GND', x: 12, y: 198, signals: [{ type: 'power', signal: 'GND' }] },
  { name: 'FPC_SDA', x: 12, y: 206, signals: [{ type: 'i2c', signal: 'SDA' }] },
  { name: 'FPC_SCL', x: 12, y: 214, signals: [{ type: 'i2c', signal: 'SCL' }] },
  { name: 'FPC_INT', x: 12, y: 222, signals: [] },
  { name: 'FPC_3V3', x: 12, y: 238, signals: [{ type: 'power', signal: 'VCC' }] },

  // Underside PORT A (CON1 Grove HY2.0-4P, VBUS 5V, SDA=IO8, SCL=IO10)
  { name: 'GROVE_GND', x: 54, y: 322, signals: [{ type: 'power', signal: 'GND' }] },
  { name: 'GROVE_5V', x: 76, y: 322, signals: [{ type: 'power', signal: 'VCC' }] },
  { name: 'GROVE_SDA', x: 98, y: 322, signals: [{ type: 'i2c', signal: 'SDA' }] },
  { name: 'GROVE_SCL', x: 120, y: 322, signals: [{ type: 'i2c', signal: 'SCL' }] },
];

export function c003PinToNumber(pinName: string): number | null {
  switch (pinName) {
    case '3V3':
    case 'GND':
    case 'FPC_3V3':
    case 'FPC_GND':
    case 'GROVE_GND':
    case 'GROVE_5V':
      return -1;
    case 'FPC_SDA':
    case 'GROVE_SDA':
      return 8;
    case 'FPC_SCL':
    case 'GROVE_SCL':
      return 10;
    case 'FPC_INT':
      return 7;
    default: {
      const m = /^GPIO(\d+)$/i.exec(pinName);
      return m ? Number(m[1]) : null;
    }
  }
}

const BaseHTMLElement =
  typeof HTMLElement !== 'undefined'
    ? HTMLElement
    : (class {} as unknown as typeof HTMLElement);

const C003_LEFT_LABELS = ['IO0', 'IO1', 'IO2', 'IO3', 'IO4', 'IO5', 'VCC', 'GND'];
const C003_RIGHT_LABELS = ['TXD', 'RXD', 'IO6', 'IO7', 'IO8', 'IO10', 'IO18', 'IO19'];

class YYEsp32C3TftDevkitElement extends BaseHTMLElement {
  readonly pinInfo = C003_PIN_INFO;
  private _onboardLeds: Record<string, OnboardLedVisual> = {};
  private _powered = false;

  get onboardLeds(): Record<string, OnboardLedVisual> {
    return this._onboardLeds;
  }
  set onboardLeds(v: Record<string, OnboardLedVisual>) {
    this._onboardLeds = v || {};
    this._updateVisuals();
  }

  get powered(): boolean {
    return this._powered;
  }
  set powered(v: boolean) {
    this._powered = Boolean(v);
    this._updateVisuals();
  }

  constructor() {
    super();
    const shadow = this.attachShadow({ mode: 'open' });
    const leftPins = C003_PIN_INFO.slice(0, 8);
    const rightPins = C003_PIN_INFO.slice(8, 16);
    const fpcPins = C003_PIN_INFO.slice(16, 21);
    const grovePins = C003_PIN_INFO.slice(21, 25);

    const groveDotColor = (name: string) => {
      if (name === 'GROVE_5V') return '#ef4444';
      if (name === 'GROVE_GND') return '#475569';
      if (name === 'GROVE_SDA') return '#eab308';
      return '#22c55e';
    };

    const fpcDotColor = (name: string) => {
      if (name === 'FPC_3V3') return '#ef4444';
      if (name === 'FPC_GND') return '#64748b';
      if (name === 'FPC_SDA') return '#eab308';
      if (name === 'FPC_SCL') return '#22c55e';
      return '#60a5fa';
    };

    shadow.innerHTML = `
      <style>
        :host { display: inline-block; line-height: 0; user-select: none; }
        svg { display: block; overflow: visible; }
        .silk { font-family: ui-sans-serif, system-ui, -apple-system, sans-serif; fill: #f1f5f9; pointer-events: none; }
        .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; pointer-events: none; }
        .btn-hit { cursor: pointer; }
        .btn-hit:hover .btn-bezel { stroke: #38bdf8; }
        .btn-hit.pressed .btn-cap { transform: translateY(0.8px) scale(0.92); fill: #cbd5e1; }
        .btn-cap { transform-box: fill-box; transform-origin: center; transition: transform 0.06s ease, fill 0.06s ease; }
      </style>
      <svg width="${C003_SIZE.w}" height="${C003_SIZE.h}" viewBox="0 0 ${C003_SIZE.w} ${C003_SIZE.h}">
        <defs>
          <linearGradient id="c003-fr4" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#1c8644"/>
            <stop offset="55%" stop-color="#156f38"/>
            <stop offset="100%" stop-color="#0f562b"/>
          </linearGradient>
          <linearGradient id="c003-shield" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#d4d2c8"/>
            <stop offset="45%" stop-color="#b8b6ab"/>
            <stop offset="100%" stop-color="#8e8c82"/>
          </linearGradient>
          <linearGradient id="c003-usbc" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stop-color="#9ca3af"/>
            <stop offset="28%" stop-color="#e5e7eb"/>
            <stop offset="52%" stop-color="#cbd5e1"/>
            <stop offset="78%" stop-color="#f3f4f6"/>
            <stop offset="100%" stop-color="#9ca3af"/>
          </linearGradient>
          <linearGradient id="c003-cream" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stop-color="#f5efdc"/>
            <stop offset="100%" stop-color="#e4dcc4"/>
          </linearGradient>
        </defs>

        <!-- Subtle drop shadow behind PCB -->
        <rect x="12" y="10" width="156" height="296" rx="5" fill="#000000" opacity="0.28"/>

        <!-- Main C003 V3 Green FR-4 PCB (30.48 × 57.97 mm) -->
        <rect x="10" y="8" width="156" height="296" rx="4.5" fill="url(#c003-fr4)" stroke="#0b3f1f" stroke-width="1.4"/>

        <!-- Subtle PCB copper trace sheen -->
        <g stroke="#22964f" stroke-width="0.9" fill="none" opacity="0.45">
          <path d="M56 130 V146 H74"/>
          <path d="M64 130 V152 H74"/>
          <path d="M118 130 V146 H102"/>
          <path d="M110 130 V152 H102"/>
          <path d="M34 206 H58 V192 H74"/>
          <path d="M34 214 H62 V198 H74"/>
          <path d="M88 168 V246"/>
          <path d="M96 168 V246"/>
        </g>

        <!-- 4 Corner M2 Mounting Holes (exact 24.84 × 45.77 mm layout: top corners + above RST/BOT) -->
        ${[
          [24, 20],
          [152, 20],
          [24, 254],
          [152, 254],
        ]
          .map(
            ([cx, cy]) => `
          <circle cx="${cx}" cy="${cy}" r="6.8" fill="#cbd5e1" stroke="#64748b" stroke-width="0.9"/>
          <circle cx="${cx}" cy="${cy}" r="5.1" fill="#94a3b8"/>
          <circle cx="${cx}" cy="${cy}" r="3.4" fill="#1e293b" stroke="#475569" stroke-width="0.6"/>`,
          )
          .join('')}

        <!-- DOIT ESPC3-12 RF Module: Black PCB antenna substrate + meander trace -->
        <rect x="46" y="7" width="84" height="122" rx="2" fill="#14181d" stroke="#090c0f" stroke-width="0.9"/>
        <!-- PCB Wi-Fi antenna pattern -->
        <path d="M52 34 V12 H63 V26 H73 V12 H88 V26 H100 V12 H112 V26 H123 V12" fill="none" stroke="#262d36" stroke-width="2.6" stroke-linecap="square"/>
        <text x="88" y="39" text-anchor="middle" class="mono" font-size="6.3" font-weight="700" fill="#cbd5e1" opacity="0.88">RoHS 2503</text>

        <!-- Brushed Silver Metal RF Shield -->
        <rect x="49" y="43" width="78" height="80" rx="2.5" fill="url(#c003-shield)" stroke="#71717a" stroke-width="0.9"/>
        <rect x="52" y="46" width="72" height="74" rx="1.5" fill="none" stroke="#e4e4e7" stroke-width="0.5" opacity="0.5"/>
        <!-- Tiny DOIT Wi-Fi emblem & rotated ESPC3-12 engraving -->
        <rect x="56" y="54" width="14" height="32" rx="1.5" fill="#44403c" opacity="0.85"/>
        <text x="63" y="70" text-anchor="middle" class="silk" font-size="7" font-weight="700" fill="#e7e5e4" transform="rotate(-90 63 70)">Wi Fi</text>
        <text x="79" y="83" text-anchor="middle" class="mono" font-size="6.4" font-weight="700" fill="#3f3f46" transform="rotate(-90 79 83)">MODEL:ESPC3-12</text>
        <text x="90" y="83" text-anchor="middle" class="mono" font-size="5.6" fill="#4b5563" transform="rotate(-90 90 83)">ESP32-C3 · 4MB</text>
        <text x="102" y="83" text-anchor="middle" class="mono" font-size="6.2" font-weight="700" fill="#3f3f46" transform="rotate(-90 102 83)">FC  CE  RoHS</text>
        <text x="114" y="61" text-anchor="middle" class="mono" font-size="5.8" font-weight="700" fill="#52525b">N4</text>

        <!-- Castellated solder joints on ESPC3-12 module edges -->
        <g fill="#d1d5db" stroke="#71717a" stroke-width="0.4">
          ${[48, 58, 68, 78, 88, 98, 108, 118]
            .map(
              (y) =>
                `<rect x="44" y="${y}" width="4" height="4.2" rx="0.8"/><rect x="128" y="${y}" width="4" height="4.2" rx="0.8"/>`,
            )
            .join('')}
          ${[56, 67, 78, 89, 100, 111]
            .map((x) => `<rect x="${x}" y="126.5" width="4.4" height="4" rx="0.8"/>`)
            .join('')}
        </g>

        <!-- Left 8-Pin Header silkscreen box + through-hole pads -->
        <rect x="13" y="29" width="27" height="105" rx="2" fill="none" stroke="#e2e8f0" stroke-width="0.7" opacity="0.8"/>
        ${leftPins
          .map(
            (p, idx) => `
          <circle cx="${p.x}" cy="${p.y}" r="4.1" fill="#d4d4d8" stroke="#71717a" stroke-width="0.7"/>
          <circle cx="${p.x}" cy="${p.y}" r="2.1" fill="#0f172a"/>
          <text class="mono" x="${p.x + 6.2}" y="${p.y + 2}" text-anchor="start" font-size="5.7" font-weight="700" fill="#f8fafc">${C003_LEFT_LABELS[idx]}</text>`,
          )
          .join('')}

        <!-- Right 8-Pin Header silkscreen box + through-hole pads -->
        <rect x="136" y="29" width="27" height="105" rx="2" fill="none" stroke="#e2e8f0" stroke-width="0.7" opacity="0.8"/>
        ${rightPins
          .map(
            (p, idx) => `
          <circle cx="${p.x}" cy="${p.y}" r="4.1" fill="#d4d4d8" stroke="#71717a" stroke-width="0.7"/>
          <circle cx="${p.x}" cy="${p.y}" r="2.1" fill="#0f172a"/>
          <text class="mono" x="${p.x - 6.2}" y="${p.y + 2}" text-anchor="end" font-size="5.6" font-weight="700" fill="#f8fafc">${C003_RIGHT_LABELS[idx]}</text>`,
          )
          .join('')}

        <!-- Middle-Left LCD 8P FPC Connector + GPIO5 Backlight indicator -->
        <rect x="11" y="137" width="20" height="7" rx="1" fill="#f8fafc" opacity="0.92"/>
        <text x="21" y="142.5" text-anchor="middle" class="mono" font-size="5.6" font-weight="700" fill="#14532d">LCD</text>
        <rect x="10" y="146" width="24" height="36" rx="1.5" fill="url(#c003-cream)" stroke="#a8a29e" stroke-width="0.8"/>
        <rect x="26" y="150" width="7" height="28" rx="1" fill="#18181b"/>
        <g fill="#cbd5e1">
          ${[150, 154, 158, 162, 166, 170, 174, 178]
            .map((y) => `<rect x="34" y="${y}" width="3" height="1.5"/>`)
            .join('')}
        </g>
        <!-- Tiny TFT Backlight status dot (GPIO5) right next to LCD connector -->
        <circle id="blk-led" cx="42" cy="164" r="2.6" fill="#1e293b" stroke="#0f172a" stroke-width="0.6"/>
        <text x="42" y="172.5" text-anchor="middle" class="mono" font-size="4.4" fill="#d1fae5">BLK</text>

        <!-- Middle-Left Sensor 6P FPC Connector (FPC2, 3.3V) -->
        <rect x="11" y="185" width="28" height="7" rx="1" fill="#f8fafc" opacity="0.92"/>
        <text x="25" y="190.5" text-anchor="middle" class="mono" font-size="5.3" font-weight="700" fill="#14532d">Sensor</text>
        <rect x="10" y="194" width="24" height="48" rx="1.5" fill="url(#c003-cream)" stroke="#a8a29e" stroke-width="0.8"/>
        <!-- Black FPC flip latch on left edge -->
        <rect x="11" y="197" width="8.5" height="42" rx="1" fill="#18181b"/>
        <!-- 6 gold contact fingers on back side of Sensor FPC -->
        <g fill="#cbd5e1">
          ${[198, 206, 214, 222, 230, 238]
            .map((y) => `<rect x="34" y="${y - 0.8}" width="3.5" height="1.8"/>`)
            .join('')}
        </g>
        <!-- Exposed wire pads on Sensor FPC left edge (exact top→bottom pin order) -->
        ${fpcPins
          .map(
            (p) => `<circle cx="${p.x}" cy="${p.y}" r="2.2" fill="${fpcDotColor(p.name)}" stroke="#0f172a" stroke-width="0.6"/>`,
          )
          .join('')}

        <!-- Middle-Right Touch 14P FPC Connector -->
        <rect x="139" y="137" width="25" height="7" rx="1" fill="#f8fafc" opacity="0.92"/>
        <text x="151.5" y="142.5" text-anchor="middle" class="mono" font-size="5.4" font-weight="700" fill="#14532d">Touch</text>
        <rect x="142" y="146" width="24" height="62" rx="1.5" fill="url(#c003-cream)" stroke="#a8a29e" stroke-width="0.8"/>
        <rect x="143" y="150" width="5.5" height="54" rx="0.8" fill="#27272a"/>
        <g fill="#cbd5e1">
          ${Array.from({ length: 14 }, (_, i) => `<rect x="138.5" y="${151 + i * 3.8}" width="3.5" height="1.3"/>`).join('')}
        </g>

        <!-- Middle-Right BAT SH1.25-2P Connector -->
        <rect x="144" y="214" width="22" height="30" rx="1.5" fill="#f8f5eb" stroke="#a8a29e" stroke-width="0.8"/>
        <rect x="155" y="220" width="9" height="18" rx="1" fill="#e7e1ce"/>
        <text x="141" y="223" text-anchor="end" class="mono" font-size="4.6" font-weight="700" fill="#f8fafc">BAT-</text>
        <text x="141" y="239" text-anchor="end" class="mono" font-size="4.6" font-weight="700" fill="#f8fafc">BAT+</text>

        <!-- Center Electronics: CH343P QFN, TXD/RXD LEDs, LDO, Resistors/Caps -->
        <rect x="78" y="146" width="20" height="20" rx="1.5" fill="#18181b" stroke="#3f3f46" stroke-width="0.8"/>
        <circle cx="81.5" cy="149.5" r="1.1" fill="#71717a"/>
        <text x="88" y="158" text-anchor="middle" class="mono" font-size="4.2" fill="#94a3b8">CH343P</text>

        <!-- TXD (red) & RXD (blue) SMD LEDs -->
        <rect x="57" y="173" width="8" height="4.5" rx="0.8" fill="#e5e7eb" stroke="#71717a" stroke-width="0.5"/>
        <rect id="txd-led" x="59.2" y="174" width="3.6" height="2.5" rx="0.4" fill="#7f1d1d"/>
        <text x="74" y="177.2" text-anchor="middle" class="mono" font-size="5.3" font-weight="700" fill="#f8fafc">TXD</text>

        <text x="102" y="177.2" text-anchor="middle" class="mono" font-size="5.3" font-weight="700" fill="#f8fafc">RXD</text>
        <rect x="111" y="173" width="8" height="4.5" rx="0.8" fill="#e5e7eb" stroke="#71717a" stroke-width="0.5"/>
        <rect id="rxd-led" x="113.2" y="174" width="3.6" height="2.5" rx="0.4" fill="#1e3a8a"/>

        <!-- 3.3V LDO SOT-23-5 + passive bank -->
        <rect x="82" y="200" width="12" height="11" rx="1.2" fill="#18181b" stroke="#52525b" stroke-width="0.7"/>
        <rect x="50" y="236" width="9" height="17" rx="1.2" fill="#18181b" stroke="#52525b" stroke-width="0.7"/>
        <g fill="#27272a" stroke="#d4d4d8" stroke-width="0.5">
          <rect x="55" y="188" width="8" height="4.5" rx="0.5"/>
          <rect x="55" y="197" width="8" height="4.5" rx="0.5"/>
          <rect x="55" y="206" width="8" height="4.5" rx="0.5"/>
          <rect x="55" y="215" width="8" height="4.5" rx="0.5"/>
          <rect x="70" y="238" width="6" height="10" rx="0.5"/>
          <rect x="80" y="238" width="6" height="10" rx="0.5"/>
          <rect x="90" y="238" width="6" height="10" rx="0.5"/>
          <rect x="100" y="238" width="6" height="10" rx="0.5"/>
        </g>
        <g fill="#a16207" stroke="#d4d4d8" stroke-width="0.5">
          <rect x="84" y="186" width="8" height="5" rx="0.6"/>
          <rect x="84" y="217" width="8" height="5" rx="0.6"/>
          <rect x="115" y="218" width="7" height="4.5" rx="0.6"/>
          <rect x="115" y="227" width="7" height="4.5" rx="0.6"/>
        </g>

        <!-- Green PWR LED above BOT -->
        <rect x="117" y="254" width="9" height="4.8" rx="0.8" fill="#e5e7eb" stroke="#71717a" stroke-width="0.5"/>
        <rect id="pwr-led" x="119.5" y="255" width="4" height="2.8" rx="0.4" fill="#14532d"/>
        <text x="121.5" y="264.5" text-anchor="middle" class="mono" font-size="4.6" font-weight="700" fill="#f8fafc">PWR LED</text>

        <!-- Interactive RST tactile button (bottom-left, matching real board!) -->
        <g id="btn-rst" class="btn-hit">
          <title>RST — Press to hardware-reset ESP32-C3</title>
          <text x="29" y="274" text-anchor="middle" class="mono" font-size="6.2" font-weight="700" fill="#f8fafc">RST</text>
          <rect class="btn-bezel" x="17" y="278" width="24" height="19" rx="2.5" fill="#e5e7eb" stroke="#71717a" stroke-width="1"/>
          <rect x="19.5" y="280.5" width="19" height="14" rx="1.5" fill="#d4d4d8" stroke="#9ca3af" stroke-width="0.6"/>
          <circle class="btn-cap" cx="29" cy="287.5" r="5.2" fill="#ffffff" stroke="#64748b" stroke-width="0.9"/>
        </g>

        <!-- Metallic USB Type-C Receptacle (bottom-center, overhanging edge by 4px) -->
        <g>
          <g fill="#d4d4d8">
            ${Array.from({ length: 12 }, (_, i) => `<rect x="${70 + i * 3.1}" y="266.5" width="1.6" height="4.5"/>`).join('')}
          </g>
          <rect x="66" y="270" width="44" height="38" rx="4.5" fill="url(#c003-usbc)" stroke="#52525b" stroke-width="1.2"/>
          <rect x="70" y="274" width="36" height="31" rx="2.5" fill="none" stroke="#9ca3af" stroke-width="0.7"/>
          <!-- Stamped USB-C top spring cutouts -->
          <path d="M75 282 H83 V298 H75 Z M93 282 H101 V298 H93 Z" fill="#52525b" opacity="0.6"/>
          <rect x="77" y="284" width="4" height="10" rx="1" fill="#e5e7eb"/>
          <rect x="95" y="284" width="4" height="10" rx="1" fill="#e5e7eb"/>
        </g>

        <!-- Interactive BOT (GPIO9) tactile button (bottom-right, matching real board!) -->
        <g id="btn-boot" class="btn-hit">
          <title>BOT (GPIO9) — Hold to pull GPIO9 LOW</title>
          <text x="147" y="274" text-anchor="middle" class="mono" font-size="6.2" font-weight="700" fill="#f8fafc">BOT</text>
          <rect class="btn-bezel" x="135" y="278" width="24" height="19" rx="2.5" fill="#e5e7eb" stroke="#71717a" stroke-width="1"/>
          <rect x="137.5" y="280.5" width="19" height="14" rx="1.5" fill="#d4d4d8" stroke="#9ca3af" stroke-width="0.6"/>
          <circle class="btn-cap" cx="147" cy="287.5" r="5.2" fill="#ffffff" stroke="#64748b" stroke-width="0.9"/>
        </g>

        <!-- Underside PORT A (Grove HY2.0-4P 5V) clean rear-mount breakout tab -->
        <rect x="38" y="311" width="98" height="19" rx="4" fill="#f3ebd6" stroke="#156f38" stroke-width="1.1" stroke-dasharray="3 1.5"/>
        <text x="87" y="317.8" text-anchor="middle" class="mono" font-size="4.8" font-weight="700" fill="#14532d">BACK PORT A · GROVE 5V</text>
        ${grovePins
          .map(
            (p) => `
          <circle cx="${p.x}" cy="${p.y}" r="3.1" fill="${groveDotColor(p.name)}" stroke="#1e293b" stroke-width="0.8"/>`,
          )
          .join('')}
      </svg>
    `;

    const rst = shadow.getElementById('btn-rst');
    rst?.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      rst.classList.add('pressed');
    });
    const releaseRst = (e: Event) => {
      e.stopPropagation();
      rst?.classList.remove('pressed');
    };
    rst?.addEventListener('pointerup', releaseRst);
    rst?.addEventListener('pointerleave', releaseRst);
    rst?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.dispatchEvent(new CustomEvent('yy-reset-click', { bubbles: true, composed: true }));
    });

    const boot = shadow.getElementById('btn-boot');
    let bootPressed = false;
    const setBoot = (next: boolean) => {
      if (bootPressed === next) return;
      bootPressed = next;
      boot?.classList.toggle('pressed', next);
      this.dispatchEvent(
        new CustomEvent('yy-boot-change', { detail: { pressed: next }, bubbles: true, composed: true }),
      );
    };
    boot?.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      setBoot(true);
    });
    boot?.addEventListener('pointerup', (e) => {
      e.stopPropagation();
      setBoot(false);
    });
    boot?.addEventListener('pointerleave', (e) => {
      e.stopPropagation();
      setBoot(false);
    });
    boot?.addEventListener('pointercancel', (e) => {
      e.stopPropagation();
      setBoot(false);
    });
  }

  private _updateVisuals(): void {
    const shadow = this.shadowRoot;
    if (!shadow) return;
    const pwrLed = shadow.getElementById('pwr-led');
    if (pwrLed) {
      pwrLed.setAttribute('fill', this._powered ? '#22c55e' : '#14532d');
      pwrLed.setAttribute('filter', this._powered ? 'drop-shadow(0 0 4px #22c55e)' : '');
    }
    const blkVal = this._onboardLeds.backlight ?? this._onboardLeds.led;
    const blkColor = ledVisualColor(blkVal, '#38bdf8');
    const blkLed = shadow.getElementById('blk-led');
    if (blkLed) {
      blkLed.setAttribute('fill', blkColor ?? '#1e293b');
      blkLed.setAttribute('filter', blkColor ? `drop-shadow(0 0 5px ${blkColor})` : '');
    }
  }
}

// ── 2. Spark-C3 (YYStudio ESP01-C3 2x4 Mini Stamp Board) ─────────────────────
// Physical PCB: 14.4 × 24.6 mm (drawn 108 × 194 px inside 120 × 204 px canvas).
// Authentic bottom 2×4 2.54mm header layout matching SparkC3-Main.png & DXF!
export const SPARK_C3_SIZE = { w: 120, h: 204 };

export const SPARK_C3_PIN_INFO: BoardPinInfo[] = [
  // Upper row of bottom 2×4 header (left → right: RXD, IO9, IO2, GND)
  { name: 'RXD', x: 24, y: 154, signals: [{ type: 'uart', signal: 'RX' }] },
  { name: 'IO9', x: 48, y: 154, signals: [] },
  { name: 'IO2', x: 72, y: 154, signals: [{ type: 'i2c', signal: 'SCL' }] },
  { name: 'GND', x: 96, y: 154, signals: [{ type: 'power', signal: 'GND' }] },

  // Lower row of bottom 2×4 header (left → right: 3V3/VCC, RST, IO8, TXD)
  { name: '3V3', x: 24, y: 180, signals: [{ type: 'power', signal: 'VCC' }] },
  { name: 'RST', x: 48, y: 180, signals: [] },
  { name: 'IO8', x: 72, y: 180, signals: [{ type: 'i2c', signal: 'SDA' }] },
  { name: 'TXD', x: 96, y: 180, signals: [{ type: 'uart', signal: 'TX' }] },
];

export function sparkC3PinToNumber(pinName: string): number | null {
  switch (pinName) {
    case '3V3':
    case 'VCC':
    case 'GND':
    case 'RST':
      return -1;
    case 'RXD':
    case 'GPIO20':
      return 20;
    case 'TXD':
    case 'GPIO21':
      return 21;
    case 'IO9':
    case 'GPIO9':
      return 9;
    case 'IO8':
    case 'GPIO8':
      return 8;
    case 'IO2':
    case 'GPIO2':
      return 2;
    case 'IO18':
    case 'GPIO18':
      return 18;
    default: {
      const m = /^(?:GPIO|IO)(\d+)$/i.exec(pinName);
      return m ? Number(m[1]) : null;
    }
  }
}

class YYSparkC3Element extends BaseHTMLElement {
  readonly pinInfo = SPARK_C3_PIN_INFO;
  private _onboardLeds: Record<string, OnboardLedVisual> = {};
  private _powered = false;

  get onboardLeds(): Record<string, OnboardLedVisual> {
    return this._onboardLeds;
  }
  set onboardLeds(v: Record<string, OnboardLedVisual>) {
    this._onboardLeds = v || {};
    this._updateVisuals();
  }

  get powered(): boolean {
    return this._powered;
  }
  set powered(v: boolean) {
    this._powered = Boolean(v);
    this._updateVisuals();
  }

  constructor() {
    super();
    const shadow = this.attachShadow({ mode: 'open' });
    const upperPins = SPARK_C3_PIN_INFO.slice(0, 4);
    const lowerPins = SPARK_C3_PIN_INFO.slice(4, 8);

    const ringColor = (name: string) => {
      if (name === '3V3') return '#ef4444';
      if (name === 'GND') return '#94a3b8';
      if (name === 'IO8') return '#eab308';
      if (name === 'IO2') return '#22c55e';
      return '#d4af37';
    };

    shadow.innerHTML = `
      <style>
        :host { display: inline-block; line-height: 0; user-select: none; }
        svg { display: block; overflow: visible; }
        .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; pointer-events: none; }
        .silk { font-family: ui-sans-serif, system-ui, -apple-system, sans-serif; pointer-events: none; }
      </style>
      <svg width="${SPARK_C3_SIZE.w}" height="${SPARK_C3_SIZE.h}" viewBox="0 0 ${SPARK_C3_SIZE.w} ${SPARK_C3_SIZE.h}">
        <defs>
          <linearGradient id="spark-fr4" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#1d8544"/>
            <stop offset="55%" stop-color="#146c36"/>
            <stop offset="100%" stop-color="#0d5228"/>
          </linearGradient>
        </defs>

        <!-- Drop shadow + Green FR-4 PCB (14.4 × 24.6 mm) -->
        <rect x="8" y="6" width="108" height="194" rx="4" fill="#000000" opacity="0.26"/>
        <rect x="6" y="4" width="108" height="194" rx="3.5" fill="url(#spark-fr4)" stroke="#093d1d" stroke-width="1.4"/>

        <!-- Top PCB Meander Antenna (solder-mask covered copper) -->
        <path d="M16 32 V10 H31 V26 H46 V10 H62 V26 H78 V10 H94 V26 H104 V10" fill="none" stroke="#28a156" stroke-width="4.2" stroke-linecap="square" opacity="0.72"/>
        <text x="64" y="39" text-anchor="middle" class="silk" font-size="8.2" font-weight="700" font-style="italic" fill="#f8fafc">ESP01-C3</text>
        <line x1="8" y1="44" x2="112" y2="44" stroke="#f1f5f9" stroke-width="0.9" opacity="0.9"/>

        <!-- Gold IPEX1 (U.FL) Antenna Connector -->
        <rect x="27" y="47" width="17" height="17" rx="2" fill="#f3efe2" stroke="#cbd5e1" stroke-width="0.7"/>
        <circle cx="35.5" cy="55.5" r="5.6" fill="#d4af37" stroke="#926c15" stroke-width="0.9"/>
        <circle cx="35.5" cy="55.5" r="3.4" fill="#fef3c7" stroke="#b45309" stroke-width="0.6"/>
        <circle cx="35.5" cy="55.5" r="1.3" fill="#b45309"/>

        <!-- 40MHz Silver Metal SMD Crystal -->
        <rect x="44" y="69" width="16" height="11" rx="1.5" fill="#d4d4d8" stroke="#71717a" stroke-width="0.8"/>
        <rect x="46" y="71" width="12" height="7" rx="0.8" fill="#a1a1aa"/>
        <text x="52" y="76" text-anchor="middle" class="mono" font-size="3.7" fill="#27272a">40MHz</text>

        <!-- Top-Right SMD LED Bank: Blue USR LED (IO18) + Red PWR LED -->
        <g>
          <!-- USR LED (IO18) -->
          <rect x="64" y="51" width="6.5" height="11" rx="0.8" fill="#e5e7eb" stroke="#71717a" stroke-width="0.5"/>
          <rect id="usr-led" x="65.2" y="53.5" width="4.1" height="6" rx="0.6" fill="#1e3a8a"/>
          <text x="67.2" y="49.5" text-anchor="middle" class="mono" font-size="4.4" fill="#dbeafe">IO18</text>
          <!-- Resistor -->
          <rect x="75" y="51" width="5.5" height="10" rx="0.6" fill="#27272a" stroke="#d4d4d8" stroke-width="0.5"/>
          <!-- PWR LED (Red) -->
          <rect x="85" y="51" width="6.5" height="11" rx="0.8" fill="#e5e7eb" stroke="#71717a" stroke-width="0.5"/>
          <rect id="pwr-led" x="86.2" y="53.5" width="4.1" height="6" rx="0.6" fill="#7f1d1d"/>
          <text x="88.2" y="49.5" text-anchor="middle" class="mono" font-size="4.4" fill="#fee2e2">PWR</text>
          <!-- Resistor -->
          <rect x="96" y="51" width="5.5" height="10" rx="0.6" fill="#27272a" stroke="#d4d4d8" stroke-width="0.5"/>
        </g>

        <!-- ESP32-C3 QFN-32 IC (left) -->
        <g>
          <g fill="#d4d4d8">
            ${Array.from({ length: 7 }, (_, i) => {
              const p = 24 + i * 4.5;
              const q = 92 + i * 4.5;
              return `<rect x="${p}" y="86.5" width="2" height="2.5"/><rect x="${p}" y="124" width="2" height="2.5"/><rect x="18.5" y="${q}" width="2.5" height="2"/><rect x="56" y="${q}" width="2.5" height="2"/>`;
            }).join('')}
          </g>
          <rect x="20" y="88" width="37" height="37" rx="1.8" fill="#17171b" stroke="#3f3f46" stroke-width="0.8"/>
          <circle cx="24" cy="92" r="1.2" fill="#71717a"/>
          <text x="38.5" y="105" text-anchor="middle" class="mono" font-size="5.6" font-weight="700" fill="#a1a1aa">ESP32</text>
          <text x="38.5" y="113" text-anchor="middle" class="mono" font-size="5.6" font-weight="700" fill="#71717a">-C3</text>
        </g>

        <!-- 4MB NOR Flash SOP-8 IC (right) -->
        <g>
          <g fill="#d4d4d8" stroke="#71717a" stroke-width="0.35">
            ${[71, 79.5, 88, 96.5]
              .map(
                (x) =>
                  `<rect x="${x}" y="79" width="3.8" height="7.5" rx="0.4"/><rect x="${x}" y="121.5" width="3.8" height="7.5" rx="0.4"/>`,
              )
              .join('')}
          </g>
          <rect x="66" y="86" width="39" height="36" rx="1.8" fill="#17171b" stroke="#3f3f46" stroke-width="0.8"/>
          <circle cx="70.5" cy="117.5" r="1.5" fill="#52525b"/>
          <text x="85.5" y="103" text-anchor="middle" class="mono" font-size="5.4" fill="#9ca3af">25Q32</text>
          <text x="85.5" y="111" text-anchor="middle" class="mono" font-size="4.6" fill="#71717a">4MB FLASH</text>
        </g>

        <!-- Bottom Decoupling Caps Row -->
        <g fill="#a16207" stroke="#d4d4d8" stroke-width="0.45">
          <rect x="17" y="132" width="7" height="4" rx="0.5"/>
          <rect x="29" y="132" width="7" height="4" rx="0.5"/>
          <rect x="41" y="132" width="7" height="4" rx="0.5"/>
          <rect x="74" y="132" width="7" height="4" rx="0.5"/>
          <rect x="86" y="132" width="7" height="4" rx="0.5"/>
        </g>

        <!-- Bottom Authentic 2×4 Pin Header Array -->
        <rect x="12" y="142" width="96" height="50" rx="3" fill="#0d4a24" opacity="0.55" stroke="#86efac" stroke-width="0.6" stroke-opacity="0.45"/>

        ${upperPins
          .map(
            (p) => `
          <text class="mono" x="${p.x}" y="${p.y - 7.5}" text-anchor="middle" font-size="5.8" font-weight="700" fill="#f8fafc">${p.name}</text>
          <circle cx="${p.x}" cy="${p.y}" r="5.1" fill="#d4d4d8" stroke="${ringColor(p.name)}" stroke-width="1.3"/>
          <circle cx="${p.x}" cy="${p.y}" r="2.3" fill="#18181b"/>`,
          )
          .join('')}

        ${lowerPins
          .map(
            (p) => `
          <circle cx="${p.x}" cy="${p.y}" r="5.1" fill="#d4d4d8" stroke="${ringColor(p.name)}" stroke-width="1.3"/>
          <circle cx="${p.x}" cy="${p.y}" r="2.3" fill="#18181b"/>
          <text class="mono" x="${p.x}" y="${p.y + 11.5}" text-anchor="middle" font-size="5.8" font-weight="700" fill="#f8fafc">${p.name}</text>`,
          )
          .join('')}
      </svg>
    `;
  }

  private _updateVisuals(): void {
    const shadow = this.shadowRoot;
    if (!shadow) return;
    const pwrLed = shadow.getElementById('pwr-led');
    if (pwrLed) {
      pwrLed.setAttribute('fill', this._powered ? '#ef4444' : '#7f1d1d');
      pwrLed.setAttribute('filter', this._powered ? 'drop-shadow(0 0 4px #ef4444)' : '');
    }
    const usrVal = this._onboardLeds.led ?? this._onboardLeds.usr;
    const usrColor = ledVisualColor(usrVal, '#38bdf8');
    const usrLed = shadow.getElementById('usr-led');
    if (usrLed) {
      usrLed.setAttribute('fill', usrColor ?? '#1e3a8a');
      usrLed.setAttribute('filter', usrColor ? `drop-shadow(0 0 6px ${usrColor})` : '');
    }
  }
}

export function registerYYBoardElements(): void {
  if (typeof customElements === 'undefined') return;
  if (!customElements.get('yy-esp32-c3-tft-devkit')) {
    customElements.define('yy-esp32-c3-tft-devkit', YYEsp32C3TftDevkitElement);
  }
  if (!customElements.get('yy-spark-c3')) {
    customElements.define('yy-spark-c3', YYSparkC3Element);
  }
}
