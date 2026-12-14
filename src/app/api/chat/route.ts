import { NextResponse } from 'next/server'
import { ensureConversation, ensureLead, runTurn } from '@/lib/agent/engine'

export const runtime = 'nodejs'
export const maxDuration = 60

export async function POST(req: Request) {
  let body: {
    leadId?: string
    conversationId?: string
    message?: string
    channel?: string
    name?: string
    email?: string
  }
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'invalid json' }, { status: 400 })
  }

  const message = (body.message ?? '').trim()
  if (!message) return NextResponse.json({ error: 'message required' }, { status: 400 })
  if (message.length > 2000) return NextResponse.json({ error: 'message too long' }, { status: 413 })

  try {
    const lead = await ensureLead({ leadId: body.leadId, name: body.name, email: body.email, source: 'web' })
    const conversation =
      body.conversationId && body.conversationId !== ''
        ? { id: body.conversationId }
        : await ensureConversation(lead.id, body.channel ?? 'web')

    const result = await runTurn({
      leadId: lead.id,
      conversationId: conversation.id,
      message,
      channel: body.channel ?? 'web',
    })

    return NextResponse.json({
      ...result,
      conversationId: conversation.id,
    })
  } catch (err) {
    console.error('[api/chat]', err)
    return NextResponse.json(
      { error: 'agent_error', message: err instanceof Error ? err.message : 'unknown' },
      { status: 500 },
    )
  }
}
