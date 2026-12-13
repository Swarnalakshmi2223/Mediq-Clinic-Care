import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/features/auth/AuthContext';
import { apiRequest } from '@/lib/api';
import { useMediQSocket } from '@/lib/useMediQSocket';

export interface LiveNotification {
  id?: string;
  category: string;
  title: string;
  body: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
}

interface NotificationContextValue {
  unreadCount: number;
  lastNotification: LiveNotification | null;
  connected: boolean;
  refresh: () => Promise<void>;
}

const NotificationContext = createContext<NotificationContextValue | null>(null);

function isLiveNotification(value: unknown): value is LiveNotification {
  if (!value || typeof value !== 'object') return false;
  const item = value as Partial<LiveNotification>;
  return (
    typeof item.category === 'string' &&
    typeof item.title === 'string' &&
    typeof item.body === 'string' &&
    typeof item.createdAt === 'string'
  );
}

export function NotificationProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [unreadCount, setUnreadCount] = useState(0);
  const [lastNotification, setLastNotification] = useState<LiveNotification | null>(null);

  const refresh = useCallback(async () => {
    if (!user) {
      setUnreadCount(0);
      return;
    }

    try {
      const response = await apiRequest<{ unreadCount: number }>('/notifications');
      setUnreadCount(response.unreadCount);
    } catch {
      // Notification state must never prevent a role portal from rendering.
    }
  }, [user?.id]);

  const handleNotification = useCallback((payload: unknown) => {
    if (!isLiveNotification(payload)) return;
    setLastNotification(payload);
    setUnreadCount((count) => count + 1);
  }, []);

  const { connected } = useMediQSocket(
    { onNotification: handleNotification },
    Boolean(user)
  );

  useEffect(() => {
    setLastNotification(null);
    void refresh();
  }, [refresh]);

  const value = useMemo(
    () => ({ unreadCount, lastNotification, connected, refresh }),
    [connected, lastNotification, refresh, unreadCount]
  );

  return <NotificationContext.Provider value={value}>{children}</NotificationContext.Provider>;
}

export function useNotificationCenter() {
  const context = useContext(NotificationContext);
  if (!context) {
    throw new Error('useNotificationCenter must be used within NotificationProvider');
  }
  return context;
}
