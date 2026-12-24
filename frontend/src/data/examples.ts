/**
 * YYStudio Example Projects (Velxio Fork — Exclusively YYStudio Hardware)
 */

import { YY_EXAMPLES } from '../yystudio/examples';

/** Per-board setup for multi-board examples */
export interface ExampleBoard {
  boardKind: string;
  x: number;
  y: number;
  code?: string;
  files?: Array<{ name: string; content: string }>;
  vfsFiles?: Record<string, string>;
  sdFiles?: ExampleSdFile[];
  boardOptions?: Partial<import('../types/boardOptions').ESP32BoardOptions>;
}

export type ExampleSdFile =
  | { name: string; contentB64: string; url?: undefined }
  | { name: string; url: string; contentB64?: undefined };

export interface ExampleProject {
  id: string;
  title: string;
  description: string;
  category: 'basics' | 'sensors' | 'displays' | 'communication' | 'games' | 'robotics' | 'circuits';
  difficulty: 'beginner' | 'intermediate' | 'advanced';
  boardType?: string;
  boardFilter?: string;
  boards?: ExampleBoard[];
  code: string;
  languageMode?: 'arduino' | 'micropython' | 'espidf';
  files?: Array<{ name: string; content: string }>;
  tags?: string[];
  thumbnail?: string;
  libraries?: string[];
  components: Array<{
    type: string;
    id: string;
    x: number;
    y: number;
    properties: Record<string, any>;
    sdFiles?: ExampleSdFile[];
  }>;
  wires: Array<{
    id: string;
    start: { componentId: string; pinName: string };
    end: { componentId: string; pinName: string };
    color: string;
    waypoints?: Array<{ x: number; y: number }>;
  }>;
}

export const exampleProjects: ExampleProject[] = [...YY_EXAMPLES];

export function getExamplesByCategory(category: ExampleProject['category']): ExampleProject[] {
  return exampleProjects.filter((example) => example.category === category);
}

export function getExampleById(id: string): ExampleProject | undefined {
  return exampleProjects.find((example) => example.id === id);
}

let proExamplesVersion = 0;
const proExamplesListeners = new Set<() => void>();

export function registerProExamples(examples: ExampleProject[]): void {
  for (const ex of examples) {
    if (!exampleProjects.some((e) => e.id === ex.id)) exampleProjects.push(ex);
  }
  proExamplesVersion++;
  for (const l of proExamplesListeners) l();
}

export function subscribeProExamples(cb: () => void): () => void {
  proExamplesListeners.add(cb);
  return () => proExamplesListeners.delete(cb);
}

let proExamplesSettled = true;

export function markProExamplesSettled(): void {
  if (proExamplesSettled) return;
  proExamplesSettled = true;
  proExamplesVersion++;
  for (const l of proExamplesListeners) l();
}

export function areProExamplesSettled(): boolean {
  return proExamplesSettled;
}

export function getProExamplesVersion(): number {
  return proExamplesVersion;
}

export function getCategories(): ExampleProject['category'][] {
  return ['basics', 'sensors', 'communication'];
}
