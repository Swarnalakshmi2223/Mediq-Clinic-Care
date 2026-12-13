import React, { useCallback, useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AppShell } from '@/design-system/components/AppShell';
import { Card } from '@/design-system/components/Card';
import { Button } from '@/design-system/components/Button';
import { StatusBadge } from '@/design-system/components/StatusBadge';
import { ConfirmModal } from '@/design-system/components/ConfirmModal';
import { PageHeader, ResponsiveGrid, SectionTabs } from '@/design-system/components/Layout';
import { EmptyState, ErrorState, LoadingState } from '@/design-system/components/StateViews';
import { colors, radii, spacing, typography } from '@/design-system/tokens';
import { useAuth } from '@/features/auth/AuthContext';
import { apiRequest, ApiError } from '@/lib/api';
import { useMediQSocket } from '@/lib/useMediQSocket';
import { formatClinicTime, getUpcomingClinicDates } from '@/lib/dateUtils';
import { PATIENT_NAV } from './queue';

interface AppointmentRecord {
  id: string;
  serviceDate: string;
  scheduledStart: string;
  estimatedStartAt?: string | null;
  delayMinutes: number;
  delayReasonLabel?: string | null;
  visitReason: string;
  status: string;
  doctor: {
    id: string;
    specialty: string;
    roomNumber: string;
    user: { fullName: string };
  };
  queueToken?: { tokenCode: string; status: string } | null;
}

interface SlotOption {
  startTimeIso: string;
  label: string;
  available: boolean;
}

const ACTIVE_STATUSES = [
  'PENDING',
  'CONFIRMED',
  'CHECKED_IN',
  'WAITING',
  'IN_CONSULTATION',
  'RESCHEDULE_REQUESTED',
];

function getAppointmentTimestamp(appointment: AppointmentRecord) {
  const scheduled = Date.parse(appointment.scheduledStart);
  if (!Number.isNaN(scheduled)) return scheduled;
  return Date.parse(`${appointment.serviceDate}T00:00:00`);
}

export default function PatientAppointmentsScreen() {
  const { user } = useAuth();
  const router = useRouter();
  const [appointments, setAppointments] = useState<AppointmentRecord[]>([]);
  const [filterTab, setFilterTab] = useState<'active' | 'history' | 'all'>('active');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [cancelTargetId, setCancelTargetId] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);

  const dateChoices = getUpcomingClinicDates(7);
  const [reschedAppt, setReschedAppt] = useState<AppointmentRecord | null>(null);
  const [reschedDate, setReschedDate] = useState(dateChoices[1].dateStr);
  const [reschedSlots, setReschedSlots] = useState<SlotOption[]>([]);
  const [reschedSlotIso, setReschedSlotIso] = useState('');
  const [reschedBusy, setReschedBusy] = useState(false);

  const loadAppointments = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{ appointments: AppointmentRecord[] }>('/appointments');
      setAppointments(res.appointments);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load appointments.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAppointments();
  }, [loadAppointments]);

  useMediQSocket({
    onQueueUpdated: () => void loadAppointments(),
    onAvailabilityChanged: () => void loadAppointments(),
    onNotification: () => void loadAppointments(),
  });

  const loadSlotsForReschedule = useCallback(async (doctorId: string, dateStr: string) => {
    try {
      const res = await apiRequest<{ slots: SlotOption[] }>(
        `/appointment-slots?doctorId=${encodeURIComponent(doctorId)}&date=${encodeURIComponent(dateStr)}`
      );
      setReschedSlots(res.slots.filter((s) => s.available));
      setReschedSlotIso('');
    } catch {
      setReschedSlots([]);
    }
  }, []);

  if (!user) return null;

  const confirmCancel = async () => {
    if (!cancelTargetId) return;
    setCancelling(true);
    try {
      await apiRequest(`/appointments/${cancelTargetId}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Cancelled by patient' }),
      });
      setCancelTargetId(null);
      await loadAppointments();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to cancel appointment.');
    } finally {
      setCancelling(false);
    }
  };

  const submitReschedule = async () => {
    if (!reschedAppt || !reschedSlotIso) return;
    setReschedBusy(true);
    setError(null);
    try {
      await apiRequest(`/appointments/${reschedAppt.id}/reschedule`, {
        method: 'POST',
        body: JSON.stringify({
          scheduledStart: reschedSlotIso,
          note: 'Rescheduled by patient',
        }),
      });
      setReschedAppt(null);
      await loadAppointments();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Reschedule failed.');
    } finally {
      setReschedBusy(false);
    }
  };

  const activeList = appointments
    .filter((a) => ACTIVE_STATUSES.includes(a.status))
    .sort((a, b) => getAppointmentTimestamp(a) - getAppointmentTimestamp(b));
  const historyList = appointments
    .filter((a) => !ACTIVE_STATUSES.includes(a.status))
    .sort((a, b) => getAppointmentTimestamp(b) - getAppointmentTimestamp(a));
  const filtered =
    filterTab === 'active'
      ? activeList
      : filterTab === 'history'
        ? historyList
        : [...appointments].sort(
            (a, b) => getAppointmentTimestamp(a) - getAppointmentTimestamp(b)
          );

  return (
    <AppShell
      portalLabel="Patient Portal"
      userName={user.fullName}
      userMeta={user.patientProfile?.mrn ? `MRN: ${user.patientProfile.mrn}` : undefined}
      navItems={PATIENT_NAV}
      headerTitle="Appointments"
    >
      <PageHeader
        title="My Appointments"
        subtitle="Track queue tokens, reschedule upcoming visits, or cancel an active slot."
        actions={
          <Button
            label="Book New Visit"
            icon="add-circle-outline"
            size="sm"
            onPress={() => router.push('/(app)/patient/doctors' as never)}
          />
        }
      />

      <SectionTabs
        value={filterTab}
        onChange={setFilterTab}
        items={[
          { id: 'active', label: 'Upcoming', badgeCount: activeList.length },
          { id: 'history', label: 'Past & Cancelled', badgeCount: historyList.length },
          { id: 'all', label: 'All Visits', badgeCount: appointments.length },
        ]}
      />

      {loading ? <LoadingState message="Fetching your appointments..." /> : null}
      {error ? <ErrorState description={error} onRetry={loadAppointments} /> : null}

      {!loading && !error && filtered.length === 0 ? (
        <EmptyState
          icon="event-busy"
          title="No appointments in this view"
          description="Book a clinic consultation to receive an automatic Queue Token."
          actionLabel="Find a Doctor"
          onAction={() => router.push('/(app)/patient/doctors' as never)}
        />
      ) : null}

      {!loading && !error && filtered.length > 0 ? (
        <ResponsiveGrid columnsDesktop={2} columnsTablet={1} columnsMobile={1}>
          {filtered.map((appt) => {
            const canModify = [
              'PENDING',
              'CONFIRMED',
              'CHECKED_IN',
              'WAITING',
              'RESCHEDULE_REQUESTED',
            ].includes(appt.status);
            const confirmedTime = formatClinicTime(appt.scheduledStart);
            const estTime = appt.estimatedStartAt
              ? formatClinicTime(appt.estimatedStartAt)
              : null;

            return (
              <Card key={appt.id} fullHeight style={styles.cardWrap}>
                <View style={{ gap: spacing.md }}>
                  <View style={styles.rowBetween}>
                    <View style={styles.tokenPill}>
                      <Text style={styles.tokenText}>{appt.queueToken?.tokenCode ?? '—'}</Text>
                    </View>
                    <View style={styles.flexOne}>
                      <Text numberOfLines={1} style={styles.title}>
                        {appt.doctor.user.fullName}
                      </Text>
                      <Text numberOfLines={1} style={styles.sub}>
                        {appt.doctor.specialty} • {appt.doctor.roomNumber}
                      </Text>
                    </View>
                    <StatusBadge
                      label={appt.status.replace('_', ' ')}
                      tone={
                        appt.status === 'CANCELLED' || appt.status === 'NO_SHOW'
                          ? 'error'
                          : appt.status === 'COMPLETED'
                            ? 'success'
                            : 'info'
                      }
                      icon={appt.status === 'CANCELLED' ? 'cancel' : 'event-available'}
                    />
                  </View>

                  <View style={styles.metaBox}>
                    <Text style={styles.metaItem}>
                      {appt.serviceDate} • Confirmed {confirmedTime}
                    </Text>
                    {appt.delayMinutes > 0 ? (
                      <Text style={styles.delayText}>
                        Revised Estimate: {estTime ?? 'Updating'} (
                        {appt.delayReasonLabel ?? 'Schedule Delay'})
                      </Text>
                    ) : null}
                    <Text style={styles.sub}>Reason: {appt.visitReason}</Text>
                  </View>
                </View>

                {canModify ? (
                  <View style={styles.actions}>
                    <Button
                      label="Reschedule"
                      variant="secondary"
                      size="sm"
                      onPress={() => {
                        setReschedAppt(appt);
                        void loadSlotsForReschedule(appt.doctor.id, reschedDate);
                      }}
                    />
                    <Button
                      label="Cancel"
                      variant="tertiary"
                      size="sm"
                      onPress={() => setCancelTargetId(appt.id)}
                    />
                  </View>
                ) : null}

                {reschedAppt?.id === appt.id ? (
                  <View style={styles.reschedBox}>
                    <Text style={styles.metaItem}>Choose New Date & Time Slot</Text>
                    <View style={styles.actions}>
                      {dateChoices.slice(0, 5).map((dc) => (
                        <Pressable
                          key={dc.dateStr}
                          onPress={() => {
                            setReschedDate(dc.dateStr);
                            void loadSlotsForReschedule(appt.doctor.id, dc.dateStr);
                          }}
                          style={[
                            styles.chip,
                            reschedDate === dc.dateStr && styles.chipActive,
                            Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null,
                          ]}
                        >
                          <Text
                            style={[
                              styles.chipText,
                              reschedDate === dc.dateStr && { color: colors.onPrimary },
                            ]}
                          >
                            {dc.shortLabel}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                    <View style={styles.actions}>
                      {reschedSlots.length === 0 ? (
                        <Text style={styles.sub}>No open slots on {reschedDate}.</Text>
                      ) : (
                        reschedSlots.map((s) => (
                          <Pressable
                            key={s.startTimeIso}
                            onPress={() => setReschedSlotIso(s.startTimeIso)}
                            style={[
                              styles.chip,
                              reschedSlotIso === s.startTimeIso && styles.chipActive,
                              Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null,
                            ]}
                          >
                            <Text
                              style={[
                                styles.chipText,
                                reschedSlotIso === s.startTimeIso && { color: colors.onPrimary },
                              ]}
                            >
                              {s.label}
                            </Text>
                          </Pressable>
                        ))
                      )}
                    </View>
                    <View style={styles.actions}>
                      <Button
                        label="Confirm Reschedule"
                        size="sm"
                        disabled={!reschedSlotIso}
                        loading={reschedBusy}
                        onPress={() => void submitReschedule()}
                      />
                      <Button
                        label="Close"
                        variant="secondary"
                        size="sm"
                        onPress={() => setReschedAppt(null)}
                      />
                    </View>
                  </View>
                ) : null}
              </Card>
            );
          })}
        </ResponsiveGrid>
      ) : null}

      <ConfirmModal
        visible={Boolean(cancelTargetId)}
        title="Cancel this appointment?"
        message="Cancelling releases your slot and voids your queue token. Click Keep Slot to stay booked."
        confirmLabel="Yes, Cancel Slot"
        cancelLabel="Keep Slot"
        tone="danger"
        loading={cancelling}
        onCancel={() => setCancelTargetId(null)}
        onConfirm={() => void confirmCancel()}
      />
    </AppShell>
  );
}

const styles = StyleSheet.create({
  cardWrap: {
    justifyContent: 'space-between',
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm + 2,
  },
  tokenPill: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: radii.default,
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: colors.infoBorder,
  },
  tokenText: { ...typography.monoMd, color: colors.primary },
  flexOne: { flex: 1, minWidth: 0, gap: 2 },
  title: { ...typography.titleMd, color: colors.textPrimary },
  sub: { ...typography.bodySm, color: colors.textSecondary },
  metaBox: {
    backgroundColor: colors.surfaceMuted,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 12,
    gap: 4,
  },
  metaItem: { ...typography.labelMd, color: colors.textPrimary },
  delayText: { ...typography.labelSm, color: colors.warning },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  reschedBox: {
    padding: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
    gap: spacing.sm,
  },
  chip: {
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: radii.default,
    backgroundColor: colors.surfaceLowest,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    justifyContent: 'center',
  },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { ...typography.labelSm, color: colors.textPrimary },
});
