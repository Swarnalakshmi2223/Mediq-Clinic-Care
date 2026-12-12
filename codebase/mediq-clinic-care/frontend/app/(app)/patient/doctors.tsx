import React, { useCallback, useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AppShell } from '@/design-system/components/AppShell';
import { Card } from '@/design-system/components/Card';
import { Button } from '@/design-system/components/Button';
import { TextField } from '@/design-system/components/TextField';
import { StatusBadge } from '@/design-system/components/StatusBadge';
import { PageHeader, ResponsiveGrid } from '@/design-system/components/Layout';
import { EmptyState, ErrorState, LoadingState } from '@/design-system/components/StateViews';
import { colors, radii, spacing, typography } from '@/design-system/tokens';
import { useAuth } from '@/features/auth/AuthContext';
import { apiRequest, ApiError } from '@/lib/api';
import { PATIENT_NAV } from './queue';

interface Department {
  id: string;
  name: string;
  code: string;
}

interface DoctorItem {
  id: string;
  specialty: string;
  qualification?: string;
  roomNumber: string;
  slotDurationMinutes: number;
  consultationFee: number;
  availabilityStatus: 'AVAILABLE' | 'BUSY' | 'ON_BREAK' | 'UNAVAILABLE';
  user: { id: string; fullName: string };
  departments: Array<{ department: Department }>;
}

export default function DoctorListingScreen() {
  const { user } = useAuth();
  const router = useRouter();

  const [query, setQuery] = useState('');
  const [selectedDept, setSelectedDept] = useState<string>('');
  const [departments, setDepartments] = useState<Department[]>([]);
  const [doctors, setDoctors] = useState<DoctorItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (query.trim()) params.set('q', query.trim());
      if (selectedDept) params.set('departmentId', selectedDept);

      const [deptRes, docRes] = await Promise.all([
        apiRequest<{ departments: Department[] }>('/departments'),
        apiRequest<{ doctors: DoctorItem[] }>(`/doctors?${params.toString()}`),
      ]);
      setDepartments(deptRes.departments);
      setDoctors(docRes.doctors);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load doctors.');
    } finally {
      setLoading(false);
    }
  }, [query, selectedDept]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  if (!user) return null;

  const badgeForStatus = (status: DoctorItem['availabilityStatus']) => {
    switch (status) {
      case 'AVAILABLE':
        return <StatusBadge label="Available" tone="success" icon="check-circle" />;
      case 'BUSY':
        return <StatusBadge label="Consulting" tone="info" icon="schedule" />;
      case 'ON_BREAK':
        return <StatusBadge label="On Break" tone="warning" icon="coffee" />;
      case 'UNAVAILABLE':
        return <StatusBadge label="Unavailable" tone="error" icon="block" />;
    }
  };

  return (
    <AppShell
      portalLabel="Patient Portal"
      userName={user.fullName}
      userMeta={user.patientProfile?.mrn ? `MRN: ${user.patientProfile.mrn}` : undefined}
      navItems={PATIENT_NAV}
      headerTitle="Doctor Directory"
    >
      <PageHeader
        title="Find a Specialist"
        subtitle="Filter by department or doctor name and view open clinic time slots."
        actions={
          <Button
            label="My Appointments"
            variant="secondary"
            size="sm"
            icon="calendar-month"
            onPress={() => router.push('/(app)/patient/appointments' as never)}
          />
        }
      />

      <Card padding="md">
        <TextField
          label="Search Doctors or Specialties"
          leftIcon="search"
          placeholder="Dr. Priya Nair, Cardiology, General Medicine..."
          value={query}
          onChangeText={setQuery}
        />

        <View style={styles.chipRow}>
          <Pressable
            onPress={() => setSelectedDept('')}
            style={[
              styles.chip,
              !selectedDept && styles.chipActive,
              Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null,
            ]}
          >
            <Text style={[styles.chipText, !selectedDept && styles.chipTextActive]}>
              All Departments
            </Text>
          </Pressable>
          {departments.map((dept) => {
            const active = selectedDept === dept.id;
            return (
              <Pressable
                key={dept.id}
                onPress={() => setSelectedDept(active ? '' : dept.id)}
                style={[
                  styles.chip,
                  active && styles.chipActive,
                  Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null,
                ]}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {dept.name}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </Card>

      {loading ? <LoadingState message="Loading clinic specialists..." /> : null}
      {error ? <ErrorState description={error} onRetry={loadData} /> : null}

      {!loading && !error && doctors.length === 0 ? (
        <EmptyState
          icon="person-search"
          title="No matching doctors"
          description="Try clearing your search or selecting another clinic department."
          actionLabel="Show All Doctors"
          onAction={() => {
            setQuery('');
            setSelectedDept('');
          }}
        />
      ) : null}

      {!loading && !error && doctors.length > 0 ? (
        <ResponsiveGrid columnsDesktop={2} columnsTablet={2} columnsMobile={1}>
          {doctors.map((doc) => {
            const initials = doc.user.fullName
              .replace(/^Dr\.\s*/i, '')
              .split(' ')
              .slice(0, 2)
              .map((p) => p[0])
              .join('')
              .toUpperCase();

            return (
              <Card key={doc.id} fullHeight style={styles.docCard}>
                <View style={styles.docTop}>
                  <View style={styles.docHeader}>
                    <View style={styles.docAvatar}>
                      <Text style={styles.docAvatarText}>{initials || 'DR'}</Text>
                    </View>
                    <View style={styles.flexOne}>
                      <Text numberOfLines={1} style={styles.docName}>
                        {doc.user.fullName}
                      </Text>
                      <Text numberOfLines={1} style={styles.docSpec}>
                        {doc.specialty}
                        {doc.qualification ? ` • ${doc.qualification}` : ''}
                      </Text>
                    </View>
                    {badgeForStatus(doc.availabilityStatus)}
                  </View>

                  <View style={styles.metaStrip}>
                    <Text style={styles.metaPill}>{doc.roomNumber}</Text>
                    <Text style={styles.metaPill}>{doc.slotDurationMinutes} min slot</Text>
                    <Text style={styles.metaFee}>₹{doc.consultationFee} fee</Text>
                  </View>
                </View>

                <Button
                  label="View Slots & Book"
                  icon="calendar-month"
                  size="sm"
                  fullWidth
                  onPress={() => router.push(`/(app)/patient/book/${doc.id}` as never)}
                />
              </Card>
            );
          })}
        </ResponsiveGrid>
      ) : null}
    </AppShell>
  );
}

const styles = StyleSheet.create({
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: {
    minHeight: 36,
    paddingHorizontal: 14,
    borderRadius: radii.full,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
    justifyContent: 'center',
  },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { ...typography.labelSm, color: colors.textSecondary },
  chipTextActive: { color: colors.onPrimary },
  docCard: {
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  docTop: {
    gap: spacing.md,
  },
  docHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm + 4,
  },
  docAvatar: {
    width: 44,
    height: 44,
    borderRadius: radii.md,
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: colors.infoBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  docAvatarText: {
    ...typography.labelMd,
    color: colors.primary,
  },
  flexOne: { flex: 1, minWidth: 0, gap: 2 },
  docName: { ...typography.titleMd, color: colors.textPrimary },
  docSpec: { ...typography.bodySm, color: colors.textSecondary },
  metaStrip: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: radii.default,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
    gap: spacing.sm,
  },
  metaPill: {
    ...typography.bodySm,
    color: colors.textSecondary,
  },
  metaFee: {
    ...typography.labelMd,
    color: colors.primary,
  },
});
