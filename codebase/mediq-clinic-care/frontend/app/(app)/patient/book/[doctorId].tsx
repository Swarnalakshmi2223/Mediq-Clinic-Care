import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { AppShell } from '@/design-system/components/AppShell';
import { Card } from '@/design-system/components/Card';
import { Button } from '@/design-system/components/Button';
import { TextField } from '@/design-system/components/TextField';
import { StatusBadge } from '@/design-system/components/StatusBadge';
import { SplitRow } from '@/design-system/components/Layout';
import { EmptyState, ErrorState, LoadingState } from '@/design-system/components/StateViews';
import { colors, radii, spacing, TOUCH_TARGET_MIN, typography } from '@/design-system/tokens';
import { useAuth } from '@/features/auth/AuthContext';
import { apiRequest, ApiError } from '@/lib/api';
import { formatClinicTime, getUpcomingClinicDates } from '@/lib/dateUtils';
import { PATIENT_NAV } from '../queue';

interface SlotOption {
  startTimeIso: string;
  endTimeIso: string;
  label: string;
  available: boolean;
  unavailableReason?: string;
}

interface DoctorDetail {
  id: string;
  specialty: string;
  roomNumber: string;
  consultationFee: number;
  availabilityStatus: string;
  user: { fullName: string };
  departments: Array<{ department: { id: string; name: string } }>;
}

interface BookedAppointmentResponse {
  appointment: {
    id: string;
    scheduledStart: string;
    serviceDate: string;
    status: string;
    queueToken?: { tokenCode: string };
  };
}

export default function DoctorBookingScreen() {
  const { doctorId } = useLocalSearchParams<{ doctorId: string }>();
  const { user } = useAuth();
  const router = useRouter();

  const dateChoices = getUpcomingClinicDates(7);
  const [date, setDate] = useState(dateChoices[0].dateStr);
  const [autoAdvanced, setAutoAdvanced] = useState(false);
  const [doctor, setDoctor] = useState<DoctorDetail | null>(null);
  const [slots, setSlots] = useState<SlotOption[]>([]);
  const [selectedSlot, setSelectedSlot] = useState<SlotOption | null>(null);
  const [visitReason, setVisitReason] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<BookedAppointmentResponse['appointment'] | null>(
    null
  );

  const loadDoctorAndSlots = useCallback(async () => {
    if (!doctorId) return;
    setLoading(true);
    setError(null);
    setSelectedSlot(null);
    try {
      const [docRes, slotRes] = await Promise.all([
        apiRequest<{ doctor: DoctorDetail }>(`/doctors/${doctorId}`),
        apiRequest<{ slots: SlotOption[] }>(
          `/appointment-slots?doctorId=${encodeURIComponent(doctorId)}&date=${encodeURIComponent(date)}`
        ),
      ]);
      setDoctor(docRes.doctor);

      // If today has zero remaining open slots (e.g., evening), auto-advance once to Tomorrow
      if (
        !autoAdvanced &&
        date === dateChoices[0].dateStr &&
        slotRes.slots.every((s) => !s.available)
      ) {
        setAutoAdvanced(true);
        setDate(dateChoices[1].dateStr);
        return;
      }

      setSlots(slotRes.slots);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load available slots.');
    } finally {
      setLoading(false);
    }
  }, [doctorId, date, autoAdvanced, dateChoices]);

  useEffect(() => {
    void loadDoctorAndSlots();
  }, [loadDoctorAndSlots]);

  if (!user) return null;

  const goBackToDoctors = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(app)/patient/doctors' as never);
    }
  };

  const handleConfirmBooking = async () => {
    if (!doctor || !selectedSlot) return;
    if (visitReason.trim().length < 3) {
      setError('Please enter a brief visit reason.');
      return;
    }

    const departmentId = doctor.departments[0]?.department.id;
    if (!departmentId) {
      setError('Doctor department configuration is missing.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const res = await apiRequest<BookedAppointmentResponse>('/appointments', {
        method: 'POST',
        body: JSON.stringify({
          doctorId: doctor.id,
          departmentId,
          scheduledStart: selectedSlot.startTimeIso,
          visitReason,
        }),
      });
      setConfirmation(res.appointment);
      setVisitReason('');
      await loadDoctorAndSlots();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Booking failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AppShell
      portalLabel="Patient Portal"
      userName={user.fullName}
      userMeta={user.patientProfile?.mrn ? `ID: ${user.patientProfile.mrn}` : undefined}
      navItems={PATIENT_NAV}
      headerTitle="Doctor Profile & Slot Booking"
      headerAction={
        <Button
          label="Back to Doctors"
          variant="secondary"
          icon="arrow-back"
          onPress={goBackToDoctors}
        />
      }
    >
      {confirmation ? (
        <Card variant="highlight">
          <StatusBadge label="Appointment Confirmed" tone="success" icon="check-circle" />
          <Text style={styles.confirmTitle}>
            Queue Token Issued: {confirmation.queueToken?.tokenCode ?? 'Pending'}
          </Text>
          <Text style={styles.sub}>
            Your slot with {doctor?.user.fullName} is confirmed for {confirmation.serviceDate} at{' '}
            {formatClinicTime(confirmation.scheduledStart)}.
          </Text>
          <View style={styles.row}>
            <Button
              label="View My Appointments"
              onPress={() => router.replace('/(app)/patient/appointments' as never)}
            />
            <Button
              label="Open Live Queue"
              variant="secondary"
              onPress={() => router.replace('/(app)/patient/queue' as never)}
            />
          </View>
        </Card>
      ) : null}

      {loading ? <LoadingState message="Checking live doctor schedule..." /> : null}
      {error ? <ErrorState description={error} onRetry={loadDoctorAndSlots} /> : null}

      {!loading && doctor ? (
        <SplitRow
          leftWeight={7}
          rightWeight={5}
          left={
            <View style={{ gap: spacing.lg }}>
              <Card>
                <Text style={styles.docTitle}>{doctor.user.fullName}</Text>
                <Text style={styles.sub}>
                  {doctor.specialty} • {doctor.roomNumber} • Consultation Fee ₹
                  {doctor.consultationFee}
                </Text>
              </Card>

              <Card>
                <Text style={styles.sectionTitle}>1. Select Date</Text>
                <View style={styles.chipRow}>
                  {dateChoices.map((dc) => {
                    const active = date === dc.dateStr;
                    return (
                      <Pressable
                        key={dc.dateStr}
                        onPress={() => {
                          setAutoAdvanced(true);
                          setDate(dc.dateStr);
                        }}
                        style={[styles.dateChip, active && styles.dateChipActive]}
                      >
                        <Text
                          style={[
                            styles.dateChipText,
                            active && { color: colors.onPrimary },
                          ]}
                        >
                          {dc.shortLabel}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </Card>

              <Card>
                <Text style={styles.sectionTitle}>2. Select Time Slot ({date})</Text>
                {slots.length === 0 ? (
                  <EmptyState
                    icon="event-busy"
                    title="No working slots on this date"
                    description="Doctors may be off on Sundays. Pick another upcoming date above."
                  />
                ) : (
                  <View style={styles.slotGrid}>
                    {slots.map((slot) => {
                      const selected = selectedSlot?.startTimeIso === slot.startTimeIso;
                      return (
                        <Pressable
                          key={slot.startTimeIso}
                          disabled={!slot.available}
                          onPress={() => setSelectedSlot(slot)}
                          style={[
                            styles.slotChip,
                            !slot.available && styles.slotDisabled,
                            selected && styles.slotSelected,
                          ]}
                        >
                          <Text
                            style={[
                              styles.slotText,
                              !slot.available && styles.slotTextDisabled,
                              selected && styles.slotTextSelected,
                            ]}
                          >
                            {slot.label}
                          </Text>
                          {!slot.available && slot.unavailableReason ? (
                            <Text style={styles.slotReason}>{slot.unavailableReason}</Text>
                          ) : null}
                        </Pressable>
                      );
                    })}
                  </View>
                )}
              </Card>
            </View>
          }
          right={
            <Card>
              <Text style={styles.sectionTitle}>3. Booking Summary</Text>
              <View style={styles.summaryBox}>
                <Text style={styles.summaryLabel}>Doctor</Text>
                <Text style={styles.summaryValue}>{doctor.user.fullName}</Text>
                <Text style={styles.summaryLabel}>Selected Date & Time</Text>
                <Text style={styles.summaryValue}>
                  {selectedSlot ? `${date} • ${selectedSlot.label}` : 'Select a time slot on the left'}
                </Text>
              </View>
              <TextField
                label="Reason for Visit"
                placeholder="e.g., Quarterly blood pressure follow-up"
                value={visitReason}
                onChangeText={setVisitReason}
              />
              <Button
                label={
                  selectedSlot
                    ? `Confirm Booking (${selectedSlot.label})`
                    : 'Select a Time Slot First'
                }
                disabled={!selectedSlot}
                loading={submitting}
                onPress={handleConfirmBooking}
              />
            </Card>
          }
        />
      ) : null}
    </AppShell>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  docTitle: { ...typography.headlineMd, color: colors.textPrimary },
  sectionTitle: { ...typography.headlineSm, color: colors.textPrimary },
  confirmTitle: { ...typography.headlineMd, color: colors.primary },
  sub: { ...typography.bodyMd, color: colors.textSecondary },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  dateChip: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceLow,
    borderWidth: 1,
    borderColor: colors.border,
    justifyContent: 'center',
  },
  dateChipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  dateChipText: { ...typography.labelMd, color: colors.textPrimary },
  slotGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  slotChip: {
    minHeight: TOUCH_TARGET_MIN,
    minWidth: 112,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceLow,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  slotSelected: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  slotDisabled: {
    backgroundColor: colors.surfaceContainer,
    opacity: 0.6,
  },
  slotText: { ...typography.labelMd, color: colors.textPrimary },
  slotTextSelected: { color: colors.onPrimary },
  slotTextDisabled: { color: colors.textSecondary },
  slotReason: { fontSize: 11, color: colors.textSecondary },
  summaryBox: {
    padding: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceLow,
    gap: 4,
  },
  summaryLabel: { ...typography.labelSm, color: colors.textSecondary },
  summaryValue: { ...typography.titleMd, color: colors.textPrimary, marginBottom: 6 },
});
