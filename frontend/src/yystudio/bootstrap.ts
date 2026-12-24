/**
 * Side-effect bootstrap imported as line 1 of `main.tsx` (and in tests)
 * so YYStudio's boards, modules, sensor controls, ratings, MicroPython image,
 * and browser ESP-EMU bridge factory are registered BEFORE `useSimulatorStore`
 * and `useEditorStore` evaluate their initial state.
 */
import { mountYYStudio } from './mount';

mountYYStudio();
