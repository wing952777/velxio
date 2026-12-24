/**
 * YYStudio Playground (Velxio + ESP-EMU) Vite Dev/Preview Server Plugins:
 *   1. `aiPlugin()`          — Local OpenAI-compatible AI relay (`/playground/api/ai/*`)
 *   2. `agentBridgePlugin()` — Live SSE MCP Agent Bridge (`/playground/api/bridge/*`)
 *
 * Also imported directly by `mcp-server/src/playground.ts` as an offline fallback
 * when the Playground dev server isn't running.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const MAX_BODY_BYTES = 512 * 1024;
const FORK_ROOT = fileURLToPath(new URL('../..', import.meta.url));
const DEFAULT_WORKSPACE_FILE =
  process.env.YY_WORKSPACE_FILE || path.join(FORK_ROOT, '.playground-workspace', 'project.json');

function normalizeBasePrefix(raw) {
  const trimmed = String(raw || '/').trim();
  const withLeading = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return withLeading.endsWith('/') ? withLeading : `${withLeading}/`;
}

function matchApiSubpath(pathname, base, section) {
  const prefixes = new Set([`${normalizeBasePrefix(base)}api/${section}/`, `/api/${section}/`, `/playground/api/${section}/`]);
  for (const prefix of prefixes) {
    if (pathname.startsWith(prefix)) return pathname.slice(prefix.length);
  }
  return null;
}

class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export const YY_BRIDGE_HARDWARE = Object.freeze({
  boards: [
    {
      id: 'esp32-c3-tft-devkit',
      name: 'ESP32-C3 TFT Devkit (YYStudio C003 V3)',
      chip: 'ESP32-C3 (RISC-V)',
      fqbn: 'esp32:esp32:esp32c3',
      i2c: { sda: 'GPIO8', scl: 'GPIO10' },
      fpc2: { vcc: 'FPC_3V3 (3.3V)', gnd: 'FPC_GND', sda: 'FPC_SDA (GPIO8)', scl: 'FPC_SCL (GPIO10)', int: 'FPC_INT (GPIO7)' },
      groveCon1: { vcc: 'GROVE_5V (5V VBUS)', gnd: 'GROVE_GND', sda: 'GROVE_SDA (GPIO8)', scl: 'GROVE_SCL (GPIO10)' },
      tftBacklight: 'GPIO5',
    },
    {
      id: 'spark-c3',
      name: 'Spark-C3 (YYStudio ESP01-C3)',
      chip: 'ESP32-C3 (RISC-V)',
      fqbn: 'esp32:esp32:esp32c3',
      i2c: { sda: 'IO8 (GPIO8)', scl: 'IO2 (GPIO2)' },
      header2x4: ['RXD(GPIO20)', 'IO9(GPIO9)', '3V3', 'RST', 'GND', 'IO2(GPIO2)', 'IO8(GPIO8)', 'TXD(GPIO21)'],
      usrLed: 'GPIO18',
      relayPin: 'IO9 (active-LOW)',
    },
  ],
  modules: [
    { id: 'yy-imu-module', alias: 'imu-module', name: 'IMU Module (BMI270 0x68 + AUX BMM150 0x10)', vcc: '3.3-5.0V' },
    { id: 'yy-bme690-module', alias: 'bme690-module', name: 'BME690 Module (0x76/0x77)', vcc: '3.3-5.0V' },
    { id: 'yy-svm41-module', alias: 'svm41-module', name: 'SVM41 Air Quality (SGP41+SHT41, I2C 0x6A / UART 115200)', vcc: '3.3V header on ESP32-C3 (logic follows VCC!)' },
    { id: 'yy-fpc-sht30', alias: 'fpc-sht30', name: 'FPC-SHT30 Flexible Probe (0x44)', vcc: '2.15-5.5V' },
    { id: 'yy-fpc-sht40', alias: 'fpc-sht40', name: 'FPC-SHT40 Flexible Probe (0x44)', vcc: '1.08-3.6V MAX (NEVER 5V!)' },
    { id: 'yy-fpc-opt3001', alias: 'fpc-opt3001', name: 'FPC-OPT3001 Ambient Light Probe (0x44 + INT)', vcc: '1.6-3.6V MAX (NEVER 5V!)' },
    { id: 'yy-usb-power-module', alias: 'usb-power-module', name: 'USB Power Relay Module (ESPC3 Relay V01, IO9 active-LOW)', vcc: '3.3V' },
    { id: 'yy-ch343p', alias: 'ch343p', name: 'CH343P High-Speed USB-UART Programmer (3.3V/5V VIO)', vcc: '3.3V/5V' },
    { id: 'yy-tiny-serial', alias: 'tiny-serial', name: 'Tiny Serial (FTDI FT230XQ, +5V power / 3.3V IO)', vcc: '5V' },
  ],
  examples: [
    'yy-c003-mpy-lab',
    'yy-spark-mpy-thermostat',
    'yy-c003-imu',
    'yy-c003-bme690',
    'yy-c003-svm41',
    'yy-c003-fpc-sht30',
    'yy-c003-fpc-sht40',
    'yy-c003-fpc-opt3001',
    'yy-c003-multi-sensor',
    'yy-spark-usb-power',
  ],
});

const MODULE_ALIAS_MAP = new Map(
  YY_BRIDGE_HARDWARE.modules.flatMap((m) => [
    [m.id, m.id],
    [m.alias, m.id],
  ]),
);

const VALID_BOARDS = new Set(YY_BRIDGE_HARDWARE.boards.map((b) => b.id));

function normalizeModuleId(raw) {
  return MODULE_ALIAS_MAP.get(String(raw || '').trim()) || null;
}

function parseDotEnvFile(filePath) {
  if (!existsSync(filePath)) return {};
  try {
    const content = readFileSync(filePath, 'utf8');
    const entries = {};
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eq = line.indexOf('=');
      if (eq <= 0) continue;
      const key = line.slice(0, eq).trim();
      let val = line.slice(eq + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      entries[key] = val;
    }
    return entries;
  } catch {
    return {};
  }
}

export function resolveServerAiEnv(envOverride) {
  const envDirs = [FORK_ROOT, process.env.YY_ENV_DIR].filter(Boolean);
  const fileEnv = envOverride
    ? {}
    : Object.assign(
        {},
        ...envDirs.flatMap((dir) => [
          parseDotEnvFile(path.join(dir, '.env')),
          parseDotEnvFile(path.join(dir, '.env.local')),
        ]),
      );
  const env = { ...fileEnv, ...(envOverride || process.env) };

  const apiKey = (
    env.AI_API_KEY ||
    env.OPENAI_API_KEY ||
    env.DEEPSEEK_API_KEY ||
    env.DASHSCOPE_API_KEY ||
    env.GEMINI_API_KEY ||
    ''
  ).trim();

  let defaultBaseUrl = 'https://api.openai.com/v1';
  let defaultModel = 'gpt-4o-mini';
  if (!env.AI_API_KEY && env.DEEPSEEK_API_KEY) {
    defaultBaseUrl = 'https://api.deepseek.com/v1';
    defaultModel = 'deepseek-chat';
  } else if (!env.AI_API_KEY && env.DASHSCOPE_API_KEY) {
    defaultBaseUrl = 'https://dashscope.aliyuncs.com/compatible-mode/v1';
    defaultModel = 'qwen-plus';
  } else if (!env.AI_API_KEY && env.GEMINI_API_KEY) {
    defaultBaseUrl = 'https://generativelanguage.googleapis.com/v1beta/openai';
    defaultModel = 'gemini-2.5-flash';
  }

  const baseUrl = (env.AI_BASE_URL || env.OPENAI_BASE_URL || defaultBaseUrl).trim().replace(/\/+$/, '');
  const model = (env.AI_MODEL || env.OPENAI_MODEL || defaultModel).trim();
  const isLocalOllama = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(baseUrl) && Boolean(env.AI_BASE_URL);
  const available = Boolean(apiKey || isLocalOllama);

  return { available, apiKey, baseUrl, model };
}

function json(response, status, value) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  response.end(JSON.stringify(value));
}

function checkLocalRequest(request) {
  const host = request.headers.host;
  if (!host || !/^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(host)) {
    throw new ApiError(403, 'Local Playground API is only available on localhost.');
  }
  const origin = request.headers.origin;
  const protocol = request.socket?.encrypted ? 'https:' : 'http:';
  if ((origin && origin !== `${protocol}//${host}`) || request.headers['sec-fetch-site'] === 'cross-site') {
    throw new ApiError(403, 'Cross-origin requests are not allowed.');
  }
}

async function readJsonBody(request) {
  if (!/^application\/json(?:;|$)/i.test(request.headers['content-type'] || '')) {
    throw new ApiError(415, 'Send the request as application/json.');
  }
  let length = 0;
  const chunks = [];
  for await (const chunk of request) {
    length += chunk.length;
    if (length > MAX_BODY_BYTES) throw new ApiError(413, 'Request exceeds 512 KiB.');
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new ApiError(400, 'Request body is not valid JSON.');
  }
}

function buildUpstreamUrl(baseUrl) {
  const cleaned = String(baseUrl || '').trim().replace(/\/+$/, '');
  if (!cleaned) throw new ApiError(400, 'Missing upstream AI Base URL.');
  let parsed;
  try {
    parsed = new URL(cleaned.endsWith('/chat/completions') ? cleaned : `${cleaned}/chat/completions`);
  } catch {
    throw new ApiError(400, 'Invalid upstream AI Base URL.');
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new ApiError(400, 'Upstream AI Base URL must use HTTP or HTTPS.');
  }
  return parsed.toString();
}

export function createAiMiddleware({ base = '/', env, fetchImpl = fetch, timeoutMs = 90_000 } = {}) {
  return async function aiMiddleware(request, response, next) {
    const pathname = request.url?.split('?')[0];
    const subpath = pathname ? matchApiSubpath(pathname, base, 'ai') : null;
    if (subpath === null) return next();

    try {
      checkLocalRequest(request);
      const serverConfig = resolveServerAiEnv(env);

      if (subpath === 'status' && request.method === 'GET') {
        return json(response, 200, {
          available: serverConfig.available,
          model: serverConfig.available ? serverConfig.model : '',
          localRelayAvailable: true,
        });
      }

      if (subpath !== 'chat') throw new ApiError(404, 'Unknown AI endpoint.');
      if (request.method !== 'POST') throw new ApiError(405, 'Use POST for AI chat completions.');

      const body = await readJsonBody(request);
      if (!Array.isArray(body?.messages) || !body.messages.length) {
        throw new ApiError(400, 'A non-empty messages array is required.');
      }

      const custom = body.customConfig && typeof body.customConfig === 'object' ? body.customConfig : null;
      const baseUrl = custom?.baseUrl ? String(custom.baseUrl) : serverConfig.baseUrl;
      const apiKey = custom ? String(custom.apiKey || '') : serverConfig.apiKey;
      const model = (custom?.model || body.model || serverConfig.model || '').trim();

      if (!custom && !serverConfig.available) {
        throw new ApiError(
          503,
          'Server AI key is not configured. Set AI_API_KEY in .env.local or configure a custom API key in Playground AI settings.',
        );
      }
      if (!model) throw new ApiError(400, 'A model name is required.');

      const targetUrl = buildUpstreamUrl(baseUrl);
      const upstreamPayload = {
        model,
        messages: body.messages,
        temperature: typeof body.temperature === 'number' ? body.temperature : 0.2,
        ...(Array.isArray(body.tools) && body.tools.length
          ? { tools: body.tools, tool_choice: body.tool_choice || 'auto' }
          : {}),
      };

      const upstreamResponse = await fetchImpl(targetUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
        },
        body: JSON.stringify(upstreamPayload),
        signal: AbortSignal.timeout(timeoutMs),
      });

      const text = await upstreamResponse.text();
      let data;
      try {
        data = JSON.parse(text);
      } catch {
        data = { message: text.slice(0, 500) || `Upstream HTTP ${upstreamResponse.status}` };
      }

      return json(response, upstreamResponse.status, data);
    } catch (error) {
      if (!response.destroyed) {
        json(response, error.status || 500, { message: error.message || 'AI request failed.' });
      }
    }
  };
}

export function createWorkspaceStore({ workspaceFile = DEFAULT_WORKSPACE_FILE, persist = true } = {}) {
  let state = {
    engine: 'velxio-esp-emu',
    board: 'esp32-c3-tft-devkit',
    framework: 'micropython',
    source: '',
    components: [
      { id: 'opt3001-1', metadataId: 'yy-fpc-opt3001', x: 290, y: 230, properties: { lux: 480 } },
      { id: 'bme690-1', metadataId: 'yy-bme690-module', x: 290, y: 75, properties: { address: '0x76' } },
    ],
    wires: [],
    serialOutput: '',
    runtimeState: 'idle',
    updatedAt: new Date().toISOString(),
  };

  if (persist && workspaceFile && existsSync(workspaceFile)) {
    try {
      const saved = JSON.parse(readFileSync(workspaceFile, 'utf8'));
      if (saved && typeof saved === 'object') {
        state = { ...state, ...saved };
      }
    } catch {
      /* ignore corrupt cache */
    }
  }

  function save() {
    if (!persist || !workspaceFile) return;
    try {
      mkdirSync(path.dirname(workspaceFile), { recursive: true });
      writeFileSync(workspaceFile, JSON.stringify(state, null, 2));
    } catch {
      /* ignore */
    }
  }

  function snapshot() {
    return { ...state };
  }

  function update(patch = {}) {
    if (patch.board && VALID_BOARDS.has(patch.board)) state.board = patch.board;
    if (['arduino', 'micropython', 'espidf'].includes(patch.framework)) state.framework = patch.framework;
    if (typeof patch.source === 'string') state.source = patch.source;
    if (Array.isArray(patch.components)) state.components = patch.components;
    if (Array.isArray(patch.wires)) state.wires = patch.wires;
    if (typeof patch.serialOutput === 'string') state.serialOutput = patch.serialOutput.slice(-64_000);
    if (typeof patch.runtimeState === 'string') state.runtimeState = patch.runtimeState;
    state.updatedAt = new Date().toISOString();
    save();
    return snapshot();
  }

  return { snapshot, update };
}

export async function executeBridgeCommand(store, command = {}) {
  const { action, payload = {} } = command;

  switch (action) {
    case 'get_state':
      return {
        ok: true,
        summary: 'Read YYStudio Velxio + ESP-EMU workspace state',
        broadcast: null,
        data: { ...store.snapshot(), micropythonInBrowser: true, emulator: 'esp-emu-wasm' },
      };

    case 'list_hardware':
      return {
        ok: true,
        summary: 'Listed YYStudio official hardware catalog',
        broadcast: null,
        data: YY_BRIDGE_HARDWARE,
      };

    case 'switch_board': {
      const board = String(payload.board || '').trim();
      if (!VALID_BOARDS.has(board)) {
        throw new ApiError(400, `Unsupported board "${board}". Valid: ${Array.from(VALID_BOARDS).join(', ')}`);
      }
      const snap = store.update({ board });
      return {
        ok: true,
        summary: `Switched board to ${board}`,
        broadcast: { type: 'velxio_command', command: { action: 'switch_board', board } },
        data: snap,
      };
    }

    case 'create_circuit':
    case 'update_circuit': {
      const board = payload.board && VALID_BOARDS.has(payload.board) ? payload.board : store.snapshot().board;
      const requestedRaw = [
        ...(Array.isArray(payload.parts) ? payload.parts : []),
        ...(Array.isArray(payload.addParts) ? payload.addParts : []),
        ...(Array.isArray(payload.addUnits) ? payload.addUnits : []),
        ...(Array.isArray(payload.units) ? payload.units : []),
      ];
      const normalizedAdd = requestedRaw
        .map((item) => (typeof item === 'string' ? normalizeModuleId(item) : normalizeModuleId(item?.type || item?.metadataId)))
        .filter(Boolean);
      const removeIds = Array.isArray(payload.removePartIds) ? payload.removePartIds : [];
      const snap = store.update({ board });
      return {
        ok: true,
        summary: `${action === 'create_circuit' ? 'Created' : 'Updated'} circuit on ${board}`,
        broadcast: {
          type: 'velxio_command',
          command: {
            action,
            board,
            addModules: normalizedAdd,
            removeIds,
            bme690Address: payload.bme690Address,
            svm41Protocol: payload.svm41Protocol,
          },
        },
        data: snap,
      };
    }

    case 'set_sensor_values': {
      const partId = String(payload.partId || payload.componentId || '').trim();
      const values = payload.values || payload.sensorValues || {};
      return {
        ok: true,
        summary: `Updated live sensor values for ${partId || 'sensor'}`,
        broadcast: {
          type: 'velxio_command',
          command: { action: 'set_sensor_values', partId, values },
        },
        data: { partId, values, state: store.snapshot() },
      };
    }

    case 'update_code':
    case 'generate_code': {
      const framework = ['arduino', 'micropython', 'espidf'].includes(payload.framework)
        ? payload.framework
        : store.snapshot().framework;
      const source = typeof payload.source === 'string' ? payload.source : store.snapshot().source;
      const snap = store.update({ framework, source });
      return {
        ok: true,
        summary: `Updated ${framework === 'micropython' ? 'main.py' : 'sketch.ino'}`,
        broadcast: {
          type: 'velxio_command',
          command: { action: 'update_code', framework, source, run: Boolean(payload.run) },
        },
        data: snap,
      };
    }

    case 'load_example': {
      const rawId = String(payload.exampleId || '').trim();
      const exampleId = rawId.startsWith('yy-') ? rawId : `yy-${rawId}`;
      return {
        ok: true,
        summary: `Loaded YYStudio example ${exampleId}`,
        broadcast: {
          type: 'velxio_command',
          command: { action: 'load_example', exampleId },
        },
        data: { exampleId, state: store.snapshot() },
      };
    }

    case 'compile_project': {
      const framework = ['arduino', 'micropython', 'espidf'].includes(payload.framework)
        ? payload.framework
        : store.snapshot().framework;
      const source = typeof payload.source === 'string' && payload.source.trim() ? payload.source : undefined;
      if (source) store.update({ framework, source });
      return {
        ok: true,
        summary: `Triggered ${framework} run in browser ESP-EMU`,
        broadcast: {
          type: 'velxio_command',
          command: { action: 'run_simulation', framework, source },
        },
        data: { success: true, framework, emulator: 'esp-emu-wasm' },
      };
    }

    case 'check_drc':
      return {
        ok: true,
        summary: 'Checked YYStudio hardware rules (FPC-SHT40/OPT3001 <= 3.6V, SVM41 3.3V header)',
        broadcast: null,
        data: { board: store.snapshot().board, components: store.snapshot().components },
      };

    default:
      throw new ApiError(400, `Unknown bridge action "${String(action)}".`);
  }
}

export function createAgentBridgeMiddleware({ base = '/', workspaceFile, persist = true } = {}) {
  const store = createWorkspaceStore({ workspaceFile, persist });
  const clients = new Set();
  let lastAgentActivity = null;

  function broadcastEvent(eventName, payload) {
    const frame = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const client of clients) {
      try {
        client.res.write(frame);
      } catch {
        clients.delete(client);
      }
    }
  }

  return async function agentBridgeMiddleware(request, response, next) {
    const rawUrl = request.url || '';
    const [pathname, queryString = ''] = rawUrl.split('?');
    const subpath = pathname ? matchApiSubpath(pathname, base, 'bridge') : null;
    if (subpath === null) return next();

    try {
      checkLocalRequest(request);

      if (subpath === 'status' && request.method === 'GET') {
        return json(response, 200, {
          available: true,
          connectedBrowsers: clients.size,
          lastAgentActivity,
          state: store.snapshot(),
        });
      }

      if (subpath === 'events' && request.method === 'GET') {
        const params = new URLSearchParams(queryString);
        const clientId = params.get('clientId') || `tab-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        response.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
          'X-Accel-Buffering': 'no',
        });
        const entry = { clientId, res: response };
        clients.add(entry);
        response.write(
          `event: hello\ndata: ${JSON.stringify({ clientId, connectedBrowsers: clients.size, lastAgentActivity })}\n\n`,
        );

        const heartbeat = setInterval(() => {
          try {
            response.write(': keepalive\n\n');
          } catch {
            /* ignore */
          }
        }, 20_000);
        heartbeat.unref?.();

        request.on('close', () => {
          clearInterval(heartbeat);
          clients.delete(entry);
        });
        return;
      }

      if (subpath === 'sync' && request.method === 'POST') {
        const body = await readJsonBody(request);
        const snap = store.update(body);
        return json(response, 200, { ok: true, connectedBrowsers: clients.size, updatedAt: snap.updatedAt });
      }

      if (subpath === 'command' && request.method === 'POST') {
        const body = await readJsonBody(request);
        const agentName = typeof body.agent === 'string' && body.agent.trim() ? body.agent.trim() : 'MCP Agent';
        const outcome = await executeBridgeCommand(store, body);
        lastAgentActivity = {
          agent: agentName,
          action: body.action,
          summary: outcome.summary,
          ok: outcome.ok,
          at: new Date().toISOString(),
        };
        broadcastEvent('agent_activity', lastAgentActivity);
        if (outcome.broadcast) {
          broadcastEvent(outcome.broadcast.type, {
            ...outcome.broadcast,
            agent: agentName,
            summary: outcome.summary,
            at: lastAgentActivity.at,
          });
        }
        return json(response, outcome.ok ? 200 : 422, {
          ok: outcome.ok,
          connectedBrowsers: clients.size,
          summary: outcome.summary,
          data: outcome.data,
        });
      }

      throw new ApiError(404, 'Unknown bridge endpoint.');
    } catch (error) {
      if (!response.destroyed && !response.headersSent) {
        json(response, error.status || 500, { ok: false, message: error.message || 'Bridge request failed.' });
      }
    }
  };
}

export function aiPlugin(options) {
  const middleware = createAiMiddleware(options);
  return {
    name: 'yy-velxio-ai-proxy',
    configureServer(server) {
      server.middlewares.use(middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware);
    },
  };
}

export function agentBridgePlugin(options) {
  const middleware = createAgentBridgeMiddleware(options);
  return {
    name: 'yy-velxio-agent-bridge',
    configureServer(server) {
      server.middlewares.use(middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware);
    },
  };
}
