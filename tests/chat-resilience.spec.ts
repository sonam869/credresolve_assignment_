import { expect, test } from '@playwright/test'

/**
 * A failed turn must never look like the agent ignored the customer.
 *
 * Regression test for a real bug: the chat cleared the user's message when the
 * request failed, which both hid what the customer typed and made the error copy
 * ("nothing was lost") untrue. The message must stay on screen and offer a retry.
 */
test.describe('chat failure handling', () => {
  test('keeps the message and offers a retry when the turn fails', async ({ page }) => {
    await page.goto('/')
    // Simulate the server failing the turn (504 from a slow provider, for example).
    await page.route('**/api/chat', (route) => route.fulfill({ status: 504, body: '{"error":"timeout"}' }))

    const box = page.getByPlaceholder(/Ask about fees/i)
    await box.fill('How much is the Data Science programme?')
    await box.press('Enter')

    // The customer's own words survive the failure.
    await expect(page.locator('[data-role="user"]').last()).toHaveText(/Data Science programme/i)
    await expect(page.getByRole('button', { name: /retry/i })).toBeVisible()
    // No assistant bubble is fabricated on failure.
    await expect(page.locator('[data-role="assistant"]')).toHaveCount(0)
  })

  test('a successful turn clears the retry affordance', async ({ page }) => {
    await page.goto('/')
    await page.route('**/api/chat', async (route) => {
      const body = JSON.parse(route.request().postData() ?? '{}')
      if (/fail/i.test(body.message ?? '')) {
        await route.fulfill({ status: 504, body: '{"error":"timeout"}' })
        return
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          reply: 'The Full Stack Engineering programme is ₹2,49,000.',
          leadId: 'test-lead',
          conversationId: 'test-conv',
          stage: 'pitched',
          toolCalls: [],
          grounded: true,
          repaired: false,
          degraded: false,
          escalated: false,
          optedOut: false,
          latencyMs: 10,
          costUsd: 0,
          model: 'stub',
        }),
      })
    })

    const box = page.getByPlaceholder(/Ask about fees/i)
    await box.press('Enter') // empty input never sends
    await box.fill('please fail')
    await box.press('Enter')
    await expect(page.getByRole('button', { name: /retry/i })).toBeVisible()

    await box.fill('What does Full Stack cost?')
    await box.press('Enter')
    await expect(page.locator('[data-role="assistant"]').last()).toContainText('2,49,000')
    await expect(page.getByRole('button', { name: /retry/i })).toHaveCount(0)
  })
})
