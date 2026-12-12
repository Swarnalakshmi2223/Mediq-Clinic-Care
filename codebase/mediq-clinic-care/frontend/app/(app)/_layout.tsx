import React, { useEffect } from 'react';
import { Stack, useRouter } from 'expo-router';
import { View, StyleSheet } from 'react-native';
import { useAuth } from '@/features/auth/AuthContext';
import { LoadingState } from '@/design-system/components/StateViews';
import { colors, spacing } from '@/design-system/tokens';

export default function AppGroupLayout() {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !user) {
      router.replace('/(auth)/login' as never);
    }
  }, [loading, user, router]);

  if (loading || !user) {
    return (
      <View style={styles.center}>
        <LoadingState message="Verifying your MediQ session..." />
      </View>
    );
  }

  return <Stack screenOptions={{ headerShown: false }} />;
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    justifyContent: 'center',
    padding: spacing.lg,
    backgroundColor: colors.surface,
  },
});
