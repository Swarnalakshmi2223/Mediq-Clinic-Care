import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { MaterialIcons } from '@expo/vector-icons';
import { AppShell, NavItem } from '@/design-system/components/AppShell';
import { Card } from '@/design-system/components/Card';
import { Button } from '@/design-system/components/Button';
import { StatusBadge } from '@/design-system/components/StatusBadge';
import { PageHeader, ResponsiveGrid } from '@/design-system/components/Layout';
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
  { label: 'Overview', href: '/(app)/patient', icon: 'dashboard' },
  { label: 'Doctors', href: '/(app)/patient/doctors', icon: 'search' },
  { label: 'Appointments', href: '/(app)/patient/appointments', icon: 'calendar-month' },
  { label: 'Live Queue', href: '/(app)/patient/queue', icon: 'groups' },
  { label: 'Medicines', href: '/(app)/patient/prescriptions', icon: 'medication' },
  { label: 'Lab Reports', href: '/(app)/patient/labs', icon: 'biotech' },
  { label: 'Follow-Ups', href: '/(app)/patient/followups', icon: 'event-repeat' },
  { label: 'Notifications', href: '/(app)/patient/notifications', icon: 'notifications' },
  { label: 'Settings', href: '/(app)/profile', icon: 'settings' },
];

const QUEUE_STAGES = [
  { key: 'CONFIRMED', label: 'Booked' },
  { key: 'CHECKED_IN', label: 'Checked In' },
  { key: 'WAITING', label: 'In Queue' },
  { key: 'IN_CONSULTATION', label: 'Consulting' },
] as const;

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
        ? Math.max(18, Math.min(95, 100 - myEntry.patientsAhead * 18))
        : 20;

  const activeStageIndex = Math.max(
    0,
    QUEUE_STAGES.findIndex((s) => s.key === activeAppt?.status)
  );

  return (
    <AppShell
      portalLabel="Patient Portal"
      userName={user.fullName}
      userMeta={user.patientProfile?.mrn ? `MRN: ${user.patientProfile.mrn}` : undefined}
      navItems={PATIENT_NAV}
      headerTitle="Live Queue Tracker"
    >
      <PageHeader
        title="Live Clinic Queue"
        subtitle="Real-time token progression, wait estimate, and doctor availability status."
        badge={
          <StatusBadge
            label={connected ? 'Live Synced' : 'Reconnecting'}
            tone={connected ? 'teal' : 'warning'}
            icon={connected ? 'wifi' : 'wifi-off'}
          />
        }
        actions={
          <Button label="Refresh Queue" variant="secondary" size="sm" icon="refresh" onPress={loadQueue} />
        }
      />

      {!connected ? <OfflineBanner onRetry={retryConnection} /> : null}
      {loading ? <LoadingState message="Syncing live clinic queue..." /> : null}
      {error ? <ErrorState description={error} onRetry={loadQueue} /> : null}

      {!loading && !error && !activeAppt ? (
        <EmptyState
          icon="groups"
          title="No active consultation queue"
          description="Book a clinic consultation to receive an automatic Queue Token and live wait time."
          actionLabel="Find a Doctor"
          onAction={() => router.replace('/(app)/patient/doctors' as never)}
        />
      ) : null}

      {!loading && activeAppt && snapshot ? (
        <>
          {snapshot.availabilityStatus === 'UNAVAILABLE' ||
          snapshot.availabilityStatus === 'ON_BREAK' ? (
            <Card variant="warning">
              <View style={styles.rowBetween}>
                <StatusBadge
                  label={
                    snapshot.availabilityStatus === 'ON_BREAK'
                      ? 'Doctor On Scheduled Break'
                      : 'Doctor Temporarily Unavailable'
                  }
                  tone="error"
                  icon="warning"
                />
                <Text style={styles.warnMeta}>
                  Confirmed: {formatClinicTime(activeAppt.scheduledStart)} → Est:{' '}
                  {activeAppt.estimatedStartAt
                    ? formatClinicTime(activeAppt.estimatedStartAt)
                    : 'Updating'}
                </Text>
              </View>
              <Text style={styles.body}>
                {snapshot.doctorName} ({snapshot.roomNumber}) stepped away temporarily. Your confirmed queue position remains reserved.
              </Text>
            </Card>
          ) : null}

          <Card variant="highlight">
            <View style={styles.rowBetween}>
              <View style={{ gap: 2 }}>
                <Text style={styles.kicker}>ACTIVE CONSULTATION TOKEN</Text>
                <Text style={styles.title}>
                  {snapshot.doctorName} • {snapshot.specialty}
                </Text>
                <Text style={styles.sub}>
                  {snapshot.roomNumber} • Service Date {activeAppt.serviceDate}
                </Text>
              </View>
              <StatusBadge
                label={activeAppt.status.replace('_', ' ')}
                tone={activeAppt.status === 'IN_CONSULTATION' ? 'success' : 'teal'}
                icon="hourglass-top"
              />
            </View>

            <ResponsiveGrid columnsDesktop={3} columnsTablet={3} columnsMobile={1}>
              <View style={[styles.metricBox, styles.metricHighlight]}>
                <Text style={styles.metricLabel}>Your Token</Text>
                <Text style={styles.tokenLarge}>{activeAppt.queueToken?.tokenCode ?? '—'}</Text>
                <Text style={styles.metricSub}>
                  Now serving: {snapshot.currentServingToken ?? 'Waiting to call'}
                </Text>
              </View>

              <View style={styles.metricBox}>
                <Text style={styles.metricLabel}>Patients Ahead</Text>
                <Text style={styles.metricValue}>{myEntry?.patientsAhead ?? 0}</Text>
                <Text style={styles.metricSub}>Active clinic waiting line</Text>
              </View>

              <View style={styles.metricBox}>
                <Text style={styles.metricLabel}>Est. Wait Time</Text>
                <Text style={styles.metricValue}>~{myEntry?.estimatedWaitMinutes ?? 0} min</Text>
                <Text style={styles.metricSub}>
                  Slot time: {formatClinicTime(activeAppt.scheduledStart)}
                </Text>
              </View>
            </ResponsiveGrid>

            {/* Clean Stepper */}
            <View style={styles.stepperWrap}>
              <View style={styles.rowBetween}>
                <Text style={styles.metricLabel}>Visit Progress</Text>
                <Text style={styles.progressPctText}>{progressPct}%</Text>
              </View>
              <View style={styles.progressTrack}>
                <View style={[styles.progressFill, { width: `${progressPct}%` }]} />
              </View>
              <View style={styles.stageRow}>
                {QUEUE_STAGES.map((stage, idx) => {
                  const done = idx <= activeStageIndex;
                  return (
                    <View key={stage.key} style={styles.stageChip}>
                      <MaterialIcons
                        name={done ? 'check-circle' : 'radio-button-unchecked'}
                        size={14}
                        color={done ? colors.primary : colors.outline}
                      />
                      <Text
                        style={[
                          styles.stageLabel,
                          done && { color: colors.textPrimary, fontWeight: '600' },
                        ]}
                      >
                        {stage.label}
                      </Text>
                    </View>
                  );
                })}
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
  body: { ...typography.bodyMd, color: colors.onWarningContainer },
  sub: { ...typography.bodySm, color: colors.textSecondary },
  warnMeta: { ...typography.labelMd, color: colors.onWarningContainer },
  metricBox: {
    flex: 1,
    backgroundColor: colors.surfaceMuted,
    borderRadius: radii.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 4,
  },
  metricHighlight: {
    backgroundColor: colors.primarySoft,
    borderColor: colors.infoBorder,
  },
  metricLabel: { ...typography.labelSm, color: colors.textSecondary },
  tokenLarge: { ...typography.monoLg, color: colors.primary },
  metricValue: { ...typography.headlineLg, color: colors.textPrimary },
  metricSub: { ...typography.bodySm, color: colors.textSecondary },
  stepperWrap: {
    gap: spacing.sm,
    paddingTop: spacing.xs,
  },
  progressPctText: {
    ...typography.labelSm,
    color: colors.primary,
  },
  progressTrack: {
    height: 8,
    borderRadius: radii.full,
    backgroundColor: colors.surfaceHover,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: radii.full,
    backgroundColor: colors.primary,
  },
  stageRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingTop: 4,
  },
  stageChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  stageLabel: {
    ...typography.bodySm,
    color: colors.outline,
  },
  disclaimer: {
    ...typography.bodySm,
    color: colors.outline,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.sm,
  },
});
