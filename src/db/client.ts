import { AsyncLocalStorage } from 'node:async_hooks'
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core'
import * as schema from './schema'

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>
export { schema }

type Holder = { db?: Db; driver?: string }
const globalRef = globalThis as unknown as { __ab_dbx?: Holder }
const holder: Holder = (globalRef.__ab_dbx ??= {})

/**
 * Embedded database location. Overridable so the UI can run against one
 * database while a long job (evals, seeding) holds another - PGlite allows a
 * single process per directory.
 */
export function pgliteDir(): string {
  // An empty string is not "unset": `PGLITE_DIR=` in a .env silently opened a
  // throwaway in-memory database per process, which looks like working
  // migrations and an empty app.
  const dir = process.env.PGLITE_DIR?.trim()
  return dir ? dir : '.pglite'
}

export function driverName(): string {
  return holder.driver ?? 'unset'
}

export function usingEmbeddedDb(): boolean {
  return !process.env.DATABASE_URL
}

/**
 * Dual driver:
 *  - DATABASE_URL present  -> postgres.js against Neon/Supabase (production)
 *  - DATABASE_URL absent   -> embedded PGlite on disk (zero-setup local dev + offline demo)
 * Both speak Postgres, so the schema, SQL and drizzle queries are identical.
 */
async function initialise(): Promise<Db> {
  const url = process.env.DATABASE_URL
  if (url) {
    const postgres = (await import('postgres')).default
    const client = postgres(url, {
      max: 8,
      idle_timeout: 20,
      connect_timeout: 15,
      prepare: false, // required by Neon's pooled endpoint
      onnotice: () => {},
    })
    holder.driver = 'postgres'
    return (await import('drizzle-orm/postgres-js')).drizzle(client, { schema }) as unknown as Db
  }
  const { PGlite } = await import('@electric-sql/pglite')
  const { drizzle } = await import('drizzle-orm/pglite')
  const pglite = new PGlite(pgliteDir())
  await pglite.waitReady
  holder.driver = 'pglite'
  return drizzle(pglite, { schema }) as unknown as Db
}

export async function getDb(): Promise<Db> {
  if (!holder.db) holder.db = await initialise()
  return holder.db
}

/** Node-only handle for the migration runner. */
export async function rawClient(): Promise<{
  exec: (sql: string) => Promise<unknown>
  query: <T = Record<string, unknown>>(sql: string) => Promise<T[]>
  close: () => Promise<void>
}> {
  const url = process.env.DATABASE_URL
  if (url) {
    const postgres = (await import('postgres')).default
    const client = postgres(url, { max: 1, prepare: false, onnotice: () => {} })
    return {
      exec: async (q: string) => client.unsafe(q),
      query: async <T,>(q: string) => (await client.unsafe(q)) as unknown as T[],
      close: async () => {
        await client.end({ timeout: 5 })
      },
    }
  }
  const { PGlite } = await import('@electric-sql/pglite')
  const pglite = new PGlite(pgliteDir())
  await pglite.waitReady
  return {
    exec: async (q: string) => pglite.exec(q),
    query: async <T,>(q: string) => {
      const res = await pglite.query<T>(q)
      return res.rows
    },
    close: async () => {
      await pglite.close()
    },
  }
}

/* Request-scoped actor id so audit events know who triggered them. */
export const requestContext = new AsyncLocalStorage<{ actor: string }>()

export function actor(): string {
  return requestContext.getStore()?.actor ?? 'system'
}
