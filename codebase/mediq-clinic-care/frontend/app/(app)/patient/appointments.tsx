import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AppShell } from '@/design-system/components/AppShell';
import { Card } from '@/design-system/components/Card';
import { Button } from '@/design-system/components/Button';
import { StatusBadge } from '@/design-system/components/StatusBadge';
import { ConfirmModal } from '@/design-system/components/ConfirmModal';
import { EmptyState, ErrorState, LoadingState } from '@/design-system/components/StateViews';
import { colors, radii, spacing, TOUCH_TARGET_MIN, typography } from '@/design-system/tokens';
import { useAuth } from '@/features/auth/AuthContext';
import { apiRequest, ApiError } from '@/lib/api';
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

export default function PatientAppointmentsScreen() {
  const { user } = useAuth();
  const router = useRouter();
  const [appointments, setAppointments] = useState<AppointmentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [cancelTargetId, setCancelTargetId] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);

  // Reschedule picker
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

  return (
    <AppShell
      portalLabel="Patient Portal"
      userName={user.fullName}
      userMeta={user.patientProfile?.mrn ? `ID: ${user.patientProfile.mrn}` : undefined}
      navItems={PATIENT_NAV}
      headerTitle="My Appointments"
      headerAction={
        <Button
          label="Book Appointment"
          icon="add-circle"
          onPress={() => router.push('/(app)/patient/doctors' as never)}
        />
      }
    >
      {loading ? <LoadingState message="Fetching your appointments..." /> : null}
      {error ? <ErrorState description={error} onRetry={loadAppointments} /> : null}

      {!loading && !error && appointments.length === 0 ? (
        <EmptyState
          icon="event-busy"
          title="No appointments yet"
          description="Book a consultation to receive your queue token."
          actionLabel="Find a Doctor"
          onAction={() => router.push('/(app)/patient/doctors' as never)}
        />
      ) : null}

      {!loading && !error
        ? appointments.map((appt) => {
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
              <Card key={appt.id}>
                <View style={styles.rowBetween}>
                  <View style={styles.flexOne}>
                    <Text style={styles.title}>{appt.doctor.user.fullName}</Text>
                    <Text style={styles.sub}>
                      {appt.doctor.specialty} • {appt.doctor.roomNumber}
                    </Text>
                  </View>
                  <StatusBadge
                    label={appt.status.replace('_', ' ')}
                    tone={
                      appt.status === 'CANCELLED'
                        ? 'error'
                        : appt.status === 'COMPLETED'
                          ? 'success'
                          : 'info'
                    }
                    icon={appt.status === 'CANCELLED' ? 'cancel' : 'event-available'}
                  />
                </View>

                <View style={styles.metaGrid}>
                  <Text style={styles.metaItem}>
                    Queue Token:{' '}
                    <Text style={styles.tokenText}>{appt.queueToken?.tokenCode ?? '—'}</Text>
                  </Text>
                  <Text style={styles.metaItem}>
                    Date: {appt.serviceDate} • Confirmed: {confirmedTime}
                  </Text>
                  {appt.delayMinutes > 0 ? (
                    <Text style={styles.delayText}>
                      Revised Estimate: {estTime ?? 'Time being updated'} (
                      {appt.delayReasonLabel ?? 'Schedule Delay'})
                    </Text>
                  ) : null}
                  <Text style={styles.sub}>Reason: {appt.visitReason}</Text>
                </View>

                {canModify ? (
                  <View style={styles.actions}>
                    <Button
                      label="Reschedule"
                      variant="secondary"
                      onPress={() => {
                        setReschedAppt(appt);
                        void loadSlotsForReschedule(appt.doctor.id, reschedDate);
                      }}
                    />
                    <Button
                      label="Cancel Appointment"
                      variant="tertiary"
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
                        disabled={!reschedSlotIso}
                        loading={reschedBusy}
                        onPress={() => void submitReschedule()}
                      />
                      <Button
                        label="Close"
                        variant="secondary"
                        onPress={() => setReschedAppt(null)}
                      />
                    </View>
                  </View>
                ) : null}
              </Card>
            );
          })
        : null}

      <ConfirmModal
        visible={Boolean(cancelTargetId)}
        title="Cancel this appointment?"
        message="Cancelling will release your slot and cancel your queue token. Click Cancel to keep your appointment."
        confirmLabel="Yes, Cancel Appointment"
        cancelLabel="Keep Appointment"
        tone="danger"
        loading={cancelling}
        onCancel={() => setCancelTargetId(null)}
        onConfirm={() => void confirmCancel()}
      />
    </AppShell>
  );
}

const styles = StyleSheet.create({
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: spacing.sm,
    flexWrap: 'wrap',
  },
  flexOne: { flex: 1 },
  title: { ...typography.headlineSm, color: colors.textPrimary },
  sub: { ...typography.bodyMd, color: colors.textSecondary },
  metaGrid: { gap: 4 },
  metaItem: { ...typography.bodyMd, color: colors.textPrimary },
  tokenText: { ...typography.labelLg, color: colors.primary },
  delayText: { ...typography.labelMd, color: colors.warning },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  reschedBox: {
    padding: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceLow,
    borderWidth: 1,
    borderColor: colors.border,
    gap: spacing.sm,
  },
  chip: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceLowest,
    borderWidth: 1,
    borderColor: colors.border,
    justifyContent: 'center',
  },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { ...typography.labelMd, color: colors.textPrimary },
});
