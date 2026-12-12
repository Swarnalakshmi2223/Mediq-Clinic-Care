import React, { useCallback, useEffect, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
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
import { colors, radii, spacing, typography } from '@/design-system/tokens';
import { getHomeRouteForRole, useAuth } from '@/features/auth/AuthContext';
import { API_BASE_URL, apiRequest, ApiError, getStoredToken } from '@/lib/api';
import { useMediQSocket } from '@/lib/useMediQSocket';

interface DoctorAvailabilityItem {
  id: string;
  specialty: string;
  roomNumber: string;
  availabilityStatus: string;
  expectedReturnAt: string | null;
  currentBreakNote: string | null;
  user: { fullName: string };
}

interface AppointmentRow {
  id: string;
  serviceDate: string;
  scheduledStart: string;
  estimatedStartAt: string | null;
  delayMinutes: number;
  delayReasonLabel: string | null;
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

export default function StaffDashboardScreen() {
  const { user, signOut } = useAuth();
  const router = useRouter();

  const [doctors, setDoctors] = useState<DoctorAvailabilityItem[]>([]);
  const [appointments, setAppointments] = useState<AppointmentRow[]>([]);
  const [labRequests, setLabRequests] = useState<LabRequestRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Quick Patient Registration
  const [showRegister, setShowRegister] = useState(false);
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regPassword, setRegPassword] = useState('MediQDemo!2026');

  // Lab Report Upload Desk
  const [selectedLabId, setSelectedLabId] = useState<string | null>(null);
  const [markerName, setMarkerName] = useState('HbA1c');
  const [markerVal, setMarkerVal] = useState('6.8');
  const [markerUnit, setMarkerUnit] = useState('%');
  const [markerRef, setMarkerRef] = useState('< 5.7%');
  const [reportText, setReportText] = useState('');
  const [webFile, setWebFile] = useState<File | null>(null);

  const loadDesk = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [availRes, apptRes, labRes] = await Promise.all([
        apiRequest<{ doctors: DoctorAvailabilityItem[] }>('/doctor-availability'),
        apiRequest<{ appointments: AppointmentRow[] }>('/appointments'),
        apiRequest<{ labRequests: LabRequestRow[] }>('/lab-requests'),
      ]);
      setDoctors(availRes.doctors);
      setAppointments(apptRes.appointments);
      setLabRequests(labRes.labRequests);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load clinic staff desk.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user?.role === 'CLINIC_STAFF') void loadDesk();
  }, [user?.role, loadDesk]);

  const { connected, retryConnection } = useMediQSocket({
    onQueueUpdated: () => void loadDesk(),
    onAvailabilityChanged: () => void loadDesk(),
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

  const navItems: NavItem[] = [
    { label: 'Dashboard', href: '/(app)/staff', icon: 'dashboard' },
    { label: 'Profile', href: '/(app)/profile', icon: 'person' },
  ];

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
      setShowRegister(false);
      setRegName('');
      setRegEmail('');
      setRegPhone('');
      setNotice('New patient registered at front desk.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Patient registration failed.');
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
              flag: 'UNKNOWN',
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
  const pendingLabs = labRequests.filter((l) => l.status !== 'READY' && l.status !== 'CANCELLED');
  const delayedAppts = appointments.filter((a) => a.delayMinutes > 0 && a.status !== 'CANCELLED');

  return (
    <AppShell
      portalLabel="Clinic Staff"
      userName={user.fullName}
      userMeta={user.staffProfile?.deskName}
      navItems={navItems}
      headerTitle="Clinic Check-In, Queue & Lab Desk"
      headerAction={
        <View style={styles.row}>
          <Button
            label="Register Patient"
            variant="secondary"
            onPress={() => setShowRegister((s) => !s)}
          />
          <Button
            label="Sign Out"
            variant="secondary"
            icon="logout"
            onPress={async () => {
              await signOut();
              router.replace('/(auth)/login' as never);
            }}
          />
        </View>
      }
      sidebarFooter={
        <View style={{ gap: 4 }}>
          <Text style={styles.footTitle}>{user.staffProfile?.deskName ?? 'Front Desk & Lab'}</Text>
          <Text style={styles.footSub}>{pendingLabs.length} lab requests pending</Text>
        </View>
      }
    >
      {!connected ? <OfflineBanner onRetry={retryConnection} /> : null}
      {loading ? <LoadingState message="Syncing front desk & lab operations..." /> : null}
      {error ? <ErrorState description={error} onRetry={loadDesk} /> : null}
      {notice ? (
        <Card variant="soft">
          <Text style={styles.notice}>{notice}</Text>
        </Card>
      ) : null}

      {showRegister ? (
        <Card>
          <Text style={styles.sectionTitle}>Front-Desk Patient Registration</Text>
          <TextField label="Full Name" value={regName} onChangeText={setRegName} />
          <TextField label="Email" value={regEmail} onChangeText={setRegEmail} />
          <TextField label="Phone" value={regPhone} onChangeText={setRegPhone} />
          <TextField
            label="Temporary Password"
            value={regPassword}
            onChangeText={setRegPassword}
          />
          <Button label="Create Patient Account" onPress={() => void handleRegisterPatient()} />
        </Card>
      ) : null}

      {/* 4 Staff KPIs */}
      <View style={styles.kpiGrid}>
        <Card style={styles.kpiCard}>
          <Text style={styles.sub}>Appointments</Text>
          <Text style={styles.kpiVal}>{appointments.length}</Text>
        </Card>
        <Card style={styles.kpiCard}>
          <Text style={styles.sub}>Checked In</Text>
          <Text style={[styles.kpiVal, { color: colors.primary }]}>{checkedInCount}</Text>
        </Card>
        <Card style={styles.kpiCard}>
          <Text style={styles.sub}>Pending Lab Tests</Text>
          <Text style={styles.kpiVal}>{pendingLabs.length}</Text>
        </Card>
        <Card style={styles.kpiCard}>
          <Text style={styles.sub}>Delayed Visits</Text>
          <Text style={[styles.kpiVal, { color: colors.warning }]}>{delayedAppts.length}</Text>
        </Card>
      </View>

      {/* Doctor Availability & Delay Monitoring */}
      <Card>
        <Text style={styles.sectionTitle}>Doctor Availability & Delay Monitoring</Text>
        <View style={styles.docGrid}>
          {doctors.map((d) => (
            <View key={d.id} style={styles.docBox}>
              <View style={styles.rowBetween}>
                <Text style={styles.itemTitle}>{d.user.fullName}</Text>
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
        </View>
      </Card>

      {/* Arrivals & Queue Token Management */}
      <Card>
        <Text style={styles.sectionTitle}>Arrivals & Queue Token Management</Text>
        {appointments.length === 0 ? (
          <EmptyState
            icon="calendar-today"
            title="No appointments scheduled"
            description="Patient bookings will appear here for check-in."
          />
        ) : (
          appointments.map((a) => (
            <View key={a.id} style={styles.listRow}>
              <View style={styles.flexOne}>
                <Text style={styles.itemTitle}>
                  {a.queueToken?.tokenCode ?? '—'} • {a.patient.user.fullName} ({a.patient.mrn})
                </Text>
                <Text style={styles.sub}>
                  {a.doctor.user.fullName} • {a.serviceDate} • Status: {a.status}
                  {a.delayMinutes > 0 ? ` • Delayed +${a.delayMinutes}m` : ''}
                </Text>
              </View>
              {a.status === 'CONFIRMED' ? (
                <View style={styles.row}>
                  <Button
                    label="Check In"
                    onPress={() => void handleCheckIn(a.id)}
                  />
                  <Button
                    label="No-Show"
                    variant="secondary"
                    onPress={() => void handleNoShow(a.id)}
                  />
                </View>
              ) : null}
            </View>
          ))
        )}
      </Card>

      {/* Pending Lab Test Requests & Upload Desk (Clinic Staff Role) */}
      <Card>
        <Text style={styles.sectionTitle}>Lab Requests & Report Upload Desk</Text>
        {labRequests.length === 0 ? (
          <EmptyState
            icon="biotech"
            title="No lab requests"
            description="Doctor-ordered lab requests appear here for Clinic Staff processing."
          />
        ) : (
          labRequests.map((lab) => (
            <View key={lab.id} style={styles.listRowCol}>
              <View style={styles.rowBetween}>
                <View style={styles.flexOne}>
                  <Text style={styles.itemTitle}>
                    {lab.testName} • {lab.patient.user.fullName} ({lab.requestCode})
                  </Text>
                  <Text style={styles.sub}>Ordered by {lab.doctor.user.fullName}</Text>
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
                    onPress={() => void handleUpdateLabStatus(lab.id, 'SAMPLE_COLLECTED')}
                  />
                  <Button
                    label="Processing"
                    variant="secondary"
                    onPress={() => void handleUpdateLabStatus(lab.id, 'PROCESSING')}
                  />
                  <Button
                    label="Upload Report"
                    onPress={() => setSelectedLabId(lab.id)}
                  />
                </View>
              ) : null}

              {selectedLabId === lab.id ? (
                <View style={styles.uploadBox}>
                  <TextField label="Marker Name" value={markerName} onChangeText={setMarkerName} />
                  <TextField label="Measured Value" value={markerVal} onChangeText={setMarkerVal} />
                  <TextField label="Unit" value={markerUnit} onChangeText={setMarkerUnit} />
                  <TextField label="Reference Range" value={markerRef} onChangeText={setMarkerRef} />
                  <TextField
                    label="Extracted Report Text / Notes"
                    value={reportText}
                    onChangeText={setReportText}
                    placeholder="Optional report notes..."
                  />
                  {Platform.OS === 'web' ? (
                    <input
                      type="file"
                      accept=".pdf,.png,.jpg,.jpeg,.txt"
                      onChange={(e) => setWebFile(e.target.files?.[0] ?? null)}
                    />
                  ) : null}
                  <Button
                    label="Submit Report & Notify Patient"
                    onPress={() => void handleUploadLabReport(lab.id)}
                  />
                </View>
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
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  flexOne: { flex: 1 },
  sectionTitle: { ...typography.headlineSm, color: colors.textPrimary },
  itemTitle: { ...typography.titleMd, color: colors.textPrimary },
  sub: { ...typography.bodySm, color: colors.textSecondary },
  notice: { ...typography.labelMd, color: colors.primary },
  footTitle: { ...typography.labelMd, color: colors.textPrimary },
  footSub: { ...typography.bodySm, color: colors.textSecondary },
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  kpiCard: { flex: 1, minWidth: 150 },
  kpiVal: { ...typography.headlineLg, color: colors.textPrimary },
  docGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  docBox: {
    flex: 1,
    minWidth: 240,
    padding: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceLow,
    gap: 4,
  },
  listRow: {
    padding: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceLow,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  listRowCol: {
    padding: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceLow,
    gap: spacing.sm,
  },
  uploadBox: {
    padding: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceLowest,
    borderWidth: 1,
    borderColor: colors.border,
    gap: spacing.sm,
  },
});
