/**
 * YYStudio 3D Workbench & Live Physical Interaction Store.
 *
 * Tracks:
 * - Active canvas presentation mode (`'2d' | '3d'`)
 * - Per-module live hot-plug attachment state (`detachedParts`), synced
 *   immediately into any running browser ESP-EMU worker (`part_detach` /
 *   `part_attach` + `powerCycle()`)
 * - Live I²C/UART bus pulse activity (`lastBusActivity`) & UART TX activity
 *   for 3D cable data pulses and TXD LED blinks
 * - Physical tactile button press states (`RST`, `BOT`)
 */

import { create } from 'zustand';

export type YYCanvasViewMode = '2d' | '3d';

export interface YYBusActivityEntry {
  at: number;
  ack: boolean;
  address: string;
  bus: 'i2c' | 'uart';
}

interface YYBenchState {
  viewMode: YYCanvasViewMode;
  detachedParts: Record<string, boolean>;
  selectedPartId: string | null;
  lastBusActivity: Record<string, YYBusActivityEntry>;
  lastUartTxAt: Record<string, number>;
  buttonPressed: Record<string, { rst: boolean; boot: boolean }>;

  setViewMode: (mode: YYCanvasViewMode) => void;
  toggleViewMode: () => void;
  setSelectedPartId: (id: string | null) => void;
  setPartDetached: (componentId: string, detached: boolean) => void;
  togglePartDetached: (componentId: string) => void;
  pruneDetachedParts: (existingIds: Set<string>) => void;
  recordBusActivity: (peer: string, entry: Omit<YYBusActivityEntry, 'at'>) => void;
  recordUartTx: (boardId: string) => void;
  setButtonPressed: (boardId: string, button: 'rst' | 'boot', pressed: boolean) => void;
}

type HotPlugListener = (componentId: string, attached: boolean) => void;
const hotPlugListeners = new Set<HotPlugListener>();

export function subscribeHotPlug(listener: HotPlugListener): () => void {
  hotPlugListeners.add(listener);
  return () => hotPlugListeners.delete(listener);
}

export const useYYBenchStore = create<YYBenchState>((set, get) => ({
  viewMode: '2d',
  detachedParts: {},
  selectedPartId: null,
  lastBusActivity: {},
  lastUartTxAt: {},
  buttonPressed: {},

  setViewMode: (mode) => set({ viewMode: mode }),
  toggleViewMode: () => set((s) => ({ viewMode: s.viewMode === '3d' ? '2d' : '3d' })),
  setSelectedPartId: (id) => set({ selectedPartId: id }),

  setPartDetached: (componentId, detached) => {
    const prev = Boolean(get().detachedParts[componentId]);
    if (prev === detached) return;
    set((s) => {
      const next = { ...s.detachedParts };
      if (detached) next[componentId] = true;
      else delete next[componentId];
      return { detachedParts: next };
    });
    for (const listener of hotPlugListeners) {
      try {
        listener(componentId, !detached);
      } catch {
        /* ignore */
      }
    }
  },

  togglePartDetached: (componentId) => {
    const isDetached = Boolean(get().detachedParts[componentId]);
    get().setPartDetached(componentId, !isDetached);
  },

  pruneDetachedParts: (existingIds) => {
    const cur = get().detachedParts;
    let changed = false;
    const next: Record<string, boolean> = {};
    for (const [id, val] of Object.entries(cur)) {
      if (existingIds.has(id)) next[id] = val;
      else changed = true;
    }
    if (changed) set({ detachedParts: next });
  },

  recordBusActivity: (peer, entry) =>
    set((s) => ({
      lastBusActivity: {
        ...s.lastBusActivity,
        [peer]: { ...entry, at: Date.now() },
      },
    })),

  recordUartTx: (boardId) =>
    set((s) => ({
      lastUartTxAt: {
        ...s.lastUartTxAt,
        [boardId]: Date.now(),
      },
    })),

  setButtonPressed: (boardId, button, pressed) =>
    set((s) => {
      const cur = s.buttonPressed[boardId] ?? { rst: false, boot: false };
      if (cur[button] === pressed) return s;
      return {
        buttonPressed: {
          ...s.buttonPressed,
          [boardId]: { ...cur, [button]: pressed },
        },
      };
    }),
}));

export function isYYPartDetached(componentId: string): boolean {
  return Boolean(useYYBenchStore.getState().detachedParts[componentId]);
}
