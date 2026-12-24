/**
 * Bespoke Velxio Web Components for YYStudio's 2 official ESP32-C3 development boards:
 *   1. <yy-esp32-c3-tft-devkit> (C003 V3 Schematic)
 *   2. <yy-spark-c3>            (ESP01-C3 2x4 Mini Stamp Board)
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
// Footprint: 168 × 286 px
export const C003_SIZE = { w: 168, h: 286 };

export const C003_PIN_INFO: BoardPinInfo[] = [
  // Left 8-pin header (top → bottom)
  { name: 'GPIO0', x: 14, y: 46, signals: [] },
  { name: 'GPIO1', x: 14, y: 64, signals: [] },
  { name: 'GPIO2', x: 14, y: 82, signals: [] },
  { name: 'GPIO3', x: 14, y: 100, signals: [] },
  { name: 'GPIO4', x: 14, y: 118, signals: [] },
  { name: 'GPIO5', x: 14, y: 136, signals: [] },
  { name: '3V3', x: 14, y: 154, signals: [{ type: 'power', signal: 'VCC' }] },
  { name: 'GND', x: 14, y: 172, signals: [{ type: 'power', signal: 'GND' }] },

  // Right 8-pin header (top → bottom)
  { name: 'GPIO21', x: 154, y: 46, signals: [{ type: 'uart', signal: 'TX' }] },
  { name: 'GPIO20', x: 154, y: 64, signals: [{ type: 'uart', signal: 'RX' }] },
  { name: 'GPIO6', x: 154, y: 82, signals: [] },
  { name: 'GPIO7', x: 154, y: 100, signals: [] },
  { name: 'GPIO8', x: 154, y: 118, signals: [{ type: 'i2c', signal: 'SDA' }] },
  { name: 'GPIO10', x: 154, y: 136, signals: [{ type: 'i2c', signal: 'SCL' }] },
  { name: 'GPIO18', x: 154, y: 154, signals: [] },
  { name: 'GPIO19', x: 154, y: 172, signals: [] },

  // Left FPC2 0.5mm-6P Sensor Socket (3.3V VDD33)
  { name: 'FPC_3V3', x: 20, y: 204, signals: [{ type: 'power', signal: 'VCC' }] },
  { name: 'FPC_INT', x: 20, y: 215, signals: [] },
  { name: 'FPC_SCL', x: 20, y: 226, signals: [{ type: 'i2c', signal: 'SCL' }] },
  { name: 'FPC_SDA', x: 20, y: 237, signals: [{ type: 'i2c', signal: 'SDA' }] },
  { name: 'FPC_GND', x: 20, y: 248, signals: [{ type: 'power', signal: 'GND' }] },

  // Bottom CON1 Grove HY2.0-4P Socket (VBUS 5V!)
  { name: 'GROVE_GND', x: 60, y: 274, signals: [{ type: 'power', signal: 'GND' }] },
  { name: 'GROVE_5V', x: 76, y: 274, signals: [{ type: 'power', signal: 'VCC' }] },
  { name: 'GROVE_SDA', x: 92, y: 274, signals: [{ type: 'i2c', signal: 'SDA' }] },
  { name: 'GROVE_SCL', x: 108, y: 274, signals: [{ type: 'i2c', signal: 'SCL' }] },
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

    const padColor = (name: string) => {
      if (name.includes('3V3')) return '#ef4444';
      if (name.includes('5V')) return '#f97316';
      if (name.includes('GND')) return '#94a3b8';
      if (name.includes('SDA') || name === 'GPIO8') return '#eab308';
      if (name.includes('SCL') || name === 'GPIO10') return '#38bdf8';
      if (name.includes('INT') || name === 'GPIO7') return '#a855f7';
      return '#e2c16b';
    };

    shadow.innerHTML = `
      <style>
        :host { display: inline-block; line-height: 0; user-select: none; }
        svg { display: block; overflow: visible; }
        .silk { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; fill: #cbd5e1; pointer-events: none; }
        .pin-txt { font: 600 6.5px ui-monospace, SFMono-Regular, monospace; fill: #e2e8f0; pointer-events: none; }
        .btn-hit { cursor: pointer; }
        .btn-hit:hover rect { stroke: #38bdf8; }
      </style>
      <svg width="${C003_SIZE.w}" height="${C003_SIZE.h}" viewBox="0 0 ${C003_SIZE.w} ${C003_SIZE.h}">
        <defs>
          <linearGradient id="c003-pcb" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#171d29"/>
            <stop offset="100%" stop-color="#0b0f17"/>
          </linearGradient>
          <linearGradient id="c003-rf" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#cbd5e1"/>
            <stop offset="100%" stop-color="#94a3b8"/>
          </linearGradient>
        </defs>

        <!-- Main C003 PCB outline -->
        <rect x="4" y="4" width="160" height="278" rx="10" fill="url(#c003-pcb)" stroke="#334155" stroke-width="1.6"/>
        <!-- Mounting holes -->
        <circle cx="15" cy="15" r="4" fill="#090d14" stroke="#d4af37" stroke-width="1.3"/>
        <circle cx="153" cy="15" r="4" fill="#090d14" stroke="#d4af37" stroke-width="1.3"/>
        <circle cx="15" cy="268" r="4" fill="#090d14" stroke="#d4af37" stroke-width="1.3"/>
        <circle cx="153" cy="268" r="4" fill="#090d14" stroke="#d4af37" stroke-width="1.3"/>

        <!-- ESP32-C3-MINI-1 RF Shield -->
        <rect x="46" y="16" width="76" height="68" rx="4" fill="url(#c003-rf)" stroke="#64748b" stroke-width="1"/>
        <rect x="52" y="20" width="64" height="14" rx="2" fill="#1e293b"/>
        <path d="M58 27 H72 V23 H80 V31 H88 V23 H96 V31 H110" fill="none" stroke="#eab308" stroke-width="1.4"/>
        <text x="84" y="51" text-anchor="middle" font-family="ui-monospace, monospace" font-size="8" font-weight="700" fill="#0f172a">ESP32-C3</text>
        <text x="84" y="62" text-anchor="middle" font-family="ui-monospace, monospace" font-size="6.5" fill="#334155">RISC-V · 4MB</text>
        <text x="84" y="74" text-anchor="middle" font-family="ui-monospace, monospace" font-size="6" font-weight="700" fill="#0f172a">YYStudio C003</text>

        <!-- TFT Backlight status screen badge (GPIO5) -->
        <rect x="46" y="94" width="76" height="58" rx="5" fill="#0c121e" stroke="#334155" stroke-width="1.2"/>
        <rect id="tft-glow" x="50" y="98" width="68" height="50" rx="3" fill="#0f172a"/>
        <text x="84" y="118" text-anchor="middle" class="silk" font-size="7.5" font-weight="700">TFT DEVKIT</text>
        <text x="84" y="130" text-anchor="middle" class="silk" font-size="6" fill="#64748b">BLK: GPIO5</text>
        <text x="84" y="141" text-anchor="middle" class="silk" font-size="6" fill="#38bdf8">SDA8 · SCL10</text>

        <!-- Status LEDs: PWR + BLK(GPIO5) -->
        <circle id="pwr-led" cx="58" cy="166" r="3.2" fill="#3f1d1d" stroke="#1e293b" stroke-width="0.8"/>
        <text x="65" y="168.5" class="silk" font-size="6">PWR</text>
        <circle id="blk-led" cx="102" cy="166" r="3.2" fill="#1e293b" stroke="#334155" stroke-width="0.8"/>
        <text x="109" y="168.5" class="silk" font-size="6">BLK</text>

        <!-- Interactive RST & BOOT buttons -->
        <g id="btn-rst" class="btn-hit">
          <rect x="46" y="180" width="32" height="17" rx="3" fill="#1e293b" stroke="#475569" stroke-width="1"/>
          <circle cx="54" cy="188.5" r="3" fill="#e2e8f0"/>
          <text x="68" y="191" text-anchor="middle" class="silk" font-size="6.5" font-weight="700">RST</text>
        </g>
        <g id="btn-boot" class="btn-hit">
          <rect x="90" y="180" width="32" height="17" rx="3" fill="#1e293b" stroke="#475569" stroke-width="1"/>
          <circle cx="98" cy="188.5" r="3" fill="#e2e8f0"/>
          <text x="112" y="191" text-anchor="middle" class="silk" font-size="6.5" font-weight="700">BOOT</text>
        </g>

        <!-- CH343P USB-UART IC + USB-C port -->
        <rect x="66" y="206" width="36" height="22" rx="3" fill="#0f172a" stroke="#475569" stroke-width="1"/>
        <text x="84" y="219.5" text-anchor="middle" class="silk" font-size="6.5">CH343P</text>
        <rect x="64" y="234" width="40" height="22" rx="4" fill="#94a3b8" stroke="#475569" stroke-width="1.2"/>
        <text x="84" y="248" text-anchor="middle" font-family="ui-monospace, monospace" font-size="6.5" font-weight="700" fill="#0f172a">USB-C</text>

        <!-- FPC2 6P 3.3V sensor connector box -->
        <rect x="9" y="198" width="22" height="56" rx="2" fill="#1e293b" stroke="#f59e0b" stroke-width="1"/>
        <text x="34" y="229" class="silk" font-size="5.8" fill="#f59e0b">FPC2</text>
        <text x="34" y="237" class="silk" font-size="5.2" fill="#94a3b8">3.3V</text>

        <!-- CON1 Grove 4P 5V connector box -->
        <rect x="52" y="264" width="64" height="17" rx="3" fill="#f8fafc" stroke="#94a3b8" stroke-width="1"/>
        <text x="84" y="262" text-anchor="middle" class="silk" font-size="5.8" fill="#fb923c">CON1 GROVE · 5V</text>

        <!-- Left 8P Header -->
        ${leftPins
          .map(
            (p) => `
          <circle cx="${p.x}" cy="${p.y}" r="4.2" fill="#0b0f17" stroke="${padColor(p.name)}" stroke-width="1.7"/>
          <text class="pin-txt" x="${p.x + 8}" y="${p.y + 2.3}" text-anchor="start">${p.name.replace('GPIO', 'IO')}</text>`,
          )
          .join('')}

        <!-- Right 8P Header -->
        ${rightPins
          .map(
            (p) => `
          <circle cx="${p.x}" cy="${p.y}" r="4.2" fill="#0b0f17" stroke="${padColor(p.name)}" stroke-width="1.7"/>
          <text class="pin-txt" x="${p.x - 8}" y="${p.y + 2.3}" text-anchor="end">${p.name.replace('GPIO', 'IO')}</text>`,
          )
          .join('')}

        <!-- FPC2 pins -->
        ${fpcPins
          .map(
            (p) => `<circle cx="${p.x}" cy="${p.y}" r="2.7" fill="${padColor(p.name)}" stroke="#090d14" stroke-width="0.7"/>`,
          )
          .join('')}

        <!-- Grove CON1 pins -->
        ${grovePins
          .map(
            (p) => `<circle cx="${p.x}" cy="${p.y}" r="3.2" fill="${padColor(p.name)}" stroke="#0f172a" stroke-width="0.9"/>`,
          )
          .join('')}
      </svg>
    `;

    shadow.getElementById('btn-rst')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.dispatchEvent(new CustomEvent('yy-reset-click', { bubbles: true, composed: true }));
    });
    const boot = shadow.getElementById('btn-boot');
    boot?.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      this.dispatchEvent(new CustomEvent('yy-boot-change', { detail: { pressed: true }, bubbles: true, composed: true }));
    });
    boot?.addEventListener('pointerup', (e) => {
      e.stopPropagation();
      this.dispatchEvent(new CustomEvent('yy-boot-change', { detail: { pressed: false }, bubbles: true, composed: true }));
    });
  }

  private _updateVisuals(): void {
    const shadow = this.shadowRoot;
    if (!shadow) return;
    const pwrLed = shadow.getElementById('pwr-led');
    if (pwrLed) {
      pwrLed.setAttribute('fill', this._powered ? '#ef4444' : '#3f1d1d');
      pwrLed.setAttribute('filter', this._powered ? 'drop-shadow(0 0 4px #ef4444)' : '');
    }
    const blkVal = this._onboardLeds.backlight ?? this._onboardLeds.led;
    const blkColor = ledVisualColor(blkVal, '#38bdf8');
    const blkLed = shadow.getElementById('blk-led');
    const tftGlow = shadow.getElementById('tft-glow');
    if (blkLed) {
      blkLed.setAttribute('fill', blkColor ?? '#1e293b');
      blkLed.setAttribute('filter', blkColor ? `drop-shadow(0 0 5px ${blkColor})` : '');
    }
    if (tftGlow) {
      tftGlow.setAttribute('fill', blkColor ? '#0c2a3e' : '#0f172a');
    }
  }
}

// ── 2. Spark-C3 (YYStudio ESP01-C3 2x4 Mini Stamp Board) ─────────────────────
// Footprint: 132 × 184 px
export const SPARK_C3_SIZE = { w: 132, h: 184 };

export const SPARK_C3_PIN_INFO: BoardPinInfo[] = [
  // Left column of 2×4 header
  { name: 'RXD', x: 14, y: 74, signals: [{ type: 'uart', signal: 'RX' }] },
  { name: 'IO9', x: 14, y: 98, signals: [] },
  { name: '3V3', x: 14, y: 122, signals: [{ type: 'power', signal: 'VCC' }] },
  { name: 'RST', x: 14, y: 146, signals: [] },

  // Right column of 2×4 header
  { name: 'GND', x: 118, y: 74, signals: [{ type: 'power', signal: 'GND' }] },
  { name: 'IO2', x: 118, y: 98, signals: [{ type: 'i2c', signal: 'SCL' }] },
  { name: 'IO8', x: 118, y: 122, signals: [{ type: 'i2c', signal: 'SDA' }] },
  { name: 'TXD', x: 118, y: 146, signals: [{ type: 'uart', signal: 'TX' }] },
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
    const leftPins = SPARK_C3_PIN_INFO.slice(0, 4);
    const rightPins = SPARK_C3_PIN_INFO.slice(4, 8);

    const padColor = (name: string) => {
      if (name === '3V3') return '#ef4444';
      if (name === 'GND') return '#94a3b8';
      if (name === 'IO8') return '#eab308';
      if (name === 'IO2') return '#38bdf8';
      if (name === 'IO9') return '#22c55e';
      if (name === 'TXD') return '#60a5fa';
      if (name === 'RXD') return '#34d399';
      return '#cbd5e1';
    };

    shadow.innerHTML = `
      <style>
        :host { display: inline-block; line-height: 0; user-select: none; }
        svg { display: block; overflow: visible; }
        .silk { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; fill: #cbd5e1; pointer-events: none; }
        .pin-txt { font: 700 7.5px ui-monospace, SFMono-Regular, monospace; fill: #f1f5f9; pointer-events: none; }
      </style>
      <svg width="${SPARK_C3_SIZE.w}" height="${SPARK_C3_SIZE.h}" viewBox="0 0 ${SPARK_C3_SIZE.w} ${SPARK_C3_SIZE.h}">
        <defs>
          <linearGradient id="spark-pcb" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#1e293b"/>
            <stop offset="100%" stop-color="#0f172a"/>
          </linearGradient>
        </defs>
        <rect x="4" y="4" width="124" height="176" rx="8" fill="url(#spark-pcb)" stroke="#38bdf8" stroke-width="1.5"/>

        <!-- PCB Meander Antenna + IPEX -->
        <rect x="14" y="10" width="104" height="24" rx="3" fill="#0b1120" stroke="#334155" stroke-width="0.9"/>
        <path d="M22 26 V16 H32 V26 H42 V16 H52 V26 H62 V16 H72 V26 H82" fill="none" stroke="#eab308" stroke-width="1.8"/>
        <circle cx="102" cy="22" r="5" fill="#cbd5e1" stroke="#64748b" stroke-width="1.2"/>
        <circle cx="102" cy="22" r="2" fill="#eab308"/>

        <!-- ESP32-C3 QFN Chip -->
        <rect x="42" y="42" width="48" height="44" rx="4" fill="#090d14" stroke="#475569" stroke-width="1.2"/>
        <text x="66" y="61" text-anchor="middle" class="silk" font-size="7.5" font-weight="700" fill="#f8fafc">ESP32-C3</text>
        <text x="66" y="72" text-anchor="middle" class="silk" font-size="6" fill="#38bdf8">Spark-C3</text>
        <text x="66" y="81" text-anchor="middle" class="silk" font-size="5.5" fill="#94a3b8">ESP01-C3</text>

        <!-- Onboard Red PWR LED & Blue USR LED (GPIO18) -->
        <circle id="pwr-led" cx="48" cy="100" r="3.6" fill="#3f1d1d" stroke="#1e293b" stroke-width="0.9"/>
        <text x="48" y="111" text-anchor="middle" class="silk" font-size="5.5">PWR</text>
        <circle id="usr-led" cx="84" cy="100" r="3.6" fill="#172554" stroke="#1e293b" stroke-width="0.9"/>
        <text x="84" y="111" text-anchor="middle" class="silk" font-size="5.5">IO18</text>

        <!-- Bottom 2x4 Pin Header Silkscreen -->
        <rect x="44" y="126" width="44" height="44" rx="4" fill="#0b1120" stroke="#334155" stroke-width="1"/>
        <text x="66" y="145" text-anchor="middle" class="silk" font-size="6.5" font-weight="700">2×4 DOCK</text>
        <text x="66" y="156" text-anchor="middle" class="silk" font-size="5.5" fill="#94a3b8">2.54mm</text>
        <text x="66" y="165" text-anchor="middle" class="silk" font-size="5.5" fill="#eab308">YYStudio</text>

        ${leftPins
          .map(
            (p) => `
          <circle cx="${p.x}" cy="${p.y}" r="4.8" fill="#0b0f17" stroke="${padColor(p.name)}" stroke-width="1.9"/>
          <text class="pin-txt" x="${p.x + 8}" y="${p.y + 2.5}" text-anchor="start">${p.name}</text>`,
          )
          .join('')}

        ${rightPins
          .map(
            (p) => `
          <circle cx="${p.x}" cy="${p.y}" r="4.8" fill="#0b0f17" stroke="${padColor(p.name)}" stroke-width="1.9"/>
          <text class="pin-txt" x="${p.x - 8}" y="${p.y + 2.5}" text-anchor="end">${p.name}</text>`,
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
      pwrLed.setAttribute('fill', this._powered ? '#ef4444' : '#3f1d1d');
      pwrLed.setAttribute('filter', this._powered ? 'drop-shadow(0 0 4px #ef4444)' : '');
    }
    const usrVal = this._onboardLeds.led ?? this._onboardLeds.usr;
    const usrColor = ledVisualColor(usrVal, '#38bdf8');
    const usrLed = shadow.getElementById('usr-led');
    if (usrLed) {
      usrLed.setAttribute('fill', usrColor ?? '#172554');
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
