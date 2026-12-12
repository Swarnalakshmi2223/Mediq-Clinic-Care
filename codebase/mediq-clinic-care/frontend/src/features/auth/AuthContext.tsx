import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import {
  apiRequest,
  clearStoredTokens,
  getStoredToken,
  MediQUser,
  setStoredTokens,
  UserRole,
} from '@/lib/api';

interface AuthContextValue {
  user: MediQUser | null;
  loading: boolean;
  signIn: (identifier: string, password: string, expectedRole?: UserRole) => Promise<MediQUser>;
  signInWithOtp: (
    identifier: string,
    code: string,
    expectedRole?: UserRole
  ) => Promise<MediQUser>;
  registerPatient: (input: {
    fullName: string;
    email: string;
    phone?: string;
    password: string;
  }) => Promise<MediQUser>;
  refreshUser: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<MediQUser | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshUser = useCallback(async () => {
    const token = await getStoredToken();
    if (!token) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const data = await apiRequest<{ user: MediQUser }>('/auth/me');
      setUser(data.user);
    } catch {
      await clearStoredTokens();
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshUser();
  }, [refreshUser]);

  const signIn = async (identifier: string, password: string, expectedRole?: UserRole) => {
    const res = await apiRequest<{
      user: MediQUser;
      accessToken: string;
      refreshToken: string;
    }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier, password, expectedRole }),
    });
    await setStoredTokens(res.accessToken, res.refreshToken);
    setUser(res.user);
    return res.user;
  };

  const signInWithOtp = async (
    identifier: string,
    code: string,
    expectedRole?: UserRole
  ) => {
    const res = await apiRequest<{
      user: MediQUser;
      accessToken: string;
      refreshToken: string;
    }>('/auth/otp/verify', {
      method: 'POST',
      body: JSON.stringify({ identifier, code, expectedRole }),
    });
    await setStoredTokens(res.accessToken, res.refreshToken);
    setUser(res.user);
    return res.user;
  };

  const registerPatient = async (input: {
    fullName: string;
    email: string;
    phone?: string;
    password: string;
  }) => {
    const res = await apiRequest<{
      user: MediQUser;
      accessToken: string;
      refreshToken: string;
    }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    await setStoredTokens(res.accessToken, res.refreshToken);
    setUser(res.user);
    return res.user;
  };

  const signOut = async () => {
    await clearStoredTokens();
    setUser(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        signIn,
        signInWithOtp,
        registerPatient,
        refreshUser,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}

export function getHomeRouteForRole(role: UserRole): string {
  switch (role) {
    case 'PATIENT':
      return '/(app)/patient';
    case 'DOCTOR':
      return '/(app)/doctor';
    case 'CLINIC_STAFF':
      return '/(app)/staff';
    case 'ADMIN':
      return '/(app)/admin';
  }
}
