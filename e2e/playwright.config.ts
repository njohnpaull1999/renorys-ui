import { defineConfig, devices } from '@playwright/test'

/**
 * The frontend and the API are both started by the workflow before this runs,
 * so there is no `webServer` block here — keeping them as explicit workflow
 * steps means their logs are captured even when the tests fail, which is where
 * the useful evidence usually is.
 */
export default defineConfig({
  testDir: './tests',
  // Two modes, and each excludes the other's specs.
  //
  // Local: the production spec targets deployed URLs, so excluding it keeps
  // the local suites from even loading it.
  //
  // Production: create-workspace.spec.ts submits and approves a request, which
  // provisions. Against a deployment with GRAPH_ENABLED it would create real
  // Microsoft 365 objects in the tenant. The production workflow names its one
  // spec explicitly so this never fires today, but that is a convention rather
  // than a guarantee — anyone running `npx playwright test` with PROD_WEB_URL
  // set would otherwise provision for real. Stated here so it cannot.
  testIgnore: process.env.PROD_WEB_URL
    ? ['**/create-workspace.spec.ts', '**/manage-workspace.spec.ts']
    : // The evidence spec only takes the delivery screenshots, and switches enforcement on while it
      // does: it is loaded only when asked for (EVIDENCE=1).
      ['**/production.spec.ts', ...(process.env.EVIDENCE === '1' ? [] : ['**/renspace-evidence.spec.ts'])],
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
    // The specs drive Polaris Modern, which is also the default theme
    // (components/ui-theme.tsx); it is set explicitly so a change of default
    // can't change what the specs see.
    storageState: {
      cookies: [],
      origins: [
        {
          origin: new URL(process.env.WEB_URL ?? 'http://localhost:3000').origin,
          localStorage: [{ name: 'polaris-ui-theme', value: 'modern' }],
        },
      ],
    },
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
