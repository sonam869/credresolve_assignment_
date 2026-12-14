import { asc, desc, eq } from 'drizzle-orm'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { getDb, schema } from '@/db/client'
import { Shell, SectionHead } from '@/components/Shell'
import { STAGE_LABELS } from '@/lib/agent/stages'

export const dynamic = 'force-dynamic'

const inr = (n: number) => '₹' + Math.round(n).toLocaleString('en-IN')

export default async function LeadPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const db = await getDb()

  const [lead] = await db.select().from(schema.leads).where(eq(schema.leads.id, id)).limit(1)
  if (!lead) notFound()

  const convs = await db
    .select()
    .from(schema.conversations)
    .where(eq(schema.conversations.leadId, id))
    .orderBy(asc(schema.conversations.startedAt))

  const msgs = convs.length
    ? await db
        .select()
        .from(schema.messages)
        .orderBy(asc(schema.messages.createdAt))
        .then((all) => all.filter((m) => convs.some((c) => c.id === m.conversationId)))
    : []

  const turns = await db
    .select()
    .from(schema.turns)
    .where(eq(schema.turns.leadId, id))
    .orderBy(desc(schema.turns.createdAt))
    .limit(20)

  const disp = await db
    .select()
    .from(schema.dispositions)
    .where(eq(schema.dispositions.leadId, id))
    .orderBy(desc(schema.dispositions.createdAt))

  const fus = await db.select().from(schema.followUps).where(eq(schema.followUps.leadId, id)).orderBy(desc(schema.followUps.scheduledFor))
  const evs = await db.select().from(schema.events).where(eq(schema.events.leadId, id)).orderBy(desc(schema.events.createdAt)).limit(20)
  const cbs = await db.select().from(schema.callbacks).where(eq(schema.callbacks.leadId, id))

  const q = (lead.qualification ?? {}) as Record<string, unknown>
  const mem = lead.memory ?? {}
  const totalCost = turns.reduce((s, t) => s + Number(t.costUsd), 0)
  const ungrounded = turns.filter((t) => !t.grounded).length

  return (
    <Shell active="dashboard">
      <div className="flex flex-wrap items-baseline justify-between gap-[var(--space-s)]">
        <div>
          <Link href="/ops" className="eyebrow">
            ← dashboard
          </Link>
          <h1 className="mt-[2px] text-[var(--step-3)]">{lead.name ?? lead.email ?? lead.id.slice(0, 8)}</h1>
          <p className="mt-[2px] text-[var(--step--1)] text-[var(--ink-2)]">
            {lead.email ?? 'no email'} · {lead.city ?? 'unknown city'} · source {lead.source}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-[var(--space-3xs)]">
          <span className="tag" data-tone={['booked', 'enrolled'].includes(lead.stage) ? 'accent' : lead.stage === 'escalated' ? 'warn' : lead.optedOut ? 'danger' : undefined}>
            {STAGE_LABELS[lead.stage as keyof typeof STAGE_LABELS] ?? lead.stage}
          </span>
          <span className="tag">owner {lead.owner}</span>
          <span className="tag">attempts {lead.attempts}</span>
          {lead.optedOut && <span className="tag" data-tone="danger">opted out</span>}
        </div>
      </div>

      <div className="mt-[var(--space-m)] grid gap-[var(--space-m)] lg:grid-cols-[1.35fr_1fr]">
        <section>
          <SectionHead title="Transcript" note={`${convs.length} conversation${convs.length === 1 ? '' : 's'}`} />
          <div className="panel max-h-[560px] space-y-[var(--space-xs)] overflow-y-auto px-[var(--space-s)] py-[var(--space-s)]">
            {convs.map((c) => (
              <div key={c.id}>
                <p className="eyebrow">
                  {c.channel} · {new Date(c.startedAt).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })} · {c.status}
                </p>
                <div className="mt-[var(--space-2xs)] space-y-[var(--space-2xs)]">
                  {msgs
                    .filter((m) => m.conversationId === c.id)
                    .map((m) => (
                      <div key={m.id} className={m.role === 'user' ? 'flex justify-end' : ''}>
                        <div
                          className="max-w-[85%] whitespace-pre-wrap px-[var(--space-2xs)] py-[3px] text-[var(--step--1)]"
                          style={{
                            background: m.role === 'user' ? 'color-mix(in srgb, var(--accent) 10%, var(--surface-2))' : 'var(--surface-2)',
                            border: 'var(--border)',
                            borderRadius: 'var(--radius)',
                          }}
                        >
                          {m.content}
                        </div>
                      </div>
                    ))}
                </div>
              </div>
            ))}
            {msgs.length === 0 && <p className="text-[var(--step--1)] text-[var(--ink-3)]">No messages yet.</p>}
          </div>

          <div className="mt-[var(--space-m)]">
            <SectionHead title="Model trace" note={`${ungrounded} ungrounded · $${totalCost.toFixed(5)}`} />
            <div className="panel overflow-x-auto">
              <table className="data">
                <thead>
                  <tr>
                    <th>when</th>
                    <th>model</th>
                    <th>tokens</th>
                    <th className="text-right">latency</th>
                    <th className="text-right">cost</th>
                    <th>grounding</th>
                    <th>tools</th>
                  </tr>
                </thead>
                <tbody>
                  {turns.map((t) => (
                    <tr key={t.id}>
                      <td className="num">{new Date(t.createdAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</td>
                      <td className="text-[var(--ink-3)]">{t.model.split('/').pop()}</td>
                      <td className="num">
                        {t.promptTokens}/{t.completionTokens}
                      </td>
                      <td className="num text-right">{t.latencyMs}ms</td>
                      <td className="num text-right">${Number(t.costUsd).toFixed(5)}</td>
                      <td>
                        <span className="tag" data-tone={t.grounded ? 'accent' : 'danger'}>
                          {t.grounded ? 'grounded' : (t.violation ?? 'ungrounded')}
                        </span>
                        {t.repaired && <span className="tag ml-[2px]">corrected</span>}
                      </td>
                      <td className="truncate text-[var(--ink-3)]">{t.toolCalls.join(', ') || '—'}</td>
                    </tr>
                  ))}
                  {turns.length === 0 && (
                    <tr>
                      <td colSpan={7} className="text-[var(--ink-3)]">
                        no turns recorded
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        <section className="space-y-[var(--space-m)]">
          <div>
            <SectionHead title="Qualification" />
            <div className="panel px-[var(--space-xs)] py-[var(--space-xs)]">
              <table className="data">
                <tbody>
                  {Object.entries(q).map(([k, v]) => (
                    <tr key={k}>
                      <td style={{ paddingLeft: 0 }} className="text-[var(--ink-3)]">
                        {k}
                      </td>
                      <td className="text-right" style={{ paddingRight: 0 }}>
                        {Array.isArray(v) ? v.join('; ') : String(v)}
                      </td>
                    </tr>
                  ))}
                  {Object.keys(q).length === 0 && (
                    <tr>
                      <td className="text-[var(--ink-3)]" style={{ paddingLeft: 0 }}>
                        nothing captured
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div>
            <SectionHead title="Memory" />
            <div className="panel px-[var(--space-xs)] py-[var(--space-xs)] text-[var(--step--1)] text-[var(--ink-2)]">
              <p>
                <span className="text-[var(--ink-3)]">objections: </span>
                {mem.objections?.join(', ') || 'none'}
              </p>
              <p>
                <span className="text-[var(--ink-3)]">programmes: </span>
                {mem.productsDiscussed?.join(', ') || 'none'}
              </p>
              <p>
                <span className="text-[var(--ink-3)]">consent: </span>
                {JSON.stringify(lead.consent)}
              </p>
              <p>
                <span className="text-[var(--ink-3)]">next action: </span>
                {lead.nextActionAt ? new Date(lead.nextActionAt).toLocaleString('en-IN') : '—'}
              </p>
            </div>
          </div>

          {cbs.length > 0 && (
            <div>
              <SectionHead title="Booked sessions" />
              <div className="panel overflow-hidden">
                <table className="data">
                  <tbody>
                    {cbs.map((c) => (
                      <tr key={c.id}>
                        <td style={{ paddingLeft: 0 }} className="num">
                          {new Date(c.slotStart).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                        </td>
                        <td className="text-right" style={{ paddingRight: 0 }}>
                          {c.status}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div>
            <SectionHead title="Dispositions" note={`${disp.length}`} />
            <div className="panel overflow-hidden">
              <table className="data">
                <tbody>
                  {disp.map((d) => (
                    <tr key={d.id}>
                      <td style={{ paddingLeft: 0 }}>{d.code}</td>
                      <td className="text-[var(--ink-3)]">{d.intent}</td>
                      <td className="truncate text-right" style={{ paddingRight: 0 }}>
                        {d.objections.join(', ') || '—'}
                      </td>
                    </tr>
                  ))}
                  {disp.length === 0 && (
                    <tr>
                      <td className="text-[var(--ink-3)]" style={{ paddingLeft: 0 }}>
                        none
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div>
            <SectionHead title="Follow-ups" note={`${fus.length}`} />
            <div className="panel overflow-hidden">
              <table className="data">
                <tbody>
                  {fus.map((f) => (
                    <tr key={f.id}>
                      <td style={{ paddingLeft: 0 }} className="num">
                        {new Date(f.scheduledFor).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                      </td>
                      <td>{f.channel}</td>
                      <td className="text-right" style={{ paddingRight: 0 }}>
                        <span className="tag" data-tone={f.status === 'sent' ? 'accent' : f.status === 'blocked' ? 'danger' : undefined}>
                          {f.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                  {fus.length === 0 && (
                    <tr>
                      <td className="text-[var(--ink-3)]" style={{ paddingLeft: 0 }}>
                        none queued
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div>
            <SectionHead title="Events" note={`${evs.length}`} />
            <div className="panel px-[var(--space-xs)] py-[var(--space-xs)]">
              <ul className="space-y-[2px] font-mono text-[0.6875rem] text-[var(--ink-2)]">
                {evs.map((e) => (
                  <li key={e.id}>
                    {new Date(e.createdAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })} {e.type}
                  </li>
                ))}
                {evs.length === 0 && <li className="text-[var(--ink-3)]">none</li>}
              </ul>
            </div>
          </div>
        </section>
      </div>
    </Shell>
  )
}
