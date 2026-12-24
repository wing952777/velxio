/**
 * YYStudio Hardware AI Agent Engine & Live MCP Bridge Client for Velxio + ESP-EMU.
 *
 * Drives Velxio's live Zustand stores (`useSimulatorStore`, `useEditorStore`),
 * respects YYStudio's official hardware electrical/pinout constraints, and
 * stays synchronized with external MCP agents (Claude Code / Codex / Cursor)
 * via `/playground/api/bridge/events` SSE.
 */

import type { BoardKind } from '../../types/board';
import { useSimulatorStore, DEFAULT_BOARD_POSITION } from '../../store/useSimulatorStore';
import { useEditorStore } from '../../store/useEditorStore';
import { dispatchSensorUpdate } from '../../simulation/SensorUpdateRegistry';
import { loadExample } from '../../utils/loadExample';
import {
  YY_BOARD_KINDS,
  YY_BOARD_KIND_SET,
  YY_MODULES,
  getYYModuleSpec,
  type YYModuleId,
} from '../catalog';
import { YY_EXAMPLES } from '../examples';
import { yyApiUrl } from '../paths';

export interface AiCustomConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
}

export interface AiChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  tool_call_id?: string;
  tool_calls?: Array<{
    id: string;
    type: 'function';
    function: { name: string; arguments: string };
  }>;
}

export interface AgentActivityEvent {
  agent: string;
  action?: string;
  summary: string;
  ok?: boolean;
  at: string;
}

const STORAGE_KEY = 'yystudio-velxio-ai-config';

export function loadSavedAiConfig(): AiCustomConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { baseUrl: '', apiKey: '', model: '' };
    const parsed = JSON.parse(raw);
    return {
      baseUrl: String(parsed?.baseUrl ?? ''),
      apiKey: String(parsed?.apiKey ?? ''),
      model: String(parsed?.model ?? ''),
    };
  } catch {
    return { baseUrl: '', apiKey: '', model: '' };
  }
}

export function saveAiConfig(cfg: AiCustomConfig): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    /* ignore */
  }
}

const MODULE_ALIAS_MAP = new Map<string, YYModuleId>(
  YY_MODULES.flatMap((m) => [
    [m.id, m.id],
    [m.id.replace(/^yy-/, ''), m.id],
  ]),
);

function resolveModuleId(raw: unknown): YYModuleId | null {
  return MODULE_ALIAS_MAP.get(String(raw ?? '').trim().toLowerCase()) ?? null;
}

/** Generate safe default wires for a newly added YYStudio module onto the active board */
function autoWireModuleToBoard(
  boardId: string,
  boardKind: string,
  compId: string,
  moduleId: YYModuleId,
): Array<{
  id: string;
  start: { componentId: string; pinName: string; x: number; y: number };
  end: { componentId: string; pinName: string; x: number; y: number };
  waypoints: Array<{ x: number; y: number }>;
  color: string;
}> {
  const mk = (suffix: string, bp: string, cp: string, color: string) => ({
    id: `w-ai-${compId}-${suffix}-${Date.now().toString(36)}`,
    start: { componentId: boardId, pinName: bp, x: 0, y: 0 },
    end: { componentId: compId, pinName: cp, x: 0, y: 0 },
    waypoints: [],
    color,
  });

  if (boardKind === 'spark-c3') {
    if (moduleId === 'yy-usb-power-module') {
      return [
        mk('3v3', '3V3', '3V3', '#ef4444'),
        mk('gnd', 'GND', 'GND', '#475569'),
        mk('ctrl', 'IO9', 'CTRL', '#22c55e'),
        mk('rst', 'RST', 'RST', '#94a3b8'),
      ];
    }
    if (moduleId === 'yy-ch343p' || moduleId === 'yy-tiny-serial') {
      return [
        mk('gnd', 'GND', 'GND', '#475569'),
        mk('tx', 'RXD', 'TX', '#3b82f6'),
        mk('rx', 'TXD', 'RX', '#10b981'),
      ];
    }
    return [
      mk('vcc', '3V3', 'VCC', '#ef4444'),
      mk('gnd', 'GND', 'GND', '#475569'),
      mk('sda', 'IO8', 'SDA', '#eab308'),
      mk('scl', 'IO2', 'SCL', '#38bdf8'),
    ];
  }

  // ESP32-C3 TFT Devkit (C003 V3)
  if (moduleId === 'yy-fpc-sht30' || moduleId === 'yy-fpc-sht40' || moduleId === 'yy-fpc-opt3001') {
    const wires = [
      mk('vcc', 'FPC_3V3', 'VCC', '#ef4444'),
      mk('gnd', 'FPC_GND', 'GND', '#475569'),
      mk('sda', 'FPC_SDA', 'SDA', '#eab308'),
      mk('scl', 'FPC_SCL', 'SCL', '#38bdf8'),
    ];
    if (moduleId === 'yy-fpc-opt3001') {
      wires.push(mk('int', 'FPC_INT', 'INT', '#a855f7'));
    }
    return wires;
  }

  if (moduleId === 'yy-svm41-module') {
    // SVM41 logic follows VCC -> MUST power from 3V3 header on ESP32-C3!
    return [
      mk('vcc', '3V3', 'VCC', '#ef4444'),
      mk('gnd', 'GND', 'GND', '#475569'),
      mk('sda', 'GPIO8', 'SDA', '#eab308'),
      mk('scl', 'GPIO10', 'SCL', '#38bdf8'),
    ];
  }

  if (moduleId === 'yy-imu-module' || moduleId === 'yy-bme690-module') {
    return [
      mk('gnd', 'GROVE_GND', 'GND', '#475569'),
      mk('vcc', 'GROVE_5V', 'VCC', '#ef4444'),
      mk('sda', 'GROVE_SDA', 'SDA', '#eab308'),
      mk('scl', 'GROVE_SCL', 'SCL', '#38bdf8'),
    ];
  }

  if (moduleId === 'yy-ch343p' || moduleId === 'yy-tiny-serial') {
    return [
      mk('gnd', 'GND', 'GND', '#475569'),
      mk('tx', 'GPIO20', 'TX', '#3b82f6'),
      mk('rx', 'GPIO21', 'RX', '#10b981'),
    ];
  }

  return [];
}

export interface YYToolResult {
  ok: boolean;
  summary: string;
  data?: unknown;
}

export async function executeYYTool(
  name: string,
  args: Record<string, unknown> = {},
): Promise<YYToolResult> {
  const sim = useSimulatorStore.getState();
  const editor = useEditorStore.getState();
  const activeBoard = sim.boards.find((b) => b.id === sim.activeBoardId) ?? sim.boards[0];

  switch (name) {
    case 'get_workspace_state': {
      const files = activeBoard ? editor.getGroupFiles(activeBoard.activeFileGroupId) : editor.files;
      return {
        ok: true,
        summary: `Inspected ${activeBoard?.boardKind ?? 'none'} (${sim.components.length} modules)`,
        data: {
          board: activeBoard?.boardKind ?? null,
          boardId: activeBoard?.id ?? null,
          languageMode: activeBoard?.languageMode ?? 'micropython',
          running: Boolean(activeBoard?.running),
          components: sim.components.map((c) => ({
            id: c.id,
            type: c.metadataId,
            x: c.x,
            y: c.y,
            properties: c.properties,
          })),
          wires: sim.wires.map((w) => ({
            id: w.id,
            from: `${w.start.componentId}:${w.start.pinName}`,
            to: `${w.end.componentId}:${w.end.pinName}`,
          })),
          files: files.map((f) => ({ name: f.name, lines: f.content.split('\n').length })),
          serialTail: (activeBoard?.serialOutput ?? '').slice(-1500),
        },
      };
    }

    case 'list_hardware': {
      return {
        ok: true,
        summary: 'Listed YYStudio official hardware catalog',
        data: {
          boards: YY_BOARD_KINDS,
          modules: YY_MODULES.map((m) => ({
            id: m.id,
            name: m.name,
            vccRange: m.vccRange,
            description: m.description,
          })),
          examples: YY_EXAMPLES.map((e) => ({
            id: e.id,
            title: e.title,
            boardType: e.boardType,
            languageMode: e.languageMode ?? 'arduino',
          })),
        },
      };
    }

    case 'switch_board': {
      const board = String(args.board ?? '').trim();
      if (!YY_BOARD_KIND_SET.has(board)) {
        return {
          ok: false,
          summary: `Unsupported board "${board}". Allowed: ${YY_BOARD_KINDS.join(', ')}`,
        };
      }
      sim.boards.forEach((b) => sim.stopBoard(b.id));
      sim.boards.map((b) => b.id).forEach((id) => sim.removeBoard(id));
      sim.setComponents([]);
      sim.setWires([]);
      const newId = sim.addBoard(
        board as BoardKind,
        DEFAULT_BOARD_POSITION.x,
        DEFAULT_BOARD_POSITION.y,
      );
      sim.setActiveBoardId(newId);
      sim.setBoardLanguageMode(newId, 'micropython');
      return { ok: true, summary: `Switched board to ${board}` };
    }

    case 'add_module': {
      const moduleId = resolveModuleId(args.moduleId ?? args.type ?? args.module);
      if (!moduleId) {
        return {
          ok: false,
          summary: `Unknown YYStudio module. Allowed: ${YY_MODULES.map((m) => m.id).join(', ')}`,
        };
      }
      const board = activeBoard ?? useSimulatorStore.getState().boards[0];
      if (!board) return { ok: false, summary: 'No active board on canvas.' };
      const spec = getYYModuleSpec(moduleId)!;
      const idx = sim.components.filter((c) => c.metadataId === moduleId).length + 1;
      const compId = String(args.id ?? `${moduleId.replace(/^yy-/, '')}-${idx}`);
      const x = typeof args.x === 'number' ? args.x : 290 + ((sim.components.length % 2) * 185);
      const y = typeof args.y === 'number' ? args.y : 60 + Math.floor(sim.components.length / 2) * 125;
      const properties = {
        ...spec.defaultProperties,
        ...(typeof args.properties === 'object' && args.properties ? (args.properties as Record<string, unknown>) : {}),
      };
      if (moduleId === 'yy-bme690-module' && typeof args.address === 'string') {
        properties.address = args.address === '0x77' ? '0x77' : '0x76';
      }
      if (moduleId === 'yy-svm41-module' && typeof args.protocol === 'string') {
        properties.protocol = args.protocol === 'uart' ? 'uart' : 'i2c';
      }
      sim.addComponent({ id: compId, metadataId: moduleId, x, y, properties });
      if (args.autoWire !== false) {
        const newWires = autoWireModuleToBoard(board.id, board.boardKind, compId, moduleId);
        sim.setWires([...useSimulatorStore.getState().wires, ...newWires]);
        if (typeof document !== 'undefined') {
          sim.recalculateAllWirePositions();
        }
      }
      return { ok: true, summary: `Added & wired ${moduleId} (${compId})` };
    }

    case 'remove_module': {
      const id = String(args.componentId ?? args.id ?? '').trim();
      if (!id) return { ok: false, summary: 'Missing componentId' };
      sim.removeComponent(id);
      return { ok: true, summary: `Removed ${id}` };
    }

    case 'set_sensor_values': {
      const id = String(args.componentId ?? args.partId ?? '').trim();
      const values = (args.values ?? args.sensorValues ?? {}) as Record<string, number | boolean>;
      const target =
        sim.components.find((c) => c.id === id) ??
        sim.components.find((c) => c.metadataId === resolveModuleId(id));
      if (!target) return { ok: false, summary: `Sensor "${id}" not found on canvas.` };
      sim.updateComponent(target.id, { properties: { ...target.properties, ...values } });
      dispatchSensorUpdate(target.id, values);
      return { ok: true, summary: `Updated live values for ${target.id}` };
    }

    case 'update_code': {
      const source = String(args.source ?? args.code ?? '');
      if (!source.trim()) return { ok: false, summary: 'Empty source code.' };
      const mode =
        args.languageMode === 'arduino' || args.framework === 'arduino'
          ? 'arduino'
          : args.languageMode === 'espidf'
            ? 'espidf'
            : 'micropython';
      const board = activeBoard ?? useSimulatorStore.getState().boards[0];
      if (!board) return { ok: false, summary: 'No active board.' };
      if (board.languageMode !== mode) {
        sim.setBoardLanguageMode(board.id, mode);
      }
      const updatedBoard = useSimulatorStore.getState().boards.find((b) => b.id === board.id) ?? board;
      const filename = mode === 'micropython' ? 'main.py' : mode === 'espidf' ? 'main.c' : 'sketch.ino';
      editor.setActiveGroup(updatedBoard.activeFileGroupId);
      editor.loadFiles([{ name: filename, content: source }]);
      return { ok: true, summary: `Updated ${filename} (${source.split('\n').length} lines)` };
    }

    case 'load_example': {
      const rawId = String(args.exampleId ?? '').trim();
      const match =
        YY_EXAMPLES.find((e) => e.id === rawId) ??
        YY_EXAMPLES.find((e) => e.id === `yy-${rawId}`);
      if (!match) {
        return {
          ok: false,
          summary: `Unknown example "${rawId}". Available: ${YY_EXAMPLES.map((e) => e.id).join(', ')}`,
        };
      }
      await loadExample(match);
      return { ok: true, summary: `Loaded example "${match.title}"` };
    }

    case 'run_simulation': {
      const board = activeBoard ?? useSimulatorStore.getState().boards[0];
      if (!board) return { ok: false, summary: 'No board to run.' };
      if (board.running) {
        sim.stopBoard(board.id);
        await new Promise((r) => setTimeout(r, 200));
      }
      if (board.languageMode === 'micropython') {
        const files = useEditorStore.getState().getGroupFiles(board.activeFileGroupId);
        await sim.loadMicroPythonProgram(
          board.id,
          files.map((f) => ({ name: f.name, content: f.content })),
        );
      }
      sim.startBoard(board.id);
      return { ok: true, summary: `Started ESP-EMU simulation on ${board.boardKind}` };
    }

    case 'stop_simulation': {
      sim.boards.forEach((b) => sim.stopBoard(b.id));
      return { ok: true, summary: 'Stopped ESP-EMU simulation' };
    }

    default:
      return { ok: false, summary: `Unknown tool "${name}"` };
  }
}

export const YY_AI_TOOL_SCHEMAS = [
  {
    type: 'function',
    function: {
      name: 'get_workspace_state',
      description: 'Inspect current YYStudio board, connected modules, wires, code files, and recent serial output.',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'list_hardware',
      description: 'List all official YYStudio boards (esp32-c3-tft-devkit, spark-c3), 9 modules, and example IDs.',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'switch_board',
      description: 'Switch the canvas to one of YYStudio official boards.',
      parameters: {
        type: 'object',
        properties: {
          board: { type: 'string', enum: ['esp32-c3-tft-devkit', 'spark-c3'] },
        },
        required: ['board'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'add_module',
      description: 'Add and auto-wire an official YYStudio module onto the active board.',
      parameters: {
        type: 'object',
        properties: {
          moduleId: {
            type: 'string',
            enum: [
              'yy-imu-module',
              'yy-bme690-module',
              'yy-svm41-module',
              'yy-fpc-sht30',
              'yy-fpc-sht40',
              'yy-fpc-opt3001',
              'yy-usb-power-module',
              'yy-ch343p',
              'yy-tiny-serial',
            ],
          },
          address: { type: 'string', enum: ['0x76', '0x77'] },
          protocol: { type: 'string', enum: ['i2c', 'uart'] },
          autoWire: { type: 'boolean' },
        },
        required: ['moduleId'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'remove_module',
      description: 'Remove a module from the canvas by its componentId.',
      parameters: {
        type: 'object',
        properties: { componentId: { type: 'string' } },
        required: ['componentId'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'set_sensor_values',
      description: 'Update live sensor stimulus values (pushes straight into running ESP-EMU).',
      parameters: {
        type: 'object',
        properties: {
          componentId: { type: 'string' },
          values: { type: 'object' },
        },
        required: ['componentId', 'values'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'update_code',
      description: 'Write complete runnable MicroPython (preferred for zero-backend ESP-EMU) or Arduino C++ code into the editor.',
      parameters: {
        type: 'object',
        properties: {
          languageMode: { type: 'string', enum: ['micropython', 'arduino'] },
          source: { type: 'string' },
        },
        required: ['languageMode', 'source'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'load_example',
      description: 'Load one of the curated official YYStudio example projects.',
      parameters: {
        type: 'object',
        properties: { exampleId: { type: 'string' } },
        required: ['exampleId'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'run_simulation',
      description: 'Start or restart the browser ESP-EMU simulation on the active board.',
      parameters: { type: 'object', properties: {} },
    },
  },
];

const SYSTEM_PROMPT = `You are the YYStudio Hardware Playground AI Engineer inside Velxio + ESP-EMU.
Strictly work ONLY with YYStudio's official hardware:
- Boards:
  1. esp32-c3-tft-devkit (C003 V3): SDA=GPIO8, SCL=GPIO10, FPC2 3.3V (FPC_3V3, FPC_GND, FPC_SDA=8, FPC_SCL=10, FPC_INT=7), Grove CON1 5V VBUS (GROVE_5V, GROVE_GND, GROVE_SDA=8, GROVE_SCL=10), TFT BLK=GPIO5.
  2. spark-c3 (ESP01-C3): 2x4 header RXD=GPIO20, IO9=GPIO9 (USB Power active-LOW relay), 3V3, RST, GND, IO2=GPIO2 (SCL), IO8=GPIO8 (SDA), TXD=GPIO21; onboard Blue USR LED=GPIO18.
- Modules: yy-imu-module (0x68+0x10), yy-bme690-module (0x76/0x77), yy-svm41-module (0x6A/UART, MUST power from 3V3 header on ESP32-C3!), yy-fpc-sht30 (0x44, 2.15-5.5V), yy-fpc-sht40 (0x44, 3.6V MAX — NEVER 5V!), yy-fpc-opt3001 (0x44 + active-LOW INT, 3.6V MAX — NEVER 5V!), yy-usb-power-module (IO9 active-LOW relay), yy-ch343p, yy-tiny-serial.
Prefer MicroPython when the user wants immediate zero-backend execution in browser ESP-EMU. Reply concisely in the user's language (Chinese or English).`;

export async function checkAiRelayStatus(): Promise<{
  available: boolean;
  model: string;
  localRelayAvailable: boolean;
}> {
  try {
    const res = await fetch(yyApiUrl('ai/status'));
    if (!res.ok) return { available: false, model: '', localRelayAvailable: false };
    return await res.json();
  } catch {
    return { available: false, model: '', localRelayAvailable: false };
  }
}

export async function runYYAiChat(
  history: AiChatMessage[],
  customConfig: AiCustomConfig,
  onToolEvent?: (evt: { name: string; summary: string; ok: boolean }) => void,
): Promise<string> {
  const messages: AiChatMessage[] = [{ role: 'system', content: SYSTEM_PROMPT }, ...history];
  const hasCustom = Boolean(customConfig.baseUrl.trim() && customConfig.model.trim());

  for (let round = 0; round < 6; round++) {
    let data: any;
    const payload = {
      messages,
      tools: YY_AI_TOOL_SCHEMAS,
      tool_choice: 'auto',
      temperature: 0.2,
      ...(hasCustom ? { customConfig } : {}),
    };

    // Try local Vite relay first; fall back to direct fetch if customConfig is set on static hosting
    let res = await fetch(yyApiUrl('ai/chat'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }).catch(() => null);

    if ((!res || res.status === 404) && hasCustom) {
      const cleaned = customConfig.baseUrl.trim().replace(/\/+$/, '');
      const url = cleaned.endsWith('/chat/completions') ? cleaned : `${cleaned}/chat/completions`;
      res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(customConfig.apiKey ? { Authorization: `Bearer ${customConfig.apiKey}` } : {}),
        },
        body: JSON.stringify({
          model: customConfig.model.trim(),
          messages,
          tools: YY_AI_TOOL_SCHEMAS,
          tool_choice: 'auto',
          temperature: 0.2,
        }),
      });
    }

    if (!res) throw new Error('Unable to reach AI endpoint. Configure an API key in AI Settings.');
    data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.error?.message || data?.message || `AI HTTP ${res.status}`);
    }

    const msg = data?.choices?.[0]?.message;
    if (!msg) throw new Error('Empty response from AI provider.');

    const toolCalls = Array.isArray(msg.tool_calls) ? msg.tool_calls : [];
    if (!toolCalls.length) {
      return String(msg.content ?? '').trim() || 'Done.';
    }

    messages.push({
      role: 'assistant',
      content: String(msg.content ?? ''),
      tool_calls: toolCalls,
    });

    for (const tc of toolCalls) {
      const fnName = tc?.function?.name;
      let parsedArgs: Record<string, unknown> = {};
      try {
        parsedArgs = tc?.function?.arguments ? JSON.parse(tc.function.arguments) : {};
      } catch {
        parsedArgs = {};
      }
      const result = await executeYYTool(fnName, parsedArgs);
      onToolEvent?.({ name: fnName, summary: result.summary, ok: result.ok });
      messages.push({
        role: 'tool',
        tool_call_id: tc.id,
        content: JSON.stringify(result),
      });
    }
  }

  return 'Completed requested YYStudio hardware actions.';
}

/**
 * Subscribe the open Velxio editor tab to the local MCP Agent Bridge SSE stream
 * so external AI agents (Claude Code / Codex / Cursor) drive the live canvas.
 */
export function connectVelxioAgentBridge(callbacks: {
  onStatus?: (connected: boolean) => void;
  onActivity?: (evt: AgentActivityEvent) => void;
}): () => void {
  if (typeof EventSource === 'undefined') return () => {};
  let disposed = false;
  let es: EventSource | null = null;
  let syncTimer: number | null = null;

  const pushStateSync = () => {
    const sim = useSimulatorStore.getState();
    const editor = useEditorStore.getState();
    const board = sim.boards.find((b) => b.id === sim.activeBoardId) ?? sim.boards[0];
    if (!board) return;
    const files = editor.getGroupFiles(board.activeFileGroupId);
    void fetch(yyApiUrl('bridge/sync'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        board: board.boardKind,
        framework: board.languageMode,
        source: files[0]?.content ?? '',
        components: sim.components,
        wires: sim.wires,
        serialOutput: board.serialOutput.slice(-8000),
        runtimeState: board.running ? 'running' : 'idle',
      }),
    }).catch(() => {});
  };

  const scheduleSync = () => {
    if (disposed) return;
    if (syncTimer !== null) window.clearTimeout(syncTimer);
    syncTimer = window.setTimeout(pushStateSync, 450);
  };

  const unsubSim = useSimulatorStore.subscribe(scheduleSync);
  const unsubEd = useEditorStore.subscribe(scheduleSync);

  try {
    es = new EventSource(yyApiUrl('bridge/events'));
    es.addEventListener('hello', () => {
      callbacks.onStatus?.(true);
      pushStateSync();
    });
    es.addEventListener('agent_activity', (ev) => {
      try {
        callbacks.onActivity?.(JSON.parse((ev as MessageEvent).data));
      } catch {
        /* ignore */
      }
    });
    es.addEventListener('velxio_command', async (ev) => {
      try {
        const msg = JSON.parse((ev as MessageEvent).data);
        const cmd = msg?.command;
        if (!cmd?.action) return;
        if (cmd.action === 'create_circuit' || cmd.action === 'update_circuit') {
          if (cmd.action === 'create_circuit' && cmd.board) {
            await executeYYTool('switch_board', { board: cmd.board });
          }
          for (const rem of cmd.removeIds ?? []) {
            await executeYYTool('remove_module', { componentId: rem });
          }
          for (const mod of cmd.addModules ?? []) {
            await executeYYTool('add_module', {
              moduleId: mod,
              address: cmd.bme690Address,
              protocol: cmd.svm41Protocol,
              autoWire: true,
            });
          }
        } else {
          await executeYYTool(cmd.action, cmd);
        }
        scheduleSync();
      } catch {
        /* ignore */
      }
    });
    es.onerror = () => {
      callbacks.onStatus?.(false);
    };
  } catch {
    callbacks.onStatus?.(false);
  }

  return () => {
    disposed = true;
    unsubSim();
    unsubEd();
    if (syncTimer !== null) window.clearTimeout(syncTimer);
    es?.close();
  };
}
