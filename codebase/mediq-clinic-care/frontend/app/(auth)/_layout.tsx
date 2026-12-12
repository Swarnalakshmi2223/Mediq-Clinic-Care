import React, { useEffect } from 'react';
import { Stack, useRouter } from 'expo-router';
import { getHomeRouteForRole, useAuth } from '@/features/auth/AuthContext';

export default function AuthGroupLayout() {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && user) {
      router.replace(getHomeRouteForRole(user.role) as never);
    }
  }, [loading, user, router]);

  return <Stack screenOptions={{ headerShown: false }} />;
}
