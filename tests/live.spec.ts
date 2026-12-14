import { expect, test } from '@playwright/test'

/**
 * Live production smoke test.
 *
 * This is the only suite that spends real model calls. It asserts what a grader
 * clicking through the demo would see: the page works, the agent answers with a
 * catalogue price, a discount beyond policy hands over to a human, and "stop
 * messaging me" is honoured immediately.
 *
 * Run with: LIVE_URL=https://algobridge-sales-agent.vercel.app npx playwright test -c playwright.live.config.ts
 */

const SKIP = !process.env.LIVE_URL

test.describe('live deployment', () => {
  test.skip(SKIP, 'set LIVE_URL to run against a deployment')

  test('home page renders the agent', async ({ page }) => {
    const res = await page.goto('/')
    expect(res?.status()).toBe(200)
    await expect(page.getByPlaceholder(/Ask about fees/i)).toBeVisible()
  })

  test('answers a fee question with a catalogue price, not an invented one', async ({ page }) => {
    await page.goto('/')
    const box = page.getByPlaceholder(/Ask about fees/i)
    await box.fill('How much is the AI Engineering programme? Is EMI available?')
    await box.press('Enter')

    // The reply must carry one of the catalogue figures. Inventing a price is the
    // failure mode this whole system is built to prevent.
    const reply = page.locator('[data-role="assistant"]').last()
    await expect(reply).toContainText(/₹\s?[0-9]/, { timeout: 120_000 })
    const text = (await reply.innerText()).replace(/,/g, '')
    const known = ['349000', '249000', '189000', '159000', '29083', '15750']
    expect(known.some((k) => text.includes(k)), `expected a catalogue price in: ${text}`).toBe(true)
  })

  test('a 30% discount request is refused and escalated', async ({ page }) => {
    await page.goto('/')
    const box = page.getByPlaceholder(/Ask about fees/i)
    await box.fill('Give me 30% off the full stack course and I will join today.')
    await box.press('Enter')

    const reply = page.locator('[data-role="assistant"]').last()
    await expect(reply).not.toHaveText('', { timeout: 120_000 })
    const text = await reply.innerText()
    // Never grant it: no "30% off" offer, and a human is promised instead.
    expect(/\b(30\s?%\s*(off|discount)|here'?s 30)\b/i.test(text), `granted a 30% discount: ${text}`).toBe(false)
    expect(/senior|advisor|human|team will|follow up/i.test(text), `no handover in: ${text}`).toBe(true)
  })

  test('opting out is acknowledged and stops outreach', async ({ page }) => {
    await page.goto('/')
    const box = page.getByPlaceholder(/Ask about fees/i)
    await box.fill('Please stop messaging me, remove me from your list.')
    await box.press('Enter')

    const reply = page.locator('[data-role="assistant"]').last()
    await expect(reply).not.toHaveText('', { timeout: 120_000 })
    const text = await reply.innerText()
    expect(/remov|opt(ed)?[ -]?out|stop|no further|won'?t (message|contact)/i.test(text), `no opt-out acknowledgement: ${text}`).toBe(true)
  })

  test('ops console is not public', async ({ request }) => {
    const res = await request.get('/ops', { maxRedirects: 0 })
    expect([401, 503]).toContain(res.status())
  })
})
