import React, { useState } from 'react';
import {
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { Link, useRouter } from 'expo-router';
import { colors, radii, spacing, TOUCH_TARGET_MIN, typography } from '@/design-system/tokens';
import { Button } from '@/design-system/components/Button';
import { TextField } from '@/design-system/components/TextField';
import { getHomeRouteForRole, useAuth } from '@/features/auth/AuthContext';
import { apiRequest, ApiError, UserRole } from '@/lib/api';

const ROLES: Array<{ key: UserRole; label: string; sampleEmail: string }> = [
  { key: 'PATIENT', label: 'Patient', sampleEmail: 'ananya.sharma@mediq.demo' },
  { key: 'DOCTOR', label: 'Doctor', sampleEmail: 'priya.nair@mediq.demo' },
  { key: 'CLINIC_STAFF', label: 'Clinic Staff', sampleEmail: 'staff@mediq.demo' },
  { key: 'ADMIN', label: 'Admin', sampleEmail: 'admin@mediq.demo' },
];

export default function LoginScreen() {
  const { signIn, signInWithOtp } = useAuth();
  const router = useRouter();

  const [selectedRole, setSelectedRole] = useState<UserRole>('PATIENT');
  const [authMethod, setAuthMethod] = useState<'password' | 'otp'>('password');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [otpNotice, setOtpNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const selectedRoleMeta = ROLES.find((r) => r.key === selectedRole)!;

  const handleRequestOtp = async () => {
    setErrorMsg(null);
    setOtpNotice(null);
    if (!identifier.trim()) {
      setErrorMsg('Please enter your email or phone number first.');
      return;
    }
    try {
      const res = await apiRequest<{ message: string; devVerificationCode?: string }>(
        '/auth/otp/request',
        {
          method: 'POST',
          body: JSON.stringify({ identifier }),
        }
      );
      setOtpNotice(
        res.devVerificationCode
          ? `${res.message} (Dev OTP: ${res.devVerificationCode})`
          : res.message
      );
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Could not send verification code.');
    }
  };

  const handleSubmit = async () => {
    setErrorMsg(null);
    if (!identifier.trim()) {
      setErrorMsg('Please enter your email or phone number.');
      return;
    }

    setSubmitting(true);
    try {
      const user =
        authMethod === 'password'
          ? await signIn(identifier, password, selectedRole)
          : await signInWithOtp(identifier, otpCode, selectedRole);

      router.replace(getHomeRouteForRole(user.role) as never);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Unable to sign in.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.root}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={styles.card}>
          {/* Brand Header (matches role_based_login_desktop) */}
          <View style={styles.brandBlock}>
            <View style={styles.brandIcon}>
              <MaterialIcons name="medical-services" size={26} color={colors.onPrimary} />
            </View>
            <Text style={styles.title}>Welcome to MediQ</Text>
            <Text style={styles.subtitle}>Smart Clinic Queue, Prescriptions & Lab Portal</Text>
          </View>

          {/* 4-Role Switcher */}
          <View style={styles.sectionGap}>
            <Text style={styles.sectionLabel}>Select Your Role</Text>
            <View style={styles.roleGrid}>
              {ROLES.map((role) => {
                const active = role.key === selectedRole;
                return (
                  <Pressable
                    key={role.key}
                    onPress={() => {
                      setSelectedRole(role.key);
                      setErrorMsg(null);
                    }}
                    style={[styles.roleTab, active && styles.roleTabActive]}
                    accessibilityRole="button"
                  >
                    <Text style={[styles.roleTabText, active && styles.roleTabTextActive]}>
                      {role.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {/* Password / Phone OTP Toggle */}
          <View style={styles.methodGrid}>
            <Pressable
              onPress={() => setAuthMethod('password')}
              style={[styles.methodTab, authMethod === 'password' && styles.methodTabActive]}
            >
              <Text
                style={[
                  styles.methodText,
                  authMethod === 'password' && styles.methodTextActive,
                ]}
              >
                Password
              </Text>
            </Pressable>
            <Pressable
              onPress={() => setAuthMethod('otp')}
              style={[styles.methodTab, authMethod === 'otp' && styles.methodTabActive]}
            >
              <Text
                style={[styles.methodText, authMethod === 'otp' && styles.methodTextActive]}
              >
                Phone / Email OTP
              </Text>
            </Pressable>
          </View>

          {errorMsg ? (
            <View style={styles.errorBanner}>
              <MaterialIcons name="error-outline" size={18} color={colors.onErrorContainer} />
              <Text style={styles.errorBannerText}>{errorMsg}</Text>
            </View>
          ) : null}

          {otpNotice ? (
            <View style={styles.infoBanner}>
              <MaterialIcons name="info-outline" size={18} color={colors.onInfoContainer} />
              <Text style={styles.infoBannerText}>{otpNotice}</Text>
            </View>
          ) : null}

          <View style={styles.formGap}>
            <TextField
              label="Email or Phone Number"
              placeholder={selectedRoleMeta.sampleEmail}
              autoCapitalize="none"
              keyboardType="email-address"
              value={identifier}
              onChangeText={setIdentifier}
            />

            {authMethod === 'password' ? (
              <View style={styles.sectionGap}>
                <TextField
                  label="Password"
                  placeholder="Enter your password"
                  secureTextEntry={!showPassword}
                  value={password}
                  onChangeText={setPassword}
                  rightElement={
                    <Pressable
                      onPress={() => setShowPassword((prev) => !prev)}
                      accessibilityLabel="Toggle password visibility"
                      style={styles.iconBtn}
                    >
                      <MaterialIcons
                        name={showPassword ? 'visibility-off' : 'visibility'}
                        size={22}
                        color={colors.textSecondary}
                      />
                    </Pressable>
                  }
                />
                <View style={styles.forgotRow}>
                  <Link href="/(auth)/forgot-password" asChild>
                    <Pressable>
                      <Text style={styles.linkText}>Forgot password?</Text>
                    </Pressable>
                  </Link>
                </View>
              </View>
            ) : (
              <View style={styles.otpRow}>
                <View style={styles.flexOne}>
                  <TextField
                    label="6-Digit One-Time Code"
                    placeholder="123456"
                    keyboardType="number-pad"
                    maxLength={6}
                    value={otpCode}
                    onChangeText={setOtpCode}
                  />
                </View>
                <View style={styles.sendOtpBtnWrap}>
                  <Button label="Send OTP" variant="secondary" onPress={handleRequestOtp} />
                </View>
              </View>
            )}

            <Button
              label={`Sign In as ${selectedRoleMeta.label}`}
              onPress={handleSubmit}
              loading={submitting}
              fullWidth
            />

            <Pressable
              onPress={() => {
                setIdentifier(selectedRoleMeta.sampleEmail);
                setPassword('MediQDemo!2026');
                setAuthMethod('password');
                setErrorMsg(null);
              }}
              style={styles.demoFillBtn}
            >
              <Text style={styles.demoFillText}>
                Use Demo {selectedRoleMeta.label} Credentials
              </Text>
            </Pressable>
          </View>

          <Text style={styles.footerText}>
            New patient at MediQ?{' '}
            <Link href="/(auth)/register" style={styles.linkText}>
              Create an account
            </Link>
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.surface,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.lg,
  },
  card: {
    width: '100%',
    maxWidth: 460,
    backgroundColor: colors.surfaceLowest,
    borderRadius: radii.xl,
    padding: spacing.xl,
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: '#001945',
    shadowOpacity: 0.08,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 8 },
    gap: spacing.lg,
  },
  brandBlock: {
    alignItems: 'center',
    gap: spacing.xs,
  },
  brandIcon: {
    width: 48,
    height: 48,
    borderRadius: radii.md,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xs,
  },
  title: {
    ...typography.headlineLg,
    color: colors.textPrimary,
    textAlign: 'center',
  },
  subtitle: {
    ...typography.bodyMd,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  sectionGap: {
    gap: 6,
  },
  sectionLabel: {
    ...typography.labelMd,
    color: colors.textSecondary,
  },
  roleGrid: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceLow,
    borderRadius: radii.md,
    padding: 4,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 4,
  },
  roleTab: {
    flex: 1,
    minHeight: 40,
    borderRadius: radii.sm,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  roleTabActive: {
    backgroundColor: colors.primary,
  },
  roleTabText: {
    ...typography.labelSm,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  roleTabTextActive: {
    color: colors.onPrimary,
  },
  methodGrid: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceLow,
    borderRadius: radii.md,
    padding: 4,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 6,
  },
  methodTab: {
    flex: 1,
    minHeight: TOUCH_TARGET_MIN,
    borderRadius: radii.default,
    alignItems: 'center',
    justifyContent: 'center',
  },
  methodTabActive: {
    backgroundColor: colors.surfaceLowest,
  },
  methodText: {
    ...typography.labelMd,
    color: colors.textSecondary,
  },
  methodTextActive: {
    color: colors.primary,
  },
  formGap: {
    gap: spacing.md,
  },
  iconBtn: {
    minWidth: 40,
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  forgotRow: {
    alignItems: 'flex-end',
  },
  otpRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing.sm,
  },
  flexOne: {
    flex: 1,
  },
  sendOtpBtnWrap: {
    paddingBottom: 2,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.errorContainer,
    padding: spacing.sm + 4,
    borderRadius: radii.md,
  },
  errorBannerText: {
    ...typography.bodySm,
    color: colors.onErrorContainer,
    flex: 1,
  },
  infoBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.infoContainer,
    padding: spacing.sm + 4,
    borderRadius: radii.md,
  },
  infoBannerText: {
    ...typography.bodySm,
    color: colors.onInfoContainer,
    flex: 1,
  },
  linkText: {
    ...typography.labelMd,
    color: colors.primary,
  },
  footerText: {
    ...typography.bodySm,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  demoFillBtn: {
    alignSelf: 'center',
    paddingVertical: 6,
    paddingHorizontal: spacing.sm,
  },
  demoFillText: {
    ...typography.labelSm,
    color: colors.textSecondary,
    textDecorationLine: 'underline',
  },
});
