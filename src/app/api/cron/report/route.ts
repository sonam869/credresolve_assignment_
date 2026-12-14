import { NextResponse } from 'next/server'
import { generateDailyReport } from '@/lib/agent/report'
import { authorised } from '@/lib/cron-auth'

export const runtime = 'nodejs'
export const maxDuration = 300

export async function POST(req: Request) {
  if (!authorised(req)) return NextResponse.json({ error: 'unauthorised' }, { status: 401 })
  const date = new URL(req.url).searchParams.get('date') ?? undefined
  const result = await generateDailyReport(date)
  return NextResponse.json({
    reportId: result.reportId,
    reportDate: result.reportDate,
    narrative: result.narrative,
    actions: result.actions,
    delivery: result.delivery,
    metrics: result.metrics,
  })
}

export async function GET(req: Request) {
  return POST(req)
}
