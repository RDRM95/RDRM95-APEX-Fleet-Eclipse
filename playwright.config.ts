import { defineConfig } from '@playwright/test';

// PW_PORT lets two checkouts run the suite at once, each against its own build.
const port = Number(process.env.PW_PORT ?? 4173);

// Launcher tests must exercise the actual save origin and never start a fallback Vite server.
const launcher = process.env.PW_LAUNCHER === '1';

export default defineConfig({
  testDir: './e2e',
  timeout: 120_000,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: launcher ? 'http://127.0.0.1:5194' : `http://localhost:${port}`,
    viewport: { width: 1920, height: 1080 },
    headless: true,
    screenshot: 'only-on-failure',
    launchOptions: {
      // Optional system Chromium for cloud environments; CI still uses the
      // version installed by `playwright install` when this is unset.
      executablePath: process.env.CHROMIUM_EXECUTABLE_PATH || undefined,
      // Software WebGL in CI/containers.
      args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
    },
  },
  webServer: launcher ? undefined : {
    command: `npm run build && npx vite preview --port ${port} --strictPort`,
    port,
    reuseExistingServer: true,
    timeout: 180_000,
  },
});
