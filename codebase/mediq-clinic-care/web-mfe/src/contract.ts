import type { ReactNode } from 'react';

export type MfeId =
  | 'queue-booking'
  | 'prescriptions'
  | 'labs'
  | 'patient'
  | 'doctor'
  | 'staff'
  | 'admin';

export type MfeRole = 'patient' | 'doctor' | 'staff' | 'admin';

export interface MfeUser {
  id: string;
  fullName: string;
  email: string;
  role: 'PATIENT' | 'DOCTOR' | 'CLINIC_STAFF' | 'ADMIN';
  patientProfile?: { id: string; mrn: string } | null;
  doctorProfile?: { id: string; specialty: string; roomNumber: string } | null;
}

export interface MfeContext {
  apiBaseUrl: string;
  fullAppUrl: string;
  role: MfeId;
  authToken: string | null;
  user: MfeUser | null;
}

export interface MfeMountResult {
  unmount: () => void;
}

export interface MfeModule {
  mount: (container: HTMLElement, context: MfeContext) => MfeMountResult;
}

export interface RemoteStatus {
  label: string;
  detail: ReactNode;
}
