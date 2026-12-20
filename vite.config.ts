import { defineConfig } from 'vite';
import { fileURLToPath, URL } from 'node:url';

// Optional subdirectory prefix for a static web host. Local development uses "/".
import { readFileSync } from 'node:fs';
const version = JSON.parse(readFileSync(new URL('./package.json',import.meta.url),'utf8')).version;
const base = process.env.VITE_BASE ?? '/';

export default defineConfig({
  base,
  define: {
    __APP_VERSION__: JSON.stringify(version),
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  build: {
    target: 'es2022',
    sourcemap: false,
    chunkSizeWarningLimit: 1500,
    rollupOptions: {
      output: {
        manualChunks: {
          three: ['three'],
        },
      },
    },
  },
  server: {
    port: 5173,
    strictPort: true,
  },
  preview: {
    port: 4173,
    strictPort: true,
  },
});
