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
import { ConfirmModal } from '@/design-system/components/ConfirmModal';
import {
  ErrorState,
  LoadingState,
  PermissionDeniedView,
} from '@/design-system/components/StateViews';
import { colors, radii, spacing, typography } from '@/design-system/tokens';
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

  const [tab, setTab] = useState<'overview' | 'users' | 'audit'>('overview');
  const [userSearch, setUserSearch] = useState('');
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
    { label: 'System Overview', href: '/(app)/admin', icon: 'dashboard' },
    { label: 'Settings', href: '/(app)/profile', icon: 'settings' },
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

  const filteredUsers = users.filter((u) => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      u.fullName.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      u.role.toLowerCase().includes(q)
    );
  });

  return (
    <AppShell
      portalLabel="Admin Console"
      userName={user.fullName}
      userMeta="Clinic Administrator"
      navItems={navItems}
      headerTitle="System Overview"
      sidebarFooter={
        <View style={{ gap: 2 }}>
          <Text style={[styles.footTitle, { color: colors.success }]}>
            System: {health?.status?.toUpperCase() ?? 'OK'}
          </Text>
          <Text style={styles.sub}>4 Roles • RBAC & Audit Enforced</Text>
        </View>
      }
    >
      <PageHeader
        title="MediQ Clinic Operations & Governance"
        subtitle="Manage doctors, clinic staff accounts, department load, system health, and audit trails."
        badge={
          health ? (
            <StatusBadge
              label={`Infra ${health.status.toUpperCase()}`}
              tone={health.status === 'ok' ? 'success' : 'warning'}
              icon="verified-user"
            />
          ) : undefined
        }
        actions={
          <View style={styles.row}>
            <Button
              label={activeForm === 'staff' ? 'Close Staff Form' : '+ Clinic Staff'}
              variant="secondary"
              size="sm"
              onPress={() => setActiveForm((f) => (f === 'staff' ? 'none' : 'staff'))}
            />
            <Button
              label={activeForm === 'doctor' ? 'Close Doctor Form' : '+ Doctor'}
              size="sm"
              onPress={() => setActiveForm((f) => (f === 'doctor' ? 'none' : 'doctor'))}
            />
          </View>
        }
      />

      {loading ? <LoadingState message="Loading clinic-wide metrics..." /> : null}
      {error ? <ErrorState description={error} onRetry={loadAdmin} /> : null}
      {notice ? (
        <InfoBanner tone="info" message={notice} onDismiss={() => setNotice(null)} />
      ) : null}

      {activeForm === 'staff' ? (
        <Card>
          <Text style={styles.sectionTitle}>Add Clinic Staff Member</Text>
          <ResponsiveGrid columnsDesktop={2} columnsTablet={2} columnsMobile={1}>
            <TextField label="Full Name" value={staffName} onChangeText={setStaffName} />
            <TextField label="Email" value={staffEmail} onChangeText={setStaffEmail} />
            <TextField label="Staff Code" value={staffCode} onChangeText={setStaffCode} />
            <TextField
              label="Temporary Password"
              value={staffPassword}
              onChangeText={setStaffPassword}
            />
          </ResponsiveGrid>
          <View style={styles.row}>
            <Button
              label="Create Clinic Staff Account"
              size="sm"
              onPress={() => void handleCreateStaff()}
            />
            <Button
              label="Cancel"
              variant="secondary"
              size="sm"
              onPress={() => setActiveForm('none')}
            />
          </View>
        </Card>
      ) : null}

      {activeForm === 'doctor' ? (
        <Card>
          <Text style={styles.sectionTitle}>Add Doctor & Weekly Schedule</Text>
          <ResponsiveGrid columnsDesktop={2} columnsTablet={2} columnsMobile={1}>
            <TextField
              label="Full Name"
              value={docName}
              onChangeText={setDocName}
              placeholder="Dr. Kavya Rao, MD"
            />
            <TextField label="Email" value={docEmail} onChangeText={setDocEmail} />
            <TextField label="Specialty" value={docSpecialty} onChangeText={setDocSpecialty} />
            <TextField
              label="License Number"
              value={docLicense}
              onChangeText={setDocLicense}
              placeholder="MED-KA-20500"
            />
            <TextField label="Room Number" value={docRoom} onChangeText={setDocRoom} />
            <TextField
              label="Temporary Password"
              value={docPassword}
              onChangeText={setDocPassword}
            />
          </ResponsiveGrid>
          <View style={{ gap: 6 }}>
            <Text style={styles.label}>Department</Text>
            <View style={styles.row}>
              {overview?.departments.map((d) => (
                <Pressable
                  key={d.id}
                  onPress={() => setDocDeptId(d.id)}
                  style={[
                    styles.chip,
                    docDeptId === d.id && styles.chipActive,
                    Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null,
                  ]}
                >
                  <Text
                    style={[styles.chipText, docDeptId === d.id && { color: colors.onPrimary }]}
                  >
                    {d.name}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
          <View style={styles.row}>
            <Button
              label="Create Doctor Account"
              size="sm"
              onPress={() => void handleCreateDoctor()}
            />
            <Button
              label="Cancel"
              variant="secondary"
              size="sm"
              onPress={() => setActiveForm('none')}
            />
          </View>
        </Card>
      ) : null}

      {overview ? (
        <ResponsiveGrid columnsDesktop={4} columnsTablet={2} columnsMobile={2}>
          <Card padding="md" fullHeight>
            <Text style={styles.label}>Total Patients</Text>
            <Text style={styles.kpiVal}>{overview.kpis.totalPatients}</Text>
          </Card>
          <Card padding="md" fullHeight>
            <Text style={styles.label}>Active Doctors</Text>
            <Text style={[styles.kpiVal, { color: colors.primary }]}>
              {overview.kpis.activeDoctors}
            </Text>
          </Card>
          <Card padding="md" fullHeight>
            <Text style={styles.label}>Clinic Staff</Text>
            <Text style={styles.kpiVal}>{overview.kpis.clinicStaffCount}</Text>
          </Card>
          <Card padding="md" fullHeight>
            <Text style={styles.label}>Daily Appointments</Text>
            <Text style={styles.kpiVal}>{overview.kpis.todayAppointments}</Text>
          </Card>
        </ResponsiveGrid>
      ) : null}

      <SectionTabs
        value={tab}
        onChange={setTab}
        items={[
          { id: 'overview', label: 'Infrastructure & Departments', icon: 'monitor' },
          { id: 'users', label: 'User Directory', icon: 'manage-accounts', badgeCount: users.length },
          { id: 'audit', label: 'Audit Trail', icon: 'fact-check', badgeCount: auditLogs.length },
        ]}
      />

      {tab === 'overview' && overview ? (
        <>
          <SplitRow
            leftWeight={7}
            rightWeight={5}
            left={
              <Card fullHeight>
                <Text style={styles.sectionTitle}>Department & Schedule Status</Text>
                <View style={{ gap: spacing.sm }}>
                  {overview.departments.map((d) => (
                    <View key={d.id} style={styles.listRow}>
                      <View style={styles.flexOne}>
                        <Text style={styles.itemTitle}>{d.name}</Text>
                        <Text style={styles.sub}>
                          {d._count.doctors} doctor(s) • {d._count.appointments} total appointment(s)
                        </Text>
                      </View>
                      <StatusBadge label="Active" tone="success" icon="check-circle" />
                    </View>
                  ))}
                </View>
              </Card>
            }
            right={
              health ? (
                <Card fullHeight>
                  <Text style={styles.sectionTitle}>System Monitoring</Text>
                  <View style={{ gap: spacing.sm }}>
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
                      <View style={styles.flexOne}>
                        <Text style={styles.itemTitle}>Redis / Outbox / AI</Text>
                        <Text style={styles.sub}>
                          {health.dependencies.redis.status} • {health.dependencies.kafka.status} •
                          AI: {health.dependencies.ai.configured ? health.dependencies.ai.provider : 'unavailable'}
                        </Text>
                      </View>
                    </View>
                  </View>
                </Card>
              ) : null
            }
          />

          <Card>
            <Text style={styles.sectionTitle}>Doctor Availability & Queue Load</Text>
            <ResponsiveGrid columnsDesktop={3} columnsTablet={2} columnsMobile={1}>
              {overview.doctors.map((d) => (
                <View key={d.id} style={styles.listRow}>
                  <View style={styles.flexOne}>
                    <Text numberOfLines={1} style={styles.itemTitle}>
                      {d.user.fullName}
                    </Text>
                    <Text numberOfLines={1} style={styles.sub}>
                      {d.specialty} • {d._count.appointments} today
                    </Text>
                  </View>
                  <StatusBadge
                    label={d.availabilityStatus.replace('_', ' ')}
                    tone={d.availabilityStatus === 'AVAILABLE' ? 'success' : 'warning'}
                    icon="schedule"
                  />
                </View>
              ))}
            </ResponsiveGrid>
          </Card>
        </>
      ) : null}

      {tab === 'users' ? (
        <Card>
          <Text style={styles.sectionTitle}>User Role Directory ({filteredUsers.length})</Text>
          <TextField
            label="Filter Accounts"
            leftIcon="search"
            placeholder="Search by name, email, or role..."
            value={userSearch}
            onChangeText={setUserSearch}
          />
          <View style={{ gap: spacing.sm }}>
            {filteredUsers.map((u) => (
              <View key={u.id} style={styles.listRow}>
                <View style={styles.flexOne}>
                  <Text style={styles.itemTitle}>{u.fullName}</Text>
                  <Text style={styles.sub}>{u.email}</Text>
                </View>
                <StatusBadge label={u.role.replace('_', ' ')} tone="info" icon="badge" />
                <StatusBadge
                  label={u.isActive ? 'Active' : 'Disabled'}
                  tone={u.isActive ? 'success' : 'neutral'}
                  icon={u.isActive ? 'check-circle' : 'block'}
                />
                <Button
                  label={u.isActive ? 'Deactivate' : 'Activate'}
                  variant="secondary"
                  size="sm"
                  onPress={() => setToggleTarget(u)}
                />
              </View>
            ))}
          </View>
        </Card>
      ) : null}

      {tab === 'audit' ? (
        <Card>
          <Text style={styles.sectionTitle}>Recent Audit Events ({auditLogs.length})</Text>
          {auditLogs.length === 0 ? (
            <Text style={styles.sub}>No audit events recorded yet.</Text>
          ) : (
            <View style={{ gap: spacing.sm }}>
              {auditLogs.slice(0, 20).map((a) => (
                <View key={a._id} style={styles.listRow}>
                  <View style={styles.flexOne}>
                    <Text style={styles.itemTitle}>{a.action}</Text>
                    <Text style={styles.sub}>
                      {a.actorRole} • {a.summary}
                    </Text>
                  </View>
                </View>
              ))}
            </View>
          )}
        </Card>
      ) : null}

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
  flexOne: { flex: 1, minWidth: 160, gap: 2 },
  sectionTitle: { ...typography.headlineSm, color: colors.textPrimary },
  itemTitle: { ...typography.titleMd, color: colors.textPrimary },
  label: { ...typography.labelSm, color: colors.textSecondary },
  sub: { ...typography.bodySm, color: colors.textSecondary },
  footTitle: { ...typography.labelSm, color: colors.textPrimary },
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
  kpiVal: { ...typography.headlineLg, color: colors.textPrimary },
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
});
