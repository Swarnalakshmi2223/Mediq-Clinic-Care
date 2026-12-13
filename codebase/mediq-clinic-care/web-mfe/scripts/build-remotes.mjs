import { build } from 'vite';
import { fileURLToPath } from 'node:url';

for (const mode of [
  'queue-booking',
  'prescriptions',
  'labs',
  'patient',
  'doctor',
  'staff',
  'admin',
]) {
  await build({ mode, configFile: fileURLToPath(new URL('../vite.config.ts', import.meta.url)) });
}
