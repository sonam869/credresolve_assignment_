import { expect, test } from '@playwright/test'
import { FAULT_KEYS, clearFaults, expectFaultState, getFaults } from './helpers'

/**
 * Coverage 5 + 6: the HTTP contract, driven through the request context.
 * Nothing here may reach the model provider — every case is validation,
 * bookkeeping, or a dry run.
 */

test.describe('POST /api/chat validation', () => {
  test('rejects an empty body with 400', async ({ request }) => {
    const res = await request.post('/api/chat', { data: {} })
    expect(res.status()).toBe(400)
    const body = await res.json()
    expect(body.error).toBeTruthy()
  })

  test('rejects an over-long message with 413', async ({ request }) => {
    const res = await request.post('/api/chat', { data: { message: 'a'.repeat(3000) } })
    expect(res.status()).toBe(413)
    const body = await res.json()
    expect(body.error).toBeTruthy()
  })
})

test.describe('fault switches', () => {
  test.afterEach(async ({ request }) => {
    // Non-negotiable: the suite must never leave a failure switch on.
    await clearFaults(request)
  })

  test('GET returns a JSON object and POST round-trips llmDown', async ({ request }) => {
    const initial = await getFaults(request)
    expect(typeof initial).toBe('object')

    const on = await request.post('/api/faults', { data: { llmDown: true } })
    expect(on.status()).toBe(200)
    expect((await on.json()).llmDown).toBe(true)
    await expectFaultState(request, { key: 'llmDown', on: true })

    const off = await request.post('/api/faults', { data: { llmDown: false } })
    expect(off.status()).toBe(200)
    expect((await off.json()).llmDown).toBeUndefined()
    await expectFaultState(request, { key: 'llmDown', on: false })
  })

  test('a cleared board reports no switch as on', async ({ request }) => {
    await clearFaults(request)
    const faults = await getFaults(request)
    for (const key of FAULT_KEYS) expect(faults[key], `${key} must be off`).not.toBe(true)
  })
})

test.describe('GET /api/metrics', () => {
  test('returns a numeric funnel and a cost per turn', async ({ request }) => {
    const res = await request.get('/api/metrics')
    expect(res.status()).toBe(200)
    const body = await res.json()

    expect(Array.isArray(body.funnel)).toBe(true)
    expect(body.funnel.length).toBeGreaterThan(0)
    for (const step of body.funnel) {
      expect(typeof step.stage).toBe('string')
      expect(typeof step.count).toBe('number')
      expect(Number.isFinite(step.count)).toBe(true)
    }

    expect(body.ai).toBeTruthy()
    expect(typeof body.ai.costPerTurnUsd).toBe('number')
    expect(Number.isFinite(body.ai.costPerTurnUsd)).toBe(true)
    expect(body.ai.costPerTurnUsd).toBeGreaterThanOrEqual(0)
  })
})

test.describe('POST /api/demo scenario', () => {
  test('seeds the competitor scenario and its lead page renders', async ({ request, page }) => {
    const res = await request.post('/api/demo', { data: { action: 'scenario', code: 'competitor' } })
    expect(res.status()).toBe(200)
    const body = await res.json()

    expect(typeof body.leadId).toBe('string')
    expect(body.leadId.length).toBeGreaterThan(0)
    expect(typeof body.conversationId).toBe('string')
    expect(body.conversationId.length).toBeGreaterThan(0)

    expect(body.scenario).toBeTruthy()
    expect(body.scenario.code).toBe('competitor')
    expect(Array.isArray(body.scenario.script)).toBe(true)
    expect(body.scenario.script.length).toBeGreaterThan(0)
    expect(body.scenario.script.every((line: unknown) => typeof line === 'string')).toBe(true)

    // The lead name comes from the database, not from the response, so the
    // page assertion is checking the row really persisted.
    const leadsRes = await request.get('/api/lead')
    expect(leadsRes.status()).toBe(200)
    const { leads } = await leadsRes.json()
    const lead = (leads as { id: string; name: string | null; email: string | null }[]).find((l) => l.id === body.leadId)
    expect(lead, `seeded lead ${body.leadId} missing from GET /api/lead`).toBeTruthy()
    const leadName = (lead!.name ?? lead!.email ?? '').trim()
    expect(leadName.length).toBeGreaterThan(0)

    const pageRes = await page.goto(`/ops/leads/${body.leadId}`, { waitUntil: 'load' })
    expect(pageRes?.status(), `/ops/leads/${body.leadId}`).toBe(200)
    await expect(page.getByRole('heading', { level: 1, name: leadName })).toBeVisible()
    await expect(page.locator('body')).not.toHaveText(/404|not found|Application error/i)
  })

  test('rejects an unknown action with 400', async ({ request }) => {
    const res = await request.post('/api/demo', { data: { action: 'nope' } })
    expect(res.status()).toBe(400)
  })
})

test.describe('known API gaps (recorded as expected failures, not fixed)', () => {
  test('GET /api/metrics rejects a non-numeric ?days window', async ({ request }) => {
    // src/app/api/metrics/route.ts:5 does `Number(searchParams.get('days'))`
    // and passes NaN into `new Date(...)`, so the query throws and the handler
    // returns an unhandled 500 instead of a 400.
    test.fail(true, 'KNOWN APP BUG: /api/metrics?days=abc returns 500 (unvalidated query parameter)')
    const res = await request.get('/api/metrics?days=abc')
    expect(res.status()).toBe(400)
  })

  test('POST /api/chat rejects an unknown conversationId with 4xx, not 500', async ({ request }) => {
    // src/app/api/chat/route.ts:23 trusts a caller-supplied conversationId;
    // src/lib/agent/engine.ts:48 then inserts a message referencing a
    // conversation that does not exist. The FK violation escapes as a 500 whose
    // body echoes the raw SQL and its parameters.
    test.fail(true, 'KNOWN APP BUG: bogus conversationId -> 500 with raw SQL in the response body')
    let leadsRes = await request.get('/api/lead')
    let { leads } = (await leadsRes.json()) as { leads: { id: string }[] }
    if (!leads.length) {
      await request.post('/api/demo', { data: { action: 'scenario', code: 'undecided' } })
      leadsRes = await request.get('/api/lead')
      leads = ((await leadsRes.json()) as { leads: { id: string }[] }).leads
    }
    expect(leads.length).toBeGreaterThan(0)

    const res = await request.post('/api/chat', {
      data: { leadId: leads[0].id, conversationId: '00000000-0000-0000-0000-000000000000', message: 'hello' },
    })
    expect([400, 404]).toContain(res.status())
  })
})

test.describe('POST /api/cron/followups (dry run)', () => {
  test('reports counters and a decision per lead without sending', async ({ request }) => {
    const run = async () => {
      const res = await request.post('/api/cron/followups?dryRun=1', { data: {} })
      expect(res.status(), 'follow-up dry run status').toBe(200)
      return res.json() as Promise<{
        scanned: number
        scheduled: number
        sent: number
        blocked: number
        stopped: number
        waited: number
        items: { lead: string; action: string; reason: string }[]
      }>
    }

    let body = await run()

    // Re-runnable against a dirty or empty database: if nothing is in scope,
    // create one lead deterministically and try again.
    if (!Array.isArray(body.items) || body.items.length === 0) {
      const seeded = await request.post('/api/demo', { data: { action: 'scenario', code: 'undecided' } })
      expect(seeded.status()).toBe(200)
      body = await run()
    }

    for (const key of ['scanned', 'sent', 'scheduled', 'stopped'] as const) {
      expect(typeof body[key], `${key} must be a number`).toBe('number')
      expect(Number.isFinite(body[key])).toBe(true)
    }

    expect(Array.isArray(body.items)).toBe(true)
    expect(body.items.length).toBeGreaterThan(0)
    expect(body.scanned).toBeGreaterThanOrEqual(body.items.length)

    const allowed = new Set(['stop', 'wait', 'send (dry run)', 'scheduled'])
    const decisions = body.items.filter((item) => allowed.has(item.action))
    expect(
      decisions.length,
      `no item carried a follow-up decision; actions seen: ${JSON.stringify(body.items.map((i) => i.action))}`,
    ).toBeGreaterThan(0)
    for (const item of body.items) {
      expect(typeof item.lead).toBe('string')
      expect(item.lead.length).toBeGreaterThan(0)
      expect(typeof item.reason).toBe('string')
    }

    // A dry run must not put anything on the wire.
    expect(body.sent, 'dry run must not send').toBe(0)
  })
})
