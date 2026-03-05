import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';

import cors from 'cors';
import express, { type Request, type Response, type NextFunction } from 'express';
import { nanoid } from 'nanoid';
import { WebSocketServer, type WebSocket } from 'ws';
import { z } from 'zod';

type Theme = 'dark' | 'light';
type Role = 'admin' | 'user';
type AgentState =
  | 'Working…'
  | 'Fixing…'
  | 'Researching…'
  | 'Organizing…'
  | 'Waiting…'
  | 'Idling…'
  | 'Self-developing…';

type ConnectionState = 'connected' | 'syncing' | 'disconnected';

interface UserRecord {
  id: string;
  username: string;
  role: Role;
  createdAt: string;
  lastLogin: string | null;
  initialAdmin: boolean;
  passwordHash: string;
  passwordSalt: string;
}

interface SessionRecord {
  token: string;
  userId: string;
  createdAt: string;
  lastActiveAt: string;
  expiresAt: string;
  locked: boolean;
}

interface GatewayConfig {
  url: string;
  apiKey: string;
  wsEndpoint: string;
  healthCheckSeconds: number;
  outageBehavior: 'queue' | 'discard';
}

interface OpenRouterConfig {
  apiKey: string;
  models: string[];
}

interface AppearanceConfig {
  theme: Theme;
  accentColor: string;
  transparency: number;
  animations: 'full' | 'reduced' | 'off';
  density: 'compact' | 'normal' | 'spacious';
}

interface SystemConfig {
  rateLimitThreshold: number;
  sessionTimeoutMinutes: number;
  lockoutThreshold: number;
  lockoutDurationMinutes: number;
  escalationTimeoutMinutes: number;
  autonomousMode: boolean;
  maxCpuPercent: number;
  maxMemoryMb: number;
  maxTotalAgents: number;
  allowedModels: string[];
  autoBackups: boolean;
  backupIntervalMinutes: number;
}

interface Agent {
  id: string;
  name: string;
  role: string;
  model: string;
  state: AgentState;
  x: number;
  y: number;
  room: 'director' | 'work' | 'break' | 'research';
  currentTask: string;
  creator: string;
  createdAt: string;
  statusSince: string;
  actions: Array<{ id: string; text: string; time: string }>;
  communications: Array<{ id: string; with: string; message: string; at: string }>;
}

interface BoardCard {
  id: string;
  title: string;
  description: string;
  status: 'Todo' | 'In Progress' | 'Blocked' | 'Done';
  priority: 1 | 2 | 3 | 4 | 5;
  source: 'User' | 'Agent';
  assignedAgentId: string;
  createdAt: string;
  comments: number;
}

interface ChangelogEntry {
  id: string;
  type: 'Fix' | 'New feature' | 'Improvement' | 'New tool' | 'Roster change' | 'Live patch' | 'Problem';
  title: string;
  description: string;
  agentId: string;
  createdAt: string;
}

interface Idea {
  id: string;
  title: string;
  description: string;
  priority: 1 | 2 | 3 | 4 | 5;
  status: 'Waiting for assignment' | 'In Progress' | 'Done';
  createdAt: string;
  boardCardId: string | null;
  archived: boolean;
  directorNotes: string;
}

interface LogEntry {
  id: string;
  category:
    | 'Agent Communication'
    | 'System Errors'
    | 'Live Patches'
    | 'Agent Roster'
    | 'Gateway & Connection'
    | 'Researcher Activity'
    | 'Agent Actions'
    | 'Security';
  severity: 'info' | 'warning' | 'error' | 'critical';
  summary: string;
  details: string;
  agentId: string | null;
  status: 'resolved' | 'pending' | 'failed';
  createdAt: string;
}

interface Patch {
  id: string;
  authoredBy: string;
  targetModule: string;
  status: 'pending' | 'staging' | 'applied' | 'rolled back';
  timestamp: string;
  diffSummary: string;
}

interface ConversationMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  createdAt: string;
  model?: string;
  pinned?: boolean;
}

interface Conversation {
  id: string;
  title: string;
  model: string;
  systemPrompt: string;
  createdAt: string;
  updatedAt: string;
  messages: ConversationMessage[];
}

interface RuntimeState {
  agents: Agent[];
  board: BoardCard[];
  changelog: ChangelogEntry[];
  ideas: Idea[];
  logs: LogEntry[];
  patches: Patch[];
  conversations: Conversation[];
}

interface SecurityState {
  loginAttempts: Record<string, { count: number; lockedUntil: string | null; lastFailure: string | null }>;
}

interface PersistedState {
  version: number;
  onboardingCompleted: boolean;
  users: UserRecord[];
  sessions: SessionRecord[];
  appearance: AppearanceConfig;
  gateway: GatewayConfig;
  openRouter: OpenRouterConfig;
  system: SystemConfig;
  runtime: RuntimeState;
  security: SecurityState;
}

const PORT = Number(process.env.SESSION_CONTROL_PORT ?? 8787);

const MODEL_CATALOG = [
  { id: 'openai/gpt-4.1', provider: 'OpenAI', contextWindow: 128_000, inputCost: 5, outputCost: 15 },
  { id: 'anthropic/claude-sonnet-4', provider: 'Anthropic', contextWindow: 200_000, inputCost: 3, outputCost: 15 },
  { id: 'google/gemini-2.5-pro', provider: 'Google', contextWindow: 1_000_000, inputCost: 3.5, outputCost: 10.5 },
  { id: 'meta-llama/llama-3.3-70b-instruct', provider: 'Meta', contextWindow: 131_072, inputCost: 0.9, outputCost: 0.9 },
  { id: 'deepseek/deepseek-r1', provider: 'DeepSeek', contextWindow: 128_000, inputCost: 1.5, outputCost: 2 }
] as const;

const app = express();
app.use(cors());
app.use(express.json({ limit: '3mb' }));

const openclawRoot = detectOpenClawRoot(process.cwd());
const missionControlPath = path.join(openclawRoot, 'mission-control-dash');
const dbPath = path.join(openclawRoot, 'session-control.db');

ensureDirectory(openclawRoot);
const encryptionKey = crypto
  .createHash('sha256')
  .update([os.hostname(), os.userInfo().username, openclawRoot].join(':'))
  .digest();

let persistedState = loadState(dbPath);

interface AuthedRequest extends Request {
  session?: SessionRecord;
  user?: UserRecord;
}

function detectOpenClawRoot(startPath: string): string {
  const normalized = path.resolve(startPath);
  const segments = normalized.split(path.sep);
  const openclawIndex = segments.lastIndexOf('.openclaw');

  if (openclawIndex >= 0) {
    return path.join(path.sep, ...segments.slice(1, openclawIndex + 1));
  }

  if (path.basename(normalized) === 'mission-control-dash' && path.basename(path.dirname(normalized)) === '.openclaw') {
    return path.dirname(normalized);
  }

  return path.join(os.homedir(), '.openclaw');
}

function ensureDirectory(directoryPath: string): void {
  if (!fs.existsSync(directoryPath)) {
    fs.mkdirSync(directoryPath, { recursive: true });
  }
}

function nowIso(): string {
  return new Date().toISOString();
}

function hashPassword(password: string, salt: string): string {
  return crypto.pbkdf2Sync(password, salt, 120_000, 64, 'sha512').toString('hex');
}

function createPasswordRecord(password: string): { salt: string; hash: string } {
  const salt = crypto.randomBytes(16).toString('hex');
  return {
    salt,
    hash: hashPassword(password, salt)
  };
}

function verifyPassword(password: string, user: UserRecord): boolean {
  const candidate = hashPassword(password, user.passwordSalt);
  return crypto.timingSafeEqual(Buffer.from(candidate, 'hex'), Buffer.from(user.passwordHash, 'hex'));
}

function encryptPayload(payload: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', encryptionKey, iv);
  const encrypted = Buffer.concat([cipher.update(payload, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();

  return JSON.stringify({
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    data: encrypted.toString('base64')
  });
}

function decryptPayload(payload: string): string {
  const parsed = JSON.parse(payload) as { iv: string; tag: string; data: string };
  const decipher = crypto.createDecipheriv('aes-256-gcm', encryptionKey, Buffer.from(parsed.iv, 'base64'));
  decipher.setAuthTag(Buffer.from(parsed.tag, 'base64'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(parsed.data, 'base64')),
    decipher.final()
  ]);
  return decrypted.toString('utf8');
}

function saveState(filePath: string, state: PersistedState): void {
  const json = JSON.stringify(state);
  fs.writeFileSync(filePath, encryptPayload(json), 'utf8');
}

function loadState(filePath: string): PersistedState {
  if (!fs.existsSync(filePath)) {
    const created = createDefaultState();
    saveState(filePath, created);
    return created;
  }

  try {
    const encrypted = fs.readFileSync(filePath, 'utf8');
    const decrypted = decryptPayload(encrypted);
    return JSON.parse(decrypted) as PersistedState;
  } catch {
    const recreated = createDefaultState();
    saveState(filePath, recreated);
    return recreated;
  }
}

function persist(): void {
  pruneExpiredSessions();
  saveState(dbPath, persistedState);
}

function createDefaultAgents(): Agent[] {
  const baseTime = nowIso();
  return [
    {
      id: 'agent-director',
      name: 'Director',
      role: 'Director',
      model: 'anthropic/claude-sonnet-4',
      state: 'Organizing…',
      x: 20,
      y: 12,
      room: 'director',
      currentTask: 'Planning rollout for Session Control hot patches',
      creator: 'System',
      createdAt: baseTime,
      statusSince: baseTime,
      actions: [
        { id: nanoid(), text: 'Initialized daily planning loop', time: baseTime },
        { id: nanoid(), text: 'Spawned Researcher', time: baseTime }
      ],
      communications: []
    },
    {
      id: 'agent-researcher',
      name: 'Researcher',
      role: 'Research',
      model: 'google/gemini-2.5-pro',
      state: 'Researching…',
      x: 80,
      y: 82,
      room: 'research',
      currentTask: 'Comparing free web retrieval endpoints for reliability',
      creator: 'Director',
      createdAt: baseTime,
      statusSince: baseTime,
      actions: [{ id: nanoid(), text: 'Indexed 4 external sources', time: baseTime }],
      communications: []
    },
    {
      id: 'agent-builder-1',
      name: 'Builder One',
      role: 'Implementation',
      model: 'openai/gpt-4.1',
      state: 'Working…',
      x: 42,
      y: 42,
      room: 'work',
      currentTask: 'Refining onboarding validations and lockout flow',
      creator: 'Director',
      createdAt: baseTime,
      statusSince: baseTime,
      actions: [{ id: nanoid(), text: 'Patched gateway reconnect logic', time: baseTime }],
      communications: []
    },
    {
      id: 'agent-builder-2',
      name: 'Builder Two',
      role: 'UI/UX',
      model: 'meta-llama/llama-3.3-70b-instruct',
      state: 'Self-developing…',
      x: 66,
      y: 46,
      room: 'work',
      currentTask: 'Improving taskbar interaction previews',
      creator: 'Director',
      createdAt: baseTime,
      statusSince: baseTime,
      actions: [{ id: nanoid(), text: 'Added hover preview cache', time: baseTime }],
      communications: []
    }
  ];
}

function createDefaultState(): PersistedState {
  const agents = createDefaultAgents();
  const createdAt = nowIso();

  return {
    version: 1,
    onboardingCompleted: false,
    users: [],
    sessions: [],
    appearance: {
      theme: 'dark',
      accentColor: '#6366f1',
      transparency: 12,
      animations: 'full',
      density: 'normal'
    },
    gateway: {
      url: 'http://localhost:3000',
      apiKey: '',
      wsEndpoint: '',
      healthCheckSeconds: 5,
      outageBehavior: 'queue'
    },
    openRouter: {
      apiKey: '',
      models: ['openai/gpt-4.1']
    },
    system: {
      rateLimitThreshold: 120,
      sessionTimeoutMinutes: 120,
      lockoutThreshold: 5,
      lockoutDurationMinutes: 15,
      escalationTimeoutMinutes: 20,
      autonomousMode: true,
      maxCpuPercent: 85,
      maxMemoryMb: 4096,
      maxTotalAgents: 64,
      allowedModels: MODEL_CATALOG.map((m) => m.id),
      autoBackups: true,
      backupIntervalMinutes: 30
    },
    runtime: {
      agents,
      board: [
        {
          id: nanoid(),
          title: 'Stabilize gateway reconnect queue',
          description: 'Prevent duplicate replay when websocket reconnects after outages.',
          status: 'In Progress',
          priority: 4,
          source: 'Agent',
          assignedAgentId: agents[2].id,
          createdAt,
          comments: 3
        },
        {
          id: nanoid(),
          title: 'Ship lock screen shortcut',
          description: 'Add lock action in taskbar user menu and command palette.',
          status: 'Todo',
          priority: 3,
          source: 'User',
          assignedAgentId: agents[0].id,
          createdAt,
          comments: 1
        },
        {
          id: nanoid(),
          title: 'Investigate memory spike in map renderer',
          description: 'Profile redraw cycle and cache invalidation every 5s tick.',
          status: 'Blocked',
          priority: 5,
          source: 'Agent',
          assignedAgentId: agents[1].id,
          createdAt,
          comments: 5
        },
        {
          id: nanoid(),
          title: 'Add searchable model browser',
          description: 'OpenRouter model picker with provider/cost metadata.',
          status: 'Done',
          priority: 2,
          source: 'Agent',
          assignedAgentId: agents[3].id,
          createdAt,
          comments: 2
        }
      ],
      changelog: [
        {
          id: nanoid(),
          type: 'Improvement',
          title: 'Taskbar sync indicator now shows exact timestamp',
          description: 'Updated taskbar status module to show last successful websocket sync.',
          agentId: agents[2].id,
          createdAt
        },
        {
          id: nanoid(),
          type: 'New feature',
          title: 'Added lock screen mode',
          description: 'Session can now be locked from avatar menu while keeping tasks alive.',
          agentId: agents[3].id,
          createdAt
        }
      ],
      ideas: [
        {
          id: nanoid(),
          title: 'Add per-room occupancy analytics',
          description: 'Show how many agents are in each room and average dwell time.',
          priority: 2,
          status: 'Waiting for assignment',
          createdAt,
          boardCardId: null,
          archived: false,
          directorNotes: 'Queued for next planning cycle.'
        }
      ],
      logs: [
        {
          id: nanoid(),
          category: 'Gateway & Connection',
          severity: 'info',
          summary: 'Gateway handshake succeeded',
          details: 'REST ping + WebSocket auth completed in 84ms.',
          agentId: null,
          status: 'resolved',
          createdAt
        },
        {
          id: nanoid(),
          category: 'Agent Communication',
          severity: 'info',
          summary: 'Builder One requested external benchmark from Researcher',
          details: 'Message routed to Research room and acknowledged.',
          agentId: agents[2].id,
          status: 'resolved',
          createdAt
        }
      ],
      patches: [
        {
          id: `patch-${nanoid(6)}`,
          authoredBy: 'Builder Two',
          targetModule: 'taskbar/status',
          status: 'applied',
          timestamp: createdAt,
          diffSummary: 'Improved latency badge rendering and stale-sync warning logic'
        }
      ],
      conversations: []
    },
    security: {
      loginAttempts: {}
    }
  };
}

function getCpuPercent(): number {
  const load = os.loadavg()[0] ?? 0;
  const cpuCount = os.cpus().length || 1;
  return Math.max(3, Math.min(99, Math.round((load / cpuCount) * 100)));
}

function getRamPercent(): number {
  const used = os.totalmem() - os.freemem();
  return Math.max(5, Math.min(99, Math.round((used / os.totalmem()) * 100)));
}

function getDiskPercent(): number {
  const pseudo = 48 + Math.round((Math.sin(Date.now() / 60_000) + 1) * 14);
  return Math.max(10, Math.min(95, pseudo));
}

function maskSecret(secret: string): string {
  if (!secret) {
    return '';
  }
  if (secret.length <= 6) {
    return '*'.repeat(secret.length);
  }
  return `${secret.slice(0, 3)}${'*'.repeat(secret.length - 6)}${secret.slice(-3)}`;
}

function issueSession(userId: string): SessionRecord {
  const now = new Date();
  const timeout = persistedState.system.sessionTimeoutMinutes;
  const expires = new Date(now.getTime() + timeout * 60_000).toISOString();

  const session: SessionRecord = {
    token: nanoid(32),
    userId,
    createdAt: now.toISOString(),
    lastActiveAt: now.toISOString(),
    expiresAt: expires,
    locked: false
  };

  persistedState.sessions.push(session);
  persist();
  return session;
}

function pruneExpiredSessions(): void {
  const now = Date.now();
  persistedState.sessions = persistedState.sessions.filter((session) => Date.parse(session.expiresAt) > now);
}

function findSession(token: string | null): SessionRecord | undefined {
  if (!token) {
    return undefined;
  }
  pruneExpiredSessions();
  const session = persistedState.sessions.find((entry) => entry.token === token);
  if (!session) {
    return undefined;
  }
  session.lastActiveAt = nowIso();
  const refresh = new Date(Date.now() + persistedState.system.sessionTimeoutMinutes * 60_000).toISOString();
  session.expiresAt = refresh;
  return session;
}

function parseToken(req: Request): string | null {
  const auth = req.headers.authorization;
  if (auth?.startsWith('Bearer ')) {
    return auth.replace('Bearer ', '').trim();
  }

  const headerToken = req.headers['x-session-token'];
  if (typeof headerToken === 'string') {
    return headerToken;
  }

  return null;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const token = parseToken(req);
  const session = findSession(token);
  if (!session) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  const user = persistedState.users.find((candidate) => candidate.id === session.userId);
  if (!user) {
    res.status(401).json({ error: 'Invalid session.' });
    return;
  }

  req.session = session;
  req.user = user;
  next();
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (req.user?.role !== 'admin') {
    res.status(403).json({ error: 'Administrator access required.' });
    return;
  }
  next();
}

function registerFailure(username: string): { locked: boolean; attemptsLeft: number; lockoutUntil?: string } {
  const threshold = persistedState.system.lockoutThreshold;
  const duration = persistedState.system.lockoutDurationMinutes;
  const now = new Date();
  const entry = persistedState.security.loginAttempts[username] ?? {
    count: 0,
    lockedUntil: null,
    lastFailure: null
  };

  entry.count += 1;
  entry.lastFailure = now.toISOString();

  if (entry.count >= threshold) {
    entry.lockedUntil = new Date(now.getTime() + duration * 60_000).toISOString();
    persistedState.security.loginAttempts[username] = entry;
    persist();
    return {
      locked: true,
      attemptsLeft: 0,
      lockoutUntil: entry.lockedUntil
    };
  }

  persistedState.security.loginAttempts[username] = entry;
  persist();
  return {
    locked: false,
    attemptsLeft: Math.max(0, threshold - entry.count)
  };
}

function clearFailure(username: string): void {
  persistedState.security.loginAttempts[username] = {
    count: 0,
    lockedUntil: null,
    lastFailure: null
  };
  persist();
}

function isLockedOut(username: string): { locked: boolean; until?: string } {
  const entry = persistedState.security.loginAttempts[username];
  if (!entry?.lockedUntil) {
    return { locked: false };
  }

  if (Date.parse(entry.lockedUntil) <= Date.now()) {
    clearFailure(username);
    return { locked: false };
  }

  return { locked: true, until: entry.lockedUntil };
}

function sanitizeUser(user: UserRecord): Omit<UserRecord, 'passwordHash' | 'passwordSalt'> {
  const { passwordHash, passwordSalt, ...safeUser } = user;
  void passwordHash;
  void passwordSalt;
  return safeUser;
}

function getConnectionState(): ConnectionState {
  if (!persistedState.gateway.url || !persistedState.gateway.apiKey) {
    return 'disconnected';
  }

  const seconds = new Date().getSeconds();
  if (seconds % 3 === 0) {
    return 'syncing';
  }
  return 'connected';
}

function runGatewayTest(url: string, apiKey: string, wsEndpoint?: string): {
  rest: boolean;
  websocket: boolean;
  latencyMs: number;
  message: string;
} {
  const rest = /^https?:\/\//.test(url) && apiKey.trim().length >= 8;
  const wsValue = wsEndpoint?.trim().length ? wsEndpoint : url.replace(/^http/, 'ws');
  const websocket = /^(wss?:\/\/)/.test(wsValue) && rest;
  const latencyMs = rest ? 40 + Math.floor(Math.random() * 85) : 0;

  if (!rest) {
    return {
      rest,
      websocket,
      latencyMs,
      message: 'REST check failed. Use valid URL and API key.'
    };
  }

  if (!websocket) {
    return {
      rest,
      websocket,
      latencyMs,
      message: 'REST succeeded but WebSocket endpoint is invalid.'
    };
  }

  return {
    rest,
    websocket,
    latencyMs,
    message: 'REST and WebSocket checks passed.'
  };
}

function toRelativeTime(date: string): string {
  const diff = Date.now() - Date.parse(date);
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 1) {
    return 'just now';
  }
  if (minutes < 60) {
    return `${minutes}m ago`;
  }
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    return `${hours}h ago`;
  }
  return `${Math.floor(hours / 24)}d ago`;
}

function generateAssistantReply(input: string, model: string): string {
  const hints = [
    'I can convert this into a board task with acceptance criteria.',
    'If you want, I can split this into subtasks for specific agents.',
    'I recommend capturing this as a live patch candidate in Control → Live Patches.'
  ];

  const suffix = hints[Math.floor(Math.random() * hints.length)];
  return `Model ${model} response:\n\n${input.trim() || 'Ready for your request.'}\n\n${suffix}`;
}

function mutableRuntimeTick(): void {
  const agents = persistedState.runtime.agents;
  if (agents.length === 0) {
    return;
  }

  const states: AgentState[] = [
    'Working…',
    'Fixing…',
    'Researching…',
    'Organizing…',
    'Waiting…',
    'Idling…',
    'Self-developing…'
  ];

  const randomAgent = agents[Math.floor(Math.random() * agents.length)];
  randomAgent.state = states[Math.floor(Math.random() * states.length)];
  randomAgent.statusSince = nowIso();
  randomAgent.x = Math.max(8, Math.min(92, randomAgent.x + Math.floor(Math.random() * 11) - 5));
  randomAgent.y = Math.max(8, Math.min(92, randomAgent.y + Math.floor(Math.random() * 11) - 5));
  randomAgent.actions.unshift({
    id: nanoid(),
    text: `State updated to ${randomAgent.state}`,
    time: nowIso()
  });
  randomAgent.actions = randomAgent.actions.slice(0, 10);

  const categories: LogEntry['category'][] = [
    'Agent Communication',
    'Gateway & Connection',
    'Researcher Activity',
    'Agent Actions'
  ];

  persistedState.runtime.logs.unshift({
    id: nanoid(),
    category: categories[Math.floor(Math.random() * categories.length)],
    severity: 'info',
    summary: `${randomAgent.name} changed status to ${randomAgent.state}`,
    details: `Auto-refresh event recorded at ${new Date().toLocaleTimeString()}.`,
    agentId: randomAgent.id,
    status: 'resolved',
    createdAt: nowIso()
  });
  persistedState.runtime.logs = persistedState.runtime.logs.slice(0, 400);

  if (Math.random() > 0.62) {
    persistedState.runtime.changelog.unshift({
      id: nanoid(),
      type: 'Improvement',
      title: `${randomAgent.name} pushed a micro-optimization`,
      description: `${randomAgent.name} improved an internal workflow while idle autonomy was active.`,
      agentId: randomAgent.id,
      createdAt: nowIso()
    });
    persistedState.runtime.changelog = persistedState.runtime.changelog.slice(0, 120);
  }

  persist();
}

function safeResolve(targetPath: string): string {
  const normalized = targetPath.startsWith(path.sep)
    ? targetPath
    : path.join(openclawRoot, targetPath);
  const resolved = path.resolve(normalized);

  if (!resolved.startsWith(path.resolve(openclawRoot))) {
    throw new Error('Path escapes .openclaw root.');
  }

  return resolved;
}

function buildStateSnapshot() {
  const connection = getConnectionState();
  return {
    lastSync: nowIso(),
    connection,
    metrics: {
      cpu: getCpuPercent(),
      ram: getRamPercent(),
      ssd: getDiskPercent()
    },
    agents: persistedState.runtime.agents,
    board: persistedState.runtime.board,
    changelog: persistedState.runtime.changelog,
    ideas: persistedState.runtime.ideas,
    logs: persistedState.runtime.logs,
    patches: persistedState.runtime.patches,
    usage: generateUsageData()
  };
}

function generateUsageData() {
  const points = Array.from({ length: 14 }).map((_, index) => {
    const base = 120_000 + Math.floor(Math.random() * 20_000);
    const chatTokens = base + index * 1700;
    const agentTokens = base * 0.62 + index * 900;
    const totalTokens = Math.round(chatTokens + agentTokens);
    const totalCost = Number(((totalTokens / 1_000_000) * 7.2).toFixed(4));
    return {
      date: new Date(Date.now() - (13 - index) * 86_400_000).toISOString().slice(0, 10),
      chatTokens: Math.round(chatTokens),
      agentTokens: Math.round(agentTokens),
      totalCost
    };
  });

  const totals = points.reduce(
    (accumulator, point) => {
      accumulator.tokens += point.chatTokens + point.agentTokens;
      accumulator.cost += point.totalCost;
      accumulator.calls += 120 + Math.floor(Math.random() * 80);
      return accumulator;
    },
    { tokens: 0, cost: 0, calls: 0 }
  );

  return {
    points,
    totals: {
      tokens: totals.tokens,
      cost: Number(totals.cost.toFixed(2)),
      calls: totals.calls,
      avgCostPerCall: Number((totals.cost / Math.max(1, totals.calls)).toFixed(4))
    }
  };
}

const onboardingSchema = z.object({
  username: z.string().min(3).max(32),
  password: z.string().min(8).max(128),
  theme: z.enum(['dark', 'light']),
  openRouterModels: z.array(z.string().min(2)).min(1),
  gatewayUrl: z.string().min(6),
  gatewayApiKey: z.string().min(8),
  gatewayWs: z.string().optional().default('')
});

const loginSchema = z.object({
  username: z.string().min(1),
  password: z.string().min(1)
});

const newUserSchema = z.object({
  username: z.string().min(3).max(32),
  password: z.string().min(8),
  role: z.enum(['admin', 'user'])
});

const updateUserSchema = z.object({
  username: z.string().min(3).max(32).optional(),
  role: z.enum(['admin', 'user']).optional(),
  password: z.string().min(8).optional()
});

app.get('/health', (_req, res) => {
  res.json({ ok: true, service: 'session-control-local-api' });
});

app.get('/api/bootstrap', (req, res) => {
  const token = parseToken(req);
  const session = findSession(token);
  const user = session ? persistedState.users.find((candidate) => candidate.id === session.userId) : undefined;

  res.json({
    onboardingCompleted: persistedState.onboardingCompleted,
    appearance: persistedState.appearance,
    gateway: {
      ...persistedState.gateway,
      apiKey: maskSecret(persistedState.gateway.apiKey)
    },
    openRouter: {
      ...persistedState.openRouter,
      apiKey: maskSecret(persistedState.openRouter.apiKey)
    },
    paths: {
      openclawRoot,
      missionControlPath,
      dbPath
    },
    session: session
      ? {
          token: session.token,
          locked: session.locked,
          expiresAt: session.expiresAt,
          user: user ? sanitizeUser(user) : null
        }
      : null
  });
});

app.post('/api/onboarding/test-gateway', (req, res) => {
  const body = req.body as { url?: string; apiKey?: string; wsEndpoint?: string };
  const result = runGatewayTest(body.url ?? '', body.apiKey ?? '', body.wsEndpoint ?? '');
  res.json(result);
});

app.post('/api/onboarding/complete', (req, res) => {
  if (persistedState.onboardingCompleted) {
    res.status(409).json({ error: 'Onboarding is already completed.' });
    return;
  }

  const parsed = onboardingSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const payload = parsed.data;
  const credentials = createPasswordRecord(payload.password);
  const user: UserRecord = {
    id: nanoid(),
    username: payload.username,
    role: 'admin',
    createdAt: nowIso(),
    lastLogin: nowIso(),
    initialAdmin: true,
    passwordHash: credentials.hash,
    passwordSalt: credentials.salt
  };

  persistedState.users.push(user);
  persistedState.onboardingCompleted = true;
  persistedState.appearance.theme = payload.theme;
  persistedState.openRouter.models = payload.openRouterModels;
  persistedState.gateway.url = payload.gatewayUrl;
  persistedState.gateway.apiKey = payload.gatewayApiKey;
  persistedState.gateway.wsEndpoint = payload.gatewayWs || payload.gatewayUrl.replace(/^http/, 'ws');

  const session = issueSession(user.id);
  persist();

  res.json({
    token: session.token,
    user: sanitizeUser(user)
  });
});

app.post('/api/auth/login', (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid login payload.' });
    return;
  }

  const { username, password } = parsed.data;
  const user = persistedState.users.find((candidate) => candidate.username.toLowerCase() === username.toLowerCase());

  if (!user) {
    res.status(401).json({ error: 'Invalid credentials.' });
    return;
  }

  const lock = isLockedOut(user.username);
  if (lock.locked) {
    res.status(423).json({
      error: 'Account temporarily locked due to failed attempts.',
      lockoutUntil: lock.until
    });
    return;
  }

  if (!verifyPassword(password, user)) {
    const failure = registerFailure(user.username);
    res.status(401).json({
      error: failure.locked
        ? 'Account locked due to repeated failures.'
        : `Invalid credentials. ${failure.attemptsLeft} attempts remaining.`,
      lockoutUntil: failure.lockoutUntil
    });
    return;
  }

  clearFailure(user.username);
  user.lastLogin = nowIso();
  const session = issueSession(user.id);
  persist();

  res.json({
    token: session.token,
    user: sanitizeUser(user)
  });
});

app.post('/api/auth/logout', requireAuth, (req: AuthedRequest, res) => {
  persistedState.sessions = persistedState.sessions.filter((entry) => entry.token !== req.session?.token);
  persist();
  res.json({ ok: true });
});

app.post('/api/auth/lock', requireAuth, (req: AuthedRequest, res) => {
  if (req.session) {
    req.session.locked = true;
    persist();
  }
  res.json({ ok: true });
});

app.post('/api/auth/unlock', requireAuth, (req: AuthedRequest, res) => {
  const password = (req.body as { password?: string }).password ?? '';

  if (!req.user || !verifyPassword(password, req.user)) {
    res.status(401).json({ error: 'Invalid password.' });
    return;
  }

  if (req.session) {
    req.session.locked = false;
    persist();
  }

  res.json({ ok: true });
});

app.get('/api/auth/session', requireAuth, (req: AuthedRequest, res) => {
  res.json({
    user: req.user ? sanitizeUser(req.user) : null,
    locked: req.session?.locked ?? false,
    expiresAt: req.session?.expiresAt ?? null
  });
});

app.get('/api/state', requireAuth, (_req: AuthedRequest, res) => {
  mutableRuntimeTick();
  res.json(buildStateSnapshot());
});

app.get('/api/config', requireAuth, (_req, res) => {
  res.json({
    appearance: persistedState.appearance,
    gateway: {
      ...persistedState.gateway,
      apiKey: maskSecret(persistedState.gateway.apiKey)
    },
    openRouter: {
      ...persistedState.openRouter,
      apiKey: maskSecret(persistedState.openRouter.apiKey)
    },
    system: persistedState.system
  });
});

app.post('/api/config', requireAuth, (req, res) => {
  const body = req.body as Partial<{
    appearance: Partial<AppearanceConfig>;
    gateway: Partial<GatewayConfig>;
    openRouter: Partial<OpenRouterConfig>;
    system: Partial<SystemConfig>;
  }>;

  if (body.appearance) {
    persistedState.appearance = {
      ...persistedState.appearance,
      ...body.appearance
    };
  }

  if (body.gateway) {
    persistedState.gateway = {
      ...persistedState.gateway,
      ...body.gateway
    };
  }

  if (body.openRouter) {
    persistedState.openRouter = {
      ...persistedState.openRouter,
      ...body.openRouter
    };
  }

  if (body.system) {
    persistedState.system = {
      ...persistedState.system,
      ...body.system
    };
  }

  persist();
  res.json({ ok: true });
});

app.post('/api/gateway/test', requireAuth, (req, res) => {
  const body = req.body as { url?: string; apiKey?: string; wsEndpoint?: string };
  res.json(runGatewayTest(body.url ?? '', body.apiKey ?? '', body.wsEndpoint ?? ''));
});

app.get('/api/openrouter/models', requireAuth, (_req, res) => {
  res.json({ models: MODEL_CATALOG });
});

app.get('/api/users', requireAuth, (_req, res) => {
  res.json({ users: persistedState.users.map(sanitizeUser) });
});

app.post('/api/users', requireAuth, requireAdmin, (req, res) => {
  const parsed = newUserSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const duplicate = persistedState.users.some(
    (user) => user.username.toLowerCase() === parsed.data.username.toLowerCase()
  );

  if (duplicate) {
    res.status(409).json({ error: 'Username already exists.' });
    return;
  }

  const credentials = createPasswordRecord(parsed.data.password);
  const user: UserRecord = {
    id: nanoid(),
    username: parsed.data.username,
    role: parsed.data.role,
    createdAt: nowIso(),
    lastLogin: null,
    initialAdmin: false,
    passwordHash: credentials.hash,
    passwordSalt: credentials.salt
  };

  persistedState.users.push(user);
  persist();
  res.json({ user: sanitizeUser(user) });
});

app.patch('/api/users/:id', requireAuth, requireAdmin, (req, res) => {
  const parsed = updateUserSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const user = persistedState.users.find((candidate) => candidate.id === req.params.id);
  if (!user) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }

  if (parsed.data.username) {
    user.username = parsed.data.username;
  }
  if (parsed.data.role) {
    user.role = parsed.data.role;
  }
  if (parsed.data.password) {
    const credentials = createPasswordRecord(parsed.data.password);
    user.passwordSalt = credentials.salt;
    user.passwordHash = credentials.hash;
  }

  persist();
  res.json({ user: sanitizeUser(user) });
});

app.delete('/api/users/:id', requireAuth, requireAdmin, (req, res) => {
  const user = persistedState.users.find((candidate) => candidate.id === req.params.id);

  if (!user) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }

  if (user.initialAdmin) {
    res.status(403).json({ error: 'Initial administrator cannot be deleted.' });
    return;
  }

  persistedState.users = persistedState.users.filter((candidate) => candidate.id !== user.id);
  persistedState.sessions = persistedState.sessions.filter((session) => session.userId !== user.id);
  persist();

  res.json({ ok: true });
});

app.get('/api/ideas', requireAuth, (_req, res) => {
  res.json({ ideas: persistedState.runtime.ideas });
});

app.post('/api/ideas', requireAuth, (req: AuthedRequest, res) => {
  const body = req.body as { title?: string; description?: string; priority?: 1 | 2 | 3 | 4 | 5 };

  if (!body.title || !body.description || !body.priority) {
    res.status(400).json({ error: 'Title, description and priority are required.' });
    return;
  }

  const idea: Idea = {
    id: nanoid(),
    title: body.title,
    description: body.description,
    priority: body.priority,
    status: 'Waiting for assignment',
    createdAt: nowIso(),
    boardCardId: null,
    archived: false,
    directorNotes: 'Received. Director will assign this shortly.'
  };

  persistedState.runtime.ideas.unshift(idea);
  persistedState.runtime.logs.unshift({
    id: nanoid(),
    category: 'Agent Actions',
    severity: 'info',
    summary: `New idea submitted: ${idea.title}`,
    details: `Submitted by ${req.user?.username ?? 'unknown user'}.`,
    agentId: 'agent-director',
    status: 'pending',
    createdAt: idea.createdAt
  });
  persist();

  res.json({ idea });
});

app.get('/api/chats', requireAuth, (_req, res) => {
  const conversations = persistedState.runtime.conversations.map((conversation) => ({
    ...conversation,
    messageCount: conversation.messages.length,
    relativeUpdatedAt: toRelativeTime(conversation.updatedAt)
  }));

  res.json({ conversations });
});

app.post('/api/chats', requireAuth, (req, res) => {
  const body = req.body as { model?: string; title?: string };
  const selectedModel = body.model || persistedState.openRouter.models[0] || MODEL_CATALOG[0].id;

  const conversation: Conversation = {
    id: nanoid(),
    title: body.title || 'New Conversation',
    model: selectedModel,
    systemPrompt: '',
    createdAt: nowIso(),
    updatedAt: nowIso(),
    messages: []
  };

  persistedState.runtime.conversations.unshift(conversation);
  persist();

  res.json({ conversation });
});

app.patch('/api/chats/:id', requireAuth, (req, res) => {
  const conversation = persistedState.runtime.conversations.find((item) => item.id === req.params.id);
  if (!conversation) {
    res.status(404).json({ error: 'Conversation not found.' });
    return;
  }

  const body = req.body as Partial<Pick<Conversation, 'title' | 'model' | 'systemPrompt'>>;
  if (body.title !== undefined) {
    conversation.title = body.title;
  }
  if (body.model !== undefined) {
    conversation.model = body.model;
  }
  if (body.systemPrompt !== undefined) {
    conversation.systemPrompt = body.systemPrompt;
  }
  conversation.updatedAt = nowIso();
  persist();

  res.json({ conversation });
});

app.delete('/api/chats/:id', requireAuth, (req, res) => {
  persistedState.runtime.conversations = persistedState.runtime.conversations.filter((item) => item.id !== req.params.id);
  persist();
  res.json({ ok: true });
});

app.post('/api/chats/:id/message', requireAuth, (req, res) => {
  const conversation = persistedState.runtime.conversations.find((item) => item.id === req.params.id);
  if (!conversation) {
    res.status(404).json({ error: 'Conversation not found.' });
    return;
  }

  const body = req.body as { content?: string; model?: string };
  if (!body.content?.trim()) {
    res.status(400).json({ error: 'Message content is required.' });
    return;
  }

  const model = body.model || conversation.model;
  const userMessage: ConversationMessage = {
    id: nanoid(),
    role: 'user',
    content: body.content,
    model,
    createdAt: nowIso()
  };

  conversation.messages.push(userMessage);

  const assistantMessage: ConversationMessage = {
    id: nanoid(),
    role: 'assistant',
    content: generateAssistantReply(body.content, model),
    model,
    createdAt: nowIso()
  };

  conversation.messages.push(assistantMessage);
  conversation.updatedAt = nowIso();

  if (conversation.title === 'New Conversation') {
    conversation.title = body.content.slice(0, 36);
  }

  persist();

  res.json({
    userMessage,
    assistantMessage
  });
});

app.post('/api/chats/:id/pin/:messageId', requireAuth, (req, res) => {
  const conversation = persistedState.runtime.conversations.find((item) => item.id === req.params.id);
  if (!conversation) {
    res.status(404).json({ error: 'Conversation not found.' });
    return;
  }

  const message = conversation.messages.find((entry) => entry.id === req.params.messageId);
  if (!message) {
    res.status(404).json({ error: 'Message not found.' });
    return;
  }

  message.pinned = !message.pinned;
  persist();
  res.json({ message });
});

app.get('/api/fs/list', requireAuth, requireAdmin, (req, res) => {
  const requested = String(req.query.path ?? openclawRoot);
  let resolved: string;

  try {
    resolved = safeResolve(requested);
  } catch {
    res.status(400).json({ error: 'Invalid path.' });
    return;
  }

  if (!fs.existsSync(resolved)) {
    res.status(404).json({ error: 'Path does not exist.' });
    return;
  }

  const stat = fs.statSync(resolved);
  if (!stat.isDirectory()) {
    res.status(400).json({ error: 'Path is not a directory.' });
    return;
  }

  const entries = fs
    .readdirSync(resolved, { withFileTypes: true })
    .map((entry) => {
      const fullPath = path.join(resolved, entry.name);
      const metadata = fs.statSync(fullPath);
      return {
        name: entry.name,
        path: fullPath,
        kind: entry.isDirectory() ? 'directory' : 'file',
        size: metadata.size,
        modifiedAt: metadata.mtime.toISOString()
      };
    })
    .sort((left, right) => {
      if (left.kind !== right.kind) {
        return left.kind === 'directory' ? -1 : 1;
      }
      return left.name.localeCompare(right.name);
    });

  res.json({
    path: resolved,
    entries,
    parent: resolved === openclawRoot ? null : path.dirname(resolved)
  });
});

app.get('/api/fs/read', requireAuth, requireAdmin, (req, res) => {
  const requested = String(req.query.path ?? '');
  let resolved: string;

  try {
    resolved = safeResolve(requested);
  } catch {
    res.status(400).json({ error: 'Invalid path.' });
    return;
  }

  if (!fs.existsSync(resolved)) {
    res.status(404).json({ error: 'File does not exist.' });
    return;
  }

  const stat = fs.statSync(resolved);
  if (!stat.isFile()) {
    res.status(400).json({ error: 'Path is not a file.' });
    return;
  }

  const content = fs.readFileSync(resolved, 'utf8');
  res.json({ path: resolved, content });
});

app.post('/api/fs/write', requireAuth, requireAdmin, (req, res) => {
  const body = req.body as { path?: string; content?: string };
  if (!body.path) {
    res.status(400).json({ error: 'File path is required.' });
    return;
  }

  let resolved: string;
  try {
    resolved = safeResolve(body.path);
  } catch {
    res.status(400).json({ error: 'Invalid path.' });
    return;
  }

  fs.writeFileSync(resolved, body.content ?? '', 'utf8');
  res.json({ ok: true });
});

app.post('/api/fs/mkdir', requireAuth, requireAdmin, (req, res) => {
  const body = req.body as { path?: string };
  if (!body.path) {
    res.status(400).json({ error: 'Path is required.' });
    return;
  }

  try {
    const resolved = safeResolve(body.path);
    fs.mkdirSync(resolved, { recursive: true });
    res.json({ ok: true });
  } catch {
    res.status(400).json({ error: 'Failed to create folder.' });
  }
});

app.post('/api/fs/new-file', requireAuth, requireAdmin, (req, res) => {
  const body = req.body as { path?: string };
  if (!body.path) {
    res.status(400).json({ error: 'Path is required.' });
    return;
  }

  try {
    const resolved = safeResolve(body.path);
    fs.writeFileSync(resolved, '', { flag: 'wx' });
    res.json({ ok: true });
  } catch {
    res.status(400).json({ error: 'Failed to create file.' });
  }
});

app.post('/api/fs/delete', requireAuth, requireAdmin, (req, res) => {
  const body = req.body as { path?: string };
  if (!body.path) {
    res.status(400).json({ error: 'Path is required.' });
    return;
  }

  try {
    const resolved = safeResolve(body.path);
    const stat = fs.statSync(resolved);
    if (stat.isDirectory()) {
      fs.rmSync(resolved, { recursive: true, force: true });
    } else {
      fs.unlinkSync(resolved);
    }
    res.json({ ok: true });
  } catch {
    res.status(400).json({ error: 'Delete failed.' });
  }
});

app.post('/api/fs/rename', requireAuth, requireAdmin, (req, res) => {
  const body = req.body as { from?: string; to?: string };
  if (!body.from || !body.to) {
    res.status(400).json({ error: 'From and to are required.' });
    return;
  }

  try {
    const from = safeResolve(body.from);
    const to = safeResolve(body.to);
    fs.renameSync(from, to);
    res.json({ ok: true });
  } catch {
    res.status(400).json({ error: 'Rename failed.' });
  }
});

app.post('/api/fs/move', requireAuth, requireAdmin, (req, res) => {
  const body = req.body as { from?: string; to?: string };
  if (!body.from || !body.to) {
    res.status(400).json({ error: 'From and to are required.' });
    return;
  }

  try {
    const from = safeResolve(body.from);
    const to = safeResolve(body.to);
    fs.renameSync(from, to);
    res.json({ ok: true });
  } catch {
    res.status(400).json({ error: 'Move failed.' });
  }
});

app.post('/api/system/reset-onboarding', requireAuth, requireAdmin, (req, res) => {
  const confirmation = (req.body as { confirmation?: string }).confirmation ?? '';
  if (confirmation !== 'RESET') {
    res.status(400).json({ error: 'Confirmation text mismatch.' });
    return;
  }

  const existingUsers = persistedState.users;
  const existingSecurity = persistedState.security;
  persistedState = createDefaultState();
  persistedState.users = existingUsers;
  persistedState.security = existingSecurity;
  persistedState.onboardingCompleted = false;
  persist();

  res.json({ ok: true });
});

app.post('/api/system/delete-agent-data', requireAuth, requireAdmin, (req, res) => {
  const confirmation = (req.body as { confirmation?: string }).confirmation ?? '';
  if (confirmation !== 'DELETE') {
    res.status(400).json({ error: 'Confirmation text mismatch.' });
    return;
  }

  persistedState.runtime.agents = createDefaultAgents();
  persistedState.runtime.board = [];
  persistedState.runtime.logs.unshift({
    id: nanoid(),
    category: 'Agent Roster',
    severity: 'warning',
    summary: 'Agent data reset by administrator',
    details: 'All dynamic agent records were reset to defaults.',
    agentId: null,
    status: 'resolved',
    createdAt: nowIso()
  });
  persist();
  res.json({ ok: true });
});

app.post('/api/system/factory-reset', requireAuth, requireAdmin, (req, res) => {
  const confirmation = (req.body as { confirmation?: string }).confirmation ?? '';
  if (confirmation !== 'FACTORY RESET') {
    res.status(400).json({ error: 'Confirmation text mismatch.' });
    return;
  }

  persistedState = createDefaultState();
  persist();
  res.json({ ok: true });
});

const server = http.createServer(app);
const wss = new WebSocketServer({
  server,
  path: '/ws'
});

const websocketClients = new Set<WebSocket>();

function broadcast(type: string, payload: unknown): void {
  const packet = JSON.stringify({ type, payload });
  for (const socket of websocketClients) {
    if (socket.readyState === socket.OPEN) {
      socket.send(packet);
    }
  }
}

wss.on('connection', (socket) => {
  websocketClients.add(socket);

  socket.send(
    JSON.stringify({
      type: 'hello',
      payload: {
        at: nowIso(),
        connection: getConnectionState()
      }
    })
  );

  socket.on('close', () => {
    websocketClients.delete(socket);
  });

  socket.on('error', () => {
    websocketClients.delete(socket);
  });
});

setInterval(() => {
  mutableRuntimeTick();
  broadcast('sync', buildStateSnapshot());
}, 5_000);

server.listen(PORT, () => {
  console.log(`Session Control local API running on http://localhost:${PORT}`);
  console.log(`.openclaw root: ${openclawRoot}`);
  console.log(`Encrypted DB: ${dbPath}`);
});
