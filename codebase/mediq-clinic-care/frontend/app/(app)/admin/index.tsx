import React, { useCallback, useEffect, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { AppShell } from '@/design-system/components/AppShell';
import { Card } from '@/design-system/components/Card';
import { Button } from '@/design-system/components/Button';
import { TextField } from '@/design-system/components/TextField';
import { SelectField } from '@/design-system/components/SelectField';
import { StatusBadge } from '@/design-system/components/StatusBadge';
import {
  FocusBanner,
  InfoBanner,
  PageHeader,
  ResponsiveGrid,
  SplitRow,
  StatCard,
} from '@/design-system/components/Layout';
import { ConfirmModal } from '@/design-system/components/ConfirmModal';
import {
  ErrorState,
  LoadingState,
  PermissionDeniedView,
} from '@/design-system/components/StateViews';
import { colors, radii, spacing, typography } from '@/design-system/tokens';
import { getHomeRouteForRole, useAuth } from '@/features/auth/AuthContext';
import { ADMIN_NAV_ITEMS } from '@/features/navigation/roleNav';
import { useUnreadNotifications } from '@/features/notifications/useUnreadNotifications';
import { apiRequest, ApiError } from '@/lib/api';
import { useMediQSocket } from '@/lib/useMediQSocket';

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
  phone?: string | null;
  fullName: string;
  role: string;
  isActive: boolean;
  patientProfile?: {
    id: string;
    mrn: string;
    gender?: string | null;
    bloodGroup?: string | null;
    emergencyContact?: string | null;
  } | null;
  doctorProfile?: {
    id: string;
    specialty: string;
    licenseNumber: string;
    roomNumber: string;
    availabilityStatus: string;
    departments: Array<{ department: { id: string; name: string; code: string } }>;
  } | null;
  staffProfile?: { id: string; staffCode: string; deskName: string } | null;
}

interface DepartmentRow {
  id: string;
  name: string;
  code: string;
  description?: string | null;
  isActive: boolean;
  _count: { doctors: number; appointments: number };
}

interface HealthStatus {
  status: string;
  dependencies: {
    postgresql?: { status: string; latencyMs?: number };
    postgres: { status: string; latencyMs?: number };
    mongodb: { status: string; latencyMs?: number };
    redis: { status: string; latencyMs?: number };
    kafka: { status: string; topic?: string; consumerReady?: boolean };
    ai: { status?: string; provider: string; model?: string; configured: boolean; message?: string };
  };
}

function badgeToneForHealth(status?: string): 'success' | 'warning' | 'error' | 'info' {
  const upper = (status || '').toUpperCase();
  if (upper === 'UP' || upper === 'OK') return 'success';
  if (upper === 'DEGRADED') return 'warning';
  if (upper === 'NOT_CONFIGURED' || upper === 'DISABLED') return 'info';
  return 'error';
}

interface AuditLogEntry {
  _id: string;
  actorRole: string;
  action: string;
  summary: string;
  createdAt: string;
}

type AdminSection =
  | 'overview'
  | 'onboarding'
  | 'departments'
  | 'patients'
  | 'doctors'
  | 'staff'
  | 'health'
  | 'audit';

function DirectoryAction({
  icon,
  label,
  onPress,
  danger = false,
}: {
  icon: keyof typeof MaterialIcons.glyphMap;
  label: string;
  onPress: () => void;
  danger?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.directoryAction,
        danger && styles.directoryActionDanger,
        pressed && styles.directoryActionPressed,
        Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null,
      ]}
    >
      <MaterialIcons name={icon} size={18} color={danger ? colors.error : colors.primary} />
    </Pressable>
  );
}

export default function AdminDashboardScreen() {
  const { user } = useAuth();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const isTableWide = width >= 900;
  const unreadNotificationCount = useUnreadNotifications();
  const { section } = useLocalSearchParams<{ section?: string }>();
  const activeSection: AdminSection =
    section === 'onboarding' ||
    section === 'departments' ||
    section === 'patients' ||
    section === 'doctors' ||
    section === 'staff' ||
    section === 'health' ||
    section === 'audit'
      ? section
      : 'overview';

  const [userSearch, setUserSearch] = useState('');
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [departments, setDepartments] = useState<DepartmentRow[]>([]);
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [selectedUser, setSelectedUser] = useState<AdminUserRow | null>(null);
  const [editUser, setEditUser] = useState<AdminUserRow | null>(null);
  const [editFullName, setEditFullName] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editSpecialty, setEditSpecialty] = useState('');
  const [editLicense, setEditLicense] = useState('');
  const [editRoom, setEditRoom] = useState('');
  const [editDepartmentId, setEditDepartmentId] = useState('');
  const [editStaffCode, setEditStaffCode] = useState('');
  const [editDeskName, setEditDeskName] = useState('');
  const [editGender, setEditGender] = useState('');
  const [editBloodGroup, setEditBloodGroup] = useState('');
  const [editEmergencyContact, setEditEmergencyContact] = useState('');
  const [savingUser, setSavingUser] = useState(false);

  const [departmentName, setDepartmentName] = useState('');
  const [departmentCode, setDepartmentCode] = useState('');
  const [departmentDescription, setDepartmentDescription] = useState('');
  const [departmentTarget, setDepartmentTarget] = useState<DepartmentRow | null>(null);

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
      const [ovRes, usrRes, deptRes, hlthRes, audRes] = await Promise.all([
        apiRequest<AdminOverview>('/admin/overview'),
        apiRequest<{ users: AdminUserRow[] }>('/admin/users'),
        apiRequest<{ departments: DepartmentRow[] }>('/admin/departments'),
        apiRequest<HealthStatus>('/health'),
        apiRequest<{ auditLogs: AuditLogEntry[] }>('/admin/audit-logs'),
      ]);
      setOverview(ovRes);
      setUsers(usrRes.users);
      setDepartments(deptRes.departments);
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

  useMediQSocket(
    {
      onQueueUpdated: () => void loadAdmin(),
      onAvailabilityChanged: () => void loadAdmin(),
      onDataChanged: () => void loadAdmin(),
    },
    user?.role === 'ADMIN'
  );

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

  const beginEditUser = (target: AdminUserRow) => {
    setSelectedUser(null);
    setEditUser(target);
    setEditFullName(target.fullName);
    setEditEmail(target.email);
    setEditPhone(target.phone ?? '');
    setEditSpecialty(target.doctorProfile?.specialty ?? '');
    setEditLicense(target.doctorProfile?.licenseNumber ?? '');
    setEditRoom(target.doctorProfile?.roomNumber ?? '');
    setEditDepartmentId(target.doctorProfile?.departments[0]?.department.id ?? '');
    setEditStaffCode(target.staffProfile?.staffCode ?? '');
    setEditDeskName(target.staffProfile?.deskName ?? '');
    setEditGender(target.patientProfile?.gender ?? '');
    setEditBloodGroup(target.patientProfile?.bloodGroup ?? '');
    setEditEmergencyContact(target.patientProfile?.emergencyContact ?? '');
  };

  const handleSaveUser = async () => {
    if (!editUser) return;
    setSavingUser(true);
    setError(null);
    try {
      await apiRequest(`/admin/users/${editUser.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          fullName: editFullName,
          email: editEmail,
          phone: editPhone || null,
          ...(editUser.role === 'DOCTOR'
            ? { specialty: editSpecialty, licenseNumber: editLicense, roomNumber: editRoom, departmentId: editDepartmentId }
            : {}),
          ...(editUser.role === 'CLINIC_STAFF'
            ? { staffCode: editStaffCode, deskName: editDeskName }
            : {}),
          ...(editUser.role === 'PATIENT'
            ? {
                gender: editGender || null,
                bloodGroup: editBloodGroup || null,
                emergencyContact: editEmergencyContact || null,
              }
            : {}),
        }),
      });
      setNotice(`${editUser.fullName}'s account details were updated.`);
      setEditUser(null);
      await loadAdmin();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not update account details.');
    } finally {
      setSavingUser(false);
    }
  };

  const handleCreateDepartment = async () => {
    setError(null);
    try {
      await apiRequest('/admin/departments', {
        method: 'POST',
        body: JSON.stringify({ name: departmentName, code: departmentCode, description: departmentDescription || undefined }),
      });
      setDepartmentName('');
      setDepartmentCode('');
      setDepartmentDescription('');
      setNotice('Department added to the clinic directory.');
      await loadAdmin();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not add department.');
    }
  };

  const handleSaveDepartment = async () => {
    if (!departmentTarget) return;
    setError(null);
    try {
      await apiRequest(`/admin/departments/${departmentTarget.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: departmentName,
          code: departmentCode,
          description: departmentDescription || null,
          isActive: departmentTarget.isActive,
        }),
      });
      setDepartmentTarget(null);
      setNotice('Department details updated.');
      await loadAdmin();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not update department.');
    }
  };

  const beginEditDepartment = (target: DepartmentRow) => {
    setDepartmentTarget(target);
    setDepartmentName(target.name);
    setDepartmentCode(target.code);
    setDepartmentDescription(target.description ?? '');
  };

  const toggleDepartment = async (target: DepartmentRow) => {
    setError(null);
    try {
      await apiRequest(`/admin/departments/${target.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ name: target.name, code: target.code, description: target.description ?? null, isActive: !target.isActive }),
      });
      setNotice(`${target.name} is now ${target.isActive ? 'inactive' : 'active'}.`);
      await loadAdmin();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not update department status.');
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
      u.role.toLowerCase().includes(q) ||
      Boolean(u.phone?.toLowerCase().includes(q)) ||
      Boolean(u.patientProfile?.mrn.toLowerCase().includes(q))
    );
  });

  const directoryRole =
    activeSection === 'patients'
      ? 'PATIENT'
      : activeSection === 'doctors'
        ? 'DOCTOR'
        : activeSection === 'staff'
          ? 'CLINIC_STAFF'
          : undefined;
  const directoryUsers = directoryRole
    ? filteredUsers.filter((account) => account.role === directoryRole)
    : [];

  const navItems = ADMIN_NAV_ITEMS.map((item) => {
    if (item.href === '/(app)/admin?section=patients') {
      return { ...item, badgeCount: users.filter((account) => account.role === 'PATIENT').length };
    }
    if (item.href === '/(app)/admin?section=doctors') {
      return { ...item, badgeCount: users.filter((account) => account.role === 'DOCTOR').length };
    }
    if (item.href === '/(app)/admin?section=staff') {
      return { ...item, badgeCount: users.filter((account) => account.role === 'CLINIC_STAFF').length };
    }
    if (item.href === '/(app)/admin?section=departments') {
      return { ...item, badgeCount: departments.filter((department) => department.isActive).length };
    }
    if (item.href === '/(app)/admin?section=audit') {
      return { ...item, badgeCount: auditLogs.length };
    }
    return item;
  });

  const sectionMeta: Record<AdminSection, { header: string; title: string; subtitle: string }> = {
    overview: {
      header: 'Dashboard',
      title: 'MediQ Clinic Dashboard',
      subtitle: 'Monitor clinic-wide capacity, department load, doctor availability, and infrastructure health.',
    },
    onboarding: {
      header: 'Add Staff & Doctors',
      title: 'Staff & Doctor Onboarding',
      subtitle: 'Provision verified Clinic Staff front-desk accounts or Doctor clinical schedules.',
    },
    departments: {
      header: 'Departments',
      title: `Clinic Departments (${departments.length})`,
      subtitle: 'Create, edit, and control the departments used for doctor onboarding and patient booking.',
    },
    patients: {
      header: 'Patients',
      title: `Patients (${users.filter((account) => account.role === 'PATIENT').length})`,
      subtitle: 'Review patient identity, MRN, contact details, clinical profile, and access status.',
    },
    doctors: {
      header: 'Doctors',
      title: `Doctors (${users.filter((account) => account.role === 'DOCTOR').length})`,
      subtitle: 'Manage doctor credentials, departments, rooms, availability, and account access.',
    },
    staff: {
      header: 'Clinic Staff',
      title: `Clinic Staff (${users.filter((account) => account.role === 'CLINIC_STAFF').length})`,
      subtitle: 'Manage front-desk and laboratory staff details, desk assignments, and access.',
    },
    health: {
      header: 'Infrastructure Health',
      title: 'Database & Service Health',
      subtitle: 'Live latency and dependency readiness across PostgreSQL, MongoDB, Redis, Outbox, and AI.',
    },
    audit: {
      header: 'Audit Trail',
      title: `Governance Audit Log (${auditLogs.length})`,
      subtitle: 'Immutable trail of clinical, queue, lab, and administrative actions across MediQ.',
    },
  };

  const currentMeta = sectionMeta[activeSection];

  const renderHealthList = () =>
    health ? (
      <View style={{ gap: spacing.sm }}>
        <View style={styles.listRow}>
          <View style={styles.flexOne}>
            <Text style={styles.itemTitle}>PostgreSQL 18</Text>
            <Text style={styles.sub}>
              Primary transactional store{' '}
              {health.dependencies.postgres.latencyMs !== undefined
                ? `(${health.dependencies.postgres.latencyMs} ms)`
                : ''}
            </Text>
          </View>
          <StatusBadge
            label={health.dependencies.postgres.status.toUpperCase()}
            tone={badgeToneForHealth(health.dependencies.postgres.status)}
            icon="storage"
          />
        </View>
        <View style={styles.listRow}>
          <View style={styles.flexOne}>
            <Text style={styles.itemTitle}>MongoDB 8</Text>
            <Text style={styles.sub}>
              Audit, notifications &amp; lab metadata{' '}
              {health.dependencies.mongodb.latencyMs !== undefined
                ? `(${health.dependencies.mongodb.latencyMs} ms)`
                : ''}
            </Text>
          </View>
          <StatusBadge
            label={health.dependencies.mongodb.status.toUpperCase()}
            tone={badgeToneForHealth(health.dependencies.mongodb.status)}
            icon="dns"
          />
        </View>
        <View style={styles.listRow}>
          <View style={styles.flexOne}>
            <Text style={styles.itemTitle}>Redis Cache</Text>
            <Text style={styles.sub}>
              Queue &amp; slot cache{' '}
              {health.dependencies.redis.latencyMs !== undefined
                ? `(${health.dependencies.redis.latencyMs} ms)`
                : ''}
            </Text>
          </View>
          <StatusBadge
            label={health.dependencies.redis.status.toUpperCase()}
            tone={badgeToneForHealth(health.dependencies.redis.status)}
            icon="bolt"
          />
        </View>
        <View style={styles.listRow}>
          <View style={styles.flexOne}>
            <Text style={styles.itemTitle}>Kafka Event Stream</Text>
            <Text style={styles.sub}>
              {health.dependencies.kafka.topic
                ? `Topic: ${health.dependencies.kafka.topic}`
                : 'Domain outbox event bus'}
            </Text>
          </View>
          <StatusBadge
            label={health.dependencies.kafka.status.toUpperCase()}
            tone={badgeToneForHealth(health.dependencies.kafka.status)}
            icon="sync-alt"
          />
        </View>
        <View style={styles.listRow}>
          <View style={styles.flexOne}>
            <Text style={styles.itemTitle}>AI Lab Summary Provider</Text>
            <Text style={styles.sub}>
              Provider: {health.dependencies.ai.provider}
              {health.dependencies.ai.model ? ` (${health.dependencies.ai.model})` : ''}
            </Text>
          </View>
          <StatusBadge
            label={(
              health.dependencies.ai.status ??
              (health.dependencies.ai.configured ? 'UP' : 'NOT_CONFIGURED')
            ).toUpperCase()}
            tone={badgeToneForHealth(
              health.dependencies.ai.status ??
                (health.dependencies.ai.configured ? 'UP' : 'NOT_CONFIGURED')
            )}
            icon="auto-awesome"
          />
        </View>
      </View>
    ) : null;

  return (
    <AppShell
      portalLabel="Admin Console"
      userName="Admin"
      userMeta="Clinic Administrator"
      navItems={navItems}
      headerTitle={currentMeta.header}
      notificationCount={unreadNotificationCount}
      sidebarFooter={
        <View style={{ gap: 2 }}>
          <Text
            style={[
              styles.footTitle,
              {
                color:
                  badgeToneForHealth(health?.status) === 'success'
                    ? colors.success
                    : badgeToneForHealth(health?.status) === 'warning'
                      ? colors.warning
                      : colors.error,
              },
            ]}
          >
            System: {health?.status?.toUpperCase() ?? 'UP'}
          </Text>
          <Text style={styles.footSub}>4 Roles • RBAC & Audit Enforced</Text>
        </View>
      }
    >
      <PageHeader
        title={currentMeta.title}
        subtitle={currentMeta.subtitle}
        badge={
          health ? (
            <StatusBadge
              label={`System ${health.status.toUpperCase()}`}
              tone={badgeToneForHealth(health.status)}
              icon="verified-user"
            />
          ) : undefined
        }
        actions={
          <View style={styles.row}>
            <Button
              label="+ Staff / Doctor"
              variant="secondary"
              size="sm"
              icon="person-add"
              onPress={() => router.replace('/(app)/admin?section=onboarding' as never)}
            />
            <Button
              label="Refresh"
              variant="secondary"
              size="sm"
              icon="refresh"
              onPress={loadAdmin}
            />
          </View>
        }
      />

      {!loading && activeSection === 'overview' && overview ? (
        <FocusBanner
          icon={overview.kpis.delayedToday > 0 ? 'warning-amber' : 'verified-user'}
          eyebrow={overview.kpis.delayedToday > 0 ? 'Action needed' : 'Clinic pulse'}
          title={
            overview.kpis.delayedToday > 0
              ? `${overview.kpis.delayedToday} delayed appointment${overview.kpis.delayedToday === 1 ? '' : 's'} today`
              : `${overview.kpis.todayAppointments} appointments scheduled today`
          }
          detail={
            overview.kpis.delayedToday > 0
              ? 'Review operational delays before they impact patient flow and service levels.'
              : `${overview.kpis.activeDoctors} active doctors · ${overview.kpis.pendingOutbox} events pending delivery.`
          }
          tone={overview.kpis.delayedToday > 0 ? 'warning' : 'success'}
          action={
            <Button
              label={overview.kpis.delayedToday > 0 ? 'Review health' : 'Onboard team'}
              variant={overview.kpis.delayedToday > 0 ? 'warning' : 'primary'}
              size="sm"
              onPress={() =>
                router.replace(
                  (overview.kpis.delayedToday > 0
                    ? '/(app)/admin?section=health'
                    : '/(app)/admin?section=onboarding') as never
                )
              }
            />
          }
        />
      ) : null}

      {loading ? <LoadingState message="Loading clinic-wide metrics..." /> : null}
      {error ? <ErrorState description={error} onRetry={loadAdmin} /> : null}
      {notice ? (
        <InfoBanner tone="info" message={notice} onDismiss={() => setNotice(null)} />
      ) : null}

      {/* OVERVIEW SECTION */}
      {!loading && activeSection === 'overview' && overview ? (
        <>
          <ResponsiveGrid columnsDesktop={4} columnsTablet={2} columnsMobile={2}>
            <StatCard
              label="Total Patients"
              value={overview.kpis.totalPatients}
              sublabel="Registered patient MRNs"
              icon="people"
              tone="primary"
            />
            <StatCard
              label="Active Doctors"
              value={overview.kpis.activeDoctors}
              sublabel={`${overview.departments.length} clinic departments`}
              icon="medical-services"
              tone="teal"
            />
            <StatCard
              label="Clinic Staff"
              value={overview.kpis.clinicStaffCount}
              sublabel="Front desk & lab team"
              icon="support-agent"
              tone="success"
            />
            <StatCard
              label="Today Appointments"
              value={overview.kpis.todayAppointments}
              sublabel={`${overview.kpis.delayedToday} delayed today`}
              icon="calendar-month"
              tone={overview.kpis.delayedToday > 0 ? 'warning' : 'primary'}
            />
          </ResponsiveGrid>

          <SplitRow
            leftWeight={7}
            rightWeight={5}
            left={
              <Card fullHeight>
                <Text style={styles.sectionTitle}>Department Load & Capacity</Text>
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
              <Card fullHeight>
                <View style={styles.rowBetween}>
                  <Text style={styles.sectionTitle}>Infrastructure Health</Text>
                  <Button
                    label="Details"
                    variant="tertiary"
                    size="sm"
                    onPress={() => router.replace('/(app)/admin?section=health' as never)}
                  />
                </View>
                {renderHealthList()}
              </Card>
            }
          />

          <Card>
            <Text style={styles.sectionTitle}>Doctor Availability & Queue Status</Text>
            <ResponsiveGrid columnsDesktop={3} columnsTablet={2} columnsMobile={1}>
              {overview.doctors.map((d) => (
                <View key={d.id} style={styles.listRow}>
                  <View style={styles.flexOne}>
                    <Text numberOfLines={1} style={styles.itemTitle}>
                      {d.user.fullName}
                    </Text>
                    <Text numberOfLines={1} style={styles.sub}>
                      {d.specialty} • {d._count.appointments} active today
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

      {/* ONBOARDING SECTION */}
      {!loading && activeSection === 'onboarding' ? (
        <SplitRow
          leftWeight={6}
          rightWeight={6}
          left={
            <Card fullHeight style={{ justifyContent: 'space-between' }}>
              <View style={{ gap: spacing.md }}>
                <Text style={styles.sectionTitle}>Add Clinic Staff Member</Text>
                <TextField label="Full Name" value={staffName} onChangeText={setStaffName} placeholder="Meera Krishnan" />
                <TextField label="Email Address" value={staffEmail} onChangeText={setStaffEmail} placeholder="meera.staff@mediq.demo" />
                <TextField label="Staff Code" value={staffCode} onChangeText={setStaffCode} placeholder="STF-004" />
                <TextField
                  label="Temporary Password"
                  value={staffPassword}
                  onChangeText={setStaffPassword}
                />
              </View>
              <Button
                label="Create Clinic Staff Account"
                size="sm"
                onPress={() => void handleCreateStaff()}
              />
            </Card>
          }
          right={
            <Card fullHeight style={{ justifyContent: 'space-between' }}>
              <View style={{ gap: spacing.md }}>
                <Text style={styles.sectionTitle}>Add Doctor & Weekly Schedule</Text>
                <ResponsiveGrid columnsDesktop={2} columnsTablet={2} columnsMobile={1} gap={spacing.sm}>
                  <TextField
                    label="Full Name"
                    value={docName}
                    onChangeText={setDocName}
                    placeholder="Dr. Kavya Rao, MD"
                  />
                  <TextField label="Email" value={docEmail} onChangeText={setDocEmail} placeholder="kavya@mediq.demo" />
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
                  <Text style={styles.label}>Assign Department</Text>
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
              </View>
              <Button
                label="Create Doctor Account"
                size="sm"
                onPress={() => void handleCreateDoctor()}
              />
            </Card>
          }
        />
      ) : null}

      {/* DEPARTMENTS SECTION */}
      {!loading && activeSection === 'departments' ? (
        <SplitRow
          leftWeight={5}
          rightWeight={7}
          left={
            <Card fullHeight style={{ justifyContent: 'space-between' }}>
              <View style={{ gap: spacing.md }}>
                <View>
                  <Text style={styles.sectionTitle}>{departmentTarget ? 'Edit Department' : 'Add Department'}</Text>
                  <Text style={styles.sub}>
                    Departments control doctor assignment and patient booking filters.
                  </Text>
                </View>
                <TextField label="Department Name" value={departmentName} onChangeText={setDepartmentName} placeholder="Cardiology" />
                <TextField label="Department Code" value={departmentCode} onChangeText={setDepartmentCode} placeholder="CARDIO" />
                <TextField
                  label="Description"
                  value={departmentDescription}
                  onChangeText={setDepartmentDescription}
                  placeholder="Heart and vascular care"
                />
              </View>
              <View style={styles.row}>
                {departmentTarget ? (
                  <Button label="Save Department" size="sm" onPress={() => void handleSaveDepartment()} />
                ) : (
                  <Button label="Add Department" size="sm" onPress={() => void handleCreateDepartment()} />
                )}
                {departmentTarget ? (
                  <Button label="Cancel" variant="secondary" size="sm" onPress={() => setDepartmentTarget(null)} />
                ) : null}
              </View>
            </Card>
          }
          right={
            <Card fullHeight>
              <View style={styles.rowBetween}>
                <View>
                  <Text style={styles.sectionTitle}>Department Directory</Text>
                  <Text style={styles.sub}>Inactive departments are hidden from new bookings.</Text>
                </View>
                <StatusBadge label={`${departments.filter((department) => department.isActive).length} active`} tone="success" icon="check-circle" />
              </View>
              {isTableWide ? (
                <View style={styles.deptHeader}>
                  <View style={styles.deptNameCol}>
                    <Text style={styles.directoryHeaderText}>DEPARTMENT</Text>
                  </View>
                  <View style={styles.deptStatusCol}>
                    <Text style={styles.directoryHeaderText}>STATUS</Text>
                  </View>
                  <View style={styles.deptActionsCol}>
                    <Text style={[styles.directoryHeaderText, { textAlign: 'right' }]}>ACTIONS</Text>
                  </View>
                </View>
              ) : null}
              <View style={{ gap: spacing.sm }}>
                {departments.map((department) => (
                  <View
                    key={department.id}
                    style={[styles.directoryRow, !isTableWide && styles.directoryRowStacked]}
                  >
                    <View style={isTableWide ? styles.deptNameCol : undefined}>
                      <Text numberOfLines={1} style={styles.itemTitle}>{department.name}</Text>
                      <Text numberOfLines={1} style={styles.sub}>
                        {department.code} · {department._count.doctors} doctor(s) · {department._count.appointments} appointment(s)
                      </Text>
                    </View>
                    <View style={isTableWide ? styles.deptStatusCol : undefined}>
                      <StatusBadge
                        label={department.isActive ? 'Active' : 'Inactive'}
                        tone={department.isActive ? 'success' : 'neutral'}
                        icon={department.isActive ? 'check-circle' : 'block'}
                      />
                    </View>
                    <View style={isTableWide ? styles.deptActionsCol : styles.row}>
                      <Button label="Edit" variant="secondary" size="sm" onPress={() => beginEditDepartment(department)} />
                      <Button label={department.isActive ? 'Disable' : 'Enable'} variant="tertiary" size="sm" onPress={() => void toggleDepartment(department)} />
                    </View>
                  </View>
                ))}
              </View>
            </Card>
          }
        />
      ) : null}

      {/* ROLE DIRECTORY SECTIONS */}
      {!loading && directoryRole ? (
        <View style={{ gap: spacing.md }}>
          <Card>
            <View style={styles.directoryToolbar}>
              <View style={styles.flexOne}>
                <Text style={styles.sectionTitle}>
                  {directoryRole === 'PATIENT'
                    ? 'Patient Directory'
                    : directoryRole === 'DOCTOR'
                      ? 'Doctor Directory'
                      : directoryRole === 'CLINIC_STAFF'
                        ? 'Clinic Staff Directory'
                        : 'Clinic Directory'} ({directoryUsers.length})
                </Text>
                <Text style={styles.sub}>Select an action to view, edit, or control account access.</Text>
              </View>
              <StatusBadge label={`${directoryUsers.filter((account) => account.isActive).length} active`} tone="success" icon="check-circle" />
            </View>
            <TextField
              label={`Search ${directoryRole === 'PATIENT' ? 'patients' : directoryRole === 'DOCTOR' ? 'doctors' : 'staff'}`}
              leftIcon="search"
              placeholder="Search by name, email, MRN, role, or phone..."
              value={userSearch}
              onChangeText={setUserSearch}
            />
            {isTableWide ? (
              <View style={styles.directoryHeader}>
                <View style={styles.directoryPersonColumn}>
                  <Text style={styles.directoryHeaderText}>PERSON</Text>
                </View>
                <View style={styles.directoryDetailColumn}>
                  <Text style={styles.directoryHeaderText}>ROLE / DETAILS</Text>
                </View>
                <View style={styles.directoryStatusColumn}>
                  <Text style={styles.directoryHeaderText}>STATUS</Text>
                </View>
                <View style={styles.directoryActionsColumn}>
                  <Text style={[styles.directoryHeaderText, { textAlign: 'right' }]}>ACTIONS</Text>
                </View>
              </View>
            ) : null}
            <View style={{ gap: spacing.sm }}>
              {directoryUsers.map((u) => (
                <View
                  key={u.id}
                  style={[styles.directoryRow, !isTableWide && styles.directoryRowStacked]}
                >
                  <View style={isTableWide ? styles.directoryPersonColumn : undefined}>
                    <Text numberOfLines={1} style={styles.itemTitle}>
                      {u.role === 'ADMIN' ? 'Admin' : u.fullName}
                    </Text>
                    <Text numberOfLines={1} style={styles.sub}>
                      {u.email}{u.phone ? ` · ${u.phone}` : ''}
                      {u.patientProfile?.mrn ? ` · ${u.patientProfile.mrn}` : ''}
                    </Text>
                  </View>
                  <View style={isTableWide ? styles.directoryDetailColumn : styles.mobileDetailStack}>
                    <StatusBadge label={u.role.replace('_', ' ')} tone="info" icon="badge" />
                    <Text numberOfLines={1} style={styles.sub}>
                      {u.doctorProfile
                        ? `${u.doctorProfile.specialty} · ${u.doctorProfile.roomNumber}`
                        : u.staffProfile
                          ? `${u.staffProfile.staffCode} · ${u.staffProfile.deskName}`
                          : u.patientProfile
                            ? `${u.patientProfile.gender || 'Gender not set'} · ${u.patientProfile.bloodGroup || 'Blood group not recorded'}`
                            : 'Clinic administrator'}
                    </Text>
                  </View>
                  <View style={isTableWide ? styles.directoryStatusColumn : undefined}>
                    <StatusBadge
                      label={u.isActive ? 'Active' : 'Inactive'}
                      tone={u.isActive ? 'success' : 'neutral'}
                      icon={u.isActive ? 'check-circle' : 'block'}
                    />
                  </View>
                  <View style={isTableWide ? styles.directoryActionsColumn : styles.mobileActionsRow}>
                    <DirectoryAction icon="visibility" label={`View ${u.fullName}`} onPress={() => { setEditUser(null); setSelectedUser(u); }} />
                    {u.role !== 'ADMIN' ? <DirectoryAction icon="edit" label={`Edit ${u.fullName}`} onPress={() => beginEditUser(u)} /> : null}
                    {u.role !== 'ADMIN' ? (
                      <DirectoryAction
                        icon={u.isActive ? 'person-off' : 'person-add'}
                        label={u.isActive ? `Deactivate ${u.fullName}` : `Activate ${u.fullName}`}
                        danger={u.isActive}
                        onPress={() => setToggleTarget(u)}
                      />
                    ) : null}
                  </View>
                </View>
              ))}
            </View>
          </Card>
        </View>
      ) : null}

      <Modal
        visible={Boolean(selectedUser || editUser)}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (savingUser) return;
          setSelectedUser(null);
          setEditUser(null);
        }}
      >
        <Pressable
          style={styles.userModalBackdrop}
          onPress={() => {
            if (savingUser) return;
            setSelectedUser(null);
            setEditUser(null);
          }}
        >
          <Pressable style={styles.userModal} onPress={(e) => e.stopPropagation()}>
            <View style={styles.userModalHeader}>
              <View style={styles.userModalIcon}>
                <MaterialIcons
                  name={editUser ? 'edit' : 'person-outline'}
                  size={20}
                  color={colors.primary}
                />
              </View>
              <View style={styles.flexOne}>
                <Text style={styles.userModalTitle}>
                  {editUser ? `Edit ${editUser.role.replace('_', ' ')} Account` : 'Account Details'}
                </Text>
                <Text numberOfLines={1} style={styles.sub}>
                  {(editUser ?? selectedUser)?.fullName} · {(editUser ?? selectedUser)?.role.replace('_', ' ')}
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close account dialog"
                onPress={() => {
                  if (savingUser) return;
                  setSelectedUser(null);
                  setEditUser(null);
                }}
                style={({ pressed }) => [styles.userModalClose, pressed && styles.directoryActionPressed]}
              >
                <MaterialIcons name="close" size={20} color={colors.textSecondary} />
              </Pressable>
            </View>

            <ScrollView contentContainerStyle={styles.userModalContent}>
              {selectedUser ? (
                <View style={{ gap: spacing.md }}>
                  <View style={styles.detailGrid}>
                    <View style={styles.detailTile}>
                      <Text style={styles.detailTileLabel}>Email</Text>
                      <Text style={styles.detailTileValue}>{selectedUser.email}</Text>
                    </View>
                    <View style={styles.detailTile}>
                      <Text style={styles.detailTileLabel}>Phone</Text>
                      <Text style={styles.detailTileValue}>{selectedUser.phone || 'Not provided'}</Text>
                    </View>
                    <View style={styles.detailTile}>
                      <Text style={styles.detailTileLabel}>Status</Text>
                      <StatusBadge
                        label={selectedUser.isActive ? 'Active' : 'Inactive'}
                        tone={selectedUser.isActive ? 'success' : 'neutral'}
                        icon={selectedUser.isActive ? 'check-circle' : 'block'}
                      />
                    </View>
                    {selectedUser.patientProfile ? (
                      <>
                        <View style={styles.detailTile}>
                          <Text style={styles.detailTileLabel}>MRN</Text>
                          <Text style={styles.detailTileValue}>{selectedUser.patientProfile.mrn}</Text>
                        </View>
                        <View style={styles.detailTile}>
                          <Text style={styles.detailTileLabel}>Gender</Text>
                          <Text style={styles.detailTileValue}>
                            {selectedUser.patientProfile.gender || 'Not specified'}
                          </Text>
                        </View>
                        <View style={styles.detailTile}>
                          <Text style={styles.detailTileLabel}>Blood Group</Text>
                          <Text style={styles.detailTileValue}>
                            {selectedUser.patientProfile.bloodGroup || 'Not recorded'}
                          </Text>
                        </View>
                        <View style={styles.detailTile}>
                          <Text style={styles.detailTileLabel}>Emergency Contact</Text>
                          <Text style={styles.detailTileValue}>
                            {selectedUser.patientProfile.emergencyContact || 'Not provided'}
                          </Text>
                        </View>
                      </>
                    ) : null}
                    {selectedUser.doctorProfile ? (
                      <>
                        <View style={styles.detailTile}>
                          <Text style={styles.detailTileLabel}>Specialty & License</Text>
                          <Text style={styles.detailTileValue}>
                            {selectedUser.doctorProfile.specialty} · {selectedUser.doctorProfile.licenseNumber}
                          </Text>
                        </View>
                        <View style={styles.detailTile}>
                          <Text style={styles.detailTileLabel}>Department</Text>
                          <Text style={styles.detailTileValue}>
                            {selectedUser.doctorProfile.departments.map((item) => item.department.name).join(', ') || 'Unassigned'}
                          </Text>
                        </View>
                        <View style={styles.detailTile}>
                          <Text style={styles.detailTileLabel}>Room & Availability</Text>
                          <Text style={styles.detailTileValue}>
                            {selectedUser.doctorProfile.roomNumber} · {selectedUser.doctorProfile.availabilityStatus.replace('_', ' ')}
                          </Text>
                        </View>
                      </>
                    ) : null}
                    {selectedUser.staffProfile ? (
                      <View style={styles.detailTile}>
                        <Text style={styles.detailTileLabel}>Staff Assignment</Text>
                        <Text style={styles.detailTileValue}>
                          {selectedUser.staffProfile.staffCode} · {selectedUser.staffProfile.deskName}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                </View>
              ) : null}

              {editUser ? (
                <View style={{ gap: spacing.md }}>
                  <InfoBanner
                    tone="info"
                    message="Changes are validated and recorded in the governance audit trail."
                  />
                  <ResponsiveGrid columnsDesktop={2} columnsTablet={2} columnsMobile={1} gap={spacing.md}>
                    <TextField label="Full Name" value={editFullName} onChangeText={setEditFullName} />
                    <TextField label="Email" value={editEmail} onChangeText={setEditEmail} />
                    <TextField label="Phone" value={editPhone} onChangeText={setEditPhone} placeholder="+91 98765 43210" />
                    {editUser.role === 'DOCTOR' ? <TextField label="Specialty" value={editSpecialty} onChangeText={setEditSpecialty} /> : null}
                    {editUser.role === 'DOCTOR' ? <TextField label="License Number" value={editLicense} onChangeText={setEditLicense} /> : null}
                    {editUser.role === 'DOCTOR' ? <TextField label="Room Number" value={editRoom} onChangeText={setEditRoom} /> : null}
                    {editUser.role === 'DOCTOR' ? (
                      <View style={{ gap: 6 }}>
                        <Text style={styles.label}>Department</Text>
                        <View style={styles.row}>
                          {departments.filter((department) => department.isActive).map((department) => (
                            <Pressable key={department.id} onPress={() => setEditDepartmentId(department.id)} style={[styles.chip, editDepartmentId === department.id && styles.chipActive]}>
                              <Text style={[styles.chipText, editDepartmentId === department.id && { color: colors.onPrimary }]}>{department.name}</Text>
                            </Pressable>
                          ))}
                        </View>
                      </View>
                    ) : null}
                    {editUser.role === 'CLINIC_STAFF' ? <TextField label="Staff Code" value={editStaffCode} onChangeText={setEditStaffCode} /> : null}
                    {editUser.role === 'CLINIC_STAFF' ? <TextField label="Desk Name" value={editDeskName} onChangeText={setEditDeskName} /> : null}
                    {editUser.role === 'PATIENT' ? (
                      <SelectField
                        label="Gender"
                        value={editGender}
                        placeholder="Select gender"
                        onChange={setEditGender}
                        options={[
                          { label: 'Female', value: 'Female' },
                          { label: 'Male', value: 'Male' },
                          { label: 'Prefer not to say', value: 'Prefer not to say' },
                        ]}
                      />
                    ) : null}
                    {editUser.role === 'PATIENT' ? (
                      <TextField
                        label="Blood Group"
                        value={editBloodGroup}
                        onChangeText={setEditBloodGroup}
                        placeholder="e.g., O+"
                      />
                    ) : null}
                    {editUser.role === 'PATIENT' ? (
                      <TextField
                        label="Emergency Contact"
                        value={editEmergencyContact}
                        onChangeText={setEditEmergencyContact}
                        placeholder="+91 98765 43210"
                      />
                    ) : null}
                  </ResponsiveGrid>
                </View>
              ) : null}
            </ScrollView>

            <View style={styles.userModalFooter}>
              {selectedUser ? (
                <>
                  <Button
                    label="Close"
                    variant="secondary"
                    size="sm"
                    onPress={() => setSelectedUser(null)}
                  />
                  {selectedUser.role !== 'ADMIN' ? (
                    <Button
                      label="Edit Account"
                      icon="edit"
                      size="sm"
                      onPress={() => beginEditUser(selectedUser)}
                    />
                  ) : null}
                </>
              ) : (
                <>
                  <Button
                    label="Cancel"
                    variant="secondary"
                    size="sm"
                    disabled={savingUser}
                    onPress={() => setEditUser(null)}
                  />
                  <Button
                    label="Save Changes"
                    icon="save"
                    size="sm"
                    loading={savingUser}
                    onPress={() => void handleSaveUser()}
                  />
                </>
              )}
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* HEALTH SECTION */}
      {!loading && activeSection === 'health' ? (
        <Card>
          <Text style={styles.sectionTitle}>Live Dependency & Infrastructure Diagnostics</Text>
          {renderHealthList()}
        </Card>
      ) : null}

      {/* AUDIT SECTION */}
      {!loading && activeSection === 'audit' ? (
        <Card>
          <Text style={styles.sectionTitle}>Recent Audit Events ({auditLogs.length})</Text>
          {auditLogs.length === 0 ? (
            <Text style={styles.sub}>No audit events recorded yet.</Text>
          ) : (
            <View style={{ gap: spacing.sm }}>
              {auditLogs.slice(0, 25).map((a) => (
                <View key={a._id} style={styles.listRow}>
                  <View style={styles.flexOne}>
                    <Text style={styles.itemTitle}>{a.action}</Text>
                    <Text style={styles.sub}>
                      {a.actorRole} • {a.summary}
                    </Text>
                  </View>
                  <StatusBadge label={a.actorRole.replace('_', ' ')} tone="neutral" icon="fact-check" />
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
  guard: { flex: 1, justifyContent: 'center', padding: spacing.lg, backgroundColor: colors.canvas },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
  },
  directoryToolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  directoryHeader: {
    minHeight: 36,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: 'transparent',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  deptHeader: {
    minHeight: 36,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: 'transparent',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  deptNameCol: {
    flex: 1,
    flexBasis: 0,
    minWidth: 0,
    gap: 2,
  },
  deptStatusCol: {
    width: 112,
    flexShrink: 0,
    alignItems: 'flex-start',
    justifyContent: 'center',
  },
  deptActionsCol: {
    width: 160,
    flexShrink: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 6,
  },
  directoryHeaderText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.outline,
    letterSpacing: 0.7,
  },
  directoryRow: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'nowrap',
    gap: 16,
  },
  directoryRowStacked: {
    flexDirection: 'column',
    alignItems: 'stretch',
    gap: 10,
  },
  directoryPersonColumn: {
    flex: 1.5,
    flexBasis: 0,
    minWidth: 0,
    gap: 2,
  },
  directoryDetailColumn: {
    flex: 1.3,
    flexBasis: 0,
    minWidth: 0,
    gap: 4,
    alignItems: 'flex-start',
  },
  directoryStatusColumn: {
    width: 112,
    flexShrink: 0,
    alignItems: 'flex-start',
    justifyContent: 'center',
  },
  directoryActionsColumn: {
    width: 120,
    flexShrink: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 6,
  },
  mobileDetailStack: {
    gap: 4,
    alignItems: 'flex-start',
  },
  mobileActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 6,
  },
  directoryAction: {
    width: 34,
    height: 34,
    borderRadius: radii.sm,
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: colors.infoBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  directoryActionDanger: {
    backgroundColor: colors.errorContainer,
    borderColor: colors.errorBorder,
  },
  directoryActionPressed: {
    opacity: 0.7,
  },
  userModalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.48)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.lg,
    ...(Platform.OS === 'web' ? ({ backdropFilter: 'blur(4px)' } as object) : {}),
  },
  userModal: {
    width: '100%',
    maxWidth: 720,
    maxHeight: '90%',
    backgroundColor: colors.surfaceLowest,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
    ...(Platform.OS === 'web'
      ? ({ boxShadow: '0 24px 48px -12px rgba(15, 23, 42, 0.22)' } as object)
      : { elevation: 8 }),
  },
  userModalHeader: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surfaceLowest,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  userModalIcon: {
    width: 40,
    height: 40,
    borderRadius: radii.full,
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: colors.infoBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  userModalTitle: {
    ...typography.headlineSm,
    color: colors.textInk,
  },
  userModalClose: {
    width: 36,
    height: 36,
    borderRadius: radii.sm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
  },
  userModalContent: {
    padding: spacing.lg,
    gap: spacing.md,
  },
  userModalFooter: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    backgroundColor: colors.surfaceMuted,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  detailGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm + 2,
  },
  detailTile: {
    minWidth: 210,
    flex: 1,
    padding: 12,
    borderRadius: radii.default,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 4,
  },
  detailTileLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.outline,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  detailTileValue: {
    ...typography.labelMd,
    color: colors.textInk,
  },
  flexOne: { flex: 1, minWidth: 0, gap: 2 },
  sectionTitle: { ...typography.headlineSm, color: colors.textInk },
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
  listRow: {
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
});
