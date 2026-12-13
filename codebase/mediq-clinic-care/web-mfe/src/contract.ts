import type { ReactNode } from 'react';

export type MfeRole = 'patient' | 'doctor' | 'staff' | 'admin';

export interface MfeContext {
  apiBaseUrl: string;
  fullAppUrl: string;
  role: MfeRole;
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
