import { AnimatePresence, motion } from 'framer-motion';
import {
  Bell,
  ChevronDown,
  ChevronUp,
  Circle,
  Lock,
  LogOut,
  Minus,
  Search,
  Square,
  X,
} from 'lucide-react';
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';

import {
  BoardApp,
  ChangelogApp,
  ChatApp,
  ControlApp,
  DESKTOP_APPS,
  FileBrowserApp,
  LogsApp,
  MapApp,
  NewIdeaApp,
  UsageApp,
  UsersApp,
  type AppComponentId,
} from '../apps';
import { shortDate } from '../lib/format';
import type {
  AppearanceConfig,
  GatewayConfig,
  OpenRouterConfig,
  StateSnapshot,
  SystemConfig,
  ThemeMode,
  User,
} from '../types';

interface DesktopProps {
  token: string;
  user: User;
  snapshot: StateSnapshot;
  status: StateSnapshot['connection'];
  lastSync: string;
  syncError: string;
  appearance: AppearanceConfig;
  gateway: GatewayConfig;
  openRouter: OpenRouterConfig;
  system: SystemConfig;
  refreshSnapshot: () => Promise<void>;
  onLogout: () => Promise<void>;
  onLock: () => Promise<void>;
  onThemeChange: (theme: ThemeMode) => void;
  onAppearanceSaved: (appearance: AppearanceConfig) => void;
  onGatewaySaved: (gateway: GatewayConfig) => void;
  onOpenRouterSaved: (openRouter: OpenRouterConfig) => void;
  onSystemSaved: (system: SystemConfig) => void;
}

interface IconPosition {
  x: number;
  y: number;
}

interface WindowState {
  id: string;
  appId: AppComponentId;
  title: string;
  x: number;
  y: number;
  width: number;
  height: number;
  minimized: boolean;
  zIndex: number;
  maximized: boolean;
}

const defaultIconPositions = DESKTOP_APPS.reduce<Record<string, IconPosition>>((accumulator, app, index) => {
  const col = index % 5;
  const row = Math.floor(index / 5);
  accumulator[app.id] = { x: 24 + col * 96, y: 24 + row * 110 };
  return accumulator;
}, {});

function makeWindow(appId: AppComponentId, zIndex: number): WindowState {
  const descriptor = DESKTOP_APPS.find((app) => app.id === appId);
  return {
    id: `${appId}-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
    appId,
    title: descriptor?.title ?? appId,
    x: 160,
    y: 84,
    width: 980,
    height: 620,
    minimized: false,
    zIndex,
    maximized: false,
  };
}

function statusColor(status: DesktopProps['status']): string {
  if (status === 'connected') {
    return '#10b981';
  }
  if (status === 'syncing') {
    return '#f59e0b';
  }
  return '#ef4444';
}

export function Desktop({
  token,
  user,
  snapshot,
  status,
  lastSync,
  syncError,
  appearance,
  gateway,
  openRouter,
  system,
  refreshSnapshot,
  onLogout,
  onLock,
  onThemeChange,
  onAppearanceSaved,
  onGatewaySaved,
  onOpenRouterSaved,
  onSystemSaved,
}: DesktopProps) {
  const [iconPositions, setIconPositions] = useState<Record<string, IconPosition>>(() => {
    const stored = localStorage.getItem(`session-control-icons-${user.id}`);
    if (!stored) {
      return defaultIconPositions;
    }
    try {
      return JSON.parse(stored) as Record<string, IconPosition>;
    } catch {
      return defaultIconPositions;
    }
  });

  const [windows, setWindows] = useState<WindowState[]>([]);
  const [, setZCounter] = useState(20);
  const [contextMenu, setContextMenu] = useState<{ appId: AppComponentId; x: number; y: number } | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [clock, setClock] = useState(new Date());

  const desktopRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    localStorage.setItem(`session-control-icons-${user.id}`, JSON.stringify(iconPositions));
  }, [iconPositions, user.id]);

  useEffect(() => {
    const timer = window.setInterval(() => setClock(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setSearchOpen(true);
      }
      if (event.key === 'Escape') {
        setSearchOpen(false);
        setContextMenu(null);
        setUserMenuOpen(false);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const bringToFront = (windowId: string) => {
    setZCounter((previous) => {
      const next = previous + 1;
      setWindows((items) =>
        items.map((entry) => (entry.id === windowId ? { ...entry, zIndex: next, minimized: false } : entry))
      );
      return next;
    });
  };

  const openApp = (appId: AppComponentId) => {
    setContextMenu(null);
    setSearchOpen(false);
    setSearchQuery('');

    const existing = windows.find((window) => window.appId === appId);
    if (existing) {
      bringToFront(existing.id);
      return;
    }

    setZCounter((previous) => {
      const next = previous + 1;
      setWindows((items) => [...items, makeWindow(appId, next)]);
      return next;
    });
  };

  const closeWindow = (windowId: string) => {
    setWindows((items) => items.filter((entry) => entry.id !== windowId));
  };

  const toggleMaximize = (windowId: string) => {
    setWindows((items) =>
      items.map((entry) => {
        if (entry.id !== windowId) {
          return entry;
        }

        if (entry.maximized) {
          return {
            ...entry,
            x: 140,
            y: 80,
            width: 980,
            height: 620,
            maximized: false,
          };
        }

        return {
          ...entry,
          x: 12,
          y: 12,
          width: window.innerWidth - 24,
          height: window.innerHeight - 76,
          maximized: true,
        };
      })
    );
  };

  const minimizeWindow = (windowId: string) => {
    setWindows((items) =>
      items.map((entry) => (entry.id === windowId ? { ...entry, minimized: true } : entry))
    );
  };

  const updateWindow = (windowId: string, update: Partial<WindowState>) => {
    setWindows((items) => items.map((entry) => (entry.id === windowId ? { ...entry, ...update } : entry)));
  };

  const runningApps = useMemo(
    () => DESKTOP_APPS.filter((app) => windows.some((window) => window.appId === app.id)),
    [windows]
  );

  const filteredApps = useMemo(() => {
    const normalized = searchQuery.trim().toLowerCase();
    if (!normalized) {
      return DESKTOP_APPS;
    }
    return DESKTOP_APPS.filter((app) => app.title.toLowerCase().includes(normalized));
  }, [searchQuery]);

  const renderWindowContent = (windowState: WindowState) => {
    if (windowState.appId === 'control') {
      return (
        <ControlApp
          token={token}
          user={user}
          snapshot={snapshot}
          refreshSnapshot={refreshSnapshot}
          appearance={appearance}
          gateway={gateway}
          openRouter={openRouter}
          system={system}
          onThemeChange={onThemeChange}
          onAppearanceSaved={onAppearanceSaved}
          onGatewaySaved={onGatewaySaved}
          onOpenRouterSaved={onOpenRouterSaved}
          onSystemSaved={onSystemSaved}
        />
      );
    }

    if (windowState.appId === 'chat') {
      return (
        <ChatApp
          token={token}
          user={user}
          snapshot={snapshot}
          refreshSnapshot={refreshSnapshot}
          openRouter={openRouter}
        />
      );
    }

    if (windowState.appId === 'usage') {
      return (
        <UsageApp
          token={token}
          user={user}
          snapshot={snapshot}
          refreshSnapshot={refreshSnapshot}
          openRouter={openRouter}
        />
      );
    }

    if (windowState.appId === 'newIdea') {
      return (
        <NewIdeaApp
          token={token}
          user={user}
          snapshot={snapshot}
          refreshSnapshot={refreshSnapshot}
          ideas={snapshot.ideas}
        />
      );
    }

    if (windowState.appId === 'map') {
      return <MapApp token={token} user={user} snapshot={snapshot} refreshSnapshot={refreshSnapshot} />;
    }

    if (windowState.appId === 'users') {
      return <UsersApp token={token} user={user} snapshot={snapshot} refreshSnapshot={refreshSnapshot} />;
    }

    if (windowState.appId === 'fileBrowser') {
      return <FileBrowserApp token={token} user={user} snapshot={snapshot} refreshSnapshot={refreshSnapshot} />;
    }

    if (windowState.appId === 'board') {
      return <BoardApp token={token} user={user} snapshot={snapshot} refreshSnapshot={refreshSnapshot} />;
    }

    if (windowState.appId === 'changelog') {
      return <ChangelogApp token={token} user={user} snapshot={snapshot} refreshSnapshot={refreshSnapshot} />;
    }

    if (windowState.appId === 'logs') {
      return <LogsApp token={token} user={user} snapshot={snapshot} refreshSnapshot={refreshSnapshot} />;
    }

    return null;
  };

  const dragIcon = (appId: AppComponentId, event: React.PointerEvent<HTMLButtonElement>) => {
    event.preventDefault();
    const start = { x: event.clientX, y: event.clientY };
    const base = iconPositions[appId] ?? { x: 24, y: 24 };

    const onMove = (moveEvent: PointerEvent) => {
      setIconPositions((previous) => ({
        ...previous,
        [appId]: {
          x: Math.max(8, base.x + moveEvent.clientX - start.x),
          y: Math.max(8, base.y + moveEvent.clientY - start.y),
        },
      }));
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  return (
    <div
      className="desktop-root"
      ref={desktopRef}
      style={{ '--window-transparency': `${appearance.transparency / 100}` } as React.CSSProperties}
      onClick={() => {
        setContextMenu(null);
        setUserMenuOpen(false);
      }}
    >
      <div className="system-gauges" role="presentation">
        {(
          [
            { label: 'CPU', value: snapshot.metrics.cpu },
            { label: 'RAM', value: snapshot.metrics.ram },
            { label: 'SSD', value: snapshot.metrics.ssd },
          ] as const
        ).map((metric) => (
          <svg key={metric.label} viewBox="0 0 120 120" className="gauge">
            <circle cx="60" cy="60" r="48" className="gauge-track" />
            <circle
              cx="60"
              cy="60"
              r="48"
              className="gauge-fill"
              style={{ strokeDasharray: `${(metric.value / 100) * 302} 302` }}
            />
            <text x="60" y="62" textAnchor="middle" className="gauge-value">
              {metric.value}%
            </text>
            <text x="60" y="84" textAnchor="middle" className="gauge-label">
              {metric.label}
            </text>
          </svg>
        ))}
      </div>

      {DESKTOP_APPS.map((app) => (
        <button
          key={app.id}
          type="button"
          className="desktop-icon"
          style={{ left: iconPositions[app.id]?.x, top: iconPositions[app.id]?.y }}
          onDoubleClick={() => openApp(app.id)}
          onPointerDown={(event) => {
            if (event.detail > 1) {
              return;
            }
            dragIcon(app.id, event);
          }}
          onContextMenu={(event) => {
            event.preventDefault();
            setContextMenu({ appId: app.id, x: event.clientX, y: event.clientY });
          }}
        >
          <span className="icon-box">{app.icon}</span>
          <span className="icon-label">{app.title}</span>
        </button>
      ))}

      {contextMenu && (
        <div className="desktop-context-menu" style={{ left: contextMenu.x, top: contextMenu.y }}>
          <button type="button" onClick={() => openApp(contextMenu.appId)}>
            Open
          </button>
          <button
            type="button"
            onClick={() => {
              const app = DESKTOP_APPS.find((entry) => entry.id === contextMenu.appId);
              window.alert(`${app?.title}\nDouble-click to open. Drag to reposition.`);
              setContextMenu(null);
            }}
          >
            Info
          </button>
        </div>
      )}

      <AnimatePresence>
        {windows
          .sort((left, right) => left.zIndex - right.zIndex)
          .map((windowState) => (
            <Fragment key={windowState.id}>
              {!windowState.minimized && (
                <WindowFrame
                  state={windowState}
                  onClose={() => closeWindow(windowState.id)}
                  onMinimize={() => minimizeWindow(windowState.id)}
                  onToggleMaximize={() => toggleMaximize(windowState.id)}
                  onFocus={() => bringToFront(windowState.id)}
                  onMove={(next) => updateWindow(windowState.id, next)}
                >
                  {renderWindowContent(windowState)}
                </WindowFrame>
              )}
            </Fragment>
          ))}
      </AnimatePresence>

      <footer className="taskbar">
        <div className="taskbar-left">
          <button type="button" className="launcher-btn" onClick={() => setSearchOpen(true)}>
            <Search size={14} />
          </button>
          {runningApps.map((app) => {
            const active = windows.find((window) => window.appId === app.id);
            const minimized = active?.minimized;
            return (
              <button
                type="button"
                key={app.id}
                className={`taskbar-app ${minimized ? 'minimized' : ''}`}
                onClick={() => {
                  if (!active) {
                    openApp(app.id);
                    return;
                  }
                  bringToFront(active.id);
                }}
              >
                {app.icon}
                {active && <span className="taskbar-dot" />}
              </button>
            );
          })}
        </div>

        <div className="taskbar-center" />

        <div className="taskbar-right">
          <span className="connection-pill" style={{ color: statusColor(status) }}>
            <Circle size={8} fill={statusColor(status)} /> {status === 'connected' ? 'Connected' : status === 'syncing' ? 'Syncing' : 'Disconnected'}
          </span>
          <span className="mono muted">{lastSync ? `Sync ${shortDate(lastSync)}` : 'No sync yet'}</span>
          <span className="mini-meter">CPU {snapshot.metrics.cpu}%</span>
          <span className="mini-meter">RAM {snapshot.metrics.ram}%</span>
          <span className="mono">{clock.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
          <button type="button" className="icon-btn" onClick={() => window.alert(syncError || 'No notifications.')}> 
            <Bell size={14} />
          </button>
          <div className="user-menu-wrap" onClick={(event) => event.stopPropagation()}>
            <button type="button" className="avatar-btn" onClick={() => setUserMenuOpen((previous) => !previous)}>
              {user.username.slice(0, 2).toUpperCase()} {userMenuOpen ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
            </button>
            {userMenuOpen && (
              <div className="user-menu">
                <button type="button" onClick={() => void onLock()}>
                  <Lock size={13} /> Lock screen
                </button>
                <button type="button" onClick={() => void onLogout()}>
                  <LogOut size={13} /> Log out
                </button>
              </div>
            )}
          </div>
        </div>
      </footer>

      {searchOpen && (
        <div className="search-overlay" onClick={() => setSearchOpen(false)}>
          <div className="search-panel" onClick={(event) => event.stopPropagation()}>
            <div className="search-input-wrap">
              <Search size={13} />
              <input
                autoFocus
                className="sc-input compact"
                placeholder="Search apps"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
              />
            </div>
            <div className="search-list">
              {filteredApps.map((app) => (
                <button
                  type="button"
                  key={app.id}
                  className="search-item"
                  onClick={() => openApp(app.id)}
                >
                  {app.icon}
                  <span>{app.title}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

interface WindowFrameProps {
  state: WindowState;
  children: React.ReactNode;
  onClose: () => void;
  onMinimize: () => void;
  onToggleMaximize: () => void;
  onFocus: () => void;
  onMove: (next: Partial<WindowState>) => void;
}

function WindowFrame({ state, children, onClose, onMinimize, onToggleMaximize, onFocus, onMove }: WindowFrameProps) {
  const frameRef = useRef<HTMLDivElement | null>(null);

  const startDragging = (event: React.PointerEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).closest('.window-controls')) {
      return;
    }

    onFocus();
    const startX = event.clientX;
    const startY = event.clientY;
    const baseX = state.x;
    const baseY = state.y;

    const onPointerMove = (moveEvent: PointerEvent) => {
      onMove({
        x: Math.max(0, baseX + moveEvent.clientX - startX),
        y: Math.max(0, baseY + moveEvent.clientY - startY),
      });
    };

    const onPointerUp = (upEvent: PointerEvent) => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);

      const nearLeft = upEvent.clientX <= 24;
      const nearRight = upEvent.clientX >= window.innerWidth - 24;
      const nearTop = upEvent.clientY <= 18;

      if (nearTop) {
        onMove({ x: 8, y: 8, width: window.innerWidth - 16, height: window.innerHeight - 74, maximized: true });
      } else if (nearLeft) {
        onMove({ x: 8, y: 8, width: window.innerWidth / 2 - 12, height: window.innerHeight - 74, maximized: true });
      } else if (nearRight) {
        onMove({
          x: window.innerWidth / 2 + 4,
          y: 8,
          width: window.innerWidth / 2 - 12,
          height: window.innerHeight - 74,
          maximized: true,
        });
      }
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
  };

  return (
    <motion.div
      ref={frameRef}
      className="window-frame"
      style={{
        left: state.x,
        top: state.y,
        width: state.width,
        height: state.height,
        zIndex: state.zIndex,
        opacity: state.minimized ? 0.6 : 1,
      }}
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.95 }}
      transition={{ duration: 0.2, ease: 'easeOut' }}
      onMouseDown={onFocus}
    >
      <div className="window-titlebar" onPointerDown={startDragging}>
        <div className="window-controls">
          <button type="button" className="control red" onClick={onClose} title="Close">
            <X size={10} />
          </button>
          <button type="button" className="control yellow" onClick={onMinimize} title="Minimize">
            <Minus size={10} />
          </button>
          <button type="button" className="control green" onClick={onToggleMaximize} title="Maximize">
            <Square size={9} />
          </button>
        </div>
        <span>{state.title}</span>
      </div>

      <div className="window-body">{children}</div>
    </motion.div>
  );
}
