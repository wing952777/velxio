/**
 * High-fidelity 3D PBR procedural hardware models for YYStudio's 2 official
 * ESP32-C3 development boards and 6 electronic sensor modules (1 unit = 1 mm, Y-up).
 *
 * Interactive hit targets expose `mesh.userData`:
 * - `{ hitKind: 'button', boardId, button: 'rst' | 'boot' }`
 * - `{ hitKind: 'svm41-switch', componentId }`
 * - `{ hitKind: 'module', componentId }`
 * - `{ hitKind: 'board', boardId }`
 *
 * Also provides an extensible `Hardware3DAssetHooks` registry so real STEP→GLB/STL
 * CAD meshes can drop in per hardware ID in future iterations without changing
 * interaction or anchor coordinates.
 */

import * as THREE from 'three';
import {
  createC003TopTexture,
  createFpcFlexTexture,
  createGroveModuleTopTexture,
  createRfShieldTexture,
  createSparkC3TopTexture,
} from './textures';

export interface Board3DHandle {
  group: THREE.Group;
  /** Physical local connector anchor points (in mm relative to board group center) */
  anchors: Record<string, THREE.Vector3>;
  /** Set tactile button visual press depth (0 = released, 1 = fully pressed) */
  setButtonDepth: (button: 'rst' | 'boot', pressed: boolean) => void;
  /** Update live onboard LEDs */
  setLeds: (state: { powered: boolean; blk?: boolean; usr?: boolean; txdPulse?: boolean }) => void;
  dispose: () => void;
}

export interface Module3DHandle {
  group: THREE.Group;
  /** Physical local connector anchor points (in mm relative to module group center) */
  anchors: Record<string, THREE.Vector3>;
  /** Update power LED & selection highlight */
  setVisualState: (state: {
    powered: boolean;
    detached: boolean;
    selected: boolean;
    protocol?: string;
    address?: string;
  }) => void;
  dispose: () => void;
}

/** Optional external CAD model override map (for future GLB/STL drops) */
export const YY_CUSTOM_3D_MODEL_URLS: Partial<Record<string, string>> = {};

function makeStandardPcbMaterials(topTex: THREE.CanvasTexture): THREE.Material[] {
  const edgeMat = new THREE.MeshStandardMaterial({
    color: 0x0e4f27,
    roughness: 0.65,
    metalness: 0.05,
  });
  const bottomMat = new THREE.MeshStandardMaterial({
    color: 0x115c2e,
    roughness: 0.45,
    metalness: 0.08,
  });
  const topMat = new THREE.MeshStandardMaterial({
    map: topTex,
    roughness: 0.32,
    metalness: 0.08,
  });
  // BoxGeometry material order: +x, -x, +y (top), -y (bottom), +z, -z
  return [edgeMat, edgeMat, topMat, bottomMat, edgeMat, edgeMat];
}

function disposeGroup(group: THREE.Object3D): void {
  group.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry?.dispose();
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!m) continue;
        if ('map' in m && m.map instanceof THREE.Texture) m.map.dispose();
        m.dispose();
      }
    }
  });
}

function tagSubtree(root: THREE.Object3D, data: Record<string, unknown>): void {
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh && !obj.userData.hitKind) {
      Object.assign(obj.userData, data);
    }
  });
}

// ── 1. ESP32-C3 TFT Devkit (C003 V3, 30.48 × 57.97 × 1.6 mm) ────────────────
export function createC003Board3D(boardId: string): Board3DHandle {
  const group = new THREE.Group();
  const W = 30.48;
  const H = 57.97;
  const T = 1.6;
  const STANDOFF_H = 4.2;
  const pcbY = STANDOFF_H + T / 2;

  const goldMat = new THREE.MeshStandardMaterial({ color: 0xd4af37, metalness: 0.88, roughness: 0.22 });
  const silverMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.85, roughness: 0.26 });
  const darkIcMat = new THREE.MeshStandardMaterial({ color: 0x16181d, roughness: 0.55, metalness: 0.12 });
  const creamMat = new THREE.MeshStandardMaterial({ color: 0xeee5ce, roughness: 0.52, metalness: 0.04 });
  const latchMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.45, metalness: 0.1 });

  // Main green FR-4 PCB
  const topTex = createC003TopTexture();
  const pcb = new THREE.Mesh(new THREE.BoxGeometry(W, T, H), makeStandardPcbMaterials(topTex));
  pcb.position.y = pcbY;
  pcb.castShadow = true;
  pcb.receiveShadow = true;
  group.add(pcb);

  // 4 Brass M2 standoffs (exact 24.84 × 45.77 mm layout)
  const holeCoords: Array<[number, number]> = [
    [-12.42, -26.68],
    [12.42, -26.68],
    [-12.42, 19.09],
    [12.42, 19.09],
  ];
  for (const [hx, hz] of holeCoords) {
    const standoff = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.75, STANDOFF_H, 16), goldMat);
    standoff.position.set(hx, STANDOFF_H / 2, hz);
    standoff.castShadow = true;
    group.add(standoff);
    const screw = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 0.9, 16), silverMat);
    screw.position.set(hx, pcbY + T / 2 + 0.45, hz);
    group.add(screw);
  }

  // DOIT ESPC3-12 RF Module: Black antenna PCB + Brushed Metal Shield
  const rfSub = new THREE.Mesh(new THREE.BoxGeometry(16.0, 0.9, 24.0), darkIcMat);
  rfSub.position.set(0, pcbY + T / 2 + 0.45, -17.0);
  rfSub.castShadow = true;
  group.add(rfSub);

  const shieldTex = createRfShieldTexture();
  const shieldMats = [
    silverMat,
    silverMat,
    new THREE.MeshStandardMaterial({ map: shieldTex, metalness: 0.78, roughness: 0.28 }),
    silverMat,
    silverMat,
    silverMat,
  ];
  const shield = new THREE.Mesh(new THREE.BoxGeometry(15.2, 2.8, 16.2), shieldMats);
  shield.position.set(0, pcbY + T / 2 + 0.9 + 1.4, -13.2);
  shield.castShadow = true;
  group.add(shield);

  // Left & Right 8-Pin 2.54mm Plated Header Pads (tiny gold rings + pins)
  for (let i = 0; i < 8; i++) {
    const z = -22.2 + i * 2.54;
    for (const sx of [-13.2, 13.2]) {
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.25, 12), silverMat);
      collar.position.set(sx, pcbY + T / 2 + 0.12, z);
      group.add(collar);
      const pin = new THREE.Mesh(new THREE.BoxGeometry(0.55, 4.2, 0.55), goldMat);
      pin.position.set(sx, pcbY + T / 2 + 2.1, z);
      group.add(pin);
    }
  }

  // Middle-Left LCD 8P FPC + Sensor 6P FPC (with black flip latch!)
  const lcdFpc = new THREE.Mesh(new THREE.BoxGeometry(4.4, 2.0, 7.2), creamMat);
  lcdFpc.position.set(-13.0, pcbY + T / 2 + 1.0, 1.5);
  lcdFpc.castShadow = true;
  group.add(lcdFpc);
  const lcdLatch = new THREE.Mesh(new THREE.BoxGeometry(1.4, 2.2, 5.8), latchMat);
  lcdLatch.position.set(-10.8, pcbY + T / 2 + 1.1, 1.5);
  group.add(lcdLatch);

  const sensorFpc = new THREE.Mesh(new THREE.BoxGeometry(4.4, 2.1, 9.2), creamMat);
  sensorFpc.position.set(-13.0, pcbY + T / 2 + 1.05, 11.2);
  sensorFpc.castShadow = true;
  group.add(sensorFpc);
  const sensorLatch = new THREE.Mesh(new THREE.BoxGeometry(1.7, 2.3, 8.0), latchMat);
  sensorLatch.position.set(-14.6, pcbY + T / 2 + 1.15, 11.2);
  group.add(sensorLatch);

  // Middle-Right Touch 14P FPC + BAT SH1.25-2P white housing
  const touchFpc = new THREE.Mesh(new THREE.BoxGeometry(4.5, 2.0, 12.2), creamMat);
  touchFpc.position.set(13.0, pcbY + T / 2 + 1.0, 3.8);
  touchFpc.castShadow = true;
  group.add(touchFpc);

  const batConn = new THREE.Mesh(new THREE.BoxGeometry(4.4, 3.2, 5.6), creamMat);
  batConn.position.set(13.0, pcbY + T / 2 + 1.6, 13.8);
  batConn.castShadow = true;
  group.add(batConn);

  // Center CH343P QFN + LDO + SMD passives
  const ch343p = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.9, 4.0), darkIcMat);
  ch343p.position.set(0, pcbY + T / 2 + 0.45, 0.4);
  group.add(ch343p);
  const ldo = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.1, 2.4), darkIcMat);
  ldo.position.set(0, pcbY + T / 2 + 0.55, 10.6);
  group.add(ldo);

  // Glowing 3D SMD LEDs: PWR (green), BLK (cyan), TXD (red)
  const pwrLedMat = new THREE.MeshStandardMaterial({
    color: 0x14532d,
    emissive: 0x22c55e,
    emissiveIntensity: 0.08,
    roughness: 0.25,
  });
  const pwrLed = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.75, 1.1), pwrLedMat);
  pwrLed.position.set(6.8, pcbY + T / 2 + 0.38, 19.6);
  group.add(pwrLed);

  const blkLedMat = new THREE.MeshStandardMaterial({
    color: 0x0c4a6e,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.05,
    roughness: 0.25,
  });
  const blkLed = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.75, 1.5), blkLedMat);
  blkLed.position.set(-8.6, pcbY + T / 2 + 0.38, 1.5);
  group.add(blkLed);

  const txdLedMat = new THREE.MeshStandardMaterial({
    color: 0x7f1d1d,
    emissive: 0xef4444,
    emissiveIntensity: 0.05,
    roughness: 0.25,
  });
  const txdLed = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.7, 1.0), txdLedMat);
  txdLed.position.set(-5.0, pcbY + T / 2 + 0.35, 5.4);
  group.add(txdLed);

  // Bottom-center Metallic USB Type-C Receptacle (overhanging slightly)
  const usbcShell = new THREE.Mesh(new THREE.BoxGeometry(9.0, 3.2, 7.6), silverMat);
  usbcShell.position.set(0, pcbY + T / 2 + 1.6, H / 2 - 2.6);
  usbcShell.castShadow = true;
  group.add(usbcShell);
  const usbcCavity = new THREE.Mesh(new THREE.BoxGeometry(7.2, 1.7, 1.2), darkIcMat);
  usbcCavity.position.set(0, pcbY + T / 2 + 1.6, H / 2 + 0.7);
  group.add(usbcCavity);

  // Underside PORT A Grove HY2.0-4P receptacle
  const groveBack = new THREE.Mesh(new THREE.BoxGeometry(10.8, 4.0, 7.4), creamMat);
  groveBack.position.set(0, STANDOFF_H - 2.0, H / 2 - 5.2);
  groveBack.castShadow = true;
  group.add(groveBack);

  // Interactive 3D Tactile Switches: RST (bottom-left) & BOT (bottom-right)
  const makeTactileButton = (x: number, btn: 'rst' | 'boot') => {
    const baseY = pcbY + T / 2;
    const housing = new THREE.Mesh(new THREE.BoxGeometry(4.6, 1.5, 3.8), silverMat);
    housing.position.set(x, baseY + 0.75, H / 2 - 3.6);
    housing.castShadow = true;
    housing.userData = { hitKind: 'button', boardId, button: btn };
    group.add(housing);

    const capMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      emissive: 0x38bdf8,
      emissiveIntensity: 0,
      roughness: 0.32,
    });
    const capRestY = baseY + 1.85;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 1.4, 1.1, 20), capMat);
    cap.position.set(x, capRestY, H / 2 - 3.6);
    cap.castShadow = true;
    cap.userData = { hitKind: 'button', boardId, button: btn };
    group.add(cap);

    // Subtle larger invisible hitbox so clicking the 3D button feels effortless
    const hitBox = new THREE.Mesh(
      new THREE.BoxGeometry(6.8, 3.8, 6.2),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    hitBox.position.set(x, baseY + 1.6, H / 2 - 3.6);
    hitBox.userData = { hitKind: 'button', boardId, button: btn };
    group.add(hitBox);

    return { cap, capMat, capRestY };
  };

  const rstBtn = makeTactileButton(-10.4, 'rst');
  const bootBtn = makeTactileButton(10.4, 'boot');

  tagSubtree(group, { hitKind: 'board', boardId });

  const anchors: Record<string, THREE.Vector3> = {
    FPC2: new THREE.Vector3(-15.4, pcbY + T / 2 + 1.0, 11.2),
    GROVE: new THREE.Vector3(0, STANDOFF_H - 1.8, H / 2 + 0.5),
    HEADER_LEFT_PWR: new THREE.Vector3(-13.2, pcbY + T / 2 + 3.2, -22.2 + 6.5 * 2.54),
    HEADER_RIGHT_I2C: new THREE.Vector3(13.2, pcbY + T / 2 + 3.2, -22.2 + 4.5 * 2.54),
  };

  return {
    group,
    anchors,
    setButtonDepth: (button, pressed) => {
      const target = button === 'rst' ? rstBtn : bootBtn;
      target.cap.position.y = pressed ? target.capRestY - 0.65 : target.capRestY;
      target.capMat.emissiveIntensity = pressed ? 0.55 : 0;
    },
    setLeds: ({ powered, blk, txdPulse }) => {
      pwrLedMat.emissiveIntensity = powered ? 2.2 : 0.05;
      pwrLedMat.color.setHex(powered ? 0x4ade80 : 0x14532d);
      blkLedMat.emissiveIntensity = powered && blk ? 2.4 : 0.05;
      blkLedMat.color.setHex(powered && blk ? 0x38bdf8 : 0x0c4a6e);
      txdLedMat.emissiveIntensity = powered && txdPulse ? 2.5 : 0.05;
      txdLedMat.color.setHex(powered && txdPulse ? 0xf87171 : 0x7f1d1d);
    },
    dispose: () => disposeGroup(group),
  };
}

// ── 2. Spark-C3 (ESP01-C3, 14.4 × 24.6 × 1.2 mm) ────────────────────────────
export function createSparkC3Board3D(boardId: string): Board3DHandle {
  const group = new THREE.Group();
  // Gently scaled ×1.25 for crisp desk ergonomics alongside 40×24mm Grove modules
  const W = 18.0;
  const H = 30.8;
  const T = 1.4;
  const PIN_BASE_H = 5.4;
  const pcbY = PIN_BASE_H + T / 2;

  const goldMat = new THREE.MeshStandardMaterial({ color: 0xd4af37, metalness: 0.88, roughness: 0.22 });
  const silverMat = new THREE.MeshStandardMaterial({ color: 0xd4d4d8, metalness: 0.85, roughness: 0.26 });
  const darkIcMat = new THREE.MeshStandardMaterial({ color: 0x16181d, roughness: 0.55, metalness: 0.12 });
  const headerBlack = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.6 });

  const topTex = createSparkC3TopTexture();
  const pcb = new THREE.Mesh(new THREE.BoxGeometry(W, T, H), makeStandardPcbMaterials(topTex));
  pcb.position.y = pcbY;
  pcb.castShadow = true;
  pcb.receiveShadow = true;
  group.add(pcb);

  // Downward 2×4 2.54mm male header block + 8 gold pins
  const shroud = new THREE.Mesh(new THREE.BoxGeometry(12.2, 2.4, 6.2), headerBlack);
  shroud.position.set(0, PIN_BASE_H - 1.2, 10.0);
  shroud.castShadow = true;
  group.add(shroud);

  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 4; col++) {
      const px = -4.5 + col * 3.0;
      const pz = 8.4 + row * 3.2;
      const pin = new THREE.Mesh(new THREE.BoxGeometry(0.65, PIN_BASE_H + T + 1.0, 0.65), goldMat);
      pin.position.set(px, (PIN_BASE_H + T + 1.0) / 2, pz);
      group.add(pin);
    }
  }

  // Gold IPEX1 U.FL connector
  const ipexBase = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.6, 2.8), new THREE.MeshStandardMaterial({ color: 0xf5f0e1, roughness: 0.5 }));
  ipexBase.position.set(-3.8, pcbY + T / 2 + 0.3, -6.2);
  group.add(ipexBase);
  const ipexRing = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.05, 0.9, 18), goldMat);
  ipexRing.position.set(-3.8, pcbY + T / 2 + 0.9, -6.2);
  group.add(ipexRing);

  // 40MHz Crystal
  const xtal = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.85, 1.8), silverMat);
  xtal.position.set(-1.2, pcbY + T / 2 + 0.42, -3.5);
  group.add(xtal);

  // Blue USR LED (IO18) & Red PWR LED
  const usrLedMat = new THREE.MeshStandardMaterial({
    color: 0x1e3a8a,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.05,
    roughness: 0.25,
  });
  const usrLed = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.7, 1.8), usrLedMat);
  usrLed.position.set(1.2, pcbY + T / 2 + 0.35, -6.0);
  group.add(usrLed);

  const pwrLedMat = new THREE.MeshStandardMaterial({
    color: 0x7f1d1d,
    emissive: 0xef4444,
    emissiveIntensity: 0.05,
    roughness: 0.25,
  });
  const pwrLed = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.7, 1.8), pwrLedMat);
  pwrLed.position.set(4.4, pcbY + T / 2 + 0.35, -6.0);
  group.add(pwrLed);

  // ESP32-C3 QFN-32 (left) + 25Q32 SOP-8 Flash (right)
  const qfn = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.95, 5.6), darkIcMat);
  qfn.position.set(-3.8, pcbY + T / 2 + 0.48, 1.2);
  qfn.castShadow = true;
  group.add(qfn);

  const flash = new THREE.Mesh(new THREE.BoxGeometry(6.0, 1.45, 5.2), darkIcMat);
  flash.position.set(3.8, pcbY + T / 2 + 0.72, 1.0);
  flash.castShadow = true;
  group.add(flash);

  tagSubtree(group, { hitKind: 'board', boardId });

  const anchors: Record<string, THREE.Vector3> = {
    HEADER_2X4: new THREE.Vector3(0, pcbY + T / 2 + 0.8, 10.0),
    GROVE: new THREE.Vector3(6.8, pcbY, 10.0),
    FPC2: new THREE.Vector3(-7.0, pcbY, 10.0),
  };

  return {
    group,
    anchors,
    setButtonDepth: () => {},
    setLeds: ({ powered, usr }) => {
      pwrLedMat.emissiveIntensity = powered ? 2.2 : 0.05;
      pwrLedMat.color.setHex(powered ? 0xf87171 : 0x7f1d1d);
      usrLedMat.emissiveIntensity = powered && usr ? 2.6 : 0.05;
      usrLedMat.color.setHex(powered && usr ? 0x38bdf8 : 0x1e3a8a);
    },
    dispose: () => disposeGroup(group),
  };
}

// ── 3. Grove + Pmod Integrated Sensor Modules (40 × 24 × 1.6 mm) ────────────
export function createGroveModule3D(
  componentId: string,
  metadataId: 'yy-imu-module' | 'yy-bme690-module' | 'yy-svm41-module',
): Module3DHandle {
  const group = new THREE.Group();
  const W = 40.0;
  const H = 24.0;
  const T = 1.6;
  const pcbY = 1.2 + T / 2;

  const goldMat = new THREE.MeshStandardMaterial({ color: 0xd4af37, metalness: 0.88, roughness: 0.22 });
  const silverMat = new THREE.MeshStandardMaterial({ color: 0xd4d4d8, metalness: 0.86, roughness: 0.24 });
  const darkIcMat = new THREE.MeshStandardMaterial({ color: 0x16181d, roughness: 0.55, metalness: 0.12 });
  const creamMat = new THREE.MeshStandardMaterial({ color: 0xeee5ce, roughness: 0.5, metalness: 0.04 });

  const topTex = createGroveModuleTopTexture(metadataId);
  const pcb = new THREE.Mesh(new THREE.BoxGeometry(W, T, H), makeStandardPcbMaterials(topTex));
  pcb.position.y = pcbY;
  pcb.castShadow = true;
  pcb.receiveShadow = true;
  group.add(pcb);

  // Selection outline ring around PCB
  const selRingMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0,
  });
  const selRing = new THREE.Mesh(new THREE.BoxGeometry(W + 1.6, 0.3, H + 1.6), selRingMat);
  selRing.position.y = 0.2;
  group.add(selRing);

  // 4 corner mounting hole collars (32 × 16 mm)
  const collarMat = metadataId === 'yy-imu-module' ? silverMat : goldMat;
  for (const [hx, hz] of [
    [-16, -8],
    [16, -8],
    [-16, 8],
    [16, 8],
  ]) {
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(2.0, 2.0, T + 0.25, 16), collarMat);
    ring.position.set(hx, pcbY, hz);
    group.add(ring);
    const hole = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.25, T + 0.35, 14), darkIcMat);
    hole.position.set(hx, pcbY, hz);
    group.add(hole);
  }

  // Left & Right 3D Grove HY2.0-4P Sockets (10.2 × 8.5 × 5.4 mm)
  for (const side of [-1, 1]) {
    const groveBox = new THREE.Mesh(new THREE.BoxGeometry(7.2, 5.2, 11.4), creamMat);
    groveBox.position.set(side * (W / 2 - 3.2), pcbY + T / 2 + 2.6, 0);
    groveBox.castShadow = true;
    group.add(groveBox);

    const cavity = new THREE.Mesh(new THREE.BoxGeometry(2.2, 3.4, 9.2), new THREE.MeshStandardMaterial({ color: 0xbdb396, roughness: 0.7 }));
    cavity.position.set(side * (W / 2 - 0.5), pcbY + T / 2 + 2.5, 0);
    group.add(cavity);
  }

  // Bottom 6P Pmod gold collars
  for (let i = 0; i < 6; i++) {
    const px = -7.3 + i * 2.92;
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 0.25, 12), collarMat);
    pad.position.set(px, pcbY + T / 2 + 0.12, 8.2);
    group.add(pad);
  }

  // Top-left Red Power SMD LED
  const pwrLedMat = new THREE.MeshStandardMaterial({
    color: 0x7f1d1d,
    emissive: 0xef4444,
    emissiveIntensity: 0.08,
    roughness: 0.25,
  });
  const pwrLed = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.7, 1.0), pwrLedMat);
  pwrLed.position.set(-10.8, pcbY + T / 2 + 0.35, -9.2);
  group.add(pwrLed);

  // Module-specific 3D chips & interactive switch
  let svmKnob: THREE.Mesh | null = null;
  let bmePad76: THREE.Mesh | null = null;
  let bmePad77: THREE.Mesh | null = null;

  if (metadataId === 'yy-imu-module') {
    const bmi270 = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.9, 2.8), darkIcMat);
    bmi270.position.set(-0.5, pcbY + T / 2 + 0.45, -1.0);
    group.add(bmi270);
    const bmm150 = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.8, 2.0), silverMat);
    bmm150.position.set(6.4, pcbY + T / 2 + 0.4, -0.6);
    group.add(bmm150);
    for (const sz of [-4.2, -1.2, 1.8]) {
      const fet = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.95, 1.5), darkIcMat);
      fet.position.set(-6.8, pcbY + T / 2 + 0.48, sz);
      group.add(fet);
    }
  } else if (metadataId === 'yy-bme690-module') {
    const lid = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.15, 3.4), silverMat);
    lid.position.set(2.2, pcbY + T / 2 + 0.58, -7.8);
    lid.castShadow = true;
    group.add(lid);
    const vent = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.15, 12), darkIcMat);
    vent.position.set(1.4, pcbY + T / 2 + 1.18, -7.1);
    group.add(vent);

    for (const sz of [-4.4, -1.6, 1.2]) {
      const fet = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.95, 1.5), darkIcMat);
      fet.position.set(-5.2, pcbY + T / 2 + 0.48, sz);
      group.add(fet);
    }

    bmePad77 = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.65, 0.3, 12), silverMat.clone());
    bmePad77.position.set(0.0, pcbY + T / 2 + 0.15, -1.1);
    group.add(bmePad77);
    bmePad76 = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.65, 0.3, 12), goldMat.clone());
    bmePad76.position.set(0.0, pcbY + T / 2 + 0.15, 0.9);
    group.add(bmePad76);
  } else {
    // SVM41: SHT41 + SGP41 + STM32 TSSOP-20 + Clickable Yellow SW1 DIP Switch
    const sht41 = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.7, 1.8), darkIcMat);
    sht41.position.set(5.0, pcbY + T / 2 + 0.35, -9.0);
    group.add(sht41);

    const sgp41 = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.0, 2.8), new THREE.MeshStandardMaterial({ color: 0x52525b, metalness: 0.7, roughness: 0.35 }));
    sgp41.position.set(5.0, pcbY + T / 2 + 0.5, -1.6);
    group.add(sgp41);
    const ptfe = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.65, 0.15, 14), new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.6 }));
    ptfe.position.set(5.0, pcbY + T / 2 + 1.02, -1.6);
    group.add(ptfe);

    const mcu = new THREE.Mesh(new THREE.BoxGeometry(6.6, 1.2, 4.4), darkIcMat);
    mcu.position.set(-1.6, pcbY + T / 2 + 0.6, -1.4);
    mcu.castShadow = true;
    group.add(mcu);

    // Interactive Yellow 1-bit DIP switch (SW1)
    const swBody = new THREE.Mesh(
      new THREE.BoxGeometry(5.6, 1.8, 2.6),
      new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.5 }),
    );
    swBody.position.set(4.8, pcbY + T / 2 + 0.9, 3.0);
    swBody.userData = { hitKind: 'svm41-switch', componentId };
    group.add(swBody);

    svmKnob = new THREE.Mesh(
      new THREE.BoxGeometry(1.7, 1.2, 1.5),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.35 }),
    );
    svmKnob.position.set(5.8, pcbY + T / 2 + 2.0, 3.0);
    svmKnob.userData = { hitKind: 'svm41-switch', componentId };
    group.add(svmKnob);
  }

  tagSubtree(group, { hitKind: 'module', componentId });

  const anchors: Record<string, THREE.Vector3> = {
    LEFT_GROVE: new THREE.Vector3(-W / 2 - 0.5, pcbY + T / 2 + 2.5, 0),
    RIGHT_GROVE: new THREE.Vector3(W / 2 + 0.5, pcbY + T / 2 + 2.5, 0),
    PMOD: new THREE.Vector3(1.5, pcbY + T / 2 + 0.8, 8.2),
  };

  return {
    group,
    anchors,
    setVisualState: ({ powered, detached, selected, protocol, address }) => {
      const lit = powered && !detached;
      pwrLedMat.emissiveIntensity = lit ? 2.2 : 0.04;
      pwrLedMat.color.setHex(lit ? 0xf87171 : 0x450a0a);
      selRingMat.opacity = selected ? 0.85 : detached ? 0.45 : 0;
      selRingMat.color.setHex(detached ? 0xef4444 : 0x38bdf8);

      if (svmKnob && protocol) {
        svmKnob.position.x = protocol === 'uart' ? 3.8 : 5.8;
      }
      if (bmePad76 && bmePad77 && address) {
        const is77 = address === '0x77';
        (bmePad77.material as THREE.MeshStandardMaterial).color.setHex(is77 ? 0xd4af37 : 0x94a3b8);
        (bmePad76.material as THREE.MeshStandardMaterial).color.setHex(is77 ? 0x94a3b8 : 0xd4af37);
      }
    },
    dispose: () => disposeGroup(group),
  };
}

// ── 4. Flexible Polyimide Lollipop FPC Probes (SHT30 / SHT40 / OPT3001) ────
export function createFpcProbe3D(
  componentId: string,
  metadataId: 'yy-fpc-sht30' | 'yy-fpc-sht40' | 'yy-fpc-opt3001',
): Module3DHandle {
  const group = new THREE.Group();
  const LEN = 34.0;
  const NECK_W = 5.0;
  const HEAD_R = 4.6;
  const T = 0.55;
  const baseY = 5.2;

  const label =
    metadataId === 'yy-fpc-opt3001'
      ? 'FPC-OPT3001'
      : metadataId === 'yy-fpc-sht40'
        ? 'FPC-SHT40'
        : 'FPC-SHT30';

  const flexTex = createFpcFlexTexture(label);
  const piMat = new THREE.MeshStandardMaterial({
    map: flexTex,
    roughness: 0.36,
    metalness: 0.16,
  });
  const piDarkMat = new THREE.MeshStandardMaterial({
    color: 0x3b1c06,
    roughness: 0.65,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    metalness: 0.9,
    roughness: 0.2,
  });

  // Slender flexible polyimide ribbon neck
  const neck = new THREE.Mesh(new THREE.BoxGeometry(LEN - 10, T, NECK_W), piMat);
  neck.position.set(0, baseY, 0);
  neck.castShadow = true;
  group.add(neck);

  // Circular lollipop sensor head on the LEFT (-X)
  const head = new THREE.Mesh(new THREE.CylinderGeometry(HEAD_R, HEAD_R, T + 0.15, 28), piMat);
  head.position.set(-(LEN / 2 - 4), baseY, 0);
  head.castShadow = true;
  group.add(head);
  // Dark PI stiffener disc underneath
  const stiffener = new THREE.Mesh(new THREE.CylinderGeometry(HEAD_R - 0.3, HEAD_R - 0.3, 0.35, 24), piDarkMat);
  stiffener.position.set(-(LEN / 2 - 4), baseY - 0.35, 0);
  group.add(stiffener);

  // Sensor IC on head
  if (metadataId === 'yy-fpc-opt3001') {
    const glass = new THREE.Mesh(
      new THREE.BoxGeometry(3.4, 0.9, 3.4),
      new THREE.MeshPhysicalMaterial({
        color: 0xd97706,
        roughness: 0.12,
        metalness: 0.1,
        transmission: 0.45,
        transparent: true,
        opacity: 0.9,
      }),
    );
    glass.position.set(-(LEN / 2 - 4), baseY + 0.55, 0);
    group.add(glass);
  } else {
    const chip = new THREE.Mesh(
      new THREE.BoxGeometry(3.2, 0.9, 3.2),
      new THREE.MeshStandardMaterial({ color: 0x1c1917, roughness: 0.5 }),
    );
    chip.position.set(-(LEN / 2 - 4), baseY + 0.55, 0);
    group.add(chip);
    const dot = new THREE.Mesh(
      new THREE.CylinderGeometry(0.65, 0.65, 0.15, 14),
      new THREE.MeshStandardMaterial({ color: 0xe7e5e4, roughness: 0.6 }),
    );
    dot.position.set(-(LEN / 2 - 4), baseY + 1.02, 0);
    group.add(dot);
  }

  // Right-end FPC-05F-6PH20 stiffened gold-finger connector tab (+X)
  const tab = new THREE.Mesh(new THREE.BoxGeometry(7.2, T + 0.25, 8.6), piDarkMat);
  tab.position.set(LEN / 2 - 2.4, baseY, 0);
  tab.castShadow = true;
  group.add(tab);

  for (let i = 0; i < 6; i++) {
    const fz = -3.25 + i * 1.3;
    const finger = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.18, 0.72), goldMat);
    finger.position.set(LEN / 2 - 1.6, baseY + T / 2 + 0.16, fz);
    group.add(finger);
  }

  // Selection / detached halo around lollipop head
  const haloMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0 });
  const halo = new THREE.Mesh(new THREE.RingGeometry(HEAD_R + 0.6, HEAD_R + 1.4, 28), haloMat);
  halo.rotation.x = -Math.PI / 2;
  halo.position.set(-(LEN / 2 - 4), baseY - 0.1, 0);
  group.add(halo);

  tagSubtree(group, { hitKind: 'module', componentId });

  const anchors: Record<string, THREE.Vector3> = {
    FPC_TAB: new THREE.Vector3(LEN / 2 + 1.2, baseY, 0),
  };

  return {
    group,
    anchors,
    setVisualState: ({ detached, selected }) => {
      haloMat.opacity = selected ? 0.9 : detached ? 0.6 : 0;
      haloMat.color.setHex(detached ? 0xef4444 : 0x38bdf8);
    },
    dispose: () => disposeGroup(group),
  };
}
