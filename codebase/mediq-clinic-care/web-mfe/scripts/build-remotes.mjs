import { build } from 'vite';
import { fileURLToPath } from 'node:url';

for (const mode of ['patient', 'doctor', 'staff', 'admin']) {
  await build({ mode, configFile: fileURLToPath(new URL('../vite.config.ts', import.meta.url)) });
}
