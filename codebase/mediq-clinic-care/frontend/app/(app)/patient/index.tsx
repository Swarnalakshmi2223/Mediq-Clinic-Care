import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AppShell } from '@/design-system/components/AppShell';
import { Card } from '@/design-system/components/Card';
import { Button } from '@/design-system/components/Button';
import { StatusBadge } from '@/design-system/components/StatusBadge';
import {
  EmptyState,
  ErrorState,
  LoadingState,
  OfflineBanner,
  PermissionDeniedView,
} from '@/design-system/components/StateViews';
import { colors, radii, spacing, typography } from '@/design-system/tokens';
import { getHomeRouteForRole, useAuth } from '@/features/auth/AuthContext';
import { apiRequest, ApiError } from '@/lib/api';
import { useMediQSocket } from '@/lib/useMediQSocket';
import { PATIENT_NAV } from './queue';

interface AppointmentItem {
  id: string;
  serviceDate: string;
  scheduledStart: string;
  estimatedStartAt?: string | null;
  delayMinutes: number;
  delayReasonLabel?: string | null;
  patientDelayChoice: string;
  visitReason: string;
  status: string;
  doctor: {
    id: string;
    specialty: string;
    roomNumber: string;
    availabilityStatus: string;
    user: { fullName: string };
  };
  queueToken?: { tokenCode: string } | null;
}

interface ScheduleItem {
  id: string;
  medicineName: string;
  dosage: string;
  scheduledTimeLocal: string;
  instructions?: string | null;
  todayLog?: { status: string } | null;
}

interface QueueSnapshot {
  currentServingToken?: string | null;
  items: Array<{
    appointmentId: string;
    patientsAhead: number;
    estimatedWaitMinutes: number;
  }>;
}

export default function PatientDashboardScreen() {
  const { user, signOut } = useAuth();
  const router = useRouter();

  const [appointments, setAppointments] = useState<AppointmentItem[]>([]);
  const [schedules, setSchedules] = useState<ScheduleItem[]>([]);
  const [queueSnapshot, setQueueSnapshot] = useState<QueueSnapshot | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const today = new Date().toISOString().slice(0, 10);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [apptRes, schedRes, notifRes] = await Promise.all([
        apiRequest<{ appointments: AppointmentItem[] }>('/appointments'),
        apiRequest<{ schedules: ScheduleItem[] }>(`/medicine-schedules?date=${today}`),
        apiRequest<{ unreadCount: number }>('/notifications'),
      ]);
      setAppointments(apptRes.appointments);
      setSchedules(schedRes.schedules);
      setUnreadCount(notifRes.unreadCount);

      const active = apptRes.appointments.find((a) =>
        ['CONFIRMED', 'CHECKED_IN', 'WAITING', 'IN_CONSULTATION', 'RESCHEDULE_REQUESTED'].includes(
          a.status
        )
      );
      if (active) {
        const qRes = await apiRequest<{ queue: QueueSnapshot }>(
          `/queue/doctor/${active.doctor.id}?date=${encodeURIComponent(active.serviceDate)}`
        );
        setQueueSnapshot(qRes.queue);
      } else {
        setQueueSnapshot(null);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load dashboard.');
    } finally {
      setLoading(false);
    }
  }, [today]);

  useEffect(() => {
    if (user?.role === 'PATIENT') void loadDashboard();
  }, [user?.role, loadDashboard]);

  const { connected, retryConnection } = useMediQSocket({
    onQueueUpdated: () => void loadDashboard(),
    onAvailabilityChanged: () => void loadDashboard(),
    onNotification: () => void loadDashboard(),
  });

  if (!user) return null;

  if (user.role !== 'PATIENT') {
    return (
      <View style={styles.guard}>
        <PermissionDeniedView
          requiredRole="Patient"
          onBack={() => router.replace(getHomeRouteForRole(user.role) as never)}
        />
      </View>
    );
  }

  const activeAppt = appointments.find((a) =>
    ['CONFIRMED', 'CHECKED_IN', 'WAITING', 'IN_CONSULTATION', 'RESCHEDULE_REQUESTED'].includes(
      a.status
    )
  );
  const delayedAppt = appointments.find(
    (a) =>
      ['CONFIRMED', 'CHECKED_IN', 'WAITING', 'RESCHEDULE_REQUESTED'].includes(a.status) &&
      a.delayMinutes > 0
  );
  const queueEntry = queueSnapshot?.items.find((i) => i.appointmentId === activeAppt?.id);

  const handleDelayChoice = async (
    appointmentId: string,
    choice: 'CONTINUE_WAITING' | 'RESCHEDULE_REQUESTED'
  ) => {
    setBusyId(appointmentId);
    try {
      await apiRequest(`/doctor-availability/appointments/${appointmentId}/delay-choice`, {
        method: 'POST',
        body: JSON.stringify({ choice }),
      });
      await loadDashboard();
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkTaken = async (scheduleId: string) => {
    setBusyId(scheduleId);
    try {
      await apiRequest('/medicine-logs', {
        method: 'POST',
        body: JSON.stringify({
          medicineScheduleId: scheduleId,
          scheduledForDate: today,
          status: 'TAKEN',
        }),
      });
      await loadDashboard();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <AppShell
      portalLabel="Patient Portal"
      userName={user.fullName}
      userMeta={user.patientProfile?.mrn ? `ID: ${user.patientProfile.mrn}` : undefined}
      navItems={PATIENT_NAV.map((n) =>
        n.href === '/(app)/patient/notifications' ? { ...n, badgeCount: unreadCount } : n
      )}
      headerTitle="Patient Dashboard"
      headerAction={
        <View style={styles.headerActions}>
          <Button
            label="Book Appointment"
            icon="add-circle"
            onPress={() => router.push('/(app)/patient/doctors' as never)}
          />
          <Button
            label="Sign Out"
            variant="secondary"
            icon="logout"
            onPress={async () => {
              await signOut();
              router.replace('/(auth)/login' as never);
            }}
          />
        </View>
      }
      sidebarFooter={
        <View style={{ gap: 4 }}>
          <Text style={styles.helpTitle}>Clinic Help Desk</Text>
          <Text style={styles.helpText}>Need help with check-in or reports? Call ext. 402.</Text>
        </View>
      }
    >
      {!connected ? <OfflineBanner onRetry={retryConnection} /> : null}

      <View style={styles.greetingRow}>
        <View>
          <Text style={styles.greeting}>Good day, {user.fullName.split(' ')[0]}</Text>
          <Text style={styles.sub}>
            MRN {user.patientProfile?.mrn ?? 'Pending'} • Live clinic queue, prescriptions & lab updates
          </Text>
        </View>
        <StatusBadge
          label={connected ? 'Live Queue Synced' : 'Reconnecting'}
          tone={connected ? 'teal' : 'warning'}
          icon={connected ? 'wifi' : 'wifi-off'}
        />
      </View>

      {loading ? <LoadingState message="Loading your clinic dashboard..." /> : null}
      {error ? <ErrorState description={error} onRetry={loadDashboard} /> : null}

      {/* Delay Notification Card (Feature C) */}
      {!loading && delayedAppt ? (
        <Card variant="warning">
          <View style={styles.greetingRow}>
            <StatusBadge
              label={`Doctor Unavailable (${delayedAppt.delayReasonLabel ?? 'Delay'})`}
              tone="error"
              icon="warning"
            />
            <Text style={styles.delayMeta}>
              Original:{' '}
              {new Date(delayedAppt.scheduledStart).toLocaleTimeString([], {
                hour: 'numeric',
                minute: '2-digit',
              })}{' '}
              → Revised Estimate:{' '}
              {delayedAppt.estimatedStartAt
                ? new Date(delayedAppt.estimatedStartAt).toLocaleTimeString([], {
                    hour: 'numeric',
                    minute: '2-digit',
                  })
                : 'Time being updated'}
            </Text>
          </View>
          <Text style={styles.cardTitle}>
            Appointment Delay Update • {delayedAppt.doctor.user.fullName}
          </Text>
          <Text style={styles.body}>
            Your confirmed slot remains preserved. Current status: {delayedAppt.patientDelayChoice.replace('_', ' ')}.
          </Text>
          <View style={styles.headerActions}>
            <Button
              label="Continue Waiting"
              loading={busyId === delayedAppt.id}
              onPress={() => void handleDelayChoice(delayedAppt.id, 'CONTINUE_WAITING')}
            />
            <Button
              label="Request Reschedule"
              variant="secondary"
              loading={busyId === delayedAppt.id}
              onPress={() => void handleDelayChoice(delayedAppt.id, 'RESCHEDULE_REQUESTED')}
            />
          </View>
        </Card>
      ) : null}

      {/* Active Queue & Appointment Hero */}
      {!loading && activeAppt ? (
        <Card variant="highlight">
          <View style={styles.greetingRow}>
            <View>
              <Text style={styles.kicker}>YOUR CONSULTATION TURN</Text>
              <Text style={styles.cardTitle}>{activeAppt.doctor.user.fullName}</Text>
              <Text style={styles.sub}>
                {activeAppt.doctor.specialty} • {activeAppt.doctor.roomNumber}
              </Text>
            </View>
            <StatusBadge
              label={activeAppt.status.replace('_', ' ')}
              tone="info"
              icon="hourglass-top"
            />
          </View>

          <View style={styles.metricsRow}>
            <View style={styles.metricBox}>
              <Text style={styles.metricLabel}>Queue Token</Text>
              <Text style={styles.tokenLarge}>{activeAppt.queueToken?.tokenCode ?? '—'}</Text>
              <Text style={styles.sub}>
                Serving: {queueSnapshot?.currentServingToken ?? 'Waiting'}
              </Text>
            </View>
            <View style={styles.metricBox}>
              <Text style={styles.metricLabel}>Patients Ahead</Text>
              <Text style={styles.metricVal}>{queueEntry?.patientsAhead ?? 0}</Text>
            </View>
            <View style={styles.metricBox}>
              <Text style={styles.metricLabel}>Est. Wait Time</Text>
              <Text style={styles.metricVal}>~{queueEntry?.estimatedWaitMinutes ?? 0} min</Text>
            </View>
          </View>

          <View style={styles.headerActions}>
            <Button
              label="Open Live Queue"
              icon="groups"
              onPress={() => router.push('/(app)/patient/queue' as never)}
            />
            <Button
              label="Manage Appointments"
              variant="secondary"
              onPress={() => router.push('/(app)/patient/appointments' as never)}
            />
          </View>
        </Card>
      ) : !loading ? (
        <EmptyState
          icon="event-busy"
          title="No active appointments today"
          description="Book a consultation to receive your live Queue Token."
          actionLabel="Find a Doctor"
          onAction={() => router.push('/(app)/patient/doctors' as never)}
        />
      ) : null}

      {/* Today's Medicines */}
      {!loading ? (
        <Card>
          <View style={styles.greetingRow}>
            <Text style={styles.cardTitle}>Today&apos;s Medicine Reminders</Text>
            <Button
              label="Full Schedule"
              variant="tertiary"
              onPress={() => router.push('/(app)/patient/prescriptions' as never)}
            />
          </View>
          {schedules.length === 0 ? (
            <Text style={styles.sub}>No medicine doses scheduled today.</Text>
          ) : (
            schedules.slice(0, 3).map((s) => (
              <View key={s.id} style={styles.medRow}>
                <View style={styles.flexOne}>
                  <Text style={styles.medTitle}>
                    {s.medicineName} ({s.dosage})
                  </Text>
                  <Text style={styles.sub}>Due {s.scheduledTimeLocal}</Text>
                </View>
                {s.todayLog ? (
                  <StatusBadge label={s.todayLog.status} tone="success" icon="check-circle" />
                ) : (
                  <Button
                    label="Mark as Taken"
                    loading={busyId === s.id}
                    onPress={() => void handleMarkTaken(s.id)}
                  />
                )}
              </View>
            ))
          )}
        </Card>
      ) : null}
    </AppShell>
  );
}

const styles = StyleSheet.create({
  guard: { flex: 1, justifyContent: 'center', padding: spacing.lg, backgroundColor: colors.surface },
  headerActions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  greetingRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  greeting: { ...typography.headlineLg, color: colors.textPrimary },
  kicker: { ...typography.labelSm, color: colors.primary },
  cardTitle: { ...typography.headlineSm, color: colors.textPrimary },
  body: { ...typography.bodyMd, color: colors.textPrimary },
  sub: { ...typography.bodySm, color: colors.textSecondary },
  delayMeta: { ...typography.labelMd, color: colors.onWarningContainer },
  helpTitle: { ...typography.labelMd, color: colors.primary },
  helpText: { ...typography.bodySm, color: colors.textSecondary },
  metricsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  metricBox: {
    flex: 1,
    minWidth: 150,
    backgroundColor: colors.surfaceLow,
    borderRadius: radii.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 4,
  },
  metricLabel: { ...typography.labelMd, color: colors.textSecondary },
  tokenLarge: { ...typography.monoLg, color: colors.primary },
  metricVal: { ...typography.headlineLg, color: colors.textPrimary },
  medRow: {
    padding: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceLow,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  flexOne: { flex: 1 },
  medTitle: { ...typography.titleMd, color: colors.textPrimary },
});
