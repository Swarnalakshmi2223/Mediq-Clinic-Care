import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { AppShell } from '@/design-system/components/AppShell';
import { Card } from '@/design-system/components/Card';
import { Button } from '@/design-system/components/Button';
import { StatusBadge } from '@/design-system/components/StatusBadge';
import { PageHeader, SectionTabs } from '@/design-system/components/Layout';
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
  const [tab, setTab] = useState<'unread' | 'all'>('all');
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

  const unreadItems = items.filter((i) => !i.isRead);
  const displayed = tab === 'unread' ? unreadItems : items;

  return (
    <AppShell
      portalLabel="Patient Portal"
      userName={user.fullName}
      userMeta={user.patientProfile?.mrn ? `MRN: ${user.patientProfile.mrn}` : undefined}
      navItems={PATIENT_NAV}
      headerTitle="Notifications"
    >
      <PageHeader
        title="Clinic Alerts & Updates"
        subtitle="Queue updates, doctor delay alerts, medicine reminders, and lab result readiness."
        actions={
          unreadItems.length > 0 ? (
            <Button label="Mark All Read" variant="secondary" size="sm" onPress={markAll} />
          ) : undefined
        }
      />

      <SectionTabs
        value={tab}
        onChange={setTab}
        items={[
          { id: 'all', label: 'All Alerts', badgeCount: items.length },
          { id: 'unread', label: 'Unread', badgeCount: unreadItems.length },
        ]}
      />

      {loading ? <LoadingState message="Loading notifications..." /> : null}
      {error ? <ErrorState description={error} onRetry={loadNotifications} /> : null}

      {!loading && !error && displayed.length === 0 ? (
        <EmptyState
          icon="notifications-none"
          title="You are all caught up"
          description="Queue turns, doctor delay updates, medicine reminders, and lab-ready alerts appear here."
        />
      ) : null}

      {!loading && displayed.length > 0 ? (
        <View style={{ gap: spacing.sm + 2 }}>
          {displayed.map((n) => (
            <Card key={n._id} padding="md" variant={n.isRead ? 'elevated' : 'highlight'}>
              <View style={styles.rowBetween}>
                <View style={styles.flexOne}>
                  <Text style={styles.title}>{n.title}</Text>
                </View>
                <StatusBadge
                  label={n.category}
                  tone={n.category === 'DELAY' ? 'warning' : 'info'}
                  icon={n.category === 'DELAY' ? 'warning' : 'notifications'}
                />
              </View>
              <Text style={styles.body}>{n.body}</Text>
              {!n.isRead ? (
                <View style={styles.actionRow}>
                  <Button
                    label="Mark Read"
                    variant="secondary"
                    size="sm"
                    onPress={() => void markRead(n._id)}
                  />
                </View>
              ) : null}
            </Card>
          ))}
        </View>
      ) : null}
    </AppShell>
  );
}

const styles = StyleSheet.create({
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
  },
  flexOne: { flex: 1, minWidth: 0 },
  title: { ...typography.titleMd, color: colors.textPrimary },
  body: { ...typography.bodySm, color: colors.textSecondary },
  actionRow: { flexDirection: 'row' },
});
