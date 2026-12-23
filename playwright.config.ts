import { defineConfig, devices } from '@playwright/test';

const includeWebKit = Boolean(process.env.CI) || process.env.PLAYWRIGHT_ALL_BROWSERS === '1';
// Not a dev server's port, on this site or its sisters, so the tests can only meet dist/.
const port = Number(process.env.PORT ?? 4415);

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  // CI runs one job per project on a 4-vCPU runner: two workers keep timing-sensitive tests steady.
  workers: process.env.CI ? 2 : undefined,
  reporter: process.env.CI ? [['html', { open: 'never' }], ['github']] : 'list',
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    trace: 'on-first-retry',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    ...(includeWebKit ? [{ name: 'webkit', use: { ...devices['Desktop Safari'] } }] : []),
    { name: 'mobile-chrome', use: { ...devices['Pixel 7'], viewport: { width: 320, height: 800 } } },
    ...(includeWebKit ? [{ name: 'mobile-webkit', use: { ...devices['iPhone 15 Pro'] } }] : []),
  ],
  webServer: {
    command: 'node scripts/serve-dist.mjs',
    env: { PORT: String(port) },
    url: `http://127.0.0.1:${port}`,
    reuseExistingServer: false,
    timeout: 30_000,
  },
});
