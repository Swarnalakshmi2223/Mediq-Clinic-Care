import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AppShell } from '@/design-system/components/AppShell';
import { Card } from '@/design-system/components/Card';
import { Button } from '@/design-system/components/Button';
import { TextField } from '@/design-system/components/TextField';
import { StatusBadge } from '@/design-system/components/StatusBadge';
import { EmptyState, ErrorState, LoadingState } from '@/design-system/components/StateViews';
import { colors, radii, spacing, TOUCH_TARGET_MIN, typography } from '@/design-system/tokens';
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
  const { width } = useWindowDimensions();
  const isDesktop = width >= 900;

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
        return <StatusBadge label="In Consultation" tone="info" icon="schedule" />;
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
      userMeta={user.patientProfile?.mrn ? `ID: ${user.patientProfile.mrn}` : undefined}
      navItems={PATIENT_NAV}
      headerTitle="Find a Doctor"
      headerAction={
        <Button
          label="My Appointments"
          variant="secondary"
          icon="calendar-month"
          onPress={() => router.push('/(app)/patient/appointments' as never)}
        />
      }
    >
      <Card>
        <TextField
          label="Search by Doctor Name or Specialty"
          placeholder="Dr. Priya Nair, Cardiology, Internal Medicine..."
          value={query}
          onChangeText={setQuery}
        />

        <View style={styles.chipRow}>
          <Pressable
            onPress={() => setSelectedDept('')}
            style={[styles.chip, !selectedDept && styles.chipActive]}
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
                style={[styles.chip, active && styles.chipActive]}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {dept.name}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </Card>

      {loading ? <LoadingState message="Loading available doctors..." /> : null}
      {error ? <ErrorState description={error} onRetry={loadData} /> : null}

      {!loading && !error && doctors.length === 0 ? (
        <EmptyState
          icon="person-search"
          title="No matching doctors"
          description="Try clearing your search or selecting another department."
          actionLabel="Show All Doctors"
          onAction={() => {
            setQuery('');
            setSelectedDept('');
          }}
        />
      ) : null}

      {!loading && !error ? (
        <View style={[styles.grid, isDesktop && styles.gridDesktop]}>
          {doctors.map((doc) => (
            <View key={doc.id} style={isDesktop ? styles.gridCell : undefined}>
              <Card>
                <View style={styles.docHeader}>
                  <View style={styles.flexOne}>
                    <Text style={styles.docName}>{doc.user.fullName}</Text>
                    <Text style={styles.docSpec}>
                      {doc.specialty} {doc.qualification ? `• ${doc.qualification}` : ''}
                    </Text>
                    <Text style={styles.docMeta}>
                      {doc.roomNumber} • {doc.slotDurationMinutes} min slot • ₹{doc.consultationFee}
                    </Text>
                  </View>
                  {badgeForStatus(doc.availabilityStatus)}
                </View>

                <Button
                  label="View Slots & Book Appointment"
                  icon="calendar-month"
                  onPress={() => router.push(`/(app)/patient/book/${doc.id}` as never)}
                />
              </Card>
            </View>
          ))}
        </View>
      ) : null}
    </AppShell>
  );
}

const styles = StyleSheet.create({
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: spacing.md,
    borderRadius: radii.full,
    backgroundColor: colors.surfaceLow,
    borderWidth: 1,
    borderColor: colors.border,
    justifyContent: 'center',
  },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { ...typography.labelMd, color: colors.textPrimary },
  chipTextActive: { color: colors.onPrimary },
  grid: { gap: spacing.md },
  gridDesktop: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.lg,
  },
  gridCell: {
    width: '48.5%',
  },
  docHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  flexOne: { flex: 1, gap: 2 },
  docName: { ...typography.headlineSm, color: colors.textPrimary },
  docSpec: { ...typography.bodyMd, color: colors.textSecondary },
  docMeta: { ...typography.bodySm, color: colors.primary },
});
