import { defineConfig, devices } from '@playwright/test';

// Specs gate on PLAYWRIGHT_APP_MODE (test.skip conditions and the host's
// prototype env loading); set it here so running via this config — with or
// without the root pnpm script — actually executes the prototype suite
// instead of silently skipping everything.
process.env.PLAYWRIGHT_APP_MODE = 'flux-prototype';

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 45_000,
  expect: {
    timeout: 15_000,
  },
  fullyParallel: false,
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:4177',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
      },
    },
  ],
  webServer: {
    command:
      'pnpm --filter @nop-chaos/ui build && pnpm --filter @nop-chaos/main exec vite dev --mode flux-prototype --host 127.0.0.1 --port 4177 --strictPort',
    url: 'http://127.0.0.1:4177',
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
