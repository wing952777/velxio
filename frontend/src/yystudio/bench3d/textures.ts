/**
 * High-DPI procedural CanvasTexture generators for YYStudio 3D hardware PCBs,
 * flexible polyimide probes, and the dark ESD anti-static soldering mat.
 */

import * as THREE from 'three';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function toTexture(canvas: HTMLCanvasElement, repeat?: [number, number]): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  if (repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat[0], repeat[1]);
  }
  tex.needsUpdate = true;
  return tex;
}

/** Anti-static ESD silicone workbench mat with subtle 10mm / 50mm lab grid */
export function createEsdMatTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = '#131922';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle silicone micro-grain
  ctx.fillStyle = 'rgba(255,255,255,0.014)';
  for (let i = 0; i < 600; i++) {
    const x = (i * 173) % 512;
    const y = (i * 293) % 512;
    ctx.fillRect(x, y, 2, 2);
  }

  // Minor grid (10mm)
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
  ctx.lineWidth = 1;
  for (let i = 0; i <= 512; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(512, i);
    ctx.stroke();
  }

  // Major cross-line (80mm)
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.14)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(0.5, 0.5, 511, 511);

  return toTexture(canvas, [8, 8]);
}

function drawPcbBase(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, '#1b8343');
  grad.addColorStop(0.55, '#146a35');
  grad.addColorStop(1, '#0e5229');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Subtle internal copper pour traces
  ctx.strokeStyle = 'rgba(40, 175, 92, 0.28)';
  ctx.lineWidth = 3;
  for (let i = 1; i <= 6; i++) {
    ctx.beginPath();
    ctx.moveTo(w * 0.25, (h / 7) * i);
    ctx.lineTo(w * 0.75, (h / 7) * i);
    ctx.stroke();
  }
}

/** ESP32-C3 TFT Devkit (C003 V3) top silkscreen texture (30.48 × 57.97 mm) */
export function createC003TopTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 974);
  drawPcbBase(ctx, 512, 974);

  const leftLabels = ['IO0', 'IO1', 'IO2', 'IO3', 'IO4', 'IO5', 'VCC', 'GND'];
  const rightLabels = ['TXD', 'RXD', 'IO6', 'IO7', 'IO8', 'IO10', 'IO18', 'IO19'];

  // Header silkscreen outlines
  ctx.strokeStyle = 'rgba(241, 245, 249, 0.85)';
  ctx.lineWidth = 3;
  ctx.strokeRect(18, 92, 94, 344);
  ctx.strokeRect(400, 92, 94, 344);

  ctx.font = 'bold 21px ui-monospace, Menlo, monospace';
  ctx.fillStyle = '#f8fafc';
  ctx.textBaseline = 'middle';

  leftLabels.forEach((lbl, idx) => {
    const y = 114 + idx * 42.5;
    ctx.textAlign = 'left';
    ctx.fillText(lbl, 60, y);
  });
  rightLabels.forEach((lbl, idx) => {
    const y = 114 + idx * 42.5;
    ctx.textAlign = 'right';
    ctx.fillText(lbl, 452, y);
  });

  // White connector badges
  const badge = (x: number, y: number, w: number, h: number, text: string) => {
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#14532d';
    ctx.font = 'bold 20px ui-monospace, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(text, x + w / 2, y + h / 2 + 1);
  };
  badge(12, 444, 72, 26, 'LCD');
  badge(12, 602, 96, 26, 'Sensor');
  badge(414, 444, 86, 26, 'Touch');

  // Center TXD / RXD / PWR LED / BAT / RST / BOT silkscreen
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 20px ui-monospace, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.fillText('TXD', 208, 578);
  ctx.fillText('RXD', 306, 578);
  ctx.font = 'bold 17px ui-monospace, Menlo, monospace';
  ctx.fillText('PWR LED', 368, 862);
  ctx.textAlign = 'right';
  ctx.fillText('BAT-', 426, 732);
  ctx.fillText('BAT+', 426, 782);

  ctx.font = 'bold 24px ui-monospace, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.fillText('RST', 84, 882);
  ctx.fillText('BOT', 428, 882);

  return toTexture(canvas);
}

/** Brushed RF shield top engraving for DOIT ESPC3-12 */
export function createRfShieldTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 512);
  const grad = ctx.createLinearGradient(0, 0, 512, 512);
  grad.addColorStop(0, '#d6d3c9');
  grad.addColorStop(0.5, '#bbb8ad');
  grad.addColorStop(1, '#98968c');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle brushed metal lines
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.lineWidth = 1;
  for (let y = 0; y < 512; y += 4) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y);
    ctx.stroke();
  }

  ctx.save();
  ctx.translate(256, 256);
  ctx.rotate(-Math.PI / 2);

  ctx.fillStyle = '#3f3f46';
  ctx.fillRect(-130, -210, 210, 82);
  ctx.fillStyle = '#e7e5e4';
  ctx.font = 'bold 46px ui-sans-serif, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('Wi Fi', -25, -168);

  ctx.fillStyle = '#3f3f46';
  ctx.font = 'bold 34px ui-monospace, Menlo, monospace';
  ctx.fillText('MODEL:ESPC3-12', 0, -52);
  ctx.font = '28px ui-monospace, Menlo, monospace';
  ctx.fillText('ESP32-C3 · 4MB N4', 0, 14);
  ctx.font = 'bold 32px ui-monospace, Menlo, monospace';
  ctx.fillText('FC   CE   RoHS', 0, 90);
  ctx.restore();

  return toTexture(canvas);
}

/** Spark-C3 (ESP01-C3, 14.4 × 24.6 mm) top silkscreen texture */
export function createSparkC3TopTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(360, 616);
  drawPcbBase(ctx, 360, 616);

  // Meander PCB antenna copper trace under solder mask
  ctx.strokeStyle = '#29a85a';
  ctx.lineWidth = 16;
  ctx.lineCap = 'square';
  ctx.beginPath();
  ctx.moveTo(38, 102);
  ctx.lineTo(38, 28);
  ctx.lineTo(86, 28);
  ctx.lineTo(86, 84);
  ctx.lineTo(136, 84);
  ctx.lineTo(136, 28);
  ctx.lineTo(186, 28);
  ctx.lineTo(186, 84);
  ctx.lineTo(236, 84);
  ctx.lineTo(236, 28);
  ctx.lineTo(286, 28);
  ctx.lineTo(286, 84);
  ctx.lineTo(322, 84);
  ctx.lineTo(322, 28);
  ctx.stroke();

  // ESP01-C3 silkscreen + keepout line
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'italic bold 30px ui-sans-serif, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('ESP01-C3', 194, 128);
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(10, 144);
  ctx.lineTo(350, 144);
  ctx.stroke();

  // Pin labels around bottom 2×4 array
  const upper = ['RXD', 'IO9', 'IO2', 'GND'];
  const lower = ['3V3', 'RST', 'IO8', 'TXD'];
  ctx.font = 'bold 20px ui-monospace, Menlo, monospace';
  ctx.textBaseline = 'middle';
  upper.forEach((l, i) => {
    ctx.fillText(l, 72 + i * 72, 438);
  });
  lower.forEach((l, i) => {
    ctx.fillText(l, 72 + i * 72, 590);
  });

  return toTexture(canvas);
}

/** Integrated 40 × 24 mm Grove+Pmod module top silkscreen textures */
export function createGroveModuleTopTexture(
  kind: 'yy-imu-module' | 'yy-bme690-module' | 'yy-svm41-module',
): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(640, 384);
  drawPcbBase(ctx, 640, 384);

  ctx.fillStyle = '#f8fafc';
  ctx.textBaseline = 'middle';

  // Common Pmod bottom box
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.9)';
  ctx.lineWidth = 3;
  ctx.strokeRect(182, 340, 276, 30);
  ctx.font = 'bold 24px ui-sans-serif, system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText('Pmod', 170, 356);

  const pmodLabels =
    kind === 'yy-imu-module'
      ? ['I1', 'I2', 'SCL', 'SDA', 'GND', 'VCC']
      : ['NC', 'NC', 'SCL', 'SDA', 'GND', 'VCC'];
  ctx.font = 'bold 17px ui-monospace, Menlo, monospace';
  ctx.textAlign = 'center';
  pmodLabels.forEach((lbl, i) => {
    ctx.fillText(lbl, 204 + i * 46.5, 278);
  });

  if (kind === 'yy-imu-module') {
    ctx.font = 'bold 25px ui-sans-serif, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('IMU-BMI270-BMM150', 330, 48);
    ctx.font = 'bold 22px ui-sans-serif, system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('V1.0', 494, 80);
    ctx.font = 'bold 21px ui-monospace, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('x↓  y→', 325, 104);
    ctx.font = 'bold 21px ui-sans-serif, system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('Type-6', 468, 356);
    ctx.font = 'bold 19px ui-sans-serif, system-ui, sans-serif';
    ctx.fillText('Grove', 120, 298);
    ctx.textAlign = 'right';
    ctx.fillText('Grove', 520, 298);
  } else if (kind === 'yy-bme690-module') {
    ctx.font = 'bold 24px ui-sans-serif, system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('Grove', 132, 84);
    ctx.font = 'bold 30px ui-monospace, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('690', 474, 58);
    ctx.fillText('BME', 474, 92);

    // U-shaped thermal slot outline
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(356, 36, 56, 0.1 * Math.PI, 0.9 * Math.PI);
    ctx.stroke();

    // 0x77 / 0x76 labels
    ctx.font = 'bold 20px ui-monospace, Menlo, monospace';
    ctx.textAlign = 'left';
    ctx.fillText('0x77', 340, 174);
    ctx.fillText('0x76', 340, 206);

    // YYStudio hollow Y logo
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(462, 296);
    ctx.lineTo(486, 326);
    ctx.lineTo(486, 362);
    ctx.lineTo(504, 362);
    ctx.lineTo(504, 326);
    ctx.lineTo(528, 296);
    ctx.lineTo(510, 296);
    ctx.lineTo(495, 316);
    ctx.lineTo(480, 296);
    ctx.closePath();
    ctx.stroke();
  } else {
    ctx.font = 'bold 23px ui-sans-serif, system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('Grove', 128, 80);
    ctx.font = 'bold 26px ui-monospace, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('SGP41', 298, 52);
    ctx.fillText('SHT41', 298, 86);

    // U-shaped airflow slot + arrow
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.arc(400, 28, 46, 0.12 * Math.PI, 0.88 * Math.PI);
    ctx.stroke();

    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(400, 88);
    ctx.lineTo(400, 126);
    ctx.moveTo(390, 114);
    ctx.lineTo(400, 128);
    ctx.lineTo(410, 114);
    ctx.stroke();

    ctx.save();
    ctx.translate(476, 82);
    ctx.rotate(-Math.PI / 2);
    ctx.font = 'bold 22px ui-sans-serif, system-ui, sans-serif';
    ctx.fillText('Airflow', 0, 0);
    ctx.restore();

    ctx.font = 'bold 17px ui-monospace, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('ON→I2C', 494, 296);
    ctx.fillText('0x6A', 494, 318);
  }

  return toTexture(canvas);
}

/** Amber polyimide flexible FPC texture with cross-hatch copper shielding */
export function createFpcFlexTexture(label: string): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 128);
  const grad = ctx.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, '#d98a16');
  grad.addColorStop(0.5, '#b86c0d');
  grad.addColorStop(1, '#8c4c07');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 128);

  // Diamond cross-hatch copper shield
  ctx.strokeStyle = 'rgba(92, 48, 6, 0.45)';
  ctx.lineWidth = 2;
  for (let x = -128; x < 640; x += 16) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 128, 128);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x + 128, 0);
    ctx.lineTo(x, 128);
    ctx.stroke();
  }

  ctx.fillStyle = 'rgba(254, 243, 199, 0.92)';
  ctx.font = 'bold 26px ui-monospace, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 256, 64);

  return toTexture(canvas);
}
