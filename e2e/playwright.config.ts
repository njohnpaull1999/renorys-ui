import { defineConfig, devices } from '@playwright/test'

/**
 * The frontend and the API are both started by the workflow before this runs,
 * so there is no `webServer` block here — keeping them as explicit workflow
 * steps means their logs are captured even when the tests fail, which is where
 * the useful evidence usually is.
 */
export default defineConfig({
  testDir: './tests',
  // The production spec targets deployed URLs and skips itself without them,
  // but excluding it keeps the local suites from even loading it.
  testIgnore: process.env.PROD_WEB_URL ? [] : ['**/production.spec.ts'],
  // Provisioning is a real multi-step run against the API, so allow for it.
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [
    ['list'],
    ['html', { open: 'never' }],
    // Read by the workflow's failure-summary step, which prints failures at
    // the very end of the log where they are actually findable.
    ['json', { outputFile: 'test-results/results.json' }],
  ],
  use: {
    baseURL: process.env.WEB_URL ?? 'http://localhost:3000',
    // Evidence for a human reading the run afterwards.
    screenshot: 'on',
    video: 'retain-on-failure',
    trace: 'retain-on-failure',
    viewport: { width: 1440, height: 900 },
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
  ],
})
