import React, { useCallback, useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AppShell, NavItem } from '@/design-system/components/AppShell';
import { Card } from '@/design-system/components/Card';
import { Button } from '@/design-system/components/Button';
import { TextField } from '@/design-system/components/TextField';
import { StatusBadge } from '@/design-system/components/StatusBadge';
import {
  InfoBanner,
  PageHeader,
  ResponsiveGrid,
  SectionTabs,
  SplitRow,
} from '@/design-system/components/Layout';
import {
  EmptyState,
  ErrorState,
  LoadingState,
  OfflineBanner,
  PermissionDeniedView,
} from '@/design-system/components/StateViews';
import { colors, radii, spacing, typography } from '@/design-system/tokens';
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

  const [showBreakDrawer, setShowBreakDrawer] = useState(false);
  const [reasonCategory, setReasonCategory] = useState<
    'EMERGENCY' | 'LUNCH_BREAK' | 'PERSONAL_BREAK' | 'OTHER'
  >('EMERGENCY');
  const [returnPresetMin, setReturnPresetMin] = useState<number | 'custom' | 'unknown'>(60);
  const [returnTimeHhMm, setReturnTimeHhMm] = useState('15:30');
  const [operationalNote, setOperationalNote] = useState('');
  const [availBusy, setAvailBusy] = useState(false);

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
    { label: 'Console', href: '/(app)/doctor', icon: 'dashboard' },
    { label: 'Settings', href: '/(app)/profile', icon: 'settings' },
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
      setShowBreakDrawer(false);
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
  const breakExpanded =
    showBreakDrawer ||
    queueData?.availabilityStatus === 'ON_BREAK' ||
    queueData?.availabilityStatus === 'UNAVAILABLE';

  return (
    <AppShell
      portalLabel="Doctor Portal"
      userName={user.fullName}
      userMeta={user.doctorProfile?.specialty}
      navItems={navItems}
      headerTitle="Doctor Operations"
      sidebarFooter={
        <View style={{ gap: 2 }}>
          <Text style={styles.footTitle}>{user.doctorProfile?.roomNumber ?? 'Clinic Room'}</Text>
          <Text style={styles.sub}>Live Queue & Clinical Tools</Text>
        </View>
      }
    >
      {!connected ? <OfflineBanner onRetry={retryConnection} /> : null}

      <PageHeader
        title="Clinical Queue & Consultations"
        subtitle={`${user.doctorProfile?.specialty ?? 'Specialist'} • ${user.doctorProfile?.roomNumber ?? ''}`}
        badge={
          queueData ? (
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
          ) : undefined
        }
        actions={
          <View style={styles.actionRow}>
            <Button
              label={breakExpanded ? 'Hide Break Controls' : 'Break / Emergency'}
              variant="secondary"
              size="sm"
              icon="pause-circle-outline"
              onPress={() => setShowBreakDrawer((v) => !v)}
            />
            <Button
              label="Refresh"
              variant="secondary"
              size="sm"
              icon="refresh"
              onPress={loadDoctorWorkspace}
            />
          </View>
        }
      />

      {loading ? <LoadingState message="Loading live queue and clinical tasks..." /> : null}
      {error ? <ErrorState description={error} onRetry={loadDoctorWorkspace} /> : null}
      {notice ? (
        <InfoBanner tone="info" message={notice} onDismiss={() => setNotice(null)} />
      ) : null}

      {/* Quick Availability + Date Switcher Strip */}
      {queueData ? (
        <Card padding="md">
          <View style={styles.toolbarSplit}>
            <View style={styles.toolbarGroup}>
              <Text style={styles.toolbarLabel}>Quick Status</Text>
              <View style={styles.chipRow}>
                {(['AVAILABLE', 'BUSY', 'ON_BREAK', 'UNAVAILABLE'] as const).map((st) => (
                  <Pressable
                    key={st}
                    onPress={() => void updateAvailability(st)}
                    style={[
                      styles.chip,
                      queueData.availabilityStatus === st && styles.chipActive,
                      Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null,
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
            </View>

            <View style={styles.toolbarGroup}>
              <Text style={styles.toolbarLabel}>Clinic Date</Text>
              <View style={styles.chipRow}>
                {dateChoices.slice(0, 4).map((dc) => (
                  <Pressable
                    key={dc.dateStr}
                    onPress={() => setSelectedDate(dc.dateStr)}
                    style={[
                      styles.chip,
                      selectedDate === dc.dateStr && styles.chipActive,
                      Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null,
                    ]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        selectedDate === dc.dateStr && { color: colors.onPrimary },
                      ]}
                    >
                      {dc.shortLabel}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
          </View>

          {breakExpanded ? (
            <View style={styles.drawerDivider}>
              <SplitRow
                leftWeight={6}
                rightWeight={6}
                left={
                  <View style={styles.softBox}>
                    <Text style={styles.subHeading}>Break / Emergency Controls</Text>
                    <View style={styles.chipRow}>
                      {(['EMERGENCY', 'LUNCH_BREAK', 'PERSONAL_BREAK'] as const).map((cat) => (
                        <Pressable
                          key={cat}
                          onPress={() => setReasonCategory(cat)}
                          style={[
                            styles.chip,
                            reasonCategory === cat && styles.chipActive,
                            Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null,
                          ]}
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

                    <Text style={styles.toolbarLabel}>Expected Return Window</Text>
                    <View style={styles.chipRow}>
                      {([30, 60, 90, 'unknown', 'custom'] as const).map((preset) => (
                        <Pressable
                          key={String(preset)}
                          onPress={() => setReturnPresetMin(preset)}
                          style={[
                            styles.chip,
                            returnPresetMin === preset && styles.chipActive,
                            Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null,
                          ]}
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
                      label="Operational Note (Visible on Patient Notice)"
                      value={operationalNote}
                      onChangeText={setOperationalNote}
                      placeholder="Attending urgent case; will resume shortly"
                    />

                    <View style={styles.actionRow}>
                      <Button
                        label="Apply Break / Emergency"
                        variant="danger"
                        size="sm"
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
                          size="sm"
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
                      Affected Upcoming Visits ({delayedItems.length})
                    </Text>
                    {delayedItems.length === 0 ? (
                      <Text style={styles.sub}>
                        All appointments are currently on schedule. Confirmed slots remain preserved when delays occur.
                      </Text>
                    ) : (
                      delayedItems.map((item) => (
                        <View key={item.appointmentId} style={styles.affectedRow}>
                          <View style={styles.flexOne}>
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
                                : 'Updating'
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
            </View>
          ) : null}
        </Card>
      ) : null}

      {/* Symmetrical 6 KPI Strip */}
      {queueData ? (
        <ResponsiveGrid columnsDesktop={6} columnsTablet={3} columnsMobile={2} gap={spacing.md}>
          <Card padding="md" fullHeight>
            <Text style={styles.kpiLabel}>Total ({selectedDate.slice(5)})</Text>
            <Text style={styles.kpiVal}>{totalCount}</Text>
          </Card>
          <Card padding="md" fullHeight>
            <Text style={styles.kpiLabel}>Waiting</Text>
            <Text style={[styles.kpiVal, { color: colors.primary }]}>{queueData.waitingCount}</Text>
          </Card>
          <Card padding="md" fullHeight>
            <Text style={styles.kpiLabel}>Consulting</Text>
            <Text style={[styles.kpiVal, { color: colors.tertiary }]}>
              {queueData.currentServingToken ?? '—'}
            </Text>
          </Card>
          <Card padding="md" fullHeight>
            <Text style={styles.kpiLabel}>Completed</Text>
            <Text style={styles.kpiVal}>{queueData.completedCount}</Text>
          </Card>
          <Card padding="md" fullHeight>
            <Text style={styles.kpiLabel}>Pending Labs</Text>
            <Text style={[styles.kpiVal, { color: colors.warning }]}>
              {labRequests.filter((l) => l.status !== 'READY').length}
            </Text>
          </Card>
          <Card padding="md" fullHeight>
            <Text style={styles.kpiLabel}>Upcoming</Text>
            <Text style={styles.kpiVal}>{upcomingQueue.length}</Text>
          </Card>
        </ResponsiveGrid>
      ) : null}

      {/* Main 2-Column Clinical Split (7 + 5) */}
      <SplitRow
        leftWeight={7}
        rightWeight={5}
        left={
          <View style={{ gap: spacing.lg, flex: 1 }}>
            {activeConsult ? (
              <Card variant="highlight">
                <View style={styles.rowBetween}>
                  <View style={styles.flexOne}>
                    <Text style={styles.kicker}>IN CONSULTATION NOW</Text>
                    <Text style={styles.sectionTitle}>
                      {activeConsult.patientName} ({activeConsult.tokenCode})
                    </Text>
                  </View>
                  <StatusBadge label="Consulting" tone="teal" icon="medical-services" />
                </View>
                <Text style={styles.sub}>
                  MRN: {activeConsult.patientMrn} • Visit Reason: {activeConsult.visitReason}
                </Text>

                <TextField
                  label="Consultation Notes"
                  value={clinicalNotes}
                  onChangeText={setClinicalNotes}
                  multiline
                  placeholder="Enter clinical observations..."
                />
                <View style={styles.actionRow}>
                  <Button
                    label="Complete & Call Next"
                    icon="done-all"
                    size="sm"
                    onPress={() => void completeConsult(activeConsult.appointmentId, true)}
                  />
                  <Button
                    label="Complete Only"
                    variant="secondary"
                    size="sm"
                    onPress={() => void completeConsult(activeConsult.appointmentId, false)}
                  />
                </View>
              </Card>
            ) : null}

            <Card fullHeight>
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
                <View style={{ gap: spacing.sm }}>
                  {waitingQueue.map((item) => (
                    <View key={item.appointmentId} style={styles.queueRow}>
                      <View style={styles.tokenPill}>
                        <Text style={styles.tokenText}>{item.tokenCode}</Text>
                      </View>
                      <View style={styles.flexOne}>
                        <Text numberOfLines={1} style={styles.queueTitle}>
                          {item.patientName} ({item.patientMrn})
                        </Text>
                        <Text numberOfLines={1} style={styles.sub}>
                          {item.visitReason} • Slot {formatClinicTime(item.scheduledStart)}
                        </Text>
                      </View>
                      {!activeConsult ? (
                        <Button
                          label="Start"
                          size="sm"
                          onPress={() => void callNext(item.appointmentId)}
                        />
                      ) : null}
                    </View>
                  ))}
                </View>
              )}

              {upcomingQueue.length > 0 ? (
                <View style={{ gap: spacing.sm, marginTop: spacing.sm }}>
                  <Text style={styles.toolbarLabel}>
                    Upcoming (Not Checked In — {upcomingQueue.length})
                  </Text>
                  {upcomingQueue.map((item) => (
                    <View key={item.appointmentId} style={styles.queueRow}>
                      <View style={styles.tokenPill}>
                        <Text style={styles.tokenText}>{item.tokenCode}</Text>
                      </View>
                      <View style={styles.flexOne}>
                        <Text numberOfLines={1} style={styles.queueTitle}>
                          {item.patientName}
                        </Text>
                        <Text style={styles.sub}>
                          Slot {formatClinicTime(item.scheduledStart)} • {item.status}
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
          <Card fullHeight>
            <Text style={styles.sectionTitle}>Clinical Workspace</Text>
            <SectionTabs
              value={clinicalTab}
              onChange={setClinicalTab}
              items={[
                { id: 'rx', label: 'Prescription' },
                { id: 'lab', label: 'Order Lab' },
                { id: 'followup', label: 'Follow-Up' },
                { id: 'review', label: 'Labs', badgeCount: labRequests.filter((l) => l.status === 'READY').length },
              ]}
            />

            {clinicalTab === 'rx' ? (
              activeConsult && activeConsultationId ? (
                <View style={{ gap: spacing.sm + 2 }}>
                  <Text style={styles.sub}>
                    Prescribing for {activeConsult.patientName} ({activeConsult.tokenCode})
                  </Text>
                  <TextField
                    label="Medicine Name"
                    value={rxMedName}
                    onChangeText={setRxMedName}
                    placeholder="Metformin"
                  />
                  <ResponsiveGrid columnsDesktop={2} columnsTablet={2} columnsMobile={1} gap={spacing.sm}>
                    <TextField
                      label="Dosage"
                      value={rxDosage}
                      onChangeText={setRxDosage}
                      placeholder="500 mg"
                    />
                    <TextField label="Duration (days)" value={rxDays} onChangeText={setRxDays} />
                  </ResponsiveGrid>
                  <TextField
                    label="Reminder Times (HH:mm comma-separated)"
                    value={rxTimes}
                    onChangeText={setRxTimes}
                  />
                  <Button label="Finalize Prescription" size="sm" onPress={() => void issuePrescription()} />
                </View>
              ) : (
                <Text style={styles.sub}>
                  Start a consultation on the left to build and finalize a digital prescription.
                </Text>
              )
            ) : null}

            {clinicalTab === 'lab' ? (
              activeConsult ? (
                <View style={{ gap: spacing.sm + 2 }}>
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
                    size="sm"
                    onPress={() => void orderLabTest(activeConsult.patientId)}
                  />
                </View>
              ) : (
                <Text style={styles.sub}>
                  Start a consultation on the left to order a diagnostic lab test.
                </Text>
              )
            ) : null}

            {clinicalTab === 'followup' ? (
              activeConsult && activeConsultationId ? (
                <View style={{ gap: spacing.sm + 2 }}>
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
                  <Button label="Recommend Follow-Up" size="sm" onPress={() => void recommendFollowUp()} />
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
                        <Text numberOfLines={1} style={styles.queueTitle}>
                          {l.testName} • {l.patient.user.fullName}
                        </Text>
                        <Text style={styles.sub}>
                          {l.requestCode} • {l.status}
                        </Text>
                      </View>
                      {l.status === 'READY' ? (
                        <Button
                          label="Review"
                          variant="secondary"
                          size="sm"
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
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  flexOne: { flex: 1, minWidth: 0, gap: 2 },
  kicker: { ...typography.labelSm, color: colors.primary },
  sectionTitle: { ...typography.headlineSm, color: colors.textPrimary },
  subHeading: { ...typography.titleMd, color: colors.primary },
  sub: { ...typography.bodySm, color: colors.textSecondary },
  footTitle: { ...typography.labelSm, color: colors.textPrimary },
  toolbarSplit: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  toolbarGroup: {
    gap: 6,
  },
  toolbarLabel: {
    ...typography.labelSm,
    color: colors.textSecondary,
  },
  drawerDivider: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.md,
  },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: radii.default,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    justifyContent: 'center',
  },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { ...typography.labelSm, color: colors.textPrimary },
  softBox: {
    padding: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
    gap: spacing.sm,
  },
  affectedRow: {
    padding: 12,
    borderRadius: radii.default,
    backgroundColor: colors.surfaceLowest,
    borderWidth: 1,
    borderColor: colors.border,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
  },
  kpiLabel: { ...typography.labelSm, color: colors.textSecondary },
  kpiVal: { ...typography.headlineLg, color: colors.textPrimary },
  queueRow: {
    padding: 12,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm + 2,
  },
  tokenPill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radii.sm,
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: colors.infoBorder,
  },
  tokenText: { ...typography.monoMd, color: colors.primary, fontSize: 13 },
  queueTitle: { ...typography.titleMd, color: colors.textPrimary },
});
