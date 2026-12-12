import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AppShell } from '@/design-system/components/AppShell';
import { Card } from '@/design-system/components/Card';
import { Button } from '@/design-system/components/Button';
import { StatusBadge } from '@/design-system/components/StatusBadge';
import { EmptyState, ErrorState, LoadingState } from '@/design-system/components/StateViews';
import { colors, radii, spacing, TOUCH_TARGET_MIN, typography } from '@/design-system/tokens';
import { useAuth } from '@/features/auth/AuthContext';
import { apiRequest, ApiError } from '@/lib/api';
import { getUpcomingClinicDates } from '@/lib/dateUtils';
import { PATIENT_NAV } from './queue';

interface FollowUpRec {
  id: string;
  recommendedWindow: string;
  earliestDate: string;
  latestDate: string;
  reason: string;
  status: 'RECOMMENDED' | 'BOOKED' | 'COMPLETED' | 'DISMISSED';
  doctor: {
    id: string;
    specialty: string;
    roomNumber: string;
    user: { fullName: string };
    departments: Array<{ department: { id: string; name: string } }>;
  };
  bookedAppointment?: {
    id: string;
    scheduledStart: string;
    queueToken?: { tokenCode: string } | null;
  } | null;
}

interface SlotOption {
  startTimeIso: string;
  label: string;
  available: boolean;
}

export default function PatientFollowUpsScreen() {
  const { user } = useAuth();
  const router = useRouter();
  const [followUps, setFollowUps] = useState<FollowUpRec[]>([]);
  const [activeRecId, setActiveRecId] = useState<string | null>(null);
  const [bookingDate, setBookingDate] = useState('');
  const [slots, setSlots] = useState<SlotOption[]>([]);
  const [selectedSlotIso, setSelectedSlotIso] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const dateChoices = getUpcomingClinicDates(7);

  const loadFollowUps = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{ followUps: FollowUpRec[] }>('/follow-ups');
      setFollowUps(res.followUps);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load follow-up recommendations.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadFollowUps();
  }, [loadFollowUps]);

  if (!user) return null;

  const openBookingFor = async (rec: FollowUpRec, dateStr?: string) => {
    const targetDate = dateStr || dateChoices[1].dateStr;
    setActiveRecId(rec.id);
    setBookingDate(targetDate);
    setSelectedSlotIso('');
    setError(null);
    try {
      const res = await apiRequest<{ slots: SlotOption[] }>(
        `/appointment-slots?doctorId=${encodeURIComponent(rec.doctor.id)}&date=${encodeURIComponent(targetDate)}`
      );
      setSlots(res.slots.filter((s) => s.available));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not fetch follow-up slots.');
    }
  };

  const confirmFollowUp = async (rec: FollowUpRec) => {
    if (!selectedSlotIso) return;
    const deptId = rec.doctor.departments[0]?.department.id;
    if (!deptId) {
      setError('Doctor department missing.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await apiRequest(`/follow-ups/${rec.id}/book`, {
        method: 'POST',
        body: JSON.stringify({ departmentId: deptId, scheduledStart: selectedSlotIso }),
      });
      setActiveRecId(null);
      await loadFollowUps();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Follow-up booking failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppShell
      portalLabel="Patient Portal"
      userName={user.fullName}
      userMeta={user.patientProfile?.mrn ? `ID: ${user.patientProfile.mrn}` : undefined}
      navItems={PATIENT_NAV}
      headerTitle="Follow-Up Recommendations"
    >
      {loading ? <LoadingState message="Loading doctor-recommended follow-ups..." /> : null}
      {error ? <ErrorState description={error} onRetry={loadFollowUps} /> : null}

      {!loading && !error && followUps.length === 0 ? (
        <EmptyState
          icon="event-repeat"
          title="No follow-ups recommended yet"
          description="When your doctor recommends a follow-up visit after a consultation, you can book it directly here."
          actionLabel="View Appointments"
          onAction={() => router.replace('/(app)/patient/appointments' as never)}
        />
      ) : null}

      {!loading &&
        followUps.map((rec) => (
          <Card key={rec.id}>
            <View style={styles.rowBetween}>
              <View style={styles.flexOne}>
                <Text style={styles.title}>
                  {rec.doctor.user.fullName} • {rec.recommendedWindow}
                </Text>
                <Text style={styles.sub}>{rec.reason}</Text>
                <Text style={styles.sub}>
                  Suggested window: {rec.earliestDate.slice(0, 10)} to {rec.latestDate.slice(0, 10)}
                </Text>
              </View>
              <StatusBadge
                label={rec.status}
                tone={rec.status === 'BOOKED' ? 'success' : 'info'}
                icon={rec.status === 'BOOKED' ? 'check-circle' : 'event-repeat'}
              />
            </View>

            {rec.status === 'BOOKED' && rec.bookedAppointment ? (
              <Text style={styles.bookedText}>
                Booked • Queue Token {rec.bookedAppointment.queueToken?.tokenCode ?? '—'} on{' '}
                {rec.bookedAppointment.scheduledStart.slice(0, 10)}
              </Text>
            ) : (
              <Button
                label="Choose Follow-Up Slot"
                icon="calendar-month"
                onPress={() => void openBookingFor(rec)}
              />
            )}

            {activeRecId === rec.id ? (
              <View style={styles.pickerBox}>
                <View style={styles.slotGrid}>
                  {dateChoices.slice(0, 6).map((dc) => (
                    <Pressable
                      key={dc.dateStr}
                      onPress={() => void openBookingFor(rec, dc.dateStr)}
                      style={[
                        styles.slotChip,
                        bookingDate === dc.dateStr && styles.slotSelected,
                      ]}
                    >
                      <Text
                        style={[
                          styles.slotText,
                          bookingDate === dc.dateStr && { color: colors.onPrimary },
                        ]}
                      >
                        {dc.shortLabel}
                      </Text>
                    </Pressable>
                  ))}
                </View>

                <View style={styles.slotGrid}>
                  {slots.length === 0 ? (
                    <Text style={styles.sub}>No open slots on {bookingDate}.</Text>
                  ) : (
                    slots.map((s) => {
                      const selected = selectedSlotIso === s.startTimeIso;
                      return (
                        <Pressable
                          key={s.startTimeIso}
                          onPress={() => setSelectedSlotIso(s.startTimeIso)}
                          style={[styles.slotChip, selected && styles.slotSelected]}
                        >
                          <Text style={[styles.slotText, selected && { color: colors.onPrimary }]}>
                            {s.label}
                          </Text>
                        </Pressable>
                      );
                    })
                  )}
                </View>

                <Button
                  label="Confirm Follow-Up Booking"
                  disabled={!selectedSlotIso}
                  loading={busy}
                  onPress={() => void confirmFollowUp(rec)}
                />
              </View>
            ) : null}
          </Card>
        ))}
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
  sub: { ...typography.bodySm, color: colors.textSecondary },
  bookedText: { ...typography.labelMd, color: colors.success },
  pickerBox: {
    padding: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceLow,
    gap: spacing.sm,
  },
  slotGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  slotChip: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceLowest,
    borderWidth: 1,
    borderColor: colors.border,
    justifyContent: 'center',
  },
  slotSelected: { backgroundColor: colors.primary, borderColor: colors.primary },
  slotText: { ...typography.labelMd, color: colors.textPrimary },
});
