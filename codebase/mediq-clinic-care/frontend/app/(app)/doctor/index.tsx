import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AppShell, NavItem } from '@/design-system/components/AppShell';
import { Card } from '@/design-system/components/Card';
import { Button } from '@/design-system/components/Button';
import { TextField } from '@/design-system/components/TextField';
import { StatusBadge } from '@/design-system/components/StatusBadge';
import { SplitRow } from '@/design-system/components/Layout';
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
import { formatClinicTime, getClinicTodayDate, getUpcomingClinicDates } from '@/lib/dateUtils';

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
  delayReasonLabel: string | null;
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

interface LabDetail {
  labRequest: LabReq;
  report: {
    originalName: string;
    markers: Array<{ name: string; value: string; unit?: string; referenceRange?: string }>;
    aiSummary?: { plainLanguageSummary?: string; disclaimer: string; unavailableReason?: string };
  } | null;
}

export default function DoctorDashboardScreen() {
  const { user } = useAuth();
  const router = useRouter();

  const dateChoices = getUpcomingClinicDates(5);
  const [selectedDate, setSelectedDate] = useState(getClinicTodayDate());
  const [queueData, setQueueData] = useState<QueueResponse['queue'] | null>(null);
  const [labRequests, setLabRequests] = useState<LabReq[]>([]);
  const [selectedLabDetail, setSelectedLabDetail] = useState<LabDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Availability / Emergency / Break controls
  const [reasonCategory, setReasonCategory] = useState<
    'EMERGENCY' | 'LUNCH_BREAK' | 'PERSONAL_BREAK' | 'OTHER'
  >('EMERGENCY');
  const [returnPresetMin, setReturnPresetMin] = useState<number | 'custom' | 'unknown'>(60);
  const [returnTimeHhMm, setReturnTimeHhMm] = useState('15:30');
  const [operationalNote, setOperationalNote] = useState('');
  const [availBusy, setAvailBusy] = useState(false);

  // Clinical Tools Tabs
  const [clinicalTab, setClinicalTab] = useState<'rx' | 'lab' | 'followup' | 'review'>('rx');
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

  const loadDoctorWorkspace = useCallback(async () => {
    if (!doctorId) return;
    setLoading(true);
    setError(null);
    try {
      const [qRes, lRes] = await Promise.all([
        apiRequest<QueueResponse>(
          `/queue/doctor/${doctorId}?date=${encodeURIComponent(selectedDate)}`
        ),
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
  }, [doctorId, selectedDate]);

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

  const computeExpectedReturnIso = (status: string): string | null => {
    if (status !== 'ON_BREAK' && status !== 'UNAVAILABLE') return null;
    if (returnPresetMin === 'unknown') return null;
    if (typeof returnPresetMin === 'number') {
      return new Date(Date.now() + returnPresetMin * 60000).toISOString();
    }
    return returnTimeHhMm.trim()
      ? new Date(`${getClinicTodayDate()}T${returnTimeHhMm.trim()}:00+05:30`).toISOString()
      : null;
  };

  const updateAvailability = async (
    status: 'AVAILABLE' | 'BUSY' | 'ON_BREAK' | 'UNAVAILABLE'
  ) => {
    setAvailBusy(true);
    setNotice(null);
    setError(null);
    try {
      const res = await apiRequest<{ affectedNotifiedCount: number }>(
        '/doctor-availability/me',
        {
          method: 'POST',
          body: JSON.stringify({
            status,
            reasonCategory:
              status === 'ON_BREAK' || status === 'UNAVAILABLE' ? reasonCategory : undefined,
            expectedReturnAt: computeExpectedReturnIso(status),
            operationalNote: operationalNote || undefined,
          }),
        }
      );
      setNotice(
        `Availability updated to ${status.replace('_', ' ')}. ${res.affectedNotifiedCount} affected patient(s) notified.`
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

  const completeConsult = async (appointmentId: string, andCallNext = false) => {
    setError(null);
    try {
      await apiRequest(`/queue/${appointmentId}/complete`, {
        method: 'POST',
        body: JSON.stringify({ clinicalNotes: clinicalNotes || undefined }),
      });
      setClinicalNotes('');
      if (andCallNext) {
        const nextWaiting = queueData?.items.find((i) =>
          ['WAITING', 'CHECKED_IN'].includes(i.status)
        );
        if (nextWaiting) {
          await apiRequest(`/queue/${nextWaiting.appointmentId}/call`, { method: 'POST' });
        }
      }
      await loadDoctorWorkspace();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to complete consultation.');
    }
  };

  const issuePrescription = async () => {
    if (!activeConsultationId || !rxMedName.trim() || !rxDosage.trim()) {
      setError('Start a consultation and enter medicine name + dosage.');
      return;
    }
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
      setNotice('Digital prescription finalized and medicine reminders scheduled.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not create prescription.');
    }
  };

  const orderLabTest = async (patientId: string) => {
    if (!labTestName.trim()) {
      setError('Enter a lab test name.');
      return;
    }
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
    if (!activeConsultationId || !followUpReason.trim()) {
      setError('Start a consultation and enter follow-up reason.');
      return;
    }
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

  const reviewLabReport = async (labId: string) => {
    setError(null);
    try {
      const detail = await apiRequest<LabDetail>(`/lab-reports/${labId}`);
      setSelectedLabDetail(detail);
      setClinicalTab('review');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to open lab report.');
    }
  };

  const activeConsult = queueData?.items.find((i) => i.status === 'IN_CONSULTATION');
  const waitingQueue =
    queueData?.items.filter((i) => ['WAITING', 'CHECKED_IN'].includes(i.status)) ?? [];
  const upcomingQueue =
    queueData?.items.filter((i) => ['CONFIRMED', 'RESCHEDULE_REQUESTED'].includes(i.status)) ?? [];
  const delayedItems = queueData?.items.filter((i) => i.delayMinutes > 0) ?? [];
  const totalCount =
    (queueData?.items.length ?? 0) + (queueData?.completedCount ?? 0);

  return (
    <AppShell
      portalLabel="Doctor Portal"
      userName={user.fullName}
      userMeta={user.doctorProfile?.specialty}
      navItems={navItems}
      headerTitle="Doctor Operations & Queue"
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

      {/* Date Filter */}
      <View style={styles.chipRow}>
        {dateChoices.map((dc) => (
          <Pressable
            key={dc.dateStr}
            onPress={() => setSelectedDate(dc.dateStr)}
            style={[styles.chip, selectedDate === dc.dateStr && styles.chipActive]}
          >
            <Text
              style={[
                styles.chipText,
                selectedDate === dc.dateStr && { color: colors.onPrimary },
              ]}
            >
              {dc.shortLabel} ({dc.dateStr})
            </Text>
          </Pressable>
        ))}
      </View>

      {/* Availability, Break & Emergency Controls (6+6 Split) */}
      {queueData ? (
        <Card>
          <View style={styles.rowBetween}>
            <View style={styles.flexOne}>
              <Text style={styles.sectionTitle}>Doctor Availability & Break Controls</Text>
              <Text style={styles.sub}>
                Update your status or report an emergency. Upcoming queue estimates update automatically across all portals.
              </Text>
            </View>
            <StatusBadge
              label={queueData.availabilityStatus.replace('_', ' ')}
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
                style={[styles.chip, queueData.availabilityStatus === st && styles.chipActive]}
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

          <SplitRow
            leftWeight={6}
            rightWeight={6}
            left={
              <View style={styles.softBox}>
                <Text style={styles.subHeading}>Break / Emergency Details</Text>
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

                <Text style={styles.sub}>Expected Return</Text>
                <View style={styles.chipRow}>
                  {([30, 60, 90, 'unknown', 'custom'] as const).map((preset) => (
                    <Pressable
                      key={String(preset)}
                      onPress={() => setReturnPresetMin(preset)}
                      style={[styles.chip, returnPresetMin === preset && styles.chipActive]}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          returnPresetMin === preset && { color: colors.onPrimary },
                        ]}
                      >
                        {typeof preset === 'number'
                          ? `+${preset} min`
                          : preset === 'unknown'
                            ? 'Unknown'
                            : 'Custom Time'}
                      </Text>
                    </Pressable>
                  ))}
                </View>

                {returnPresetMin === 'custom' ? (
                  <TextField
                    label="Custom Return Time (HH:mm 24h)"
                    value={returnTimeHhMm}
                    onChangeText={setReturnTimeHhMm}
                    placeholder="15:30"
                  />
                ) : null}

                <TextField
                  label="Operational Note (No private details)"
                  value={operationalNote}
                  onChangeText={setOperationalNote}
                  placeholder="Attending urgent case; will resume shortly"
                />

                <View style={styles.chipRow}>
                  <Button
                    label="Apply Break / Emergency & Notify"
                    variant="danger"
                    loading={availBusy}
                    onPress={() =>
                      void updateAvailability(
                        reasonCategory === 'EMERGENCY' ? 'UNAVAILABLE' : 'ON_BREAK'
                      )
                    }
                  />
                  {queueData.availabilityStatus !== 'AVAILABLE' ? (
                    <Button
                      label="Resume Appointments"
                      loading={availBusy}
                      onPress={() => void resumeAppointments()}
                    />
                  ) : null}
                </View>
              </View>
            }
            right={
              <View style={styles.softBox}>
                <Text style={styles.subHeading}>
                  Affected Upcoming Appointments ({delayedItems.length})
                </Text>
                {delayedItems.length === 0 ? (
                  <Text style={styles.sub}>
                    All appointments are currently on schedule. Confirmed slots remain preserved when delays occur.
                  </Text>
                ) : (
                  delayedItems.map((item) => (
                    <View key={item.appointmentId} style={styles.affectedRow}>
                      <View>
                        <Text style={styles.queueTitle}>
                          {item.patientName} ({item.tokenCode})
                        </Text>
                        <Text style={styles.sub}>
                          Confirmed: {formatClinicTime(item.scheduledStart)}
                        </Text>
                      </View>
                      <StatusBadge
                        label={
                          item.estimatedStartAt
                            ? `Est. ${formatClinicTime(item.estimatedStartAt)}`
                            : 'Time being updated'
                        }
                        tone="warning"
                        icon="schedule"
                      />
                    </View>
                  ))
                )}
              </View>
            }
          />
        </Card>
      ) : null}

      {/* 6 KPI Strip */}
      {queueData ? (
        <View style={styles.kpiGrid}>
          <Card style={styles.kpiCard}>
            <Text style={styles.sub}>Total ({selectedDate})</Text>
            <Text style={styles.kpiVal}>{totalCount}</Text>
          </Card>
          <Card style={styles.kpiCard}>
            <Text style={styles.sub}>Waiting</Text>
            <Text style={[styles.kpiVal, { color: colors.primary }]}>
              {queueData.waitingCount}
            </Text>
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
            <Text style={styles.sub}>Pending Labs</Text>
            <Text style={[styles.kpiVal, { color: colors.error }]}>
              {labRequests.filter((l) => l.status !== 'READY').length}
            </Text>
          </Card>
          <Card style={styles.kpiCard}>
            <Text style={styles.sub}>Upcoming</Text>
            <Text style={styles.kpiVal}>{upcomingQueue.length}</Text>
          </Card>
        </View>
      ) : null}

      {/* Main 2-Column Clinical Split (7 + 5) */}
      <SplitRow
        leftWeight={7}
        rightWeight={5}
        left={
          <View style={{ gap: spacing.lg }}>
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
                <View style={styles.chipRow}>
                  <Button
                    label="Complete & Call Next"
                    icon="done-all"
                    onPress={() => void completeConsult(activeConsult.appointmentId, true)}
                  />
                  <Button
                    label="Complete Only"
                    variant="secondary"
                    onPress={() => void completeConsult(activeConsult.appointmentId, false)}
                  />
                </View>
              </Card>
            ) : null}

            <Card>
              <Text style={styles.sectionTitle}>
                Checked-In Waiting Queue ({waitingQueue.length})
              </Text>
              {waitingQueue.length === 0 ? (
                <EmptyState
                  icon="groups"
                  title="No checked-in patients waiting"
                  description="Patients checked in by Clinic Staff will appear here ready to call."
                />
              ) : (
                waitingQueue.map((item) => (
                  <View key={item.appointmentId} style={styles.queueRow}>
                    <View style={styles.flexOne}>
                      <Text style={styles.queueTitle}>
                        {item.tokenCode} • {item.patientName} ({item.patientMrn})
                      </Text>
                      <Text style={styles.sub}>
                        {item.visitReason} • Slot {formatClinicTime(item.scheduledStart)}
                      </Text>
                    </View>
                    {!activeConsult ? (
                      <Button
                        label="Start Consultation"
                        onPress={() => void callNext(item.appointmentId)}
                      />
                    ) : null}
                  </View>
                ))
              )}

              {upcomingQueue.length > 0 ? (
                <View style={{ gap: spacing.sm, marginTop: spacing.sm }}>
                  <Text style={styles.subHeading}>
                    Upcoming (Not Yet Checked In — {upcomingQueue.length})
                  </Text>
                  {upcomingQueue.map((item) => (
                    <View key={item.appointmentId} style={styles.queueRow}>
                      <View style={styles.flexOne}>
                        <Text style={styles.queueTitle}>
                          {item.tokenCode} • {item.patientName}
                        </Text>
                        <Text style={styles.sub}>
                          Confirmed {formatClinicTime(item.scheduledStart)} • {item.status}
                        </Text>
                      </View>
                    </View>
                  ))}
                </View>
              ) : null}
            </Card>
          </View>
        }
        right={
          <Card>
            <Text style={styles.sectionTitle}>Clinical Workspace</Text>
            <View style={styles.chipRow}>
              {(
                [
                  { id: 'rx', label: 'Prescription' },
                  { id: 'lab', label: 'Order Lab' },
                  { id: 'followup', label: 'Follow-Up' },
                  { id: 'review', label: 'Lab Reports' },
                ] as const
              ).map((tab) => (
                <Pressable
                  key={tab.id}
                  onPress={() => setClinicalTab(tab.id)}
                  style={[styles.chip, clinicalTab === tab.id && styles.chipActive]}
                >
                  <Text
                    style={[
                      styles.chipText,
                      clinicalTab === tab.id && { color: colors.onPrimary },
                    ]}
                  >
                    {tab.label}
                  </Text>
                </Pressable>
              ))}
            </View>

            {clinicalTab === 'rx' ? (
              activeConsult && activeConsultationId ? (
                <View style={{ gap: spacing.sm }}>
                  <Text style={styles.sub}>
                    Prescribing for {activeConsult.patientName} ({activeConsult.tokenCode})
                  </Text>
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
                </View>
              ) : (
                <Text style={styles.sub}>
                  Start a consultation on the left to build and finalize a digital prescription.
                </Text>
              )
            ) : null}

            {clinicalTab === 'lab' ? (
              activeConsult ? (
                <View style={{ gap: spacing.sm }}>
                  <Text style={styles.sub}>
                    Ordering test for {activeConsult.patientName} ({activeConsult.patientMrn})
                  </Text>
                  <TextField
                    label="Lab Test Name"
                    value={labTestName}
                    onChangeText={setLabTestName}
                    placeholder="Complete Blood & HbA1c Panel"
                  />
                  <Button
                    label="Send Lab Request to Clinic Staff"
                    onPress={() => void orderLabTest(activeConsult.patientId)}
                  />
                </View>
              ) : (
                <Text style={styles.sub}>
                  Start a consultation on the left to order a lab test for the patient.
                </Text>
              )
            ) : null}

            {clinicalTab === 'followup' ? (
              activeConsult && activeConsultationId ? (
                <View style={{ gap: spacing.sm }}>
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
                  <Button label="Recommend Follow-Up" onPress={() => void recommendFollowUp()} />
                </View>
              ) : (
                <Text style={styles.sub}>
                  Start a consultation on the left to issue a follow-up recommendation.
                </Text>
              )
            ) : null}

            {clinicalTab === 'review' ? (
              <View style={{ gap: spacing.sm }}>
                {labRequests.length === 0 ? (
                  <Text style={styles.sub}>No lab requests ordered yet.</Text>
                ) : (
                  labRequests.map((l) => (
                    <View key={l.id} style={styles.queueRow}>
                      <View style={styles.flexOne}>
                        <Text style={styles.queueTitle}>
                          {l.testName} • {l.patient.user.fullName}
                        </Text>
                        <Text style={styles.sub}>
                          {l.requestCode} • Status: {l.status}
                        </Text>
                      </View>
                      {l.status === 'READY' ? (
                        <Button
                          label="Review"
                          variant="secondary"
                          onPress={() => void reviewLabReport(l.id)}
                        />
                      ) : null}
                    </View>
                  ))
                )}

                {selectedLabDetail?.report ? (
                  <View style={styles.softBox}>
                    <Text style={styles.subHeading}>
                      {selectedLabDetail.labRequest.testName} — Results
                    </Text>
                    {selectedLabDetail.report.markers.map((m, idx) => (
                      <Text key={idx} style={styles.sub}>
                        • {m.name}: {m.value} {m.unit ?? ''}{' '}
                        {m.referenceRange ? `(Ref: ${m.referenceRange})` : ''}
                      </Text>
                    ))}
                  </View>
                ) : null}
              </View>
            ) : null}
          </Card>
        }
      />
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
  subHeading: { ...typography.titleMd, color: colors.primary },
  sub: { ...typography.bodySm, color: colors.textSecondary },
  notice: { ...typography.labelMd, color: colors.primary },
  footTitle: { ...typography.labelMd, color: colors.textPrimary },
  footSub: { ...typography.bodySm, color: colors.textSecondary },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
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
  softBox: {
    padding: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceLow,
    borderWidth: 1,
    borderColor: colors.border,
    gap: spacing.sm,
  },
  affectedRow: {
    padding: spacing.sm,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceLowest,
    borderWidth: 1,
    borderColor: colors.border,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
  },
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  kpiCard: { flex: 1, minWidth: 150 },
  kpiVal: { ...typography.headlineLg, color: colors.textPrimary },
  queueRow: {
    padding: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceLow,
    borderWidth: 1,
    borderColor: colors.border,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  queueTitle: { ...typography.titleMd, color: colors.textPrimary },
});
