import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AppShell, NavItem } from '@/design-system/components/AppShell';
import { Card } from '@/design-system/components/Card';
import { Button } from '@/design-system/components/Button';
import { TextField } from '@/design-system/components/TextField';
import { StatusBadge } from '@/design-system/components/StatusBadge';
import {
  EmptyState,
  ErrorState,
  LoadingState,
  OfflineBanner,
  PermissionDeniedView,
} from '@/design-system/components/StateViews';
import { colors, radii, spacing, TOUCH_TARGET_MIN, typography } from '@/design-system/tokens';
import { getHomeRouteForRole, useAuth } from '@/features/auth/AuthContext';
import { apiRequest, ApiError } from '@/lib/api';
import { useMediQSocket } from '@/lib/useMediQSocket';

interface QueueItem {
  appointmentId: string;
  tokenCode: string;
  status: string;
  patientId: string;
  patientName: string;
  patientMrn: string;
  scheduledStart: string;
  estimatedStartAt: string | null;
  delayMinutes: number;
  visitReason: string;
}

interface QueueResponse {
  queue: {
    doctorId: string;
    availabilityStatus: 'AVAILABLE' | 'BUSY' | 'ON_BREAK' | 'UNAVAILABLE';
    expectedReturnAt: string | null;
    currentServingToken: string | null;
    waitingCount: number;
    completedCount: number;
    items: QueueItem[];
  };
}

interface LabReq {
  id: string;
  requestCode: string;
  testName: string;
  status: string;
  patient: { id: string; mrn: string; user: { fullName: string } };
}

export default function DoctorDashboardScreen() {
  const { user, signOut } = useAuth();
  const router = useRouter();

  const [queueData, setQueueData] = useState<QueueResponse['queue'] | null>(null);
  const [labRequests, setLabRequests] = useState<LabReq[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Availability / Emergency / Break controls
  const [reasonCategory, setReasonCategory] = useState<
    'EMERGENCY' | 'LUNCH_BREAK' | 'PERSONAL_BREAK' | 'OTHER'
  >('EMERGENCY');
  const [returnTimeHhMm, setReturnTimeHhMm] = useState('15:30');
  const [operationalNote, setOperationalNote] = useState('');
  const [availBusy, setAvailBusy] = useState(false);

  // Clinical actions for active consultation
  const [activeConsultationId, setActiveConsultationId] = useState<string | null>(null);
  const [clinicalNotes, setClinicalNotes] = useState('');
  const [rxMedName, setRxMedName] = useState('');
  const [rxDosage, setRxDosage] = useState('');
  const [rxTimes, setRxTimes] = useState('09:00,21:00');
  const [rxDays, setRxDays] = useState('14');
  const [labTestName, setLabTestName] = useState('');
  const [followUpReason, setFollowUpReason] = useState('');
  const [followUpWindow, setFollowUpWindow] = useState('In 2 weeks');

  const doctorId = user?.doctorProfile?.id;
  const today = new Date().toISOString().slice(0, 10);

  const loadDoctorWorkspace = useCallback(async () => {
    if (!doctorId) return;
    setLoading(true);
    setError(null);
    try {
      const [qRes, lRes] = await Promise.all([
        apiRequest<QueueResponse>(`/queue/doctor/${doctorId}?date=${today}`),
        apiRequest<{ labRequests: LabReq[] }>('/lab-requests'),
      ]);
      setQueueData(qRes.queue);
      setLabRequests(lRes.labRequests);

      const active = qRes.queue.items.find((i) => i.status === 'IN_CONSULTATION');
      if (active) {
        const detail = await apiRequest<{
          appointment: { consultation?: { id: string } | null };
        }>(`/appointments/${active.appointmentId}`);
        setActiveConsultationId(detail.appointment.consultation?.id ?? null);
      } else {
        setActiveConsultationId(null);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load doctor dashboard.');
    } finally {
      setLoading(false);
    }
  }, [doctorId, today]);

  useEffect(() => {
    if (user?.role === 'DOCTOR') void loadDoctorWorkspace();
  }, [user?.role, loadDoctorWorkspace]);

  const { connected, retryConnection } = useMediQSocket({
    onQueueUpdated: () => void loadDoctorWorkspace(),
    onAvailabilityChanged: () => void loadDoctorWorkspace(),
  });

  if (!user) return null;

  if (user.role !== 'DOCTOR') {
    return (
      <View style={styles.guard}>
        <PermissionDeniedView
          requiredRole="Doctor"
          onBack={() => router.replace(getHomeRouteForRole(user.role) as never)}
        />
      </View>
    );
  }

  const navItems: NavItem[] = [
    { label: 'Dashboard', href: '/(app)/doctor', icon: 'dashboard' },
    { label: 'Profile', href: '/(app)/profile', icon: 'person' },
  ];

  const updateAvailability = async (
    status: 'AVAILABLE' | 'BUSY' | 'ON_BREAK' | 'UNAVAILABLE'
  ) => {
    setAvailBusy(true);
    setNotice(null);
    setError(null);
    try {
      const expectedReturnAt =
        status === 'ON_BREAK' || status === 'UNAVAILABLE'
          ? returnTimeHhMm.trim()
            ? new Date(`${today}T${returnTimeHhMm.trim()}:00+05:30`).toISOString()
            : null
          : null;

      const res = await apiRequest<{ affectedNotifiedCount: number }>(
        '/doctor-availability/me',
        {
          method: 'POST',
          body: JSON.stringify({
            status,
            reasonCategory:
              status === 'ON_BREAK' || status === 'UNAVAILABLE' ? reasonCategory : undefined,
            expectedReturnAt,
            operationalNote: operationalNote || undefined,
          }),
        }
      );
      setNotice(
        `Status updated to ${status}. ${res.affectedNotifiedCount} affected patient(s) notified.`
      );
      await loadDoctorWorkspace();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update availability.');
    } finally {
      setAvailBusy(false);
    }
  };

  const resumeAppointments = async () => {
    setAvailBusy(true);
    setNotice(null);
    try {
      await apiRequest('/doctor-availability/me/resume', { method: 'POST', body: '{}' });
      setNotice('Appointments resumed. Queue estimates recalculated.');
      await loadDoctorWorkspace();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to resume appointments.');
    } finally {
      setAvailBusy(false);
    }
  };

  const callNext = async (appointmentId: string) => {
    setError(null);
    try {
      await apiRequest(`/queue/${appointmentId}/call`, { method: 'POST' });
      await loadDoctorWorkspace();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to start consultation.');
    }
  };

  const completeConsult = async (appointmentId: string) => {
    setError(null);
    try {
      await apiRequest(`/queue/${appointmentId}/complete`, {
        method: 'POST',
        body: JSON.stringify({ clinicalNotes: clinicalNotes || undefined }),
      });
      setClinicalNotes('');
      await loadDoctorWorkspace();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to complete consultation.');
    }
  };

  const issuePrescription = async () => {
    if (!activeConsultationId || !rxMedName.trim() || !rxDosage.trim()) return;
    setError(null);
    try {
      const timings = rxTimes
        .split(',')
        .map((t) => t.trim())
        .filter((t) => /^\d{2}:\d{2}$/.test(t));
      await apiRequest('/prescriptions', {
        method: 'POST',
        body: JSON.stringify({
          consultationId: activeConsultationId,
          items: [
            {
              medicineName: rxMedName.trim(),
              dosage: rxDosage.trim(),
              frequencyPerDay: timings.length || 1,
              timingLabels: timings.length ? timings : ['09:00'],
              durationDays: Number(rxDays) || 7,
            },
          ],
        }),
      });
      setRxMedName('');
      setRxDosage('');
      setNotice('Digital prescription created and medicine reminders scheduled.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not create prescription.');
    }
  };

  const orderLabTest = async (patientId: string) => {
    if (!labTestName.trim()) return;
    setError(null);
    try {
      await apiRequest('/lab-requests', {
        method: 'POST',
        body: JSON.stringify({
          patientId,
          consultationId: activeConsultationId ?? undefined,
          testName: labTestName.trim(),
        }),
      });
      setLabTestName('');
      setNotice('Lab test ordered and sent to Clinic Staff desk.');
      await loadDoctorWorkspace();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not order lab test.');
    }
  };

  const recommendFollowUp = async () => {
    if (!activeConsultationId || !followUpReason.trim()) return;
    setError(null);
    try {
      const earliest = new Date(Date.now() + 7 * 86400000).toISOString();
      const latest = new Date(Date.now() + 21 * 86400000).toISOString();
      await apiRequest('/follow-ups', {
        method: 'POST',
        body: JSON.stringify({
          consultationId: activeConsultationId,
          recommendedWindow: followUpWindow,
          earliestDate: earliest,
          latestDate: latest,
          reason: followUpReason.trim(),
        }),
      });
      setFollowUpReason('');
      setNotice('Follow-up recommendation sent to patient.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save follow-up.');
    }
  };

  const activeConsult = queueData?.items.find((i) => i.status === 'IN_CONSULTATION');
  const waitingQueue = queueData?.items.filter((i) =>
    ['WAITING', 'CHECKED_IN', 'CONFIRMED'].includes(i.status)
  ) ?? [];

  return (
    <AppShell
      portalLabel="Doctor Portal"
      userName={user.fullName}
      userMeta={user.doctorProfile?.specialty}
      navItems={navItems}
      headerTitle="Doctor Operations & Queue"
      headerAction={
        <Button
          label="Sign Out"
          variant="secondary"
          icon="logout"
          onPress={async () => {
            await signOut();
            router.replace('/(auth)/login' as never);
          }}
        />
      }
      sidebarFooter={
        <View style={{ gap: 4 }}>
          <Text style={styles.footTitle}>{user.doctorProfile?.roomNumber ?? 'Room'}</Text>
          <Text style={styles.footSub}>Live Queue & Availability Synced</Text>
        </View>
      }
    >
      {!connected ? <OfflineBanner onRetry={retryConnection} /> : null}
      {loading ? <LoadingState message="Loading live queue and clinical tasks..." /> : null}
      {error ? <ErrorState description={error} onRetry={loadDoctorWorkspace} /> : null}
      {notice ? (
        <Card variant="soft">
          <Text style={styles.notice}>{notice}</Text>
        </Card>
      ) : null}

      {/* Availability, Break & Emergency Controls */}
      {queueData ? (
        <Card>
          <View style={styles.rowBetween}>
            <View style={styles.flexOne}>
              <Text style={styles.sectionTitle}>Doctor Availability & Break Controls</Text>
              <Text style={styles.sub}>
                Update status or report an emergency. Affected upcoming appointments recalculate automatically.
              </Text>
            </View>
            <StatusBadge
              label={queueData.availabilityStatus}
              tone={
                queueData.availabilityStatus === 'AVAILABLE'
                  ? 'success'
                  : queueData.availabilityStatus === 'ON_BREAK'
                    ? 'warning'
                    : queueData.availabilityStatus === 'UNAVAILABLE'
                      ? 'error'
                      : 'info'
              }
              icon="schedule"
            />
          </View>

          <View style={styles.chipRow}>
            {(['AVAILABLE', 'BUSY', 'ON_BREAK', 'UNAVAILABLE'] as const).map((st) => (
              <Pressable
                key={st}
                onPress={() => void updateAvailability(st)}
                style={[
                  styles.chip,
                  queueData.availabilityStatus === st && styles.chipActive,
                ]}
              >
                <Text
                  style={[
                    styles.chipText,
                    queueData.availabilityStatus === st && { color: colors.onPrimary },
                  ]}
                >
                  {st.replace('_', ' ')}
                </Text>
              </Pressable>
            ))}
          </View>

          <View style={styles.chipRow}>
            {(['EMERGENCY', 'LUNCH_BREAK', 'PERSONAL_BREAK'] as const).map((cat) => (
              <Pressable
                key={cat}
                onPress={() => setReasonCategory(cat)}
                style={[styles.chip, reasonCategory === cat && styles.chipActive]}
              >
                <Text
                  style={[
                    styles.chipText,
                    reasonCategory === cat && { color: colors.onPrimary },
                  ]}
                >
                  {cat.replace('_', ' ')}
                </Text>
              </Pressable>
            ))}
          </View>

          <TextField
            label="Expected Return Time (HH:mm 24h, leave blank if unknown)"
            value={returnTimeHhMm}
            onChangeText={setReturnTimeHhMm}
            placeholder="15:30"
          />
          <TextField
            label="Operational Note (No sensitive details)"
            value={operationalNote}
            onChangeText={setOperationalNote}
            placeholder="Attending urgent case; will resume shortly"
          />

          <View style={styles.chipRow}>
            <Button
              label="Apply Break / Emergency & Notify"
              variant="danger"
              loading={availBusy}
              onPress={() => void updateAvailability('UNAVAILABLE')}
            />
            {queueData.availabilityStatus !== 'AVAILABLE' ? (
              <Button
                label="Resume Appointments"
                loading={availBusy}
                onPress={() => void resumeAppointments()}
              />
            ) : null}
          </View>
        </Card>
      ) : null}

      {/* KPI Strip */}
      {queueData ? (
        <View style={styles.kpiGrid}>
          <Card style={styles.kpiCard}>
            <Text style={styles.sub}>Waiting</Text>
            <Text style={styles.kpiVal}>{queueData.waitingCount}</Text>
          </Card>
          <Card style={styles.kpiCard}>
            <Text style={styles.sub}>Consulting</Text>
            <Text style={[styles.kpiVal, { color: colors.primary }]}>
              {queueData.currentServingToken ?? '—'}
            </Text>
          </Card>
          <Card style={styles.kpiCard}>
            <Text style={styles.sub}>Completed</Text>
            <Text style={styles.kpiVal}>{queueData.completedCount}</Text>
          </Card>
          <Card style={styles.kpiCard}>
            <Text style={styles.sub}>Lab Requests</Text>
            <Text style={styles.kpiVal}>{labRequests.length}</Text>
          </Card>
        </View>
      ) : null}

      {/* Active Consultation Panel */}
      {activeConsult ? (
        <Card variant="highlight">
          <View style={styles.rowBetween}>
            <Text style={styles.sectionTitle}>
              Currently Consulting: {activeConsult.patientName} ({activeConsult.tokenCode})
            </Text>
            <StatusBadge label="In Consultation" tone="teal" icon="medical-services" />
          </View>
          <Text style={styles.sub}>
            MRN: {activeConsult.patientMrn} • Reason: {activeConsult.visitReason}
          </Text>

          <TextField
            label="Consultation Notes"
            value={clinicalNotes}
            onChangeText={setClinicalNotes}
            placeholder="Clinical observations..."
          />
          <Button
            label="Complete Consultation"
            icon="done-all"
            onPress={() => void completeConsult(activeConsult.appointmentId)}
          />

          {activeConsultationId ? (
            <View style={styles.subForms}>
              <Text style={styles.subHeading}>Create Digital Prescription</Text>
              <TextField
                label="Medicine Name"
                value={rxMedName}
                onChangeText={setRxMedName}
                placeholder="Metformin"
              />
              <TextField
                label="Dosage"
                value={rxDosage}
                onChangeText={setRxDosage}
                placeholder="500 mg"
              />
              <TextField
                label="Reminder Times (HH:mm comma-separated)"
                value={rxTimes}
                onChangeText={setRxTimes}
              />
              <TextField label="Duration (days)" value={rxDays} onChangeText={setRxDays} />
              <Button label="Finalize Prescription" onPress={() => void issuePrescription()} />

              <Text style={styles.subHeading}>Order Lab Test</Text>
              <TextField
                label="Lab Test Name"
                value={labTestName}
                onChangeText={setLabTestName}
                placeholder="Complete Blood & HbA1c Panel"
              />
              <Button
                label="Send Lab Request to Clinic Staff"
                variant="secondary"
                onPress={() => void orderLabTest(activeConsult.patientId)}
              />

              <Text style={styles.subHeading}>Recommend Follow-Up</Text>
              <TextField
                label="Suggested Window"
                value={followUpWindow}
                onChangeText={setFollowUpWindow}
              />
              <TextField
                label="Follow-Up Reason"
                value={followUpReason}
                onChangeText={setFollowUpReason}
                placeholder="Review lab results & BP"
              />
              <Button
                label="Recommend Follow-Up"
                variant="secondary"
                onPress={() => void recommendFollowUp()}
              />
            </View>
          ) : null}
        </Card>
      ) : null}

      {/* Waiting Queue List */}
      <Card>
        <Text style={styles.sectionTitle}>Waiting Queue ({waitingQueue.length})</Text>
        {waitingQueue.length === 0 ? (
          <EmptyState
            icon="groups"
            title="No waiting patients"
            description="Checked-in patients will appear here automatically."
          />
        ) : (
          waitingQueue.map((item) => (
            <View key={item.appointmentId} style={styles.queueRow}>
              <View style={styles.flexOne}>
                <Text style={styles.queueTitle}>
                  {item.tokenCode} • {item.patientName} ({item.patientMrn})
                </Text>
                <Text style={styles.sub}>
                  {item.visitReason} • Status: {item.status}
                  {item.delayMinutes > 0 ? ` • Delayed +${item.delayMinutes}m` : ''}
                </Text>
              </View>
              {['WAITING', 'CHECKED_IN'].includes(item.status) && !activeConsult ? (
                <Button
                  label="Start Consultation"
                  onPress={() => void callNext(item.appointmentId)}
                />
              ) : null}
            </View>
          ))
        )}
      </Card>
    </AppShell>
  );
}

const styles = StyleSheet.create({
  guard: { flex: 1, justifyContent: 'center', padding: spacing.lg, backgroundColor: colors.surface },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  flexOne: { flex: 1 },
  sectionTitle: { ...typography.headlineSm, color: colors.textPrimary },
  subHeading: { ...typography.titleMd, color: colors.primary, marginTop: spacing.sm },
  sub: { ...typography.bodySm, color: colors.textSecondary },
  notice: { ...typography.labelMd, color: colors.primary },
  footTitle: { ...typography.labelMd, color: colors.textPrimary },
  footSub: { ...typography.bodySm, color: colors.textSecondary },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceLow,
    borderWidth: 1,
    borderColor: colors.border,
    justifyContent: 'center',
  },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { ...typography.labelMd, color: colors.textPrimary },
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  kpiCard: { flex: 1, minWidth: 150 },
  kpiVal: { ...typography.headlineLg, color: colors.textPrimary },
  subForms: {
    marginTop: spacing.md,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    gap: spacing.sm,
  },
  queueRow: {
    padding: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceLow,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  queueTitle: { ...typography.titleMd, color: colors.textPrimary },
});
