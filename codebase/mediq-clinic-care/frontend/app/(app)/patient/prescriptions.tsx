import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { AppShell } from '@/design-system/components/AppShell';
import { Card } from '@/design-system/components/Card';
import { Button } from '@/design-system/components/Button';
import { TextField } from '@/design-system/components/TextField';
import { StatusBadge } from '@/design-system/components/StatusBadge';
import { SplitRow } from '@/design-system/components/Layout';
import { EmptyState, ErrorState, LoadingState } from '@/design-system/components/StateViews';
import { colors, radii, spacing, typography } from '@/design-system/tokens';
import { useAuth } from '@/features/auth/AuthContext';
import { apiRequest, ApiError } from '@/lib/api';
import { getClinicTodayDate } from '@/lib/dateUtils';
import { PATIENT_NAV } from './queue';

interface ScheduleItem {
  id: string;
  medicineName: string;
  dosage: string;
  scheduledTimeLocal: string;
  instructions?: string | null;
  todayLog?: { status: 'TAKEN' | 'MISSED' | 'SKIPPED'; note?: string; recordedAt: string } | null;
}

interface PrescriptionRecord {
  id: string;
  code: string;
  instructions?: string | null;
  createdAt: string;
  doctor: { specialty: string; user: { fullName: string } };
  items: Array<{
    id: string;
    medicineName: string;
    dosage: string;
    route: string;
    frequencyPerDay: number;
    durationDays: number;
    remainingStockDays?: number | null;
    instructions?: string | null;
  }>;
}

export default function PatientPrescriptionsScreen() {
  const { user } = useAuth();
  const [schedules, setSchedules] = useState<ScheduleItem[]>([]);
  const [prescriptions, setPrescriptions] = useState<PrescriptionRecord[]>([]);
  const [disclaimer, setDisclaimer] = useState('');
  const [doseNote, setDoseNote] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const today = getClinicTodayDate();

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [schedRes, rxRes] = await Promise.all([
        apiRequest<{ schedules: ScheduleItem[]; disclaimer: string }>(
          `/medicine-schedules?date=${today}`
        ),
        apiRequest<{ prescriptions: PrescriptionRecord[] }>('/prescriptions'),
      ]);
      setSchedules(schedRes.schedules);
      setDisclaimer(schedRes.disclaimer);
      setPrescriptions(rxRes.prescriptions);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load prescriptions.');
    } finally {
      setLoading(false);
    }
  }, [today]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  if (!user) return null;

  const logDose = async (scheduleId: string, status: 'TAKEN' | 'MISSED' | 'SKIPPED') => {
    setBusyId(scheduleId);
    try {
      await apiRequest('/medicine-logs', {
        method: 'POST',
        body: JSON.stringify({
          medicineScheduleId: scheduleId,
          scheduledForDate: today,
          status,
          note: doseNote.trim() || undefined,
        }),
      });
      setDoseNote('');
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not record dose.');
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
      headerTitle="Prescriptions & Medicine Schedule"
    >
      {loading ? <LoadingState message="Loading your medicine schedule..." /> : null}
      {error ? <ErrorState description={error} onRetry={loadData} /> : null}

      {!loading && !error ? (
        <SplitRow
          leftWeight={6}
          rightWeight={6}
          left={
            <Card>
              <Text style={styles.sectionTitle}>Today&apos;s Medicine Reminders ({today})</Text>
              {disclaimer ? <Text style={styles.sub}>{disclaimer}</Text> : null}

              {schedules.length > 0 ? (
                <TextField
                  label="Optional Dose Note"
                  placeholder="e.g., Taken after breakfast"
                  value={doseNote}
                  onChangeText={setDoseNote}
                />
              ) : null}

              {schedules.length === 0 ? (
                <EmptyState
                  icon="medication"
                  title="No medicines today"
                  description="You have no active scheduled doses for today."
                />
              ) : (
                <View style={styles.listGap}>
                  {schedules.map((s) => (
                    <View key={s.id} style={styles.medRow}>
                      <View style={styles.flexOne}>
                        <Text style={styles.medName}>
                          {s.medicineName} ({s.dosage})
                        </Text>
                        <Text style={styles.sub}>
                          Due at {s.scheduledTimeLocal}{' '}
                          {s.instructions ? `• ${s.instructions}` : ''}
                        </Text>
                      </View>
                      {s.todayLog ? (
                        <StatusBadge
                          label={s.todayLog.status}
                          tone={s.todayLog.status === 'TAKEN' ? 'success' : 'warning'}
                          icon={s.todayLog.status === 'TAKEN' ? 'check-circle' : 'info'}
                        />
                      ) : (
                        <View style={styles.actions}>
                          <Button
                            label="Taken"
                            loading={busyId === s.id}
                            onPress={() => logDose(s.id, 'TAKEN')}
                          />
                          <Button
                            label="Missed"
                            variant="secondary"
                            onPress={() => logDose(s.id, 'MISSED')}
                          />
                          <Button
                            label="Skip"
                            variant="tertiary"
                            onPress={() => logDose(s.id, 'SKIPPED')}
                          />
                        </View>
                      )}
                    </View>
                  ))}
                </View>
              )}
            </Card>
          }
          right={
            <Card>
              <Text style={styles.sectionTitle}>Digital Prescriptions ({prescriptions.length})</Text>
              {prescriptions.length === 0 ? (
                <Text style={styles.sub}>
                  Prescriptions issued after consultations appear here.
                </Text>
              ) : (
                prescriptions.map((rx) => (
                  <View key={rx.id} style={styles.rxCard}>
                    <View style={styles.rowBetween}>
                      <Text style={styles.medName}>
                        {rx.code} • {rx.doctor.user.fullName}
                      </Text>
                      <StatusBadge label="Finalized" tone="info" icon="verified" />
                    </View>
                    {rx.instructions ? <Text style={styles.sub}>{rx.instructions}</Text> : null}
                    {rx.items.map((item) => (
                      <Text key={item.id} style={styles.itemLine}>
                        • {item.medicineName} {item.dosage} ({item.route}) —{' '}
                        {item.frequencyPerDay}x/day for {item.durationDays} days
                      </Text>
                    ))}
                  </View>
                ))
              )}
            </Card>
          }
        />
      ) : null}
    </AppShell>
  );
}

const styles = StyleSheet.create({
  sectionTitle: { ...typography.headlineMd, color: colors.textPrimary },
  sub: { ...typography.bodySm, color: colors.textSecondary },
  listGap: { gap: spacing.sm },
  medRow: {
    padding: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceLow,
    borderWidth: 1,
    borderColor: colors.border,
    gap: spacing.sm,
  },
  flexOne: { flex: 1 },
  medName: { ...typography.titleMd, color: colors.textPrimary },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  rxCard: {
    padding: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceLow,
    borderWidth: 1,
    borderColor: colors.border,
    gap: spacing.xs,
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
  },
  itemLine: { ...typography.bodyMd, color: colors.textPrimary },
});
