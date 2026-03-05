import { Loader2 } from 'lucide-react';
import { useState } from 'react';

interface LoginScreenProps {
  onLogin: (username: string, password: string) => Promise<void>;
}

export function LoginScreen({ onLogin }: LoginScreenProps) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLoading(true);
    setError('');
    try {
      await onLogin(username, password);
    } catch (loginError) {
      const message = loginError instanceof Error ? loginError.message : 'Sign in failed.';
      setError(message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-root">
      <h1 className="wordmark centered">Session Control</h1>
      <form className="login-card" onSubmit={submit}>
        <header>
          <h2>Sign in</h2>
          <p>Session Control · Administrator Panel</p>
        </header>

        {error && <div className="warning-banner">{error}</div>}

        <div className="input-grid">
          <input
            className="sc-input"
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            placeholder="Username"
            autoComplete="username"
          />
          <input
            className="sc-input"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="Password"
            autoComplete="current-password"
          />
        </div>

        <button type="submit" className="btn-primary wide" disabled={loading}>
          {loading ? (
            <>
              <Loader2 size={14} className="spin" /> Signing in...
            </>
          ) : (
            'Sign in'
          )}
        </button>
      </form>
    </div>
  );
}
