/**
 * YYStudio AI Hardware Assistant Drawer & Connect AI Agent (MCP) Modal
 * integrated into Velxio's EditorPage & EditorToolbar `rightSlot`.
 */

import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  checkAiRelayStatus,
  loadSavedAiConfig,
  runYYAiChat,
  saveAiConfig,
  type AgentActivityEvent,
  type AiChatMessage,
  type AiCustomConfig,
} from './yyAgentEngine';

interface UiMessage {
  id: string;
  role: 'user' | 'assistant' | 'error';
  text: string;
  tools?: Array<{ name: string; summary: string; ok: boolean }>;
}

const QUICK_PROMPTS = [
  '切换到 Spark-C3 + FPC-SHT40 + USB Power 温控继电器示例并运行',
  '在当前 ESP32-C3 TFT Devkit 上添加 IMU Module (BMI270+BMM150) 并自动接线',
  '检查当前画布接线是否符合 YYStudio 3.3V / 5V 供电规范',
];

export const YYAiDrawer: React.FC<{
  open: boolean;
  onClose: () => void;
}> = ({ open, onClose }) => {
  const [messages, setMessages] = useState<UiMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: '你好！我是 YYStudio 硬件 AI 助手（基于 Velxio + ESP-EMU）。我可以帮你切换开发板（ESP32-C3 TFT Devkit / Spark-C3）、添加并安全连接 YYStudio 传感器模块、生成 MicroPython / Arduino 代码并直接在浏览器中运行仿真。',
    },
  ]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [relayInfo, setRelayInfo] = useState({ available: false, model: '', localRelayAvailable: false });
  const [customCfg, setCustomCfg] = useState<AiCustomConfig>(loadSavedAiConfig);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    void checkAiRelayStatus().then(setRelayInfo);
  }, []);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, open]);

  if (!open) return null;

  const sendPrompt = async (promptText?: string) => {
    const text = (promptText ?? input).trim();
    if (!text || busy) return;
    if (!promptText) setInput('');
    const userMsg: UiMessage = { id: `u-${Date.now()}`, role: 'user', text };
    setMessages((prev) => [...prev, userMsg]);
    setBusy(true);

    const toolEvents: Array<{ name: string; summary: string; ok: boolean }> = [];
    const history: AiChatMessage[] = [...messages, userMsg]
      .filter((m) => m.id !== 'welcome' && m.role !== 'error')
      .map((m) => ({ role: m.role as 'user' | 'assistant', content: m.text }));

    try {
      const reply = await runYYAiChat(history, customCfg, (evt) => {
        toolEvents.push(evt);
      });
      setMessages((prev) => [
        ...prev,
        { id: `a-${Date.now()}`, role: 'assistant', text: reply, tools: toolEvents },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: 'error',
          text: err instanceof Error ? err.message : String(err),
          tools: toolEvents,
        },
      ]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <aside
      data-testid="yy-ai-drawer"
      style={{
        width: 340,
        flexShrink: 0,
        display: 'flex',
        flexDirection: 'column',
        borderLeft: '1px solid var(--wb-7)',
        background: 'var(--wb-2)',
        color: 'var(--wb-12)',
        height: '100%',
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '10px 12px',
          borderBottom: '1px solid var(--wb-7)',
          background: 'var(--wb-3)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{ fontWeight: 700, fontSize: 13 }}>✨ YYStudio AI</span>
          <span
            style={{
              fontSize: 10,
              padding: '1px 6px',
              borderRadius: 999,
              background: relayInfo.available || customCfg.apiKey ? 'rgba(34,197,94,0.18)' : 'rgba(245,158,11,0.18)',
              color: relayInfo.available || customCfg.apiKey ? '#4ade80' : '#fbbf24',
            }}
          >
            {customCfg.model || relayInfo.model || 'Configure Key'}
          </span>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button
            type="button"
            onClick={() => setShowSettings((s) => !s)}
            style={{
              background: 'transparent',
              border: '1px solid var(--wb-7)',
              borderRadius: 4,
              color: 'var(--wb-11)',
              fontSize: 11,
              padding: '2px 7px',
              cursor: 'pointer',
            }}
          >
            ⚙ API
          </button>
          <button
            type="button"
            onClick={onClose}
            style={{
              background: 'transparent',
              border: 'none',
              color: 'var(--wb-10)',
              fontSize: 15,
              cursor: 'pointer',
              padding: '0 4px',
            }}
          >
            ✕
          </button>
        </div>
      </div>

      {showSettings && (
        <div
          style={{
            padding: 10,
            borderBottom: '1px solid var(--wb-7)',
            background: 'var(--wb-3)',
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
            fontSize: 11,
          }}
        >
          <div style={{ color: 'var(--wb-10)' }}>
            OpenAI-Compatible API (leave blank to use local <code>.env.local</code> relay):
          </div>
          <input
            placeholder="Base URL (e.g. https://api.openai.com/v1)"
            value={customCfg.baseUrl}
            onChange={(e) => {
              const next = { ...customCfg, baseUrl: e.target.value };
              setCustomCfg(next);
              saveAiConfig(next);
            }}
            style={{
              background: 'var(--wb-1)',
              border: '1px solid var(--wb-7)',
              borderRadius: 4,
              padding: '5px 8px',
              color: 'var(--wb-12)',
              fontSize: 11,
            }}
          />
          <input
            placeholder="Model (e.g. gpt-4o-mini / deepseek-chat / qwen-plus)"
            value={customCfg.model}
            onChange={(e) => {
              const next = { ...customCfg, model: e.target.value };
              setCustomCfg(next);
              saveAiConfig(next);
            }}
            style={{
              background: 'var(--wb-1)',
              border: '1px solid var(--wb-7)',
              borderRadius: 4,
              padding: '5px 8px',
              color: 'var(--wb-12)',
              fontSize: 11,
            }}
          />
          <input
            type="password"
            placeholder="API Key (stored locally in browser)"
            value={customCfg.apiKey}
            onChange={(e) => {
              const next = { ...customCfg, apiKey: e.target.value };
              setCustomCfg(next);
              saveAiConfig(next);
            }}
            style={{
              background: 'var(--wb-1)',
              border: '1px solid var(--wb-7)',
              borderRadius: 4,
              padding: '5px 8px',
              color: 'var(--wb-12)',
              fontSize: 11,
            }}
          />
        </div>
      )}

      <div
        ref={listRef}
        style={{
          flex: 1,
          overflowY: 'auto',
          padding: 12,
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
          fontSize: 12.5,
          lineHeight: 1.5,
        }}
      >
        {messages.map((m) => (
          <div
            key={m.id}
            style={{
              alignSelf: m.role === 'user' ? 'flex-end' : 'stretch',
              background:
                m.role === 'user'
                  ? 'rgba(56, 189, 248, 0.16)'
                  : m.role === 'error'
                    ? 'rgba(239, 68, 68, 0.15)'
                    : 'var(--wb-4)',
              border: `1px solid ${m.role === 'error' ? 'rgba(239,68,68,0.4)' : 'var(--wb-7)'}`,
              borderRadius: 8,
              padding: '8px 10px',
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-word',
            }}
          >
            {m.tools && m.tools.length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 6 }}>
                {m.tools.map((t, i) => (
                  <span
                    key={i}
                    style={{
                      fontSize: 10,
                      padding: '1px 6px',
                      borderRadius: 4,
                      background: t.ok ? 'rgba(34,197,94,0.16)' : 'rgba(239,68,68,0.16)',
                      color: t.ok ? '#4ade80' : '#f87171',
                    }}
                  >
                    ⚡ {t.name}: {t.summary}
                  </span>
                ))}
              </div>
            )}
            {m.text}
          </div>
        ))}
        {messages.length === 1 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 4 }}>
            {QUICK_PROMPTS.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => void sendPrompt(q)}
                style={{
                  textAlign: 'left',
                  fontSize: 11.5,
                  padding: '6px 9px',
                  borderRadius: 6,
                  background: 'var(--wb-3)',
                  border: '1px solid var(--wb-7)',
                  color: 'var(--wb-11)',
                  cursor: 'pointer',
                }}
              >
                → {q}
              </button>
            ))}
          </div>
        )}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendPrompt();
        }}
        style={{
          padding: 10,
          borderTop: '1px solid var(--wb-7)',
          display: 'flex',
          gap: 6,
          background: 'var(--wb-3)',
        }}
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="描述 YYStudio 电路、传感器或代码需求…"
          disabled={busy}
          style={{
            flex: 1,
            background: 'var(--wb-1)',
            border: '1px solid var(--wb-7)',
            borderRadius: 6,
            padding: '7px 10px',
            color: 'var(--wb-12)',
            fontSize: 12,
          }}
        />
        <button
          type="submit"
          disabled={busy || !input.trim()}
          style={{
            background: '#0284c7',
            color: '#fff',
            border: 'none',
            borderRadius: 6,
            padding: '0 12px',
            fontSize: 12,
            fontWeight: 600,
            cursor: busy ? 'wait' : 'pointer',
          }}
        >
          {busy ? '...' : '发送'}
        </button>
      </form>
    </aside>
  );
};

const MCP_SNIPPET = JSON.stringify(
  {
    mcpServers: {
      'yystudio-docs': {
        command: 'node',
        args: ['<repo>/mcp-server/dist/index.js'],
      },
    },
  },
  null,
  2,
);

export const YYConnectAgentModal: React.FC<{
  open: boolean;
  onClose: () => void;
  bridgeConnected: boolean;
  lastActivity: AgentActivityEvent | null;
}> = ({ open, onClose, bridgeConnected, lastActivity }) => {
  const [copied, setCopied] = useState(false);
  if (!open) return null;

  return createPortal(
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(0,0,0,0.65)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 9100,
      }}
      onClick={onClose}
    >
      <div
        style={{
          background: 'var(--wb-2)',
          border: '1px solid var(--wb-7)',
          borderRadius: 10,
          padding: 20,
          width: 520,
          maxWidth: '92vw',
          color: 'var(--wb-12)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <h3 style={{ margin: 0, fontSize: 15 }}>Connect External AI Agent (MCP Live Bridge)</h3>
          <span
            style={{
              fontSize: 11,
              padding: '2px 8px',
              borderRadius: 999,
              background: bridgeConnected ? 'rgba(34,197,94,0.18)' : 'rgba(148,163,184,0.18)',
              color: bridgeConnected ? '#4ade80' : '#94a3b8',
            }}
          >
            {bridgeConnected ? '● SSE Live Connected' : '○ Static / Offline Mode'}
          </span>
        </div>
        <p style={{ fontSize: 12.5, color: 'var(--wb-10)', marginTop: 0 }}>
          Connect Claude Code, Codex, or Cursor to <code>yystudio-docs</code> MCP server to read YYStudio hardware
          wikis, wire sensors on this Velxio canvas, edit MicroPython/Arduino code, and trigger live ESP-EMU runs.
        </p>
        <pre
          style={{
            background: '#0b0f17',
            color: '#e2e8f0',
            padding: 12,
            borderRadius: 6,
            fontSize: 11.5,
            overflowX: 'auto',
            border: '1px solid #334155',
          }}
        >
          {MCP_SNIPPET}
        </pre>
        {lastActivity && (
          <div style={{ fontSize: 11, color: '#38bdf8', marginBottom: 10 }}>
            Last MCP action: <strong>{lastActivity.agent}</strong> — {lastActivity.summary}
          </div>
        )}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard.writeText(MCP_SNIPPET);
              setCopied(true);
              setTimeout(() => setCopied(false), 1800);
            }}
            style={{
              background: '#0284c7',
              color: '#fff',
              border: 'none',
              borderRadius: 5,
              padding: '6px 12px',
              fontSize: 12,
              cursor: 'pointer',
            }}
          >
            {copied ? 'Copied!' : 'Copy MCP Config'}
          </button>
          <button
            type="button"
            onClick={onClose}
            style={{
              background: 'transparent',
              border: '1px solid var(--wb-7)',
              color: 'var(--wb-11)',
              borderRadius: 5,
              padding: '6px 12px',
              fontSize: 12,
              cursor: 'pointer',
            }}
          >
            Close
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
};
