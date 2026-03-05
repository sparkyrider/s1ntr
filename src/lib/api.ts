import type {
  AppearanceConfig,
  BootstrapPayload,
  Conversation,
  FileListResponse,
  GatewayConfig,
  LoginResponse,
  ModelInfo,
  OpenRouterConfig,
  StateSnapshot,
  SystemConfig,
  User,
} from '../types';

const DEFAULT_HEADERS: HeadersInit = {
  'Content-Type': 'application/json',
};

async function request<T>(
  input: RequestInfo | URL,
  init: RequestInit = {},
  token?: string | null
): Promise<T> {
  const headers = new Headers(init.headers || DEFAULT_HEADERS);
  if (!headers.has('Content-Type') && init.body) {
    headers.set('Content-Type', 'application/json');
  }

  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const response = await fetch(input, {
    ...init,
    headers,
  });

  if (!response.ok) {
    let reason = response.statusText;
    try {
      const body = (await response.json()) as { error?: string };
      reason = body.error || reason;
    } catch {
      // ignore parsing failure for non-json errors
    }
    throw new Error(reason || 'Request failed');
  }

  return response.json() as Promise<T>;
}

export const api = {
  bootstrap: () => request<BootstrapPayload>('/api/bootstrap', { method: 'GET' }, sessionStorage.getItem('sessionToken')),
  login: (username: string, password: string) =>
    request<LoginResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),
  logout: (token: string) => request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }, token),
  lock: (token: string) => request<{ ok: boolean }>('/api/auth/lock', { method: 'POST' }, token),
  unlock: (token: string, password: string) =>
    request<{ ok: boolean }>(
      '/api/auth/unlock',
      {
        method: 'POST',
        body: JSON.stringify({ password }),
      },
      token
    ),
  completeOnboarding: (payload: {
    username: string;
    password: string;
    theme: 'dark' | 'light';
    openRouterModels: string[];
    gatewayUrl: string;
    gatewayApiKey: string;
    gatewayWs: string;
  }) =>
    request<LoginResponse>('/api/onboarding/complete', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  testGatewayPreAuth: (url: string, apiKey: string, wsEndpoint: string) =>
    request<{ rest: boolean; websocket: boolean; latencyMs: number; message: string }>('/api/onboarding/test-gateway', {
      method: 'POST',
      body: JSON.stringify({ url, apiKey, wsEndpoint }),
    }),
  testGateway: (token: string, config: Pick<GatewayConfig, 'url' | 'apiKey' | 'wsEndpoint'>) =>
    request<{ rest: boolean; websocket: boolean; latencyMs: number; message: string }>(
      '/api/gateway/test',
      {
        method: 'POST',
        body: JSON.stringify(config),
      },
      token
    ),
  state: (token: string) => request<StateSnapshot>('/api/state', { method: 'GET' }, token),
  config: {
    get: (token: string) =>
      request<{
        appearance: AppearanceConfig;
        gateway: GatewayConfig;
        openRouter: OpenRouterConfig;
        system: SystemConfig;
      }>('/api/config', { method: 'GET' }, token),
    update: (token: string, body: Record<string, unknown>) =>
      request<{ ok: boolean }>(
        '/api/config',
        {
          method: 'POST',
          body: JSON.stringify(body),
        },
        token
      ),
  },
  users: {
    list: (token: string) => request<{ users: User[] }>('/api/users', { method: 'GET' }, token),
    create: (token: string, payload: { username: string; password: string; role: 'admin' | 'user' }) =>
      request<{ user: User }>(
        '/api/users',
        {
          method: 'POST',
          body: JSON.stringify(payload),
        },
        token
      ),
    update: (token: string, id: string, payload: { username?: string; role?: 'admin' | 'user'; password?: string }) =>
      request<{ user: User }>(
        `/api/users/${id}`,
        {
          method: 'PATCH',
          body: JSON.stringify(payload),
        },
        token
      ),
    delete: (token: string, id: string) => request<{ ok: boolean }>(`/api/users/${id}`, { method: 'DELETE' }, token),
  },
  ideas: {
    list: (token: string) => request<{ ideas: StateSnapshot['ideas'] }>('/api/ideas', { method: 'GET' }, token),
    create: (token: string, payload: { title: string; description: string; priority: 1 | 2 | 3 | 4 | 5 }) =>
      request<{ idea: StateSnapshot['ideas'][number] }>(
        '/api/ideas',
        {
          method: 'POST',
          body: JSON.stringify(payload),
        },
        token
      ),
  },
  chats: {
    list: (token: string) => request<{ conversations: Conversation[] }>('/api/chats', { method: 'GET' }, token),
    create: (token: string, payload: { model?: string; title?: string }) =>
      request<{ conversation: Conversation }>(
        '/api/chats',
        {
          method: 'POST',
          body: JSON.stringify(payload),
        },
        token
      ),
    update: (token: string, id: string, payload: Partial<Pick<Conversation, 'title' | 'model' | 'systemPrompt'>>) =>
      request<{ conversation: Conversation }>(
        `/api/chats/${id}`,
        {
          method: 'PATCH',
          body: JSON.stringify(payload),
        },
        token
      ),
    remove: (token: string, id: string) => request<{ ok: boolean }>(`/api/chats/${id}`, { method: 'DELETE' }, token),
    sendMessage: (token: string, id: string, payload: { content: string; model?: string }) =>
      request<{
        userMessage: Conversation['messages'][number];
        assistantMessage: Conversation['messages'][number];
      }>(
        `/api/chats/${id}/message`,
        {
          method: 'POST',
          body: JSON.stringify(payload),
        },
        token
      ),
    pin: (token: string, id: string, messageId: string) =>
      request<{ message: Conversation['messages'][number] }>(
        `/api/chats/${id}/pin/${messageId}`,
        {
          method: 'POST',
        },
        token
      ),
  },
  models: {
    list: (token: string) => request<{ models: ModelInfo[] }>('/api/openrouter/models', { method: 'GET' }, token),
  },
  fs: {
    list: (token: string, filePath: string) =>
      request<FileListResponse>(`/api/fs/list?path=${encodeURIComponent(filePath)}`, { method: 'GET' }, token),
    read: (token: string, filePath: string) =>
      request<{ path: string; content: string }>(`/api/fs/read?path=${encodeURIComponent(filePath)}`, { method: 'GET' }, token),
    write: (token: string, payload: { path: string; content: string }) =>
      request<{ ok: boolean }>(
        '/api/fs/write',
        {
          method: 'POST',
          body: JSON.stringify(payload),
        },
        token
      ),
    mkdir: (token: string, filePath: string) =>
      request<{ ok: boolean }>(
        '/api/fs/mkdir',
        {
          method: 'POST',
          body: JSON.stringify({ path: filePath }),
        },
        token
      ),
    newFile: (token: string, filePath: string) =>
      request<{ ok: boolean }>(
        '/api/fs/new-file',
        {
          method: 'POST',
          body: JSON.stringify({ path: filePath }),
        },
        token
      ),
    remove: (token: string, filePath: string) =>
      request<{ ok: boolean }>(
        '/api/fs/delete',
        {
          method: 'POST',
          body: JSON.stringify({ path: filePath }),
        },
        token
      ),
    rename: (token: string, from: string, to: string) =>
      request<{ ok: boolean }>(
        '/api/fs/rename',
        {
          method: 'POST',
          body: JSON.stringify({ from, to }),
        },
        token
      ),
    move: (token: string, from: string, to: string) =>
      request<{ ok: boolean }>(
        '/api/fs/move',
        {
          method: 'POST',
          body: JSON.stringify({ from, to }),
        },
        token
      ),
  },
  system: {
    resetOnboarding: (token: string, confirmation: string) =>
      request<{ ok: boolean }>(
        '/api/system/reset-onboarding',
        {
          method: 'POST',
          body: JSON.stringify({ confirmation }),
        },
        token
      ),
    deleteAgentData: (token: string, confirmation: string) =>
      request<{ ok: boolean }>(
        '/api/system/delete-agent-data',
        {
          method: 'POST',
          body: JSON.stringify({ confirmation }),
        },
        token
      ),
    factoryReset: (token: string, confirmation: string) =>
      request<{ ok: boolean }>(
        '/api/system/factory-reset',
        {
          method: 'POST',
          body: JSON.stringify({ confirmation }),
        },
        token
      ),
  },
};
