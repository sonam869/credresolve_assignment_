import { NextResponse } from 'next/server'
import { resetTransactionalData, seedHistoricalLeads, seedScenario } from '@/lib/demo'

export const runtime = 'nodejs'
export const maxDuration = 120

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}))
  try {
    if (body.action === 'scenario') {
      return NextResponse.json(await seedScenario(String(body.code)))
    }
    if (body.action === 'history') {
      return NextResponse.json(await seedHistoricalLeads())
    }
    if (body.action === 'reset') {
      return NextResponse.json(await resetTransactionalData())
    }
    return NextResponse.json({ error: 'unknown action' }, { status: 400 })
  } catch (err) {
    const ref = crypto.randomUUID().slice(0, 8)
    console.error(`[api/demo] ref=${ref}`, err)
    return NextResponse.json({ error: 'demo_failed', ref }, { status: 500 })
  }
}
