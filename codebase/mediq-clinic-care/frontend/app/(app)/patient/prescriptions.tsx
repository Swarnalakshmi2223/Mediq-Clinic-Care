import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { AppShell } from '@/design-system/components/AppShell';
import { Card } from '@/design-system/components/Card';
import { Button } from '@/design-system/components/Button';
import { TextField } from '@/design-system/components/TextField';
import { StatusBadge } from '@/design-system/components/StatusBadge';
import { PageHeader, SplitRow } from '@/design-system/components/Layout';
import { EmptyState, ErrorState, LoadingState } from '@/design-system/components/StateViews';
import { colors, radii, spacing, typography } from '@/design-system/tokens';
import { useAuth } from '@/features/auth/AuthContext';
import { apiRequest, ApiError } from '@/lib/api';
import { useMediQSocket } from '@/lib/useMediQSocket';
import { getClinicTodayDate } from '@/lib/dateUtils';
import { PATIENT_NAV } from './queue';

interface ScheduleItem {
  id: string;
  medicineName: string;
  dosage: string;
  scheduledTimeLocal: string;
  instructions?: string | null;
  prescriptionItem?: {
    remainingStockDays?: number | null;
    route?: string;
    prescription?: { code: string };
  } | null;
  todayLog?: { status: 'TAKEN' | 'MISSED' | 'SKIPPED'; note?: string; recordedAt: string } | null;
}

function getDosePeriodLabel(hhmm: string): 'Morning' | 'Afternoon' | 'Night' {
  const hour = Number.parseInt(hhmm.split(':')[0] || '0', 10);
  if (Number.isNaN(hour) || hour < 12) return 'Morning';
  if (hour < 17) return 'Afternoon';
  return 'Night';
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

  useMediQSocket({
    onNotification: () => void loadData(),
  });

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

  const takenCount = schedules.filter((s) => s.todayLog?.status === 'TAKEN').length;

  return (
    <AppShell
      portalLabel="Patient Portal"
      userName={user.fullName}
      userMeta={user.patientProfile?.mrn ? `MRN: ${user.patientProfile.mrn}` : undefined}
      navItems={PATIENT_NAV}
      headerTitle="Medicines & Prescriptions"
    >
      <PageHeader
        title="Prescriptions & Daily Doses"
        subtitle="Check off scheduled medicine reminders and review digital prescriptions issued by your doctors."
        badge={
          <StatusBadge
            label={`${takenCount}/${schedules.length} Taken Today`}
            tone={takenCount === schedules.length && schedules.length > 0 ? 'success' : 'info'}
            icon="medication"
          />
        }
      />

      {loading ? <LoadingState message="Loading your medicine schedule..." /> : null}
      {error ? <ErrorState description={error} onRetry={loadData} /> : null}

      {!loading && !error ? (
        <SplitRow
          leftWeight={6}
          rightWeight={6}
          left={
            <Card fullHeight>
              <View style={{ gap: spacing.sm }}>
                <Text style={styles.sectionTitle}>Today&apos;s Medicine Reminders ({today})</Text>
                {disclaimer ? <Text style={styles.sub}>{disclaimer}</Text> : null}
              </View>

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
                  title="No medicines scheduled today"
                  description="Active reminders appear automatically when your doctor finalizes a prescription."
                />
              ) : (
                <View style={styles.listGap}>
                  {schedules.map((s) => {
                    const stockDays = s.prescriptionItem?.remainingStockDays;
                    const needsRefill = typeof stockDays === 'number' && stockDays <= 3;
                    return (
                    <View key={s.id} style={styles.medRow}>
                      <View style={styles.medHeader}>
                        <View style={styles.timePill}>
                          <Text style={styles.timePillText}>
                            {getDosePeriodLabel(s.scheduledTimeLocal)} • {s.scheduledTimeLocal}
                          </Text>
                        </View>
                        <View style={styles.flexOne}>
                          <Text style={styles.medName}>
                            {s.medicineName} ({s.dosage})
                          </Text>
                          {s.instructions ? (
                            <Text style={styles.sub}>{s.instructions}</Text>
                          ) : null}
                        </View>
                        <View style={styles.badgeStack}>
                          {needsRefill ? (
                            <StatusBadge
                              label={`Refill (${stockDays}d left)`}
                              tone="warning"
                              icon="inventory"
                            />
                          ) : null}
                          {s.todayLog ? (
                            <StatusBadge
                              label={s.todayLog.status}
                              tone={s.todayLog.status === 'TAKEN' ? 'success' : 'warning'}
                              icon={s.todayLog.status === 'TAKEN' ? 'check-circle' : 'info'}
                            />
                          ) : null}
                        </View>
                      </View>

                      {!s.todayLog ? (
                        <View style={styles.actions}>
                          <Button
                            label="Mark Taken"
                            size="sm"
                            loading={busyId === s.id}
                            onPress={() => logDose(s.id, 'TAKEN')}
                          />
                          <Button
                            label="Missed"
                            variant="secondary"
                            size="sm"
                            onPress={() => logDose(s.id, 'MISSED')}
                          />
                          <Button
                            label="Skip"
                            variant="tertiary"
                            size="sm"
                            onPress={() => logDose(s.id, 'SKIPPED')}
                          />
                        </View>
                      ) : null}
                    </View>
                    );
                  })}
                </View>
              )}
            </Card>
          }
          right={
            <Card fullHeight>
              <Text style={styles.sectionTitle}>Digital Prescriptions ({prescriptions.length})</Text>
              {prescriptions.length === 0 ? (
                <Text style={styles.sub}>
                  Finalized prescriptions from consultations will appear here automatically.
                </Text>
              ) : (
                <View style={styles.listGap}>
                  {prescriptions.map((rx) => (
                    <View key={rx.id} style={styles.rxCard}>
                      <View style={styles.rowBetween}>
                        <View style={styles.flexOne}>
                          <Text style={styles.medName}>{rx.code}</Text>
                          <Text style={styles.sub}>
                            {rx.doctor.user.fullName} • {rx.doctor.specialty}
                          </Text>
                        </View>
                        <StatusBadge label="Finalized" tone="info" icon="verified" />
                      </View>
                      {rx.instructions ? <Text style={styles.sub}>{rx.instructions}</Text> : null}
                      <View style={styles.rxItems}>
                        {rx.items.map((item) => (
                          <View key={item.id} style={styles.rowBetween}>
                            <Text style={[styles.itemLine, styles.flexOne]}>
                              • {item.medicineName} {item.dosage} ({item.route}) —{' '}
                              {item.frequencyPerDay}x/day for {item.durationDays} days
                            </Text>
                            {typeof item.remainingStockDays === 'number' &&
                            item.remainingStockDays <= 3 ? (
                              <StatusBadge
                                label={`Refill Soon (${item.remainingStockDays}d)`}
                                tone="warning"
                                icon="inventory"
                              />
                            ) : null}
                          </View>
                        ))}
                      </View>
                    </View>
                  ))}
                </View>
              )}
            </Card>
          }
        />
      ) : null}
    </AppShell>
  );
}

const styles = StyleSheet.create({
  sectionTitle: { ...typography.headlineSm, color: colors.textPrimary },
  sub: { ...typography.bodySm, color: colors.textSecondary },
  listGap: { gap: spacing.sm + 2 },
  medRow: {
    padding: 12,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
    gap: spacing.sm,
  },
  medHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  timePill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radii.sm,
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: colors.infoBorder,
  },
  timePillText: { ...typography.monoMd, color: colors.primary, fontSize: 13 },
  flexOne: { flex: 1, minWidth: 0, gap: 2 },
  medName: { ...typography.titleMd, color: colors.textPrimary },
  badgeStack: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, alignItems: 'center' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  rxCard: {
    padding: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
    gap: spacing.sm,
  },
  rxItems: {
    gap: 4,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.xs + 2,
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
  },
  itemLine: { ...typography.bodySm, color: colors.textPrimary },
});
