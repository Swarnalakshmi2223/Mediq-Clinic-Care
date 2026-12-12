import React, { useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { AppShell, NavItem } from '@/design-system/components/AppShell';
import { Card } from '@/design-system/components/Card';
import { Button } from '@/design-system/components/Button';
import { TextField } from '@/design-system/components/TextField';
import { StatusBadge } from '@/design-system/components/StatusBadge';
import { SplitRow } from '@/design-system/components/Layout';
import { colors, radii, spacing, TOUCH_TARGET_MIN, typography } from '@/design-system/tokens';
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
          { label: 'Dashboard', href: homeRoute, icon: 'dashboard' },
          { label: 'Profile', href: '/(app)/profile', icon: 'person' },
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
      setFeedback({ type: 'ok', text: 'Profile and accessibility settings saved.' });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Unable to save settings.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppShell
      portalLabel={`${user.role.replace('_', ' ')} Portal`}
      userName={user.fullName}
      userMeta={user.patientProfile?.mrn ? `ID: ${user.patientProfile.mrn}` : user.email}
      navItems={navItems}
      headerTitle="Profile & Accessibility Settings"
    >
      <Card>
        <View style={styles.headerRow}>
          <View>
            <Text style={styles.heading}>{user.fullName}</Text>
            <Text style={styles.sub}>
              {user.email} • Role: {user.role.replace('_', ' ')}
              {user.patientProfile?.mrn ? ` • MRN: ${user.patientProfile.mrn}` : ''}
            </Text>
          </View>
          <StatusBadge label="Account Active" tone="success" icon="verified-user" />
        </View>

        {feedback ? (
          <View
            style={[
              styles.banner,
              {
                backgroundColor:
                  feedback.type === 'ok' ? colors.successContainer : colors.errorContainer,
              },
            ]}
          >
            <Text
              style={{
                ...typography.bodySm,
                color:
                  feedback.type === 'ok' ? colors.onSuccessContainer : colors.onErrorContainer,
              }}
            >
              {feedback.text}
            </Text>
          </View>
        ) : null}
      </Card>

      <SplitRow
        leftWeight={6}
        rightWeight={6}
        left={
          <Card>
            <Text style={styles.sectionTitle}>Personal Details & Display</Text>
            <TextField label="Full Name" value={fullName} onChangeText={setFullName} />
            <TextField label="Phone Number" value={phone} onChangeText={setPhone} />

            <View style={styles.optionGroup}>
              <Text style={styles.label}>Preferred Language</Text>
              <View style={styles.chipRow}>
                {(['en', 'hi', 'ta'] as const).map((lang) => (
                  <Pressable
                    key={lang}
                    onPress={() => setPreferredLanguage(lang)}
                    style={[styles.chip, preferredLanguage === lang && styles.chipActive]}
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
              <Text style={styles.label}>Text Size</Text>
              <View style={styles.chipRow}>
                {(['standard', 'large'] as const).map((sz) => (
                  <Pressable
                    key={sz}
                    onPress={() => setTextSizePreference(sz)}
                    style={[styles.chip, textSizePreference === sz && styles.chipActive]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        textSizePreference === sz && styles.chipTextActive,
                      ]}
                    >
                      {sz === 'standard' ? 'Standard (16px)' : 'Elderly-Friendly Large'}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
          </Card>
        }
        right={
          <Card>
            <Text style={styles.sectionTitle}>Reminders, Alerts & AI Consent</Text>

            <View style={styles.switchRow}>
              <View style={styles.flexOne}>
                <Text style={styles.switchTitle}>Live Queue & Delay Notifications</Text>
                <Text style={styles.sub}>
                  Notify when your queue turn is near or doctor schedule changes.
                </Text>
              </View>
              <Switch value={notifyQueueUpdates} onValueChange={setNotifyQueueUpdates} />
            </View>

            <View style={styles.switchRow}>
              <View style={styles.flexOne}>
                <Text style={styles.switchTitle}>Medicine Reminders</Text>
                <Text style={styles.sub}>Scheduled dose reminders from active prescriptions.</Text>
              </View>
              <Switch value={notifyMedReminders} onValueChange={setNotifyMedReminders} />
            </View>

            <View style={styles.switchRow}>
              <View style={styles.flexOne}>
                <Text style={styles.switchTitle}>Lab Report Ready Alerts</Text>
                <Text style={styles.sub}>
                  Notify when Clinic Staff uploads a completed lab report.
                </Text>
              </View>
              <Switch value={notifyLabReports} onValueChange={setNotifyLabReports} />
            </View>

            <View style={styles.switchRow}>
              <View style={styles.flexOne}>
                <Text style={styles.switchTitle}>AI Plain-Language Lab Summary Consent</Text>
                <Text style={styles.sub}>
                  Optional informational summary only; never replaces medical advice or diagnosis.
                </Text>
              </View>
              <Switch value={aiExplanationConsent} onValueChange={setAiExplanationConsent} />
            </View>

            <Button label="Save Preferences" onPress={handleSave} loading={saving} icon="save" />
          </Card>
        }
      />
    </AppShell>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  heading: { ...typography.headlineMd, color: colors.textPrimary },
  sectionTitle: { ...typography.headlineSm, color: colors.textPrimary },
  sub: { ...typography.bodySm, color: colors.textSecondary },
  label: { ...typography.labelMd, color: colors.textPrimary },
  banner: { padding: spacing.sm + 4, borderRadius: radii.md },
  optionGroup: { gap: spacing.sm },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceLow,
    borderWidth: 1,
    borderColor: colors.border,
    justifyContent: 'center',
  },
  chipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  chipText: { ...typography.labelMd, color: colors.textPrimary },
  chipTextActive: { color: colors.onPrimary },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    paddingVertical: spacing.xs,
  },
  switchTitle: { ...typography.labelLg, color: colors.textPrimary },
  flexOne: { flex: 1 },
});
