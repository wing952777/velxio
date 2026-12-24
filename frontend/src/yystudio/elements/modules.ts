/**
 * High-fidelity 2D physical Web Components for all 6 official YYStudio
 * electronic sensor modules, modeled accurately after real PCB photography
 * and CAD dimension drawings:
 *
 *   - Integrated Grove + Pmod Green FR-4 Modules (40 × 24 mm → 192 × 116 px PCB):
 *       1. <yy-imu-module>    (IMU-BMI270-BMM150 V1.0)
 *       2. <yy-bme690-module> (690 BME with U-shaped thermal slot & YY logo)
 *       3. <yy-svm41-module>  (SGP41 + SHT41 with airflow slot & SW1 DIP switch)
 *   - Flexible Polyimide Lollipop FPC Probes (30 × 4.67 mm → 216 × 64 px):
 *       4. <yy-fpc-sht30>
 *       5. <yy-fpc-sht40>
 *       6. <yy-fpc-opt3001>
 *
 * Every element declares `pinInfo` aligned directly to physical connectors so
 * Velxio's SimulatorCanvas, PinOverlay, WireLayer, and PinTrace snap wires
 * cleanly with zero crossing.
 */

interface PadDef {
  name: string;
  x: number;
  y: number;
  signals: Array<{ type: string; signal?: string }>;
}

const padColor = (name: string): string => {
  if (name.startsWith('VCC')) return '#ef4444';
  if (name.startsWith('GND')) return '#475569';
  if (name.startsWith('SDA')) return '#eab308';
  if (name.startsWith('SCL')) return '#22c55e';
  if (name.startsWith('INT')) return '#60a5fa';
  return '#cbd5e1';
};

// Shared physical pin layout for YYStudio 40×24 mm dual-Grove + 6P Pmod modules (192 × 116 px PCB)
function groveModulePins(includeInts: boolean): PadDef[] {
  const pins: PadDef[] = [
    // Left Grove HY2.0-4P (top → bottom: GND, VCC, SDA, SCL)
    { name: 'GND', x: 8, y: 39, signals: [{ type: 'power', signal: 'GND' }] },
    { name: 'VCC', x: 8, y: 51, signals: [{ type: 'power', signal: 'VCC' }] },
    { name: 'SDA', x: 8, y: 63, signals: [{ type: 'i2c', signal: 'SDA' }] },
    { name: 'SCL', x: 8, y: 75, signals: [{ type: 'i2c', signal: 'SCL' }] },
    // Right Grove HY2.0-4P daisy-chain (top → bottom: SCL, SDA, VCC, GND)
    { name: 'SCL_R', x: 184, y: 39, signals: [{ type: 'i2c', signal: 'SCL' }] },
    { name: 'SDA_R', x: 184, y: 51, signals: [{ type: 'i2c', signal: 'SDA' }] },
    { name: 'VCC_R', x: 184, y: 63, signals: [{ type: 'power', signal: 'VCC' }] },
    { name: 'GND_R', x: 184, y: 75, signals: [{ type: 'power', signal: 'GND' }] },
    // Bottom 6P Pmod Type-6 row (pins 3..6: SCL, SDA, GND, VCC)
    { name: 'SCL_P', x: 89, y: 98, signals: [{ type: 'i2c', signal: 'SCL' }] },
    { name: 'SDA_P', x: 103, y: 98, signals: [{ type: 'i2c', signal: 'SDA' }] },
    { name: 'GND_P', x: 117, y: 98, signals: [{ type: 'power', signal: 'GND' }] },
    { name: 'VCC_P', x: 131, y: 98, signals: [{ type: 'power', signal: 'VCC' }] },
  ];
  if (includeInts) {
    pins.push(
      { name: 'INT1', x: 61, y: 98, signals: [] },
      { name: 'INT2', x: 75, y: 98, signals: [] },
    );
  }
  return pins;
}

/** Shared high-fidelity Green FR-4 PCB shell + corner mounting holes + dual cream Grove HY2.0-4P + Pmod header */
function grovePcbShell(opts: {
  idPrefix: string;
  goldHoles?: boolean;
  pmodLabels: [string, string, string, string, string, string];
  pmodRightLabel?: string;
  bodySvg: string;
  defaultBadge: string;
  defaultReadout: string;
  pins: PadDef[];
}): string {
  const holeRing = opts.goldHoles ? '#d4af37' : '#cbd5e1';
  const holeOuterStroke = opts.goldHoles ? '#926c15' : '#64748b';
  const pmodXs = [61, 75, 89, 103, 117, 131];

  return `
    <style>
      :host { display: inline-block; line-height: 0; user-select: none; }
      svg { display: block; overflow: visible; }
      .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; pointer-events: none; }
      .silk { font-family: ui-sans-serif, system-ui, -apple-system, sans-serif; pointer-events: none; }
    </style>
    <svg width="192" height="134" viewBox="0 0 192 134">
      <defs>
        <linearGradient id="${opts.idPrefix}-fr4" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#1b8142"/>
          <stop offset="55%" stop-color="#146a35"/>
          <stop offset="100%" stop-color="#0d5027"/>
        </linearGradient>
        <linearGradient id="${opts.idPrefix}-grove" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#f3ebd6"/>
          <stop offset="100%" stop-color="#dfd4b8"/>
        </linearGradient>
      </defs>

      <!-- Drop shadow + Green FR-4 40×24mm PCB -->
      <rect x="6" y="4" width="184" height="114" rx="9" fill="#000000" opacity="0.24"/>
      <rect x="4" y="2" width="184" height="114" rx="8.5" fill="url(#${opts.idPrefix}-fr4)" stroke="#093c1c" stroke-width="1.3"/>

      <!-- 4 Corner Ø2.5mm Plated Mounting Holes (32×16mm spacing) -->
      ${[
        [19, 17],
        [173, 17],
        [19, 99],
        [173, 99],
      ]
        .map(
          ([cx, cy]) => `
        <circle cx="${cx}" cy="${cy}" r="8.4" fill="${holeRing}" stroke="${holeOuterStroke}" stroke-width="0.9"/>
        <circle cx="${cx}" cy="${cy}" r="5.1" fill="#0f172a" stroke="#334155" stroke-width="0.6"/>`,
        )
        .join('')}

      <!-- Top-Left Red Power SMD LED + Resistor -->
      <rect x="38" y="10" width="9" height="4.8" rx="0.7" fill="#e5e7eb" stroke="#71717a" stroke-width="0.5"/>
      <rect x="40.5" y="11" width="4" height="2.8" rx="0.4" fill="#ef4444"/>
      <rect x="50" y="10.4" width="6" height="4" rx="0.5" fill="#27272a" stroke="#d4d4d8" stroke-width="0.4"/>

      <!-- Left Cream Grove HY2.0-4P Horizontal Connector -->
      <g>
        <rect x="2" y="29" width="33" height="56" rx="2" fill="url(#${opts.idPrefix}-grove)" stroke="#b3a688" stroke-width="0.9"/>
        <rect x="2" y="41" width="9" height="32" rx="1" fill="#c9be9f"/>
        <rect x="13" y="45" width="7" height="24" rx="1" fill="#e7dec6" stroke="#b3a688" stroke-width="0.6"/>
        <!-- 4 right-angle metallic solder legs -->
        ${[39, 51, 63, 75]
          .map(
            (y) =>
              `<rect x="35" y="${y - 1.5}" width="10" height="3" rx="0.6" fill="#d4d4d8" stroke="#71717a" stroke-width="0.4"/>`,
          )
          .join('')}
        <!-- Pin-1 white triangle marker -->
        <polygon points="39,34 43,34 41,37" fill="#f8fafc"/>
      </g>

      <!-- Right Cream Grove HY2.0-4P Horizontal Connector -->
      <g>
        <rect x="157" y="29" width="33" height="56" rx="2" fill="url(#${opts.idPrefix}-grove)" stroke="#b3a688" stroke-width="0.9"/>
        <rect x="181" y="41" width="9" height="32" rx="1" fill="#c9be9f"/>
        <rect x="172" y="45" width="7" height="24" rx="1" fill="#e7dec6" stroke="#b3a688" stroke-width="0.6"/>
        ${[39, 51, 63, 75]
          .map(
            (y) =>
              `<rect x="147" y="${y - 1.5}" width="10" height="3" rx="0.6" fill="#d4d4d8" stroke="#71717a" stroke-width="0.4"/>`,
          )
          .join('')}
        <polygon points="153,80 149,80 151,77" fill="#f8fafc"/>
      </g>

      <!-- Module-Specific Real PCB Artwork -->
      ${opts.bodySvg}

      <!-- Bottom Pmod Type-6 Header Silkscreen + 6 Through-Hole Pads -->
      <text x="48" y="109" text-anchor="end" class="silk" font-size="7.6" font-weight="600" fill="#f8fafc">Pmod</text>
      ${
        opts.pmodRightLabel
          ? `<text x="141" y="109" text-anchor="start" class="silk" font-size="6.8" font-weight="600" fill="#f8fafc">${opts.pmodRightLabel}</text>`
          : ''
      }
      <rect x="54" y="104.5" width="84" height="8" rx="1" fill="none" stroke="#f8fafc" stroke-width="0.9" opacity="0.9"/>
      ${pmodXs
        .map(
          (x, i) => `
        <rect x="${x - 2.6}" y="86" width="5.2" height="12" rx="1" fill="#d4af37" opacity="0.65"/>
        <circle cx="${x}" cy="98" r="4.1" fill="#d4d4d8" stroke="${opts.goldHoles ? '#d4af37' : '#71717a'}" stroke-width="0.9"/>
        <circle cx="${x}" cy="98" r="2.1" fill="#0f172a"/>
        <text class="mono" x="${x}" y="84" text-anchor="middle" font-size="4.7" font-weight="700" fill="#f1f5f9">${opts.pmodLabels[i]}</text>`,
        )
        .join('')}

      <!-- Exposed Groove/Pmod pin contact dots matching pinInfo -->
      ${opts.pins
        .filter((p) => p.x < 20 || p.x > 170)
        .map(
          (p) =>
            `<circle cx="${p.x}" cy="${p.y}" r="2.5" fill="${padColor(p.name)}" stroke="#1e293b" stroke-width="0.6"/>`,
        )
        .join('')}

      <!-- Clean Translucent Live Readout Pill tucked neatly beneath the PCB -->
      <rect x="8" y="119" width="176" height="14" rx="7" fill="#0f172a" fill-opacity="0.88" stroke="#334155" stroke-width="0.8"/>
      <text id="live-badge" x="15" y="128.4" text-anchor="start" class="mono" font-size="5.6" font-weight="700" fill="#4ade80">${opts.defaultBadge}</text>
      <text id="live-readout" x="177" y="128.4" text-anchor="end" class="mono" font-size="5.8" fill="#f1f5f9">${opts.defaultReadout}</text>
    </svg>`;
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

// ── 1. IMU Module (IMU-BMI270-BMM150 V1.0) ───────────────────────────────────
class YYImuModuleElement extends YYModuleBaseElement {
  readonly pinInfo = groveModulePins(true);

  constructor() {
    super();
    const bodySvg = `
      <!-- Top silkscreen matching imu-main.png -->
      <text x="98" y="16" text-anchor="middle" class="silk" font-size="7.2" font-weight="700" fill="#f8fafc" letter-spacing="0.03em">IMU-BMI270-BMM150</text>
      <text x="148" y="25" text-anchor="end" class="silk" font-size="6.4" font-weight="600" fill="#f8fafc">V1.0</text>
      <text x="98" y="31" text-anchor="middle" class="mono" font-size="5.8" font-weight="700" fill="#e2e8f0">x↓  y→</text>

      <!-- 3× SOT-23 Level-Shifter MOSFETs -->
      <g fill="#18181b" stroke="#52525b" stroke-width="0.6">
        <rect x="57" y="34" width="10" height="7" rx="0.8"/>
        <rect x="57" y="48" width="10" height="7" rx="0.8"/>
        <rect x="57" y="62" width="10" height="7" rx="0.8"/>
      </g>
      <!-- SMD pull-up resistors -->
      <g fill="#27272a" stroke="#d4d4d8" stroke-width="0.45">
        <rect x="49" y="36" width="5" height="3.2" rx="0.4"/>
        <rect x="49" y="50" width="5" height="3.2" rx="0.4"/>
        <rect x="49" y="64" width="5" height="3.2" rx="0.4"/>
        <rect x="108" y="45" width="7" height="3.8" rx="0.4"/>
        <rect x="108" y="52" width="7" height="3.8" rx="0.4"/>
        <rect x="108" y="59" width="7" height="3.8" rx="0.4"/>
      </g>

      <!-- Center BMI270 (black LGA) & BMM150 (silver WLCSP) -->
      <rect x="86" y="46" width="15" height="13" rx="1.2" fill="#17171b" stroke="#52525b" stroke-width="0.8"/>
      <circle cx="89" cy="49" r="1" fill="#71717a"/>
      <rect x="122" y="49" width="9" height="9" rx="1" fill="#94a3b8" stroke="#475569" stroke-width="0.7"/>
      <text x="37" y="91" text-anchor="start" class="silk" font-size="5.4" fill="#f1f5f9">Grove</text>
      <text x="155" y="91" text-anchor="end" class="silk" font-size="5.4" fill="#f1f5f9">Grove</text>
    `;

    this.attachShadow({ mode: 'open' }).innerHTML = grovePcbShell({
      idPrefix: 'imu',
      goldHoles: false,
      pmodLabels: ['I1', 'I2', 'SCL', 'SDA', 'GND', 'VCC'],
      pmodRightLabel: 'Type-6',
      bodySvg,
      defaultBadge: '0x68 + 0x10',
      defaultReadout: '0.02, -0.01, 1.00 g',
      pins: this.pinInfo,
    });
  }
}

// ── 2. BME690 Module (690 BME with U-slot & YY Logo) ─────────────────────────
class YYBme690ModuleElement extends YYModuleBaseElement {
  readonly pinInfo = groveModulePins(false);
  private _address = '0x76';

  get address(): string {
    return this._address;
  }
  set address(v: string) {
    this._address = v === '0x77' ? '0x77' : '0x76';
    this.liveBadge = `BME690 · ${this._address}`;
    this._syncAddressPads();
  }

  constructor() {
    super();
    const bodySvg = `
      <text x="49" y="26" text-anchor="middle" class="silk" font-size="7.4" font-weight="600" fill="#f8fafc">Grove</text>
      <text x="142" y="19" text-anchor="middle" class="mono" font-size="8.6" font-weight="700" fill="#f8fafc">690</text>
      <text x="142" y="29" text-anchor="middle" class="mono" font-size="8.6" font-weight="700" fill="#f8fafc">BME</text>

      <!-- Signature U-shaped milled thermal isolation cutout around BME690 -->
      <path d="M90 12 A17 17 0 0 0 122 12" fill="none" stroke="#f8fafc" stroke-width="4.2" stroke-linecap="round"/>
      <path d="M90 12 A17 17 0 0 0 122 12" fill="none" stroke="#0b1f14" stroke-width="2.4" stroke-linecap="round"/>
      <!-- Metallic Bosch BME690 sensor lid with vent hole -->
      <rect x="98" y="13" width="16" height="16" rx="1.6" fill="#d4d4d8" stroke="#52525b" stroke-width="0.9"/>
      <rect x="100" y="15" width="12" height="12" rx="1" fill="#e5e7eb"/>
      <circle cx="104" cy="24" r="1.4" fill="#18181b"/>

      <!-- 3× SOT-23 Level-Shifters -->
      <g fill="#18181b" stroke="#52525b" stroke-width="0.6">
        <rect x="66" y="33" width="10" height="7" rx="0.8"/>
        <rect x="66" y="46" width="10" height="7" rx="0.8"/>
        <rect x="66" y="59" width="10" height="7" rx="0.8"/>
      </g>
      <g fill="#a16207" stroke="#d4d4d8" stroke-width="0.45">
        <rect x="57" y="35" width="5.5" height="3.2" rx="0.4"/>
        <rect x="57" y="48" width="5.5" height="3.2" rx="0.4"/>
        <rect x="57" y="61" width="5.5" height="3.2" rx="0.4"/>
        <rect x="80" y="48" width="5.5" height="3.2" rx="0.4"/>
        <rect x="80" y="61" width="5.5" height="3.2" rx="0.4"/>
      </g>

      <!-- SDO/TP1 I2C Address Solder Jumper Indicators (0x77 / 0x76) -->
      <g>
        <circle id="pad-77" cx="96" cy="52" r="3" fill="#f8fafc" stroke="#14532d" stroke-width="0.7"/>
        <line id="split-77" x1="96" y1="49" x2="96" y2="55" stroke="#146a35" stroke-width="1"/>
        <text x="102" y="54.2" class="mono" font-size="5.6" font-weight="700" fill="#f8fafc">0x77</text>

        <circle id="pad-76" cx="96" cy="62" r="3" fill="#d4af37" stroke="#f8fafc" stroke-width="0.7"/>
        <line id="split-76" x1="96" y1="59" x2="96" y2="65" stroke="#146a35" stroke-width="0"/>
        <text x="102" y="64.2" class="mono" font-size="5.6" font-weight="700" fill="#f8fafc">0x76</text>
      </g>

      <!-- Hollow White YYStudio 'Y' Logo (bottom-right) -->
      <path d="M138 90 L145 99 V109 H150 V99 L157 90 H152 L147.5 96 L143 90 Z" fill="none" stroke="#f8fafc" stroke-width="1.3" stroke-linejoin="round"/>
    `;

    this.attachShadow({ mode: 'open' }).innerHTML = grovePcbShell({
      idPrefix: 'bme',
      goldHoles: true,
      pmodLabels: ['NC', 'NC', 'SCL', 'SDA', 'GND', 'VCC'],
      bodySvg,
      defaultBadge: 'BME690 · 0x76',
      defaultReadout: '24.5°C · 48% · 1013hPa',
      pins: this.pinInfo,
    });
    this._syncAddressPads();
  }

  private _syncAddressPads(): void {
    const shadow = this.shadowRoot;
    if (!shadow) return;
    const is77 = this._address === '0x77';
    shadow.getElementById('pad-77')?.setAttribute('fill', is77 ? '#d4af37' : '#f8fafc');
    shadow.getElementById('split-77')?.setAttribute('stroke-width', is77 ? '0' : '1');
    shadow.getElementById('pad-76')?.setAttribute('fill', is77 ? '#f8fafc' : '#d4af37');
    shadow.getElementById('split-76')?.setAttribute('stroke-width', is77 ? '1' : '0');
  }
}

// ── 3. SVM41 Module (SGP41 + SHT41 with Airflow Slot & SW1 DIP Switch) ──────
class YYSvm41ModuleElement extends YYModuleBaseElement {
  readonly pinInfo = groveModulePins(false);
  private _protocol = 'i2c';

  get protocol(): string {
    return this._protocol;
  }
  set protocol(v: string) {
    this._protocol = v === 'uart' ? 'uart' : 'i2c';
    this.liveBadge = this._protocol === 'uart' ? 'SW1: UART 115200' : 'SW1: I2C 0x6A';
    this._syncSwitchVisual();
  }

  constructor() {
    super();
    const bodySvg = `
      <text x="48" y="25" text-anchor="middle" class="silk" font-size="6.8" font-weight="600" fill="#f8fafc">Grove</text>
      <text x="89" y="16" text-anchor="middle" class="mono" font-size="7.4" font-weight="700" fill="#f8fafc">SGP41</text>
      <text x="89" y="26" text-anchor="middle" class="mono" font-size="7.4" font-weight="700" fill="#f8fafc">SHT41</text>

      <!-- Signature U-shaped milled airflow isolation slot around SHT41 -->
      <path d="M107 8 A14 14 0 0 0 133 8" fill="none" stroke="#e2e8f0" stroke-width="3.8" stroke-linecap="round"/>
      <path d="M107 8 A14 14 0 0 0 133 8" fill="none" stroke="#0c1f14" stroke-width="2.2" stroke-linecap="round"/>
      <!-- SHT41 tiny black sensor inside U-slot -->
      <rect x="116" y="8" width="8" height="8" rx="1" fill="#18181b" stroke="#52525b" stroke-width="0.6"/>
      <!-- Downward airflow arrow + vertical 'Airflow' label -->
      <path d="M120 26 V37 M117.5 34.5 L120 38 L122.5 34.5" fill="none" stroke="#f8fafc" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round"/>
      <text x="142" y="24" text-anchor="middle" class="silk" font-size="6.4" font-weight="600" fill="#f1f5f9" transform="rotate(-90 142 24)">Airflow</text>

      <!-- Metallic SGP41 VOC/NOx sensor with white PTFE port -->
      <rect x="113" y="44" width="14" height="14" rx="1.4" fill="#3f3f46" stroke="#a1a1aa" stroke-width="0.8"/>
      <circle cx="120" cy="51" r="3" fill="#f8fafc"/>

      <!-- Center STM32 TSSOP-20 interface IC -->
      <g fill="#d4d4d8">
        ${Array.from({ length: 10 }, (_, i) => `<rect x="${74 + i * 2.8}" y="38.5" width="1.4" height="3.5"/><rect x="${74 + i * 2.8}" y="61" width="1.4" height="3.5"/>`).join('')}
      </g>
      <rect x="72" y="42" width="30" height="19" rx="1.4" fill="#17171b" stroke="#52525b" stroke-width="0.8"/>
      <circle cx="75.5" cy="45.5" r="1" fill="#71717a"/>
      <text x="87" y="53.5" text-anchor="middle" class="mono" font-size="4.4" fill="#9ca3af">STM32</text>

      <!-- Left LDO + Power IC -->
      <rect x="54" y="34" width="11" height="7" rx="0.8" fill="#18181b" stroke="#52525b" stroke-width="0.6"/>
      <rect x="52" y="55" width="11" height="12" rx="1" fill="#18181b" stroke="#52525b" stroke-width="0.6"/>

      <!-- Yellow/Black 1-bit DIP Switch (SW1: ON → I2C Addr 0x6A) -->
      <g>
        <rect x="108" y="66" width="26" height="11" rx="1.6" fill="#18181b" stroke="#eab308" stroke-width="0.9"/>
        <rect x="111" y="68.8" width="14" height="5.4" rx="0.8" fill="#422006"/>
        <rect id="sw1-knob" x="118.5" y="69.2" width="6" height="4.6" rx="0.6" fill="#facc15"/>
        <text x="130" y="73.2" text-anchor="middle" class="mono" font-size="4.1" font-weight="700" fill="#fde047">ON</text>
        <text x="148" y="88" text-anchor="middle" class="mono" font-size="4.6" font-weight="700" fill="#f8fafc">ON→I2C</text>
        <text x="148" y="95" text-anchor="middle" class="mono" font-size="4.6" fill="#e2e8f0">0x6A</text>
      </g>
    `;

    this.attachShadow({ mode: 'open' }).innerHTML = grovePcbShell({
      idPrefix: 'svm',
      goldHoles: true,
      pmodLabels: ['NC', 'NC', 'SCL', 'SDA', 'GND', 'VCC'],
      bodySvg,
      defaultBadge: 'SW1: I2C 0x6A',
      defaultReadout: 'VOC 115 · NOx 12',
      pins: this.pinInfo,
    });
    this._syncSwitchVisual();
  }

  private _syncSwitchVisual(): void {
    const knob = this.shadowRoot?.getElementById('sw1-knob');
    if (knob) {
      knob.setAttribute('x', this._protocol === 'uart' ? '111.5' : '118.5');
    }
  }
}

// ── 4/5/6. Flexible Polyimide Lollipop FPC Probes (SHT30 / SHT40 / OPT3001) ─
// Physical size: 30.0 × 4.67 mm lollipop flex strip (drawn 216 × 64 px).
// Right-edge gold fingers match C003's middle-left Sensor FPC2 socket top→bottom
// 1-to-1 (`GND, SDA, SCL, [INT], VCC` at 8px pitch) for straight, zero-cross wiring!
function makeFpcPins(hasInt: boolean): PadDef[] {
  const pins: PadDef[] = [
    { name: 'GND', x: 204, y: 9, signals: [{ type: 'power', signal: 'GND' }] },
    { name: 'SDA', x: 204, y: 17, signals: [{ type: 'i2c', signal: 'SDA' }] },
    { name: 'SCL', x: 204, y: 25, signals: [{ type: 'i2c', signal: 'SCL' }] },
  ];
  if (hasInt) {
    pins.push({ name: 'INT', x: 204, y: 33, signals: [] });
  }
  pins.push({ name: 'VCC', x: 204, y: 49, signals: [{ type: 'power', signal: 'VCC' }] });
  return pins;
}

function fpcLollipopTemplate(opts: {
  idPrefix: string;
  title: string;
  chipLabel: string;
  voltageBadge: string;
  defaultReadout: string;
  optical?: boolean;
  hasInt?: boolean;
  pins: PadDef[];
}): string {
  const fingerYs = [9, 17, 25, 33, 41, 49];
  const fingerLabels = opts.hasInt
    ? ['GND', 'SDA', 'SCL', 'INT', 'NC', 'VCC']
    : ['GND', 'SDA', 'SCL', 'NC', 'GND', 'VCC'];

  const sensorDie = opts.optical
    ? `
      <!-- Clear optical OPT3001DNPR USON-6 photodiode package -->
      <rect x="17" y="20" width="16" height="16" rx="1.8" fill="#451a03" stroke="#fde047" stroke-width="0.9"/>
      <rect x="20" y="23" width="10" height="10" rx="1" fill="#d97706" opacity="0.85" stroke="#fef08a" stroke-width="0.6"/>
      <rect x="22.5" y="25.5" width="5" height="5" rx="0.5" fill="#fef3c7" opacity="0.75"/>`
    : `
      <!-- Sensirion SHT30-DIS / SHT40-AD1B charcoal DFN sensor -->
      <rect x="17" y="20" width="16" height="16" rx="1.6" fill="#1c1917" stroke="#57534e" stroke-width="0.9"/>
      <circle cx="25" cy="28" r="2.7" fill="#d6d3d1" stroke="#44403c" stroke-width="0.6"/>`;

  return `
    <style>
      :host { display: inline-block; line-height: 0; user-select: none; }
      svg { display: block; overflow: visible; }
      .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; pointer-events: none; }
    </style>
    <svg width="216" height="68" viewBox="0 0 216 68">
      <defs>
        <linearGradient id="${opts.idPrefix}-pi" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#d98a16"/>
          <stop offset="50%" stop-color="#b4690e"/>
          <stop offset="100%" stop-color="#8c4c07"/>
        </linearGradient>
        <linearGradient id="${opts.idPrefix}-gold" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stop-color="#eab308"/>
          <stop offset="50%" stop-color="#fde047"/>
          <stop offset="100%" stop-color="#ca8a04"/>
        </linearGradient>
        <pattern id="${opts.idPrefix}-mesh" width="8" height="8" patternUnits="userSpaceOnUse">
          <path d="M0 4 L4 0 L8 4 L4 8 Z" fill="none" stroke="#713f12" stroke-width="0.7" opacity="0.55"/>
        </pattern>
      </defs>

      <!-- Soft shadow under flexible polyimide lollipop -->
      <path d="M44 21 H166 L174 7 H210 V54 H174 L166 39 H44 Z" fill="#000" opacity="0.2"/>
      <circle cx="26" cy="30" r="20.5" fill="#000" opacity="0.2"/>

      <!-- Main Flexible Polyimide Lollipop Body: Neck + Tapered FPC-05F-6PH20 Connector Tab -->
      <path d="M42 19 H164 L173 4.5 H209 V53.5 H173 L164 37 H42 Z" fill="url(#${opts.idPrefix}-pi)" stroke="#713f12" stroke-width="1.2" stroke-linejoin="round"/>
      <!-- Cross-hatched copper shielding mesh along flexible ribbon neck -->
      <rect x="46" y="20" width="118" height="16" fill="url(#${opts.idPrefix}-mesh)"/>
      <!-- Fine internal copper signal traces -->
      <g stroke="#fbbf24" stroke-width="0.75" opacity="0.65">
        <line x1="45" y1="23" x2="165" y2="23"/>
        <line x1="45" y1="26.5" x2="165" y2="26.5"/>
        <line x1="45" y1="30" x2="165" y2="30"/>
        <line x1="45" y1="33.5" x2="165" y2="33.5"/>
      </g>

      <!-- Round Circular Sensor Head (left tip) -->
      <circle cx="25" cy="28" r="20.5" fill="url(#${opts.idPrefix}-pi)" stroke="#713f12" stroke-width="1.2"/>
      <circle cx="25" cy="28" r="18.2" fill="none" stroke="#f59e0b" stroke-width="0.6" opacity="0.55"/>
      ${sensorDie}
      <!-- Flanking 0402 SMD decoupling caps/resistors around head -->
      <g fill="#27272a" stroke="#e5e7eb" stroke-width="0.5">
        <rect x="22" y="11" width="6" height="3.2" rx="0.5"/>
        <rect x="22" y="41.5" width="6" height="3.2" rx="0.5"/>
        <rect x="8.5" y="25" width="3.2" height="6" rx="0.5"/>
      </g>

      <!-- White Flex Silkscreen on Ribbon -->
      <text x="105" y="30.2" text-anchor="middle" class="mono" font-size="6.4" font-weight="700" fill="#fef3c7" opacity="0.92">${opts.title} · ${opts.voltageBadge}</text>

      <!-- 6 Gleaming Gold FPC Contact Fingers on Right End (matching C003 Sensor FPC2!) -->
      ${fingerYs
        .map(
          (y, idx) => `
        <rect x="180" y="${y - 2.3}" width="27" height="4.6" rx="0.8" fill="url(#${opts.idPrefix}-gold)" stroke="#854d0e" stroke-width="0.45"/>
        <text x="177.5" y="${y + 1.8}" text-anchor="end" class="mono" font-size="4.4" font-weight="700" fill="#fef3c7">${fingerLabels[idx]}</text>`,
        )
        .join('')}

      <!-- Exposed wire contact dots on active fingers -->
      ${opts.pins
        .map(
          (p) =>
            `<circle cx="${p.x}" cy="${p.y}" r="2.2" fill="${padColor(p.name)}" stroke="#1c1917" stroke-width="0.6"/>`,
        )
        .join('')}

      <!-- Clean Live Readout Micro-Pill tucked beneath ribbon -->
      <rect x="44" y="53" width="122" height="13.5" rx="6.75" fill="#1c1917" fill-opacity="0.9" stroke="#78350f" stroke-width="0.8"/>
      <text x="51" y="62" text-anchor="start" class="mono" font-size="5.2" font-weight="700" fill="#fbbf24">${opts.chipLabel}</text>
      <text id="live-readout" x="160" y="62" text-anchor="end" class="mono" font-size="5.5" fill="#fef3c7">${opts.defaultReadout}</text>
    </svg>`;
}

class YYFpcSht30Element extends YYModuleBaseElement {
  readonly pinInfo = makeFpcPins(false);
  constructor() {
    super();
    this.attachShadow({ mode: 'open' }).innerHTML = fpcLollipopTemplate({
      idPrefix: 'sht30',
      title: 'FPC-SHT30',
      chipLabel: '0x44',
      voltageBadge: '2.15-5.5V',
      defaultReadout: '25.2°C · 52.5%RH',
      pins: this.pinInfo,
    });
  }
}

class YYFpcSht40Element extends YYModuleBaseElement {
  readonly pinInfo = makeFpcPins(false);
  constructor() {
    super();
    this.attachShadow({ mode: 'open' }).innerHTML = fpcLollipopTemplate({
      idPrefix: 'sht40',
      title: 'FPC-SHT40',
      chipLabel: '0x44 · 3V3',
      voltageBadge: '3.3V MAX',
      defaultReadout: '24.8°C · 49.0%RH',
      pins: this.pinInfo,
    });
  }
}

class YYFpcOpt3001Element extends YYModuleBaseElement {
  readonly pinInfo = makeFpcPins(true);
  constructor() {
    super();
    this.attachShadow({ mode: 'open' }).innerHTML = fpcLollipopTemplate({
      idPrefix: 'opt3001',
      title: 'FPC-OPT3001',
      chipLabel: '0x44 + INT',
      voltageBadge: '3.3V MAX',
      defaultReadout: '320 lx',
      optical: true,
      hasInt: true,
      pins: this.pinInfo,
    });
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
  ];
  for (const [tag, ctor] of defs) {
    if (!customElements.get(tag)) {
      customElements.define(tag, ctor);
    }
  }
}
