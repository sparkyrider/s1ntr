import { useEffect, useState } from 'react';

import { Desktop } from './components/Desktop';
import { LockScreen } from './components/LockScreen';
import { LoginScreen } from './components/LoginScreen';
import { Onboarding } from './components/Onboarding';
import { useRealtimeState } from './hooks/useRealtimeState';
import { api } from './lib/api';
import type {
  AppearanceConfig,
  BootstrapPayload,
  GatewayConfig,
  OpenRouterConfig,
  SystemConfig,
  ThemeMode,
  User,
} from './types';

const DEFAULT_APPEARANCE: AppearanceConfig = {
  theme: 'dark',
  accentColor: '#6366f1',
  transparency: 12,
  animations: 'full',
  density: 'normal',
};

const DEFAULT_GATEWAY: GatewayConfig = {
  url: 'http://localhost:3000',
  apiKey: '',
  wsEndpoint: '',
  healthCheckSeconds: 5,
  outageBehavior: 'queue',
};

const DEFAULT_OPENROUTER: OpenRouterConfig = {
  apiKey: '',
  models: ['openai/gpt-4.1'],
};

const DEFAULT_SYSTEM: SystemConfig = {
  rateLimitThreshold: 120,
  sessionTimeoutMinutes: 120,
  lockoutThreshold: 5,
  lockoutDurationMinutes: 15,
  escalationTimeoutMinutes: 20,
  autonomousMode: true,
  maxCpuPercent: 85,
  maxMemoryMb: 4096,
  maxTotalAgents: 64,
  allowedModels: [],
  autoBackups: true,
  backupIntervalMinutes: 30,
};

type AppPhase = 'loading' | 'onboarding' | 'login' | 'desktop';

function applyTheme(theme: ThemeMode) {
  document.documentElement.setAttribute('data-theme', theme);
}

function App() {
  const [phase, setPhase] = useState<AppPhase>('loading');
  const [token, setToken] = useState<string | null>(() => sessionStorage.getItem('sessionToken'));
  const [user, setUser] = useState<User | null>(null);
  const [locked, setLocked] = useState(false);
  const [bootData, setBootData] = useState<BootstrapPayload | null>(null);

  const [appearance, setAppearance] = useState<AppearanceConfig>(DEFAULT_APPEARANCE);
  const [gateway, setGateway] = useState<GatewayConfig>(DEFAULT_GATEWAY);
  const [openRouter, setOpenRouter] = useState<OpenRouterConfig>(DEFAULT_OPENROUTER);
  const [system, setSystem] = useState<SystemConfig>(DEFAULT_SYSTEM);

  const [startupError, setStartupError] = useState('');

  const realtime = useRealtimeState(token);

  const loadConfig = async (sessionToken: string) => {
    const config = await api.config.get(sessionToken);
    setAppearance(config.appearance);
    setGateway(config.gateway);
    setOpenRouter(config.openRouter);
    if (config.system) {
      setSystem(config.system as SystemConfig);
    }
  };

  useEffect(() => {
    applyTheme('dark');
  }, []);

  useEffect(() => {
    applyTheme(appearance.theme);
  }, [appearance.theme]);

  useEffect(() => {
    const bootstrap = async () => {
      try {
        const payload = await api.bootstrap();
        setBootData(payload);
        setAppearance(payload.appearance);
        setGateway(payload.gateway);
        setOpenRouter(payload.openRouter);

        if (!payload.onboardingCompleted) {
          setPhase('onboarding');
          return;
        }

        if (!payload.session?.token || !payload.session.user) {
          setPhase('login');
          return;
        }

        sessionStorage.setItem('sessionToken', payload.session.token);
        setToken(payload.session.token);
        setUser(payload.session.user);
        setLocked(payload.session.locked);
        setPhase('desktop');
        await loadConfig(payload.session.token);
      } catch (error) {
        const reason = error instanceof Error ? error.message : 'Failed to start application.';
        setStartupError(reason);
        setPhase('login');
      }
    };

    void bootstrap();
  }, []);

  const completeOnboarding = async (payload: {
    username: string;
    password: string;
    theme: ThemeMode;
    models: string[];
    gatewayUrl: string;
    gatewayApiKey: string;
    gatewayWs: string;
  }) => {
    const response = await api.completeOnboarding({
      username: payload.username,
      password: payload.password,
      theme: payload.theme,
      openRouterModels: payload.models,
      gatewayUrl: payload.gatewayUrl,
      gatewayApiKey: payload.gatewayApiKey,
      gatewayWs: payload.gatewayWs,
    });

    sessionStorage.setItem('sessionToken', response.token);
    setToken(response.token);
    setUser(response.user);
    setLocked(false);
    setAppearance((previous) => ({ ...previous, theme: payload.theme }));
    setPhase('desktop');
    await loadConfig(response.token);
  };

  const signIn = async (username: string, password: string) => {
    const response = await api.login(username, password);
    sessionStorage.setItem('sessionToken', response.token);
    setToken(response.token);
    setUser(response.user);
    setLocked(false);
    setPhase('desktop');
    await loadConfig(response.token);
  };

  const logout = async () => {
    if (token) {
      await api.logout(token);
    }
    sessionStorage.removeItem('sessionToken');
    setToken(null);
    setUser(null);
    setLocked(false);
    setPhase('login');
  };

  const lock = async () => {
    if (!token) {
      return;
    }
    await api.lock(token);
    setLocked(true);
  };

  const unlock = async (password: string) => {
    if (!token) {
      return;
    }
    await api.unlock(token, password);
    setLocked(false);
  };

  if (phase === 'loading') {
    return (
      <div className="startup-screen">
        <h1 className="wordmark">Session Control</h1>
        <p className="muted-copy">Initializing system runtime...</p>
      </div>
    );
  }

  if (phase === 'onboarding') {
    return (
      <Onboarding
        defaultTheme={appearance.theme}
        gatewayDefaults={gateway}
        onThemePreview={(theme) => setAppearance((previous) => ({ ...previous, theme }))}
        onComplete={completeOnboarding}
      />
    );
  }

  if (phase === 'login' || !user || !token) {
    return (
      <>
        <LoginScreen onLogin={signIn} />
        {startupError && <div className="startup-error-banner">{startupError}</div>}
      </>
    );
  }

  return (
    <>
      <Desktop
        token={token}
        user={user}
        snapshot={realtime.snapshot}
        status={realtime.status}
        lastSync={realtime.lastSync}
        syncError={realtime.error}
        appearance={appearance}
        gateway={gateway}
        openRouter={openRouter}
        system={system}
        refreshSnapshot={realtime.refresh}
        onLogout={logout}
        onLock={lock}
        onThemeChange={(theme) => setAppearance((previous) => ({ ...previous, theme }))}
        onAppearanceSaved={setAppearance}
        onGatewaySaved={setGateway}
        onOpenRouterSaved={setOpenRouter}
        onSystemSaved={setSystem}
      />
      {locked && <LockScreen onUnlock={unlock} />}
      {bootData && <span className="sr-only">{bootData.paths.openclawRoot}</span>}
    </>
  );
}

export default App;
