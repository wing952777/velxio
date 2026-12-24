# YYStudio Velxio Fork Notes

## Repository & Branch Model

- **Upstream**: `https://github.com/davidmonterocrespo24/velxio.git` (`upstream`)
- **Fork Origin**: `https://github.com/wing952777/velxio.git` (`origin`)
- **License**: AGPL-3.0 (preserved from upstream Velxio)
- **Branches**:
  - `master`: Clean mirror of `upstream/master` (do not commit YYStudio-specific changes here).
  - `yystudio`: Active YYStudio hardware playground branch, integrated into `yystudio-docs` via Git submodule at `playground/`.

### Syncing Upstream Changes

```bash
git fetch upstream
git checkout master && git merge --ff-only upstream/master
git checkout yystudio && git merge master
```

## Self-Contained Asset Decoupling

This fork does **not** read any files outside its own repository tree:

- ESP-EMU WASM runtime & virtual sensor drivers live in `frontend/public/playground-runtime/` (verified via `node scripts/sync-playground-runtime.mjs --check`).
- Precompiled ESP32-C3 MicroPython & demo `.bin` firmwares live in `frontend/public/yystudio/firmware/`.
- All runtime URLs resolve through `frontend/src/yystudio/paths.ts` (`import.meta.env.BASE_URL`), so the same build works standalone at `/` and sub-path mounted at `/playground/`.

## Upstream Touchpoints Inventory

All YYStudio-specific code is isolated in `frontend/src/yystudio/` and `frontend/server/aiBridgePlugin.mjs`, with minimal integration hooks in:

- `frontend/vite.config.ts` & `frontend/package.json`
- `frontend/src/main.tsx` (line 1 bootstrap)
- `frontend/src/App.tsx` (`Router basename`)
- `frontend/src/components/layout/AppHeader.tsx` & `NewsAnnouncer.tsx`
- `frontend/src/components/editor/EditorToolbar.tsx` & `NewProjectDialog.tsx`
- `frontend/src/components/ComponentPickerModal.tsx`
- `frontend/src/components/examples/ExamplesGallery.tsx`
- `frontend/src/components/simulator/BoardPickerModal.tsx` & `SimulatorCanvas.tsx`
- `frontend/src/data/examples.ts` & `starters.ts`
- `frontend/src/pages/EditorPage.tsx`
- `frontend/src/services/ComponentRegistry.ts` & `metricsService.ts`
- `frontend/src/simulation/parts/index.ts`
- `frontend/src/simulation/spice/wasm/NgSpiceInteractive.ts` (`BASE_URL` asset prefix)
- `frontend/src/store/useEditorStore.ts` & `useSimulatorStore.ts`
- `backend/app/main.py`, `backend/app/api/routes/compile.py`, `backend/app/services/arduino_cli.py`, `backend/requirements.txt` (QEMU simulation workers removed)

## Fork Evolution Roadmap

- **Phase 1 (Completed)**: Pruned catalog strictly to YYStudio's 2 dev boards + 6 sensor modules (removed USB Power relay, CH343P, Tiny Serial) and replaced generic boxes with high-fidelity 2D physical PCB & flexible FPC drawings modeled from real YYStudio hardware & CAD drawings.
- **Phase 2 (Completed)**: Added lazy-loaded Three.js 3D interactive hardware workbench (`src/yystudio/bench3d/`) with true-scale PBR models, pressable 3D `RST` / `BOT` tactile buttons, clickable SVM41 `SW1` switch, live mid-simulation hot-unplug / hot-replug animation, and ESP-EMU `worker.js` `part_detach` / `part_attach` + `powerCycle()` runtime bus NACK/recovery support.
