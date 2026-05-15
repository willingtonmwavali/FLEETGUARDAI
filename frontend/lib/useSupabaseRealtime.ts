'use client';

import { useEffect, useRef, useState } from 'react';
import { getSupabaseConfig, isSupabaseConfigured } from './supabaseClient';
import { authSessionStorageKey } from './auth';

export type RealtimeConnectionState = 'disabled' | 'connecting' | 'live' | 'error';

type RealtimeMessage = {
  topic?: string;
  event?: string;
  payload?: unknown;
  ref?: string | null;
};

type UseSupabaseRealtimeOptions = {
  tables: string[];
  onChange: (message: RealtimeMessage) => void;
};

export function useSupabaseRealtime({ tables, onChange }: UseSupabaseRealtimeOptions) {
  const [state, setState] = useState<RealtimeConnectionState>(isSupabaseConfigured() ? 'connecting' : 'disabled');
  const changeRef = useRef(onChange);

  useEffect(() => {
    changeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    if (!isSupabaseConfigured() || typeof window === 'undefined') {
      setState('disabled');
      return undefined;
    }

    const { url, anonKey } = getSupabaseConfig();
    const storedSession = (() => {
      try {
        return JSON.parse(window.localStorage.getItem(authSessionStorageKey) || 'null');
      } catch {
        return null;
      }
    })();
    const accessToken = typeof storedSession?.access_token === 'string' ? storedSession.access_token : anonKey;
    const realtimeUrl = url.replace(/^http/i, 'ws');
    const socket = new WebSocket(`${realtimeUrl}/realtime/v1/websocket?apikey=${encodeURIComponent(anonKey)}&vsn=1.0.0`);
    let ref = 1;
    let heartbeat: number | undefined;
    let active = true;
    const topics = tables.map((table) => `realtime:public:${table}`);

    const nextRef = () => String(ref++);
    const send = (message: RealtimeMessage) => {
      if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
    };

    socket.addEventListener('open', () => {
      if (!active) return;
      setState('live');

      topics.forEach((topic) => {
        send({
          topic,
          event: 'phx_join',
          payload: {
            config: {
              broadcast: { self: false },
              presence: { key: '' },
              postgres_changes: [{ event: '*', schema: 'public', table: topic.replace('realtime:public:', '') }],
            },
            access_token: accessToken,
          },
          ref: nextRef(),
        });
      });

      heartbeat = window.setInterval(() => {
        send({ topic: 'phoenix', event: 'heartbeat', payload: {}, ref: nextRef() });
      }, 25000);
    });

    socket.addEventListener('message', (event) => {
      if (!active) return;
      try {
        const message = JSON.parse(event.data) as RealtimeMessage;
        if (message.event === 'phx_reply' || message.event === 'system') return;
        if (message.topic && topics.includes(message.topic)) changeRef.current(message);
      } catch {
        // Ignore malformed realtime frames. The next valid frame will refresh data.
      }
    });

    socket.addEventListener('error', () => {
      if (active) setState('error');
    });
    socket.addEventListener('close', () => {
      if (active) setState((current) => (current === 'disabled' ? current : 'error'));
    });

    return () => {
      active = false;
      if (heartbeat) window.clearInterval(heartbeat);
      socket.close();
    };
  }, [tables.join('|')]);

  return state;
}
