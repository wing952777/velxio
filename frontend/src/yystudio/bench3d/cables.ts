/**
 * 3D physical cable & plug builder for YYStudio's Three.js workbench.
 *
 * Groups individual Velxio wires between two hardware items into realistic
 * 4-conductor colored Grove HY2.0-4P cables or DuPont jumper bundles with
 * smooth 3D catenary arcs (`CatmullRomCurve3` + `TubeGeometry`), molded 3D
 * connector plugs, and live I²C/UART data-pulse indicators.
 */

import * as THREE from 'three';

export interface CableBundleSpec {
  id: string;
  fromId: string;
  toId: string;
  fromPoint: THREE.Vector3;
  toPoint: THREE.Vector3;
  fromNormal: THREE.Vector3;
  toNormal: THREE.Vector3;
  colors: string[];
  style: 'grove' | 'jumper';
  detached: boolean;
  /** Target module componentId whose bus activity drives this cable's pulse */
  peerModuleId: string;
}

export interface CableBundle3D {
  group: THREE.Group;
  pulseMesh: THREE.Mesh;
  pulseMat: THREE.MeshBasicMaterial;
  curve: THREE.CatmullRomCurve3;
  peerModuleId: string;
  detached: boolean;
  dispose: () => void;
}

const DEFAULT_GROVE_COLORS = ['#334155', '#ef4444', '#eab308', '#22c55e'];

function parseHexColor(css: string, fallback: number): number {
  const m = /^#([0-9a-f]{6})$/i.exec(css.trim());
  if (m) return Number.parseInt(m[1], 16);
  return fallback;
}

export function createCableBundle3D(spec: CableBundleSpec): CableBundle3D {
  const group = new THREE.Group();
  const colors = spec.colors.length ? spec.colors.slice(0, 5) : DEFAULT_GROVE_COLORS;
  const count = colors.length;

  // When detached, retract the destination plug back along its normal & slightly curl away
  const start = spec.fromPoint.clone();
  const end = spec.detached
    ? spec.toPoint.clone().addScaledVector(spec.toNormal, 9.5).add(new THREE.Vector3(0, 1.4, 3.2))
    : spec.toPoint.clone();

  const p1 = start.clone().addScaledVector(spec.fromNormal, 10);
  const p2 = end.clone().addScaledVector(spec.toNormal, 10);

  // Midpoint rests gracefully near the ESD mat (y ~ 2.4 mm) for physical realism
  const mid = start.clone().lerp(end, 0.5);
  mid.y = Math.max(2.0, Math.min(start.y, end.y) * 0.45 + 1.2);
  if (Math.abs(start.z - end.z) < 6 && Math.abs(start.x - end.x) > 35) {
    mid.z += 5.5;
  }

  const centerCurve = new THREE.CatmullRomCurve3([start, p1, mid, p2, end]);

  // Perpendicular ribbon spread axis on the XZ plane
  const dir = end.clone().sub(start);
  const perp = new THREE.Vector3(-dir.z, 0, dir.x);
  if (perp.lengthSq() < 0.001) perp.set(0, 0, 1);
  perp.normalize();

  const strandRadius = spec.style === 'grove' ? 0.42 : 0.36;
  const spacing = spec.style === 'grove' ? 1.15 : 1.0;

  for (let i = 0; i < count; i++) {
    const offset = (i - (count - 1) / 2) * spacing;
    const pts = [start, p1, mid, p2, end].map((pt, idx) => {
      const c = pt.clone();
      // Keep ends spread neatly across the plug width; slightly tighter at midpoint
      const spreadScale = idx === 2 ? 0.85 : 1.0;
      c.addScaledVector(perp, offset * spreadScale);
      return c;
    });
    const curve = new THREE.CatmullRomCurve3(pts);
    const geom = new THREE.TubeGeometry(curve, 28, strandRadius, 8, false);
    const mat = new THREE.MeshStandardMaterial({
      color: parseHexColor(colors[i], 0x94a3b8),
      roughness: spec.detached ? 0.72 : 0.46,
      metalness: 0.05,
      transparent: spec.detached,
      opacity: spec.detached ? 0.55 : 1,
    });
    const tube = new THREE.Mesh(geom, mat);
    tube.castShadow = true;
    tube.userData = { hitKind: 'cable', componentId: spec.peerModuleId };
    group.add(tube);
  }

  // Molded 3D plugs at each end (cream Grove HY2.0-4P or charcoal DuPont shroud)
  const plugColor = spec.style === 'grove' ? 0xf3ebd6 : 0x1e293b;
  const plugMat = new THREE.MeshStandardMaterial({
    color: plugColor,
    roughness: 0.48,
    metalness: 0.05,
  });

  const addPlug = (pos: THREE.Vector3, normal: THREE.Vector3, isDetachedEnd: boolean) => {
    const plug = new THREE.Mesh(
      new THREE.BoxGeometry(4.6, 3.6, Math.max(4.4, count * spacing + 1.8)),
      isDetachedEnd
        ? new THREE.MeshStandardMaterial({
            color: plugColor,
            emissive: 0xef4444,
            emissiveIntensity: 0.25,
            roughness: 0.5,
          })
        : plugMat,
    );
    plug.position.copy(pos).addScaledVector(normal, 1.5);
    const angle = Math.atan2(normal.x, normal.z);
    plug.rotation.y = angle + Math.PI / 2;
    plug.castShadow = true;
    plug.userData = { hitKind: 'cable', componentId: spec.peerModuleId };
    group.add(plug);
  };

  addPlug(start, spec.fromNormal, false);
  addPlug(end, spec.toNormal, spec.detached);

  // Live animated bus-activity pulse bead traveling along the cable
  const pulseMat = new THREE.MeshBasicMaterial({
    color: 0x4ade80,
    transparent: true,
    opacity: 0,
  });
  const pulseMesh = new THREE.Mesh(new THREE.SphereGeometry(1.15, 12, 12), pulseMat);
  pulseMesh.position.copy(mid);
  group.add(pulseMesh);

  return {
    group,
    pulseMesh,
    pulseMat,
    curve: centerCurve,
    peerModuleId: spec.peerModuleId,
    detached: spec.detached,
    dispose: () => {
      group.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry?.dispose();
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          mats.forEach((m) => m?.dispose());
        }
      });
    },
  };
}
