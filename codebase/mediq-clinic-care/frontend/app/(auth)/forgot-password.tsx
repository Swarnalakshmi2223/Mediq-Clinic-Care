import React, { useState } from 'react';
import { Platform, SafeAreaView, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Link } from 'expo-router';
import { MaterialIcons } from '@expo/vector-icons';
import { colors, radii, spacing, typography } from '@/design-system/tokens';
import { Button } from '@/design-system/components/Button';
import { TextField } from '@/design-system/components/TextField';
import { apiRequest, ApiError } from '@/lib/api';

export default function ForgotPasswordScreen() {
  const [identifier, setIdentifier] = useState('');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [step, setStep] = useState<'request' | 'reset' | 'done'>('request');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const requestReset = async () => {
    setError(null);
    setBusy(true);
    try {
      const res = await apiRequest<{ message: string; devVerificationCode?: string }>(
        '/auth/forgot-password',
        { method: 'POST', body: JSON.stringify({ identifier }) }
      );
      setMessage(
        res.devVerificationCode
          ? `${res.message} (Dev Reset Code: ${res.devVerificationCode})`
          : res.message
      );
      setStep('reset');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to send reset code.');
    } finally {
      setBusy(false);
    }
  };

  const confirmReset = async () => {
    setError(null);
    setBusy(true);
    try {
      const res = await apiRequest<{ message: string }>('/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ identifier, code, newPassword }),
      });
      setMessage(res.message);
      setStep('done');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to reset password.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={styles.root}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.card}>
          <View style={styles.header}>
            <View style={styles.brandIcon}>
              <MaterialIcons name="lock-reset" size={24} color={colors.onPrimary} />
            </View>
            <Text style={styles.title}>Reset Your Password</Text>
            <Text style={styles.subtitle}>
              Enter your registered email or phone number to receive a 6-digit verification code.
            </Text>
          </View>

          {error ? (
            <View style={styles.errorBanner}>
              <MaterialIcons name="error-outline" size={18} color={colors.onErrorContainer} />
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}

          {message ? (
            <View style={styles.infoBanner}>
              <MaterialIcons name="info-outline" size={18} color={colors.onInfoContainer} />
              <Text style={styles.infoText}>{message}</Text>
            </View>
          ) : null}

          {step === 'request' ? (
            <View style={styles.gap}>
              <TextField
                label="Email or Phone Number"
                leftIcon="mail-outline"
                placeholder="ananya.sharma@mediq.demo"
                autoCapitalize="none"
                value={identifier}
                onChangeText={setIdentifier}
              />
              <Button label="Send Reset Code" onPress={requestReset} loading={busy} fullWidth />
            </View>
          ) : null}

          {step === 'reset' ? (
            <View style={styles.gap}>
              <TextField
                label="6-Digit Verification Code"
                leftIcon="pin"
                placeholder="123456"
                keyboardType="number-pad"
                maxLength={6}
                value={code}
                onChangeText={setCode}
              />
              <TextField
                label="New Password"
                leftIcon="lock-outline"
                placeholder="Minimum 8 characters"
                secureTextEntry
                value={newPassword}
                onChangeText={setNewPassword}
              />
              <Button label="Update Password" onPress={confirmReset} loading={busy} fullWidth />
            </View>
          ) : null}

          <View style={styles.footerDivider}>
            <Link href="/(auth)/login" style={styles.link}>
              Back to Sign In
            </Link>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  scroll: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', padding: spacing.lg },
  card: {
    width: '100%',
    maxWidth: 460,
    backgroundColor: colors.surfaceLowest,
    borderRadius: radii.xl,
    padding: spacing.xl,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    ...(Platform.OS === 'web'
      ? ({ boxShadow: '0 12px 36px -8px rgba(15, 23, 42, 0.08)' } as object)
      : { elevation: 4 }),
    gap: spacing.lg,
  },
  header: { alignItems: 'center', gap: spacing.xs },
  brandIcon: {
    width: 48,
    height: 48,
    borderRadius: radii.md,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  title: { ...typography.headlineMd, color: colors.textPrimary, textAlign: 'center' },
  subtitle: { ...typography.bodySm, color: colors.textSecondary, textAlign: 'center' },
  gap: { gap: spacing.md },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.errorContainer,
    borderWidth: 1,
    borderColor: colors.errorBorder,
    padding: 12,
    borderRadius: radii.default,
  },
  errorText: { ...typography.bodySm, color: colors.onErrorContainer, flex: 1 },
  infoBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.infoContainer,
    borderWidth: 1,
    borderColor: colors.infoBorder,
    padding: 12,
    borderRadius: radii.default,
  },
  infoText: { ...typography.bodySm, color: colors.onInfoContainer, flex: 1 },
  footerDivider: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.md,
    alignItems: 'center',
  },
  link: { ...typography.labelMd, color: colors.primary, textAlign: 'center' },
});
