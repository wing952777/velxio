/**
 * Starter examples — YYStudio's 2 official ESP32-C3 boards.
 */
export interface StarterExample {
  id: string;
  board: string;
}

export const STARTER_EXAMPLES: readonly StarterExample[] = [
  { id: 'yy-c003-mpy-lab', board: 'ESP32-C3 TFT Devkit (YYStudio C003)' },
  { id: 'yy-spark-mpy-thermostat', board: 'Spark-C3 (YYStudio ESP01-C3)' },
];

export function starterBoard(id: string | undefined): string | undefined {
  if (!id) return undefined;
  return STARTER_EXAMPLES.find((s) => s.id === id)?.board;
}

export function starterTitle(board: string): string {
  return `New ${board} project — YYStudio Playground (Velxio + ESP-EMU)`;
}

export function starterDescription(board: string): string {
  return (
    `Start a new ${board} project directly in your browser using ESP-EMU and ` +
    `official YYStudio sensor modules.`
  );
}
