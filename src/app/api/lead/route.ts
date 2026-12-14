import { NextResponse } from 'next/server'
import { ensureConversation, ensureLead } from '@/lib/agent/engine'
import { getDb, schema } from '@/db/client'
import { desc } from 'drizzle-orm'

export const runtime = 'nodejs'

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}))
  const lead = await ensureLead({ name: body.name, email: body.email, phone: body.phone, source: body.source ?? 'web' })
  const conv = await ensureConversation(lead.id, 'web')
  return NextResponse.json({ leadId: lead.id, conversationId: conv.id, lead })
}

export async function GET() {
  const db = await getDb()
  const rows = await db.select().from(schema.leads).orderBy(desc(schema.leads.updatedAt)).limit(50)
  return NextResponse.json({ leads: rows })
}
