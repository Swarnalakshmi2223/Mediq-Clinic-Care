import React, { useState } from 'react';
import {
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { Link, useRouter } from 'expo-router';
import { colors, radii, spacing, TOUCH_TARGET_MIN, typography } from '@/design-system/tokens';
import { Button } from '@/design-system/components/Button';
import { TextField } from '@/design-system/components/TextField';
import { getHomeRouteForRole, useAuth } from '@/features/auth/AuthContext';
import { apiRequest, ApiError, UserRole } from '@/lib/api';

const ROLES: Array<{
  key: UserRole;
  label: string;
  sampleEmail: string;
  icon: keyof typeof MaterialIcons.glyphMap;
}> = [
  { key: 'PATIENT', label: 'Patient', sampleEmail: 'ananya.sharma@mediq.demo', icon: 'person' },
  { key: 'DOCTOR', label: 'Doctor', sampleEmail: 'priya.nair@mediq.demo', icon: 'stethoscope' as keyof typeof MaterialIcons.glyphMap },
  { key: 'CLINIC_STAFF', label: 'Clinic Staff', sampleEmail: 'staff@mediq.demo', icon: 'support-agent' },
  { key: 'ADMIN', label: 'Admin', sampleEmail: 'admin@mediq.demo', icon: 'admin-panel-settings' },
];

const HIGHLIGHTS: Array<{
  icon: keyof typeof MaterialIcons.glyphMap;
  title: string;
  desc: string;
}> = [
  {
    icon: 'confirmation-number',
    title: 'Instant Queue Tokens',
    desc: 'Automatic token generation and live wait estimates synced across desks.',
  },
  {
    icon: 'schedule',
    title: 'Doctor Availability & Delay Alerts',
    desc: 'Break and emergency updates recalculate slots without losing confirmed spots.',
  },
  {
    icon: 'medication',
    title: 'Prescriptions & Reminders',
    desc: 'Finalized digital prescriptions generate structured daily dose schedules.',
  },
  {
    icon: 'biotech',
    title: 'Lab Tracking & Plain Summaries',
    desc: 'Upload, track, download, and explain lab reports in clear language.',
  },
];

export default function LoginScreen() {
  const { signIn, signInWithOtp } = useAuth();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const isWide = width >= 960;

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
        <View style={[styles.shell, isWide && styles.shellWide]}>
          {isWide ? (
            <View style={styles.heroPanel}>
              <View style={styles.heroTop}>
                <View style={styles.heroBadge}>
                  <MaterialIcons name="medical-services" size={18} color={colors.primary} />
                  <Text style={styles.heroBadgeText}>MediQ Clinic Platform</Text>
                </View>
                <Text style={styles.heroTitle}>
                  Calm, Transparent Care From Check-In to Follow-Up.
                </Text>
                <Text style={styles.heroSubtitle}>
                  One connected clinical workspace for patients, doctors, front-desk staff, and clinic administrators.
                </Text>
              </View>

              <View style={styles.highlightList}>
                {HIGHLIGHTS.map((item) => (
                  <View key={item.title} style={styles.highlightRow}>
                    <View style={styles.highlightIcon}>
                      <MaterialIcons name={item.icon} size={18} color="#FFFFFF" />
                    </View>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={styles.highlightTitle}>{item.title}</Text>
                      <Text style={styles.highlightDesc}>{item.desc}</Text>
                    </View>
                  </View>
                ))}
              </View>
            </View>
          ) : null}

          <View style={styles.card}>
            <View style={styles.brandBlock}>
              {!isWide ? (
                <View style={styles.brandIcon}>
                  <MaterialIcons name="medical-services" size={24} color={colors.onPrimary} />
                </View>
              ) : null}
              <Text style={styles.title}>Sign In to MediQ</Text>
              <Text style={styles.subtitle}>
                Choose your portal role and authenticate with password or OTP.
              </Text>
            </View>

            {/* 2x2 Balanced Role Selector */}
            <View style={styles.sectionGap}>
              <Text style={styles.sectionLabel}>Portal Role</Text>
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
                      style={[
                        styles.roleTab,
                        active && styles.roleTabActive,
                        Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null,
                      ]}
                      accessibilityRole="button"
                    >
                      <MaterialIcons
                        name={role.icon === ('stethoscope' as never) ? 'medical-services' : role.icon}
                        size={16}
                        color={active ? colors.onPrimary : colors.textSecondary}
                      />
                      <Text
                        numberOfLines={1}
                        style={[styles.roleTabText, active && styles.roleTabTextActive]}
                      >
                        {role.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {/* Password / OTP Segmented Switcher */}
            <View style={styles.methodGrid}>
              <Pressable
                onPress={() => setAuthMethod('password')}
                style={[
                  styles.methodTab,
                  authMethod === 'password' && styles.methodTabActive,
                  Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null,
                ]}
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
                style={[
                  styles.methodTab,
                  authMethod === 'otp' && styles.methodTabActive,
                  Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null,
                ]}
              >
                <Text
                  style={[
                    styles.methodText,
                    authMethod === 'otp' && styles.methodTextActive,
                  ]}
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
                leftIcon="mail-outline"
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
                    leftIcon="lock-outline"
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
                          size={20}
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
                      leftIcon="pin"
                      placeholder="123456"
                      keyboardType="number-pad"
                      maxLength={6}
                      value={otpCode}
                      onChangeText={setOtpCode}
                    />
                  </View>
                  <Button
                    label="Send OTP"
                    variant="secondary"
                    onPress={handleRequestOtp}
                  />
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
                style={({ pressed }) => [
                  styles.demoFillBtn,
                  pressed && { opacity: 0.8 },
                  Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null,
                ]}
              >
                <MaterialIcons name="auto-fix-high" size={16} color={colors.primary} />
                <Text style={styles.demoFillText}>
                  Fill Demo {selectedRoleMeta.label} Account ({selectedRoleMeta.sampleEmail})
                </Text>
              </Pressable>
            </View>

            <View style={styles.footerDivider}>
              <Text style={styles.footerText}>
                New patient at MediQ?{' '}
                <Link href="/(auth)/register" style={styles.linkText}>
                  Create a patient account
                </Link>
              </Text>
            </View>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.lg,
  },
  shell: {
    width: '100%',
    maxWidth: 460,
  },
  shellWide: {
    maxWidth: 1120,
    minHeight: 640,
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: '#DDE7F4',
    overflow: 'hidden',
    ...(Platform.OS === 'web'
      ? ({ boxShadow: '0 14px 40px -12px rgba(24, 67, 125, 0.18)' } as object)
      : { elevation: 4 }),
  },
  heroPanel: {
    flex: 1.05,
    backgroundColor: colors.primary,
    padding: spacing.xl + 8,
    justifyContent: 'space-between',
    gap: spacing.xl,
  },
  heroTop: {
    gap: spacing.md,
  },
  heroBadge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DBEAFE',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radii.full,
  },
  heroBadgeText: {
    ...typography.labelSm,
    color: colors.primary,
  },
  heroTitle: {
    ...typography.displayLgMobile,
    color: '#FFFFFF',
  },
  heroSubtitle: {
    ...typography.bodyMd,
    color: '#EAF2FF',
  },
  highlightList: {
    gap: spacing.md,
  },
  highlightRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm + 4,
  },
  highlightIcon: {
    width: 36,
    height: 36,
    borderRadius: radii.default,
    backgroundColor: 'rgba(255,255,255,0.16)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.28)',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  highlightTitle: {
    ...typography.labelMd,
    color: '#FFFFFF',
  },
  highlightDesc: {
    ...typography.bodySm,
    color: '#EAF2FF',
  },
  card: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: radii.xl,
    padding: spacing.xl,
    gap: spacing.md + 4,
  },
  brandBlock: {
    alignItems: 'center',
    gap: 6,
  },
  brandIcon: {
    width: 48,
    height: 48,
    borderRadius: radii.md,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  title: {
    ...typography.headlineLg,
    color: colors.textPrimary,
    textAlign: 'center',
  },
  subtitle: {
    ...typography.bodySm,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  sectionGap: {
    gap: 6,
  },
  sectionLabel: {
    ...typography.labelSm,
    color: colors.textSecondary,
  },
  roleGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  roleTab: {
    width: '48.8%',
    minHeight: 42,
    borderRadius: radii.default,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 8,
  },
  roleTabActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  roleTabText: {
    ...typography.labelMd,
    color: colors.textSecondary,
  },
  roleTabTextActive: {
    color: colors.onPrimary,
  },
  methodGrid: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceHover,
    borderRadius: radii.default,
    padding: 4,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 4,
  },
  methodTab: {
    flex: 1,
    minHeight: 40,
    borderRadius: radii.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  methodTabActive: {
    backgroundColor: colors.surfaceLowest,
    ...(Platform.OS === 'web'
      ? ({ boxShadow: '0 1px 2px rgba(15, 23, 42, 0.06)' } as object)
      : { elevation: 1 }),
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
    minWidth: 36,
    minHeight: 36,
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
    minWidth: 0,
  },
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
    borderWidth: 1,
    borderColor: colors.infoBorder,
    padding: 12,
    borderRadius: radii.default,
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
  demoFillBtn: {
    minHeight: TOUCH_TARGET_MIN - 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radii.default,
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: colors.infoBorder,
  },
  demoFillText: {
    ...typography.labelSm,
    color: colors.primary,
    flexShrink: 1,
  },
  footerDivider: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.md,
  },
  footerText: {
    ...typography.bodySm,
    color: colors.textSecondary,
    textAlign: 'center',
  },
});
