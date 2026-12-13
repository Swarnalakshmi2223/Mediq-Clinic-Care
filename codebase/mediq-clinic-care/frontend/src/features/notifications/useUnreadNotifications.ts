import { useNotificationCenter } from './NotificationContext';

export function useUnreadNotifications() {
  return useNotificationCenter().unreadCount;
}
