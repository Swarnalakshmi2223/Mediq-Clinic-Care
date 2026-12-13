import React, { useCallback, useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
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
import { STAFF_NAV_ITEMS } from '@/features/navigation/roleNav';
import { useUnreadNotifications } from '@/features/notifications/useUnreadNotifications';
import { API_BASE_URL, apiRequest, ApiError, getStoredToken } from '@/lib/api';
import { useMediQSocket } from '@/lib/useMediQSocket';
import { formatClinicTime, getUpcomingClinicDates } from '@/lib/dateUtils';

interface DoctorAvailabilityItem {
  id: string;
  specialty: string;
  roomNumber: string;
  availabilityStatus: string;
  expectedReturnAt: string | null;
  currentBreakNote: string | null;
  user: { fullName: string };
  departments?: Array<{ department: { id: string } }>;
}

interface AppointmentRow {
  id: string;
  serviceDate: string;
  scheduledStart: string;
  estimatedStartAt: string | null;
  delayMinutes: number;
  delayReasonLabel: string | null;
  patientDelayChoice: string;
  status: string;
  doctor: { id: string; user: { fullName: string } };
  patient: { id: string; mrn: string; user: { fullName: string } };
  queueToken?: { tokenCode: string } | null;
}

interface LabRequestRow {
  id: string;
  requestCode: string;
  testName: string;
  status: string;
  patient: { id: string; mrn: string; user: { fullName: string } };
  doctor: { user: { fullName: string } };
}

interface PatientSummary {
  id: string;
  mrn: string;
  user: { fullName: string; email: string };
}

interface SlotOption {
  startTimeIso: string;
  label: string;
  available: boolean;
}

type StaffSection = 'overview' | 'arrivals' | 'walkin' | 'labs' | 'delays';

export default function StaffDashboardScreen() {
  const { user } = useAuth();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const isTableWide = width >= 900;
  const unreadNotificationCount = useUnreadNotifications();
  const { section } = useLocalSearchParams<{ section?: string }>();
  const activeSection: StaffSection =
    section === 'arrivals' ||
    section === 'walkin' ||
    section === 'labs' ||
    section === 'delays'
      ? section
      : 'overview';

  const [doctors, setDoctors] = useState<DoctorAvailabilityItem[]>([]);
  const [directoryDoctors, setDirectoryDoctors] = useState<DoctorAvailabilityItem[]>([]);
  const [patients, setPatients] = useState<PatientSummary[]>([]);
  const [appointments, setAppointments] = useState<AppointmentRow[]>([]);
  const [labRequests, setLabRequests] = useState<LabRequestRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regPassword, setRegPassword] = useState('MediQDemo!2026');

  const [walkPatientId, setWalkPatientId] = useState('');
  const [walkDoctorId, setWalkDoctorId] = useState('');
  const [walkReason, setWalkReason] = useState('Walk-in consultation');

  const dateChoices = getUpcomingClinicDates(5);
  const [reschedAppt, setReschedAppt] = useState<AppointmentRow | null>(null);
  const [reschedDate, setReschedDate] = useState(dateChoices[1].dateStr);
  const [reschedSlots, setReschedSlots] = useState<SlotOption[]>([]);
  const [reschedSlotIso, setReschedSlotIso] = useState('');

  const [selectedLabId, setSelectedLabId] = useState<string | null>(null);
  const [markerName, setMarkerName] = useState('HbA1c');
  const [markerVal, setMarkerVal] = useState('6.8');
  const [markerUnit, setMarkerUnit] = useState('%');
  const [markerRef, setMarkerRef] = useState('< 5.7%');
  const [markerFlag, setMarkerFlag] = useState<'UNKNOWN' | 'NORMAL' | 'HIGH' | 'LOW'>('UNKNOWN');
  const [reportText, setReportText] = useState('');
  const [webFile, setWebFile] = useState<File | null>(null);

  const loadDesk = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [availRes, apptRes, labRes, docDirRes, patDirRes] = await Promise.all([
        apiRequest<{ doctors: DoctorAvailabilityItem[] }>('/doctor-availability'),
        apiRequest<{ appointments: AppointmentRow[] }>('/appointments'),
        apiRequest<{ labRequests: LabRequestRow[] }>('/lab-requests'),
        apiRequest<{ doctors: DoctorAvailabilityItem[] }>('/doctors'),
        apiRequest<{ patients: PatientSummary[] }>('/staff/patients'),
      ]);
      setDoctors(availRes.doctors);
      setAppointments(apptRes.appointments);
      setLabRequests(labRes.labRequests);
      setDirectoryDoctors(docDirRes.doctors);
      setPatients(patDirRes.patients);
      if (!walkDoctorId && docDirRes.doctors[0]) setWalkDoctorId(docDirRes.doctors[0].id);
      if (!walkPatientId && patDirRes.patients[0]) setWalkPatientId(patDirRes.patients[0].id);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load clinic staff desk.');
    } finally {
      setLoading(false);
    }
  }, [walkDoctorId, walkPatientId]);

  useEffect(() => {
    if (user?.role === 'CLINIC_STAFF') void loadDesk();
  }, [user?.role, loadDesk]);

  const { connected, retryConnection } = useMediQSocket({
    onQueueUpdated: () => void loadDesk(),
    onAvailabilityChanged: () => void loadDesk(),
    onNotification: () => void loadDesk(),
  });

  if (!user) return null;

  if (user.role !== 'CLINIC_STAFF') {
    return (
      <View style={styles.guard}>
        <PermissionDeniedView
          requiredRole="Clinic Staff"
          onBack={() => router.replace(getHomeRouteForRole(user.role) as never)}
        />
      </View>
    );
  }

  const handleCheckIn = async (appointmentId: string) => {
    setError(null);
    try {
      await apiRequest(`/queue/${appointmentId}/check-in`, { method: 'POST' });
      setNotice('Patient checked in and queue updated.');
      await loadDesk();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Check-in failed.');
    }
  };

  const handleNoShow = async (appointmentId: string) => {
    setError(null);
    try {
      await apiRequest(`/queue/${appointmentId}/no-show`, { method: 'POST' });
      setNotice('Marked appointment as No-Show and freed slot.');
      await loadDesk();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to mark no-show.');
    }
  };

  const handleRegisterPatient = async () => {
    setError(null);
    try {
      await apiRequest('/staff/patients', {
        method: 'POST',
        body: JSON.stringify({
          fullName: regName,
          email: regEmail,
          phone: regPhone || undefined,
          password: regPassword,
        }),
      });
      setRegName('');
      setRegEmail('');
      setRegPhone('');
      setNotice('New patient registered at front desk.');
      await loadDesk();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Patient registration failed.');
    }
  };

  const handleBookWalkIn = async () => {
    const doc = directoryDoctors.find((d) => d.id === walkDoctorId);
    const deptId = doc?.departments?.[0]?.department.id;
    if (!doc || !deptId || !walkPatientId) {
      setError('Select a patient and doctor first.');
      return;
    }
    setError(null);
    try {
      const res = await apiRequest<{ appointment: { queueToken?: { tokenCode: string } } }>(
        '/appointments',
        {
          method: 'POST',
          body: JSON.stringify({
            doctorId: doc.id,
            departmentId: deptId,
            patientId: walkPatientId,
            scheduledStart: new Date(Date.now() + 2 * 60000).toISOString(),
            visitReason: walkReason.trim() || 'Walk-in visit',
            isWalkIn: true,
          }),
        }
      );
      setNotice(
        `Walk-in checked in with token ${res.appointment.queueToken?.tokenCode ?? ''}.`
      );
      await loadDesk();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Walk-in booking failed.');
    }
  };

  const openRescheduleFor = async (appt: AppointmentRow, targetDate: string) => {
    setReschedAppt(appt);
    setReschedDate(targetDate);
    setReschedSlotIso('');
    try {
      const res = await apiRequest<{ slots: SlotOption[] }>(
        `/appointment-slots?doctorId=${encodeURIComponent(appt.doctor.id)}&date=${encodeURIComponent(targetDate)}`
      );
      setReschedSlots(res.slots.filter((s) => s.available));
    } catch {
      setReschedSlots([]);
    }
  };

  const confirmStaffReschedule = async () => {
    if (!reschedAppt || !reschedSlotIso) return;
    setError(null);
    try {
      await apiRequest(`/appointments/${reschedAppt.id}/reschedule`, {
        method: 'POST',
        body: JSON.stringify({
          scheduledStart: reschedSlotIso,
          note: 'Rescheduled by Clinic Staff',
        }),
      });
      setReschedAppt(null);
      setNotice('Appointment rescheduled and patient queue updated.');
      await loadDesk();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Reschedule failed.');
    }
  };

  const handleUpdateLabStatus = async (
    labId: string,
    status: 'SAMPLE_COLLECTED' | 'PROCESSING'
  ) => {
    setError(null);
    try {
      await apiRequest(`/lab-requests/${labId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setNotice(`Lab status updated to ${status}.`);
      await loadDesk();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update lab status.');
    }
  };

  const handleUploadLabReport = async (labId: string) => {
    setError(null);
    try {
      const token = await getStoredToken();
      const formData = new FormData();
      const markers = markerName.trim()
        ? [
            {
              name: markerName.trim(),
              value: markerVal.trim(),
              unit: markerUnit.trim(),
              referenceRange: markerRef.trim(),
              flag: markerFlag,
            },
          ]
        : [];
      formData.append('markersJson', JSON.stringify(markers));
      const summaryText =
        reportText.trim() ||
        `${markerName}: ${markerVal} ${markerUnit} (Reference: ${markerRef})`;
      formData.append('extractedText', summaryText);

      if (webFile) {
        formData.append('file', webFile);
      } else if (typeof Blob !== 'undefined') {
        const blob = new Blob([summaryText], { type: 'text/plain' });
        formData.append('file', blob, `lab-report-${labId}.txt`);
      }

      const res = await fetch(`${API_BASE_URL}/lab-reports/${labId}/upload`, {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: formData,
      });

      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody?.error?.message || 'Report upload failed.');
      }

      setSelectedLabId(null);
      setWebFile(null);
      setNotice('Lab report uploaded and patient notified.');
      await loadDesk();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    }
  };

  const checkedInCount = appointments.filter((a) =>
    ['CHECKED_IN', 'WAITING', 'IN_CONSULTATION'].includes(a.status)
  ).length;
  const chronologicalAppointments = [...appointments].sort(
    (a, b) => Date.parse(a.scheduledStart) - Date.parse(b.scheduledStart)
  );
  const confirmedArrivals = chronologicalAppointments.filter((a) => a.status === 'CONFIRMED');
  const pendingLabs = labRequests.filter(
    (l) => l.status !== 'READY' && l.status !== 'CANCELLED'
  );
  const delayedAppts = chronologicalAppointments.filter(
    (a) =>
      (a.delayMinutes > 0 || a.status === 'RESCHEDULE_REQUESTED') &&
      a.status !== 'CANCELLED' &&
      a.status !== 'COMPLETED'
  );
  const selectedLab = labRequests.find((l) => l.id === selectedLabId) ?? null;

  const navItems = STAFF_NAV_ITEMS.map((item) => {
    if (item.href === '/(app)/staff?section=arrivals') {
      return { ...item, badgeCount: confirmedArrivals.length };
    }
    if (item.href === '/(app)/staff?section=labs') {
      return { ...item, badgeCount: pendingLabs.length };
    }
    if (item.href === '/(app)/staff?section=delays') {
      return { ...item, badgeCount: delayedAppts.length };
    }
    return item;
  });

  const sectionMeta: Record<StaffSection, { header: string; title: string; subtitle: string }> = {
    overview: {
      header: 'Dashboard',
      title: 'Clinic Dashboard & Operations',
      subtitle: 'Live summary of arriving patients, checked-in queue count, pending labs, and doctor availability.',
    },
    arrivals: {
      header: 'Arrivals & Check-In',
      title: 'Arrivals & Queue Token Management',
      subtitle: 'Check in scheduled patients or mark no-shows to keep clinic wait times accurate.',
    },
    walkin: {
      header: 'Walk-In & Registration',
      title: 'Patient Registration & Walk-In Token Issuer',
      subtitle: 'Register new patients at the front desk and immediately issue live walk-in queue tokens.',
    },
    labs: {
      header: 'Lab Processing Desk',
      title: 'Laboratory Sample Tracking & Report Upload',
      subtitle: 'Update sample stages, enter measured biomarker values, and publish reports to patients.',
    },
    delays: {
      header: 'Doctor Delays',
      title: 'Doctor Availability & Reschedule Assistance',
      subtitle: 'Monitor active doctor breaks/emergencies and assist delayed patients with rescheduling.',
    },
  };

  const currentMeta = sectionMeta[activeSection];

  const renderArrivalsCard = (limit?: number) => {
    const list = limit ? chronologicalAppointments.slice(0, limit) : chronologicalAppointments;
    return (
      <Card fullHeight>
        <View style={styles.rowBetween}>
          <Text style={styles.sectionTitle}>Arrivals & Queue Check-In ({appointments.length})</Text>
          {limit ? (
            <Button
              label="View All"
              variant="tertiary"
              size="sm"
              onPress={() => router.replace('/(app)/staff?section=arrivals' as never)}
            />
          ) : null}
        </View>
        {list.length === 0 ? (
          <EmptyState
            icon="calendar-today"
            title="No appointments scheduled"
            description="Patient bookings and walk-ins appear here for check-in."
          />
        ) : (
          <View style={{ gap: spacing.sm }}>
            {isTableWide ? (
              <View style={styles.tableHeader}>
                <View style={styles.colToken}>
                  <Text style={styles.tableHeaderText}>TOKEN</Text>
                </View>
                <View style={styles.colVisit}>
                  <Text style={styles.tableHeaderText}>PATIENT &amp; VISIT</Text>
                </View>
                <View style={styles.colStatus}>
                  <Text style={styles.tableHeaderText}>STATUS</Text>
                </View>
                <View style={styles.colActions}>
                  <Text style={[styles.tableHeaderText, { textAlign: 'right' }]}>ACTIONS</Text>
                </View>
              </View>
            ) : null}
            {list.map((a) => (
              <View
                key={a.id}
                style={[styles.tableRow, !isTableWide && styles.tableRowStacked]}
              >
                <View style={isTableWide ? styles.colToken : undefined}>
                  <View style={styles.tokenPill}>
                    <Text style={styles.tokenText}>{a.queueToken?.tokenCode ?? '—'}</Text>
                  </View>
                </View>
                <View style={isTableWide ? styles.colVisit : styles.flexOne}>
                  <Text numberOfLines={1} style={styles.itemTitle}>
                    {a.patient.user.fullName} ({a.patient.mrn})
                  </Text>
                  <Text numberOfLines={1} style={styles.sub}>
                    {a.doctor.user.fullName} • {a.serviceDate} {formatClinicTime(a.scheduledStart)}
                  </Text>
                </View>
                <View style={isTableWide ? styles.colStatus : undefined}>
                  <StatusBadge
                    label={a.status.replace('_', ' ')}
                    tone={
                      a.status === 'CONFIRMED'
                        ? 'info'
                        : a.status === 'COMPLETED'
                          ? 'success'
                          : 'neutral'
                    }
                    icon="event-available"
                  />
                </View>
                <View style={isTableWide ? styles.colActions : styles.row}>
                  {a.status === 'CONFIRMED' ? (
                    <>
                      <Button label="Check In" size="sm" onPress={() => void handleCheckIn(a.id)} />
                      <Button
                        label="No-Show"
                        variant="secondary"
                        size="sm"
                        onPress={() => void handleNoShow(a.id)}
                      />
                    </>
                  ) : isTableWide ? (
                    <Text style={styles.sub}>—</Text>
                  ) : null}
                </View>
              </View>
            ))}
          </View>
        )}
      </Card>
    );
  };

  return (
    <AppShell
      portalLabel="Clinic Staff"
      userName={user.fullName}
      userMeta={user.staffProfile?.deskName}
      navItems={navItems}
      headerTitle={currentMeta.header}
      notificationCount={unreadNotificationCount}
      sidebarFooter={
        <View style={{ gap: 4 }}>
          <Text style={styles.footTitle}>{user.staffProfile?.deskName ?? 'Front & Lab Desk'}</Text>
          <Text style={styles.footSub}>
            {confirmedArrivals.length} to check in • {pendingLabs.length} pending labs
          </Text>
        </View>
      }
    >
      {!connected ? <OfflineBanner onRetry={retryConnection} /> : null}

      <PageHeader
        title={currentMeta.title}
        subtitle={currentMeta.subtitle}
        badge={
          <StatusBadge
            label={connected ? 'Live Desk Synced' : 'Offline'}
            tone={connected ? 'teal' : 'warning'}
            icon={connected ? 'wifi' : 'wifi-off'}
          />
        }
        actions={
          <View style={styles.row}>
            <Button
              label="Walk-In & Register"
              variant="secondary"
              size="sm"
              icon="person-add"
              onPress={() => router.replace('/(app)/staff?section=walkin' as never)}
            />
            <Button
              label="Refresh"
              variant="secondary"
              size="sm"
              icon="refresh"
              onPress={loadDesk}
            />
          </View>
        }
      />

      {!loading && activeSection === 'overview' ? (
        <FocusBanner
          icon={delayedAppts.length ? 'warning-amber' : confirmedArrivals.length ? 'how-to-reg' : 'check-circle'}
          eyebrow={delayedAppts.length ? 'Action needed' : confirmedArrivals.length ? 'Next up' : 'Desk status'}
          title={
            delayedAppts.length
              ? `${delayedAppts.length} patient${delayedAppts.length === 1 ? '' : 's'} need delay support`
              : confirmedArrivals.length
                ? `${confirmedArrivals.length} arrival${confirmedArrivals.length === 1 ? '' : 's'} ready for check-in`
                : 'Desk is clear'
          }
          detail={
            delayedAppts.length
              ? 'Open Doctor Delays to help patients choose a reschedule or continue-waiting path.'
              : confirmedArrivals.length
                ? 'Start check-in to keep queue tokens and waiting estimates accurate.'
                : `${pendingLabs.length} lab item${pendingLabs.length === 1 ? '' : 's'} still need processing.`
          }
          tone={delayedAppts.length ? 'warning' : confirmedArrivals.length ? 'primary' : 'success'}
          action={
            <Button
              label={delayedAppts.length ? 'Review delays' : confirmedArrivals.length ? 'Open arrivals' : 'Open labs'}
              variant={delayedAppts.length ? 'warning' : 'primary'}
              size="sm"
              onPress={() =>
                router.replace(
                  (delayedAppts.length
                    ? '/(app)/staff?section=delays'
                    : confirmedArrivals.length
                      ? '/(app)/staff?section=arrivals'
                      : '/(app)/staff?section=labs') as never
                )
              }
            />
          }
        />
      ) : null}

      {loading ? <LoadingState message="Syncing front desk & lab operations..." /> : null}
      {error ? <ErrorState description={error} onRetry={loadDesk} /> : null}
      {notice ? (
        <InfoBanner tone="info" message={notice} onDismiss={() => setNotice(null)} />
      ) : null}

      {/* OVERVIEW SECTION */}
      {!loading && activeSection === 'overview' ? (
        <>
          <ResponsiveGrid columnsDesktop={4} columnsTablet={2} columnsMobile={2}>
            <StatCard
              label="Total Appointments"
              value={appointments.length}
              sublabel={`${confirmedArrivals.length} waiting arrival`}
              icon="calendar-month"
              tone="primary"
            />
            <StatCard
              label="Checked In"
              value={checkedInCount}
              sublabel="In waiting or consulting"
              icon="how-to-reg"
              tone="teal"
            />
            <StatCard
              label="Pending Lab Tests"
              value={pendingLabs.length}
              sublabel={`${labRequests.length} total lab orders`}
              icon="biotech"
              tone={pendingLabs.length > 0 ? 'warning' : 'success'}
            />
            <StatCard
              label="Delayed / Reschedules"
              value={delayedAppts.length}
              sublabel="Affected patient slots"
              icon="schedule"
              tone={delayedAppts.length > 0 ? 'error' : 'success'}
            />
          </ResponsiveGrid>

          <SplitRow
            leftWeight={7}
            rightWeight={5}
            left={renderArrivalsCard(6)}
            right={
              <Card fullHeight>
                <View style={styles.rowBetween}>
                  <Text style={styles.sectionTitle}>Doctor Live Status</Text>
                  <Button
                    label="Delays Desk"
                    variant="tertiary"
                    size="sm"
                    onPress={() => router.replace('/(app)/staff?section=delays' as never)}
                  />
                </View>
                <View style={{ gap: spacing.sm }}>
                  {doctors.map((d) => (
                    <View key={d.id} style={styles.statusRowNoWrap}>
                      <View style={styles.flexOne}>
                        <Text numberOfLines={1} style={styles.itemTitle}>
                          {d.user.fullName}
                        </Text>
                        <Text numberOfLines={1} style={styles.sub}>
                          {d.roomNumber} {d.currentBreakNote ? `• ${d.currentBreakNote}` : ''}
                        </Text>
                      </View>
                      <StatusBadge
                        label={d.availabilityStatus.replace('_', ' ')}
                        tone={
                          d.availabilityStatus === 'AVAILABLE'
                            ? 'success'
                            : d.availabilityStatus === 'ON_BREAK'
                              ? 'warning'
                              : d.availabilityStatus === 'UNAVAILABLE'
                                ? 'error'
                                : 'info'
                        }
                        icon="circle"
                      />
                    </View>
                  ))}
                </View>

                <View style={styles.labQuickBox}>
                  <Text style={styles.itemTitle}>Lab Queue Summary</Text>
                  <Text style={styles.sub}>
                    {pendingLabs.length} lab request(s) currently awaiting sample collection or upload.
                  </Text>
                  <Button
                    label="Open Lab Processing Desk"
                    variant="secondary"
                    size="sm"
                    icon="biotech"
                    onPress={() => router.replace('/(app)/staff?section=labs' as never)}
                  />
                </View>
              </Card>
            }
          />
        </>
      ) : null}

      {/* ARRIVALS SECTION */}
      {!loading && activeSection === 'arrivals' ? renderArrivalsCard() : null}

      {/* WALK-IN & REGISTRATION SECTION */}
      {!loading && activeSection === 'walkin' ? (
        <SplitRow
          leftWeight={6}
          rightWeight={6}
          left={
            <Card fullHeight style={{ justifyContent: 'space-between' }}>
              <View style={{ gap: spacing.md }}>
                <Text style={styles.sectionTitle}>Register New Patient</Text>
                <TextField label="Full Name" value={regName} onChangeText={setRegName} placeholder="Rohan Verma" />
                <TextField label="Email Address" value={regEmail} onChangeText={setRegEmail} placeholder="rohan@email.com" />
                <TextField label="Phone Number" value={regPhone} onChangeText={setRegPhone} placeholder="+91 98765 00000" />
                <TextField
                  label="Temporary Password"
                  value={regPassword}
                  onChangeText={setRegPassword}
                />
              </View>
              <Button
                label="Create Patient Account"
                size="sm"
                onPress={() => void handleRegisterPatient()}
              />
            </Card>
          }
          right={
            <Card fullHeight style={{ justifyContent: 'space-between' }}>
              <View style={{ gap: spacing.md }}>
                <Text style={styles.sectionTitle}>Book Walk-In & Issue Queue Token</Text>
                <View style={{ gap: spacing.xs }}>
                  <Text style={styles.label}>Select Registered Patient</Text>
                  <View style={styles.row}>
                    {patients.slice(0, 6).map((p) => (
                      <Pressable
                        key={p.id}
                        onPress={() => setWalkPatientId(p.id)}
                        style={[
                          styles.chip,
                          walkPatientId === p.id && styles.chipActive,
                          Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null,
                        ]}
                      >
                        <Text
                          style={[
                            styles.chipText,
                            walkPatientId === p.id && { color: colors.onPrimary },
                          ]}
                        >
                          {p.user.fullName} ({p.mrn})
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                </View>

                <View style={{ gap: spacing.xs }}>
                  <Text style={styles.label}>Select Attending Doctor</Text>
                  <View style={styles.row}>
                    {directoryDoctors.map((d) => (
                      <Pressable
                        key={d.id}
                        onPress={() => setWalkDoctorId(d.id)}
                        style={[
                          styles.chip,
                          walkDoctorId === d.id && styles.chipActive,
                          Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null,
                        ]}
                      >
                        <Text
                          style={[
                            styles.chipText,
                            walkDoctorId === d.id && { color: colors.onPrimary },
                          ]}
                        >
                          {d.user.fullName}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                </View>

                <TextField label="Visit Reason" value={walkReason} onChangeText={setWalkReason} />
              </View>
              <Button
                label="Confirm Walk-In & Issue Token"
                size="sm"
                onPress={() => void handleBookWalkIn()}
              />
            </Card>
          }
        />
      ) : null}

      {/* LABS SECTION */}
      {!loading && activeSection === 'labs' ? (
        <SplitRow
          leftWeight={6}
          rightWeight={6}
          left={
            <Card fullHeight>
              <Text style={styles.sectionTitle}>Lab Requests ({labRequests.length})</Text>
              {labRequests.length === 0 ? (
                <EmptyState
                  icon="biotech"
                  title="No lab requests"
                  description="Doctor-ordered lab requests appear here for Clinic Staff processing."
                />
              ) : (
                <View style={{ gap: spacing.sm }}>
                  {labRequests.map((lab) => (
                    <View
                      key={lab.id}
                      style={[
                        styles.listRowCol,
                        selectedLabId === lab.id && styles.selectedLabRow,
                      ]}
                    >
                      <View style={styles.rowBetween}>
                        <View style={styles.flexOne}>
                          <Text style={styles.itemTitle}>
                            {lab.testName} • {lab.patient.user.fullName}
                          </Text>
                          <Text style={styles.sub}>
                            {lab.requestCode} • Ordered by {lab.doctor.user.fullName}
                          </Text>
                        </View>
                        <StatusBadge
                          label={lab.status.replace('_', ' ')}
                          tone={lab.status === 'READY' ? 'success' : 'warning'}
                          icon="biotech"
                        />
                      </View>

                      {lab.status !== 'READY' && lab.status !== 'CANCELLED' ? (
                        <View style={styles.row}>
                          <Button
                            label="Sample Collected"
                            variant="secondary"
                            size="sm"
                            onPress={() => void handleUpdateLabStatus(lab.id, 'SAMPLE_COLLECTED')}
                          />
                          <Button
                            label="Processing"
                            variant="secondary"
                            size="sm"
                            onPress={() => void handleUpdateLabStatus(lab.id, 'PROCESSING')}
                          />
                          <Button
                            label="Upload Result"
                            size="sm"
                            onPress={() => setSelectedLabId(lab.id)}
                          />
                        </View>
                      ) : null}
                    </View>
                  ))}
                </View>
              )}
            </Card>
          }
          right={
            <Card fullHeight>
              <Text style={styles.sectionTitle}>Lab Result Entry & File Upload</Text>
              {selectedLab ? (
                <View style={{ gap: spacing.sm + 2 }}>
                  <Text style={styles.subHeading}>
                    {selectedLab.testName} • {selectedLab.patient.user.fullName} (
                    {selectedLab.requestCode})
                  </Text>
                  <ResponsiveGrid columnsDesktop={2} columnsTablet={2} columnsMobile={1} gap={spacing.sm}>
                    <TextField label="Marker Name" value={markerName} onChangeText={setMarkerName} />
                    <TextField label="Measured Value" value={markerVal} onChangeText={setMarkerVal} />
                    <TextField label="Unit" value={markerUnit} onChangeText={setMarkerUnit} />
                    <TextField
                      label="Reference Range"
                      value={markerRef}
                      onChangeText={setMarkerRef}
                    />
                  </ResponsiveGrid>
                  <View style={{ gap: 6 }}>
                    <Text style={styles.label}>Range Flag (Auto derives from numeric range)</Text>
                    <View style={styles.row}>
                      {(
                        [
                          { id: 'UNKNOWN', label: 'Auto' },
                          { id: 'NORMAL', label: 'Normal' },
                          { id: 'HIGH', label: 'High' },
                          { id: 'LOW', label: 'Low' },
                        ] as const
                      ).map((opt) => (
                        <Pressable
                          key={opt.id}
                          style={[styles.chip, markerFlag === opt.id && styles.chipActive]}
                          onPress={() => setMarkerFlag(opt.id)}
                        >
                          <Text style={[styles.chipText, markerFlag === opt.id && { color: colors.onPrimary }]}>
                            {opt.label}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                  </View>
                  <TextField
                    label="Report Notes / Extracted Text"
                    value={reportText}
                    onChangeText={setReportText}
                    multiline
                    placeholder="Optional clinical lab summary notes..."
                  />
                  {Platform.OS === 'web' ? (
                    <View style={styles.fileDropBox}>
                      <Text style={styles.label}>Attach Lab Report File (PDF / Image / TXT)</Text>
                      <input
                        type="file"
                        accept=".pdf,.png,.jpg,.jpeg,.txt"
                        onChange={(e) => setWebFile(e.target.files?.[0] ?? null)}
                      />
                    </View>
                  ) : null}
                  <Button
                    label="Submit Report & Notify Patient"
                    onPress={() => void handleUploadLabReport(selectedLab.id)}
                  />
                </View>
              ) : (
                <EmptyState
                  icon="upload-file"
                  title="Select a Lab Request"
                  description="Click 'Upload Result' on any pending test on the left to enter marker values and notify the patient."
                />
              )}
            </Card>
          }
        />
      ) : null}

      {/* DELAYS SECTION */}
      {!loading && activeSection === 'delays' ? (
        <Card>
          <Text style={styles.sectionTitle}>Doctor Availability & Delay Monitoring</Text>
          <ResponsiveGrid columnsDesktop={3} columnsTablet={2} columnsMobile={1}>
            {doctors.map((d) => (
              <View key={d.id} style={styles.docBox}>
                <View style={styles.rowBetweenNoWrap}>
                  <Text numberOfLines={1} style={[styles.itemTitle, { flex: 1, minWidth: 0 }]}>
                    {d.user.fullName}
                  </Text>
                  <StatusBadge
                    label={d.availabilityStatus.replace('_', ' ')}
                    tone={
                      d.availabilityStatus === 'AVAILABLE'
                        ? 'success'
                        : d.availabilityStatus === 'ON_BREAK'
                          ? 'warning'
                          : d.availabilityStatus === 'UNAVAILABLE'
                            ? 'error'
                            : 'info'
                    }
                    icon="circle"
                  />
                </View>
                <Text style={styles.sub}>
                  {d.roomNumber} {d.currentBreakNote ? `• ${d.currentBreakNote}` : ''}
                </Text>
              </View>
            ))}
          </ResponsiveGrid>

          {delayedAppts.length > 0 ? (
            <View style={{ gap: spacing.sm, marginTop: spacing.md }}>
              <Text style={styles.subHeading}>
                Affected Visits & Rescheduling Assistance ({delayedAppts.length})
              </Text>
              {delayedAppts.map((a) => (
                <View key={a.id} style={styles.listRow}>
                  <View style={styles.flexOne}>
                    <Text style={styles.itemTitle}>
                      {a.patient.user.fullName} ({a.queueToken?.tokenCode ?? '—'}) •{' '}
                      {a.doctor.user.fullName}
                    </Text>
                    <Text style={styles.sub}>
                      Confirmed: {formatClinicTime(a.scheduledStart)} → Est:{' '}
                      {a.estimatedStartAt ? formatClinicTime(a.estimatedStartAt) : 'Updating'} •{' '}
                      Choice: {a.patientDelayChoice.replace('_', ' ')}
                    </Text>
                  </View>
                  <Button
                    label="Assist Reschedule"
                    variant="secondary"
                    size="sm"
                    onPress={() => void openRescheduleFor(a, reschedDate)}
                  />
                </View>
              ))}

              {reschedAppt ? (
                <View style={styles.uploadBox}>
                  <Text style={styles.itemTitle}>
                    Reschedule {reschedAppt.patient.user.fullName} with{' '}
                    {reschedAppt.doctor.user.fullName}
                  </Text>
                  <View style={styles.row}>
                    {dateChoices.map((dc) => (
                      <Pressable
                        key={dc.dateStr}
                        onPress={() => void openRescheduleFor(reschedAppt, dc.dateStr)}
                        style={[
                          styles.chip,
                          reschedDate === dc.dateStr && styles.chipActive,
                          Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null,
                        ]}
                      >
                        <Text
                          style={[
                            styles.chipText,
                            reschedDate === dc.dateStr && { color: colors.onPrimary },
                          ]}
                        >
                          {dc.shortLabel}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                  <View style={styles.row}>
                    {reschedSlots.map((s) => (
                      <Pressable
                        key={s.startTimeIso}
                        onPress={() => setReschedSlotIso(s.startTimeIso)}
                        style={[
                          styles.chip,
                          reschedSlotIso === s.startTimeIso && styles.chipActive,
                          Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null,
                        ]}
                      >
                        <Text
                          style={[
                            styles.chipText,
                            reschedSlotIso === s.startTimeIso && { color: colors.onPrimary },
                          ]}
                        >
                          {s.label}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                  <View style={styles.row}>
                    <Button
                      label="Confirm Reschedule"
                      size="sm"
                      disabled={!reschedSlotIso}
                      onPress={() => void confirmStaffReschedule()}
                    />
                    <Button
                      label="Close"
                      variant="secondary"
                      size="sm"
                      onPress={() => setReschedAppt(null)}
                    />
                  </View>
                </View>
              ) : null}
            </View>
          ) : (
            <EmptyState
              icon="event-available"
              title="No Delayed Visits"
              description="All doctor schedules are currently running on time."
            />
          )}
        </Card>
      ) : null}
    </AppShell>
  );
}

const styles = StyleSheet.create({
  guard: { flex: 1, justifyContent: 'center', padding: spacing.lg, backgroundColor: colors.canvas },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  rowBetweenNoWrap: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'nowrap',
    gap: spacing.sm,
  },
  flexOne: { flex: 1, minWidth: 0, gap: 2 },
  tableHeader: {
    minHeight: 34,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: 'transparent',
    borderBottomColor: colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  tableHeaderText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.outline,
    letterSpacing: 0.7,
  },
  tableRow: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'nowrap',
    gap: 12,
  },
  tableRowStacked: {
    flexDirection: 'column',
    alignItems: 'stretch',
    gap: 10,
  },
  colToken: {
    width: 72,
    flexShrink: 0,
    alignItems: 'flex-start',
  },
  colVisit: {
    flex: 1,
    flexBasis: 0,
    minWidth: 0,
    gap: 2,
  },
  colStatus: {
    width: 124,
    flexShrink: 0,
    alignItems: 'flex-start',
    justifyContent: 'center',
  },
  colActions: {
    width: 184,
    flexShrink: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: spacing.xs,
  },
  statusRowNoWrap: {
    padding: 12,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'nowrap',
    justifyContent: 'space-between',
    gap: spacing.sm + 2,
  },
  sectionTitle: { ...typography.headlineSm, color: colors.textInk },
  subHeading: { ...typography.titleMd, color: colors.primary },
  itemTitle: { ...typography.titleMd, color: colors.textInk },
  label: { ...typography.labelSm, color: colors.textSecondary },
  sub: { ...typography.bodySm, color: colors.textSecondary },
  footTitle: { fontSize: 13, fontWeight: '600', color: '#0F172A' },
  footSub: { fontSize: 12, color: '#64748B' },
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
  docBox: {
    padding: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 6,
  },
  labQuickBox: {
    marginTop: spacing.xs,
    padding: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: colors.infoBorder,
    gap: spacing.sm,
  },
  listRow: {
    padding: 12,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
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
  tokenText: { ...typography.monoMd, color: colors.primary },
  listRowCol: {
    padding: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
    gap: spacing.sm,
  },
  selectedLabRow: {
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
  },
  uploadBox: {
    padding: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceLowest,
    borderWidth: 1,
    borderColor: colors.border,
    gap: spacing.sm,
  },
  fileDropBox: {
    padding: 12,
    borderRadius: radii.default,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    gap: 6,
  },
});
