import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

export type UserRole = 'PATIENT' | 'DOCTOR' | 'CLINIC_STAFF' | 'ADMIN';

export interface MediQUser {
  id: string;
  email: string;
  phone?: string | null;
  fullName: string;
  role: UserRole;
  isActive: boolean;
  preferredLanguage: 'en' | 'hi' | 'ta';
  textSizePreference: 'standard' | 'large';
  timezone: string;
  notifyQueueUpdates: boolean;
  notifyMedReminders: boolean;
  notifyLabReports: boolean;
  aiExplanationConsent: boolean;
  patientProfile?: {
    id: string;
    mrn: string;
    allergies?: string | null;
    emergencyContact?: string | null;
  } | null;
  doctorProfile?: {
    id: string;
    specialty: string;
    roomNumber: string;
    availabilityStatus: string;
  } | null;
  staffProfile?: {
    id: string;
    staffCode: string;
    deskName: string;
  } | null;
}

const TOKEN_KEY = 'mediq_access_token';
const REFRESH_KEY = 'mediq_refresh_token';

export const API_BASE_URL =
  process.env.EXPO_PUBLIC_API_URL || 'http://localhost:4000/api/v1';

export const SOCKET_BASE_URL =
  process.env.EXPO_PUBLIC_SOCKET_URL || 'http://localhost:4000';

export async function getStoredToken(): Promise<string | null> {
  if (Platform.OS === 'web') {
    return typeof window !== 'undefined' ? window.localStorage.getItem(TOKEN_KEY) : null;
  }
  return SecureStore.getItemAsync(TOKEN_KEY);
}

export async function setStoredTokens(accessToken: string, refreshToken?: string): Promise<void> {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(TOKEN_KEY, accessToken);
      if (refreshToken) window.localStorage.setItem(REFRESH_KEY, refreshToken);
    }
    return;
  }
  await SecureStore.setItemAsync(TOKEN_KEY, accessToken);
  if (refreshToken) await SecureStore.setItemAsync(REFRESH_KEY, refreshToken);
}

export async function clearStoredTokens(): Promise<void> {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem(TOKEN_KEY);
      window.localStorage.removeItem(REFRESH_KEY);
    }
    return;
  }
  await SecureStore.deleteItemAsync(TOKEN_KEY);
  await SecureStore.deleteItemAsync(REFRESH_KEY);
}

export class ApiError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const token = await getStoredToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
  });

  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(
      res.status,
      body?.error?.code ?? 'REQUEST_FAILED',
      body?.error?.message ?? 'Something went wrong. Please try again.'
    );
  }

  return body as T;
}
