/**
 * YYBench3D — Interactive Three.js 3D Hardware Workbench for YYStudio Velxio Fork.
 *
 * Features:
 * - True-scale millimeter 3D PBR boards (C003 V3 & Spark-C3) and 6 sensor modules
 * - Pressable 3D tactile buttons (`RST` & `BOT` on C003) with physical key travel
 *   wired straight to live ESP-EMU hardware reset & GPIO9 input
 * - Clickable 3D `SW1` DIP switch on SVM41 (`I2C ↔ UART`)
 * - Mid-simulation live hot-unplug & hot-replug of any electronic module:
 *   slides the module physically out of its connector, retracts its 3D cable plug,
 *   cuts its onboard power LED, and immediately sends `part_detach` / `part_attach`
 *   (+ `powerCycle()`) to the running browser ESP-EMU worker
 * - Live I²C/UART data-pulse animation on cables (green ACK / red NACK) and
 *   embedded sensor stimulus sliders so you can interact entirely inside 3D view
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  useSimulatorStore,
  getEsp32Bridge,
} from '../../store/useSimulatorStore';
import { useBoardLedStore } from '../../store/useBoardLedStore';
import { dispatchSensorUpdate, getLastSensorValues } from '../../simulation/SensorUpdateRegistry';
import { getYYModuleSpec, YY_SENSOR_CONTROLS } from '../catalog';
import { EspEmuBridge } from '../EspEmuBridge';
import { useYYBenchStore } from '../benchStore';
import { createEsdMatTexture } from './textures';
import {
  createC003Board3D,
  createFpcProbe3D,
  createGroveModule3D,
  createSparkC3Board3D,
  type Board3DHandle,
  type Module3DHandle,
} from './models';
import { createCableBundle3D, type CableBundle3D } from './cables';

interface Module3DPlacement {
  id: string;
  metadataId: string;
  pluggedPos: THREE.Vector3;
  pullDir: THREE.Vector3;
  isFpcDirectOnC003: boolean;
}

const FPC_IDS = new Set(['yy-fpc-sht30', 'yy-fpc-sht40', 'yy-fpc-opt3001']);
const EMPTY_BUTTON_STATE = Object.freeze({ rst: false, boot: false });

function computeBenchPlacements(
  boardId: string,
  boardKind: string,
  boardX: number,
  boardY: number,
  components: Array<{ id: string; metadataId: string; x: number; y: number }>,
  wires: Array<{ start: { componentId: string; pinName: string }; end: { componentId: string; pinName: string } }>,
): Module3DPlacement[] {
  const result: Module3DPlacement[] = [];
  let rightColIndex = 0;
  let leftFallbackIndex = 0;

  // Sort deterministically left-to-right, top-to-bottom for clean desk arrangement
  const sorted = [...components].sort((a, b) => a.x - b.x || a.y - b.y);

  for (const comp of sorted) {
    const isFpc = FPC_IDS.has(comp.metadataId);
    const wiredToFpc2 =
      boardKind === 'esp32-c3-tft-devkit' &&
      isFpc &&
      wires.some(
        (w) =>
          (w.start.componentId === boardId && w.start.pinName.startsWith('FPC_') && w.end.componentId === comp.id) ||
          (w.end.componentId === boardId && w.end.pinName.startsWith('FPC_') && w.start.componentId === comp.id),
      );

    if (wiredToFpc2 && leftFallbackIndex === 0) {
      // Plug the amber FPC tab directly inside C003's left Sensor FPC2 black latch!
      result.push({
        id: comp.id,
        metadataId: comp.metadataId,
        pluggedPos: new THREE.Vector3(-31.8, 0, 11.2),
        pullDir: new THREE.Vector3(-1, 0, 0),
        isFpcDirectOnC003: true,
      });
      leftFallbackIndex++;
      continue;
    }

    if (isFpc) {
      const zOff = (leftFallbackIndex - 0.5) * 18;
      result.push({
        id: comp.id,
        metadataId: comp.metadataId,
        pluggedPos: new THREE.Vector3(-42, 0, 10 + zOff),
        pullDir: new THREE.Vector3(-1, 0, 0),
        isFpcDirectOnC003: false,
      });
      leftFallbackIndex++;
      continue;
    }

    // Grove 40×24 mm sensor modules arranged neatly to the right of the board
    const dx = comp.x - boardX;
    const dy = comp.y - boardY;
    const col = dx > 400 ? 1 : rightColIndex > 0 && Math.abs(dy) < 70 ? 1 : 0;
    const row = col === 1 ? (dy > 130 ? 1 : 0) : Math.floor(rightColIndex / 2);

    const xMm = 54 + col * 54;
    const zMm = row === 0 ? (dy < 80 ? -8 : 6) : 26;

    result.push({
      id: comp.id,
      metadataId: comp.metadataId,
      pluggedPos: new THREE.Vector3(xMm, 0, zMm),
      pullDir: new THREE.Vector3(1, 0, 0.15).normalize(),
      isFpcDirectOnC003: false,
    });
    rightColIndex++;
  }

  return result;
}

type CameraPreset = 'iso' | 'top' | 'buttons';

export const YYBench3D: React.FC = () => {
  const mountRef = useRef<HTMLDivElement>(null);
  const boards = useSimulatorStore((s) => s.boards);
  const activeBoardId = useSimulatorStore((s) => s.activeBoardId);
  const components = useSimulatorStore((s) => s.components);
  const wires = useSimulatorStore((s) => s.wires);
  const updateComponent = useSimulatorStore((s) => s.updateComponent);
  const resetBoard = useSimulatorStore((s) => s.resetBoard);

  const activeBoard = boards.find((b) => b.id === activeBoardId) ?? boards[0];
  const boardId = activeBoard?.id ?? 'esp32-c3-tft-devkit';
  const boardKind = activeBoard?.boardKind ?? 'esp32-c3-tft-devkit';
  const running = Boolean(activeBoard?.running);

  const boardLeds = useBoardLedStore((s) => s.leds[boardId]);
  const detachedParts = useYYBenchStore((s) => s.detachedParts);
  const selectedPartId = useYYBenchStore((s) => s.selectedPartId);
  const lastBusActivity = useYYBenchStore((s) => s.lastBusActivity);
  const lastUartTxAt = useYYBenchStore((s) => s.lastUartTxAt[boardId] ?? 0);
  const buttonPressed = useYYBenchStore((s) => s.buttonPressed[boardId]) ?? EMPTY_BUTTON_STATE;

  const setSelectedPartId = useYYBenchStore((s) => s.setSelectedPartId);
  const togglePartDetached = useYYBenchStore((s) => s.togglePartDetached);
  const setButtonPressed = useYYBenchStore((s) => s.setButtonPressed);

  const [hoverHint, setHoverHint] = useState<string>('');
  const [sliderValues, setSliderValues] = useState<Record<string, number>>({});

  // Keep refs to Three.js scene objects so animations run at 60fps without React thrash
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const boardHandleRef = useRef<Board3DHandle | null>(null);
  const moduleHandlesRef = useRef<
    Map<
      string,
      {
        handle: Module3DHandle;
        placement: Module3DPlacement;
        currentOffset: number;
      }
    >
  >(new Map());
  const cablesRef = useRef<CableBundle3D[]>([]);
  const cameraGoalRef = useRef<{ pos: THREE.Vector3; target: THREE.Vector3 } | null>(null);

  // Sync slider values whenever selected module changes
  const selectedComp = useMemo(
    () => components.find((c) => c.id === selectedPartId) ?? null,
    [components, selectedPartId],
  );
  const selectedCtrl = selectedComp ? YY_SENSOR_CONTROLS[selectedComp.metadataId] : undefined;

  useEffect(() => {
    if (!selectedComp || !selectedCtrl) return;
    const live = getLastSensorValues(selectedComp.id) ?? {};
    const init: Record<string, number> = {};
    for (const c of selectedCtrl.controls) {
      const raw = live[c.key] ?? selectedComp.properties?.[c.key] ?? c.defaultValue;
      init[c.key] = typeof raw === 'number' ? raw : c.defaultValue;
    }
    setSliderValues(init);
  }, [selectedComp?.id, selectedComp?.metadataId]);

  const placements = useMemo(
    () =>
      computeBenchPlacements(
        boardId,
        boardKind,
        activeBoard?.x ?? 255,
        activeBoard?.y ?? 36,
        components,
        wires,
      ),
    [boardId, boardKind, activeBoard?.x, activeBoard?.y, components, wires],
  );

  // Helper: trigger board RST / BOT hardware signals
  const triggerBoardReset = () => {
    setButtonPressed(boardId, 'rst', true);
    const bridge = getEsp32Bridge(boardId);
    if (bridge instanceof EspEmuBridge && bridge.connected) {
      bridge.triggerHardwareReset();
    } else if (running) {
      resetBoard(boardId);
    }
    window.setTimeout(() => setButtonPressed(boardId, 'rst', false), 190);
  };

  const setBoardBootHeld = (held: boolean) => {
    setButtonPressed(boardId, 'boot', held);
    const bridge = getEsp32Bridge(boardId);
    if (bridge instanceof EspEmuBridge) {
      // BOOT button pulls GPIO9 LOW when pressed
      bridge.sendPinEvent(9, !held);
    }
  };

  const computeBounds = () => {
    let minX = -22;
    let maxX = 22;
    for (const pl of placements) {
      minX = Math.min(minX, pl.pluggedPos.x - 24);
      maxX = Math.max(maxX, pl.pluggedPos.x + 24);
    }
    const centerX = (minX + maxX) / 2;
    const spanX = Math.max(85, maxX - minX);
    return { centerX, spanX };
  };

  const moveCameraToPreset = (preset: CameraPreset) => {
    const { centerX, spanX } = computeBounds();
    const distScale = Math.max(1, spanX / 110);
    if (preset === 'top') {
      cameraGoalRef.current = {
        pos: new THREE.Vector3(centerX, 138 * distScale, 8),
        target: new THREE.Vector3(centerX, 2, 4),
      };
    } else if (preset === 'buttons') {
      cameraGoalRef.current = {
        pos: new THREE.Vector3(0, 26, 62),
        target: new THREE.Vector3(0, 5, 22),
      };
    } else {
      cameraGoalRef.current = {
        pos: new THREE.Vector3(centerX + 10, 94 * distScale, 102 * distScale),
        target: new THREE.Vector3(centerX, 3, 4),
      };
    }
  };

  // ── 1. Initialize Three.js Renderer, Studio Lighting, ESD Mat & OrbitControls ─
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0c1118);
    scene.fog = new THREE.Fog(0x0c1118, 220, 440);
    sceneRef.current = scene;

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 240);
    const camera = new THREE.PerspectiveCamera(38, width / height, 0.5, 600);
    camera.position.set(24, 92, 98);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.target.set(14, 3, 4);
    controls.minDistance = 28;
    controls.maxDistance = 240;
    controls.maxPolarAngle = Math.PI / 2 - 0.06;
    controls.update();
    controlsRef.current = controls;

    // Studio 3-point lighting for realistic PCB clearcoat & metallic RF shield sheen
    const hemi = new THREE.HemisphereLight(0xe2e8f0, 0x1e293b, 0.9);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.55);
    keyLight.position.set(55, 115, 65);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.near = 10;
    keyLight.shadow.camera.far = 280;
    keyLight.shadow.camera.left = -120;
    keyLight.shadow.camera.right = 150;
    keyLight.shadow.camera.top = 110;
    keyLight.shadow.camera.bottom = -110;
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x7dd3fc, 0.55);
    rimLight.position.set(-70, 50, -60);
    scene.add(rimLight);

    // ESD Anti-Static Silicone Soldering Mat
    const matTex = createEsdMatTexture();
    const benchMat = new THREE.MeshStandardMaterial({
      map: matTex,
      roughness: 0.88,
      metalness: 0.04,
    });
    const bench = new THREE.Mesh(new THREE.PlaneGeometry(460, 380), benchMat);
    bench.rotation.x = -Math.PI / 2;
    bench.receiveShadow = true;
    scene.add(bench);

    // Raycasting for 3D buttons, SVM41 switch, module select & double-click hot-plug
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    let activeBootHold = false;
    let lastClickAt = 0;
    let lastClickId: string | null = null;

    const hitTest = (ev: PointerEvent): THREE.Intersection | null => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
      const targets: THREE.Object3D[] = [];
      if (boardHandleRef.current) targets.push(boardHandleRef.current.group);
      for (const entry of moduleHandlesRef.current.values()) targets.push(entry.handle.group);
      for (const cable of cablesRef.current) targets.push(cable.group);
      const hits = raycaster.intersectObjects(targets, true);
      return hits.find((h) => Boolean(h.object.userData?.hitKind)) ?? null;
    };

    const onPointerMove = (ev: PointerEvent) => {
      const hit = hitTest(ev);
      const ud = hit?.object.userData;
      if (ud?.hitKind === 'button') {
        renderer.domElement.style.cursor = 'pointer';
        setHoverHint(
          ud.button === 'rst'
            ? '点击按下 3D RST 复位按键 (Hardware Reset)'
            : '按住 3D BOT (GPIO9) 按键',
        );
      } else if (ud?.hitKind === 'svm41-switch') {
        renderer.domElement.style.cursor = 'pointer';
        setHoverHint('点击拨动 SVM41 SW1 开关 (I²C 0x6A ↔ UART 115200)');
      } else if (ud?.hitKind === 'cable') {
        renderer.domElement.style.cursor = 'pointer';
        const cid = String(ud.componentId ?? '');
        const detached = Boolean(useYYBenchStore.getState().detachedParts[cid]);
        setHoverHint(detached ? '点击插回线缆与模块 (热插拔上电)' : '点击拔出线缆与模块 (运行中热拔插)');
      } else if (ud?.hitKind === 'module') {
        renderer.domElement.style.cursor = 'pointer';
        const cid = String(ud.componentId ?? '');
        const detached = Boolean(useYYBenchStore.getState().detachedParts[cid]);
        setHoverHint(
          detached
            ? `单击选中 · 双击插回 ${cid} (当前已拔出)`
            : `单击调参 · 双击热拔出 ${cid}`,
        );
      } else {
        renderer.domElement.style.cursor = 'grab';
        setHoverHint('');
      }
    };

    const onPointerDown = (ev: PointerEvent) => {
      if (ev.button !== 0) return;
      cameraGoalRef.current = null;
      const hit = hitTest(ev);
      const ud = hit?.object.userData;
      if (!ud) return;

      if (ud.hitKind === 'button') {
        controls.enabled = false;
        const bId = String(ud.boardId);
        if (ud.button === 'rst') {
          useYYBenchStore.getState().setButtonPressed(bId, 'rst', true);
          const bridge = getEsp32Bridge(bId);
          if (bridge instanceof EspEmuBridge && bridge.connected) {
            bridge.triggerHardwareReset();
          } else {
            useSimulatorStore.getState().resetBoard(bId);
          }
          window.setTimeout(() => useYYBenchStore.getState().setButtonPressed(bId, 'rst', false), 190);
        } else if (ud.button === 'boot') {
          activeBootHold = true;
          useYYBenchStore.getState().setButtonPressed(bId, 'boot', true);
          const bridge = getEsp32Bridge(bId);
          if (bridge instanceof EspEmuBridge) bridge.sendPinEvent(9, false);
        }
        return;
      }

      if (ud.hitKind === 'svm41-switch') {
        controls.enabled = false;
        const cid = String(ud.componentId);
        const comp = useSimulatorStore.getState().components.find((c) => c.id === cid);
        if (comp) {
          const nextProto = comp.properties?.protocol === 'uart' ? 'i2c' : 'uart';
          useSimulatorStore.getState().updateComponent(cid, {
            properties: { ...comp.properties, protocol: nextProto },
          });
        }
        window.setTimeout(() => {
          controls.enabled = true;
        }, 60);
        return;
      }

      if (ud.hitKind === 'cable') {
        controls.enabled = false;
        const cid = String(ud.componentId);
        useYYBenchStore.getState().togglePartDetached(cid);
        useYYBenchStore.getState().setSelectedPartId(cid);
        window.setTimeout(() => {
          controls.enabled = true;
        }, 60);
        return;
      }

      if (ud.hitKind === 'module') {
        const cid = String(ud.componentId);
        const now = performance.now();
        useYYBenchStore.getState().setSelectedPartId(cid);
        if (lastClickId === cid && now - lastClickAt < 340) {
          // Double-click physically unplugs / replugs the module mid-run!
          useYYBenchStore.getState().togglePartDetached(cid);
          lastClickAt = 0;
          lastClickId = null;
        } else {
          lastClickAt = now;
          lastClickId = cid;
        }
      }
    };

    const onPointerUp = () => {
      controls.enabled = true;
      if (activeBootHold) {
        activeBootHold = false;
        const bId =
          useSimulatorStore.getState().activeBoardId ??
          useSimulatorStore.getState().boards[0]?.id ??
          'esp32-c3-tft-devkit';
        useYYBenchStore.getState().setButtonPressed(bId, 'boot', false);
        const bridge = getEsp32Bridge(bId);
        if (bridge instanceof EspEmuBridge) bridge.sendPinEvent(9, true);
      }
    };

    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointerup', onPointerUp);

    const ro = new ResizeObserver(() => {
      if (!container) return;
      const w = Math.max(container.clientWidth, 100);
      const h = Math.max(container.clientHeight, 100);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(container);

    // Main 60 FPS animation loop (smooth hot-plug slide, cable data pulses, camera presets)
    let rafId = 0;
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const now = Date.now();
      const benchState = useYYBenchStore.getState();

      // Smoothly interpolate camera presets
      if (cameraGoalRef.current) {
        camera.position.lerp(cameraGoalRef.current.pos, 0.1);
        controls.target.lerp(cameraGoalRef.current.target, 0.1);
        if (camera.position.distanceTo(cameraGoalRef.current.pos) < 0.35) {
          cameraGoalRef.current = null;
        }
      }

      // Smoothly animate unplugged modules sliding out of their sockets (+17mm)
      for (const [id, entry] of moduleHandlesRef.current.entries()) {
        const detached = Boolean(benchState.detachedParts[id]);
        const targetOffset = detached ? 17.0 : 0.0;
        entry.currentOffset += (targetOffset - entry.currentOffset) * 0.16;
        const pos = entry.placement.pluggedPos
          .clone()
          .addScaledVector(entry.placement.pullDir, entry.currentOffset);
        // Subtle physical lift during pull-out
        const lift = Math.sin((entry.currentOffset / 17.0) * Math.PI) * 2.2;
        entry.handle.group.position.set(pos.x, pos.y + lift, pos.z);
      }

      // Animate live bus-activity pulse beads along cables
      for (const cable of cablesRef.current) {
        const act = benchState.lastBusActivity[cable.peerModuleId];
        const age = act ? now - act.at : 9999;
        if (act && age < 650) {
          const t = Math.min(1, age / 650);
          cable.curve.getPointAt(t, cable.pulseMesh.position);
          cable.pulseMat.color.setHex(act.ack ? 0x4ade80 : 0xef4444);
          cable.pulseMat.opacity = Math.sin(t * Math.PI) * 0.95;
        } else {
          cable.pulseMat.opacity = 0;
        }
      }

      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      controls.dispose();
      matTex.dispose();
      benchMat.dispose();
      bench.geometry.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      sceneRef.current = null;
      cameraRef.current = null;
      controlsRef.current = null;
    };
  }, []);

  // ── 2. Rebuild 3D Board Mesh whenever active board kind changes ────────────
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    if (boardHandleRef.current) {
      scene.remove(boardHandleRef.current.group);
      boardHandleRef.current.dispose();
      boardHandleRef.current = null;
    }
    const handle =
      boardKind === 'spark-c3'
        ? createSparkC3Board3D(boardId)
        : createC003Board3D(boardId);
    scene.add(handle.group);
    boardHandleRef.current = handle;

    return () => {
      if (boardHandleRef.current === handle) {
        scene.remove(handle.group);
        handle.dispose();
        boardHandleRef.current = null;
      }
    };
  }, [boardId, boardKind]);

  // ── 3. Rebuild 3D Sensor Modules whenever canvas components/layout change ──
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;

    for (const entry of moduleHandlesRef.current.values()) {
      scene.remove(entry.handle.group);
      entry.handle.dispose();
    }
    moduleHandlesRef.current.clear();

    const benchState = useYYBenchStore.getState();
    for (const pl of placements) {
      let handle: Module3DHandle | null = null;
      if (
        pl.metadataId === 'yy-imu-module' ||
        pl.metadataId === 'yy-bme690-module' ||
        pl.metadataId === 'yy-svm41-module'
      ) {
        handle = createGroveModule3D(pl.id, pl.metadataId);
      } else if (
        pl.metadataId === 'yy-fpc-sht30' ||
        pl.metadataId === 'yy-fpc-sht40' ||
        pl.metadataId === 'yy-fpc-opt3001'
      ) {
        handle = createFpcProbe3D(pl.id, pl.metadataId);
      }
      if (!handle) continue;

      const initialOffset = benchState.detachedParts[pl.id] ? 17.0 : 0;
      const pos = pl.pluggedPos.clone().addScaledVector(pl.pullDir, initialOffset);
      handle.group.position.copy(pos);
      scene.add(handle.group);
      moduleHandlesRef.current.set(pl.id, {
        handle,
        placement: pl,
        currentOffset: initialOffset,
      });
    }

    // Auto-frame camera smoothly whenever bench hardware layout changes
    moveCameraToPreset('iso');

    return () => {
      for (const entry of moduleHandlesRef.current.values()) {
        scene.remove(entry.handle.group);
        entry.handle.dispose();
      }
      moduleHandlesRef.current.clear();
    };
  }, [placements]);

  // ── 4. Rebuild 3D Bundled Cables whenever wiring or detachment changes ─────
  useEffect(() => {
    const scene = sceneRef.current;
    const boardHandle = boardHandleRef.current;
    if (!scene || !boardHandle) return;

    for (const c of cablesRef.current) {
      scene.remove(c.group);
      c.dispose();
    }
    cablesRef.current = [];

    // Group wires by unordered endpoint component pair
    const pairMap = new Map<
      string,
      { a: string; b: string; pinsA: string[]; pinsB: string[]; colors: string[] }
    >();
    for (const w of wires) {
      const a = w.start.componentId;
      const b = w.end.componentId;
      const key = a < b ? `${a}__${b}` : `${b}__${a}`;
      if (!pairMap.has(key)) {
        pairMap.set(key, {
          a: a < b ? a : b,
          b: a < b ? b : a,
          pinsA: [],
          pinsB: [],
          colors: [],
        });
      }
      const rec = pairMap.get(key)!;
      if (a < b) {
        rec.pinsA.push(w.start.pinName);
        rec.pinsB.push(w.end.pinName);
      } else {
        rec.pinsA.push(w.end.pinName);
        rec.pinsB.push(w.start.pinName);
      }
      rec.colors.push(w.color || '#eab308');
    }

    const resolveAnchor = (
      compId: string,
      pins: string[],
    ): { point: THREE.Vector3; normal: THREE.Vector3; isGrove: boolean } | null => {
      if (compId === boardId) {
        if (pins.some((p) => p.startsWith('GROVE_'))) {
          return {
            point: boardHandle.anchors.GROVE.clone(),
            normal: new THREE.Vector3(0, 0, 1),
            isGrove: true,
          };
        }
        if (pins.some((p) => p.startsWith('FPC_'))) {
          return {
            point: boardHandle.anchors.FPC2.clone(),
            normal: new THREE.Vector3(-1, 0, 0),
            isGrove: false,
          };
        }
        if (boardKind === 'spark-c3') {
          return {
            point: boardHandle.anchors.HEADER_2X4.clone(),
            normal: new THREE.Vector3(0, 0, 1),
            isGrove: false,
          };
        }
        return {
          point: boardHandle.anchors.HEADER_RIGHT_I2C.clone(),
          normal: new THREE.Vector3(1, 0, 0),
          isGrove: false,
        };
      }

      const mod = moduleHandlesRef.current.get(compId);
      if (!mod) return null;
      const worldPos = mod.placement.pluggedPos.clone();

      if (mod.handle.anchors.FPC_TAB) {
        return {
          point: worldPos.clone().add(mod.handle.anchors.FPC_TAB),
          normal: new THREE.Vector3(1, 0, 0),
          isGrove: false,
        };
      }
      if (pins.some((p) => p.endsWith('_R'))) {
        return {
          point: worldPos.clone().add(mod.handle.anchors.RIGHT_GROVE),
          normal: new THREE.Vector3(1, 0, 0),
          isGrove: true,
        };
      }
      if (pins.some((p) => p.endsWith('_P'))) {
        return {
          point: worldPos.clone().add(mod.handle.anchors.PMOD),
          normal: new THREE.Vector3(0, 0, 1),
          isGrove: false,
        };
      }
      return {
        point: worldPos.clone().add(mod.handle.anchors.LEFT_GROVE),
        normal: new THREE.Vector3(-1, 0, 0),
        isGrove: true,
      };
    };

    for (const [key, pair] of pairMap.entries()) {
      // Skip separate cable when FPC probe inserts directly into C003 Sensor FPC2 latch
      const modA = moduleHandlesRef.current.get(pair.a);
      const modB = moduleHandlesRef.current.get(pair.b);
      if (modA?.placement.isFpcDirectOnC003 && pair.b === boardId) continue;
      if (modB?.placement.isFpcDirectOnC003 && pair.a === boardId) continue;

      const endA = resolveAnchor(pair.a, pair.pinsA);
      const endB = resolveAnchor(pair.b, pair.pinsB);
      if (!endA || !endB) continue;

      // Determine which end is the detachable sensor module
      const fromIsBoard = pair.a === boardId;
      const fromId = fromIsBoard ? pair.a : pair.b === boardId ? pair.b : pair.a;
      const toId = fromId === pair.a ? pair.b : pair.a;
      const fromAnchor = fromId === pair.a ? endA : endB;
      const toAnchor = toId === pair.a ? endA : endB;
      const detached = Boolean(detachedParts[toId]) || Boolean(detachedParts[fromId]);

      const cable = createCableBundle3D({
        id: key,
        fromId,
        toId,
        fromPoint: fromAnchor.point,
        toPoint: toAnchor.point,
        fromNormal: fromAnchor.normal,
        toNormal: toAnchor.normal,
        colors: pair.colors,
        style: fromAnchor.isGrove || toAnchor.isGrove ? 'grove' : 'jumper',
        detached,
        peerModuleId: toId === boardId ? fromId : toId,
      });
      scene.add(cable.group);
      cablesRef.current.push(cable);
    }
  }, [wires, placements, detachedParts, boardId, boardKind]);

  // ── 5. Sync Live LEDs, Tactile Button Depths & Module Visual States ────────
  useEffect(() => {
    const bh = boardHandleRef.current;
    if (bh) {
      const txdRecent = Date.now() - lastUartTxAt < 260;
      const blkVal = boardLeds?.backlight;
      const usrVal = boardLeds?.led;
      bh.setLeds({
        powered: running,
        blk: blkVal === true || (typeof blkVal === 'number' && blkVal > 0.1),
        usr: usrVal === true || (typeof usrVal === 'number' && usrVal > 0.1),
        txdPulse: txdRecent,
      });
      bh.setButtonDepth('rst', buttonPressed.rst);
      bh.setButtonDepth('boot', buttonPressed.boot);
    }

    for (const comp of components) {
      const entry = moduleHandlesRef.current.get(comp.id);
      if (!entry) continue;
      entry.handle.setVisualState({
        powered: running,
        detached: Boolean(detachedParts[comp.id]),
        selected: selectedPartId === comp.id,
        protocol: typeof comp.properties?.protocol === 'string' ? comp.properties.protocol : undefined,
        address: typeof comp.properties?.address === 'string' ? comp.properties.address : undefined,
      });
    }
  }, [running, boardLeds, lastUartTxAt, buttonPressed, components, detachedParts, selectedPartId]);

  const handleSliderChange = (key: string, val: number) => {
    if (!selectedComp) return;
    const next = { ...sliderValues, [key]: val };
    setSliderValues(next);
    updateComponent(selectedComp.id, {
      properties: { ...selectedComp.properties, [key]: val },
    });
    dispatchSensorUpdate(selectedComp.id, { [key]: val });
  };

  return (
    <div
      data-testid="yy-bench-3d"
      style={{
        position: 'absolute',
        inset: 0,
        zIndex: 120,
        background: '#0c1118',
        overflow: 'hidden',
        userSelect: 'none',
      }}
    >
      {/* Three.js WebGL Viewport */}
      <div ref={mountRef} style={{ width: '100%', height: '100%' }} />

      {/* Top-Left Studio HUD: Sim Status + Hardware Tactile Buttons + Camera Presets */}
      <div
        style={{
          position: 'absolute',
          top: 12,
          left: 12,
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: 6,
          pointerEvents: 'auto',
          zIndex: 45,
        }}
      >
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            padding: '5px 10px',
            borderRadius: 8,
            background: 'rgba(15, 23, 42, 0.85)',
            border: `1px solid ${running ? 'rgba(34, 197, 94, 0.45)' : 'rgba(100, 116, 139, 0.4)'}`,
            color: running ? '#4ade80' : '#cbd5e1',
            fontSize: 11.5,
            fontWeight: 600,
            backdropFilter: 'blur(8px)',
          }}
        >
          <span
            style={{
              width: 7,
              height: 7,
              borderRadius: '50%',
              background: running ? '#22c55e' : '#64748b',
              boxShadow: running ? '0 0 8px #22c55e' : 'none',
            }}
          />
          {running ? '3D 实时仿真运行中' : '3D 实体工作台 (待机)'}
        </div>

        {boardKind === 'esp32-c3-tft-devkit' && (
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              padding: '3px 6px',
              borderRadius: 8,
              background: 'rgba(15, 23, 42, 0.85)',
              border: '1px solid rgba(100, 116, 139, 0.35)',
              backdropFilter: 'blur(8px)',
            }}
          >
            <button
              type="button"
              data-testid="yy-3d-btn-rst"
              onClick={triggerBoardReset}
              title="按下开发板 RST 按键触发硬件复位"
              style={{
                padding: '3px 9px',
                borderRadius: 5,
                border: '1px solid rgba(148, 163, 184, 0.4)',
                background: buttonPressed.rst ? '#0284c7' : 'rgba(30, 41, 59, 0.9)',
                color: '#f8fafc',
                fontSize: 11,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              🔘 RST
            </button>
            <button
              type="button"
              data-testid="yy-3d-btn-boot"
              onPointerDown={() => setBoardBootHeld(true)}
              onPointerUp={() => setBoardBootHeld(false)}
              onPointerLeave={() => {
                if (buttonPressed.boot) setBoardBootHeld(false);
              }}
              title="按住 BOT (GPIO9) 键拉低 GPIO9"
              style={{
                padding: '3px 9px',
                borderRadius: 5,
                border: '1px solid rgba(148, 163, 184, 0.4)',
                background: buttonPressed.boot ? '#0284c7' : 'rgba(30, 41, 59, 0.9)',
                color: '#f8fafc',
                fontSize: 11,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              🔘 BOT (IO9)
            </button>
          </div>
        )}

        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 3,
            padding: '3px 5px',
            borderRadius: 8,
            background: 'rgba(15, 23, 42, 0.85)',
            border: '1px solid rgba(100, 116, 139, 0.35)',
            backdropFilter: 'blur(8px)',
          }}
        >
          {(
            [
              ['iso', '3D 视角'],
              ['top', '俯视'],
              ...(boardKind === 'esp32-c3-tft-devkit' ? [['buttons', '按键特写']] : []),
            ] as Array<[CameraPreset, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => moveCameraToPreset(id)}
              style={{
                padding: '3px 8px',
                borderRadius: 5,
                border: 'none',
                background: 'rgba(51, 65, 85, 0.65)',
                color: '#e2e8f0',
                fontSize: 11,
                cursor: 'pointer',
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Hover Interaction Hint Pill (top-center) */}
      {hoverHint && (
        <div
          style={{
            position: 'absolute',
            top: 52,
            left: '50%',
            transform: 'translateX(-50%)',
            padding: '4px 12px',
            borderRadius: 999,
            background: 'rgba(2, 132, 199, 0.9)',
            color: '#fff',
            fontSize: 11.5,
            fontWeight: 600,
            pointerEvents: 'none',
            zIndex: 46,
            boxShadow: '0 4px 16px rgba(0,0,0,0.4)',
          }}
        >
          {hoverHint}
        </div>
      )}

      {/* Bottom-Left Live Hot-Plug Dock (Unplug / Replug modules mid-simulation!) */}
      <div
        data-testid="yy-3d-hotplug-dock"
        style={{
          position: 'absolute',
          bottom: 14,
          left: 14,
          display: 'flex',
          flexDirection: 'column',
          gap: 6,
          maxWidth: 340,
          padding: '9px 11px',
          borderRadius: 10,
          background: 'rgba(15, 23, 42, 0.88)',
          border: '1px solid rgba(100, 116, 139, 0.38)',
          backdropFilter: 'blur(10px)',
          zIndex: 45,
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            fontSize: 11,
            fontWeight: 700,
            color: '#94a3b8',
          }}
        >
          <span>🔌 运行时模块热插拔 (双击 3D 模块或点击开关)</span>
        </div>

        {components.length === 0 ? (
          <div style={{ fontSize: 11, color: '#64748b' }}>画布上暂无电子模块，点击右上角 + 添加</div>
        ) : (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {components.map((comp) => {
              const spec = getYYModuleSpec(comp.metadataId);
              const detached = Boolean(detachedParts[comp.id]);
              const act = lastBusActivity[comp.id];
              const isSelected = selectedPartId === comp.id;
              return (
                <div
                  key={comp.id}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '4px 6px 4px 8px',
                    borderRadius: 7,
                    background: isSelected
                      ? 'rgba(56, 189, 248, 0.18)'
                      : detached
                        ? 'rgba(127, 29, 29, 0.35)'
                        : 'rgba(30, 41, 59, 0.9)',
                    border: `1px solid ${
                      isSelected
                        ? '#38bdf8'
                        : detached
                          ? 'rgba(239, 68, 68, 0.55)'
                          : 'rgba(71, 85, 105, 0.7)'
                    }`,
                  }}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedPartId(comp.id)}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                      background: 'none',
                      border: 'none',
                      color: detached ? '#fca5a5' : '#f1f5f9',
                      fontSize: 11.5,
                      fontWeight: 600,
                      cursor: 'pointer',
                      padding: 0,
                    }}
                  >
                    <span
                      style={{
                        width: 6.5,
                        height: 6.5,
                        borderRadius: '50%',
                        background: detached
                          ? '#ef4444'
                          : act?.ack
                            ? '#22c55e'
                            : '#94a3b8',
                      }}
                    />
                    <span>{spec?.shortLabel ?? comp.id}</span>
                  </button>
                  <button
                    type="button"
                    data-testid={`yy-hotplug-toggle-${comp.id}`}
                    onClick={() => togglePartDetached(comp.id)}
                    style={{
                      padding: '2px 7px',
                      borderRadius: 5,
                      border: 'none',
                      background: detached ? '#16a34a' : '#dc2626',
                      color: '#fff',
                      fontSize: 10.5,
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    {detached ? '插回' : '拔出'}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Bottom-Right Selected 3D Module Live Stimulus & Property Inspector */}
      {selectedComp && (
        <div
          data-testid="yy-3d-inspector"
          style={{
            position: 'absolute',
            bottom: 14,
            right: 14,
            width: 268,
            padding: '11px 13px',
            borderRadius: 10,
            background: 'rgba(15, 23, 42, 0.92)',
            border: '1px solid rgba(56, 189, 248, 0.45)',
            backdropFilter: 'blur(10px)',
            color: '#f1f5f9',
            zIndex: 45,
            boxShadow: '0 8px 28px rgba(0, 0, 0, 0.45)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
            <div style={{ fontSize: 12.5, fontWeight: 700 }}>
              {getYYModuleSpec(selectedComp.metadataId)?.nameZh ?? selectedComp.id}
            </div>
            <button
              type="button"
              onClick={() => setSelectedPartId(null)}
              style={{
                background: 'none',
                border: 'none',
                color: '#94a3b8',
                cursor: 'pointer',
                fontSize: 14,
                padding: '0 2px',
              }}
            >
              ✕
            </button>
          </div>

          <div style={{ display: 'flex', gap: 6, marginBottom: 10 }}>
            <button
              type="button"
              onClick={() => togglePartDetached(selectedComp.id)}
              style={{
                flex: 1,
                padding: '5px 8px',
                borderRadius: 6,
                border: 'none',
                background: detachedParts[selectedComp.id] ? '#16a34a' : '#dc2626',
                color: '#fff',
                fontSize: 11.5,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {detachedParts[selectedComp.id] ? '🔌 重新插回模块 (Power Cycle)' : '🔌 运行中拔出模块 (模拟断连)'}
            </button>
          </div>

          {selectedComp.metadataId === 'yy-bme690-module' && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8, fontSize: 11.5 }}>
              <span style={{ color: '#94a3b8' }}>I²C 地址 (SDO)</span>
              <div style={{ display: 'flex', gap: 4 }}>
                {(['0x76', '0x77'] as const).map((addr) => (
                  <button
                    key={addr}
                    type="button"
                    onClick={() =>
                      updateComponent(selectedComp.id, {
                        properties: { ...selectedComp.properties, address: addr },
                      })
                    }
                    style={{
                      padding: '2px 8px',
                      borderRadius: 4,
                      border: '1px solid #475569',
                      background:
                        (selectedComp.properties?.address ?? '0x76') === addr ? '#0284c7' : '#1e293b',
                      color: '#f8fafc',
                      fontSize: 11,
                      cursor: 'pointer',
                    }}
                  >
                    {addr}
                  </button>
                ))}
              </div>
            </div>
          )}

          {selectedComp.metadataId === 'yy-svm41-module' && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8, fontSize: 11.5 }}>
              <span style={{ color: '#94a3b8' }}>SW1 协议开关</span>
              <div style={{ display: 'flex', gap: 4 }}>
                {(['i2c', 'uart'] as const).map((proto) => (
                  <button
                    key={proto}
                    type="button"
                    onClick={() =>
                      updateComponent(selectedComp.id, {
                        properties: { ...selectedComp.properties, protocol: proto },
                      })
                    }
                    style={{
                      padding: '2px 8px',
                      borderRadius: 4,
                      border: '1px solid #475569',
                      background:
                        (selectedComp.properties?.protocol ?? 'i2c') === proto ? '#ca8a04' : '#1e293b',
                      color: '#f8fafc',
                      fontSize: 11,
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    {proto.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>
          )}

          {selectedCtrl && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 7, maxHeight: 200, overflowY: 'auto' }}>
              {selectedCtrl.controls.map((ctrl) => {
                const cur = sliderValues[ctrl.key] ?? ctrl.defaultValue;
                return (
                  <label key={ctrl.key} style={{ display: 'flex', flexDirection: 'column', gap: 2, fontSize: 11 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', color: '#cbd5e1' }}>
                      <span>{ctrl.label}</span>
                      <span style={{ fontFamily: 'ui-monospace, monospace', color: '#38bdf8' }}>
                        {ctrl.formatValue ? ctrl.formatValue(cur) : cur} {ctrl.unit ?? ''}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={ctrl.min}
                      max={ctrl.max}
                      step={ctrl.step}
                      value={cur}
                      onChange={(e) => handleSliderChange(ctrl.key, Number(e.target.value))}
                      style={{ width: '100%', accentColor: '#38bdf8' }}
                    />
                  </label>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default YYBench3D;
