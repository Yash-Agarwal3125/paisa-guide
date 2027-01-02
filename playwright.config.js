import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'tests',
  forbidOnly: Boolean(process.env.CI),
  reporter: [['list']],
  use: { baseURL: 'http://127.0.0.1:4173/paisa-guide/', screenshot: 'only-on-failure' },
  webServer: { command: 'node tests/serve.mjs', url: 'http://127.0.0.1:4173/paisa-guide/', reuseExistingServer: false },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    // The iPhone's browser engine with its screen size. Not a real iPhone.
    { name: 'webkit-iphone', use: { ...devices['iPhone 14'] } },
  ],
});
