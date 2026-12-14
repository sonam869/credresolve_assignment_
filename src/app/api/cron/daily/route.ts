import { NextResponse } from 'next/server'
import { runFollowUps } from '@/lib/agent/followup'
import { generateDailyReport } from '@/lib/agent/report'
import { authorised } from '@/lib/cron-auth'

export const runtime = 'nodejs'
export const maxDuration = 300

/**
 * Combined daily job.
 *
 * The 15-minute follow-up cadence is the design; a Vercel Hobby account only
 * permits daily cron jobs, so both tasks are consolidated here rather than
 * shipped broken. On Pro, point vercel.json back at /api/cron/followups
 * (`*\/15 * * * *`) and /api/cron/report (`30 2 * * *`) and delete this route.
 */
export async function POST(req: Request) {
  if (!authorised(req)) return NextResponse.json({ error: 'unauthorised' }, { status: 401 })

  const startedAt = Date.now()
  const results: Record<string, unknown> = {}

  try {
    results.followUps = await runFollowUps({ limit: 200 })
  } catch (err) {
    // One failing task must not prevent the other from running.
    results.followUpsError = err instanceof Error ? err.message : String(err)
    console.error('[cron/daily] follow-ups failed', err)
  }

  try {
    const report = await generateDailyReport()
    results.report = {
      reportDate: report.reportDate,
      actions: report.actions.length,
      delivered: report.delivery.ok,
      deliveryNote: report.delivery.reason,
    }
  } catch (err) {
    results.reportError = err instanceof Error ? err.message : String(err)
    console.error('[cron/daily] report failed', err)
  }

  results.durationMs = Date.now() - startedAt
  return NextResponse.json(results)
}

export async function GET(req: Request) {
  return POST(req)
}
