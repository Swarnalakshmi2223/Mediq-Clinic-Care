import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AppShell, NavItem } from '@/design-system/components/AppShell';
import { Card } from '@/design-system/components/Card';
import { Button } from '@/design-system/components/Button';
import { TextField } from '@/design-system/components/TextField';
import { StatusBadge } from '@/design-system/components/StatusBadge';
import { SplitRow } from '@/design-system/components/Layout';
import { ConfirmModal } from '@/design-system/components/ConfirmModal';
import {
  ErrorState,
  LoadingState,
  PermissionDeniedView,
} from '@/design-system/components/StateViews';
import { colors, radii, spacing, TOUCH_TARGET_MIN, typography } from '@/design-system/tokens';
import { getHomeRouteForRole, useAuth } from '@/features/auth/AuthContext';
import { apiRequest, ApiError } from '@/lib/api';

interface AdminOverview {
  kpis: {
    totalPatients: number;
    activeDoctors: number;
    clinicStaffCount: number;
    todayAppointments: number;
    delayedToday: number;
    pendingOutbox: number;
  };
  departments: Array<{
    id: string;
    name: string;
    code: string;
    _count: { doctors: number; appointments: number };
  }>;
  doctors: Array<{
    id: string;
    specialty: string;
    availabilityStatus: string;
    user: { fullName: string; isActive: boolean };
    _count: { appointments: number };
  }>;
}

interface AdminUserRow {
  id: string;
  email: string;
  fullName: string;
  role: string;
  isActive: boolean;
}

interface HealthStatus {
  status: string;
  dependencies: {
    postgres: { status: string; latencyMs?: number };
    mongodb: { status: string; latencyMs?: number };
    redis: { status: string };
    kafka: { status: string };
    ai: { provider: string; configured: boolean };
  };
}

interface AuditLogEntry {
  _id: string;
  actorRole: string;
  action: string;
  summary: string;
  createdAt: string;
}

export default function AdminDashboardScreen() {
  const { user } = useAuth();
  const router = useRouter();

  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [activeForm, setActiveForm] = useState<'none' | 'staff' | 'doctor'>('none');
  const [staffName, setStaffName] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffCode, setStaffCode] = useState('');
  const [staffPassword, setStaffPassword] = useState('MediQDemo!2026');

  const [docName, setDocName] = useState('');
  const [docEmail, setDocEmail] = useState('');
  const [docSpecialty, setDocSpecialty] = useState('Internal Medicine');
  const [docLicense, setDocLicense] = useState('');
  const [docRoom, setDocRoom] = useState('Floor 2, Room 210');
  const [docDeptId, setDocDeptId] = useState('');
  const [docPassword, setDocPassword] = useState('MediQDemo!2026');

  const [toggleTarget, setToggleTarget] = useState<AdminUserRow | null>(null);

  const loadAdmin = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [ovRes, usrRes, hlthRes, audRes] = await Promise.all([
        apiRequest<AdminOverview>('/admin/overview'),
        apiRequest<{ users: AdminUserRow[] }>('/admin/users'),
        apiRequest<HealthStatus>('/health'),
        apiRequest<{ auditLogs: AuditLogEntry[] }>('/admin/audit-logs'),
      ]);
      setOverview(ovRes);
      setUsers(usrRes.users);
      setHealth(hlthRes);
      setAuditLogs(audRes.auditLogs);
      if (!docDeptId && ovRes.departments[0]) {
        setDocDeptId(ovRes.departments[0].id);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load admin console.');
    } finally {
      setLoading(false);
    }
  }, [docDeptId]);

  useEffect(() => {
    if (user?.role === 'ADMIN') void loadAdmin();
  }, [user?.role, loadAdmin]);

  if (!user) return null;

  if (user.role !== 'ADMIN') {
    return (
      <View style={styles.guard}>
        <PermissionDeniedView
          requiredRole="Admin"
          onBack={() => router.replace(getHomeRouteForRole(user.role) as never)}
        />
      </View>
    );
  }

  const navItems: NavItem[] = [
    { label: 'Dashboard', href: '/(app)/admin', icon: 'dashboard' },
    { label: 'Profile', href: '/(app)/profile', icon: 'person' },
  ];

  const handleToggleUser = async () => {
    if (!toggleTarget) return;
    setError(null);
    try {
      await apiRequest(`/admin/users/${toggleTarget.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !toggleTarget.isActive }),
      });
      setNotice(`Account ${toggleTarget.email} updated.`);
      setToggleTarget(null);
      await loadAdmin();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not update user status.');
    }
  };

  const handleCreateStaff = async () => {
    setError(null);
    try {
      await apiRequest('/admin/staff', {
        method: 'POST',
        body: JSON.stringify({
          fullName: staffName,
          email: staffEmail,
          staffCode,
          password: staffPassword,
        }),
      });
      setActiveForm('none');
      setStaffName('');
      setStaffEmail('');
      setStaffCode('');
      setNotice('Clinic Staff account created.');
      await loadAdmin();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not create staff account.');
    }
  };

  const handleCreateDoctor = async () => {
    if (!docDeptId) return;
    setError(null);
    try {
      await apiRequest('/admin/doctors', {
        method: 'POST',
        body: JSON.stringify({
          fullName: docName,
          email: docEmail,
          specialty: docSpecialty,
          licenseNumber: docLicense,
          roomNumber: docRoom,
          departmentId: docDeptId,
          password: docPassword,
        }),
      });
      setActiveForm('none');
      setDocName('');
      setDocEmail('');
      setDocLicense('');
      setNotice('Doctor account and weekly schedules created.');
      await loadAdmin();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not create doctor account.');
    }
  };

  return (
    <AppShell
      portalLabel="Admin Console"
      userName={user.fullName}
      userMeta="Clinic Administrator"
      navItems={navItems}
      headerTitle="MediQ Clinic System Overview"
      headerAction={
        <View style={styles.row}>
          <Button
            label="+ Add Clinic Staff"
            variant="secondary"
            onPress={() => setActiveForm((f) => (f === 'staff' ? 'none' : 'staff'))}
          />
          <Button
            label="+ Add Doctor"
            onPress={() => setActiveForm((f) => (f === 'doctor' ? 'none' : 'doctor'))}
          />
        </View>
      }
      sidebarFooter={
        <View style={{ gap: 4 }}>
          <Text style={[styles.footTitle, { color: colors.success }]}>
            System: {health?.status?.toUpperCase() ?? 'OK'}
          </Text>
          <Text style={styles.footSub}>4 Roles • RBAC & Audit Enforced</Text>
        </View>
      }
    >
      {loading ? <LoadingState message="Loading clinic-wide metrics..." /> : null}
      {error ? <ErrorState description={error} onRetry={loadAdmin} /> : null}
      {notice ? (
        <Card variant="soft">
          <Text style={styles.notice}>{notice}</Text>
        </Card>
      ) : null}

      {activeForm === 'staff' ? (
        <Card>
          <Text style={styles.sectionTitle}>Add Clinic Staff Member</Text>
          <TextField label="Full Name" value={staffName} onChangeText={setStaffName} />
          <TextField label="Email" value={staffEmail} onChangeText={setStaffEmail} />
          <TextField label="Staff Code" value={staffCode} onChangeText={setStaffCode} />
          <TextField label="Temporary Password" value={staffPassword} onChangeText={setStaffPassword} />
          <Button label="Create Clinic Staff Account" onPress={() => void handleCreateStaff()} />
        </Card>
      ) : null}

      {activeForm === 'doctor' ? (
        <Card>
          <Text style={styles.sectionTitle}>Add Doctor & Weekly Schedule</Text>
          <TextField label="Full Name" value={docName} onChangeText={setDocName} placeholder="Dr. Kavya Rao, MD" />
          <TextField label="Email" value={docEmail} onChangeText={setDocEmail} />
          <TextField label="Specialty" value={docSpecialty} onChangeText={setDocSpecialty} />
          <TextField label="License Number" value={docLicense} onChangeText={setDocLicense} placeholder="MED-KA-20500" />
          <TextField label="Room Number" value={docRoom} onChangeText={setDocRoom} />
          <Text style={styles.sub}>Department</Text>
          <View style={styles.row}>
            {overview?.departments.map((d) => (
              <Pressable
                key={d.id}
                onPress={() => setDocDeptId(d.id)}
                style={[styles.chip, docDeptId === d.id && styles.chipActive]}
              >
                <Text
                  style={[styles.chipText, docDeptId === d.id && { color: colors.onPrimary }]}
                >
                  {d.name}
                </Text>
              </Pressable>
            ))}
          </View>
          <TextField label="Temporary Password" value={docPassword} onChangeText={setDocPassword} />
          <Button label="Create Doctor Account" onPress={() => void handleCreateDoctor()} />
        </Card>
      ) : null}

      {overview ? (
        <>
          <View style={styles.kpiGrid}>
            <Card style={styles.kpiCard}>
              <Text style={styles.sub}>Total Patients</Text>
              <Text style={styles.kpiVal}>{overview.kpis.totalPatients}</Text>
            </Card>
            <Card style={styles.kpiCard}>
              <Text style={styles.sub}>Active Doctors</Text>
              <Text style={[styles.kpiVal, { color: colors.primary }]}>
                {overview.kpis.activeDoctors}
              </Text>
            </Card>
            <Card style={styles.kpiCard}>
              <Text style={styles.sub}>Clinic Staff</Text>
              <Text style={styles.kpiVal}>{overview.kpis.clinicStaffCount}</Text>
            </Card>
            <Card style={styles.kpiCard}>
              <Text style={styles.sub}>Daily Appointments</Text>
              <Text style={styles.kpiVal}>{overview.kpis.todayAppointments}</Text>
            </Card>
          </View>

          <SplitRow
            leftWeight={7}
            rightWeight={5}
            left={
              <Card>
                <Text style={styles.sectionTitle}>Department & Schedule Status</Text>
                {overview.departments.map((d) => (
                  <View key={d.id} style={styles.listRow}>
                    <View>
                      <Text style={styles.itemTitle}>{d.name}</Text>
                      <Text style={styles.sub}>
                        {d._count.doctors} doctors • {d._count.appointments} total appointments
                      </Text>
                    </View>
                    <StatusBadge label="Active" tone="success" icon="check-circle" />
                  </View>
                ))}
              </Card>
            }
            right={
              health ? (
                <Card>
                  <Text style={styles.sectionTitle}>System Monitoring</Text>
                  <View style={styles.listRow}>
                    <Text style={styles.itemTitle}>PostgreSQL 18</Text>
                    <StatusBadge
                      label={health.dependencies.postgres.status.toUpperCase()}
                      tone={health.dependencies.postgres.status === 'up' ? 'success' : 'error'}
                      icon="storage"
                    />
                  </View>
                  <View style={styles.listRow}>
                    <Text style={styles.itemTitle}>MongoDB 8</Text>
                    <StatusBadge
                      label={health.dependencies.mongodb.status.toUpperCase()}
                      tone={health.dependencies.mongodb.status === 'up' ? 'success' : 'error'}
                      icon="dns"
                    />
                  </View>
                  <View style={styles.listRow}>
                    <Text style={styles.itemTitle}>Redis / Outbox / AI</Text>
                    <Text style={styles.sub}>
                      {health.dependencies.redis.status} • {health.dependencies.kafka.status} • AI:{' '}
                      {health.dependencies.ai.configured
                        ? health.dependencies.ai.provider
                        : 'unavailable'}
                    </Text>
                  </View>
                </Card>
              ) : null
            }
          />

          <SplitRow
            leftWeight={7}
            rightWeight={5}
            left={
              <Card>
                <Text style={styles.sectionTitle}>Doctor Availability & Queue Status</Text>
                {overview.doctors.map((d) => (
                  <View key={d.id} style={styles.listRow}>
                    <View>
                      <Text style={styles.itemTitle}>{d.user.fullName}</Text>
                      <Text style={styles.sub}>
                        {d.specialty} • {d._count.appointments} waiting today
                      </Text>
                    </View>
                    <StatusBadge
                      label={d.availabilityStatus.replace('_', ' ')}
                      tone={d.availabilityStatus === 'AVAILABLE' ? 'success' : 'warning'}
                      icon="schedule"
                    />
                  </View>
                ))}
              </Card>
            }
            right={
              <Card>
                <Text style={styles.sectionTitle}>Recent Audit Events ({auditLogs.length})</Text>
                {auditLogs.length === 0 ? (
                  <Text style={styles.sub}>No audit events recorded yet.</Text>
                ) : (
                  auditLogs.slice(0, 6).map((a) => (
                    <View key={a._id} style={styles.listRow}>
                      <View style={styles.flexOne}>
                        <Text style={styles.itemTitle}>{a.action}</Text>
                        <Text style={styles.sub}>
                          {a.actorRole} • {a.summary}
                        </Text>
                      </View>
                    </View>
                  ))
                )}
              </Card>
            }
          />
        </>
      ) : null}

      <Card>
        <Text style={styles.sectionTitle}>User Role Directory ({users.length})</Text>
        {users.map((u) => (
          <View key={u.id} style={styles.listRow}>
            <View style={styles.flexOne}>
              <Text style={styles.itemTitle}>
                {u.fullName} ({u.role.replace('_', ' ')})
              </Text>
              <Text style={styles.sub}>{u.email}</Text>
            </View>
            <Button
              label={u.isActive ? 'Deactivate' : 'Activate'}
              variant="secondary"
              onPress={() => setToggleTarget(u)}
            />
          </View>
        ))}
      </Card>

      <ConfirmModal
        visible={Boolean(toggleTarget)}
        title={toggleTarget?.isActive ? 'Deactivate Account?' : 'Activate Account?'}
        message={`Do you want to ${toggleTarget?.isActive ? 'deactivate' : 'activate'} ${toggleTarget?.email ?? ''}?`}
        confirmLabel={toggleTarget?.isActive ? 'Deactivate' : 'Activate'}
        tone={toggleTarget?.isActive ? 'danger' : 'primary'}
        onCancel={() => setToggleTarget(null)}
        onConfirm={() => void handleToggleUser()}
      />
    </AppShell>
  );
}

const styles = StyleSheet.create({
  guard: { flex: 1, justifyContent: 'center', padding: spacing.lg, backgroundColor: colors.surface },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  flexOne: { flex: 1 },
  sectionTitle: { ...typography.headlineSm, color: colors.textPrimary },
  itemTitle: { ...typography.titleMd, color: colors.textPrimary },
  sub: { ...typography.bodySm, color: colors.textSecondary },
  notice: { ...typography.labelMd, color: colors.primary },
  footTitle: { ...typography.labelMd, color: colors.textPrimary },
  footSub: { ...typography.bodySm, color: colors.textSecondary },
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
});
