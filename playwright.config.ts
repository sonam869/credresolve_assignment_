import { defineConfig, devices } from '@playwright/test'

/**
 * Deterministic E2E configuration for AlgoBridge.
 *
 * The suite runs against a dev server backed by the `.pglite-ui` database and
 * deliberately avoids the model provider: the only test that may call it is
 * tagged `@llm` and is skipped unless RUN_LLM=1.
 *
 * Serial by design (`workers: 1`, `fullyParallel: false`): PGlite serves a
 * single process, the fault switches in `/api/faults` are global application
 * state, and `/api/demo` writes rows. Serial execution keeps runs repeatable
 * against a dirty database.
 */
const BASE_URL = process.env.E2E_BASE_URL ?? 'http://localhost:3100'

export default defineConfig({
  testDir: './tests',
  globalSetup: './tests/global-setup.ts',
  // Artifacts stay under tests/ so a suite run never litters the repo root.
  outputDir: './tests/.artifacts/results',
  timeout: 90_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  forbidOnly: !!process.env.CI,
  reporter: [['list'], ['html', { open: 'never', outputFolder: './tests/.artifacts/report' }]],
  use: {
    baseURL: BASE_URL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'off',
    viewport: { width: 1440, height: 900 },
    // Nothing in this suite may depend on the network outside localhost, and
    // no test may accidentally burn the model provider's TPM budget.
    actionTimeout: 15_000,
    navigationTimeout: 60_000,
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
    },
  ],
  /**
   * Reuses the already-running dev server on 3100. If it is down, Playwright
   * starts exactly one, pointed at the UI database (never `.pglite`, which the
   * eval job owns).
   */
  webServer: {
    command: 'npx next dev -p 3100',
    url: BASE_URL,
    reuseExistingServer: true,
    timeout: 180_000,
    env: { PGLITE_DIR: '.pglite-ui' },
    stdout: 'ignore',
    stderr: 'pipe',
  },
})
