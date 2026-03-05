import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { api } from '../lib/api';
import type { StateSnapshot } from '../types';

const EMPTY_STATE: StateSnapshot = {
  lastSync: new Date(0).toISOString(),
  connection: 'disconnected',
  metrics: {
    cpu: 0,
    ram: 0,
    ssd: 0,
  },
  agents: [],
  board: [],
  changelog: [],
  ideas: [],
  logs: [],
  patches: [],
  usage: {
    points: [],
    totals: {
      tokens: 0,
      cost: 0,
      calls: 0,
      avgCostPerCall: 0,
    },
  },
};

export function useRealtimeState(token: string | null) {
  const [snapshot, setSnapshot] = useState<StateSnapshot>(EMPTY_STATE);
  const [lastSync, setLastSync] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string>('');

  const wsRef = useRef<WebSocket | null>(null);
  const pollRef = useRef<number | null>(null);

  const pull = useCallback(async () => {
    if (!token) {
      return;
    }

    try {
      setLoading(true);
      const next = await api.state(token);
      setSnapshot(next);
      setLastSync(next.lastSync);
      setError('');
    } catch (pullError) {
      const reason = pullError instanceof Error ? pullError.message : 'Failed to refresh state';
      setError(reason);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    if (!token) {
      setSnapshot(EMPTY_STATE);
      setLastSync('');
      setLoading(false);
      setError('');
      return;
    }

    void pull();

    if (pollRef.current !== null) {
      window.clearInterval(pollRef.current);
    }

    pollRef.current = window.setInterval(() => {
      void pull();
    }, 5_000);

    const protocol = window.location.protocol === 'https:' ? 'wss' : 'ws';
    const wsUrl = `${protocol}://${window.location.host}/ws?token=${encodeURIComponent(token)}`;

    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    ws.onmessage = (event) => {
      try {
        const packet = JSON.parse(event.data) as { type: string; payload: unknown };
        if (packet.type === 'sync') {
          const payload = packet.payload as StateSnapshot;
          setSnapshot(payload);
          setLastSync(payload.lastSync);
          setError('');
        }
      } catch {
        // Ignore malformed packets.
      }
    };

    ws.onerror = () => {
      setError('WebSocket disconnected. Polling fallback active.');
    };

    return () => {
      ws.close();
      wsRef.current = null;
      if (pollRef.current !== null) {
        window.clearInterval(pollRef.current);
      }
    };
  }, [token, pull]);

  const status = useMemo<'connected' | 'syncing' | 'disconnected'>(() => snapshot.connection, [snapshot.connection]);

  return {
    snapshot,
    lastSync,
    loading,
    error,
    status,
    refresh: pull,
  };
}
