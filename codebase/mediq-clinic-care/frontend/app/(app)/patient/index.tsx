import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AppShell } from '@/design-system/components/AppShell';
import { Card } from '@/design-system/components/Card';
import { Button } from '@/design-system/components/Button';
import { StatusBadge } from '@/design-system/components/StatusBadge';
import { SplitRow } from '@/design-system/components/Layout';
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
import { formatClinicTime, getClinicTodayDate } from '@/lib/dateUtils';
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
  waitingCount: number;
  items: Array<{
    appointmentId: string;
    patientsAhead: number;
    estimatedWaitMinutes: number;
  }>;
}

interface LabRequestSummary {
  id: string;
  testName: string;
  status: string;
}

interface FollowUpSummary {
  id: string;
  recommendedWindow: string;
  status: string;
}

export default function PatientDashboardScreen() {
  const { user } = useAuth();
  const router = useRouter();

  const [appointments, setAppointments] = useState<AppointmentItem[]>([]);
  const [schedules, setSchedules] = useState<ScheduleItem[]>([]);
  const [labs, setLabs] = useState<LabRequestSummary[]>([]);
  const [followUps, setFollowUps] = useState<FollowUpSummary[]>([]);
  const [queueSnapshot, setQueueSnapshot] = useState<QueueSnapshot | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const today = getClinicTodayDate();

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [apptRes, schedRes, notifRes, labRes, fuRes] = await Promise.all([
        apiRequest<{ appointments: AppointmentItem[] }>('/appointments'),
        apiRequest<{ schedules: ScheduleItem[] }>(`/medicine-schedules?date=${today}`),
        apiRequest<{ unreadCount: number }>('/notifications'),
        apiRequest<{ labRequests: LabRequestSummary[] }>('/lab-requests'),
        apiRequest<{ followUps: FollowUpSummary[] }>('/follow-ups'),
      ]);
      setAppointments(apptRes.appointments);
      setSchedules(schedRes.schedules);
      setUnreadCount(notifRes.unreadCount);
      setLabs(labRes.labRequests);
      setFollowUps(fuRes.followUps);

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
  const readyLabsCount = labs.filter((l) => l.status === 'READY').length;
  const openFollowUps = followUps.filter((f) => f.status === 'RECOMMENDED');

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

  const handleMarkDose = async (
    scheduleId: string,
    status: 'TAKEN' | 'SKIPPED'
  ) => {
    setBusyId(scheduleId);
    try {
      await apiRequest('/medicine-logs', {
        method: 'POST',
        body: JSON.stringify({
          medicineScheduleId: scheduleId,
          scheduledForDate: today,
          status,
        }),
      });
      await loadDashboard();
    } finally {
      setBusyId(null);
    }
  };

  const takenCount = schedules.filter((s) => s.todayLog?.status === 'TAKEN').length;
  const progressPct =
    activeAppt?.status === 'IN_CONSULTATION'
      ? 100
      : queueEntry
        ? Math.max(15, Math.min(95, 100 - queueEntry.patientsAhead * 18))
        : 20;

  return (
    <AppShell
      portalLabel="Patient Portal"
      userName={user.fullName}
      userMeta={user.patientProfile?.mrn ? `ID: ${user.patientProfile.mrn}` : undefined}
      navItems={PATIENT_NAV.map((n) =>
        n.href === '/(app)/patient/notifications'
          ? { ...n, badgeCount: unreadCount }
          : n.href === '/(app)/patient/labs'
            ? { ...n, badgeCount: readyLabsCount }
            : n
      )}
      headerTitle="Patient Dashboard"
      headerAction={
        <Button
          label="Book Appointment"
          icon="add-circle"
          onPress={() => router.push('/(app)/patient/doctors' as never)}
        />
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
        <View style={styles.flexOne}>
          <Text style={styles.greeting}>Good day, {user.fullName.split(' ')[0]}</Text>
          <Text style={styles.sub}>
            MRN {user.patientProfile?.mrn ?? 'Pending'} • Live clinic queue, medication schedule, and lab updates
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

      {/* Doctor Delay Alert Banner (Feature C) */}
      {!loading && delayedAppt ? (
        <Card variant="warning">
          <View style={styles.greetingRow}>
            <StatusBadge
              label={`Doctor Unavailable (${delayedAppt.delayReasonLabel ?? 'Delay'})`}
              tone="error"
              icon="warning"
            />
            <Text style={styles.delayMeta}>
              Original (Confirmed): {formatClinicTime(delayedAppt.scheduledStart)} → Revised Estimate:{' '}
              {delayedAppt.estimatedStartAt
                ? formatClinicTime(delayedAppt.estimatedStartAt)
                : 'Time being updated'}
            </Text>
          </View>
          <Text style={styles.cardTitle}>
            Appointment Delay Update • {delayedAppt.doctor.user.fullName}
          </Text>
          <Text style={styles.body}>
            Your confirmed slot remains preserved. Status: {delayedAppt.patientDelayChoice.replace('_', ' ')}.
          </Text>
          <View style={styles.actionRow}>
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

      {/* Top Stitch Row (7 cols Live Queue + 5 cols Upcoming Appointment) */}
      {!loading && activeAppt ? (
        <SplitRow
          leftWeight={7}
          rightWeight={5}
          left={
            <Card variant="highlight">
              <View style={styles.greetingRow}>
                <View>
                  <Text style={styles.kicker}>LIVE QUEUE TRACKER</Text>
                  <Text style={styles.sectionHeading}>Your Consultation Turn</Text>
                </View>
                <StatusBadge
                  label={activeAppt.status.replace('_', ' ')}
                  tone="info"
                  icon="hourglass-top"
                />
              </View>

              <View style={styles.metricsRow}>
                <View style={styles.metricBox}>
                  <Text style={styles.metricLabel}>Your Token</Text>
                  <Text style={styles.tokenLarge}>{activeAppt.queueToken?.tokenCode ?? '—'}</Text>
                  <Text style={styles.sub}>
                    Now serving: {queueSnapshot?.currentServingToken ?? 'Waiting'}
                  </Text>
                </View>
                <View style={styles.metricBox}>
                  <Text style={styles.metricLabel}>Patients Ahead</Text>
                  <Text style={styles.metricVal}>{queueEntry?.patientsAhead ?? 0}</Text>
                  <Text style={styles.sub}>In waiting queue</Text>
                </View>
                <View style={styles.metricBox}>
                  <Text style={styles.metricLabel}>Est. Wait Time</Text>
                  <Text style={styles.metricVal}>~{queueEntry?.estimatedWaitMinutes ?? 0} min</Text>
                  <Text style={styles.sub}>Live estimate</Text>
                </View>
              </View>

              <View style={styles.progressWrap}>
                <View style={styles.greetingRow}>
                  <Text style={styles.sub}>Queue progress</Text>
                  <Text style={styles.sub}>{progressPct}%</Text>
                </View>
                <View style={styles.progressTrack}>
                  <View style={[styles.progressFill, { width: `${progressPct}%` }]} />
                </View>
              </View>

              <Button
                label="Open Live Queue View"
                variant="secondary"
                icon="groups"
                onPress={() => router.replace('/(app)/patient/queue' as never)}
              />
            </Card>
          }
          right={
            <Card>
              <View style={styles.greetingRow}>
                <View>
                  <Text style={styles.kicker}>UPCOMING APPOINTMENT</Text>
                  <Text style={styles.sectionHeading}>
                    {activeAppt.serviceDate}, {formatClinicTime(activeAppt.scheduledStart)}
                  </Text>
                </View>
                <StatusBadge label="Confirmed" tone="success" icon="check-circle" />
              </View>

              <View style={styles.softBox}>
                <Text style={styles.medTitle}>{activeAppt.doctor.user.fullName}</Text>
                <Text style={styles.sub}>
                  {activeAppt.doctor.specialty} • {activeAppt.doctor.roomNumber}
                </Text>
              </View>

              <View style={{ gap: 2 }}>
                <Text style={styles.metricLabel}>Visit Reason</Text>
                <Text style={styles.body}>{activeAppt.visitReason}</Text>
              </View>

              <View style={styles.actionRow}>
                <Button
                  label="Manage Appointments"
                  variant="secondary"
                  onPress={() => router.push('/(app)/patient/appointments' as never)}
                />
              </View>
            </Card>
          }
        />
      ) : !loading ? (
        <EmptyState
          icon="event-busy"
          title="No active appointments"
          description="Book a consultation to receive your live Queue Token."
          actionLabel="Find a Doctor"
          onAction={() => router.push('/(app)/patient/doctors' as never)}
        />
      ) : null}

      {/* Bottom Stitch Row (7 cols Today's Medicines + 5 cols Labs & Follow-Ups) */}
      {!loading ? (
        <SplitRow
          leftWeight={7}
          rightWeight={5}
          left={
            <Card>
              <View style={styles.greetingRow}>
                <View>
                  <Text style={styles.sectionHeading}>Today&apos;s Medicine Reminders</Text>
                  <Text style={styles.sub}>
                    {takenCount} of {schedules.length} doses completed today
                  </Text>
                </View>
                <Button
                  label="Full Schedule"
                  variant="tertiary"
                  onPress={() => router.replace('/(app)/patient/prescriptions' as never)}
                />
              </View>

              {schedules.length === 0 ? (
                <Text style={styles.sub}>No medicine doses scheduled today.</Text>
              ) : (
                schedules.slice(0, 4).map((s) => (
                  <View key={s.id} style={styles.medRow}>
                    <View style={styles.flexOne}>
                      <Text style={styles.medTitle}>
                        {s.medicineName} ({s.dosage})
                      </Text>
                      <Text style={styles.sub}>
                        Due {s.scheduledTimeLocal} {s.instructions ? `• ${s.instructions}` : ''}
                      </Text>
                    </View>
                    {s.todayLog ? (
                      <StatusBadge label={s.todayLog.status} tone="success" icon="check-circle" />
                    ) : (
                      <View style={styles.actionRow}>
                        <Button
                          label="Mark as Taken"
                          loading={busyId === s.id}
                          onPress={() => void handleMarkDose(s.id, 'TAKEN')}
                        />
                        <Button
                          label="Skip"
                          variant="secondary"
                          onPress={() => void handleMarkDose(s.id, 'SKIPPED')}
                        />
                      </View>
                    )}
                  </View>
                ))
              )}
            </Card>
          }
          right={
            <Card>
              <Text style={styles.sectionHeading}>Lab Reports & Follow-Ups</Text>
              <View style={styles.softBox}>
                <Text style={styles.medTitle}>Lab Reports ({labs.length})</Text>
                <Text style={styles.sub}>
                  {readyLabsCount} report(s) ready to view and download
                </Text>
                <Button
                  label="View Lab Reports"
                  variant="secondary"
                  icon="biotech"
                  onPress={() => router.replace('/(app)/patient/labs' as never)}
                />
              </View>

              <View style={styles.softBox}>
                <Text style={styles.medTitle}>
                  Follow-Up Recommendations ({openFollowUps.length})
                </Text>
                <Text style={styles.sub}>
                  {openFollowUps.length > 0
                    ? `Recommended: ${openFollowUps[0].recommendedWindow}`
                    : 'No pending follow-up recommendations'}
                </Text>
                <Button
                  label="Book Follow-Up"
                  variant="secondary"
                  icon="event-repeat"
                  onPress={() => router.replace('/(app)/patient/followups' as never)}
                />
              </View>
            </Card>
          }
        />
      ) : null}
    </AppShell>
  );
}

const styles = StyleSheet.create({
  guard: { flex: 1, justifyContent: 'center', padding: spacing.lg, backgroundColor: colors.surface },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  greetingRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  greeting: { ...typography.headlineLg, color: colors.textPrimary },
  sectionHeading: { ...typography.headlineMd, color: colors.textPrimary },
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
    minWidth: 130,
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
  progressWrap: { gap: 6 },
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
  softBox: {
    padding: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceLow,
    borderWidth: 1,
    borderColor: colors.border,
    gap: spacing.sm,
  },
  medRow: {
    padding: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceLow,
    borderWidth: 1,
    borderColor: colors.border,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  flexOne: { flex: 1, minWidth: 180 },
  medTitle: { ...typography.titleMd, color: colors.textPrimary },
});
