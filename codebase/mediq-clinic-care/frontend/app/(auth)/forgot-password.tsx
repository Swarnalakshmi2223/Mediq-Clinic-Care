import React, { useState } from 'react';
import { SafeAreaView, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Link } from 'expo-router';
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
          <Text style={styles.title}>Reset Your Password</Text>
          <Text style={styles.subtitle}>
            Enter your registered email or phone number to receive a 6-digit verification code.
          </Text>

          {error ? <Text style={styles.error}>{error}</Text> : null}
          {message ? <Text style={styles.info}>{message}</Text> : null}

          {step === 'request' ? (
            <View style={styles.gap}>
              <TextField
                label="Email or Phone Number"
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
                placeholder="123456"
                keyboardType="number-pad"
                maxLength={6}
                value={code}
                onChangeText={setCode}
              />
              <TextField
                label="New Password"
                placeholder="Minimum 8 characters"
                secureTextEntry
                value={newPassword}
                onChangeText={setNewPassword}
              />
              <Button label="Update Password" onPress={confirmReset} loading={busy} fullWidth />
            </View>
          ) : null}

          <Link href="/(auth)/login" style={styles.link}>
            Back to Sign In
          </Link>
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
    maxWidth: 440,
    backgroundColor: colors.surfaceLowest,
    borderRadius: radii.xl,
    padding: spacing.xl,
    borderWidth: 1,
    borderColor: colors.border,
    gap: spacing.md,
  },
  title: { ...typography.headlineMd, color: colors.textPrimary },
  subtitle: { ...typography.bodyMd, color: colors.textSecondary },
  gap: { gap: spacing.md },
  error: { ...typography.bodySm, color: colors.error },
  info: { ...typography.bodySm, color: colors.info },
  link: { ...typography.labelMd, color: colors.primary, textAlign: 'center' },
});
