import { config } from './config'

/**
 * Vercel cron calls carry the secret as a bearer token. In local development
 * the check is skipped so `npm run followups` behaves like the deployed job.
 */
export function authorised(req: Request): boolean {
  if (process.env.NODE_ENV !== 'production') return true
  const header = req.headers.get('authorization') ?? ''
  const token = header.replace(/^Bearer\s+/i, '')
  if (token && token === config.cronSecret) return true
  const url = new URL(req.url)
  return url.searchParams.get('secret') === config.cronSecret
}
