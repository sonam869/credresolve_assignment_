import { expect, test } from '@playwright/test'
import { ROUTES, buttonsWithoutAccessibleName, open, tabThrough, tabToId } from './helpers'

/**
 * Coverage 4: accessibility basics the demo must not regress.
 *
 * `src/app/globals.css:296` gives every element a 2px `:focus-visible` outline;
 * a test that only reads the CSS would pass even if a component set
 * `outline: none`, so the ring is asserted on the *computed* style after real
 * keyboard focus.
 */
test.describe('accessibility basics', () => {
  // `/ops` is excluded here only because it is expected to fail today; see the
  // dedicated test below.
  for (const route of ROUTES.filter((r) => r.expectsSingleH1 && r.path !== '/ops')) {
    test(`${route.path} has exactly one <h1>`, async ({ page }) => {
      await open(page, route.path)
      await expect(page.locator('h1'), `${route.path} <h1> count`).toHaveCount(1)
      await expect(page.locator('h1').first()).toBeVisible()
    })
  }

  test('dashboard /ops has exactly one <h1> (known application bug)', async ({ page }) => {
    // Recorded, not fixed: src/app/ops/page.tsx starts at the Stat grid and
    // src/components/Shell.tsx renders "AlgoBridge" in a <span>, so the
    // dashboard ships with zero <h1> elements.
    test.fail(
      true,
      'KNOWN APP BUG: /ops renders no <h1> (Shell.tsx:26-28 uses a <span> for "AlgoBridge"; ops/page.tsx:45-46 starts at the Stat grid)',
    )
    await open(page, '/ops')
    // Short timeout: this assertion is known to fail, so there is no point
    // waiting the default 10s to prove it.
    await expect(page.locator('h1'), '/ops <h1> count').toHaveCount(1, { timeout: 2_000 })
  })

  for (const route of ROUTES) {
    test(`every <button> on ${route.path} has an accessible name`, async ({ page }) => {
      await open(page, route.path)
      const offenders = await buttonsWithoutAccessibleName(page)
      expect(offenders, `buttons without an accessible name on ${route.path}`).toEqual([])
    })
  }

  test('the chat textarea has a <label>', async ({ page }) => {
    await open(page, '/')
    const textarea = page.locator('#msg')
    await expect(textarea).toBeVisible()

    // Programmatic label association: <label for="msg"> (visually hidden).
    const labelFor = page.locator('label[for="msg"]')
    await expect(labelFor).toHaveCount(1)
    await expect(labelFor).toHaveText(/your message/i)

    // And the same association as exposed to assistive tech.
    await expect(page.getByLabel(/your message/i)).toHaveCount(1)
  })

  for (const route of ROUTES) {
    test(`keyboard focus keeps a visible ring on ${route.path}`, async ({ page }) => {
      await open(page, route.path)
      await page.locator('body').click({ position: { x: 2, y: 2 } }).catch(() => {})

      const stops = await tabThrough(page, 5)
      expect(stops.length).toBeGreaterThan(0)
      for (const stop of stops) {
        expect(stop.outlineWidth, `outline suppressed on <${stop.tag.toLowerCase()}> "${stop.text}" at ${route.path}`).not.toBe('0px')
        expect(stop.focusVisible, `<${stop.tag.toLowerCase()}> "${stop.text}" at ${route.path} did not match :focus-visible after Tab`).toBe(true)
      }
    })
  }

  test('the primary chat input keeps a visible focus ring', async ({ page }) => {
    await open(page, '/')
    await page.locator('body').click({ position: { x: 2, y: 2 } }).catch(() => {})

    const snapshot = await tabToId(page, 'msg')
    expect(snapshot.tag).toBe('TEXTAREA')
    expect(snapshot.outlineWidth, 'chat textarea outline-width').not.toBe('0px')
    expect(snapshot.outlineStyle).not.toBe('none')
    expect(snapshot.focusVisible).toBe(true)
  })
})
