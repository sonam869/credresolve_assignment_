import { expect, test, type Route } from '@playwright/test'
import { open, watchErrors } from './helpers'

/**
 * Coverage 7: the chat UI's rendering contract, exercised without the model.
 *
 * `**\/api/chat` is fulfilled locally with the exact response shape that
 * `src/app/api/chat/route.ts` returns (`runTurn` in `src/lib/agent/engine.ts`),
 * so the bubbles and the verification ledger are tested deterministically and
 * no token is spent.
 */
const CANNED = {
  reply:
    'The Data Science and GenAI programme is ₹2,49,000 for the full cohort, and EMI is available over 12 months. It is 9 months long and assumes you already write basic Python.',
  leadId: '6f1c2f7a-1111-4a2b-9c3d-000000000001',
  conversationId: '6f1c2f7a-2222-4a2b-9c3d-000000000002',
  stage: 'pitched',
  toolCalls: ['get_programme', 'rag_lookup'],
  grounded: true,
  repaired: false,
  degraded: false,
  latencyMs: 1234,
  costUsd: 0.0012,
  model: 'mock/chat-model',
}

const USER_MESSAGE = 'How much is the Data Science and GenAI programme?'

test.describe('chat UI with a stubbed /api/chat', () => {
  test('renders the user bubble, the reply and the verification ledger', async ({ page }) => {
    const errors = watchErrors(page)
    const seen: { message?: string }[] = []

    await page.route('**/api/chat', async (route: Route) => {
      seen.push(JSON.parse(route.request().postData() ?? '{}'))
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(CANNED),
      })
    })

    await open(page, '/')

    const composer = page.getByLabel(/your message/i)
    await expect(composer).toBeVisible()
    await composer.fill(USER_MESSAGE)
    await page.getByRole('button', { name: 'send', exact: true }).click()

    // 1. The user's own turn.
    await expect(page.locator('.bubble-user')).toHaveCount(1)
    await expect(page.locator('.bubble-user')).toHaveText(USER_MESSAGE)

    // 2. The assistant reply, rendered from `reply`.
    const reply = page.locator('.bubble-agent')
    await expect(reply).toHaveCount(1)
    await expect(reply).toContainText('₹2,49,000')
    await expect(reply).toHaveText(CANNED.reply)

    // 3. The verification ledger: grounding verdict plus the tools that ran.
    await expect(page.getByText('verified', { exact: true })).toBeVisible()
    await expect(page.getByText('get_programme → rag_lookup', { exact: false })).toBeVisible()
    await expect(page.getByText('· 1.2s', { exact: true })).toBeVisible()
    await expect(page.getByText('· $0.0012', { exact: true })).toBeVisible()

    // 4. Stage is driven by the server response, not guessed by the client.
    await expect(page.getByText('stage pitched', { exact: true })).toBeVisible()

    // 5. The request carried the message, and exactly one call was made.
    expect(seen).toHaveLength(1)
    expect(seen[0].message).toBe(USER_MESSAGE)

    // 6. Stubbing the model must not introduce client-side errors.
    expect(errors.pageErrors, 'uncaught exceptions on /').toEqual([])
    expect(errors.consoleErrors, 'console errors on /').toEqual([])
  })

  test('shows the unverified verdict when the reply was not grounded', async ({ page }) => {
    await page.route('**/api/chat', async (route: Route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          ...CANNED,
          reply: 'I would rather not quote a number I cannot check.',
          toolCalls: [],
          grounded: false,
          repaired: true,
        }),
      })
    })

    await open(page, '/')
    await page.getByLabel(/your message/i).fill(USER_MESSAGE)
    await page.getByRole('button', { name: 'send', exact: true }).click()

    await expect(page.locator('.bubble-agent')).toHaveText('I would rather not quote a number I cannot check.')
    await expect(page.getByText('unverified', { exact: true })).toBeVisible()
    await expect(page.getByText('· corrected', { exact: true })).toBeVisible()
    await expect(page.getByText('· no tools', { exact: true })).toBeVisible()
  })

  test('surfaces an API error without losing the conversation', async ({ page }) => {
    await page.route('**/api/chat', async (route: Route) => {
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'agent_error', message: 'Injected failure: model unavailable' }),
      })
    })

    await open(page, '/')
    await page.getByLabel(/your message/i).fill(USER_MESSAGE)
    await page.getByRole('button', { name: 'send', exact: true }).click()

    await expect(page.getByText(/Injected failure: model unavailable/)).toBeVisible()
    // The optimistic user turn is rolled back, so the composer stays usable.
    await expect(page.locator('.bubble-user')).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'send', exact: true })).toBeDisabled()
  })
})
