# Session Control — Mission Control Dash

Session Control is an external administrator panel for OpenClaw, built with TypeScript, React, Vite, Tailwind-compatible styling conventions, and Framer Motion.

## 1. Requirements
- Node.js: `>=20.0.0` (recommended: latest LTS)
- npm: `>=10`
- OS: macOS, Linux, or Windows
- Dependencies: installed via `npm install`
- OpenClaw Gateway: optional for local UI development, required for live production sync behavior

## 2. Installation
Place this project inside your OpenClaw `.openclaw` folder as `mission-control-dash`:

- Windows: `C:\Users\<username>\.openclaw\mission-control-dash`
- macOS: `/Users/<username>/.openclaw/mission-control-dash`
- Linux: `/home/<username>/.openclaw/mission-control-dash`

The backend auto-detects the parent `.openclaw` directory at runtime. If launched outside `.openclaw/mission-control-dash`, it falls back to `~/.openclaw`.

Install:

```bash
npm install
```

## 3. Running
Start frontend + local backend together:

```bash
npm run dev
```

Services:
- Frontend (Vite): [http://localhost:5173](http://localhost:5173)
- Local API + WebSocket: [http://localhost:8787](http://localhost:8787)

Build check:

```bash
npm run build
```

## 4. First Launch and Onboarding
On first run, onboarding is the first rendered screen.

Flow:
1. Create administrator account.
2. Select theme via preview cards (applies instantly in real time).
3. Add one or more OpenRouter model IDs.
4. Configure Gateway URL/API key and run live REST + WebSocket test.

After successful completion, the app stores onboarding state in encrypted local `.db` and opens the desktop.

## 5. Gateway Configuration
Gateway settings are available in:
- Onboarding step 4
- `Control → Gateway`

Required fields:
- Gateway URL
- API Key
- Optional custom WS endpoint

Use **Save & Test** to run REST + WebSocket validation. Connection state is surfaced in the taskbar and refreshed continuously.

## 6. OpenRouter Configuration
OpenRouter settings are available in:
- Onboarding step 3 (models)
- `Control → OpenRouter` (API key + model management)

Recommended process:
1. Add your OpenRouter API key.
2. Add model IDs used by agents/chat.
3. Save settings.

Chat/Usage apps display an access gate until a key is configured.

## 7. Application Overview (10 Apps)
1. **Map**: Canvas-based live office map with agents, status overlays, zoom/pan, and detail sidebar.
2. **Control**: Full system settings (Appearance, Agents, OpenRouter, Gateway, Live Patches, System, Danger Zone).
3. **Chat**: Multi-conversation model chat with markdown rendering, pinning, and model browser.
4. **Usage**: Token/cost dashboard with summary cards, chart, and table.
5. **Users**: Admin user management with create/edit/delete protections.
6. **File Browser**: Dual-panel file manager + inline editor for `.openclaw` scope.
7. **Board**: Kanban board with drag/drop across Todo/In Progress/Blocked/Done.
8. **Changelog**: Live feed of improvements and in-progress work.
9. **New Idea**: Submit ideas directly to Director workflow.
10. **Logs**: Searchable category-based system logs with inline expansion and export.

## 8. Folder Structure
```text
.
├── server/
│   └── index.ts                 # Local API, encrypted .db persistence, WS sync, FS APIs
├── src/
│   ├── apps/
│   │   └── index.tsx            # All 10 app modules + desktop app descriptors
│   ├── components/
│   │   ├── Desktop.tsx          # Desktop, taskbar, window manager, icon dragging
│   │   ├── LoginScreen.tsx
│   │   ├── LockScreen.tsx
│   │   └── Onboarding.tsx
│   ├── hooks/
│   │   └── useRealtimeState.ts  # Polling + WebSocket sync hook (5s refresh)
│   ├── lib/
│   │   ├── api.ts               # REST client layer
│   │   └── format.ts            # Formatting utilities
│   ├── App.tsx                  # App state machine (onboarding/login/desktop)
│   ├── index.css                # Design system tokens + global UI styles
│   ├── main.tsx
│   └── types.ts
├── vite.config.ts               # Proxy to local API/WS
└── tsconfig*.json
```

## 9. Common Problems and Solutions
- **Blank page / wrong colors on startup**
  - Verify `index.html` and `src/index.css` were not modified; app expects dark-first initial paint.
- **`/api` requests failing**
  - Ensure backend is running via `npm run dev` (both client + server run together).
- **Gateway test failing**
  - Confirm URL includes protocol (`http://` or `https://`) and API key length is valid.
- **File Browser access denied**
  - Only Admin users can access admin-only filesystem actions.
- **Session lockout triggered**
  - Wait for lockout duration configured in `Control → System` or sign in with a different account.
- **Port conflict**
  - Free ports `5173` or `8787`, or adjust config.

## 10. Live Updates
Session Control supports continuous live updates without restart:
- WebSocket stream for immediate events
- 5-second REST polling fallback
- Real-time taskbar sync timestamp and connection state
- Live data refresh for agents, metrics, board, changelog, usage, and logs

Hot changes from autonomous agent workflows are designed to surface live in UI state without requiring full app restart.
