import Link from 'next/link'
import { desc } from 'drizzle-orm'
import { getDb, schema } from '@/db/client'
import { computeMetrics } from '@/lib/agent/report'
import { Shell, SectionHead, Stat } from '@/components/Shell'
import { conversion } from '@/content/business'
import { STAGE_LABELS } from '@/lib/agent/stages'

export const dynamic = 'force-dynamic'

const inr = (n: number) => '₹' + Math.round(n).toLocaleString('en-IN')

/** Truncates on a sentence or word boundary - never mid-word. */
function clip(text: string, max: number): string {
  if (text.length <= max) return text
  const cut = text.slice(0, max)
  const lastStop = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('? '), cut.lastIndexOf('! '))
  if (lastStop > max * 0.45) return cut.slice(0, lastStop + 1)
  const lastSpace = cut.lastIndexOf(' ')
  return cut.slice(0, lastSpace > 0 ? lastSpace : max) + '…'
}

function ago(d: Date | null) {
  if (!d) return '—'
  const mins = Math.round((Date.now() - d.getTime()) / 60000)
  if (mins < 60) return `${mins}m ago`
  if (mins < 1440) return `${Math.round(mins / 60)}h ago`
  return `${Math.round(mins / 1440)}d ago`
}

export default async function Dashboard() {
  const db = await getDb()
  const metrics = await computeMetrics(new Date(Date.now() - 7 * 86_400_000), new Date())
  const leads = await db.select().from(schema.leads).orderBy(desc(schema.leads.updatedAt)).limit(14)
  const reports = await db.select().from(schema.reports).orderBy(desc(schema.reports.createdAt)).limit(1)
  const report = reports[0]
  const followUps = await db.select().from(schema.followUps).orderBy(desc(schema.followUps.createdAt)).limit(6)

  const booked = metrics.conversions.counsellingBooked
  const leadToBooked = metrics.conversions.leadToCounsellingPct ?? 0
  const targetGap = leadToBooked - conversion.targets.leadToCounselling * 100

  const maxFunnel = Math.max(1, ...metrics.funnel.map((f) => f.count))

  return (
    <Shell active="dashboard">
      <div className="mb-[var(--space-s)] flex flex-wrap items-baseline justify-between gap-[var(--space-2xs)]">
        <h1 className="text-[var(--step-2)]">Sales floor</h1>
        <span className="eyebrow">
          {new Date().toLocaleDateString('en-IN', { weekday: 'short', day: '2-digit', month: 'short' })} · 7-day
          window
        </span>
      </div>
      <div className="grid grid-cols-2 gap-[var(--space-2xs)] md:grid-cols-4">
        <Stat label="Leads (7d)" value={String(metrics.leads.total)} sub={`${metrics.leads.newInWindow} new in window`} />
        <Stat
          label="Counselling booked"
          value={String(booked)}
          sub={`target ${conversion.targets.leadToCounselling * 100}% · actual ${leadToBooked}%`}
          tone={targetGap >= 0 ? 'accent' : 'warn'}
        />
        <Stat label="Admissions" value={String(metrics.conversions.admissions)} sub="token fee or loan sanctioned" tone="accent" />
        <Stat
          label="Ungrounded answers"
          value={`${metrics.ai.ungroundedRatePct}%`}
          sub={`${metrics.ai.repairedTurns} corrected · ${metrics.ai.degradedTurns} degraded`}
          tone={metrics.ai.ungroundedRatePct > 2 ? 'danger' : undefined}
        />
      </div>

      <div className="mt-[var(--space-m)] grid gap-[var(--space-m)] lg:grid-cols-[1.15fr_1fr]">
        <section className="min-w-0">
          <SectionHead title="Funnel" note="reach reconstructed per lead" />
          <div className="panel px-[var(--space-s)] py-[var(--space-xs)]">
            {metrics.funnel.map((f) => (
              <div
                key={f.stage}
                className="grid grid-cols-[1fr_44px] items-center gap-[var(--space-2xs)] py-[3px] sm:grid-cols-[132px_1fr_52px_48px]"
              >
                <span className="text-[var(--step--1)] text-[var(--ink-2)]">{f.label}</span>
                <div className="hidden h-[9px] sm:block" style={{ background: 'var(--surface-2)' }}>
                  <div
                    className="h-full"
                    style={{
                      width: `${Math.max(2, (f.count / maxFunnel) * 100)}%`,
                      background: f.stage === 'booked' || f.stage === 'enrolled' ? 'var(--accent)' : 'var(--ink-3)',
                    }}
                  />
                </div>
                <span className="num text-right text-[var(--step--1)]">{f.count}</span>
                <span className="hidden text-right text-[0.6875rem] text-[var(--ink-3)] sm:block num">
                  {f.conversionFromPrevious === null ? '—' : `${f.conversionFromPrevious}%`}
                </span>
              </div>
            ))}
          </div>

          <div className="mt-[var(--space-m)] grid grid-cols-1 gap-[var(--space-2xs)] sm:grid-cols-2">
            <div className="panel overflow-hidden px-[var(--space-xs)] py-[var(--space-xs)]">
              <p className="eyebrow">objections raised</p>
              <table className="data mt-[var(--space-3xs)] table-fixed">
                <tbody>
                  {metrics.objections.slice(0, 6).map((o) => (
                    <tr key={o.code}>
                      <td style={{ paddingLeft: 0 }}>{o.code}</td>
                      <td className="num text-right" style={{ paddingRight: 0 }}>
                        {o.count}
                      </td>
                    </tr>
                  ))}
                  {metrics.objections.length === 0 && (
                    <tr>
                      <td style={{ paddingLeft: 0 }} className="text-[var(--ink-3)]">
                        none recorded
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <div className="panel overflow-hidden px-[var(--space-xs)] py-[var(--space-xs)]">
              <p className="eyebrow">product demand</p>
              <table className="data mt-[var(--space-3xs)] table-fixed">
                <tbody>
                  {metrics.productDemand.slice(0, 6).map((p) => (
                    <tr key={p.product}>
                      <td style={{ paddingLeft: 0 }} className="truncate">
                        {p.product}
                      </td>
                      <td className="num text-right" style={{ paddingRight: 0 }}>
                        {p.mentions}
                      </td>
                    </tr>
                  ))}
                  {metrics.productDemand.length === 0 && (
                    <tr>
                      <td style={{ paddingLeft: 0 }} className="text-[var(--ink-3)]">
                        none recorded
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="mt-[var(--space-m)] panel px-[var(--space-xs)] py-[var(--space-xs)]">
            <div className="flex items-baseline justify-between">
              <p className="eyebrow">ai performance</p>
              <span className="tag">{metrics.ai.p50LatencyMs}ms p50</span>
            </div>
            <div className="mt-[var(--space-2xs)] grid grid-cols-2 gap-x-[var(--space-s)] gap-y-[2px] text-[var(--step--1)] md:grid-cols-3">
              <Row k="p95 latency" v={`${metrics.ai.p95LatencyMs}ms`} />
              <Row k="turns" v={String(metrics.interactions.turns)} />
              <Row k="cost / turn" v={`$${metrics.ai.costPerTurnUsd.toFixed(5)}`} />
              <Row k="total cost" v={`$${metrics.ai.totalCostUsd.toFixed(4)}`} />
              <Row k="cost / conv" v={`$${metrics.ai.costPerConversationUsd.toFixed(5)}`} />
              <Row k="retried" v={String(metrics.ai.retriedTurns)} />
            </div>
          </div>
        </section>

        <section className="min-w-0">
          <SectionHead title="Latest automated report" note={report ? report.reportDate : 'none yet'} />
          <div className="panel px-[var(--space-s)] py-[var(--space-xs)]">
            {report ? (
              <>
                <p className="whitespace-pre-wrap text-[var(--step--1)] leading-[1.55] text-[var(--ink-2)]">
                  {clip(report.narrative, 620)}
                </p>
                <div className="rule mt-[var(--space-xs)] pt-[var(--space-2xs)]">
                  <p className="eyebrow">recommended actions</p>
                  <ol className="mt-[var(--space-3xs)] space-y-[3px] text-[var(--step--1)] text-[var(--ink-2)]">
                    {report.actions.slice(0, 3).map((a, i) => (
                      <li key={i} className="flex gap-[var(--space-2xs)]">
                        <span className="num text-[var(--ink-3)]">{i + 1}.</span>
                        <span>{a}</span>
                      </li>
                    ))}
                  </ol>
                </div>
                <Link href="/ops/reports" className="tag mt-[var(--space-xs)] inline-flex">
                  open reports →
                </Link>
              </>
            ) : (
              <p className="text-[var(--step--1)] text-[var(--ink-3)]">
                No report generated yet. Run <code className="num">POST /api/cron/report</code> or press
                &ldquo;generate report&rdquo; in the console.
              </p>
            )}
          </div>

          <div className="mt-[var(--space-m)]">
            <SectionHead title="Follow-up queue" note={`${metrics.followUps.scheduled} scheduled`} />
            <div className="panel overflow-hidden">
              <table className="data">
                <thead>
                  <tr>
                    <th>when</th>
                    <th>channel</th>
                    <th>status</th>
                    <th>reason</th>
                  </tr>
                </thead>
                <tbody>
                  {followUps.map((f) => (
                    <tr key={f.id}>
                      <td className="num">{new Date(f.scheduledFor).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}</td>
                      <td>{f.channel}</td>
                      <td>
                        <span
                          className="tag"
                          data-tone={f.status === 'sent' ? 'accent' : f.status === 'blocked' ? 'danger' : undefined}
                        >
                          {f.status}
                        </span>
                      </td>
                      <td className="truncate">{f.blockedReason ?? f.reason}</td>
                    </tr>
                  ))}
                  {followUps.length === 0 && (
                    <tr>
                      <td colSpan={4} className="text-[var(--ink-3)]">
                        Nothing queued.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </div>

      <div className="mt-[var(--space-m)]">
        <SectionHead title="Leads" note="most recently touched" />
        <div className="panel overflow-x-auto">
          <table className="data">
            <thead>
              <tr>
                <th>lead</th>
                <th>stage</th>
                <th>budget</th>
                <th>objections</th>
                <th>attempts</th>
                <th>last touch</th>
                <th>source</th>
              </tr>
            </thead>
            <tbody>
              {leads.map((l) => (
                <tr key={l.id}>
                  <td>
                    <Link href={`/ops/leads/${l.id}`} className="underline underline-offset-4">
                      {l.name ?? l.email ?? l.id.slice(0, 8)}
                    </Link>
                  </td>
                  <td>
                    <span
                      className="tag"
                      data-tone={
                        l.stage === 'booked' || l.stage === 'enrolled'
                          ? 'accent'
                          : l.stage === 'opted_out' || l.stage === 'lost'
                            ? 'danger'
                            : l.stage === 'escalated'
                              ? 'warn'
                              : undefined
                      }
                    >
                      {STAGE_LABELS[l.stage as keyof typeof STAGE_LABELS] ?? l.stage}
                    </span>
                  </td>
                  <td className="num">{l.qualification?.budgetInr ? inr(l.qualification.budgetInr) : '—'}</td>
                  <td className="truncate">{l.memory?.objections?.join(', ') || '—'}</td>
                  <td className="num">{l.attempts}</td>
                  <td className="num">{ago(l.lastContactAt)}</td>
                  <td className="text-[var(--ink-3)]">{l.source}</td>
                </tr>
              ))}
              {leads.length === 0 && (
                <tr>
                  <td colSpan={7} className="text-[var(--ink-3)]">
                    No leads yet. Open the console and seed a scenario.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </Shell>
  )
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex items-baseline justify-between gap-[var(--space-2xs)]">
      <span className="text-[var(--ink-3)]">{k}</span>
      <span className="num">{v}</span>
    </div>
  )
}
