import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { rawClient } from '../src/db/client'

const DIR = join(process.cwd(), 'src', 'db', 'migrations')

async function main() {
  const client = await rawClient()
  try {
    await client.exec(
      `create table if not exists _migrations (name text primary key, applied_at timestamptz not null default now());`,
    )
    const done = new Set<string>()
    const applied = await client.query<{ name: string }>(`select name from _migrations`)
    for (const r of applied) done.add(r.name)

    const files = readdirSync(DIR)
      .filter((f) => f.endsWith('.sql'))
      .sort()

    for (const file of files) {
      if (done.has(file)) {
        console.log(`skip  ${file}`)
        continue
      }
      const sql = readFileSync(join(DIR, file), 'utf8')
      const statements = sql
        .split('--> statement-breakpoint')
        .map((s) => s.trim())
        .filter(Boolean)
      for (const stmt of statements) {
        await client.exec(stmt.endsWith(';') ? stmt : `${stmt};`)
      }
      await client.exec(`insert into _migrations (name) values ('${file}') on conflict do nothing;`)
      console.log(`apply ${file} (${statements.length} statements)`)
    }
    console.log('migrations complete')
  } finally {
    await client.close()
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
