import { test } from '@playwright/test'
import { ROUTES, VIEWPORTS, expectNoHorizontalOverflow, open } from './helpers'

/**
 * Coverage 2: no horizontal overflow on the two customer-facing surfaces at
 * desktop and phone widths. `document.documentElement.scrollWidth` must not
 * exceed `window.innerWidth` (allow 1px for sub-pixel rounding).
 */
const OVERFLOW_ROUTES = ROUTES.filter((r) => r.path === '/' || r.path === '/ops')

test.describe('responsive layout has no horizontal overflow', () => {
  for (const route of OVERFLOW_ROUTES) {
    for (const viewport of VIEWPORTS) {
      test(`${route.path} at ${viewport.width}x${viewport.height} (${viewport.label})`, async ({ page }) => {
        await page.setViewportSize({ width: viewport.width, height: viewport.height })
        await open(page, route.path)
        await expectNoHorizontalOverflow(page, `${route.path} @ ${viewport.label}`)
      })
    }
  }
})
