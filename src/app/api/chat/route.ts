import { NextResponse } from 'next/server'
import { ensureConversation, ensureLead, runTurn } from '@/lib/agent/engine'
import { getDb, schema } from '@/db/client'
import { eq } from 'drizzle-orm'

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

    // A caller-supplied conversationId must exist AND belong to this lead.
    // Trusting it produced a 500 with the failing SQL and its parameters in the
    // response body, and let anyone append messages to another customer's thread.
    let conversationId: string
    if (body.conversationId) {
      const db = await getDb()
      const [existing] = await db
        .select()
        .from(schema.conversations)
        .where(eq(schema.conversations.id, body.conversationId))
        .limit(1)
      if (!existing || existing.leadId !== lead.id) {
        return NextResponse.json({ error: 'conversation_not_found' }, { status: 404 })
      }
      conversationId = existing.id
    } else {
      conversationId = (await ensureConversation(lead.id, body.channel ?? 'web')).id
    }

    const result = await runTurn({
      leadId: lead.id,
      conversationId,
      message,
      channel: body.channel ?? 'web',
    })

    return NextResponse.json({ ...result, conversationId })
  } catch (err) {
    // Log the detail, return a reference. Internal errors and SQL parameters
    // must never reach a public widget.
    const ref = crypto.randomUUID().slice(0, 8)
    console.error(`[api/chat] ref=${ref}`, err)
    return NextResponse.json({ error: 'agent_error', ref }, { status: 500 })
  }
}
