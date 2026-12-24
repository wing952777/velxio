import { createBme690Registration, createBme690VirtualPart, validateBme690Pins } from './bme690VirtualPart.js';
import { createImuRegistration, createImuVirtualPart, validateImuPins } from './imuVirtualPart.js';
import { createOpt3001Registration, createOpt3001VirtualPart, validateOpt3001Pins } from './opt3001VirtualPart.js';
import { createSht30Registration, createSht30VirtualPart, validateSht30Pins } from './sht30VirtualPart.js';
import { createSht40Registration, createSht40VirtualPart, validateSht40Pins } from './sht40VirtualPart.js';
import {
    createSvm41Registration,
    createSvm41VirtualPart,
    encodeCosimRegister,
    encodeI2cClaim,
    makeI2cReply,
    makeUartReply,
    parseCosimFrame,
    parseCosimMessage,
    validateSvm41Pins,
} from './svm41VirtualPart.js';

// Web Worker running the ESP-EMU RISC-V emulation loop + YYStudio virtual sensor co-simulation

let wasm = null;
let emulator = null;
let running = false;
let batchSize = 50000;
let pendingLoad = null;
let relayUrl = '';
let lastRelayState = '';

const SNAPSHOT_INTERVAL_MS = 100;
const MAX_BUS_EVENTS_PER_SNAPSHOT = 48;
let lastSnapshot = 0;
let memWatch = null;
let virtualParts = new Map();
let detachedParts = new Set();
let busEventsBuffer = [];
let pendingUartFeedQueue = [];

const PART_DRIVERS = Object.freeze({
    imu: {
        validate: validateImuPins,
        createPart: createImuVirtualPart,
        createRegistration: createImuRegistration,
    },
    'imu-module': {
        validate: validateImuPins,
        createPart: createImuVirtualPart,
        createRegistration: createImuRegistration,
    },
    bme690: {
        validate: validateBme690Pins,
        createPart: createBme690VirtualPart,
        createRegistration: createBme690Registration,
    },
    'bme690-module': {
        validate: validateBme690Pins,
        createPart: createBme690VirtualPart,
        createRegistration: createBme690Registration,
    },
    svm41: {
        validate: validateSvm41Pins,
        createPart: createSvm41VirtualPart,
        createRegistration: createSvm41Registration,
    },
    'svm41-module': {
        validate: validateSvm41Pins,
        createPart: createSvm41VirtualPart,
        createRegistration: createSvm41Registration,
    },
    'fpc-sht30': {
        validate: validateSht30Pins,
        createPart: createSht30VirtualPart,
        createRegistration: createSht30Registration,
    },
    'fpc-sht40': {
        validate: validateSht40Pins,
        createPart: createSht40VirtualPart,
        createRegistration: createSht40Registration,
    },
    'fpc-opt3001': {
        validate: validateOpt3001Pins,
        createPart: createOpt3001VirtualPart,
        createRegistration: createOpt3001Registration,
    },
});

function createPassiveI2cSink({ address = 0x3C } = {}) {
    return {
        address,
        setNow() {},
        setData() {},
        powerCycle() {},
        i2c(request) {
            if (request.address !== address) return { ack: false, data: new Uint8Array() };
            return { ack: true, data: new Uint8Array(request.readLength || 0) };
        },
    };
}

function gpioNumber(value) {
    if (typeof value === 'number') return Number.isInteger(value) && value >= 0 ? value : null;
    const match = String(value || '').match(/^(?:GPIO)?(\d+)$/i);
    return match ? Number(match[1]) : null;
}

const nextSlice = new MessageChannel();
nextSlice.port1.onmessage = () => runLoop();

self.onerror = function(msg) {
    postMessage({ type: 'error', message: `Worker error: ${msg}` });
};
self.onunhandledrejection = function(e) {
    postMessage({ type: 'error', message: `Worker promise rejected: ${e.reason}` });
};

async function initWasm(wasmUrl) {
    try {
        const { default: init, WasmEmulator } = await import(wasmUrl);
        await init();
        wasm = { WasmEmulator };
        postMessage({ type: 'ready' });

        if (pendingLoad) {
            const msg = pendingLoad;
            pendingLoad = null;
            handleLoad(msg);
        }
    } catch (e) {
        postMessage({ type: 'error', message: `Failed to init WASM: ${e.message}` });
    }
}

function machineInfo() {
    return {
        pc: emulator.pc(),
        isXtensa: emulator.is_xtensa(),
        numHarts: emulator.num_harts(),
        cyclesPerUs: emulator.cycles_per_us(),
    };
}

function emulatedTimeUs() {
    if (!emulator) return 0;
    const cpu = emulator.cycles_per_us() || 160;
    return Math.round(emulator.cycles() / cpu);
}

function recordBusEvent(entry) {
    if (busEventsBuffer.length >= MAX_BUS_EVENTS_PER_SNAPSHOT) {
        busEventsBuffer.shift();
    }
    busEventsBuffer.push(entry);
}

function syncPartGpioOutputs(part, peer = '') {
    if (!emulator || !part || typeof part.gpioOutputs !== 'function') return;
    if (peer && detachedParts.has(peer)) return;
    for (const out of part.gpioOutputs()) {
        if (Number.isInteger(out.pin) && out.pin >= 0 && out.pin < 32) {
            emulator.gpio_set_input(out.pin, Boolean(out.high));
        }
    }
}

function releasePartGpioOutputs(part) {
    if (!emulator || !part || typeof part.gpioOutputs !== 'function') return;
    for (const out of part.gpioOutputs()) {
        if (Number.isInteger(out.pin) && out.pin >= 0 && out.pin < 32) {
            // Release open-drain / active-LOW sensor interrupt pins back to pulled-up HIGH
            emulator.gpio_set_input(out.pin, true);
        }
    }
}

function syncAllPartGpioOutputs() {
    for (const [peer, part] of virtualParts.entries()) {
        if (detachedParts.has(peer)) releasePartGpioOutputs(part);
        else syncPartGpioOutputs(part, peer);
    }
}

function formatHexPreview(bytes, maxLen = 4) {
    const slice = bytes.slice(0, maxLen);
    return Array.from(slice, b => b.toString(16).padStart(2, '0')).join(' ');
}

function serviceVirtualPart() {
    if (!emulator || !virtualParts.size) return 0;
    let frames = 0;
    while (true) {
        const frame = emulator.cosim_take_outbound();
        if (!frame.length) break;
        const decoded = parseCosimFrame(frame);
        if (!decoded) continue;
        const message = parseCosimMessage(decoded.payload);
        if (decoded.topic.startsWith('@')) {
            const peer = decoded.topic.slice(1);
            const part = virtualParts.get(peer);
            if (!part) continue;
            if (message.registerAck === false) {
                throw new Error(`Virtual part "${peer}" registration was refused by ESP-EMU.`);
            }
            if (message.simTimeNs !== undefined) part.setNow(message.simTimeNs);
            if (message.isReset) part.powerCycle();
            if (message.i2c) {
                const isDetached = detachedParts.has(peer);
                const result = isDetached
                    ? { ack: false, data: new Uint8Array() }
                    : part.i2c(message.i2c);
                if (!isDetached) syncPartGpioOutputs(part, peer);
                if (!peer.startsWith('__passive_')) {
                    recordBusEvent({
                        tUs: Math.round((message.i2c.simTimeNs || 0) / 1000) || emulatedTimeUs(),
                        peer,
                        bus: 'i2c',
                        address: `0x${message.i2c.address.toString(16).padStart(2, '0')}`,
                        writeLen: message.i2c.write.length,
                        readLen: message.i2c.readLength,
                        ack: Boolean(result.ack),
                        detached: isDetached,
                        preview: isDetached
                            ? 'UNPLUGGED (NACK)'
                            : message.i2c.write.length
                                ? `W:${formatHexPreview(message.i2c.write)}`
                                : `R:${formatHexPreview(result.data)}`,
                    });
                }
                emulator.cosim_push_inbound(
                    peer,
                    makeI2cReply(message.i2c.correlationId, result.data, result.ack),
                );
                emulator.cosim_service();
            } else if (message.uart && typeof part.uart === 'function') {
                const isDetached = detachedParts.has(peer);
                const response = isDetached
                    ? new Uint8Array()
                    : part.uart(message.uart.data, message.uart.simTimeNs);
                if (!isDetached) syncPartGpioOutputs(part, peer);
                recordBusEvent({
                    tUs: Math.round((message.uart.simTimeNs || 0) / 1000) || emulatedTimeUs(),
                    peer,
                    bus: 'uart',
                    address: 'UART',
                    writeLen: message.uart.data.length,
                    readLen: response.length,
                    ack: response.length > 0,
                    detached: isDetached,
                    preview: isDetached ? 'UNPLUGGED' : `TX:${formatHexPreview(message.uart.data)}`,
                });
                if (response.length) {
                    emulator.cosim_push_inbound(peer, makeUartReply(response, message.uart.simTimeNs));
                    emulator.cosim_service();
                }
            }
        } else {
            for (const [peer, part] of virtualParts.entries()) {
                if (message.simTimeNs !== undefined) part.setNow(message.simTimeNs);
                if (message.isReset) part.powerCycle();
                if (!detachedParts.has(peer)) syncPartGpioOutputs(part, peer);
            }
        }
        frames += 1;
    }
    return frames;
}

function normalizePartEntries(config) {
    if (!config || typeof config !== 'object') return [];
    if (Array.isArray(config.parts)) {
        return config.parts
            .filter(entry => entry && typeof entry === 'object' && PART_DRIVERS[entry.type || entry.id])
            .map(entry => ({
                peer: String(entry.id || entry.type),
                type: String(entry.type || entry.id),
                config: entry,
            }));
    }
    return Object.entries(config)
        .filter(([key, value]) => PART_DRIVERS[key] && value && typeof value === 'object')
        .map(([key, value]) => ({
            peer: key,
            type: key,
            config: value,
        }));
}

function setupVirtualPart(config) {
    virtualParts = new Map();
    detachedParts = new Set();
    busEventsBuffer = [];
    if (!config || typeof config !== 'object') return;
    const entries = normalizePartEntries(config);
    const registrations = [];
    const activeI2cBuses = new Map();

    for (const entry of entries) {
        const driver = PART_DRIVERS[entry.type];
        if (!driver || !driver.validate(entry.config)) continue;
        const part = driver.createPart(entry.config);
        virtualParts.set(entry.peer, part);
        if (entry.config.detached) {
            detachedParts.add(entry.peer);
        }
        registrations.push([
            entry.peer,
            driver.createRegistration({ ...entry.config, peerName: entry.peer }),
        ]);
        const sda = gpioNumber(entry.config.pins?.SDA);
        const scl = gpioNumber(entry.config.pins?.SCL);
        if (sda !== null && scl !== null && entry.config.protocol !== 'uart') {
            activeI2cBuses.set(`${sda}:${scl}`, { sda, scl });
        }
    }

    if (config.passiveOled0x3c !== false && activeI2cBuses.size > 0) {
        let index = 0;
        for (const bus of activeI2cBuses.values()) {
            const peer = `__passive_oled_${index++}`;
            virtualParts.set(peer, createPassiveI2cSink({ address: 0x3C }));
            registrations.push([peer, encodeCosimRegister(peer, [encodeI2cClaim(0x3C, bus.scl, bus.sda)])]);
        }
    }

    if (!registrations.length) return;
    emulator.cosim_attach(1000);
    for (const [peer, registration] of registrations) {
        emulator.cosim_push_inbound(peer, registration);
    }
    emulator.cosim_service();
    serviceVirtualPart();
    syncAllPartGpioOutputs();
    if (!emulator.cosim_has_consumer()) throw new Error('Virtual part registration was refused by ESP-EMU.');
}

function handleLoad(msg) {
    const chip = msg.chip || 'esp32c3';
    try {
        if (emulator) emulator.free();
        emulator = null;
        virtualParts = new Map();
        busEventsBuffer = [];
        pendingUartFeedQueue = [];
        emulator = new wasm.WasmEmulator(chip);
        lastRelayState = '';
        if (relayUrl) {
            emulator.net_set_relay(relayUrl);
        }
        if (msg.ssid) {
            emulator.set_wifi_config(msg.ssid, msg.password || '');
        }
        if (msg.rom) {
            emulator.load_rom_elf(new Uint8Array(msg.rom));
        } else if (emulator.has_default_rom()) {
            emulator.load_default_rom();
        } else {
            throw new Error(`No ROM provided and no embedded default for chip ${chip}`);
        }
        if (msg.efuse) {
            emulator.load_efuse(new Uint8Array(msg.efuse));
        }
        emulator.set_boot_from_rom(!msg.skipRom);
        const data = new Uint8Array(msg.firmware);
        emulator.load_firmware(data);
        setupVirtualPart(msg.simulation);
        const activeParts = [...virtualParts.keys()].filter(k => !k.startsWith('__passive_'));
        postMessage({ type: 'loaded', chip, ...machineInfo(), virtualPart: activeParts[0] || null, virtualParts: activeParts });
        sendSnapshot(true);
    } catch (err) {
        postMessage({ type: 'error', message: `Load failed: ${err}` });
    }
}

function relayUrlError(url) {
    try {
        const u = new URL(url);
        if (!['ws:', 'wss:', 'http:', 'https:'].includes(u.protocol)) return 'it must start with ws://, wss://, http:// or https://';
        return u.hostname ? null : 'it has no host';
    } catch {
        return 'it is not a valid URL';
    }
}

function setRelay(url) {
    const bad = url && relayUrlError(url);
    if (bad) {
        postMessage({ type: 'error', message: `Relay URL ${url}: ${bad}` });
        postMessage({ type: 'relay_failed' });
        return;
    }
    relayUrl = url;
    lastRelayState = '';
    if (!emulator) return;
    try {
        emulator.net_set_relay(url);
        if (!url) emulator.net_enable(false);
    } catch (e) {
        relayUrl = '';
        postMessage({ type: 'error', message: `Relay: ${e}` });
        postMessage({ type: 'relay_failed' });
    }
    postRelayState();
}

function postRelayState() {
    if (!emulator || !relayUrl) return;
    const state = emulator.net_relay_state();
    const key = JSON.stringify(state);
    if (key === lastRelayState) return;
    lastRelayState = key;
    postMessage({ type: 'relay_state', state });
}

function enqueueChunkedUartBytes(bytes, chunkSize = 48) {
    for (let offset = 0; offset < bytes.length; offset += chunkSize) {
        pendingUartFeedQueue.push(bytes.slice(offset, offset + chunkSize));
    }
}

function drainOneUartChunk() {
    if (!emulator || !pendingUartFeedQueue.length) return;
    const nextChunk = pendingUartFeedQueue.shift();
    emulator.uart_input(nextChunk);
}

onmessage = function(e) {
    const msg = e.data;

    switch (msg.type) {
        case 'init':
            initWasm(msg.wasmUrl);
            break;

        case 'load':
            if (!wasm) {
                pendingLoad = msg;
                postMessage({ type: 'error', message: 'WASM still loading, please wait...' });
            } else {
                handleLoad(msg);
            }
            break;

        case 'start':
            running = true;
            runLoop();
            break;

        case 'stop':
            running = false;
            sendSnapshot(true);
            break;

        case 'step': {
            if (!emulator) break;
            serviceVirtualPart();
            let output = emulator.run_batch(1);
            serviceVirtualPart();
            if (emulator.needs_restart()) {
                if (output) postMessage({ type: 'uart_output', data: output });
                output = '';
                try {
                    emulator.restart();
                    serviceVirtualPart();
                    syncAllPartGpioOutputs();
                    postMessage({ type: 'restarted' });
                } catch (err) {
                    postMessage({ type: 'error', message: `Restart failed: ${err}` });
                }
            }
            postMessage({
                type: 'step',
                output: output,
                pc: emulator.pc(),
                cycles: emulator.cycles(),
            });
            sendSnapshot(true);
            break;
        }

        case 'reset': {
            running = false;
            pendingUartFeedQueue = [];
            if (emulator) {
                try {
                    emulator.restart();
                    serviceVirtualPart();
                    syncAllPartGpioOutputs();
                    postMessage({ type: 'reset', reloaded: true, ...machineInfo() });
                    sendSnapshot(true);
                } catch (err) {
                    postMessage({ type: 'error', message: `Reset failed: ${err}` });
                    postMessage({ type: 'reset', reloaded: false });
                }
            } else {
                postMessage({ type: 'reset', reloaded: false });
            }
            break;
        }

        case 'uart_input':
            if (emulator) {
                const raw = new Uint8Array(msg.data);
                if (raw.length <= 48) emulator.uart_input(raw);
                else enqueueChunkedUartBytes(raw, 48);
            }
            break;

        case 'exec_micropython': {
            if (emulator && typeof msg.code === 'string') {
                const normalized = msg.code.replace(/\r\n/g, '\n');
                const payload = new TextEncoder().encode(`\x03\x03\x05${normalized}\n\x04`);
                pendingUartFeedQueue = [];
                enqueueChunkedUartBytes(payload, 48);
                if (!running) {
                    running = true;
                    runLoop();
                }
                postMessage({ type: 'micropython_queued', bytes: payload.length });
            }
            break;
        }

        case 'part_update': {
            const peer = String(msg.peer || '');
            const part = virtualParts.get(peer);
            if (part && typeof part.setData === 'function') {
                part.setData(msg.data || {});
                if (!detachedParts.has(peer)) syncPartGpioOutputs(part, peer);
                postMessage({ type: 'part_updated', peer, state: typeof part.state === 'function' ? part.state() : {} });
            }
            break;
        }

        case 'part_detach': {
            const peer = String(msg.peer || '');
            if (peer && virtualParts.has(peer)) {
                detachedParts.add(peer);
                releasePartGpioOutputs(virtualParts.get(peer));
                postMessage({ type: 'part_connection', peer, connected: false });
                sendSnapshot(true);
            }
            break;
        }

        case 'part_attach': {
            const peer = String(msg.peer || '');
            if (peer && virtualParts.has(peer)) {
                detachedParts.delete(peer);
                const part = virtualParts.get(peer);
                if (part && typeof part.powerCycle === 'function') {
                    part.powerCycle();
                }
                if (msg.data && part && typeof part.setData === 'function') {
                    part.setData(msg.data);
                }
                syncPartGpioOutputs(part, peer);
                postMessage({ type: 'part_connection', peer, connected: true });
                sendSnapshot(true);
            }
            break;
        }

        case 'gpio_input':
            if (emulator) {
                emulator.gpio_set_input(msg.pin, !!msg.high);
                sendSnapshot(true);
            }
            break;

        case 'read_mem':
            if (emulator) {
                postMessage({
                    type: 'mem',
                    addr: msg.addr >>> 0,
                    bytes: emulator.read_memory(msg.addr >>> 0, msg.len),
                });
            }
            break;

        case 'mem_watch':
            memWatch = msg.addr == null ? null : { addr: msg.addr >>> 0, len: msg.len };
            if (memWatch && emulator) sendSnapshot(true);
            break;

        case 'relay_set':
            setRelay(msg.url);
            break;

        case 'set_batch_size':
            batchSize = msg.size;
            break;
    }
};

function runLoop() {
    if (!running || !emulator) return;

    const startTime = performance.now();
    let totalCycles = 0;
    let allOutput = '';
    let nextDelay = 0;
    let batchesSinceUartChunk = 0;

    while (running) {
        if (pendingUartFeedQueue.length && batchesSinceUartChunk === 0) {
            drainOneUartChunk();
        }
        batchesSinceUartChunk = (batchesSinceUartChunk + 1) % 30;

        serviceVirtualPart();
        if (virtualParts.size && emulator.cosim_awaiting_device()) break;
        const output = emulator.run_batch(batchSize);
        allOutput += output;
        totalCycles += batchSize;
        serviceVirtualPart();
        if (virtualParts.size && emulator.cosim_awaiting_device()) break;

        if (emulator.needs_restart()) {
            if (allOutput.length > 0) {
                postMessage({ type: 'uart_output', data: allOutput });
                allOutput = '';
            }
            try {
                emulator.restart();
                serviceVirtualPart();
                syncAllPartGpioOutputs();
                postMessage({ type: 'uart_output', data: '\r\n' });
                postMessage({ type: 'restarted', ...machineInfo() });
            } catch (err) {
                postMessage({ type: 'error', message: `Restart failed: ${err}` });
                running = false;
            }
            break;
        }

        if (!relayUrl) emulator.wifi_tx_drain();

        const drift = emulator.throttle_delay_ms(performance.now());
        if (drift > 0 && !pendingUartFeedQueue.length) {
            nextDelay = relayUrl ? Math.min(drift, 5) : drift;
            break;
        }

        if (performance.now() - startTime > 12) break;
    }

    if (allOutput.length > 0) {
        postMessage({ type: 'uart_output', data: allOutput });
    }

    const elapsedMs = performance.now() - startTime;
    postMessage({
        type: 'status',
        pc: emulator.pc(),
        cycles: emulator.cycles(),
        simTimeUs: emulatedTimeUs(),
        mips: elapsedMs >= 1 ? (totalCycles / elapsedMs / 1000).toFixed(1) : '0.0',
        now: performance.now(),
    });
    sendSnapshot(false);
    postRelayState();

    if (running) {
        if (nextDelay > 0) setTimeout(runLoop, nextDelay);
        else if (virtualParts.size && emulator.cosim_awaiting_device()) setTimeout(runLoop, 0);
        else nextSlice.port2.postMessage(null);
    }
}

function sendSnapshot(force) {
    if (!emulator) return;
    const now = performance.now();
    if (!force && now - lastSnapshot < SNAPSHOT_INTERVAL_MS) return;
    lastSnapshot = now;

    const harts = emulator.num_harts();
    const pcs = [];
    for (let h = 0; h < harts; h++) pcs.push(emulator.hart_pc(h));

    const busEvents = busEventsBuffer;
    busEventsBuffer = [];

    const snap = {
        type: 'snapshot',
        regs: Array.from(emulator.registers()),
        pcs,
        gpio: Array.from(emulator.gpio_state()),
        cycles: emulator.cycles(),
        simTimeUs: emulatedTimeUs(),
        busEvents,
    };
    if (memWatch) {
        snap.mem = { addr: memWatch.addr, bytes: emulator.read_memory(memWatch.addr, memWatch.len) };
    }
    postMessage(snap);
}
