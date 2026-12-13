import type { MfeRole } from './contract';

const defaults: Record<MfeRole, string> = {
  patient: 'http://localhost:4174/remotes/patient.js',
  doctor: 'http://localhost:4174/remotes/doctor.js',
  staff: 'http://localhost:4174/remotes/staff.js',
  admin: 'http://localhost:4174/remotes/admin.js',
};

export function remoteUrl(role: MfeRole): string {
  const key = `VITE_MFE_${role.toUpperCase()}_URL` as keyof ImportMetaEnv;
  return (import.meta.env[key] as string | undefined) || defaults[role];
}
