import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { AppShell } from '@/design-system/components/AppShell';
import { Card } from '@/design-system/components/Card';
import { Button } from '@/design-system/components/Button';
import { StatusBadge } from '@/design-system/components/StatusBadge';
import { EmptyState, ErrorState, LoadingState } from '@/design-system/components/StateViews';
import { colors, spacing, typography } from '@/design-system/tokens';
import { useAuth } from '@/features/auth/AuthContext';
import { apiRequest, ApiError } from '@/lib/api';
import { PATIENT_NAV } from './queue';

interface NotificationItem {
  _id: string;
  category: string;
  title: string;
  body: string;
  isRead: boolean;
  createdAt: string;
}

export default function NotificationsScreen() {
  const { user } = useAuth();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{ notifications: NotificationItem[] }>('/notifications');
      setItems(res.notifications);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load notifications.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  if (!user) return null;

  const markRead = async (id: string) => {
    await apiRequest(`/notifications/${id}/read`, { method: 'PATCH' });
    await loadNotifications();
  };

  const markAll = async () => {
    await apiRequest('/notifications/read-all', { method: 'POST' });
    await loadNotifications();
  };

  return (
    <AppShell
      portalLabel="Patient Portal"
      userName={user.fullName}
      userMeta={user.patientProfile?.mrn ? `ID: ${user.patientProfile.mrn}` : undefined}
      navItems={PATIENT_NAV}
      headerTitle="Notifications"
      headerAction={
        items.some((i) => !i.isRead) ? (
          <Button label="Mark All Read" variant="secondary" onPress={markAll} />
        ) : undefined
      }
    >
      {loading ? <LoadingState message="Loading notifications..." /> : null}
      {error ? <ErrorState description={error} onRetry={loadNotifications} /> : null}

      {!loading && !error && items.length === 0 ? (
        <EmptyState
          icon="notifications-none"
          title="You are all caught up"
          description="Queue alerts, doctor delay updates, medicine reminders, and lab-ready notifications will appear here."
        />
      ) : null}

      {!loading &&
        items.map((n) => (
          <Card key={n._id} variant={n.isRead ? 'elevated' : 'highlight'}>
            <View style={styles.rowBetween}>
              <Text style={styles.title}>{n.title}</Text>
              <StatusBadge
                label={n.category}
                tone={n.category === 'DELAY' ? 'warning' : 'info'}
                icon={n.category === 'DELAY' ? 'warning' : 'notifications'}
              />
            </View>
            <Text style={styles.body}>{n.body}</Text>
            {!n.isRead ? (
              <Button label="Mark as Read" variant="secondary" onPress={() => void markRead(n._id)} />
            ) : null}
          </Card>
        ))}
    </AppShell>
  );
}

const styles = StyleSheet.create({
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  title: { ...typography.headlineSm, color: colors.textPrimary },
  body: { ...typography.bodyMd, color: colors.textSecondary },
});
