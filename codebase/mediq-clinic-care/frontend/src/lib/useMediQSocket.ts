import { useEffect, useRef, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import { getStoredToken, SOCKET_BASE_URL } from './api';

export function useMediQSocket(handlers: {
  onQueueUpdated?: (payload: unknown) => void;
  onAvailabilityChanged?: (payload: unknown) => void;
  onNotification?: (payload: unknown) => void;
  onDataChanged?: (payload: unknown) => void;
}, enabled = true) {
  const [connected, setConnected] = useState(false);
  const [reconnectTick, setReconnectTick] = useState(0);
  const handlersRef = useRef(handlers);

  useEffect(() => {
    handlersRef.current = handlers;
  }, [handlers]);

  useEffect(() => {
    let socket: Socket | null = null;
    let active = true;

    setConnected(false);
    if (!enabled) {
      return () => {
        active = false;
      };
    }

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

      socket.on('queue:updated', (data) => handlersRef.current.onQueueUpdated?.(data));
      socket.on('doctor:availability_changed', (data) =>
        handlersRef.current.onAvailabilityChanged?.(data)
      );
      socket.on('notification:new', (data) => handlersRef.current.onNotification?.(data));
      socket.on('data:changed', (data) => handlersRef.current.onDataChanged?.(data));
      socket.on('kafka:event', (data) => handlersRef.current.onDataChanged?.(data));
    })();

    return () => {
      active = false;
      socket?.disconnect();
    };
  }, [enabled, reconnectTick]);

  return {
    connected,
    retryConnection: () => setReconnectTick((t) => t + 1),
  };
}
