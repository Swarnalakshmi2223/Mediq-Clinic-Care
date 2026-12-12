import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '@/lib/api';

export function useUnreadNotifications() {
  const [count, setCount] = useState(0);

  const refresh = useCallback(async () => {
    try {
      const response = await apiRequest<{ unreadCount: number }>('/notifications');
      setCount(response.unreadCount);
    } catch {
      // Notification badges are helpful context, but should never block a dashboard.
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return count;
}
