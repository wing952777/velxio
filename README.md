# YYStudio Hardware Playground (Velxio Fork + ESP-EMU)

This repository (`https://github.com/wing952777/velxio`, branch `yystudio`) is an independent, standalone fork of [Velxio](https://github.com/davidmonterocrespo24/velxio) (`LICENSE` AGPL-3.0 preserved), tailored for **YYStudio's official ESP32-C3 hardware** and powered entirely by **Espressif ESP-EMU WASM** in the browser (QEMU removed).

It runs both **standalone** (at `/`) and mounted as a Git submodule inside [`yystudio-docs`](https://github.com/wing952777/yystudio-docs) at `playground/` (built with `VITE_BASE_URL=/playground/`).

## Architecture

| Directory | Role |
|---|---|
| `frontend/` | Forked Velxio React + TypeScript + Vite workbench, extended via `src/yystudio/`. |
| `frontend/public/playground-runtime/` | Browser-side Espressif ESP-EMU RISC-V WASM engine (`worker.js`, `pkg/esp_emu.js`, `pkg/esp_emu_bg.wasm`) + YYStudio's 6 virtual I²C/UART/GPIO sensor models. |
| `frontend/public/yystudio/firmware/` | Self-contained precompiled ESP32-C3 `.bin` firmware images (MicroPython + sensor demos) so the fork runs with zero external repo dependencies. |
| `backend/` | Optional FastAPI compiler service (`arduino-cli` / ESP-IDF / library manager) with QEMU simulation workers removed. Only needed for compiling custom Arduino/ESP-IDF C++ sketches locally. |

## Standalone Development

```bash
cd frontend
npm install
npm run dev      # Starts at http://127.0.0.1:5174/
npm test         # Run Vitest suite
npm run build    # Builds to frontend/dist/
```

### Mounting under a sub-path (e.g. `yystudio-docs` `/playground/`)

```bash
VITE_BASE_URL=/playground/ \
VITE_OUT_DIR=../../.vitepress/dist/playground \
npm --prefix frontend run build
```

Environment variables supported by `frontend/vite.config.ts` and `frontend/server/aiBridgePlugin.mjs`:

| Variable | Default | Purpose |
|---|---|---|
| `VITE_BASE_URL` | `/` | Public base path (`/` standalone, `/playground/` when mounted in `yystudio-docs`). |
| `VITE_OUT_DIR` | `dist` | Vite build output directory (relative to `frontend/`). |
| `VITE_PORT` | `5174` | Dev/preview server port. |
| `VITE_YY_DOCS_URL` | `https://docs.yystudio.cc/` (at `/`) or `/` (sub-path) | Target URL for the header `Docs ↗` link. |
| `YY_ENV_DIR` | fork repo root | Optional extra directory to load `.env` / `.env.local` for local AI relay. |
| `YY_WORKSPACE_FILE` | `<fork>/.playground-workspace/project.json` | Optional override for persisted MCP bridge workspace snapshot. |

### Optional Local C++/Arduino Compile Backend (No QEMU Required)

MicroPython runs 100% in the browser via ESP-EMU with zero backend setup, and Arduino examples automatically fall back to bundled precompiled `.bin` firmware when no compiler backend is running. To compile custom Arduino C++ sketches locally:

```bash
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --host 127.0.0.1 --port 8001 --reload
```

## Fork Maintenance & Upstream Sync

See [FORK_NOTES.md](FORK_NOTES.md) for branch conventions (`master` tracks `upstream`, `yystudio` holds YYStudio customizations), modified upstream file inventory, and roadmap.
