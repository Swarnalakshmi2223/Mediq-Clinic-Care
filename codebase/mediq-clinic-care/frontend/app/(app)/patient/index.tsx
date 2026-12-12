import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AppShell } from '@/design-system/components/AppShell';
import { Card } from '@/design-system/components/Card';
import { Button } from '@/design-system/components/Button';
import { StatusBadge } from '@/design-system/components/StatusBadge';
import {
  FocusBanner,
  PageHeader,
  ResponsiveGrid,
  SplitRow,
} from '@/design-system/components/Layout';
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

function getAppointmentTimestamp(appointment: AppointmentItem) {
  const scheduled = Date.parse(appointment.scheduledStart);
  if (!Number.isNaN(scheduled)) return scheduled;
  return Date.parse(`${appointment.serviceDate}T00:00:00`);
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

  const sortedAppointments = [...appointments].sort(
    (a, b) => getAppointmentTimestamp(a) - getAppointmentTimestamp(b)
  );
  const activeAppt = sortedAppointments.find((a) =>
    ['CONFIRMED', 'CHECKED_IN', 'WAITING', 'IN_CONSULTATION', 'RESCHEDULE_REQUESTED'].includes(
      a.status
    )
  );
  const delayedAppt = sortedAppointments.find(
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
        ? Math.max(18, Math.min(95, 100 - queueEntry.patientsAhead * 18))
        : 20;

  return (
    <AppShell
      portalLabel="Patient Portal"
      userName={user.fullName}
      userMeta={user.patientProfile?.mrn ? `MRN: ${user.patientProfile.mrn}` : undefined}
      navItems={PATIENT_NAV.map((n) =>
        n.href === '/(app)/notifications'
          ? { ...n, badgeCount: unreadCount }
          : n.href === '/(app)/patient/labs'
            ? { ...n, badgeCount: readyLabsCount }
            : n
      )}
      headerTitle="Dashboard"
      notificationCount={unreadCount}
      sidebarFooter={
        <View style={{ gap: 2 }}>
          <Text style={styles.helpTitle}>Clinic Help Desk</Text>
          <Text style={styles.helpSub}>Front desk ext. 402 • Mon–Sat</Text>
        </View>
      }
    >
      {!connected ? <OfflineBanner onRetry={retryConnection} /> : null}

      <PageHeader
        title={`Good day, ${user.fullName.split(' ')[0]}`}
        subtitle={`MRN ${user.patientProfile?.mrn ?? 'Pending'} • Live queue tokens, daily medicine schedule, and lab results`}
        badge={
          <StatusBadge
            label={connected ? 'Live Queue Synced' : 'Reconnecting'}
            tone={connected ? 'teal' : 'warning'}
            icon={connected ? 'wifi' : 'wifi-off'}
          />
        }
        actions={
          <Button
            label="Book Appointment"
            icon="add-circle-outline"
            size="sm"
            onPress={() => router.push('/(app)/patient/doctors' as never)}
          />
        }
      />

      {!loading ? (
        <FocusBanner
          icon={delayedAppt ? 'warning-amber' : activeAppt ? 'event' : 'event-available'}
          eyebrow={delayedAppt ? 'Action needed' : activeAppt ? 'Next up' : 'Plan your care'}
          title={
            delayedAppt
              ? `${delayedAppt.doctor.user.fullName} has a schedule update`
              : activeAppt
                ? `${activeAppt.doctor.user.fullName} · ${formatClinicTime(activeAppt.scheduledStart)}`
                : 'No appointment booked yet'
          }
          detail={
            delayedAppt
              ? 'Review the delay notice below and choose whether to keep waiting or request a new slot.'
              : activeAppt
                ? `${activeAppt.doctor.specialty} · ${activeAppt.status.replace('_', ' ')}`
                : 'Find a doctor and choose a time slot to receive a live queue token.'
          }
          tone={delayedAppt ? 'warning' : activeAppt ? 'primary' : 'teal'}
          action={
            <Button
              label={activeAppt ? 'View appointment' : 'Find a doctor'}
              variant={delayedAppt ? 'warning' : 'primary'}
              size="sm"
              onPress={() =>
                router.push(
                  (activeAppt ? '/(app)/patient/appointments' : '/(app)/patient/doctors') as never
                )
              }
            />
          }
        />
      ) : null}

      {loading ? <LoadingState message="Loading your clinic dashboard..." /> : null}
      {error ? <ErrorState description={error} onRetry={loadDashboard} /> : null}

      {!loading && delayedAppt ? (
        <Card variant="warning">
          <View style={styles.rowBetween}>
            <StatusBadge
              label={`Doctor Unavailable (${delayedAppt.delayReasonLabel ?? 'Delay'})`}
              tone="error"
              icon="warning"
            />
            <Text style={styles.delayMeta}>
              Confirmed: {formatClinicTime(delayedAppt.scheduledStart)} → Est:{' '}
              {delayedAppt.estimatedStartAt
                ? formatClinicTime(delayedAppt.estimatedStartAt)
                : 'Updating'}
            </Text>
          </View>
          <View style={{ gap: 4 }}>
            <Text style={styles.cardTitle}>
              Schedule Delay Notice • {delayedAppt.doctor.user.fullName}
            </Text>
            <Text style={styles.body}>
              Your confirmed slot remains preserved. Current preference:{' '}
              {delayedAppt.patientDelayChoice.replace('_', ' ')}.
            </Text>
          </View>
          <View style={styles.actionRow}>
            <Button
              label="Continue Waiting"
              size="sm"
              loading={busyId === delayedAppt.id}
              onPress={() => void handleDelayChoice(delayedAppt.id, 'CONTINUE_WAITING')}
            />
            <Button
              label="Request Reschedule"
              variant="secondary"
              size="sm"
              loading={busyId === delayedAppt.id}
              onPress={() => void handleDelayChoice(delayedAppt.id, 'RESCHEDULE_REQUESTED')}
            />
          </View>
        </Card>
      ) : null}

      {/* Top Hero Row: Symmetrical Equal Height 7:5 Split */}
      {!loading && activeAppt ? (
        <SplitRow
          leftWeight={7}
          rightWeight={5}
          left={
            <Card variant="highlight" fullHeight style={styles.justifyCard}>
              <View style={styles.cardTopGap}>
                <View style={styles.rowBetween}>
                  <View style={{ gap: 2 }}>
                    <Text style={styles.kicker}>LIVE QUEUE TRACKER</Text>
                    <Text style={styles.sectionHeading}>Current Consultation Turn</Text>
                  </View>
                  <StatusBadge
                    label={activeAppt.status.replace('_', ' ')}
                    tone="info"
                    icon="hourglass-top"
                  />
                </View>

                <ResponsiveGrid columnsDesktop={3} columnsTablet={3} columnsMobile={1}>
                  <View style={[styles.metricBox, styles.metricAccent]}>
                    <Text style={styles.metricLabel}>Your Token</Text>
                    <Text style={styles.tokenLarge}>{activeAppt.queueToken?.tokenCode ?? '—'}</Text>
                    <Text style={styles.sub}>
                      Serving: {queueSnapshot?.currentServingToken ?? 'Waiting'}
                    </Text>
                  </View>
                  <View style={styles.metricBox}>
                    <Text style={styles.metricLabel}>Ahead of You</Text>
                    <Text style={styles.metricVal}>{queueEntry?.patientsAhead ?? 0}</Text>
                    <Text style={styles.sub}>Patients waiting</Text>
                  </View>
                  <View style={styles.metricBox}>
                    <Text style={styles.metricLabel}>Est. Wait</Text>
                    <Text style={styles.metricVal}>~{queueEntry?.estimatedWaitMinutes ?? 0}m</Text>
                    <Text style={styles.sub}>Live estimate</Text>
                  </View>
                </ResponsiveGrid>

                <View style={styles.progressWrap}>
                  <View style={styles.rowBetween}>
                    <Text style={styles.sub}>Queue progression</Text>
                    <Text style={styles.progressPct}>{progressPct}%</Text>
                  </View>
                  <View style={styles.progressTrack}>
                    <View style={[styles.progressFill, { width: `${progressPct}%` }]} />
                  </View>
                </View>
              </View>

              <Button
                label="Open Full Queue View"
                variant="secondary"
                size="sm"
                icon="groups"
                onPress={() => router.replace('/(app)/patient/queue' as never)}
              />
            </Card>
          }
          right={
            <Card fullHeight style={styles.justifyCard}>
              <View style={styles.cardTopGap}>
                <View style={styles.rowBetween}>
                  <View style={{ gap: 2 }}>
                    <Text style={styles.kicker}>NEXT APPOINTMENT</Text>
                    <Text style={styles.sectionHeading}>
                      {activeAppt.serviceDate} • {formatClinicTime(activeAppt.scheduledStart)}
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

                <View style={styles.detailLine}>
                  <Text style={styles.metricLabel}>Visit Reason</Text>
                  <Text style={styles.body}>{activeAppt.visitReason}</Text>
                </View>
              </View>

              <Button
                label="Manage Appointments"
                variant="secondary"
                size="sm"
                icon="calendar-month"
                onPress={() => router.push('/(app)/patient/appointments' as never)}
              />
            </Card>
          }
        />
      ) : !loading ? (
        <EmptyState
          icon="event-available"
          title="No active appointments scheduled"
          description="Choose a clinic doctor and time slot to receive an instant Queue Token."
          actionLabel="Find a Doctor"
          onAction={() => router.push('/(app)/patient/doctors' as never)}
        />
      ) : null}

      {/* Bottom Row: Symmetrical Equal Height 7:5 Split */}
      {!loading ? (
        <SplitRow
          leftWeight={7}
          rightWeight={5}
          left={
            <Card fullHeight style={styles.justifyCard}>
              <View style={styles.cardTopGap}>
                <View style={styles.rowBetween}>
                  <View style={{ gap: 2 }}>
                    <Text style={styles.sectionHeading}>Today&apos;s Medicine Reminders</Text>
                    <Text style={styles.sub}>
                      {takenCount} of {schedules.length} dose(s) logged today
                    </Text>
                  </View>
                  <Button
                    label="Full Schedule"
                    variant="tertiary"
                    size="sm"
                    onPress={() => router.replace('/(app)/patient/prescriptions' as never)}
                  />
                </View>

                {schedules.length === 0 ? (
                  <View style={styles.softBox}>
                    <Text style={styles.sub}>No medicine doses scheduled for today.</Text>
                  </View>
                ) : (
                  <View style={{ gap: spacing.sm }}>
                    {schedules.slice(0, 4).map((s) => (
                      <View key={s.id} style={styles.medRow}>
                        <View style={styles.timePill}>
                          <Text style={styles.timePillText}>{s.scheduledTimeLocal}</Text>
                        </View>
                        <View style={styles.flexOne}>
                          <Text numberOfLines={1} style={styles.medTitle}>
                            {s.medicineName} ({s.dosage})
                          </Text>
                          {s.instructions ? (
                            <Text numberOfLines={1} style={styles.sub}>
                              {s.instructions}
                            </Text>
                          ) : null}
                        </View>
                        {s.todayLog ? (
                          <StatusBadge
                            label={s.todayLog.status}
                            tone={s.todayLog.status === 'TAKEN' ? 'success' : 'neutral'}
                            icon={s.todayLog.status === 'TAKEN' ? 'check-circle' : 'remove-circle'}
                          />
                        ) : (
                          <View style={styles.actionRow}>
                            <Button
                              label="Taken"
                              size="sm"
                              loading={busyId === s.id}
                              onPress={() => void handleMarkDose(s.id, 'TAKEN')}
                            />
                            <Button
                              label="Skip"
                              variant="secondary"
                              size="sm"
                              onPress={() => void handleMarkDose(s.id, 'SKIPPED')}
                            />
                          </View>
                        )}
                      </View>
                    ))}
                  </View>
                )}
              </View>
            </Card>
          }
          right={
            <Card fullHeight style={styles.justifyCard}>
              <View style={styles.cardTopGap}>
                <Text style={styles.sectionHeading}>Lab Reports & Follow-Ups</Text>

                <View style={styles.softBox}>
                  <View style={styles.rowBetween}>
                    <Text style={styles.medTitle}>Lab Reports</Text>
                    <StatusBadge
                      label={`${readyLabsCount} Ready`}
                      tone={readyLabsCount > 0 ? 'success' : 'neutral'}
                      icon="biotech"
                    />
                  </View>
                  <Text style={styles.sub}>
                    {labs.length} total test request(s). Open ready reports for downloads and plain-language summaries.
                  </Text>
                  <Button
                    label="Open Lab Reports"
                    variant="secondary"
                    size="sm"
                    icon="biotech"
                    onPress={() => router.replace('/(app)/patient/labs' as never)}
                  />
                </View>

                <View style={styles.softBox}>
                  <View style={styles.rowBetween}>
                    <Text style={styles.medTitle}>Follow-Up Visits</Text>
                    <StatusBadge
                      label={`${openFollowUps.length} Open`}
                      tone={openFollowUps.length > 0 ? 'info' : 'neutral'}
                      icon="event-repeat"
                    />
                  </View>
                  <Text style={styles.sub}>
                    {openFollowUps.length > 0
                      ? `Recommended window: ${openFollowUps[0].recommendedWindow}`
                      : 'No pending follow-up visits recommended.'}
                  </Text>
                  <Button
                    label="View Follow-Ups"
                    variant="secondary"
                    size="sm"
                    icon="event-repeat"
                    onPress={() => router.replace('/(app)/patient/followups' as never)}
                  />
                </View>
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
  justifyCard: {
    justifyContent: 'space-between',
  },
  cardTopGap: {
    gap: spacing.md,
  },
  actionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    alignItems: 'center',
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  sectionHeading: { ...typography.headlineMd, color: colors.textPrimary },
  kicker: { ...typography.labelSm, color: colors.primary },
  cardTitle: { ...typography.headlineSm, color: colors.textPrimary },
  body: { ...typography.bodyMd, color: colors.textPrimary },
  sub: { ...typography.bodySm, color: colors.textSecondary },
  delayMeta: { ...typography.labelMd, color: colors.onWarningContainer },
  helpTitle: { fontSize: 13, fontWeight: '600', color: '#0F172A' },
  helpSub: { fontSize: 12, color: '#64748B' },
  metricBox: {
    backgroundColor: colors.surfaceMuted,
    borderRadius: radii.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 2,
  },
  metricAccent: {
    backgroundColor: colors.primarySoft,
    borderColor: colors.infoBorder,
  },
  metricLabel: { ...typography.labelSm, color: colors.textSecondary },
  tokenLarge: { ...typography.monoLg, color: colors.primary },
  metricVal: { ...typography.headlineLg, color: colors.textPrimary },
  progressWrap: { gap: 6 },
  progressPct: { ...typography.labelSm, color: colors.primary },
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
  softBox: {
    padding: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
    gap: spacing.sm,
  },
  detailLine: {
    gap: 2,
  },
  medRow: {
    padding: 12,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.sm + 2,
  },
  timePill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radii.sm,
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: colors.infoBorder,
  },
  timePillText: {
    ...typography.monoMd,
    color: colors.primary,
    fontSize: 13,
  },
  flexOne: { flex: 1, minWidth: 150, gap: 2 },
  medTitle: { ...typography.titleMd, color: colors.textPrimary },
});
