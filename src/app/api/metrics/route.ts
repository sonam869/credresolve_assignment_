import { NextResponse } from 'next/server'
import { computeMetrics } from '@/lib/agent/report'

export const runtime = 'nodejs'

export async function GET(req: Request) {
  const raw = new URL(req.url).searchParams.get('days')
  const days = raw === null ? 7 : Number(raw)
  // NaN reached new Date() as an invalid time and surfaced as a 500. Bad input
  // is the caller's problem, so answer 400 and say what is allowed.
  if (!Number.isFinite(days) || days < 1 || days > 365) {
    return NextResponse.json(
      { error: 'invalid_days', message: 'days must be a number between 1 and 365' },
      { status: 400 },
    )
  }
  const from = new Date(Date.now() - days * 86_400_000)
  const metrics = await computeMetrics(from, new Date())
  return NextResponse.json(metrics)
}
