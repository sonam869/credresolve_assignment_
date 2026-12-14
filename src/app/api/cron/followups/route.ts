import { NextResponse } from 'next/server'
import { runFollowUps } from '@/lib/agent/followup'
import { authorised } from '@/lib/cron-auth'

export const runtime = 'nodejs'
export const maxDuration = 300

export async function POST(req: Request) {
  if (!authorised(req)) return NextResponse.json({ error: 'unauthorised' }, { status: 401 })
  const dryRun = new URL(req.url).searchParams.get('dryRun') === '1'
  const result = await runFollowUps({ dryRun })
  return NextResponse.json(result)
}

export async function GET(req: Request) {
  return POST(req)
}
