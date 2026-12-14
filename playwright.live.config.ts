import { defineConfig, devices } from '@playwright/test'

/**
 * Live smoke suite against a deployed instance.
 *
 * Separate from the main config on purpose: the local suite must never spend model
 * quota, and this one must never run against a local dev server by accident. It has
 * no globalSetup (that resets the fault board via an endpoint that is authenticated
 * in production) and it talks only through the public UI.
 *
 *   LIVE_URL=https://... npx playwright test -c playwright.live.config.ts
 */
const LIVE_URL = process.env.LIVE_URL

export default defineConfig({
  testDir: './tests',
  testMatch: /live\.spec\.ts/,
  outputDir: './tests/.artifacts/live',
  timeout: 180_000,
  expect: { timeout: 120_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: LIVE_URL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    ...devices['Desktop Chrome'],
    viewport: { width: 1280, height: 900 },
  },
})
