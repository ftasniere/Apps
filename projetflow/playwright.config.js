import { defineConfig } from '@playwright/test';

// PLAYWRIGHT_CHROMIUM_PATH : permet d'utiliser un Chromium préinstallé.
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_PATH;

export default defineConfig({
  testDir: 'tests/e2e',
  reporter: 'list',
  use: { launchOptions: executablePath ? { executablePath } : {} },
});
