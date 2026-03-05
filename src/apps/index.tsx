/* eslint-disable react-refresh/only-export-components */

import DOMPurify from 'dompurify';
import { formatDistanceToNowStrict } from 'date-fns';
import { motion } from 'framer-motion';
import {
  Bell,
  ChevronDown,
  ChevronRight,
  Clipboard,
  Copy,
  FileCode2,
  Folder,
  FolderLock,
  Lock,
  Pencil,
  Pin,
  Plus,
  Search,
  Send,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { marked } from 'marked';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { api } from '../lib/api';
import { bytesToHuman, clamp, formatCurrency, formatRelative, shortDate, titleFromText } from '../lib/format';
import type {
  Agent,
  AppearanceConfig,
  BoardCard,
  ChangelogEntry,
  Conversation,
  FileListResponse,
  GatewayConfig,
  LogEntry,
  ModelInfo,
  OpenRouterConfig,
  StateSnapshot,
  SystemConfig,
  ThemeMode,
  User,
} from '../types';

interface SharedAppProps {
  token: string;
  user: User;
  snapshot: StateSnapshot;
  refreshSnapshot: () => Promise<void>;
}

type MapAppProps = SharedAppProps;

function roomColor(room: Agent['room']): string {
  switch (room) {
    case 'director':
      return '#2e3652';
    case 'work':
      return '#26293a';
    case 'break':
      return '#2a2e36';
    case 'research':
      return '#2f2a3d';
    default:
      return '#1a1a24';
  }
}

function stateColor(state: Agent['state']): string {
  switch (state) {
    case 'Working…':
      return '#22d3ee';
    case 'Fixing…':
      return '#ef4444';
    case 'Researching…':
      return '#6366f1';
    case 'Organizing…':
      return '#f59e0b';
    case 'Waiting…':
      return '#6b7280';
    case 'Idling…':
      return '#6b7280';
    case 'Self-developing…':
      return '#a855f7';
    default:
      return '#6b7280';
  }
}

export function MapApp({ snapshot }: MapAppProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const [selectedAgentId, setSelectedAgentId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });

  const selectedAgent = useMemo(
    () => snapshot.agents.find((agent) => agent.id === selectedAgentId) ?? null,
    [snapshot.agents, selectedAgentId]
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrapper = wrapperRef.current;
    if (!canvas || !wrapper) {
      return;
    }

    const context = canvas.getContext('2d');
    if (!context) {
      return;
    }

    let frameId = 0;

    const draw = () => {
      const width = wrapper.clientWidth;
      const height = wrapper.clientHeight;
      const ratio = window.devicePixelRatio || 1;

      canvas.width = width * ratio;
      canvas.height = height * ratio;
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      context.setTransform(ratio, 0, 0, ratio, 0, 0);

      context.clearRect(0, 0, width, height);

      context.save();
      context.translate(offset.x, offset.y);
      context.scale(zoom, zoom);

      const office = [
        { x: 24, y: 24, w: 240, h: 160, room: 'director' as const, label: "Director's Office" },
        { x: 290, y: 24, w: 460, h: 350, room: 'work' as const, label: 'Work Area' },
        { x: 560, y: 390, w: 190, h: 190, room: 'research' as const, label: 'Research Room' },
        { x: 24, y: 390, w: 500, h: 190, room: 'break' as const, label: 'Break Room' },
      ];

      context.fillStyle = '#0d0d14';
      context.fillRect(0, 0, 800, 620);

      for (const room of office) {
        context.fillStyle = roomColor(room.room);
        context.strokeStyle = '#2a2a3a';
        context.lineWidth = 2;
        context.beginPath();
        context.roundRect(room.x, room.y, room.w, room.h, 16);
        context.fill();
        context.stroke();

        context.font = '600 12px Inter';
        context.fillStyle = '#f0f0ff';
        context.fillText(room.label, room.x + 12, room.y + 20);
      }

      const pulse = (Math.sin(Date.now() / 600) + 1) * 0.5;

      snapshot.agents.forEach((agent) => {
        const x = (agent.x / 100) * 800;
        const y = (agent.y / 100) * 620;
        const selected = selectedAgentId === agent.id;

        context.fillStyle = 'rgba(0,0,0,0.35)';
        context.beginPath();
        context.ellipse(x, y + 14, 11, 5, 0, 0, Math.PI * 2);
        context.fill();

        context.fillStyle = selected ? '#22d3ee' : '#6366f1';
        context.beginPath();
        context.roundRect(x - 10, y - 16, 20, 24, 4);
        context.fill();

        context.fillStyle = '#f0f0ff';
        context.font = '500 12px Inter';
        context.fillText(agent.name, x - 16, y - 24);

        context.fillStyle = stateColor(agent.state);
        context.font = '500 10px Inter';
        context.fillText(agent.state, x - 16, y - 12);

        if (selected) {
          context.strokeStyle = `rgba(34, 211, 238, ${0.2 + pulse * 0.6})`;
          context.lineWidth = 2;
          context.beginPath();
          context.arc(x, y, 22 + pulse * 6, 0, Math.PI * 2);
          context.stroke();
        }
      });

      context.restore();

      frameId = requestAnimationFrame(draw);
    };

    draw();

    return () => cancelAnimationFrame(frameId);
  }, [offset.x, offset.y, selectedAgentId, snapshot.agents, zoom]);

  const onWheel = (event: React.WheelEvent<HTMLCanvasElement>) => {
    event.preventDefault();
    setZoom((prev) => clamp(prev + (event.deltaY < 0 ? 0.1 : -0.1), 0.5, 2));
  };

  const onDragStart = useCallback((event: React.PointerEvent<HTMLCanvasElement>) => {
    const startX = event.clientX;
    const startY = event.clientY;
    const startOffset = { ...offset };

    const move = (moveEvent: PointerEvent) => {
      setOffset({
        x: startOffset.x + moveEvent.clientX - startX,
        y: startOffset.y + moveEvent.clientY - startY,
      });
    };

    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };

    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  }, [offset]);

  const onClickCanvas = (event: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }

    const rect = canvas.getBoundingClientRect();
    const clickX = (event.clientX - rect.left - offset.x) / zoom;
    const clickY = (event.clientY - rect.top - offset.y) / zoom;

    const found = snapshot.agents.find((agent) => {
      const x = (agent.x / 100) * 800;
      const y = (agent.y / 100) * 620;
      return Math.hypot(x - clickX, y - clickY) < 18;
    });

    setSelectedAgentId(found?.id ?? null);
  };

  return (
    <div className="map-app-root">
      <div className="map-stage" ref={wrapperRef}>
        <canvas
          ref={canvasRef}
          onWheel={onWheel}
          onPointerDown={onDragStart}
          onClick={onClickCanvas}
          className="map-canvas"
        />
      </div>

      <aside className={`map-sidebar ${selectedAgent ? 'open' : ''}`}>
        {selectedAgent ? (
          <>
            <div className="panel-header-row">
              <h3>{selectedAgent.name}</h3>
              <button type="button" className="icon-btn" onClick={() => setSelectedAgentId(null)}>
                <X size={14} />
              </button>
            </div>
            <div className="agent-meta">
              <span className="mono-pill">{selectedAgent.model}</span>
              <span className="status-pill" style={{ color: stateColor(selectedAgent.state) }}>
                {selectedAgent.state}
              </span>
              <p>{selectedAgent.currentTask}</p>
              <p className="muted-copy">Created by {selectedAgent.creator} · {shortDate(selectedAgent.createdAt)}</p>
            </div>

            <h4>Recent actions</h4>
            <div className="timeline">
              {selectedAgent.actions.slice(0, 10).map((action) => (
                <div key={action.id} className="timeline-item">
                  <span>{action.text}</span>
                  <time>{formatRelative(action.time)}</time>
                </div>
              ))}
            </div>

            <h4>All agents</h4>
            <div className="agent-list">
              {snapshot.agents.map((agent) => (
                <button
                  key={agent.id}
                  type="button"
                  className={`agent-list-item ${agent.id === selectedAgent.id ? 'active' : ''}`}
                  onClick={() => setSelectedAgentId(agent.id)}
                >
                  <span>{agent.name}</span>
                  <span style={{ color: stateColor(agent.state) }}>{agent.state}</span>
                </button>
              ))}
            </div>
          </>
        ) : (
          <div className="empty-panel">Click an agent to open details.</div>
        )}
      </aside>
    </div>
  );
}

interface ControlAppProps extends SharedAppProps {
  appearance: AppearanceConfig;
  gateway: GatewayConfig;
  openRouter: OpenRouterConfig;
  system: SystemConfig;
  onThemeChange: (theme: ThemeMode) => void;
  onAppearanceSaved: (appearance: AppearanceConfig) => void;
  onGatewaySaved: (gateway: GatewayConfig) => void;
  onOpenRouterSaved: (openRouter: OpenRouterConfig) => void;
  onSystemSaved: (system: SystemConfig) => void;
}

const controlSections = [
  'Appearance',
  'Agents',
  'OpenRouter',
  'Gateway',
  'Live Patches',
  'System',
  'Danger Zone',
] as const;

export function ControlApp({
  token,
  user,
  snapshot,
  appearance,
  gateway,
  openRouter,
  system,
  onThemeChange,
  onAppearanceSaved,
  onGatewaySaved,
  onOpenRouterSaved,
  onSystemSaved,
}: ControlAppProps) {
  const [activeSection, setActiveSection] = useState<(typeof controlSections)[number]>('Appearance');
  const [appearanceDraft, setAppearanceDraft] = useState(appearance);
  const [gatewayDraft, setGatewayDraft] = useState(gateway);
  const [openRouterDraft, setOpenRouterDraft] = useState(openRouter);
  const [systemDraft, setSystemDraft] = useState(system);

  const [statusMessage, setStatusMessage] = useState('');
  const [testingGateway, setTestingGateway] = useState(false);

  useEffect(() => setAppearanceDraft(appearance), [appearance]);
  useEffect(() => setGatewayDraft(gateway), [gateway]);
  useEffect(() => setOpenRouterDraft(openRouter), [openRouter]);
  useEffect(() => setSystemDraft(system), [system]);

  const saveAppearance = async () => {
    await api.config.update(token, { appearance: appearanceDraft });
    onAppearanceSaved(appearanceDraft);
    setStatusMessage('Appearance saved.');
  };

  const saveOpenRouter = async () => {
    await api.config.update(token, { openRouter: openRouterDraft });
    onOpenRouterSaved(openRouterDraft);
    setStatusMessage('OpenRouter settings saved.');
  };

  const saveGateway = async () => {
    await api.config.update(token, { gateway: gatewayDraft });
    onGatewaySaved(gatewayDraft);
    setStatusMessage('Gateway settings saved.');
  };

  const saveSystem = async () => {
    await api.config.update(token, { system: systemDraft });
    onSystemSaved(systemDraft);
    setStatusMessage('System settings saved.');
  };

  const saveAndTestGateway = async () => {
    setTestingGateway(true);
    setStatusMessage('');
    try {
      await saveGateway();
      const result = await api.testGateway(token, {
        url: gatewayDraft.url,
        apiKey: gatewayDraft.apiKey,
        wsEndpoint: gatewayDraft.wsEndpoint,
      });
      setStatusMessage(result.message);
    } catch (gatewayError) {
      const reason = gatewayError instanceof Error ? gatewayError.message : 'Gateway test failed.';
      setStatusMessage(reason);
    } finally {
      setTestingGateway(false);
    }
  };

  const runDangerAction = async (action: 'reset' | 'delete' | 'factory') => {
    const prompts = {
      reset: 'Type RESET to confirm onboarding reset.',
      delete: 'Type DELETE to confirm deleting all agent data.',
      factory: 'Type FACTORY RESET to confirm full reset.',
    } as const;

    const expected = {
      reset: 'RESET',
      delete: 'DELETE',
      factory: 'FACTORY RESET',
    } as const;

    const value = window.prompt(prompts[action]) ?? '';
    if (value !== expected[action]) {
      setStatusMessage('Confirmation text mismatch.');
      return;
    }

    if (action === 'reset') {
      await api.system.resetOnboarding(token, value);
    }
    if (action === 'delete') {
      await api.system.deleteAgentData(token, value);
    }
    if (action === 'factory') {
      await api.system.factoryReset(token, value);
    }

    setStatusMessage('Danger action completed.');
  };

  return (
    <div className="control-layout">
      <aside className="control-sidebar">
        {controlSections.map((section) => (
          <button
            key={section}
            type="button"
            className={`control-nav-item ${activeSection === section ? 'active' : ''}`}
            onClick={() => setActiveSection(section)}
          >
            {section}
          </button>
        ))}
      </aside>

      <section className="control-content">
        <header>
          <h2>{activeSection}</h2>
          <p className="muted-copy">System-level settings and live operational controls.</p>
        </header>

        {activeSection === 'Appearance' && (
          <div className="stack-16">
            <div className="setting-group">
              <label>Theme</label>
              <div className="theme-grid">
                {(
                  [
                    { id: 'dark' as const, name: 'Dark' },
                    { id: 'light' as const, name: 'Light' },
                  ] satisfies Array<{ id: ThemeMode; name: string }>
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`theme-card ${appearanceDraft.theme === item.id ? 'selected' : ''}`}
                    onClick={() => {
                      setAppearanceDraft((previous) => ({ ...previous, theme: item.id }));
                      onThemeChange(item.id);
                    }}
                  >
                    <div className={`theme-preview ${item.id === 'dark' ? 'dark' : 'light'}`}>
                      <div className="theme-preview-top" />
                      <div className="theme-preview-body">
                        <div />
                        <div />
                        <div />
                      </div>
                    </div>
                    <span>{item.name}</span>
                    {appearanceDraft.theme === item.id && <span className="theme-check">✓</span>}
                  </button>
                ))}
              </div>
            </div>

            <div className="setting-group">
              <label>Accent color</label>
              <div className="swatch-row">
                {['#6366f1', '#22d3ee', '#10b981', '#ef4444', '#f59e0b'].map((swatch) => (
                  <button
                    key={swatch}
                    type="button"
                    className={`swatch ${appearanceDraft.accentColor === swatch ? 'selected' : ''}`}
                    style={{ background: swatch }}
                    onClick={() => setAppearanceDraft((previous) => ({ ...previous, accentColor: swatch }))}
                  />
                ))}
                <input
                  className="sc-input compact"
                  value={appearanceDraft.accentColor}
                  onChange={(event) =>
                    setAppearanceDraft((previous) => ({ ...previous, accentColor: event.target.value }))
                  }
                />
              </div>
            </div>

            <div className="setting-group">
              <label>Window transparency ({appearanceDraft.transparency}%)</label>
              <input
                type="range"
                min={0}
                max={30}
                value={appearanceDraft.transparency}
                onChange={(event) =>
                  setAppearanceDraft((previous) => ({ ...previous, transparency: Number(event.target.value) }))
                }
              />
            </div>

            <div className="setting-group">
              <label>Animations</label>
              <div className="chip-wrap">
                {(['full', 'reduced', 'off'] as const).map((choice) => (
                  <button
                    type="button"
                    key={choice}
                    className={`chip ${appearanceDraft.animations === choice ? 'selected' : ''}`}
                    onClick={() => setAppearanceDraft((previous) => ({ ...previous, animations: choice }))}
                  >
                    {choice}
                  </button>
                ))}
              </div>
            </div>

            <button type="button" className="btn-primary" onClick={saveAppearance}>
              Save appearance
            </button>
          </div>
        )}

        {activeSection === 'Agents' && (
          <div className="stack-16">
            <div className="input-row">
              <button type="button" className="btn-success">Start All</button>
              <button type="button" className="btn-warning">Pause All</button>
              <button type="button" className="btn-danger">Shut Down All</button>
            </div>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Model</th>
                  <th>State</th>
                  <th>Task</th>
                  <th>Uptime</th>
                </tr>
              </thead>
              <tbody>
                {snapshot.agents.map((agent) => (
                  <tr key={agent.id}>
                    <td>{agent.name}</td>
                    <td className="mono">{agent.model}</td>
                    <td style={{ color: stateColor(agent.state) }}>{agent.state}</td>
                    <td>{agent.currentTask}</td>
                    <td>{formatDistanceToNowStrict(new Date(agent.createdAt))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {activeSection === 'OpenRouter' && (
          <div className="stack-16">
            <div className="setting-group">
              <label>API Key</label>
              <input
                className="sc-input"
                value={openRouterDraft.apiKey}
                onChange={(event) => setOpenRouterDraft((previous) => ({ ...previous, apiKey: event.target.value }))}
                placeholder="sk-or-..."
              />
            </div>
            <div className="setting-group">
              <label>Models</label>
              <div className="chip-wrap">
                {openRouterDraft.models.map((model) => (
                  <button
                    type="button"
                    key={model}
                    className="chip"
                    onClick={() =>
                      setOpenRouterDraft((previous) => ({
                        ...previous,
                        models: previous.models.filter((entry) => entry !== model),
                      }))
                    }
                  >
                    {model} ×
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  const next = window.prompt('Model ID');
                  if (next?.trim()) {
                    setOpenRouterDraft((previous) => ({
                      ...previous,
                      models: Array.from(new Set([...previous.models, next.trim()])),
                    }));
                  }
                }}
              >
                Add model
              </button>
            </div>
            <button type="button" className="btn-primary" onClick={saveOpenRouter}>
              Save OpenRouter settings
            </button>
          </div>
        )}

        {activeSection === 'Gateway' && (
          <div className="stack-16">
            <div className="setting-group">
              <label>Gateway URL</label>
              <input
                className="sc-input"
                value={gatewayDraft.url}
                onChange={(event) => setGatewayDraft((previous) => ({ ...previous, url: event.target.value }))}
              />
            </div>
            <div className="setting-group">
              <label>Gateway API Key</label>
              <input
                className="sc-input"
                value={gatewayDraft.apiKey}
                onChange={(event) => setGatewayDraft((previous) => ({ ...previous, apiKey: event.target.value }))}
              />
            </div>
            <div className="setting-group">
              <label>WebSocket endpoint</label>
              <input
                className="sc-input"
                value={gatewayDraft.wsEndpoint}
                onChange={(event) => setGatewayDraft((previous) => ({ ...previous, wsEndpoint: event.target.value }))}
              />
            </div>
            <button type="button" className="btn-primary" onClick={saveAndTestGateway} disabled={testingGateway}>
              {testingGateway ? 'Testing...' : 'Save & Test'}
            </button>
          </div>
        )}

        {activeSection === 'Live Patches' && (
          <div className="stack-16">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Patch ID</th>
                  <th>Author</th>
                  <th>Module</th>
                  <th>Status</th>
                  <th>Timestamp</th>
                </tr>
              </thead>
              <tbody>
                {snapshot.patches.map((patch) => (
                  <tr key={patch.id}>
                    <td className="mono">{patch.id}</td>
                    <td>{patch.authoredBy}</td>
                    <td>{patch.targetModule}</td>
                    <td>{patch.status}</td>
                    <td>{shortDate(patch.timestamp)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {activeSection === 'System' && (
          <div className="stack-16">
            <div className="setting-group">
              <label>Rate limit threshold</label>
              <input
                className="sc-input"
                type="number"
                value={systemDraft.rateLimitThreshold}
                onChange={(event) =>
                  setSystemDraft((previous) => ({ ...previous, rateLimitThreshold: Number(event.target.value) }))
                }
              />
            </div>
            <div className="setting-group">
              <label>Session timeout (minutes)</label>
              <input
                className="sc-input"
                type="number"
                value={systemDraft.sessionTimeoutMinutes}
                onChange={(event) =>
                  setSystemDraft((previous) => ({ ...previous, sessionTimeoutMinutes: Number(event.target.value) }))
                }
              />
            </div>
            <div className="setting-group">
              <label>Lockout threshold</label>
              <input
                className="sc-input"
                type="number"
                value={systemDraft.lockoutThreshold}
                onChange={(event) =>
                  setSystemDraft((previous) => ({ ...previous, lockoutThreshold: Number(event.target.value) }))
                }
              />
            </div>
            <button type="button" className="btn-primary" onClick={saveSystem}>
              Save system settings
            </button>
          </div>
        )}

        {activeSection === 'Danger Zone' && (
          <div className="danger-zone">
            <p>These actions are destructive and require explicit confirmation text.</p>
            <button type="button" className="btn-danger" onClick={() => runDangerAction('reset')}>
              Reset onboarding
            </button>
            <button type="button" className="btn-danger" onClick={() => runDangerAction('delete')}>
              Delete all agent data
            </button>
            <button type="button" className="btn-danger" onClick={() => runDangerAction('factory')}>
              Factory reset panel
            </button>
          </div>
        )}

        {statusMessage && <div className="notice-row">{statusMessage}</div>}

        <footer className="muted-copy">Signed in as {user.username} · {user.role.toUpperCase()}</footer>
      </section>
    </div>
  );
}

interface ChatAppProps extends SharedAppProps {
  openRouter: OpenRouterConfig;
}

export function ChatApp({ token, openRouter }: ChatAppProps) {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [messageInput, setMessageInput] = useState('');
  const [search, setSearch] = useState('');
  const [modelBrowserOpen, setModelBrowserOpen] = useState(false);
  const [modelCatalog, setModelCatalog] = useState<ModelInfo[]>([]);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const [chatResponse, modelResponse] = await Promise.all([api.chats.list(token), api.models.list(token)]);
        setConversations(chatResponse.conversations);
        setActiveId(chatResponse.conversations[0]?.id ?? null);
        setModelCatalog(modelResponse.models);
      } finally {
        setLoading(false);
      }
    };

    void load();
  }, [token]);

  const activeConversation = useMemo(
    () => conversations.find((conversation) => conversation.id === activeId) ?? null,
    [activeId, conversations]
  );

  const hasKey = openRouter.apiKey.trim().length > 0;

  const visibleConversations = useMemo(() => {
    const normalized = search.trim().toLowerCase();
    if (!normalized) {
      return conversations;
    }
    return conversations.filter((conversation) => {
      const text = `${conversation.title} ${conversation.messages.map((message) => message.content).join(' ')}`.toLowerCase();
      return text.includes(normalized);
    });
  }, [conversations, search]);

  const createChat = async () => {
    const created = await api.chats.create(token, {
      model: openRouter.models[0],
    });
    setConversations((previous) => [created.conversation, ...previous]);
    setActiveId(created.conversation.id);
  };

  const saveConversation = (conversationId: string, updater: (target: Conversation) => Conversation) => {
    setConversations((previous) => previous.map((conversation) => (conversation.id === conversationId ? updater(conversation) : conversation)));
  };

  const sendMessage = async () => {
    if (!activeConversation || !messageInput.trim()) {
      return;
    }

    const content = messageInput;
    setMessageInput('');

    const response = await api.chats.sendMessage(token, activeConversation.id, {
      content,
      model: activeConversation.model,
    });

    saveConversation(activeConversation.id, (conversation) => ({
      ...conversation,
      messages: [...conversation.messages, response.userMessage],
      updatedAt: response.userMessage.createdAt,
      title: conversation.title === 'New Conversation' ? titleFromText(content) : conversation.title,
    }));

    saveConversation(activeConversation.id, (conversation) => ({
      ...conversation,
      messages: [...conversation.messages, { ...response.assistantMessage, content: '' }],
    }));

    const full = response.assistantMessage.content;
    let index = 0;

    const interval = window.setInterval(() => {
      index += 2;
      saveConversation(activeConversation.id, (conversation) => ({
        ...conversation,
        messages: conversation.messages.map((message) =>
          message.id === response.assistantMessage.id
            ? {
                ...message,
                content: full.slice(0, index),
              }
            : message
        ),
      }));

      if (index >= full.length) {
        window.clearInterval(interval);
      }
    }, 18);
  };

  const pinMessage = async (messageId: string) => {
    if (!activeConversation) {
      return;
    }

    const pinned = await api.chats.pin(token, activeConversation.id, messageId);
    saveConversation(activeConversation.id, (conversation) => ({
      ...conversation,
      messages: conversation.messages.map((message) => (message.id === messageId ? pinned.message : message)),
    }));
  };

  const renderMarkdown = (content: string): string => {
    const html = marked.parse(content, { async: false }) as string;
    return DOMPurify.sanitize(html);
  };

  if (!hasKey) {
    return (
      <div className="empty-gate">
        <Bell size={24} />
        <h3>OpenRouter API key required</h3>
        <p>Configure your key in Control → OpenRouter to unlock chat.</p>
      </div>
    );
  }

  return (
    <div className="chat-layout">
      <aside className="chat-sidebar">
        <div className="panel-header-row">
          <h3>Chats</h3>
          <button type="button" className="icon-btn" onClick={createChat}>
            <Plus size={14} />
          </button>
        </div>

        <div className="search-input-wrap">
          <Search size={13} />
          <input
            className="sc-input compact"
            placeholder="Search conversations"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>

        <div className="chat-list">
          {loading && <div className="muted-copy">Loading chats...</div>}
          {visibleConversations.map((conversation) => (
            <button
              key={conversation.id}
              type="button"
              className={`chat-item ${activeId === conversation.id ? 'active' : ''}`}
              onClick={() => setActiveId(conversation.id)}
            >
              <strong>{conversation.title}</strong>
              <span>{conversation.model}</span>
              <time>{conversation.relativeUpdatedAt || formatRelative(conversation.updatedAt)}</time>
            </button>
          ))}
        </div>
      </aside>

      <section className="chat-main">
        {activeConversation ? (
          <>
            <header className="chat-header">
              <button type="button" className="mono-pill" onClick={() => setModelBrowserOpen(true)}>
                {activeConversation.model} <ChevronDown size={12} />
              </button>
              <button
                type="button"
                className="icon-btn"
                onClick={async () => {
                  const next = window.prompt('Rename conversation', activeConversation.title);
                  if (!next?.trim()) {
                    return;
                  }
                  const updated = await api.chats.update(token, activeConversation.id, { title: next.trim() });
                  saveConversation(activeConversation.id, () => updated.conversation);
                }}
              >
                <Pencil size={14} />
              </button>
            </header>

            <div className="chat-scroll">
              {activeConversation.messages.some((message) => message.pinned) && (
                <div className="pinned-block">
                  <h4>Pinned</h4>
                  {activeConversation.messages
                    .filter((message) => message.pinned)
                    .map((message) => (
                      <div key={message.id} className="pinned-entry">
                        <Pin size={12} /> {message.content.slice(0, 120)}
                      </div>
                    ))}
                </div>
              )}

              {activeConversation.messages.map((message) => (
                <div key={message.id} className={`chat-bubble ${message.role}`}>
                  <div
                    className="chat-content"
                    dangerouslySetInnerHTML={{ __html: renderMarkdown(message.content || ' ') }}
                  />
                  <div className="chat-actions">
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => navigator.clipboard.writeText(message.content)}
                    >
                      <Copy size={12} />
                    </button>
                    <button type="button" className="icon-btn" onClick={() => pinMessage(message.id)}>
                      <Pin size={12} />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <footer className="chat-input-row">
              <textarea
                className="sc-input chat-textarea"
                value={messageInput}
                onChange={(event) => setMessageInput(event.target.value)}
                placeholder="Message..."
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.shiftKey) {
                    event.preventDefault();
                    void sendMessage();
                  }
                }}
              />
              <button type="button" className="btn-primary" onClick={sendMessage}>
                <Send size={14} /> Send
              </button>
            </footer>
          </>
        ) : (
          <div className="empty-panel">Create a chat to start talking with a model.</div>
        )}
      </section>

      {modelBrowserOpen && (
        <div className="modal-backdrop">
          <motion.div
            className="modal-panel"
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.98 }}
          >
            <div className="panel-header-row">
              <h3>Model browser</h3>
              <button type="button" className="icon-btn" onClick={() => setModelBrowserOpen(false)}>
                <X size={14} />
              </button>
            </div>
            <div className="model-table-wrap">
              {modelCatalog.map((model) => (
                <button
                  key={model.id}
                  type="button"
                  className="model-row"
                  onClick={async () => {
                    if (!activeConversation) {
                      return;
                    }
                    const updated = await api.chats.update(token, activeConversation.id, { model: model.id });
                    saveConversation(activeConversation.id, () => updated.conversation);
                    setModelBrowserOpen(false);
                  }}
                >
                  <div>
                    <strong>{model.id}</strong>
                    <span>{model.provider}</span>
                  </div>
                  <div>
                    <span>{model.contextWindow.toLocaleString()} ctx</span>
                    <span>
                      ${model.inputCost}/{model.outputCost}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </motion.div>
        </div>
      )}
    </div>
  );
}

interface UsageAppProps extends SharedAppProps {
  openRouter: OpenRouterConfig;
}

export function UsageApp({ snapshot, openRouter }: UsageAppProps) {
  if (!openRouter.apiKey.trim()) {
    return (
      <div className="empty-gate">
        <Bell size={24} />
        <h3>OpenRouter API key required</h3>
        <p>Add your key in Control to view usage analytics.</p>
      </div>
    );
  }

  const points = snapshot.usage.points;
  const totals = snapshot.usage.totals;
  const maxTokens = Math.max(1, ...points.map((point) => point.chatTokens + point.agentTokens));

  return (
    <div className="usage-root">
      <div className="stats-grid">
        <div className="stat-card">
          <strong>{totals.tokens.toLocaleString()}</strong>
          <span>Total tokens</span>
        </div>
        <div className="stat-card">
          <strong>{formatCurrency(totals.cost)}</strong>
          <span>Total cost</span>
        </div>
        <div className="stat-card">
          <strong>{totals.calls.toLocaleString()}</strong>
          <span>API calls</span>
        </div>
        <div className="stat-card">
          <strong>{formatCurrency(totals.avgCostPerCall)}</strong>
          <span>Avg cost / call</span>
        </div>
      </div>

      <div className="usage-main">
        <div className="usage-chart">
          <h3>Daily consumption</h3>
          <svg viewBox="0 0 760 260" preserveAspectRatio="none">
            <polyline
              fill="none"
              stroke="#6366f1"
              strokeWidth="2"
              points={points
                .map((point, index) => {
                  const x = (index / Math.max(1, points.length - 1)) * 740 + 10;
                  const y = 240 - ((point.chatTokens / maxTokens) * 220);
                  return `${x},${y}`;
                })
                .join(' ')}
            />
            <polyline
              fill="none"
              stroke="#22d3ee"
              strokeWidth="2"
              points={points
                .map((point, index) => {
                  const x = (index / Math.max(1, points.length - 1)) * 740 + 10;
                  const y = 240 - ((point.agentTokens / maxTokens) * 220);
                  return `${x},${y}`;
                })
                .join(' ')}
            />
          </svg>
        </div>

        <div className="usage-table-wrap">
          <h3>Breakdown</h3>
          <table className="data-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Chat tokens</th>
                <th>Agent tokens</th>
                <th>Cost</th>
              </tr>
            </thead>
            <tbody>
              {points.map((point) => (
                <tr key={point.date}>
                  <td>{point.date}</td>
                  <td>{point.chatTokens.toLocaleString()}</td>
                  <td>{point.agentTokens.toLocaleString()}</td>
                  <td>{formatCurrency(point.totalCost)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

type UsersAppProps = SharedAppProps;

export function UsersApp({ token }: UsersAppProps) {
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);

  const [form, setForm] = useState<{ username: string; password: string; role: 'admin' | 'user' }>({
    username: '',
    password: '',
    role: 'user',
  });

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const response = await api.users.list(token);
      setUsers(response.users);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  return (
    <div className="stack-16">
      <div className="panel-header-row">
        <h3>Users</h3>
        <button type="button" className="btn-primary" onClick={() => setShowAdd(true)}>
          <UserPlus size={14} /> Add user
        </button>
      </div>

      {loading ? (
        <div className="muted-copy">Loading users...</div>
      ) : (
        <table className="data-table">
          <thead>
            <tr>
              <th>Avatar</th>
              <th>Username</th>
              <th>Role</th>
              <th>Created</th>
              <th>Last login</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {users.map((entry) => (
              <tr key={entry.id}>
                <td>
                  <div className="avatar-circle">{entry.username.slice(0, 2).toUpperCase()}</div>
                </td>
                <td>{entry.username}</td>
                <td>
                  <span className={`role-badge ${entry.role}`}>{entry.role}</span>
                </td>
                <td>{shortDate(entry.createdAt)}</td>
                <td>{entry.lastLogin ? shortDate(entry.lastLogin) : 'Never'}</td>
                <td>
                  <div className="input-row">
                    <button type="button" className="icon-btn" onClick={() => setEditingUser(entry)}>
                      <Pencil size={13} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={async () => {
                        if (entry.initialAdmin) {
                          return;
                        }
                        if (!window.confirm(`Delete ${entry.username}?`)) {
                          return;
                        }
                        await api.users.delete(token, entry.id);
                        await loadUsers();
                      }}
                      disabled={entry.initialAdmin}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <div className="info-card">
        The initial admin account created during onboarding cannot be deleted. Login attempts are logged in Logs → Security.
      </div>

      {showAdd && (
        <div className="modal-backdrop">
          <div className="modal-panel small">
            <div className="panel-header-row">
              <h3>Add user</h3>
              <button type="button" className="icon-btn" onClick={() => setShowAdd(false)}>
                <X size={14} />
              </button>
            </div>
            <div className="input-grid">
              <input
                className="sc-input"
                placeholder="Username"
                value={form.username}
                onChange={(event) => setForm((previous) => ({ ...previous, username: event.target.value }))}
              />
              <input
                className="sc-input"
                placeholder="Password"
                type="password"
                value={form.password}
                onChange={(event) => setForm((previous) => ({ ...previous, password: event.target.value }))}
              />
              <select
                className="sc-input"
                value={form.role}
                onChange={(event) => setForm((previous) => ({ ...previous, role: event.target.value as 'admin' | 'user' }))}
              >
                <option value="admin">Admin</option>
                <option value="user">User</option>
              </select>
            </div>
            <button
              type="button"
              className="btn-primary wide"
              onClick={async () => {
                await api.users.create(token, form);
                setShowAdd(false);
                setForm({ username: '', password: '', role: 'user' });
                await loadUsers();
              }}
            >
              Create
            </button>
          </div>
        </div>
      )}

      {editingUser && (
        <div className="modal-backdrop">
          <div className="modal-panel small">
            <div className="panel-header-row">
              <h3>Edit user</h3>
              <button type="button" className="icon-btn" onClick={() => setEditingUser(null)}>
                <X size={14} />
              </button>
            </div>
            <div className="input-grid">
              <input
                className="sc-input"
                value={editingUser.username}
                onChange={(event) =>
                  setEditingUser((previous) => (previous ? { ...previous, username: event.target.value } : null))
                }
              />
              <select
                className="sc-input"
                value={editingUser.role}
                onChange={(event) =>
                  setEditingUser((previous) =>
                    previous ? { ...previous, role: event.target.value as 'admin' | 'user' } : null
                  )
                }
              >
                <option value="admin">Admin</option>
                <option value="user">User</option>
              </select>
            </div>
            <button
              type="button"
              className="btn-primary wide"
              onClick={async () => {
                if (!editingUser) {
                  return;
                }
                await api.users.update(token, editingUser.id, {
                  username: editingUser.username,
                  role: editingUser.role,
                });
                setEditingUser(null);
                await loadUsers();
              }}
            >
              Save
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

type FileBrowserAppProps = SharedAppProps;

interface BrowserPanelState {
  path: string;
  parent: string | null;
  entries: FileListResponse['entries'];
  selectedPath: string | null;
}

export function FileBrowserApp({ token, user }: FileBrowserAppProps) {
  const [left, setLeft] = useState<BrowserPanelState>({
    path: '',
    parent: null,
    entries: [],
    selectedPath: null,
  });
  const [right, setRight] = useState<BrowserPanelState>({
    path: '',
    parent: null,
    entries: [],
    selectedPath: null,
  });
  const [activePanel, setActivePanel] = useState<'left' | 'right'>('left');
  const [editorPath, setEditorPath] = useState('');
  const [editorContent, setEditorContent] = useState('');
  const [dirty, setDirty] = useState(false);

  const loadPanel = useCallback(
    async (panel: 'left' | 'right', pathHint?: string) => {
      const currentPath = panel === 'left' ? left.path : right.path;
      const targetPath = pathHint || currentPath;
      const loaded = await api.fs.list(token, targetPath || '.');
      const nextState: BrowserPanelState = {
        path: loaded.path,
        parent: loaded.parent,
        entries: loaded.entries,
        selectedPath: null,
      };
      if (panel === 'left') {
        setLeft(nextState);
      } else {
        setRight(nextState);
      }
    },
    [left.path, right.path, token]
  );

  useEffect(() => {
    if (user.role !== 'admin') {
      return;
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadPanel('left', '.');
    void loadPanel('right', '.');
  }, [loadPanel, user.role]);

  const setPanelState = (panel: 'left' | 'right', updater: (state: BrowserPanelState) => BrowserPanelState) => {
    if (panel === 'left') {
      setLeft(updater);
    } else {
      setRight(updater);
    }
  };

  const browse = async (panel: 'left' | 'right', filePath: string) => {
    const loaded = await api.fs.list(token, filePath);
    setPanelState(panel, () => ({
      path: loaded.path,
      parent: loaded.parent,
      entries: loaded.entries,
      selectedPath: null,
    }));
  };

  if (user.role !== 'admin') {
    return (
      <div className="empty-gate">
        <FolderLock size={24} />
        <h3>Administrator access required</h3>
        <p>This app is available only for administrators.</p>
      </div>
    );
  }

  const activeState = activePanel === 'left' ? left : right;

  return (
    <div className="file-browser-root">
      <div className="file-toolbar">
        <button
          type="button"
          className="btn-secondary"
          onClick={async () => {
            const name = window.prompt('New file name');
            if (!name?.trim()) {
              return;
            }
            await api.fs.newFile(token, `${activeState.path}/${name.trim()}`);
            await loadPanel(activePanel, activeState.path);
          }}
        >
          New File
        </button>
        <button
          type="button"
          className="btn-secondary"
          onClick={async () => {
            const name = window.prompt('New folder name');
            if (!name?.trim()) {
              return;
            }
            await api.fs.mkdir(token, `${activeState.path}/${name.trim()}`);
            await loadPanel(activePanel, activeState.path);
          }}
        >
          New Folder
        </button>
        <button
          type="button"
          className="btn-secondary"
          onClick={async () => {
            const selected = activeState.selectedPath;
            if (!selected) {
              return;
            }
            const currentName = selected.split('/').pop() || '';
            const renamed = window.prompt('Rename to', currentName);
            if (!renamed?.trim()) {
              return;
            }
            const destination = `${selected.slice(0, -currentName.length)}${renamed.trim()}`;
            await api.fs.rename(token, selected, destination);
            await loadPanel(activePanel, activeState.path);
          }}
        >
          Rename
        </button>
        <button
          type="button"
          className="btn-secondary"
          onClick={async () => {
            if (!activeState.selectedPath || !window.confirm('Delete selected item?')) {
              return;
            }
            await api.fs.remove(token, activeState.selectedPath);
            await loadPanel(activePanel, activeState.path);
          }}
        >
          Delete
        </button>
        <button type="button" className="btn-secondary" onClick={() => void loadPanel(activePanel, activeState.path)}>
          Refresh
        </button>
      </div>

      <div className="file-panels">
        {(
          [
            { key: 'left' as const, state: left },
            { key: 'right' as const, state: right },
          ] satisfies Array<{ key: 'left' | 'right'; state: BrowserPanelState }>
        ).map((panel) => (
          <div key={panel.key} className="file-panel" onClick={() => setActivePanel(panel.key)}>
            <header>
              <button
                type="button"
                className="icon-btn"
                onClick={() => {
                  if (panel.state.parent) {
                    void browse(panel.key, panel.state.parent);
                  }
                }}
                disabled={!panel.state.parent}
              >
                <ChevronRight size={14} style={{ transform: 'rotate(180deg)' }} />
              </button>
              <span className="mono">{panel.state.path || '.'}</span>
            </header>
            <div className="file-list">
              {panel.state.entries.map((entry) => (
                <button
                  key={entry.path}
                  type="button"
                  className={`file-row ${panel.state.selectedPath === entry.path ? 'active' : ''}`}
                  onClick={() => {
                    setPanelState(panel.key, (previous) => ({ ...previous, selectedPath: entry.path }));
                  }}
                  onDoubleClick={async () => {
                    if (entry.kind === 'directory') {
                      await browse(panel.key, entry.path);
                    } else {
                      const file = await api.fs.read(token, entry.path);
                      setEditorPath(file.path);
                      setEditorContent(file.content);
                      setDirty(false);
                    }
                  }}
                >
                  {entry.kind === 'directory' ? <Folder size={14} /> : <FileCode2 size={14} />}
                  <span>{entry.name}</span>
                  <span className="mono muted">{entry.kind === 'file' ? bytesToHuman(entry.size) : ''}</span>
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>

      {editorPath && (
        <div className="editor-panel">
          <div className="panel-header-row">
            <span className="mono">
              {editorPath} {dirty ? '•' : ''}
            </span>
            <button
              type="button"
              className="btn-primary"
              onClick={async () => {
                await api.fs.write(token, { path: editorPath, content: editorContent });
                setDirty(false);
              }}
            >
              Save
            </button>
          </div>
          <textarea
            className="editor-textarea mono"
            value={editorContent}
            onChange={(event) => {
              setEditorContent(event.target.value);
              setDirty(true);
            }}
            onKeyDown={(event) => {
              if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
                event.preventDefault();
                void api.fs.write(token, { path: editorPath, content: editorContent }).then(() => setDirty(false));
              }
            }}
          />
        </div>
      )}
    </div>
  );
}

type BoardAppProps = SharedAppProps;

const boardColumns: BoardCard['status'][] = ['Todo', 'In Progress', 'Blocked', 'Done'];

function priorityColor(priority: BoardCard['priority']): string {
  if (priority === 1) return '#6b7280';
  if (priority === 2) return '#3b82f6';
  if (priority === 3) return '#f59e0b';
  if (priority === 4) return '#fb923c';
  return '#ef4444';
}

export function BoardApp({ snapshot }: BoardAppProps) {
  const [cards, setCards] = useState<BoardCard[]>(snapshot.board);
  const [selectedCard, setSelectedCard] = useState<BoardCard | null>(null);
  const [draggingCardId, setDraggingCardId] = useState<string | null>(null);
  const [filters, setFilters] = useState({
    source: 'Both' as 'User' | 'Agent' | 'Both',
  });
  const [confetti, setConfetti] = useState(false);

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setCards(snapshot.board), [snapshot.board]);

  const filteredCards = useMemo(() => {
    if (filters.source === 'Both') {
      return cards;
    }
    return cards.filter((card) => card.source === filters.source);
  }, [cards, filters.source]);

  const moveCard = (cardId: string, status: BoardCard['status']) => {
    setCards((previous) =>
      previous.map((card) => (card.id === cardId ? { ...card, status } : card))
    );
    if (status === 'Done') {
      setConfetti(true);
      window.setTimeout(() => setConfetti(false), 1200);
    }
  };

  return (
    <div className="board-root">
      <div className="filter-row">
        <label>Source</label>
        <select
          className="sc-input compact"
          value={filters.source}
          onChange={(event) => setFilters({ source: event.target.value as 'User' | 'Agent' | 'Both' })}
        >
          <option value="Both">Both</option>
          <option value="User">User</option>
          <option value="Agent">Agent</option>
        </select>
      </div>

      <div className="board-columns">
        {boardColumns.map((column) => (
          <div
            key={column}
            className="board-column"
            onDragOver={(event) => event.preventDefault()}
            onDrop={() => {
              if (draggingCardId) {
                moveCard(draggingCardId, column);
                setDraggingCardId(null);
              }
            }}
          >
            <div className="board-column-header">
              <h4>{column}</h4>
              <span>{filteredCards.filter((card) => card.status === column).length}</span>
            </div>

            <div className="board-card-list">
              {filteredCards
                .filter((card) => card.status === column)
                .map((card) => (
                  <div
                    key={card.id}
                    draggable
                    onDragStart={() => setDraggingCardId(card.id)}
                    className="board-card"
                    style={{ borderLeft: `3px solid ${column === 'Blocked' ? '#ef4444' : priorityColor(card.priority)}` }}
                    onClick={() => setSelectedCard(card)}
                  >
                    <div className="board-card-top">
                      <span className="priority-pill" style={{ background: `${priorityColor(card.priority)}33`, color: priorityColor(card.priority) }}>
                        P{card.priority}
                      </span>
                    </div>
                    <strong>{card.title}</strong>
                    <p>{card.description}</p>
                    <div className="board-card-meta">
                      <span>{card.source}</span>
                      <span>{formatRelative(card.createdAt)}</span>
                    </div>
                  </div>
                ))}
            </div>
          </div>
        ))}
      </div>

      {confetti && <div className="confetti">✦ ✦ ✦</div>}

      {selectedCard && (
        <div className="modal-backdrop" onClick={() => setSelectedCard(null)}>
          <div className="modal-panel wide" onClick={(event) => event.stopPropagation()}>
            <div className="panel-header-row">
              <h3>{selectedCard.title}</h3>
              <button type="button" className="icon-btn" onClick={() => setSelectedCard(null)}>
                <X size={14} />
              </button>
            </div>
            <div className="split-panel">
              <div>
                <p>{selectedCard.description}</p>
                <div className="timeline">
                  <div className="timeline-item">
                    <span>Created</span>
                    <time>{shortDate(selectedCard.createdAt)}</time>
                  </div>
                  <div className="timeline-item">
                    <span>Status</span>
                    <time>{selectedCard.status}</time>
                  </div>
                </div>
              </div>
              <div>
                <label>Priority</label>
                <select
                  className="sc-input"
                  value={selectedCard.priority}
                  onChange={(event) =>
                    setSelectedCard((previous) =>
                      previous ? { ...previous, priority: Number(event.target.value) as BoardCard['priority'] } : null
                    )
                  }
                >
                  {[1, 2, 3, 4, 5].map((priority) => (
                    <option key={priority} value={priority}>
                      {priority}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

type ChangelogAppProps = SharedAppProps;

function changeTypeColor(type: ChangelogEntry['type']): string {
  if (type === 'Fix') return '#ef4444';
  if (type === 'New feature') return '#6366f1';
  if (type === 'Improvement') return '#22d3ee';
  if (type === 'New tool') return '#10b981';
  if (type === 'Roster change') return '#f59e0b';
  if (type === 'Live patch') return '#a855f7';
  return '#fb923c';
}

export function ChangelogApp({ snapshot }: ChangelogAppProps) {
  const [typeFilter, setTypeFilter] = useState<Set<ChangelogEntry['type']>>(new Set());

  const visible = useMemo(() => {
    if (typeFilter.size === 0) {
      return snapshot.changelog;
    }
    return snapshot.changelog.filter((entry) => typeFilter.has(entry.type));
  }, [snapshot.changelog, typeFilter]);

  return (
    <div className="changelog-root">
      <section>
        <div className="panel-header-row">
          <h3>What's New</h3>
          <span className="muted-copy">Updated {formatRelative(snapshot.lastSync)}</span>
        </div>

        <div className="chip-wrap">
          {(['Fix', 'New feature', 'Improvement', 'New tool', 'Roster change', 'Live patch', 'Problem'] as const).map((type) => (
            <button
              key={type}
              type="button"
              className={`chip ${typeFilter.has(type) ? 'selected' : ''}`}
              onClick={() =>
                setTypeFilter((previous) => {
                  const next = new Set(previous);
                  if (next.has(type)) {
                    next.delete(type);
                  } else {
                    next.add(type);
                  }
                  return next;
                })
              }
            >
              {type}
            </button>
          ))}
        </div>

        <div className="feed-list">
          {visible.map((entry) => (
            <motion.article
              key={entry.id}
              className="feed-card"
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2 }}
              style={{ borderLeftColor: changeTypeColor(entry.type) }}
            >
              <header>
                <span style={{ color: changeTypeColor(entry.type) }}>{entry.type}</span>
                <time>{shortDate(entry.createdAt)}</time>
              </header>
              <h4>{entry.title}</h4>
              <p>{entry.description}</p>
            </motion.article>
          ))}
        </div>
      </section>

      <aside className="in-progress-sidebar">
        <h3>In Progress</h3>
        {snapshot.agents.map((agent) => (
          <div key={agent.id} className="progress-item">
            <div>
              <strong>{agent.name}</strong>
              <span style={{ color: stateColor(agent.state) }}>{agent.state}</span>
            </div>
            <p>{agent.currentTask}</p>
          </div>
        ))}
      </aside>
    </div>
  );
}

interface NewIdeaAppProps extends SharedAppProps {
  ideas: StateSnapshot['ideas'];
}

export function NewIdeaApp({ token, ideas }: NewIdeaAppProps) {
  const [form, setForm] = useState({ title: '', description: '', priority: 3 as 1 | 2 | 3 | 4 | 5 });
  const [search, setSearch] = useState('');
  const [toast, setToast] = useState('');

  const visibleIdeas = useMemo(() => {
    const normalized = search.trim().toLowerCase();
    if (!normalized) {
      return ideas;
    }
    return ideas.filter((idea) => idea.title.toLowerCase().includes(normalized));
  }, [ideas, search]);

  const priorityDescription = {
    1: 'Low priority, gets picked up during downtime.',
    2: 'Normal priority, planned in regular cadence.',
    3: 'Elevated priority, should be handled soon.',
    4: 'High priority, gets fast-tracked by Director.',
    5: 'Critical priority, Director drops current work.',
  } as const;

  return (
    <div className="idea-root">
      <section className="idea-form">
        <h3>Submit an Idea</h3>
        <p className="muted-copy">The Director will review your idea and assign it to the Board.</p>
        <input
          className="sc-input"
          placeholder="What do you want to build or fix?"
          value={form.title}
          onChange={(event) => setForm((previous) => ({ ...previous, title: event.target.value }))}
        />
        <textarea
          className="sc-input"
          style={{ minHeight: 120 }}
          placeholder="Describe it in as much or as little detail as you want."
          value={form.description}
          onChange={(event) => setForm((previous) => ({ ...previous, description: event.target.value }))}
        />

        <div className="priority-grid">
          {[1, 2, 3, 4, 5].map((priority) => (
            <button
              key={priority}
              type="button"
              className={`priority-tile ${form.priority === priority ? 'selected' : ''}`}
              style={{ borderColor: priorityColor(priority as BoardCard['priority']) }}
              onClick={() => setForm((previous) => ({ ...previous, priority: priority as 1 | 2 | 3 | 4 | 5 }))}
            >
              {priority}
            </button>
          ))}
        </div>

        <p className="muted-copy">{priorityDescription[form.priority]}</p>

        <button
          type="button"
          className="btn-primary wide"
          onClick={async () => {
            if (!form.title.trim() || !form.description.trim()) {
              return;
            }
            await api.ideas.create(token, {
              title: form.title.trim(),
              description: form.description.trim(),
              priority: form.priority,
            });
            setForm({ title: '', description: '', priority: 3 });
            setToast('Idea sent to Director ✓');
            window.setTimeout(() => setToast(''), 1800);
          }}
        >
          Send to Director
        </button>
      </section>

      <section className="idea-history">
        <div className="panel-header-row">
          <h3>Your Ideas</h3>
          <span className="mono-pill">{visibleIdeas.length}</span>
        </div>
        <input
          className="sc-input compact"
          value={search}
          placeholder="Search ideas"
          onChange={(event) => setSearch(event.target.value)}
        />
        <div className="idea-list">
          {visibleIdeas.map((idea) => (
            <details key={idea.id} className="idea-entry">
              <summary>
                <span>{idea.title}</span>
                <span className="mono-pill">P{idea.priority}</span>
              </summary>
              <p>{idea.description}</p>
              <div className="idea-meta">
                <span>{idea.status}</span>
                <span>{formatRelative(idea.createdAt)}</span>
              </div>
              <p className="muted-copy">Director: {idea.directorNotes}</p>
            </details>
          ))}
        </div>
      </section>

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}

type LogsAppProps = SharedAppProps;

const logCategories: LogEntry['category'][] = [
  'Agent Communication',
  'System Errors',
  'Live Patches',
  'Agent Roster',
  'Gateway & Connection',
  'Researcher Activity',
  'Agent Actions',
  'Security',
];

export function LogsApp({ snapshot, user }: LogsAppProps) {
  const [activeCategory, setActiveCategory] = useState<LogEntry['category']>('Agent Communication');
  const [query, setQuery] = useState('');
  const [severityFilter, setSeverityFilter] = useState<Set<LogEntry['severity']>>(new Set());
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const restricted = (activeCategory === 'Live Patches' || activeCategory === 'Security') && user.role !== 'admin';

  const entries = useMemo(() => {
    const base = snapshot.logs.filter((entry) => entry.category === activeCategory);
    const filteredSeverity = severityFilter.size
      ? base.filter((entry) => severityFilter.has(entry.severity))
      : base;

    if (!query.trim()) {
      return filteredSeverity;
    }

    const normalized = query.trim().toLowerCase();
    return filteredSeverity.filter((entry) =>
      `${entry.summary} ${entry.details}`.toLowerCase().includes(normalized)
    );
  }, [activeCategory, query, severityFilter, snapshot.logs]);

  const exportEntries = (format: 'json' | 'txt') => {
    const payload =
      format === 'json'
        ? JSON.stringify(entries, null, 2)
        : entries.map((entry) => `${entry.createdAt} [${entry.severity}] ${entry.summary}\n${entry.details}`).join('\n\n');

    const blob = new Blob([payload], { type: format === 'json' ? 'application/json' : 'text/plain' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${activeCategory.toLowerCase().replace(/\s+/g, '-')}-${new Date().toISOString().slice(0, 10)}.${format}`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="logs-root">
      <aside className="logs-sidebar">
        {logCategories.map((category) => (
          <button
            type="button"
            key={category}
            className={`logs-cat ${activeCategory === category ? 'active' : ''}`}
            onClick={() => setActiveCategory(category)}
          >
            <span>{category}</span>
            <span className="mono-pill">{snapshot.logs.filter((entry) => entry.category === category).length}</span>
          </button>
        ))}
      </aside>

      <section className="logs-main">
        <div className="panel-header-row">
          <div className="search-input-wrap">
            <Search size={13} />
            <input
              className="sc-input compact"
              placeholder="Search logs"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          <div className="input-row">
            {(['info', 'warning', 'error', 'critical'] as const).map((severity) => (
              <button
                key={severity}
                type="button"
                className={`chip ${severityFilter.has(severity) ? 'selected' : ''}`}
                onClick={() =>
                  setSeverityFilter((previous) => {
                    const next = new Set(previous);
                    if (next.has(severity)) {
                      next.delete(severity);
                    } else {
                      next.add(severity);
                    }
                    return next;
                  })
                }
              >
                {severity}
              </button>
            ))}
            <button type="button" className="btn-secondary" onClick={() => exportEntries('json')}>
              Export JSON
            </button>
            <button type="button" className="btn-secondary" onClick={() => exportEntries('txt')}>
              Export TXT
            </button>
          </div>
        </div>

        {restricted ? (
          <div className="empty-gate">
            <Lock size={22} />
            <h3>Administrator access required</h3>
            <p>This log category is restricted.</p>
          </div>
        ) : (
          <div className="log-list">
            {entries.map((entry) => (
              <article key={entry.id} className="log-row">
                <button type="button" className="log-head" onClick={() => setExpandedId((previous) => (previous === entry.id ? null : entry.id))}>
                  <span className="mono muted">{shortDate(entry.createdAt)}</span>
                  <span className={`severity ${entry.severity}`}>{entry.severity}</span>
                  <span>{entry.summary}</span>
                  <ChevronRight size={14} style={{ transform: expandedId === entry.id ? 'rotate(90deg)' : 'rotate(0deg)' }} />
                </button>
                {expandedId === entry.id && (
                  <div className="log-details">
                    <p>{entry.details}</p>
                    <p className="muted-copy">Status: {entry.status}</p>
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

export type AppComponentId =
  | 'map'
  | 'control'
  | 'chat'
  | 'usage'
  | 'users'
  | 'fileBrowser'
  | 'board'
  | 'changelog'
  | 'newIdea'
  | 'logs';

interface DesktopAppDescriptor {
  id: AppComponentId;
  title: string;
  icon: React.ReactNode;
}

export const DESKTOP_APPS: DesktopAppDescriptor[] = [
  { id: 'map', title: 'Map', icon: <Search size={20} /> },
  { id: 'control', title: 'Control', icon: <ChevronDown size={20} /> },
  { id: 'chat', title: 'Chat', icon: <Send size={20} /> },
  { id: 'usage', title: 'Usage', icon: <Clipboard size={20} /> },
  { id: 'users', title: 'Users', icon: <UserPlus size={20} /> },
  { id: 'fileBrowser', title: 'File Browser', icon: <Folder size={20} /> },
  { id: 'board', title: 'Board', icon: <ChevronRight size={20} /> },
  { id: 'changelog', title: 'Changelog', icon: <Bell size={20} /> },
  { id: 'newIdea', title: 'New Idea', icon: <Plus size={20} /> },
  { id: 'logs', title: 'Logs', icon: <Copy size={20} /> },
];
