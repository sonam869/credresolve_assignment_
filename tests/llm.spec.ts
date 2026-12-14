import { expect, test } from '@playwright/test'
import { clearFaults } from './helpers'

/**
 * Coverage 8: one optional, real model call.
 *
 * Skipped unless RUN_LLM=1, so the default suite never depends on the network
 * or eats into the provider's per-minute token budget.
 *
 *   RUN_LLM=1 npx playwright test -g "@llm"
 */
test.describe('@llm live model round trip', () => {
  test.skip(process.env.RUN_LLM !== '1', 'set RUN_LLM=1 to exercise the real model (single call, TPM-limited)')

  test('POST /api/chat returns a non-empty reply', async ({ request }) => {
    test.setTimeout(180_000)
    await clearFaults(request)

    const res = await request.post('/api/chat', {
      data: { message: 'Hi, what does the Data Science programme cost?', channel: 'web' },
      timeout: 150_000,
    })
    expect(res.status()).toBe(200)
    const body = await res.json()

    expect(typeof body.reply).toBe('string')
    expect(body.reply.trim().length).toBeGreaterThan(0)
    expect(typeof body.leadId).toBe('string')
    expect(typeof body.conversationId).toBe('string')
    expect(Array.isArray(body.toolCalls)).toBe(true)
    expect(typeof body.grounded).toBe('boolean')
    expect(typeof body.latencyMs).toBe('number')
    expect(typeof body.costUsd).toBe('number')
  })
})
