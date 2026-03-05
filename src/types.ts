export type ThemeMode = 'dark' | 'light';
export type UserRole = 'admin' | 'user';

export interface User {
  id: string;
  username: string;
  role: UserRole;
  createdAt: string;
  lastLogin: string | null;
  initialAdmin: boolean;
}

export interface SessionPayload {
  token: string;
  locked: boolean;
  expiresAt: string;
  user: User | null;
}

export interface AppearanceConfig {
  theme: ThemeMode;
  accentColor: string;
  transparency: number;
  animations: 'full' | 'reduced' | 'off';
  density: 'compact' | 'normal' | 'spacious';
}

export interface GatewayConfig {
  url: string;
  apiKey: string;
  wsEndpoint: string;
  healthCheckSeconds: number;
  outageBehavior: 'queue' | 'discard';
}

export interface OpenRouterConfig {
  apiKey: string;
  models: string[];
}

export interface SystemConfig {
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

export interface BootstrapPayload {
  onboardingCompleted: boolean;
  appearance: AppearanceConfig;
  gateway: GatewayConfig;
  openRouter: OpenRouterConfig;
  paths: {
    openclawRoot: string;
    missionControlPath: string;
    dbPath: string;
  };
  session: SessionPayload | null;
}

export type AgentState =
  | 'Working…'
  | 'Fixing…'
  | 'Researching…'
  | 'Organizing…'
  | 'Waiting…'
  | 'Idling…'
  | 'Self-developing…';

export interface Agent {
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

export interface BoardCard {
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

export interface ChangelogEntry {
  id: string;
  type: 'Fix' | 'New feature' | 'Improvement' | 'New tool' | 'Roster change' | 'Live patch' | 'Problem';
  title: string;
  description: string;
  agentId: string;
  createdAt: string;
}

export interface Idea {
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

export interface Patch {
  id: string;
  authoredBy: string;
  targetModule: string;
  status: 'pending' | 'staging' | 'applied' | 'rolled back';
  timestamp: string;
  diffSummary: string;
}

export interface LogEntry {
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

export interface UsagePoint {
  date: string;
  chatTokens: number;
  agentTokens: number;
  totalCost: number;
}

export interface UsageSummary {
  tokens: number;
  cost: number;
  calls: number;
  avgCostPerCall: number;
}

export interface UsageData {
  points: UsagePoint[];
  totals: UsageSummary;
}

export interface StateSnapshot {
  lastSync: string;
  connection: 'connected' | 'syncing' | 'disconnected';
  metrics: {
    cpu: number;
    ram: number;
    ssd: number;
  };
  agents: Agent[];
  board: BoardCard[];
  changelog: ChangelogEntry[];
  ideas: Idea[];
  logs: LogEntry[];
  patches: Patch[];
  usage: UsageData;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  createdAt: string;
  model?: string;
  pinned?: boolean;
}

export interface Conversation {
  id: string;
  title: string;
  model: string;
  systemPrompt: string;
  createdAt: string;
  updatedAt: string;
  relativeUpdatedAt?: string;
  messages: ChatMessage[];
  messageCount?: number;
}

export interface ModelInfo {
  id: string;
  provider: string;
  contextWindow: number;
  inputCost: number;
  outputCost: number;
}

export interface FileEntry {
  name: string;
  path: string;
  kind: 'directory' | 'file';
  size: number;
  modifiedAt: string;
}

export interface FileListResponse {
  path: string;
  parent: string | null;
  entries: FileEntry[];
}

export interface LoginResponse {
  token: string;
  user: User;
}
