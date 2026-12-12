import { useEffect, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import { getStoredToken, SOCKET_BASE_URL } from './api';

export function useMediQSocket(handlers: {
  onQueueUpdated?: (payload: unknown) => void;
  onAvailabilityChanged?: (payload: unknown) => void;
  onNotification?: (payload: unknown) => void;
}) {
  const [connected, setConnected] = useState(true);
  const [reconnectTick, setReconnectTick] = useState(0);

  useEffect(() => {
    let socket: Socket | null = null;
    let active = true;

    (async () => {
      const token = await getStoredToken();
      if (!token || !active) return;

      socket = io(SOCKET_BASE_URL, {
        auth: { token },
        transports: ['websocket', 'polling'],
        reconnectionAttempts: 10,
      });

      socket.on('connect', () => {
        if (active) setConnected(true);
      });

      socket.on('disconnect', () => {
        if (active) setConnected(false);
      });

      socket.on('connect_error', () => {
        if (active) setConnected(false);
      });

      socket.on('queue:updated', (data) => handlers.onQueueUpdated?.(data));
      socket.on('doctor:availability_changed', (data) =>
        handlers.onAvailabilityChanged?.(data)
      );
      socket.on('notification:new', (data) => handlers.onNotification?.(data));
    })();

    return () => {
      active = false;
      socket?.disconnect();
    };
  }, [reconnectTick]);

  return {
    connected,
    retryConnection: () => setReconnectTick((t) => t + 1),
  };
}
