import { AnimatePresence, motion } from 'framer-motion';
import { Check, Loader2 } from 'lucide-react';
import { useMemo, useState } from 'react';

import { api } from '../lib/api';
import type { GatewayConfig, ThemeMode } from '../types';

interface OnboardingProps {
  defaultTheme: ThemeMode;
  gatewayDefaults: GatewayConfig;
  onThemePreview: (theme: ThemeMode) => void;
  onComplete: (payload: {
    username: string;
    password: string;
    theme: ThemeMode;
    models: string[];
    gatewayUrl: string;
    gatewayApiKey: string;
    gatewayWs: string;
  }) => Promise<void>;
}

const steps = [
  'Account',
  'Theme',
  'AI Models',
  'Gateway',
] as const;

export function Onboarding({ defaultTheme, gatewayDefaults, onThemePreview, onComplete }: OnboardingProps) {
  const [step, setStep] = useState(0);

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [theme, setTheme] = useState<ThemeMode>(defaultTheme);

  const [modelInput, setModelInput] = useState('');
  const [models, setModels] = useState<string[]>(['openai/gpt-4.1']);

  const [gatewayUrl, setGatewayUrl] = useState(gatewayDefaults.url || 'http://localhost:3000');
  const [gatewayApiKey, setGatewayApiKey] = useState(gatewayDefaults.apiKey || '');
  const [gatewayWs, setGatewayWs] = useState(gatewayDefaults.wsEndpoint || '');

  const [error, setError] = useState('');
  const [gatewayStatus, setGatewayStatus] = useState<{
    success: boolean;
    message: string;
    latencyMs: number;
  } | null>(null);
  const [testingGateway, setTestingGateway] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const canContinue = useMemo(() => {
    if (step === 0) {
      return username.trim().length >= 3 && password.length >= 8 && confirmPassword.length >= 8;
    }
    if (step === 1) {
      return true;
    }
    if (step === 2) {
      return models.length > 0;
    }
    if (step === 3) {
      return !!gatewayStatus?.success;
    }
    return false;
  }, [confirmPassword.length, gatewayStatus?.success, models.length, password.length, step, username]);

  const setThemeAndPreview = (nextTheme: ThemeMode) => {
    setTheme(nextTheme);
    onThemePreview(nextTheme);
  };

  const addModel = () => {
    const normalized = modelInput.trim();
    if (!normalized) {
      return;
    }
    if (models.includes(normalized)) {
      setModelInput('');
      return;
    }
    setModels((prev) => [...prev, normalized]);
    setModelInput('');
  };

  const removeModel = (id: string) => {
    setModels((prev) => prev.filter((model) => model !== id));
  };

  const nextStep = () => {
    setError('');
    if (step === 0) {
      if (password !== confirmPassword) {
        setError('Passwords must match.');
        return;
      }
      if (password.length < 8) {
        setError('Password must be at least 8 characters.');
        return;
      }
    }

    if (step < steps.length - 1) {
      setStep((prev) => prev + 1);
    }
  };

  const runGatewayTest = async () => {
    setTestingGateway(true);
    setError('');
    try {
      const result = await api.testGatewayPreAuth(gatewayUrl, gatewayApiKey, gatewayWs);
      setGatewayStatus({
        success: result.rest && result.websocket,
        message: result.message,
        latencyMs: result.latencyMs,
      });
    } catch (testError) {
      const reason = testError instanceof Error ? testError.message : 'Gateway test failed.';
      setGatewayStatus({ success: false, message: reason, latencyMs: 0 });
    } finally {
      setTestingGateway(false);
    }
  };

  const finish = async () => {
    if (!canContinue) {
      return;
    }

    setSubmitting(true);
    setError('');

    try {
      await onComplete({
        username,
        password,
        theme,
        models,
        gatewayUrl,
        gatewayApiKey,
        gatewayWs,
      });
    } catch (completeError) {
      const reason = completeError instanceof Error ? completeError.message : 'Failed to complete onboarding.';
      setError(reason);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="onboarding-root">
      <aside className="onboarding-left">
        <div>
          <h1 className="wordmark">Session Control</h1>
          <p className="muted-copy">External Administrator Panel for OpenClaw</p>
        </div>

        <ol className="stepper-list">
          {steps.map((label, index) => {
            const completed = index < step;
            const active = index === step;
            return (
              <li key={label} className="stepper-item">
                <div className={`step-node ${completed ? 'completed' : ''} ${active ? 'active' : ''}`}>
                  {completed ? <Check size={12} /> : index + 1}
                </div>
                <span className={`step-label ${completed || active ? 'is-strong' : ''}`}>{label}</span>
                {index !== steps.length - 1 && <span className={`step-line ${completed ? 'completed' : ''}`} />}
              </li>
            );
          })}
        </ol>

        <p className="sidebar-tagline">Autonomous agents improve this panel continuously.</p>
      </aside>

      <section className="onboarding-right">
        <AnimatePresence mode="wait">
          <motion.div
            key={step}
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
            className="step-content"
          >
            {step === 0 && (
              <div>
                <h2 className="step-title">Create administrator account</h2>
                <div className="input-grid">
                  <input
                    className="sc-input"
                    placeholder="Username"
                    value={username}
                    onChange={(event) => setUsername(event.target.value)}
                    autoComplete="username"
                  />
                  <input
                    className="sc-input"
                    placeholder="Password"
                    type="password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    autoComplete="new-password"
                  />
                  <input
                    className="sc-input"
                    placeholder="Confirm password"
                    type="password"
                    value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                    autoComplete="new-password"
                  />
                </div>
              </div>
            )}

            {step === 1 && (
              <div>
                <h2 className="step-title">Choose theme</h2>
                <div className="theme-grid">
                  {(
                    [
                      {
                        id: 'dark' as const,
                        name: 'Dark',
                      },
                      {
                        id: 'light' as const,
                        name: 'Light',
                      },
                    ] satisfies Array<{ id: ThemeMode; name: string }>
                  ).map((option) => {
                    const selected = theme === option.id;
                    return (
                      <button
                        type="button"
                        key={option.id}
                        className={`theme-card ${selected ? 'selected' : ''}`}
                        onClick={() => setThemeAndPreview(option.id)}
                      >
                        <div className={`theme-preview ${option.id === 'dark' ? 'dark' : 'light'}`}>
                          <div className="theme-preview-top" />
                          <div className="theme-preview-body">
                            <div />
                            <div />
                            <div />
                          </div>
                        </div>
                        <span>{option.name}</span>
                        {selected && <span className="theme-check">✓</span>}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {step === 2 && (
              <div>
                <h2 className="step-title">Configure AI models</h2>
                <p className="muted-copy">Models are used by agents for autonomous execution and direct chat.</p>
                <div className="input-row">
                  <input
                    className="sc-input"
                    placeholder="OpenRouter model id (e.g. anthropic/claude-sonnet-4)"
                    value={modelInput}
                    onChange={(event) => setModelInput(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault();
                        addModel();
                      }
                    }}
                  />
                  <button type="button" className="btn-secondary" onClick={addModel}>
                    Add
                  </button>
                </div>
                <div className="chip-wrap">
                  {models.map((model) => (
                    <button type="button" key={model} className="chip" onClick={() => removeModel(model)}>
                      {model} <span aria-hidden>×</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {step === 3 && (
              <div>
                <h2 className="step-title">Gateway connection</h2>
                <div className="input-grid">
                  <input
                    className="sc-input"
                    placeholder="Gateway URL"
                    value={gatewayUrl}
                    onChange={(event) => setGatewayUrl(event.target.value)}
                  />
                  <input
                    className="sc-input"
                    placeholder="Gateway API Key"
                    value={gatewayApiKey}
                    onChange={(event) => setGatewayApiKey(event.target.value)}
                  />
                  <input
                    className="sc-input"
                    placeholder="WebSocket endpoint (optional)"
                    value={gatewayWs}
                    onChange={(event) => setGatewayWs(event.target.value)}
                  />
                </div>
                <button type="button" className="btn-secondary" onClick={runGatewayTest} disabled={testingGateway}>
                  {testingGateway ? (
                    <>
                      <Loader2 size={14} className="spin" /> Testing connection...
                    </>
                  ) : (
                    'Test REST + WebSocket'
                  )}
                </button>
                {gatewayStatus && (
                  <div className={`gateway-status ${gatewayStatus.success ? 'success' : 'error'}`}>
                    {gatewayStatus.message}
                    {gatewayStatus.latencyMs > 0 && <span>{gatewayStatus.latencyMs}ms</span>}
                  </div>
                )}
              </div>
            )}
          </motion.div>
        </AnimatePresence>

        {error && <p className="inline-error">{error}</p>}

        <div className="step-actions">
          {step > 0 && (
            <button type="button" className="btn-secondary" onClick={() => setStep((prev) => prev - 1)}>
              Back
            </button>
          )}
          {step < steps.length - 1 ? (
            <button type="button" className="btn-primary wide" onClick={nextStep} disabled={!canContinue}>
              Next
            </button>
          ) : (
            <button type="button" className="btn-primary wide" onClick={finish} disabled={!canContinue || submitting}>
              {submitting ? 'Finalizing...' : 'Finish Setup'}
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
