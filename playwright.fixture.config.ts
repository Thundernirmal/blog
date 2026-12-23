import { defineConfig, devices } from '@playwright/test';

// Run by scripts/build-fixture.mjs, inside the copy of the site it builds from generated posts.
const port = Number(process.env.PORT ?? 4417);
const singlePort = port - 1;
const server = (serverPort: number, cwd: string, script: string) => ({
  command: `node ${script}`,
  cwd,
  env: { PORT: String(serverPort) },
  url: `http://127.0.0.1:${serverPort}`,
  reuseExistingServer: false,
  timeout: 30_000,
});

export default defineConfig({
  testDir: './tests/fixture',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  workers: 2,
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  projects: [
    { name: 'archive', testMatch: 'archive.spec.ts', use: { ...devices['Desktop Chrome'], baseURL: `http://127.0.0.1:${port}` } },
    { name: 'single', testMatch: 'single.spec.ts', use: { ...devices['Desktop Chrome'], baseURL: `http://127.0.0.1:${singlePort}` } },
  ],
  webServer: [
    server(port, '.', 'scripts/serve-dist.mjs'),
    server(singlePort, './single', '../scripts/serve-dist.mjs'),
  ],
});
