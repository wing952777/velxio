import type { Plugin } from 'vite';

export function aiPlugin(options?: Record<string, unknown>): Plugin;
export function agentBridgePlugin(options?: Record<string, unknown>): Plugin;
export function createAiMiddleware(options?: Record<string, unknown>): unknown;
export function createAgentBridgeMiddleware(options?: Record<string, unknown>): unknown;
export function createWorkspaceStore(options?: Record<string, unknown>): unknown;
export function executeBridgeCommand(store: unknown, command?: Record<string, unknown>): Promise<unknown>;
export const YY_BRIDGE_HARDWARE: Record<string, unknown>;
