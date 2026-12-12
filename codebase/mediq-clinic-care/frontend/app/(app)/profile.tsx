import React, { useState } from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';
import { AppShell, NavItem } from '@/design-system/components/AppShell';
import { Card } from '@/design-system/components/Card';
import { Button } from '@/design-system/components/Button';
import { TextField } from '@/design-system/components/TextField';
import { StatusBadge } from '@/design-system/components/StatusBadge';
import { InfoBanner, PageHeader, SplitRow } from '@/design-system/components/Layout';
import { colors, radii, spacing, typography } from '@/design-system/tokens';
import { useAuth } from '@/features/auth/AuthContext';
import { apiRequest, ApiError } from '@/lib/api';
import {
  ADMIN_NAV_ITEMS,
  DOCTOR_NAV_ITEMS,
  PATIENT_NAV_ITEMS,
  STAFF_NAV_ITEMS,
} from '@/features/navigation/roleNav';

export default function ProfileSettingsScreen() {
  const { user, refreshUser } = useAuth();

  const [fullName, setFullName] = useState(user?.fullName ?? '');
  const [phone, setPhone] = useState(user?.phone ?? '');
  const [notifyQueueUpdates, setNotifyQueueUpdates] = useState(user?.notifyQueueUpdates ?? true);
  const [notifyMedReminders, setNotifyMedReminders] = useState(user?.notifyMedReminders ?? true);
  const [notifyLabReports, setNotifyLabReports] = useState(user?.notifyLabReports ?? true);
  const [aiExplanationConsent, setAiExplanationConsent] = useState(
    user?.aiExplanationConsent ?? false
  );
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordFeedback, setPasswordFeedback] = useState<
    { type: 'ok' | 'err'; text: string } | null
  >(null);

  if (!user) return null;

  const isAdmin = user.role === 'ADMIN';
  const displayName = isAdmin ? 'Admin' : user.fullName;

  const navItems: NavItem[] =
    user.role === 'PATIENT'
      ? PATIENT_NAV_ITEMS
      : user.role === 'DOCTOR'
        ? DOCTOR_NAV_ITEMS
        : user.role === 'CLINIC_STAFF'
          ? STAFF_NAV_ITEMS
          : ADMIN_NAV_ITEMS;

  const handleSave = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      await apiRequest('/users/me', {
        method: 'PATCH',
        body: JSON.stringify({
          fullName,
          phone: phone || undefined,
          notifyQueueUpdates,
          notifyMedReminders,
          notifyLabReports,
          aiExplanationConsent,
        }),
      });
      await refreshUser();
      setFeedback({ type: 'ok', text: 'Profile and notification preferences saved.' });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Unable to save settings.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleChangePassword = async () => {
    setPasswordFeedback(null);
    if (!currentPassword || !newPassword || !confirmPassword) {
      setPasswordFeedback({ type: 'err', text: 'Complete all password fields before saving.' });
      return;
    }
    if (newPassword.length < 8) {
      setPasswordFeedback({ type: 'err', text: 'Your new password must be at least 8 characters.' });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordFeedback({ type: 'err', text: 'New password and confirmation do not match.' });
      return;
    }

    setPasswordSaving(true);
    try {
      await apiRequest('/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordFeedback({ type: 'ok', text: 'Your password was changed successfully.' });
    } catch (err) {
      setPasswordFeedback({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Unable to change your password.',
      });
    } finally {
      setPasswordSaving(false);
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
      userName={displayName}
      userMeta={isAdmin ? 'Administrator' : user.patientProfile?.mrn ? `MRN: ${user.patientProfile.mrn}` : user.email}
      navItems={navItems}
      headerTitle="Profile & Settings"
    >
      <PageHeader
        title={displayName}
        subtitle={`${user.email} • Role: ${user.role.replace('_', ' ')}${
          user.patientProfile?.mrn ? ` • MRN: ${user.patientProfile.mrn}` : ''
        }`}
        badge={<StatusBadge label="Account Active" tone="success" icon="verified-user" />}
        actions={!isAdmin ? (
          <Button
            label="Save Changes"
            icon="save"
            size="sm"
            loading={saving}
            onPress={handleSave}
          />
        ) : undefined}
      />

      {feedback ? (
        <InfoBanner
          tone={feedback.type === 'ok' ? 'success' : 'error'}
          message={feedback.text}
          onDismiss={() => setFeedback(null)}
        />
      ) : null}

      {isAdmin ? (
        <Card>
          <View style={styles.adminHeader}>
            <View style={styles.flexOne}>
              <Text style={styles.sectionTitle}>Admin Account</Text>
              <Text style={styles.sub}>
                This account manages clinic operations, users, governance, and system health.
              </Text>
            </View>
            <StatusBadge label="Managed by policy" tone="neutral" icon="lock" />
          </View>
          <View style={styles.adminDetails}>
            <View style={styles.adminDetailRow}>
              <Text style={styles.adminDetailLabel}>Account name</Text>
              <Text style={styles.adminDetailValue}>Admin</Text>
            </View>
            <View style={styles.adminDetailRow}>
              <Text style={styles.adminDetailLabel}>Email</Text>
              <Text style={styles.adminDetailValue}>{user.email}</Text>
            </View>
            <View style={styles.adminDetailRow}>
              <Text style={styles.adminDetailLabel}>Access</Text>
              <Text style={styles.adminDetailValue}>Full clinic administration</Text>
            </View>
          </View>
          <InfoBanner
            tone="info"
            message="Admin profile details and password changes are managed by system policy and are not editable here."
          />
        </Card>
      ) : (
        <>
      <SplitRow
        leftWeight={6}
        rightWeight={6}
        left={
          <Card fullHeight>
            <Text style={styles.sectionTitle}>Personal Details</Text>
            <TextField label="Full Name" value={fullName} onChangeText={setFullName} />
            <TextField label="Phone Number" value={phone} onChangeText={setPhone} />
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

      <Card>
        <View style={styles.passwordHeader}>
          <View style={styles.flexOne}>
            <Text style={styles.sectionTitle}>Change Password</Text>
            <Text style={styles.sub}>
              Use a unique password with at least 8 characters to protect your MediQ account.
            </Text>
          </View>
          <StatusBadge label="Secure" tone="teal" icon="lock" />
        </View>

        {passwordFeedback ? (
          <InfoBanner
            tone={passwordFeedback.type === 'ok' ? 'success' : 'error'}
            message={passwordFeedback.text}
            onDismiss={() => setPasswordFeedback(null)}
          />
        ) : null}

        <View style={styles.passwordFields}>
          <TextField
            label="Current Password"
            leftIcon="lock-outline"
            secureTextEntry
            value={currentPassword}
            onChangeText={setCurrentPassword}
          />
          <TextField
            label="New Password"
            leftIcon="lock-reset"
            secureTextEntry
            value={newPassword}
            onChangeText={setNewPassword}
          />
          <TextField
            label="Confirm New Password"
            leftIcon="verified-user"
            secureTextEntry
            value={confirmPassword}
            onChangeText={setConfirmPassword}
          />
        </View>

        <View style={styles.passwordAction}>
          <Button
            label="Update Password"
            icon="lock-reset"
            loading={passwordSaving}
            onPress={handleChangePassword}
          />
        </View>
      </Card>
        </>
      )}
    </AppShell>
  );
}

const styles = StyleSheet.create({
  justifyCard: { justifyContent: 'space-between' },
  sectionTitle: { ...typography.headlineSm, color: colors.textPrimary },
  sub: { ...typography.bodySm, color: colors.textSecondary },
  passwordHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  passwordFields: { gap: spacing.md },
  passwordAction: { flexDirection: 'row', justifyContent: 'flex-start' },
  adminHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  adminDetails: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    overflow: 'hidden',
  },
  adminDetailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.md,
    padding: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  adminDetailLabel: { ...typography.labelMd, color: colors.textSecondary },
  adminDetailValue: { ...typography.labelMd, color: colors.textPrimary, textAlign: 'right' },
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
