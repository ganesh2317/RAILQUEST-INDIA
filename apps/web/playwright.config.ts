import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  timeout: 360_000,
  use: {
    baseURL: 'http://localhost:4173',
    viewport: { width: 1440, height: 900 },
  },
  webServer: {
    command: 'npm run preview',
    port: 4173,
    reuseExistingServer: false,
    timeout: 15_000,
  },
});
