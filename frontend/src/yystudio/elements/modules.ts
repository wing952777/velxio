/**
 * Bespoke Velxio Web Components for all 9 YYStudio sensor & companion modules.
 *
 * Every element declares `pinInfo` so Velxio's SimulatorCanvas, PinOverlay,
 * WireLayer, and PinTrace snap wires directly to real physical pads.
 */

import svm41FrontImg from '../assets/svm41-front.webp';

interface PadDef {
  name: string;
  x: number;
  y: number;
  signals: Array<{ type: string; signal?: string }>;
}

const padStroke = (name: string): string => {
  if (name.startsWith('VCC') || name === '3V3') return '#ef4444';
  if (name === '5V') return '#f97316';
  if (name.startsWith('GND')) return '#94a3b8';
  if (name.startsWith('SDA')) return '#eab308';
  if (name.startsWith('SCL')) return '#38bdf8';
  if (name.startsWith('INT') || name === 'CTRL') return '#a855f7';
  if (name === 'TX') return '#60a5fa';
  if (name === 'RX') return '#34d399';
  return '#cbd5e1';
};

// Shared pad layout for YYStudio dual-Grove + bottom-Pmod integrated modules (156 × 96 px)
function groveModulePins(includeInts: boolean): PadDef[] {
  const pins: PadDef[] = [
    // Left Grove 4P
    { name: 'GND', x: 10, y: 24, signals: [{ type: 'power', signal: 'GND' }] },
    { name: 'VCC', x: 10, y: 38, signals: [{ type: 'power', signal: 'VCC' }] },
    { name: 'SDA', x: 10, y: 52, signals: [{ type: 'i2c', signal: 'SDA' }] },
    { name: 'SCL', x: 10, y: 66, signals: [{ type: 'i2c', signal: 'SCL' }] },
    // Right Grove 4P (daisy-chain pass-through)
    { name: 'SCL_R', x: 146, y: 24, signals: [{ type: 'i2c', signal: 'SCL' }] },
    { name: 'SDA_R', x: 146, y: 38, signals: [{ type: 'i2c', signal: 'SDA' }] },
    { name: 'VCC_R', x: 146, y: 52, signals: [{ type: 'power', signal: 'VCC' }] },
    { name: 'GND_R', x: 146, y: 66, signals: [{ type: 'power', signal: 'GND' }] },
    // Bottom Pmod header
    { name: 'SCL_P', x: 64, y: 88, signals: [{ type: 'i2c', signal: 'SCL' }] },
    { name: 'SDA_P', x: 82, y: 88, signals: [{ type: 'i2c', signal: 'SDA' }] },
    { name: 'GND_P', x: 100, y: 88, signals: [{ type: 'power', signal: 'GND' }] },
    { name: 'VCC_P', x: 118, y: 88, signals: [{ type: 'power', signal: 'VCC' }] },
  ];
  if (includeInts) {
    pins.push(
      { name: 'INT1', x: 28, y: 88, signals: [] },
      { name: 'INT2', x: 46, y: 88, signals: [] },
    );
  }
  return pins;
}

const BaseHTMLElement =
  typeof HTMLElement !== 'undefined'
    ? HTMLElement
    : (class {} as unknown as typeof HTMLElement);

class YYModuleBaseElement extends BaseHTMLElement {
  protected _readout = '';
  protected _badge = '';

  set liveReadout(text: string) {
    this._readout = text;
    const el = this.shadowRoot?.getElementById('live-readout');
    if (el) el.textContent = text;
  }
  get liveReadout(): string {
    return this._readout;
  }

  set liveBadge(text: string) {
    this._badge = text;
    const el = this.shadowRoot?.getElementById('live-badge');
    if (el) el.textContent = text;
  }
  get liveBadge(): string {
    return this._badge;
  }
}

// ── 1. IMU Module (BMI270 + BMM150) ──────────────────────────────────────────
class YYImuModuleElement extends YYModuleBaseElement {
  readonly pinInfo = groveModulePins(true);

  constructor() {
    super();
    this.attachShadow({ mode: 'open' }).innerHTML = `
      <style>
        :host { display: inline-block; line-height: 0; user-select: none; }
        svg { display: block; overflow: visible; }
        text { font-family: ui-monospace, SFMono-Regular, monospace; pointer-events: none; }
      </style>
      <svg width="156" height="96" viewBox="0 0 156 96">
        <rect x="2" y="2" width="152" height="92" rx="8" fill="#0f172a" stroke="#38bdf8" stroke-width="1.5"/>
        <rect x="4" y="16" width="14" height="58" rx="2" fill="#e2e8f0" opacity="0.18"/>
        <rect x="138" y="16" width="14" height="58" rx="2" fill="#e2e8f0" opacity="0.18"/>
        <rect x="44" y="18" width="68" height="36" rx="4" fill="#1e293b" stroke="#475569" stroke-width="1"/>
        <text x="78" y="32" text-anchor="middle" font-size="9" font-weight="700" fill="#f8fafc">IMU Module</text>
        <text x="78" y="43" text-anchor="middle" font-size="6.5" fill="#38bdf8">BMI270+BMM150</text>
        <text id="live-badge" x="78" y="51" text-anchor="middle" font-size="5.8" fill="#94a3b8">I2C 0x68 · AUX 0x10</text>
        <text id="live-readout" x="78" y="68" text-anchor="middle" font-size="6.8" fill="#e2e8f0">0.02, -0.01, 1.00 g</text>
        ${this.pinInfo
          .map(
            (p) => `
          <circle cx="${p.x}" cy="${p.y}" r="3.6" fill="#090d14" stroke="${padStroke(p.name)}" stroke-width="1.6"/>
          <text x="${p.x < 20 ? p.x + 6 : p.x > 130 ? p.x - 6 : p.x}" y="${p.y > 80 ? p.y - 6 : p.y + 2.2}" text-anchor="${p.x < 20 ? 'start' : p.x > 130 ? 'end' : 'middle'}" font-size="5.4" fill="#cbd5e1">${p.name.replace(/_[RP]$/, '')}</text>`,
          )
          .join('')}
      </svg>`;
  }
}

// ── 2. BME690 Module ─────────────────────────────────────────────────────────
class YYBme690ModuleElement extends YYModuleBaseElement {
  readonly pinInfo = groveModulePins(false);
  private _address = '0x76';

  get address(): string {
    return this._address;
  }
  set address(v: string) {
    this._address = v === '0x77' ? '0x77' : '0x76';
    this.liveBadge = `I2C ${this._address} · 3.3-5V`;
  }

  constructor() {
    super();
    this.attachShadow({ mode: 'open' }).innerHTML = `
      <style>
        :host { display: inline-block; line-height: 0; user-select: none; }
        svg { display: block; overflow: visible; }
        text { font-family: ui-monospace, SFMono-Regular, monospace; pointer-events: none; }
      </style>
      <svg width="156" height="96" viewBox="0 0 156 96">
        <rect x="2" y="2" width="152" height="92" rx="8" fill="#0f172a" stroke="#22c55e" stroke-width="1.5"/>
        <rect x="4" y="16" width="14" height="58" rx="2" fill="#e2e8f0" opacity="0.18"/>
        <rect x="138" y="16" width="14" height="58" rx="2" fill="#e2e8f0" opacity="0.18"/>
        <!-- Metallic BME690 lid -->
        <rect x="65" y="12" width="26" height="22" rx="3" fill="#cbd5e1" stroke="#64748b" stroke-width="1"/>
        <circle cx="84" cy="18" r="2.2" fill="#0f172a"/>
        <text x="78" y="45" text-anchor="middle" font-size="8.5" font-weight="700" fill="#f8fafc">BME690 Module</text>
        <text id="live-badge" x="78" y="55" text-anchor="middle" font-size="6.2" fill="#4ade80">I2C 0x76 · 3.3-5V</text>
        <text id="live-readout" x="78" y="68" text-anchor="middle" font-size="6.5" fill="#e2e8f0">24.5°C · 48% · 1013hPa</text>
        ${this.pinInfo
          .map(
            (p) => `
          <circle cx="${p.x}" cy="${p.y}" r="3.6" fill="#090d14" stroke="${padStroke(p.name)}" stroke-width="1.6"/>
          <text x="${p.x < 20 ? p.x + 6 : p.x > 130 ? p.x - 6 : p.x}" y="${p.y > 80 ? p.y - 6 : p.y + 2.2}" text-anchor="${p.x < 20 ? 'start' : p.x > 130 ? 'end' : 'middle'}" font-size="5.4" fill="#cbd5e1">${p.name.replace(/_[RP]$/, '')}</text>`,
          )
          .join('')}
      </svg>`;
  }
}

// ── 3. SVM41 Module ──────────────────────────────────────────────────────────
class YYSvm41ModuleElement extends YYModuleBaseElement {
  readonly pinInfo = groveModulePins(false);
  private _protocol = 'i2c';

  get protocol(): string {
    return this._protocol;
  }
  set protocol(v: string) {
    this._protocol = v === 'uart' ? 'uart' : 'i2c';
    this.liveBadge = this._protocol === 'uart' ? 'SW1: UART 115200' : 'SW1: I2C 0x6A · 3V3';
  }

  constructor() {
    super();
    this.attachShadow({ mode: 'open' }).innerHTML = `
      <style>
        :host { display: inline-block; line-height: 0; user-select: none; }
        svg { display: block; overflow: visible; }
        text { font-family: ui-monospace, SFMono-Regular, monospace; pointer-events: none; }
      </style>
      <svg width="156" height="96" viewBox="0 0 156 96">
        <rect x="2" y="2" width="152" height="92" rx="8" fill="#111827" stroke="#f59e0b" stroke-width="1.5"/>
        <image href="${svm41FrontImg}" x="36" y="6" width="84" height="50" preserveAspectRatio="xMidYMid meet" opacity="0.92"/>
        <text id="live-badge" x="78" y="61" text-anchor="middle" font-size="6.2" font-weight="700" fill="#fbbf24">SW1: I2C 0x6A · 3V3</text>
        <text id="live-readout" x="78" y="72" text-anchor="middle" font-size="6.4" fill="#f8fafc">VOC 115 · NOx 12</text>
        ${this.pinInfo
          .map(
            (p) => `
          <circle cx="${p.x}" cy="${p.y}" r="3.6" fill="#090d14" stroke="${padStroke(p.name)}" stroke-width="1.6"/>
          <text x="${p.x < 20 ? p.x + 6 : p.x > 130 ? p.x - 6 : p.x}" y="${p.y > 80 ? p.y - 6 : p.y + 2.2}" text-anchor="${p.x < 20 ? 'start' : p.x > 130 ? 'end' : 'middle'}" font-size="5.4" fill="#cbd5e1">${p.name.replace(/_[RP]$/, '')}</text>`,
          )
          .join('')}
      </svg>`;
  }
}

// ── 4/5/6. FPC Flexible Sensor Probes (SHT30 / SHT40 / OPT3001) ──────────────
function makeFpcPins(hasInt: boolean): PadDef[] {
  const base: PadDef[] = [
    { name: 'GND', x: 24, y: 62, signals: [{ type: 'power', signal: 'GND' }] },
    { name: 'SDA', x: 50, y: 62, signals: [{ type: 'i2c', signal: 'SDA' }] },
    { name: 'SCL', x: 76, y: 62, signals: [{ type: 'i2c', signal: 'SCL' }] },
  ];
  if (hasInt) {
    base.push({ name: 'INT', x: 102, y: 62, signals: [] });
  }
  base.push({ name: 'VCC', x: 126, y: 62, signals: [{ type: 'power', signal: 'VCC' }] });
  return base;
}

function fpcTemplate(title: string, subtitle: string, defaultReadout: string, accent: string, pins: PadDef[]): string {
  return `
    <style>
      :host { display: inline-block; line-height: 0; user-select: none; }
      svg { display: block; overflow: visible; }
      text { font-family: ui-monospace, SFMono-Regular, monospace; pointer-events: none; }
    </style>
    <svg width="148" height="72" viewBox="0 0 148 72">
      <defs>
        <linearGradient id="fpc-poly" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stop-color="#9a3412"/>
          <stop offset="100%" stop-color="#c2410c"/>
        </linearGradient>
      </defs>
      <!-- Flexible polyimide FPC body -->
      <rect x="3" y="4" width="142" height="64" rx="9" fill="url(#fpc-poly)" stroke="${accent}" stroke-width="1.6"/>
      <!-- Gold 6P FPC fingers on left edge -->
      <rect x="6" y="14" width="8" height="32" rx="1.5" fill="#facc15" opacity="0.85"/>
      <!-- Sensor IC package -->
      <rect x="22" y="12" width="114" height="34" rx="5" fill="#1c1917" opacity="0.85" stroke="#fb923c" stroke-width="0.8"/>
      <text x="79" y="24" text-anchor="middle" font-size="8.5" font-weight="700" fill="#fff7ed">${title}</text>
      <text x="79" y="34" text-anchor="middle" font-size="5.8" fill="${accent}">${subtitle}</text>
      <text id="live-readout" x="79" y="43" text-anchor="middle" font-size="6.4" fill="#fef3c7">${defaultReadout}</text>
      ${pins
        .map(
          (p) => `
        <circle cx="${p.x}" cy="${p.y}" r="3.8" fill="#0c0a09" stroke="${padStroke(p.name)}" stroke-width="1.7"/>
        <text x="${p.x}" y="${p.y - 6}" text-anchor="middle" font-size="5.6" font-weight="700" fill="#ffedd5">${p.name}</text>`,
        )
        .join('')}
    </svg>`;
}

class YYFpcSht30Element extends YYModuleBaseElement {
  readonly pinInfo = makeFpcPins(false);
  constructor() {
    super();
    this.attachShadow({ mode: 'open' }).innerHTML = fpcTemplate(
      'FPC-SHT30',
      'I2C 0x44 · 2.15-5.5V',
      '25.2°C · 52.5%RH',
      '#fdba74',
      this.pinInfo,
    );
  }
}

class YYFpcSht40Element extends YYModuleBaseElement {
  readonly pinInfo = makeFpcPins(false);
  constructor() {
    super();
    this.attachShadow({ mode: 'open' }).innerHTML = fpcTemplate(
      'FPC-SHT40',
      'I2C 0x44 · 3.3V MAX',
      '24.8°C · 49.0%RH',
      '#fed7aa',
      this.pinInfo,
    );
  }
}

class YYFpcOpt3001Element extends YYModuleBaseElement {
  readonly pinInfo = makeFpcPins(true);
  constructor() {
    super();
    this.attachShadow({ mode: 'open' }).innerHTML = fpcTemplate(
      'FPC-OPT3001',
      'I2C 0x44 + INT · 3.3V MAX',
      '320 lx',
      '#fde047',
      this.pinInfo,
    );
  }
}

// ── 7. USB Power Relay Module (ESPC3 Relay V01) ──────────────────────────────
class YYUsbPowerModuleElement extends BaseHTMLElement {
  readonly pinInfo: PadDef[] = [
    { name: '3V3', x: 10, y: 20, signals: [{ type: 'power', signal: 'VCC' }] },
    { name: 'GND', x: 10, y: 38, signals: [{ type: 'power', signal: 'GND' }] },
    { name: 'CTRL', x: 10, y: 56, signals: [] },
    { name: 'RST', x: 10, y: 74, signals: [] },
  ];

  private _relayOn = false;
  get relayOn(): boolean {
    return this._relayOn;
  }
  set relayOn(v: boolean) {
    this._relayOn = Boolean(v);
    this._syncVisual();
  }

  constructor() {
    super();
    const shadow = this.attachShadow({ mode: 'open' });
    shadow.innerHTML = `
      <style>
        :host { display: inline-block; line-height: 0; user-select: none; }
        svg { display: block; overflow: visible; }
        text { font-family: ui-monospace, SFMono-Regular, monospace; pointer-events: none; }
        .rst-btn { cursor: pointer; }
        .rst-btn:hover rect { stroke: #38bdf8; }
      </style>
      <svg width="152" height="92" viewBox="0 0 152 92">
        <rect x="2" y="2" width="148" height="88" rx="8" fill="#0f1f17" stroke="#22c55e" stroke-width="1.5"/>
        <!-- Songle 5V Blue Relay cube -->
        <rect x="44" y="10" width="54" height="36" rx="4" fill="#1d4ed8" stroke="#60a5fa" stroke-width="1"/>
        <text x="71" y="25" text-anchor="middle" font-size="7" font-weight="700" fill="#eff6ff">5V RELAY</text>
        <text id="relay-state-txt" x="71" y="38" text-anchor="middle" font-size="7" font-weight="700" fill="#93c5fd">OFF</text>

        <!-- USB-A Output Port -->
        <rect x="106" y="14" width="38" height="30" rx="3" fill="#cbd5e1" stroke="#475569" stroke-width="1.2"/>
        <text x="125" y="32" text-anchor="middle" font-size="6.8" font-weight="700" fill="#0f172a">USB-A</text>

        <!-- Live Green OUTPUT LED -->
        <circle id="out-led" cx="56" cy="64" r="5" fill="#14532d" stroke="#1e293b" stroke-width="1"/>
        <text x="66" y="67" font-size="6.8" font-weight="700" fill="#cbd5e1">OUTPUT</text>
        <text x="44" y="81" font-size="5.6" fill="#86efac">PC817 · CTRL LOW = ON</text>

        <!-- Tactile RESET button -->
        <g id="btn-rst" class="rst-btn">
          <rect x="112" y="54" width="30" height="18" rx="3" fill="#1e293b" stroke="#64748b" stroke-width="1"/>
          <text x="127" y="65.5" text-anchor="middle" font-size="6.2" font-weight="700" fill="#f8fafc">RST</text>
        </g>

        ${this.pinInfo
          .map(
            (p) => `
          <circle cx="${p.x}" cy="${p.y}" r="3.8" fill="#090d14" stroke="${padStroke(p.name)}" stroke-width="1.7"/>
          <text x="${p.x + 7}" y="${p.y + 2.3}" font-size="6" font-weight="700" fill="#e2e8f0">${p.name}</text>`,
          )
          .join('')}
      </svg>`;

    shadow.getElementById('btn-rst')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.dispatchEvent(new CustomEvent('yy-reset-click', { bubbles: true, composed: true }));
    });
  }

  private _syncVisual(): void {
    const led = this.shadowRoot?.getElementById('out-led');
    const txt = this.shadowRoot?.getElementById('relay-state-txt');
    if (led) {
      led.setAttribute('fill', this._relayOn ? '#22c55e' : '#14532d');
      led.setAttribute('filter', this._relayOn ? 'drop-shadow(0 0 6px #22c55e)' : '');
    }
    if (txt) {
      txt.textContent = this._relayOn ? 'ON · 5V' : 'OFF';
      txt.setAttribute('fill', this._relayOn ? '#86efac' : '#93c5fd');
    }
  }
}

// ── 8. CH343P Programmer ─────────────────────────────────────────────────────
class YYCh343pElement extends BaseHTMLElement {
  readonly pinInfo: PadDef[] = [
    { name: 'VCC', x: 10, y: 14, signals: [{ type: 'power', signal: 'VCC' }] },
    { name: 'GND', x: 10, y: 28, signals: [{ type: 'power', signal: 'GND' }] },
    { name: 'TX', x: 10, y: 42, signals: [{ type: 'uart', signal: 'TX' }] },
    { name: 'RX', x: 10, y: 56, signals: [{ type: 'uart', signal: 'RX' }] },
  ];
  private _vio = '3.3V';

  get vio(): string {
    return this._vio;
  }
  set vio(v: string) {
    this._vio = v === '5V' ? '5V' : '3.3V';
    const el = this.shadowRoot?.getElementById('vio-badge');
    if (el) el.textContent = `VIO: ${this._vio}`;
  }

  constructor() {
    super();
    this.attachShadow({ mode: 'open' }).innerHTML = `
      <style>
        :host { display: inline-block; line-height: 0; user-select: none; }
        svg { display: block; overflow: visible; }
        text { font-family: ui-monospace, SFMono-Regular, monospace; pointer-events: none; }
      </style>
      <svg width="132" height="68" viewBox="0 0 132 68">
        <rect x="2" y="2" width="128" height="64" rx="7" fill="#172554" stroke="#60a5fa" stroke-width="1.5"/>
        <rect x="104" y="18" width="24" height="32" rx="3" fill="#cbd5e1" stroke="#475569" stroke-width="1"/>
        <text x="116" y="36" text-anchor="middle" font-size="6.2" font-weight="700" fill="#0f172a">USB</text>
        <text x="66" y="26" text-anchor="middle" font-size="8.5" font-weight="700" fill="#eff6ff">CH343P</text>
        <text id="vio-badge" x="66" y="39" text-anchor="middle" font-size="6.8" fill="#93c5fd">VIO: 3.3V</text>
        <text x="66" y="52" text-anchor="middle" font-size="5.6" fill="#cbd5e1">6Mbps Auto-DL</text>
        ${this.pinInfo
          .map(
            (p) => `
          <circle cx="${p.x}" cy="${p.y}" r="3.6" fill="#090d14" stroke="${padStroke(p.name)}" stroke-width="1.6"/>
          <text x="${p.x + 6}" y="${p.y + 2.2}" font-size="5.8" font-weight="700" fill="#e2e8f0">${p.name}</text>`,
          )
          .join('')}
      </svg>`;
  }
}

// ── 9. Tiny Serial (FT230XQ) ─────────────────────────────────────────────────
class YYTinySerialElement extends BaseHTMLElement {
  readonly pinInfo: PadDef[] = [
    { name: '5V', x: 10, y: 14, signals: [{ type: 'power', signal: 'VCC' }] },
    { name: 'GND', x: 10, y: 28, signals: [{ type: 'power', signal: 'GND' }] },
    { name: 'TX', x: 10, y: 42, signals: [{ type: 'uart', signal: 'TX' }] },
    { name: 'RX', x: 10, y: 56, signals: [{ type: 'uart', signal: 'RX' }] },
  ];

  constructor() {
    super();
    this.attachShadow({ mode: 'open' }).innerHTML = `
      <style>
        :host { display: inline-block; line-height: 0; user-select: none; }
        svg { display: block; overflow: visible; }
        text { font-family: ui-monospace, SFMono-Regular, monospace; pointer-events: none; }
      </style>
      <svg width="132" height="68" viewBox="0 0 132 68">
        <rect x="2" y="2" width="128" height="64" rx="7" fill="#1e293b" stroke="#38bdf8" stroke-width="1.5"/>
        <rect x="104" y="18" width="24" height="32" rx="3" fill="#94a3b8" stroke="#475569" stroke-width="1"/>
        <text x="116" y="36" text-anchor="middle" font-size="6.2" font-weight="700" fill="#0f172a">USB</text>
        <text x="66" y="26" text-anchor="middle" font-size="8" font-weight="700" fill="#f8fafc">Tiny Serial</text>
        <text x="66" y="39" text-anchor="middle" font-size="6.4" fill="#38bdf8">FTDI FT230XQ</text>
        <text x="66" y="52" text-anchor="middle" font-size="5.5" fill="#fb923c">+5V Power / 3.3V IO</text>
        ${this.pinInfo
          .map(
            (p) => `
          <circle cx="${p.x}" cy="${p.y}" r="3.6" fill="#090d14" stroke="${padStroke(p.name)}" stroke-width="1.6"/>
          <text x="${p.x + 6}" y="${p.y + 2.2}" font-size="5.8" font-weight="700" fill="#e2e8f0">${p.name}</text>`,
          )
          .join('')}
      </svg>`;
  }
}

export function registerYYModuleElements(): void {
  if (typeof customElements === 'undefined') return;
  const defs: Array<[string, CustomElementConstructor]> = [
    ['yy-imu-module', YYImuModuleElement],
    ['yy-bme690-module', YYBme690ModuleElement],
    ['yy-svm41-module', YYSvm41ModuleElement],
    ['yy-fpc-sht30', YYFpcSht30Element],
    ['yy-fpc-sht40', YYFpcSht40Element],
    ['yy-fpc-opt3001', YYFpcOpt3001Element],
    ['yy-usb-power-module', YYUsbPowerModuleElement],
    ['yy-ch343p', YYCh343pElement],
    ['yy-tiny-serial', YYTinySerialElement],
  ];
  for (const [tag, ctor] of defs) {
    if (!customElements.get(tag)) {
      customElements.define(tag, ctor);
    }
  }
}
