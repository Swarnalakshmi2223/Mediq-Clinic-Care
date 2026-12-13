import type { MfeId } from './contract';

const defaults: Record<MfeId, string> = {
  'queue-booking': 'http://localhost:4174/remotes/queue-booking.js',
  prescriptions: 'http://localhost:4174/remotes/prescriptions.js',
  labs: 'http://localhost:4174/remotes/labs.js',
  patient: 'http://localhost:4174/remotes/patient.js',
  doctor: 'http://localhost:4174/remotes/doctor.js',
  staff: 'http://localhost:4174/remotes/staff.js',
  admin: 'http://localhost:4174/remotes/admin.js',
};

export function remoteUrl(id: MfeId): string {
  const key = `VITE_MFE_${id.replace(/-/g, '_').toUpperCase()}_URL` as keyof ImportMetaEnv;
  return (import.meta.env[key] as string | undefined) || defaults[id];
}
