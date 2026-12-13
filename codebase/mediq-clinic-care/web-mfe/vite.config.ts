import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const currentDirectory = path.dirname(fileURLToPath(import.meta.url));

const remotes = [
  'queue-booking',
  'prescriptions',
  'labs',
  'patient',
  'doctor',
  'staff',
  'admin',
] as const;

export default defineConfig(({ mode }) => {
  const isRemote = remotes.includes(mode as (typeof remotes)[number]);
  return {
    plugins: [react()],
    server: { port: 4174, cors: true },
    preview: { port: 4174, cors: true },
    build: isRemote
      ? {
          emptyOutDir: false,
          lib: {
            entry: path.resolve(currentDirectory, `src/remotes/${mode}.tsx`),
            formats: ['es'],
            fileName: () => `remotes/${mode}.js`,
          },
          rollupOptions: { output: { assetFileNames: 'assets/[name]-[hash][extname]' } },
        }
      : { outDir: 'dist', emptyOutDir: true },
  };
});
