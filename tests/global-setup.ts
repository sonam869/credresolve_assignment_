/**
 * Runs once before the suite: waits for the app and guarantees a clean fault
 * board, so a previous run (or a human clicking the console) can never make
 * this suite depend on leftover failure injection.
 */
const BASE_URL = process.env.E2E_BASE_URL ?? 'http://localhost:3100'
const CLEARED = { llmDown: false, pricingDown: false, ragDown: false, emailDown: false }

async function waitForApp(base: string, timeoutMs = 120_000): Promise<void> {
  const deadline = Date.now() + timeoutMs
  let lastError = 'no attempt'
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${base}/api/faults`, { signal: AbortSignal.timeout(5_000) })
      if (res.ok) return
      lastError = `status ${res.status}`
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err)
    }
    await new Promise((r) => setTimeout(r, 500))
  }
  throw new Error(`App not reachable at ${base} after ${timeoutMs}ms (${lastError})`)
}

export default async function globalSetup(): Promise<void> {
  await waitForApp(BASE_URL)
  const res = await fetch(`${BASE_URL}/api/faults`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(CLEARED),
  })
  if (!res.ok) throw new Error(`Could not clear fault switches: HTTP ${res.status}`)
}
