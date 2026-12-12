import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AppShell, NavItem } from '@/design-system/components/AppShell';
import { Card } from '@/design-system/components/Card';
import { Button } from '@/design-system/components/Button';
import { StatusBadge } from '@/design-system/components/StatusBadge';
import {
  EmptyState,
  ErrorState,
  LoadingState,
  OfflineBanner,
} from '@/design-system/components/StateViews';
import { colors, radii, spacing, typography } from '@/design-system/tokens';
import { useAuth } from '@/features/auth/AuthContext';
import { apiRequest, ApiError } from '@/lib/api';
import { useMediQSocket } from '@/lib/useMediQSocket';
import { formatClinicTime } from '@/lib/dateUtils';

interface ActiveAppointment {
  id: string;
  serviceDate: string;
  scheduledStart: string;
  estimatedStartAt?: string | null;
  delayMinutes: number;
  delayReasonLabel?: string | null;
  status: string;
  doctor: { id: string; specialty: string; roomNumber: string; user: { fullName: string } };
  queueToken?: { tokenCode: string } | null;
}

interface QueueSnapshot {
  doctorName: string;
  specialty: string;
  roomNumber: string;
  availabilityStatus: string;
  expectedReturnAt?: string | null;
  currentServingToken?: string | null;
  waitingCount: number;
  estimateDisclaimer: string;
  items: Array<{
    appointmentId: string;
    tokenCode: string;
    patientId: string;
    patientsAhead: number;
    estimatedWaitMinutes: number;
    status: string;
  }>;
}

export const PATIENT_NAV: NavItem[] = [
  { label: 'Home', href: '/(app)/patient', icon: 'home' },
  { label: 'Doctors', href: '/(app)/patient/doctors', icon: 'search' },
  { label: 'Appointments', href: '/(app)/patient/appointments', icon: 'calendar-month' },
  { label: 'Queue', href: '/(app)/patient/queue', icon: 'groups' },
  { label: 'Prescriptions', href: '/(app)/patient/prescriptions', icon: 'medication' },
  { label: 'Lab Reports', href: '/(app)/patient/labs', icon: 'biotech' },
  { label: 'Follow-Ups', href: '/(app)/patient/followups', icon: 'event-repeat' },
  { label: 'Alerts', href: '/(app)/patient/notifications', icon: 'notifications' },
  { label: 'Profile', href: '/(app)/profile', icon: 'person' },
];

export default function PatientLiveQueueScreen() {
  const { user } = useAuth();
  const router = useRouter();
  const [activeAppt, setActiveAppt] = useState<ActiveAppointment | null>(null);
  const [snapshot, setSnapshot] = useState<QueueSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadQueue = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { appointments } = await apiRequest<{ appointments: ActiveAppointment[] }>(
        '/appointments'
      );
      const next =
        appointments.find((a) =>
          ['CONFIRMED', 'CHECKED_IN', 'WAITING', 'IN_CONSULTATION', 'RESCHEDULE_REQUESTED'].includes(
            a.status
          )
        ) ?? null;
      setActiveAppt(next);

      if (next) {
        const q = await apiRequest<{ queue: QueueSnapshot }>(
          `/queue/doctor/${next.doctor.id}?date=${encodeURIComponent(next.serviceDate)}`
        );
        setSnapshot(q.queue);
      } else {
        setSnapshot(null);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to sync live queue.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadQueue();
  }, [loadQueue]);

  const { connected, retryConnection } = useMediQSocket({
    onQueueUpdated: () => void loadQueue(),
    onAvailabilityChanged: () => void loadQueue(),
  });

  if (!user) return null;

  const myEntry = snapshot?.items.find((i) => i.appointmentId === activeAppt?.id);
  const progressPct =
    activeAppt?.status === 'IN_CONSULTATION'
      ? 100
      : myEntry
        ? Math.max(15, Math.min(95, 100 - myEntry.patientsAhead * 18))
        : 20;

  return (
    <AppShell
      portalLabel="Patient Portal"
      userName={user.fullName}
      userMeta={user.patientProfile?.mrn ? `ID: ${user.patientProfile.mrn}` : undefined}
      navItems={PATIENT_NAV}
      headerTitle="Live Queue Tracker"
      headerAction={
        <Button label="Refresh" variant="secondary" icon="refresh" onPress={loadQueue} />
      }
    >
      {!connected ? <OfflineBanner onRetry={retryConnection} /> : null}
      {loading ? <LoadingState message="Syncing live clinic queue..." /> : null}
      {error ? <ErrorState description={error} onRetry={loadQueue} /> : null}

      {!loading && !error && !activeAppt ? (
        <EmptyState
          icon="groups"
          title="No active queue today"
          description="Book an appointment to receive your Queue Token and live wait estimate."
          actionLabel="Find a Doctor"
          onAction={() => router.replace('/(app)/patient/doctors' as never)}
        />
      ) : null}

      {!loading && activeAppt && snapshot ? (
        <>
          {snapshot.availabilityStatus === 'UNAVAILABLE' ||
          snapshot.availabilityStatus === 'ON_BREAK' ? (
            <Card variant="warning">
              <StatusBadge
                label={
                  snapshot.availabilityStatus === 'ON_BREAK'
                    ? 'Doctor On Break'
                    : 'Doctor Temporarily Unavailable'
                }
                tone="error"
                icon="warning"
              />
              <Text style={styles.title}>
                {snapshot.doctorName} is currently{' '}
                {snapshot.availabilityStatus === 'ON_BREAK' ? 'on a scheduled break' : 'unavailable'}.
              </Text>
              <Text style={styles.body}>
                Confirmed Slot: {formatClinicTime(activeAppt.scheduledStart)} • Revised Estimate:{' '}
                {activeAppt.estimatedStartAt
                  ? formatClinicTime(activeAppt.estimatedStartAt)
                  : 'Time being updated'}
              </Text>
            </Card>
          ) : null}

          <Card variant="highlight">
            <View style={styles.rowBetween}>
              <View>
                <Text style={styles.kicker}>LIVE QUEUE TRACKER</Text>
                <Text style={styles.title}>
                  {snapshot.doctorName} • {snapshot.roomNumber}
                </Text>
              </View>
              <StatusBadge
                label={activeAppt.status.replace('_', ' ')}
                tone="teal"
                icon="hourglass-top"
              />
            </View>

            <View style={styles.metricsRow}>
              <View style={styles.metricBox}>
                <Text style={styles.metricLabel}>Your Token</Text>
                <Text style={styles.tokenLarge}>{activeAppt.queueToken?.tokenCode ?? '—'}</Text>
                <Text style={styles.metricSub}>
                  Now serving: {snapshot.currentServingToken ?? 'Waiting to start'}
                </Text>
              </View>

              <View style={styles.metricBox}>
                <Text style={styles.metricLabel}>Patients Ahead</Text>
                <Text style={styles.metricValue}>{myEntry?.patientsAhead ?? 0}</Text>
                <Text style={styles.metricSub}>In clinic queue</Text>
              </View>

              <View style={styles.metricBox}>
                <Text style={styles.metricLabel}>Est. Wait Time</Text>
                <Text style={styles.metricValue}>~{myEntry?.estimatedWaitMinutes ?? 0} min</Text>
                <Text style={styles.metricSub}>
                  Slot: {formatClinicTime(activeAppt.scheduledStart)}
                </Text>
              </View>
            </View>

            <View style={{ gap: 6 }}>
              <View style={styles.rowBetween}>
                <Text style={styles.metricSub}>Queue progress</Text>
                <Text style={styles.metricSub}>{progressPct}%</Text>
              </View>
              <View style={styles.progressTrack}>
                <View style={[styles.progressFill, { width: `${progressPct}%` }]} />
              </View>
            </View>

            <Text style={styles.disclaimer}>{snapshot.estimateDisclaimer}</Text>
          </Card>
        </>
      ) : null}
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
  kicker: { ...typography.labelSm, color: colors.primary },
  title: { ...typography.headlineMd, color: colors.textPrimary },
  body: { ...typography.bodyMd, color: colors.textPrimary },
  metricsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  metricBox: {
    flex: 1,
    minWidth: 160,
    backgroundColor: colors.surfaceLow,
    borderRadius: radii.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 4,
  },
  metricLabel: { ...typography.labelMd, color: colors.textSecondary },
  tokenLarge: { ...typography.monoLg, color: colors.primary },
  metricValue: { ...typography.headlineLg, color: colors.textPrimary },
  metricSub: { ...typography.bodySm, color: colors.textSecondary },
  progressTrack: {
    height: 10,
    borderRadius: radii.full,
    backgroundColor: colors.surfaceContainer,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: radii.full,
    backgroundColor: colors.primary,
  },
  disclaimer: { ...typography.bodySm, color: colors.textSecondary },
});
