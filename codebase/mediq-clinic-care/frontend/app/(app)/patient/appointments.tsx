import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AppShell, NavItem } from '@/design-system/components/AppShell';
import { Card } from '@/design-system/components/Card';
import { Button } from '@/design-system/components/Button';
import { StatusBadge } from '@/design-system/components/StatusBadge';
import { EmptyState, ErrorState, LoadingState } from '@/design-system/components/StateViews';
import { colors, spacing, typography } from '@/design-system/tokens';
import { useAuth } from '@/features/auth/AuthContext';
import { apiRequest, ApiError } from '@/lib/api';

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

const PATIENT_NAV: NavItem[] = [
  { label: 'Home', href: '/(app)/patient', icon: 'home' },
  { label: 'Find Doctor', href: '/(app)/patient/doctors', icon: 'search' },
  { label: 'Appointments', href: '/(app)/patient/appointments', icon: 'calendar-month' },
  { label: 'Profile', href: '/(app)/profile', icon: 'person' },
];

export default function PatientAppointmentsScreen() {
  const { user } = useAuth();
  const router = useRouter();
  const [appointments, setAppointments] = useState<AppointmentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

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

  if (!user) return null;

  const handleCancel = async (id: string) => {
    setBusyId(id);
    try {
      await apiRequest(`/appointments/${id}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Cancelled by patient' }),
      });
      await loadAppointments();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to cancel appointment.');
    } finally {
      setBusyId(null);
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
            const canCancel = ['PENDING', 'CONFIRMED', 'CHECKED_IN', 'WAITING', 'RESCHEDULE_REQUESTED'].includes(
              appt.status
            );
            const confirmedTime = new Date(appt.scheduledStart).toLocaleTimeString([], {
              hour: 'numeric',
              minute: '2-digit',
            });
            const estTime = appt.estimatedStartAt
              ? new Date(appt.estimatedStartAt).toLocaleTimeString([], {
                  hour: 'numeric',
                  minute: '2-digit',
                })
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
                    Token: <Text style={styles.tokenText}>{appt.queueToken?.tokenCode ?? '—'}</Text>
                  </Text>
                  <Text style={styles.metaItem}>
                    Date: {appt.serviceDate} • Confirmed: {confirmedTime}
                  </Text>
                  {appt.delayMinutes > 0 && estTime ? (
                    <Text style={styles.delayText}>
                      Revised Estimate: {estTime} ({appt.delayReasonLabel ?? 'Schedule Delay'})
                    </Text>
                  ) : null}
                  <Text style={styles.sub}>Reason: {appt.visitReason}</Text>
                </View>

                {canCancel ? (
                  <View style={styles.actions}>
                    <Button
                      label="Cancel Appointment"
                      variant="secondary"
                      loading={busyId === appt.id}
                      onPress={() => handleCancel(appt.id)}
                    />
                  </View>
                ) : null}
              </Card>
            );
          })
        : null}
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
  actions: { flexDirection: 'row', gap: spacing.sm },
});
