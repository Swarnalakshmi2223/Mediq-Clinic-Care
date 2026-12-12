import React, { useState } from 'react';
import { Platform, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { AppShell, NavItem } from '@/design-system/components/AppShell';
import { Card } from '@/design-system/components/Card';
import { Button } from '@/design-system/components/Button';
import { TextField } from '@/design-system/components/TextField';
import { StatusBadge } from '@/design-system/components/StatusBadge';
import { InfoBanner, PageHeader, SplitRow } from '@/design-system/components/Layout';
import { colors, radii, spacing, typography } from '@/design-system/tokens';
import { getHomeRouteForRole, useAuth } from '@/features/auth/AuthContext';
import { apiRequest, ApiError } from '@/lib/api';
import { PATIENT_NAV } from './patient/queue';

export default function ProfileSettingsScreen() {
  const { user, refreshUser } = useAuth();

  const [fullName, setFullName] = useState(user?.fullName ?? '');
  const [phone, setPhone] = useState(user?.phone ?? '');
  const [preferredLanguage, setPreferredLanguage] = useState<'en' | 'hi' | 'ta'>(
    user?.preferredLanguage ?? 'en'
  );
  const [textSizePreference, setTextSizePreference] = useState<'standard' | 'large'>(
    user?.textSizePreference ?? 'standard'
  );
  const [notifyQueueUpdates, setNotifyQueueUpdates] = useState(user?.notifyQueueUpdates ?? true);
  const [notifyMedReminders, setNotifyMedReminders] = useState(user?.notifyMedReminders ?? true);
  const [notifyLabReports, setNotifyLabReports] = useState(user?.notifyLabReports ?? true);
  const [aiExplanationConsent, setAiExplanationConsent] = useState(
    user?.aiExplanationConsent ?? false
  );
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  if (!user) return null;

  const homeRoute = getHomeRouteForRole(user.role);
  const navItems: NavItem[] =
    user.role === 'PATIENT'
      ? PATIENT_NAV
      : [
          { label: 'Console', href: homeRoute, icon: 'dashboard' },
          { label: 'Settings', href: '/(app)/profile', icon: 'settings' },
        ];

  const handleSave = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      await apiRequest('/users/me', {
        method: 'PATCH',
        body: JSON.stringify({
          fullName,
          phone: phone || undefined,
          preferredLanguage,
          textSizePreference,
          notifyQueueUpdates,
          notifyMedReminders,
          notifyLabReports,
          aiExplanationConsent,
        }),
      });
      await refreshUser();
      setFeedback({ type: 'ok', text: 'Profile and accessibility preferences saved.' });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Unable to save settings.',
      });
    } finally {
      setSaving(false);
    }
  };

  const portalLabels: Record<string, string> = {
    PATIENT: 'Patient Portal',
    DOCTOR: 'Doctor Portal',
    CLINIC_STAFF: 'Clinic Staff',
    ADMIN: 'Admin Console',
  };

  return (
    <AppShell
      portalLabel={portalLabels[user.role] ?? 'MediQ Portal'}
      userName={user.fullName}
      userMeta={user.patientProfile?.mrn ? `MRN: ${user.patientProfile.mrn}` : user.email}
      navItems={navItems}
      headerTitle="Profile & Settings"
    >
      <PageHeader
        title={user.fullName}
        subtitle={`${user.email} • Role: ${user.role.replace('_', ' ')}${
          user.patientProfile?.mrn ? ` • MRN: ${user.patientProfile.mrn}` : ''
        }`}
        badge={<StatusBadge label="Account Active" tone="success" icon="verified-user" />}
        actions={
          <Button
            label="Save Changes"
            icon="save"
            size="sm"
            loading={saving}
            onPress={handleSave}
          />
        }
      />

      {feedback ? (
        <InfoBanner
          tone={feedback.type === 'ok' ? 'success' : 'error'}
          message={feedback.text}
          onDismiss={() => setFeedback(null)}
        />
      ) : null}

      <SplitRow
        leftWeight={6}
        rightWeight={6}
        left={
          <Card fullHeight>
            <Text style={styles.sectionTitle}>Personal Details & Accessibility</Text>
            <TextField label="Full Name" value={fullName} onChangeText={setFullName} />
            <TextField label="Phone Number" value={phone} onChangeText={setPhone} />

            <View style={styles.optionGroup}>
              <Text style={styles.label}>Preferred Language</Text>
              <View style={styles.chipRow}>
                {(['en', 'hi', 'ta'] as const).map((lang) => (
                  <Pressable
                    key={lang}
                    onPress={() => setPreferredLanguage(lang)}
                    style={[
                      styles.chip,
                      preferredLanguage === lang && styles.chipActive,
                      Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null,
                    ]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        preferredLanguage === lang && styles.chipTextActive,
                      ]}
                    >
                      {lang === 'en' ? 'English' : lang === 'hi' ? 'Hindi' : 'Tamil'}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>

            <View style={styles.optionGroup}>
              <Text style={styles.label}>Display Text Size</Text>
              <View style={styles.chipRow}>
                {(['standard', 'large'] as const).map((sz) => (
                  <Pressable
                    key={sz}
                    onPress={() => setTextSizePreference(sz)}
                    style={[
                      styles.chip,
                      textSizePreference === sz && styles.chipActive,
                      Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null,
                    ]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        textSizePreference === sz && styles.chipTextActive,
                      ]}
                    >
                      {sz === 'standard' ? 'Standard (16px)' : 'Large Readability'}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
          </Card>
        }
        right={
          <Card fullHeight style={styles.justifyCard}>
            <View style={{ gap: spacing.md }}>
              <Text style={styles.sectionTitle}>Reminders, Alerts & AI Consent</Text>

              <View style={styles.switchRow}>
                <View style={styles.flexOne}>
                  <Text style={styles.switchTitle}>Live Queue & Delay Alerts</Text>
                  <Text style={styles.sub}>
                    Notify when queue turn nears or doctor schedule updates.
                  </Text>
                </View>
                <Switch value={notifyQueueUpdates} onValueChange={setNotifyQueueUpdates} />
              </View>

              <View style={styles.switchRow}>
                <View style={styles.flexOne}>
                  <Text style={styles.switchTitle}>Medicine Reminders</Text>
                  <Text style={styles.sub}>
                    Scheduled dose reminders from finalized prescriptions.
                  </Text>
                </View>
                <Switch value={notifyMedReminders} onValueChange={setNotifyMedReminders} />
              </View>

              <View style={styles.switchRow}>
                <View style={styles.flexOne}>
                  <Text style={styles.switchTitle}>Lab Report Ready Alerts</Text>
                  <Text style={styles.sub}>
                    Notify when Clinic Staff uploads a completed report.
                  </Text>
                </View>
                <Switch value={notifyLabReports} onValueChange={setNotifyLabReports} />
              </View>

              <View style={styles.switchRow}>
                <View style={styles.flexOne}>
                  <Text style={styles.switchTitle}>AI Plain-Language Lab Summary</Text>
                  <Text style={styles.sub}>
                    Optional informational summary only; never replaces medical advice.
                  </Text>
                </View>
                <Switch value={aiExplanationConsent} onValueChange={setAiExplanationConsent} />
              </View>
            </View>

            <Button label="Save Preferences" onPress={handleSave} loading={saving} icon="save" />
          </Card>
        }
      />
    </AppShell>
  );
}

const styles = StyleSheet.create({
  justifyCard: { justifyContent: 'space-between' },
  sectionTitle: { ...typography.headlineSm, color: colors.textPrimary },
  sub: { ...typography.bodySm, color: colors.textSecondary },
  label: { ...typography.labelMd, color: colors.textPrimary },
  optionGroup: { gap: spacing.sm },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: {
    minHeight: 38,
    paddingHorizontal: 14,
    borderRadius: radii.default,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    justifyContent: 'center',
  },
  chipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  chipText: { ...typography.labelSm, color: colors.textPrimary },
  chipTextActive: { color: colors.onPrimary },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    padding: 12,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
  },
  flexOne: { flex: 1, minWidth: 0, gap: 2 },
  switchTitle: { ...typography.labelMd, color: colors.textPrimary },
});
