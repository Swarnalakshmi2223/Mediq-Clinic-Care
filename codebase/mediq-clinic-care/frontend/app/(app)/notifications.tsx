import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { AppShell } from '@/design-system/components/AppShell';
import { Card } from '@/design-system/components/Card';
import { Button } from '@/design-system/components/Button';
import { StatusBadge } from '@/design-system/components/StatusBadge';
import { FocusBanner, PageHeader, SectionTabs } from '@/design-system/components/Layout';
import { EmptyState, ErrorState, LoadingState } from '@/design-system/components/StateViews';
import { colors, spacing, typography } from '@/design-system/tokens';
import { useAuth } from '@/features/auth/AuthContext';
import {
  ADMIN_NAV_ITEMS,
  DOCTOR_NAV_ITEMS,
  PATIENT_NAV_ITEMS,
  STAFF_NAV_ITEMS,
} from '@/features/navigation/roleNav';
import { apiRequest, ApiError, UserRole } from '@/lib/api';
import { useNotificationCenter } from '@/features/notifications/NotificationContext';

interface NotificationItem {
  _id: string;
  category: string;
  title: string;
  body: string;
  isRead: boolean;
  createdAt: string;
}

function getPortalLabel(role: UserRole) {
  return role === 'PATIENT'
    ? 'Patient Portal'
    : role === 'DOCTOR'
      ? 'Doctor Portal'
      : role === 'CLINIC_STAFF'
        ? 'Clinic Staff'
        : 'Admin Console';
}

export default function NotificationsScreen() {
  const { user } = useAuth();
  const { lastNotification, refresh: refreshUnreadCount } = useNotificationCenter();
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

  useEffect(() => {
    if (lastNotification) void loadNotifications();
  }, [lastNotification, loadNotifications]);

  const navItems = useMemo(() => {
    if (!user) return [];
    switch (user.role) {
      case 'PATIENT':
        return PATIENT_NAV_ITEMS;
      case 'DOCTOR':
        return DOCTOR_NAV_ITEMS;
      case 'CLINIC_STAFF':
        return STAFF_NAV_ITEMS;
      case 'ADMIN':
        return ADMIN_NAV_ITEMS;
    }
  }, [user]);

  if (!user) return null;

  const unreadItems = items.filter((item) => !item.isRead);
  const displayed = tab === 'unread' ? unreadItems : items;

  const markRead = async (id: string) => {
    try {
      await apiRequest(`/notifications/${id}/read`, { method: 'PATCH' });
      await loadNotifications();
      await refreshUnreadCount();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update notification.');
    }
  };

  const markAll = async () => {
    try {
      await apiRequest('/notifications/read-all', { method: 'POST' });
      await loadNotifications();
      await refreshUnreadCount();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to mark notifications read.');
    }
  };

  return (
    <AppShell
      portalLabel={getPortalLabel(user.role)}
      userName={user.role === 'ADMIN' ? 'Admin' : user.fullName}
      userMeta={
        user.role === 'PATIENT'
          ? user.patientProfile?.mrn
            ? `MRN: ${user.patientProfile.mrn}`
            : undefined
          : user.role === 'DOCTOR'
            ? user.doctorProfile?.specialty
            : user.role === 'CLINIC_STAFF'
              ? user.staffProfile?.deskName
              : 'Clinic Administrator'
      }
      navItems={navItems}
      notificationCount={unreadItems.length}
      headerTitle="Notifications"
    >
      <PageHeader
        title="Notifications & Alerts"
        subtitle="One place for queue changes, delays, medicine reminders, lab updates, and clinic operations."
        badge={
          <StatusBadge
            label={unreadItems.length ? `${unreadItems.length} unread` : 'All caught up'}
            tone={unreadItems.length ? 'warning' : 'success'}
            icon={unreadItems.length ? 'notifications-active' : 'notifications-none'}
          />
        }
        actions={
          unreadItems.length > 0 ? (
            <Button label="Mark all read" variant="secondary" size="sm" onPress={markAll} />
          ) : undefined
        }
      />

      <FocusBanner
        icon={unreadItems.length ? 'notifications-active' : 'notifications-none'}
        eyebrow={unreadItems.length ? 'Needs your attention' : 'Everything is up to date'}
        title={
          unreadItems.length
            ? `${unreadItems.length} alert${unreadItems.length === 1 ? '' : 's'} waiting for review`
            : 'No new alerts right now'
        }
        detail={
          unreadItems.length
            ? 'Open each alert to keep your care plan and clinic workflow in sync.'
            : 'New activity will appear here automatically as appointments, queues, labs, and reminders change.'
        }
        tone={unreadItems.length ? 'warning' : 'success'}
      />

      <SectionTabs
        value={tab}
        onChange={setTab}
        items={[
          { id: 'all', label: 'All alerts', badgeCount: items.length },
          { id: 'unread', label: 'Unread', badgeCount: unreadItems.length },
        ]}
      />

      {loading ? <LoadingState message="Loading your notification center..." /> : null}
      {error ? <ErrorState description={error} onRetry={loadNotifications} /> : null}

      {!loading && !error && displayed.length === 0 ? (
        <EmptyState
          icon="notifications-none"
          title="You are all caught up"
          description="Important queue, appointment, clinical, and operational updates will appear here."
        />
      ) : null}

      {!loading && displayed.length > 0 ? (
        <View style={{ gap: spacing.sm + 2 }}>
          {displayed.map((item) => (
            <Card key={item._id} padding="md" variant={item.isRead ? 'elevated' : 'highlight'}>
              <View style={styles.rowBetween}>
                <View style={styles.flexOne}>
                  <Text style={styles.title}>{item.title}</Text>
                  <Text style={styles.timestamp}>{new Date(item.createdAt).toLocaleString()}</Text>
                </View>
                <StatusBadge
                  label={item.category}
                  tone={item.category === 'DELAY' ? 'warning' : item.isRead ? 'neutral' : 'info'}
                  icon={item.category === 'DELAY' ? 'warning' : 'notifications'}
                />
              </View>
              <Text style={styles.body}>{item.body}</Text>
              {!item.isRead ? (
                <View style={styles.actionRow}>
                  <Button label="Mark as read" variant="secondary" size="sm" onPress={() => void markRead(item._id)} />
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
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  flexOne: { flex: 1, minWidth: 0 },
  title: { ...typography.titleMd, color: colors.textPrimary },
  timestamp: { ...typography.labelSm, color: colors.textSecondary, marginTop: 2 },
  body: { ...typography.bodySm, color: colors.textSecondary },
  actionRow: { flexDirection: 'row' },
});
