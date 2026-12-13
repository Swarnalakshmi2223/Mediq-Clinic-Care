import React, { useCallback, useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { AppShell } from '@/design-system/components/AppShell';
import { Card } from '@/design-system/components/Card';
import { Button } from '@/design-system/components/Button';
import { TextField } from '@/design-system/components/TextField';
import { StatusBadge } from '@/design-system/components/StatusBadge';
import {
  FocusBanner,
  InfoBanner,
  PageHeader,
  ResponsiveGrid,
  SectionTabs,
  SplitRow,
  StatCard,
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
import { DOCTOR_NAV_ITEMS } from '@/features/navigation/roleNav';
import { useUnreadNotifications } from '@/features/notifications/useUnreadNotifications';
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
    markers: Array<{
      name: string;
      value: string;
      unit?: string;
      referenceRange?: string;
      flag?: string;
    }>;
    aiSummary?: { plainLanguageSummary?: string; disclaimer: string; unavailableReason?: string };
  } | null;
}

type DoctorSection = 'overview' | 'clinical' | 'availability' | 'labs' | 'schedule';

export default function DoctorDashboardScreen() {
  const { user } = useAuth();
  const router = useRouter();
  const unreadNotificationCount = useUnreadNotifications();
  const { section } = useLocalSearchParams<{ section?: string }>();
  const activeSection: DoctorSection =
    section === 'clinical' ||
    section === 'availability' ||
    section === 'labs' ||
    section === 'schedule'
      ? section
      : 'overview';

  const dateChoices = getUpcomingClinicDates(5);
  const [selectedDate, setSelectedDate] = useState(getClinicTodayDate());
  const [queueData, setQueueData] = useState<QueueResponse['queue'] | null>(null);
  const [labRequests, setLabRequests] = useState<LabReq[]>([]);
  const [selectedLabDetail, setSelectedLabDetail] = useState<LabDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [reasonCategory, setReasonCategory] = useState<
    'EMERGENCY' | 'LUNCH_BREAK' | 'PERSONAL_BREAK' | 'OTHER'
  >('EMERGENCY');
  const [returnPresetMin, setReturnPresetMin] = useState<number | 'custom' | 'unknown'>(60);
  const [returnTimeHhMm, setReturnTimeHhMm] = useState('15:30');
  const [operationalNote, setOperationalNote] = useState('');
  const [availBusy, setAvailBusy] = useState(false);

  const [clinicalTab, setClinicalTab] = useState<'rx' | 'lab' | 'followup'>('rx');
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
    onNotification: () => void loadDoctorWorkspace(),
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
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to open lab report.');
    }
  };

  const activeConsult = queueData?.items.find((i) => i.status === 'IN_CONSULTATION');
  const waitingQueue =
    queueData?.items.filter((i) => ['WAITING', 'CHECKED_IN'].includes(i.status)) ?? [];
  const upcomingQueue =
    [
      ...(queueData?.items.filter((i) =>
        ['CONFIRMED', 'RESCHEDULE_REQUESTED'].includes(i.status)
      ) ?? []),
    ].sort((a, b) => Date.parse(a.scheduledStart) - Date.parse(b.scheduledStart));
  const delayedItems = queueData?.items.filter((i) => i.delayMinutes > 0) ?? [];
  const readyLabs = labRequests.filter((l) => l.status === 'READY');
  const totalCount = (queueData?.items.length ?? 0) + (queueData?.completedCount ?? 0);

  const navItems = DOCTOR_NAV_ITEMS.map((item) => {
    if (item.href === '/(app)/doctor') {
      return { ...item, badgeCount: waitingQueue.length };
    }
    if (item.href === '/(app)/doctor?section=labs') {
      return { ...item, badgeCount: readyLabs.length };
    }
    return item;
  });

  const sectionMeta: Record<DoctorSection, { title: string; subtitle: string; header: string }> = {
    overview: {
      header: 'Dashboard',
      title: 'Doctor Dashboard & Patient Flow',
      subtitle: `${user.doctorProfile?.specialty ?? 'Specialist'} • ${user.doctorProfile?.roomNumber ?? ''}`,
    },
    clinical: {
      header: 'Consult & Prescribe',
      title: 'Consultation & Prescription Workspace',
      subtitle: 'Write clinical observations, finalize digital prescriptions, order labs, and schedule follow-ups.',
    },
    availability: {
      header: 'Break & Availability',
      title: 'Availability, Break & Delay Management',
      subtitle: 'Trigger scheduled breaks or emergency pauses and monitor impacted patient estimates.',
    },
    labs: {
      header: 'Ordered Labs',
      title: 'Diagnostic Lab Orders & Results',
      subtitle: 'Inspect lab requests ordered for your patients and review uploaded biomarker values.',
    },
    schedule: {
      header: 'Day Schedule',
      title: `Daily Roster (${selectedDate})`,
      subtitle: 'Review checked-in queue lines alongside upcoming confirmed consultations.',
    },
  };

  const currentMeta = sectionMeta[activeSection];

  const renderClinicalWorkspaceCard = () => (
    <Card fullHeight>
      <Text style={styles.sectionTitle}>Clinical Orders & Rx</Text>
      <SectionTabs
        value={clinicalTab}
        onChange={setClinicalTab}
        items={[
          { id: 'rx', label: 'Prescription' },
          { id: 'lab', label: 'Order Lab' },
          { id: 'followup', label: 'Follow-Up' },
        ]}
      />

      {clinicalTab === 'rx' ? (
        activeConsult && activeConsultationId ? (
          <View style={{ gap: spacing.sm + 2 }}>
            <View style={styles.contextStrip}>
              <Text style={styles.contextStripText}>
                Patient: {activeConsult.patientName} ({activeConsult.tokenCode})
              </Text>
            </View>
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
          <EmptyState
            icon="medication"
            title="No Active Consultation"
            description="Call a waiting patient first to issue digital prescriptions and automatic reminders."
          />
        )
      ) : null}

      {clinicalTab === 'lab' ? (
        activeConsult ? (
          <View style={{ gap: spacing.sm + 2 }}>
            <View style={styles.contextStrip}>
              <Text style={styles.contextStripText}>
                Ordering for {activeConsult.patientName} ({activeConsult.patientMrn})
              </Text>
            </View>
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
          <EmptyState
            icon="biotech"
            title="No Active Consultation"
            description="Call a waiting patient first to order diagnostic lab work."
          />
        )
      ) : null}

      {clinicalTab === 'followup' ? (
        activeConsult && activeConsultationId ? (
          <View style={{ gap: spacing.sm + 2 }}>
            <TextField
              label="Suggested Return Window"
              value={followUpWindow}
              onChangeText={setFollowUpWindow}
            />
            <TextField
              label="Follow-Up Clinical Reason"
              value={followUpReason}
              onChangeText={setFollowUpReason}
              placeholder="Review lab results & BP"
            />
            <Button label="Recommend Follow-Up" size="sm" onPress={() => void recommendFollowUp()} />
          </View>
        ) : (
          <EmptyState
            icon="event-repeat"
            title="No Active Consultation"
            description="Call a waiting patient first to send a follow-up recommendation."
          />
        )
      ) : null}
    </Card>
  );

  return (
    <AppShell
      portalLabel="Doctor Portal"
      userName={user.fullName}
      userMeta={user.doctorProfile?.specialty}
      navItems={navItems}
      headerTitle={currentMeta.header}
      notificationCount={unreadNotificationCount}
      sidebarFooter={
        <View style={{ gap: 4 }}>
          <Text style={styles.footTitle}>{user.doctorProfile?.roomNumber ?? 'Clinic Room'}</Text>
          <Text style={styles.footSub}>
            {waitingQueue.length} waiting • {queueData?.completedCount ?? 0} done
          </Text>
        </View>
      }
    >
      {!connected ? <OfflineBanner onRetry={retryConnection} /> : null}

      <PageHeader
        title={currentMeta.title}
        subtitle={currentMeta.subtitle}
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
            {activeSection !== 'availability' ? (
              <Button
                label="Break / Delay"
                variant="secondary"
                size="sm"
                icon="pause-circle-outline"
                onPress={() => router.replace('/(app)/doctor?section=availability' as never)}
              />
            ) : null}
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

      {!loading && activeSection === 'overview' ? (
        <FocusBanner
          icon={activeConsult ? 'medical-services' : waitingQueue[0] ? 'person-pin' : 'event'}
          eyebrow={activeConsult ? 'In consultation' : waitingQueue.length ? 'Next up' : 'Upcoming flow'}
          title={
            activeConsult
              ? `Consulting ${activeConsult.patientName}`
              : waitingQueue[0]
                ? `Next patient · ${waitingQueue[0].patientName}`
                : upcomingQueue[0]
                  ? `Upcoming · ${formatClinicTime(upcomingQueue[0].scheduledStart)}`
                  : 'No patients in queue'
          }
          detail={
            activeConsult
              ? 'Keep this consultation focused, then complete the clinical note and next-step plan.'
              : waitingQueue[0]
                ? `${waitingQueue.length} patient${waitingQueue.length === 1 ? '' : 's'} waiting · Token ${waitingQueue[0].tokenCode}`
                : upcomingQueue[0]
                  ? `${upcomingQueue.length} confirmed appointment${upcomingQueue.length === 1 ? '' : 's'} in the next flow.`
                  : 'Your queue is clear. Review the day schedule or manage availability.'
          }
          tone={activeConsult ? 'warning' : waitingQueue.length ? 'primary' : 'teal'}
          action={
            <Button
              label={activeConsult ? 'Open consultation' : 'Open queue'}
              size="sm"
              onPress={() =>
                router.replace(
                  (activeConsult ? '/(app)/doctor?section=clinical' : '/(app)/doctor') as never
                )
              }
            />
          }
        />
      ) : null}

      {/* Sleek Status + Date Bar */}
      {queueData && (activeSection === 'overview' || activeSection === 'schedule') ? (
        <Card padding="sm">
          <View style={styles.toolbarSplit}>
            <View style={styles.toolbarGroup}>
              <Text style={styles.toolbarLabel}>Duty Status</Text>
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
        </Card>
      ) : null}

      {loading ? <LoadingState message="Syncing live clinical workspace..." /> : null}
      {error ? <ErrorState description={error} onRetry={loadDoctorWorkspace} /> : null}
      {notice ? (
        <InfoBanner tone="info" message={notice} onDismiss={() => setNotice(null)} />
      ) : null}

      {/* OVERVIEW SECTION */}
      {!loading && activeSection === 'overview' && queueData ? (
        <>
          <ResponsiveGrid columnsDesktop={4} columnsTablet={2} columnsMobile={2}>
            <StatCard
              label="Waiting Queue"
              value={queueData.waitingCount}
              sublabel={`${upcomingQueue.length} not checked in yet`}
              icon="groups"
              tone="primary"
            />
            <StatCard
              label="Now Serving"
              value={queueData.currentServingToken ?? 'Idle'}
              sublabel={activeConsult ? activeConsult.patientName : 'Ready to call next'}
              icon="medical-services"
              tone="teal"
            />
            <StatCard
              label="Completed"
              value={queueData.completedCount}
              sublabel={`${totalCount} total on ${selectedDate.slice(5)}`}
              icon="check-circle"
              tone="success"
            />
            <StatCard
              label="Lab Requests"
              value={labRequests.length}
              sublabel={`${readyLabs.length} ready for review`}
              icon="biotech"
              tone={readyLabs.length > 0 ? 'warning' : 'primary'}
            />
          </ResponsiveGrid>

          <SplitRow
            leftWeight={7}
            rightWeight={5}
            left={
              <View style={{ gap: spacing.lg, flex: 1 }}>
                {activeConsult ? (
                  <Card variant="highlight">
                    <View style={styles.rowBetween}>
                      <View style={styles.patientBanner}>
                        <View style={styles.avatarSquare}>
                          <Text style={styles.avatarSquareText}>
                            {activeConsult.patientName.charAt(0).toUpperCase()}
                          </Text>
                        </View>
                        <View style={styles.flexOne}>
                          <Text style={styles.kicker}>IN CONSULTATION • {activeConsult.tokenCode}</Text>
                          <Text style={styles.sectionTitle}>{activeConsult.patientName}</Text>
                          <Text style={styles.sub}>
                            MRN: {activeConsult.patientMrn} • {activeConsult.visitReason}
                          </Text>
                        </View>
                      </View>
                      <StatusBadge label="Consulting" tone="teal" icon="medical-services" />
                    </View>

                    <TextField
                      label="Clinical Notes"
                      value={clinicalNotes}
                      onChangeText={setClinicalNotes}
                      multiline
                      placeholder="Document findings and assessment..."
                    />
                    <View style={styles.actionRow}>
                      <Button
                        label="Complete & Call Next"
                        icon="done-all"
                        size="sm"
                        onPress={() => void completeConsult(activeConsult.appointmentId, true)}
                      />
                      <Button
                        label="Complete Visit"
                        variant="secondary"
                        size="sm"
                        onPress={() => void completeConsult(activeConsult.appointmentId, false)}
                      />
                    </View>
                  </Card>
                ) : null}

                <Card fullHeight>
                  <View style={styles.rowBetween}>
                    <Text style={styles.sectionTitle}>
                      Checked-In Waiting Queue ({waitingQueue.length})
                    </Text>
                    <Button
                      label="View Full Roster"
                      variant="tertiary"
                      size="sm"
                      onPress={() => router.replace('/(app)/doctor?section=schedule' as never)}
                    />
                  </View>

                  {waitingQueue.length === 0 ? (
                    <EmptyState
                      icon="groups"
                      title="No checked-in patients waiting"
                      description="Patients checked in at the front desk appear here ready to call."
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
                              {item.visitReason} • {formatClinicTime(item.scheduledStart)}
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
                </Card>
              </View>
            }
            right={renderClinicalWorkspaceCard()}
          />
        </>
      ) : null}

      {/* CONSULT & PRESCRIBE SECTION */}
      {!loading && activeSection === 'clinical' ? (
        <SplitRow
          leftWeight={6}
          rightWeight={6}
          left={
            activeConsult ? (
              <Card variant="highlight" fullHeight style={{ justifyContent: 'space-between' }}>
                <View style={{ gap: spacing.md }}>
                  <View style={styles.rowBetween}>
                    <Text style={styles.kicker}>ACTIVE PATIENT</Text>
                    <StatusBadge label={activeConsult.tokenCode} tone="teal" icon="confirmation-number" />
                  </View>
                  <View style={styles.patientBanner}>
                    <View style={styles.avatarSquare}>
                      <Text style={styles.avatarSquareText}>
                        {activeConsult.patientName.charAt(0).toUpperCase()}
                      </Text>
                    </View>
                    <View style={styles.flexOne}>
                      <Text style={styles.sectionTitle}>{activeConsult.patientName}</Text>
                      <Text style={styles.sub}>MRN: {activeConsult.patientMrn}</Text>
                    </View>
                  </View>
                  <View style={styles.softBox}>
                    <Text style={styles.toolbarLabel}>Chief Complaint / Visit Reason</Text>
                    <Text style={styles.body}>{activeConsult.visitReason}</Text>
                  </View>
                  <TextField
                    label="Consultation Notes"
                    value={clinicalNotes}
                    onChangeText={setClinicalNotes}
                    multiline
                    placeholder="Clinical observations, diagnosis notes..."
                  />
                </View>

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
            ) : (
              <EmptyState
                icon="medical-services"
                title="No Consultation Started"
                description="Call the next waiting patient from Dashboard to prescribe, order labs, or schedule a follow-up."
                actionLabel="Go to Queue"
                onAction={() => router.replace('/(app)/doctor' as never)}
              />
            )
          }
          right={renderClinicalWorkspaceCard()}
        />
      ) : null}

      {/* BREAK & AVAILABILITY SECTION */}
      {!loading && activeSection === 'availability' && queueData ? (
        <SplitRow
          leftWeight={6}
          rightWeight={6}
          left={
            <Card fullHeight>
              <Text style={styles.sectionTitle}>Schedule Pause & Emergency Controls</Text>
              <Text style={styles.sub}>
                Patients in today&apos;s queue receive immediate notifications with preserved slot times and revised estimates.
              </Text>

              <View style={{ gap: 6 }}>
                <Text style={styles.toolbarLabel}>Current Status</Text>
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

              <View style={{ gap: 6 }}>
                <Text style={styles.toolbarLabel}>Reason Category</Text>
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
              </View>

              <View style={{ gap: 6 }}>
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
                label="Operational Note (Shown on Delay Alerts)"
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
            </Card>
          }
          right={
            <Card fullHeight>
              <Text style={styles.sectionTitle}>
                Impacted Upcoming Appointments ({delayedItems.length})
              </Text>
              {delayedItems.length === 0 ? (
                <EmptyState
                  icon="event-available"
                  title="Schedule is currently on time"
                  description="When a break or emergency pause delays upcoming appointments, affected patients appear here with revised ETAs."
                />
              ) : (
                <View style={{ gap: spacing.sm }}>
                  {delayedItems.map((item) => (
                    <View key={item.appointmentId} style={styles.queueRow}>
                      <View style={styles.tokenPill}>
                        <Text style={styles.tokenText}>{item.tokenCode}</Text>
                      </View>
                      <View style={styles.flexOne}>
                        <Text style={styles.queueTitle}>{item.patientName}</Text>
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
                  ))}
                </View>
              )}
            </Card>
          }
        />
      ) : null}

      {/* ORDERED LABS SECTION */}
      {!loading && activeSection === 'labs' ? (
        <SplitRow
          leftWeight={6}
          rightWeight={6}
          left={
            <Card fullHeight>
              <Text style={styles.sectionTitle}>Ordered Lab Tests ({labRequests.length})</Text>
              {labRequests.length === 0 ? (
                <EmptyState
                  icon="biotech"
                  title="No lab orders yet"
                  description="Lab tests ordered during active consultations appear here."
                />
              ) : (
                <View style={{ gap: spacing.sm }}>
                  {labRequests.map((l) => (
                    <View key={l.id} style={styles.labRow}>
                      <View style={styles.flexOne}>
                        <Text numberOfLines={1} style={styles.queueTitle}>
                          {l.testName}
                        </Text>
                        <Text numberOfLines={1} style={styles.sub}>
                          {l.patient.user.fullName} • {l.requestCode}
                        </Text>
                      </View>
                      <View style={styles.labStatusCol}>
                        <StatusBadge
                          label={l.status.replace('_', ' ')}
                          tone={l.status === 'READY' ? 'success' : 'info'}
                          icon={l.status === 'READY' ? 'check-circle' : 'science'}
                        />
                      </View>
                      <View style={styles.labActionCol}>
                        {l.status === 'READY' ? (
                          <Button
                            label="Review"
                            variant="secondary"
                            size="sm"
                            onPress={() => void reviewLabReport(l.id)}
                          />
                        ) : null}
                      </View>
                    </View>
                  ))}
                </View>
              )}
            </Card>
          }
          right={
            selectedLabDetail?.report ? (
              <Card variant="highlight" fullHeight>
                <Text style={styles.sectionTitle}>
                  {selectedLabDetail.labRequest.testName} — Results
                </Text>
                <Text style={styles.sub}>
                  Patient: {selectedLabDetail.labRequest.patient.user.fullName} • File:{' '}
                  {selectedLabDetail.report.originalName}
                </Text>
                <View style={{ gap: spacing.sm }}>
                  {selectedLabDetail.report.markers.map((m, idx) => {
                    const isHigh = m.flag === 'HIGH';
                    const isLow = m.flag === 'LOW';
                    const isNormal = m.flag === 'NORMAL';
                    return (
                      <View
                        key={idx}
                        style={[
                          styles.queueRow,
                          isHigh
                            ? { backgroundColor: colors.errorContainer, borderColor: colors.errorBorder }
                            : isLow
                              ? { backgroundColor: colors.warningContainer, borderColor: colors.warningBorder }
                              : null,
                        ]}
                      >
                        <View style={styles.flexOne}>
                          <Text style={styles.queueTitle}>{m.name}</Text>
                          {m.referenceRange ? (
                            <Text style={styles.sub}>Reference: {m.referenceRange}</Text>
                          ) : null}
                        </View>
                        <Text style={styles.tokenText}>
                          {m.value} {m.unit ?? ''}
                        </Text>
                        {isHigh || isLow || isNormal ? (
                          <StatusBadge
                            label={m.flag!}
                            tone={isHigh ? 'error' : isLow ? 'warning' : 'success'}
                            icon={isHigh || isLow ? 'warning' : 'check-circle'}
                          />
                        ) : null}
                      </View>
                    );
                  })}
                </View>
              </Card>
            ) : (
              <EmptyState
                icon="description"
                title="Select a Ready Report"
                description="Click 'Review' next to any READY lab test on the left to inspect measured biomarkers."
              />
            )
          }
        />
      ) : null}

      {/* FULL DAY SCHEDULE SECTION */}
      {!loading && activeSection === 'schedule' ? (
        <SplitRow
          leftWeight={6}
          rightWeight={6}
          left={
            <Card fullHeight>
              <Text style={styles.sectionTitle}>
                Checked-In Waiting Queue ({waitingQueue.length})
              </Text>
              {waitingQueue.length === 0 ? (
                <Text style={styles.sub}>No patients currently waiting after check-in.</Text>
              ) : (
                <View style={{ gap: spacing.sm }}>
                  {waitingQueue.map((item) => (
                    <View key={item.appointmentId} style={styles.queueRow}>
                      <View style={styles.tokenPill}>
                        <Text style={styles.tokenText}>{item.tokenCode}</Text>
                      </View>
                      <View style={styles.flexOne}>
                        <Text style={styles.queueTitle}>
                          {item.patientName} ({item.patientMrn})
                        </Text>
                        <Text style={styles.sub}>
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
            </Card>
          }
          right={
            <Card fullHeight>
              <Text style={styles.sectionTitle}>
                Upcoming Scheduled ({upcomingQueue.length})
              </Text>
              {upcomingQueue.length === 0 ? (
                <Text style={styles.sub}>No remaining un-checked-in visits for {selectedDate}.</Text>
              ) : (
                <View style={{ gap: spacing.sm }}>
                  {upcomingQueue.map((item) => (
                    <View key={item.appointmentId} style={styles.queueRow}>
                      <View style={styles.tokenPill}>
                        <Text style={styles.tokenText}>{item.tokenCode}</Text>
                      </View>
                      <View style={styles.flexOne}>
                        <Text style={styles.queueTitle}>{item.patientName}</Text>
                        <Text style={styles.sub}>
                          Slot {formatClinicTime(item.scheduledStart)} • {item.visitReason}
                        </Text>
                      </View>
                      <StatusBadge label={item.status.replace('_', ' ')} tone="neutral" icon="schedule" />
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
  guard: { flex: 1, justifyContent: 'center', padding: spacing.lg, backgroundColor: colors.canvas },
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
  sectionTitle: { ...typography.headlineSm, color: colors.textInk },
  body: { ...typography.bodyMd, color: colors.textPrimary },
  sub: { ...typography.bodySm, color: colors.textSecondary },
  footTitle: { fontSize: 13, fontWeight: '600', color: '#0F172A' },
  footSub: { fontSize: 12, color: '#64748B' },
  toolbarSplit: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.md,
  },
  toolbarGroup: {
    gap: 6,
  },
  toolbarLabel: {
    ...typography.labelSm,
    color: colors.textSecondary,
  },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    minHeight: 34,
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
    padding: 12,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 4,
  },
  contextStrip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radii.default,
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: colors.infoBorder,
  },
  contextStripText: {
    ...typography.labelSm,
    color: colors.primary,
  },
  patientBanner: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm + 4,
  },
  avatarSquare: {
    width: 44,
    height: 44,
    borderRadius: radii.md,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarSquareText: {
    ...typography.headlineSm,
    color: colors.onPrimary,
  },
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
  labRow: {
    padding: 12,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'nowrap',
    gap: spacing.sm + 2,
  },
  labStatusCol: {
    width: 96,
    flexShrink: 0,
    alignItems: 'flex-start',
  },
  labActionCol: {
    width: 76,
    flexShrink: 0,
    alignItems: 'flex-end',
  },
  tokenPill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radii.sm,
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: colors.infoBorder,
  },
  tokenText: { ...typography.monoMd, color: colors.primary },
  queueTitle: { ...typography.titleMd, color: colors.textInk },
});
