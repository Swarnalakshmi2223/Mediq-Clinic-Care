import React, { useEffect } from 'react';
import { View, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { getHomeRouteForRole, useAuth } from '@/features/auth/AuthContext';
import { LoadingState } from '@/design-system/components/StateViews';
import { colors, spacing } from '@/design-system/tokens';

export default function IndexScreen() {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (loading) return;
    if (user) {
      router.replace(getHomeRouteForRole(user.role) as never);
    } else {
      router.replace('/(auth)/login' as never);
    }
  }, [loading, user, router]);

  return (
    <View style={styles.container}>
      <LoadingState message="Opening MediQ Clinic Portal..." />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.surface,
    justifyContent: 'center',
    padding: spacing.lg,
  },
});
