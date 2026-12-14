import { getDb, schema } from '@/db/client'
import { eq } from 'drizzle-orm'

/**
 * Failure injection. The assignment requires the demo to survive "an external
 * API or AI model failure", so failures are a first-class, switchable feature
 * rather than something we hope never happens. Switches live in Postgres so
 * they survive a dev-server restart and are visible from the operator console.
 */
export type Faults = {
  llmDown?: boolean
  llmSlowMs?: number
  pricingDown?: boolean
  ragDown?: boolean
  emailDown?: boolean
}

const KEY = 'faults'
let cache: { value: Faults; at: number } | null = null
const TTL = 1500

export async function getFaults(): Promise<Faults> {
  if (cache && Date.now() - cache.at < TTL) return cache.value
  try {
    const db = await getDb()
    const rows = await db.select().from(schema.settings).where(eq(schema.settings.key, KEY)).limit(1)
    const value = (rows[0]?.value as Faults | undefined) ?? {}
    cache = { value, at: Date.now() }
    return value
  } catch {
    return {}
  }
}

export async function setFaults(patch: Faults): Promise<Faults> {
  const db = await getDb()
  const current = await getFaults()
  const value: Faults = { ...current, ...patch }
  for (const k of Object.keys(patch) as (keyof Faults)[]) {
    const v = patch[k]
    if (v === false || v === undefined) delete (value as Record<string, unknown>)[k]
  }
  await db
    .insert(schema.settings)
    .values({ key: KEY, value: value as Record<string, unknown> })
    .onConflictDoUpdate({ target: schema.settings.key, set: { value: value as Record<string, unknown>, updatedAt: new Date() } })
  cache = { value, at: Date.now() }
  return value
}

export class InjectedFault extends Error {
  constructor(public readonly surface: string) {
    super(`Injected failure: ${surface} unavailable`)
    this.name = 'InjectedFault'
  }
}

/** Throws if the given surface has been switched off by the operator. */
export async function guard(surface: 'pricing' | 'rag' | 'email'): Promise<void> {
  const f = await getFaults()
  if (surface === 'pricing' && f.pricingDown) throw new InjectedFault('pricing')
  if (surface === 'rag' && f.ragDown) throw new InjectedFault('rag')
  if (surface === 'email' && f.emailDown) throw new InjectedFault('email')
}
