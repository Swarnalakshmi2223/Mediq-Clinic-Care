import React, { useState } from 'react';
import { SafeAreaView, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Link, useRouter } from 'expo-router';
import { MaterialIcons } from '@expo/vector-icons';
import { colors, radii, spacing, typography } from '@/design-system/tokens';
import { Button } from '@/design-system/components/Button';
import { TextField } from '@/design-system/components/TextField';
import { getHomeRouteForRole, useAuth } from '@/features/auth/AuthContext';
import { ApiError } from '@/lib/api';

const registerSchema = z.object({
  fullName: z.string().min(2, 'Full name is required'),
  email: z.string().email('Enter a valid email address'),
  phone: z.string().optional(),
  password: z.string().min(8, 'Password must be at least 8 characters'),
});

type RegisterForm = z.infer<typeof registerSchema>;

export default function RegisterScreen() {
  const { registerPatient } = useAuth();
  const router = useRouter();
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RegisterForm>({
    resolver: zodResolver(registerSchema),
    defaultValues: { fullName: '', email: '', phone: '', password: '' },
  });

  const onSubmit = async (data: RegisterForm) => {
    setServerError(null);
    try {
      const user = await registerPatient({
        fullName: data.fullName,
        email: data.email,
        phone: data.phone || undefined,
        password: data.password,
      });
      router.replace(getHomeRouteForRole(user.role) as never);
    } catch (err) {
      setServerError(err instanceof ApiError ? err.message : 'Registration failed.');
    }
  };

  return (
    <SafeAreaView style={styles.root}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={styles.card}>
          <View style={styles.header}>
            <View style={styles.brandIcon}>
              <MaterialIcons name="person-add" size={24} color={colors.onPrimary} />
            </View>
            <Text style={styles.title}>Create MediQ Account</Text>
            <Text style={styles.subtitle}>
              Register as a patient to book appointments, track your live queue token, and view prescriptions.
            </Text>
          </View>

          {serverError ? (
            <View style={styles.errorBanner}>
              <Text style={styles.errorText}>{serverError}</Text>
            </View>
          ) : null}

          <View style={styles.form}>
            <Controller
              control={control}
              name="fullName"
              render={({ field: { onChange, value } }) => (
                <TextField
                  label="Full Name"
                  placeholder="Ananya Sharma"
                  value={value}
                  onChangeText={onChange}
                  error={errors.fullName?.message}
                />
              )}
            />
            <Controller
              control={control}
              name="email"
              render={({ field: { onChange, value } }) => (
                <TextField
                  label="Email Address"
                  placeholder="ananya.sharma@email.com"
                  autoCapitalize="none"
                  keyboardType="email-address"
                  value={value}
                  onChangeText={onChange}
                  error={errors.email?.message}
                />
              )}
            />
            <Controller
              control={control}
              name="phone"
              render={({ field: { onChange, value } }) => (
                <TextField
                  label="Phone Number (Optional)"
                  placeholder="+91 98765 43210"
                  keyboardType="phone-pad"
                  value={value}
                  onChangeText={onChange}
                  error={errors.phone?.message}
                />
              )}
            />
            <Controller
              control={control}
              name="password"
              render={({ field: { onChange, value } }) => (
                <TextField
                  label="Password"
                  placeholder="Minimum 8 characters"
                  secureTextEntry
                  value={value}
                  onChangeText={onChange}
                  error={errors.password?.message}
                />
              )}
            />

            <Button
              label="Create Patient Account"
              onPress={handleSubmit(onSubmit)}
              loading={isSubmitting}
              fullWidth
            />
          </View>

          <Text style={styles.footer}>
            Already registered?{' '}
            <Link href="/(auth)/login" style={styles.link}>
              Sign in to MediQ
            </Link>
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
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
  },
  title: { ...typography.headlineLg, color: colors.textPrimary, textAlign: 'center' },
  subtitle: { ...typography.bodyMd, color: colors.textSecondary, textAlign: 'center' },
  form: { gap: spacing.md },
  errorBanner: {
    backgroundColor: colors.errorContainer,
    padding: spacing.sm + 4,
    borderRadius: radii.md,
  },
  errorText: { ...typography.bodySm, color: colors.onErrorContainer },
  footer: { ...typography.bodySm, color: colors.textSecondary, textAlign: 'center' },
  link: { ...typography.labelMd, color: colors.primary },
});
