/**
 * Loads .env for non-Next entrypoints (scripts, evals, cron runners).
 * Next.js loads .env itself, so this only ever fills gaps and never overrides
 * an already-set variable.
 */
import { existsSync, readFileSync } from 'node:fs'

let loaded = false

export function loadEnv(file = '.env') {
  if (loaded || typeof window !== 'undefined') return
  loaded = true
  if (!existsSync(file)) return
  const text = readFileSync(file, 'utf8')
  for (const raw of text.split('\n')) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const eq = line.indexOf('=')
    if (eq <= 0) continue
    const key = line.slice(0, eq).trim()
    let value = line.slice(eq + 1).trim()
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1)
    }
    if (process.env[key] === undefined) process.env[key] = value
  }
}

loadEnv()
