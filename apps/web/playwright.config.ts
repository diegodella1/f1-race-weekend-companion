import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 2 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: 'http://127.0.0.1:3000',
    trace: 'on-first-retry'
  },
  projects: [
    { name: 'mobile-chromium', use: { ...devices['Pixel 5'] } },
    { name: 'desktop-chromium', use: { ...devices['Desktop Chrome'] } }
  ],
  webServer: {
    command: 'pnpm dev',
    env: { DATA_PROVIDER: 'replay', ENABLE_REPLAY: 'true', SEASON_CATALOG_SYNC: 'off' },
    url: 'http://127.0.0.1:3000/weekend',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000
  }
});
