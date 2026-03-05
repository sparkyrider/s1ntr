import { Loader2 } from 'lucide-react';
import { useEffect, useState } from 'react';

interface LockScreenProps {
  onUnlock: (password: string) => Promise<void>;
}

export function LockScreen({ onUnlock }: LockScreenProps) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [now, setNow] = useState(new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <div className="lock-screen-overlay">
      <div className="lock-clock">{now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</div>
      <form
        className="lock-card"
        onSubmit={async (event) => {
          event.preventDefault();
          setLoading(true);
          setError('');
          try {
            await onUnlock(password);
            setPassword('');
          } catch (unlockError) {
            const message = unlockError instanceof Error ? unlockError.message : 'Unlock failed.';
            setError(message);
          } finally {
            setLoading(false);
          }
        }}
      >
        <h2>Session locked</h2>
        <p>Enter your password to unlock this desktop.</p>
        <input
          className="sc-input"
          type="password"
          autoFocus
          placeholder="Password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
        {error && <p className="inline-error">{error}</p>}
        <button className="btn-primary wide" type="submit" disabled={loading}>
          {loading ? (
            <>
              <Loader2 size={14} className="spin" /> Unlocking...
            </>
          ) : (
            'Unlock'
          )}
        </button>
      </form>
    </div>
  );
}
