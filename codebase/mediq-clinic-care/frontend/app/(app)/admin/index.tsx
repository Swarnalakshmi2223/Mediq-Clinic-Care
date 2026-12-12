import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AppShell, NavItem } from '@/design-system/components/AppShell';
import { Card } from '@/design-system/components/Card';
import { Button } from '@/design-system/components/Button';
import { TextField } from '@/design-system/components/TextField';
import { StatusBadge } from '@/design-system/components/StatusBadge';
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
    postgres: { status: string };
    mongodb: { status: string };
    redis: { status: string };
    kafka: { status: string };
    ai: { provider: string; configured: boolean };
  };
}

export default function AdminDashboardScreen() {
  const { user, signOut } = useAuth();
  const router = useRouter();

  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [showAddStaff, setShowAddStaff] = useState(false);
  const [staffName, setStaffName] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffCode, setStaffCode] = useState('');
  const [staffPassword, setStaffPassword] = useState('MediQDemo!2026');

  const loadAdmin = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [ovRes, usrRes, hlthRes] = await Promise.all([
        apiRequest<AdminOverview>('/admin/overview'),
        apiRequest<{ users: AdminUserRow[] }>('/admin/users'),
        apiRequest<HealthStatus>('/health'),
      ]);
      setOverview(ovRes);
      setUsers(usrRes.users);
      setHealth(hlthRes);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load admin console.');
    } finally {
      setLoading(false);
    }
  }, []);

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

  const handleToggleUser = async (userId: string, nextActive: boolean) => {
    setError(null);
    try {
      await apiRequest(`/admin/users/${userId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: nextActive }),
      });
      setNotice(`Account status updated.`);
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
      setShowAddStaff(false);
      setStaffName('');
      setStaffEmail('');
      setStaffCode('');
      setNotice('Clinic Staff account created.');
      await loadAdmin();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not create staff account.');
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
            onPress={() => setShowAddStaff((s) => !s)}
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
          <Text style={[styles.footTitle, { color: colors.success }]}>
            System: {health?.status?.toUpperCase() ?? 'OK'}
          </Text>
          <Text style={styles.footSub}>4 Roles • RBAC Enforced</Text>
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

      {showAddStaff ? (
        <Card>
          <Text style={styles.sectionTitle}>Add Clinic Staff Member</Text>
          <TextField label="Full Name" value={staffName} onChangeText={setStaffName} />
          <TextField label="Email" value={staffEmail} onChangeText={setStaffEmail} />
          <TextField label="Staff Code" value={staffCode} onChangeText={setStaffCode} />
          <TextField
            label="Temporary Password"
            value={staffPassword}
            onChangeText={setStaffPassword}
          />
          <Button label="Create Clinic Staff Account" onPress={() => void handleCreateStaff()} />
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

          <Card>
            <Text style={styles.sectionTitle}>Doctor Availability & Queue Overview</Text>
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
        </>
      ) : null}

      {health ? (
        <Card>
          <Text style={styles.sectionTitle}>System Monitoring</Text>
          <Text style={styles.sub}>
            PostgreSQL: {health.dependencies.postgres.status} • MongoDB:{' '}
            {health.dependencies.mongodb.status} • Redis: {health.dependencies.redis.status} •
            Kafka/Outbox: {health.dependencies.kafka.status} • AI:{' '}
            {health.dependencies.ai.configured
              ? health.dependencies.ai.provider
              : 'not configured'}
          </Text>
        </Card>
      ) : null}

      <Card>
        <Text style={styles.sectionTitle}>User Role Directory ({users.length})</Text>
        {users.map((u) => (
          <View key={u.id} style={styles.listRow}>
            <View style={styles.flexOne}>
              <Text style={styles.itemTitle}>
                {u.fullName} ({u.role})
              </Text>
              <Text style={styles.sub}>{u.email}</Text>
            </View>
            <Button
              label={u.isActive ? 'Deactivate' : 'Activate'}
              variant="secondary"
              onPress={() => void handleToggleUser(u.id, !u.isActive)}
            />
          </View>
        ))}
      </Card>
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
