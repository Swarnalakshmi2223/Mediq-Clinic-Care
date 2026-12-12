import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { AppShell } from '@/design-system/components/AppShell';
import { Card } from '@/design-system/components/Card';
import { Button } from '@/design-system/components/Button';
import { TextField } from '@/design-system/components/TextField';
import { StatusBadge } from '@/design-system/components/StatusBadge';
import { PageHeader, ResponsiveGrid, SplitRow } from '@/design-system/components/Layout';
import { EmptyState, ErrorState, LoadingState } from '@/design-system/components/StateViews';
import { colors, radii, spacing, typography } from '@/design-system/tokens';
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

  const dateChoices = useMemo(() => getUpcomingClinicDates(7), []);
  const todayDateStr = dateChoices[0].dateStr;
  const tomorrowDateStr = dateChoices[1].dateStr;
  const [date, setDate] = useState(todayDateStr);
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

      if (
        !autoAdvanced &&
        date === todayDateStr &&
        slotRes.slots.every((s) => !s.available)
      ) {
        setAutoAdvanced(true);
        setDate(tomorrowDateStr);
        return;
      }

      setSlots(slotRes.slots);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load available slots.');
    } finally {
      setLoading(false);
    }
  }, [doctorId, date, autoAdvanced, todayDateStr, tomorrowDateStr]);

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
      userMeta={user.patientProfile?.mrn ? `MRN: ${user.patientProfile.mrn}` : undefined}
      navItems={PATIENT_NAV}
      headerTitle="Book Appointment"
    >
      <PageHeader
        title={doctor ? doctor.user.fullName : 'Select Appointment Slot'}
        subtitle={
          doctor
            ? `${doctor.specialty} • ${doctor.roomNumber} • Consultation Fee ₹${doctor.consultationFee}`
            : 'Choose a convenient date and clinic time slot.'
        }
        actions={
          <Button
            label="Back to Doctors"
            variant="secondary"
            size="sm"
            icon="arrow-back"
            onPress={goBackToDoctors}
          />
        }
      />

      {confirmation ? (
        <Card variant="highlight">
          <View style={styles.rowBetween}>
            <StatusBadge label="Appointment Confirmed" tone="success" icon="check-circle" />
            <Text style={styles.tokenBadge}>
              Token: {confirmation.queueToken?.tokenCode ?? 'Pending'}
            </Text>
          </View>
          <Text style={styles.sub}>
            Confirmed for {confirmation.serviceDate} at{' '}
            {formatClinicTime(confirmation.scheduledStart)} with {doctor?.user.fullName}.
          </Text>
          <View style={styles.row}>
            <Button
              label="View Appointments"
              size="sm"
              onPress={() => router.replace('/(app)/patient/appointments' as never)}
            />
            <Button
              label="Open Live Queue"
              variant="secondary"
              size="sm"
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
            <Card fullHeight>
              <View style={{ gap: spacing.md }}>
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
                        style={[
                          styles.dateChip,
                          active && styles.dateChipActive,
                          Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null,
                        ]}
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

                <Text style={styles.sectionTitle}>2. Choose Time Slot ({date})</Text>
                {slots.length === 0 ? (
                  <EmptyState
                    icon="event-busy"
                    title="No slots available"
                    description="Doctors may be off on this day. Select another upcoming date above."
                  />
                ) : (
                  <ResponsiveGrid columnsDesktop={3} columnsTablet={3} columnsMobile={2} gap={10}>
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
                            Platform.OS === 'web' && slot.available
                              ? ({ cursor: 'pointer' } as object)
                              : null,
                          ]}
                        >
                          <Text
                            numberOfLines={1}
                            style={[
                              styles.slotText,
                              !slot.available && styles.slotTextDisabled,
                              selected && styles.slotTextSelected,
                            ]}
                          >
                            {slot.label}
                          </Text>
                          {!slot.available && slot.unavailableReason ? (
                            <Text numberOfLines={1} style={styles.slotReason}>
                              {slot.unavailableReason}
                            </Text>
                          ) : null}
                        </Pressable>
                      );
                    })}
                  </ResponsiveGrid>
                )}
              </View>
            </Card>
          }
          right={
            <Card fullHeight style={styles.justifyCard}>
              <View style={{ gap: spacing.md }}>
                <Text style={styles.sectionTitle}>3. Booking Summary</Text>
                <View style={styles.summaryBox}>
                  <View style={styles.summaryRow}>
                    <Text style={styles.summaryLabel}>Doctor</Text>
                    <Text style={styles.summaryValue}>{doctor.user.fullName}</Text>
                  </View>
                  <View style={styles.summaryRow}>
                    <Text style={styles.summaryLabel}>Department</Text>
                    <Text style={styles.summaryValue}>{doctor.specialty}</Text>
                  </View>
                  <View style={styles.summaryRow}>
                    <Text style={styles.summaryLabel}>Fee</Text>
                    <Text style={styles.summaryValue}>₹{doctor.consultationFee}</Text>
                  </View>
                  <View style={styles.summaryRow}>
                    <Text style={styles.summaryLabel}>Selected Time</Text>
                    <Text
                      style={[
                        styles.summaryValue,
                        selectedSlot ? { color: colors.primary } : undefined,
                      ]}
                    >
                      {selectedSlot ? `${date} • ${selectedSlot.label}` : 'Pick a slot'}
                    </Text>
                  </View>
                </View>

                <TextField
                  label="Reason for Visit"
                  placeholder="e.g., Routine blood pressure review"
                  multiline
                  value={visitReason}
                  onChangeText={setVisitReason}
                />
              </View>

              <Button
                label={
                  selectedSlot
                    ? `Confirm Booking (${selectedSlot.label})`
                    : 'Select a Time Slot First'
                }
                disabled={!selectedSlot}
                loading={submitting}
                fullWidth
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
  justifyCard: {
    justifyContent: 'space-between',
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  tokenBadge: {
    ...typography.titleMd,
    color: colors.primary,
  },
  sub: { ...typography.bodySm, color: colors.textSecondary },
  sectionTitle: { ...typography.headlineSm, color: colors.textPrimary },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  dateChip: {
    minHeight: 38,
    paddingHorizontal: 14,
    borderRadius: radii.default,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
    justifyContent: 'center',
  },
  dateChipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  dateChipText: { ...typography.labelSm, color: colors.textPrimary },
  slotChip: {
    minHeight: 48,
    paddingHorizontal: spacing.sm,
    paddingVertical: 8,
    borderRadius: radii.default,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  slotSelected: { backgroundColor: colors.primary, borderColor: colors.primary },
  slotDisabled: {
    backgroundColor: colors.surfaceHover,
    borderColor: colors.border,
    opacity: 0.55,
  },
  slotText: { ...typography.labelSm, color: colors.textPrimary },
  slotTextSelected: { color: colors.onPrimary },
  slotTextDisabled: { color: colors.outline },
  slotReason: { fontSize: 11, color: colors.outline, marginTop: 2 },
  summaryBox: {
    backgroundColor: colors.surfaceMuted,
    borderRadius: radii.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 10,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
  },
  summaryLabel: { ...typography.bodySm, color: colors.textSecondary },
  summaryValue: { ...typography.labelMd, color: colors.textPrimary, textAlign: 'right' },
});
