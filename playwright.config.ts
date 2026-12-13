import { defineConfig, devices } from '@playwright/test';

// Ticket: wire the e2e suite so `npm run test:e2e` actually runs.
// The specs drive the real app against the real Supabase project from
// .env (VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY) — vite loads
// those itself, so no extra env plumbing is needed here.
export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:8080',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    // The host machine's system DNS (getaddrinfo) intermittently dies; the
    // browser resolves through a local CONNECT proxy that does its own raw
    // UDP DNS instead. Localhost traffic bypasses it.
    proxy: {
      server: 'http://127.0.0.1:8888',
      bypass: 'localhost,127.0.0.1',
    },
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: {
    command: 'npm run dev -- --mode e2e',
    url: 'http://localhost:8080',
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
