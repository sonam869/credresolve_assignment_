import { expect, test } from '@playwright/test'
import { ROUTES, open, watchErrors } from './helpers'

/**
 * Coverage 1 + 3: every surface answers 200 with its key headings, and reaches
 * that state without an uncaught exception or a console error.
 *
 * No model calls: all four routes are server-rendered reads (the console page
 * only *offers* scenarios; nothing is seeded or chatted without a click).
 */
test.describe('routes render and are healthy', () => {
  for (const route of ROUTES) {
    test(`${route.path} returns 200 with key headings`, async ({ page }) => {
      const response = await open(page, route.path)
      expect(response.status(), `${route.path} status`).toBe(200)

      for (const heading of route.headings) {
        await expect(
          page.getByRole('heading', { name: heading }).first(),
          `${route.path} should show the heading "${heading}"`,
        ).toBeVisible()
      }

      // The page is really rendered, not a blank shell or an error boundary.
      await expect(page.locator('body')).not.toHaveText(/Application error|Internal Server Error/i)
      const main = page.locator('main, body').first()
      expect((await main.innerText()).trim().length).toBeGreaterThan(50)
    })

    test(`${route.path} has no uncaught errors or console errors`, async ({ page }) => {
      const errors = watchErrors(page)

      await page.goto(route.path, { waitUntil: 'load' })
      // One interactive frame, so post-hydration errors are counted too.
      await expect(page.getByRole('heading').first()).toBeVisible()

      expect(errors.pageErrors, `uncaught exceptions on ${route.path}`).toEqual([])
      expect(errors.consoleErrors, `console errors on ${route.path}`).toEqual([])
    })
  }
})
