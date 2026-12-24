/**
 * Decoupled runtime accessor to Velxio's `useSimulatorStore` so `mount.ts`,
 * `EspEmuBridge.ts`, and `parts.ts` initialize cleanly BEFORE `useSimulatorStore`
 * evaluates (avoiding any ES module circular dependency).
 */

export interface YYCanvasComponentSnapshot {
  id: string;
  metadataId: string;
  x: number;
  y: number;
  properties: Record<string, unknown>;
}

export interface YYCanvasWireSnapshot {
  id: string;
  start: { componentId: string; pinName: string };
  end: { componentId: string; pinName: string };
}

export interface YYStoreBridgeAccessor {
  getState: () => {
    components: YYCanvasComponentSnapshot[];
    wires: YYCanvasWireSnapshot[];
    activeBoardId: string | null;
    boards: Array<{ id: string; boardKind: string }>;
  };
  resetBoard: (boardId: string) => void;
  rebuildEsp32Bridge: (boardId: string) => boolean;
}

let accessor: YYStoreBridgeAccessor | null = null;
let pendingRebuild = false;

export function bindYYStoreBridge(next: YYStoreBridgeAccessor): void {
  accessor = next;
  if (pendingRebuild) {
    pendingRebuild = false;
    const st = accessor.getState();
    for (const b of st.boards) {
      accessor.rebuildEsp32Bridge(b.id);
    }
  }
}

export function rebuildYYInitialBoard(): void {
  if (!accessor) {
    pendingRebuild = true;
    return;
  }
  const st = accessor.getState();
  for (const b of st.boards) {
    accessor.rebuildEsp32Bridge(b.id);
  }
}

export function getYYSimState(): ReturnType<YYStoreBridgeAccessor['getState']> {
  if (!accessor) {
    return { components: [], wires: [], activeBoardId: null, boards: [] };
  }
  return accessor.getState();
}

export function resetYYBoard(boardId?: string): void {
  if (!accessor) return;
  const st = accessor.getState();
  const target = boardId ?? st.activeBoardId ?? st.boards[0]?.id;
  if (target) accessor.resetBoard(target);
}
