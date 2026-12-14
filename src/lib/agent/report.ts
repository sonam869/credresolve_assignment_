import { and, gte, lte } from 'drizzle-orm'
import { getDb, schema } from '@/db/client'
import { config } from '../config'
import { llm } from '../llm'
import { sendEmail } from './followup'
import { moneyTokens } from '../rag'
import { STAGE_LABELS } from './stages'

/**
 * Reporting layer.
 *
 * Two stages on purpose: deterministic SQL aggregates first, then a narrative
 * pass over those numbers. The model never computes a metric - it only
 * interprets numbers that were already calculated - so a report cannot
 * hallucinate a conversion rate.
 */

export type Metrics = {
  window: { from: string; to: string; days: number }
  leads: { total: number; newInWindow: number; byStage: Record<string, number>; optedOut: number; escalated: number }
  funnel: { stage: string; label: string; count: number; conversionFromPrevious: number | null }[]
  interactions: { turns: number; conversations: number; messages: number }
  ai: {
    p50LatencyMs: number
    p95LatencyMs: number
    avgLatencyMs: number
    totalCostUsd: number
    costPerTurnUsd: number
    costPerConversationUsd: number
    ungroundedTurns: number
    ungroundedRatePct: number
    repairedTurns: number
    degradedTurns: number
  retriedTurns: number
    modelMix: Record<string, number>
    byRole: Record<string, { turns: number; costUsd: number; avgLatencyMs: number }>
  }
  dispositions: { code: string; count: number }[]
  objections: { code: string; count: number }[]
  productDemand: { product: string; mentions: number }[]
  lost: { reason: string; count: number }[]
  followUps: { sent: number; blocked: number; scheduled: number; cancelled: number; blockedReasons: Record<string, number> }
  conversions: { counsellingBooked: number; admissions: number; leadToCounsellingPct: number | null }
}

const pct = (a: number, b: number) => (b > 0 ? Number(((a / b) * 100).toFixed(1)) : null)

export function percentile(values: number[], p: number): number {
  if (!values.length) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))
  return Math.round(sorted[idx])
}

export async function computeMetrics(from: Date, to: Date): Promise<Metrics> {
  const db = await getDb()
  const inWindow = (d: Date | null) => (d ? d >= from && d <= to : false)

  const [leads, conversations, messages, turns, dispositions, followUps, callbacks] = await Promise.all([
    db.select().from(schema.leads),
    db.select().from(schema.conversations),
    db.select().from(schema.messages),
    db.select().from(schema.turns),
    db.select().from(schema.dispositions),
    db.select().from(schema.followUps),
    db.select().from(schema.callbacks),
  ])

  const byStage: Record<string, number> = {}
  for (const l of leads) byStage[l.stage] = (byStage[l.stage] ?? 0) + 1

  // Funnel reach is reconstructed per lead from two kinds of evidence: the
  // current stage, and any disposition that proves a stage was hit earlier.
  // A snapshot of current stage alone undercounts, because a lead who was
  // pitched and then went quiet currently sits at "nurture".
  const order = ['new', 'engaged', 'qualified', 'pitched', 'booked', 'enrolled']
  const INTENT_REACH: Record<string, number> = {
    enquiry: 1,
    policy_question: 1,
    support: 1,
    qualify: 2,
    pricing: 3,
    comparison: 3,
    objection: 3,
    booking: 4,
    enroll: 5,
  }
  const reachByLead = new Map<string, number>()
  for (const d of dispositions) {
    const r = INTENT_REACH[d.intent] ?? 0
    reachByLead.set(d.leadId, Math.max(reachByLead.get(d.leadId) ?? 0, r))
  }
  for (const c of callbacks) reachByLead.set(c.leadId, Math.max(reachByLead.get(c.leadId) ?? 0, 4))

  const reachedCount = (stageIndex: number) =>
    leads.filter((l) => {
      const current = order.indexOf(l.stage)
      const evidenced = reachByLead.get(l.id) ?? 0
      const effective = Math.max(current >= 0 ? current : 0, evidenced)
      return effective >= stageIndex
    }).length

  const funnel = order.map((stage, i) => {
    const count = reachedCount(i)
    return {
      stage,
      label: STAGE_LABELS[stage as keyof typeof STAGE_LABELS] ?? stage,
      count,
      conversionFromPrevious: i === 0 ? null : pct(count, reachedCount(i - 1)),
    }
  })

  const windowTurns = turns.filter((t) => inWindow(t.createdAt))
  const latencies = windowTurns.map((t) => t.latencyMs).filter((n) => n > 0)
  const totalCost = windowTurns.reduce((s, t) => s + Number(t.costUsd), 0)
  const ungrounded = windowTurns.filter((t) => !t.grounded).length
  const repaired = windowTurns.filter((t) => t.repaired).length
  const degraded = windowTurns.filter((t) => t.error !== null).length
  const retried = windowTurns.filter((t) => t.attempt > 1).length

  const modelMix: Record<string, number> = {}
  const byRole: Record<string, { turns: number; costUsd: number; avgLatencyMs: number }> = {}
  for (const t of windowTurns) {
    modelMix[t.model] = (modelMix[t.model] ?? 0) + 1
    const r = (byRole[t.role] ??= { turns: 0, costUsd: 0, avgLatencyMs: 0 })
    r.turns++
    r.costUsd += Number(t.costUsd)
    r.avgLatencyMs += t.latencyMs
  }
  for (const r of Object.values(byRole)) r.avgLatencyMs = r.turns ? Math.round(r.avgLatencyMs / r.turns) : 0

  const dispCounts: Record<string, number> = {}
  const objCounts: Record<string, number> = {}
  const productCounts: Record<string, number> = {}
  for (const d of dispositions.filter((x) => inWindow(x.createdAt))) {
    dispCounts[d.code] = (dispCounts[d.code] ?? 0) + 1
    for (const o of d.objections ?? []) objCounts[o] = (objCounts[o] ?? 0) + 1
    for (const p of d.productsDiscussed ?? []) productCounts[p] = (productCounts[p] ?? 0) + 1
  }

  const lostCounts: Record<string, number> = {}
  for (const l of leads.filter((l) => l.stage === 'lost')) {
    const r = l.lostReason ?? 'not recorded'
    lostCounts[r] = (lostCounts[r] ?? 0) + 1
  }

  const fuInWindow = followUps.filter((f) => inWindow(f.createdAt) || inWindow(f.sentAt))
  const blockedReasons: Record<string, number> = {}
  for (const f of fuInWindow.filter((f) => f.status === 'blocked')) {
    const r = f.blockedReason ?? 'unknown'
    blockedReasons[r] = (blockedReasons[r] ?? 0) + 1
  }

  const booked = callbacks.filter((c) => inWindow(c.createdAt)).length
  const admissions = leads.filter((l) => inWindow(l.convertedAt)).length

  const sortedDisp = Object.entries(dispCounts).sort((a, b) => b[1] - a[1])
  const sortedObj = Object.entries(objCounts).sort((a, b) => b[1] - a[1])
  const sortedProducts = Object.entries(productCounts).sort((a, b) => b[1] - a[1])

  return {
    window: {
      from: from.toISOString(),
      to: to.toISOString(),
      days: Math.max(1, Math.round((to.getTime() - from.getTime()) / 86_400_000)),
    },
    leads: {
      total: leads.length,
      newInWindow: leads.filter((l) => inWindow(l.createdAt)).length,
      byStage,
      optedOut: leads.filter((l) => l.optedOut).length,
      escalated: leads.filter((l) => l.stage === 'escalated').length,
    },
    funnel,
    interactions: {
      turns: windowTurns.length,
      conversations: conversations.filter((c) => inWindow(c.startedAt)).length,
      messages: messages.filter((m) => inWindow(m.createdAt)).length,
    },
    ai: {
      p50LatencyMs: percentile(latencies, 50),
      p95LatencyMs: percentile(latencies, 95),
      avgLatencyMs: latencies.length ? Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length) : 0,
      totalCostUsd: Number(totalCost.toFixed(4)),
      costPerTurnUsd: windowTurns.length ? Number((totalCost / windowTurns.length).toFixed(5)) : 0,
      costPerConversationUsd: conversations.length
        ? Number((totalCost / conversations.length).toFixed(5))
        : 0,
      ungroundedTurns: ungrounded,
      ungroundedRatePct: pct(ungrounded, windowTurns.length) ?? 0,
      repairedTurns: repaired,
      degradedTurns: degraded,
      retriedTurns: retried,
      modelMix,
      byRole,
    },
    dispositions: sortedDisp.map(([code, count]) => ({ code, count })),
    objections: sortedObj.map(([code, count]) => ({ code, count })),
    productDemand: sortedProducts.map(([product, mentions]) => ({ product, mentions })),
    lost: Object.entries(lostCounts).map(([reason, count]) => ({ reason, count })),
    followUps: {
      sent: fuInWindow.filter((f) => f.status === 'sent').length,
      blocked: fuInWindow.filter((f) => f.status === 'blocked').length,
      scheduled: fuInWindow.filter((f) => f.status === 'scheduled').length,
      cancelled: fuInWindow.filter((f) => f.status === 'cancelled').length,
      blockedReasons,
    },
    conversions: {
      counsellingBooked: booked,
      admissions,
      leadToCounsellingPct: pct(booked, leads.length),
    },
  }
}

/**
 * The narrative is where a report stops being a dashboard. It is given the
 * computed metrics plus the business targets and asked for findings, not prose.
 */
export async function composeNarrative(m: Metrics): Promise<{ narrative: string; actions: string[]; costUsd: number; model: string }> {
  const slim = {
    window: m.window,
    funnel: m.funnel,
    leads: m.leads,
    conversions: m.conversions,
    ai: {
      p50LatencyMs: m.ai.p50LatencyMs,
      p95LatencyMs: m.ai.p95LatencyMs,
      costPerTurnUsd: m.ai.costPerTurnUsd,
      ungroundedRatePct: m.ai.ungroundedRatePct,
      degradedTurns: m.ai.degradedTurns,
    },
    dispositions: m.dispositions.slice(0, 8),
    objections: m.objections.slice(0, 8),
    productDemand: m.productDemand.slice(0, 5),
    lost: m.lost.slice(0, 6),
    followUps: m.followUps,
  }

  const res = await llm({
    role: 'judge',
    temperature: 0.3,
    maxTokens: 2000,
    jsonSchema: {
      name: 'management_report',
      schema: {
        type: 'object',
        properties: {
          narrative: { type: 'string' },
          actions: { type: 'array', items: { type: 'string' } },
        },
        required: ['narrative', 'actions'],
        additionalProperties: false,
      },
    },
    messages: [
      {
        role: 'system',
        content:
          'You are a sales operations analyst writing the daily management note for the head of admissions at an Indian upskilling company. You are direct and specific. You never restate every number. You name what changed, what is broken, and what to do about it. No filler, no praise.',
      },
      {
        role: 'user',
        content: `Metrics for the last ${m.window.days} day(s):

${JSON.stringify(slim, null, 1)}

Business context: target is 22% of leads to a booked counselling session and 31% of those to admission. The AI agent is expected to keep ungrounded-answer rate under 2%.

Write:
1. "narrative": three short paragraphs, maximum 170 words in total. Be economical - a clipped sentence is worse than a shorter one. (a) the single most important thing in this data, with the number that proves it. (b) the biggest problem, including anything suspicious - stalled follow-ups, a dominant objection, a funnel step that stopped converting, latency or cost drift. (c) what the pattern implies about demand or pitch.
2. "actions": 3-5 imperative recommendations, each specific enough to start today and each naming the metric it should move. No generic advice like "improve engagement".`,
      },
    ],
  })

  let narrative = ''
  let actions: string[] = []
  try {
    const parsed = JSON.parse(res.content ?? '{}')
    narrative = String(parsed.narrative ?? '')
    actions = Array.isArray(parsed.actions) ? parsed.actions.map(String) : []
  } catch {
    narrative = res.content ?? ''
  }
  // The narrative is emailed to management and shown on /ops, so it gets the
  // same treatment as a customer-facing reply: any number it states must come
  // from the metrics it was given. The model only *interprets* numbers; it never
  // computes them, so an unsourced figure is always an invention.
  const metricFigures = new Set<string>()
  const metricPercents = new Set<string>()
  for (const t of moneyTokens(JSON.stringify(slim))) if (t.startsWith('amt')) metricFigures.add(t)
  for (const t of moneyTokens(JSON.stringify(slim))) if (t.startsWith('num')) metricFigures.add(t)
  for (const m of JSON.stringify(slim).matchAll(/(\d{1,3}(?:\.\d+)?)\s*%/g)) metricPercents.add(m[1])
  // Allow any bare number that literally appears in the metrics payload.
  const rawNumbers = new Set((JSON.stringify(slim).match(/\d+(?:\.\d+)?/g) ?? []).map(String))

  narrative = narrative
    .split(/(?<=[.!?])\s+/)
    .filter((sentence) => {
      const figures = (sentence.match(/\d+(?:\.\d+)?/g) ?? []).map((n) => n.replace(/,/g, ''))
      return figures.every((n) => rawNumbers.has(n))
    })
    .join(' ')
  actions = actions.filter((a) => {
    const figures = (a.match(/\d+(?:\.\d+)?/g) ?? []).map((n) => n.replace(/,/g, ''))
    return figures.every((n) => rawNumbers.has(n))
  })

  // A completion that ran out of budget mid-sentence must not be published as
  // if it were finished prose.
  narrative = trimToSentence(narrative)
  if (!narrative) {
    narrative = `No narrative was generated for this window. Raw metrics: ${JSON.stringify(slim).slice(0, 400)}`
    actions = ['Investigate why the narrative step failed before trusting this report.']
  }
  return { narrative, actions, costUsd: res.costUsd, model: res.model }
}

/** Drops a trailing partial sentence, keeping complete ones. */
export function trimToSentence(text: string): string {
  const t = text.trim()
  if (!t) return t
  if (/[.!?]$/.test(t)) return t
  const cut = Math.max(t.lastIndexOf('. '), t.lastIndexOf('! '), t.lastIndexOf('? '))
  if (cut > t.length * 0.5) return t.slice(0, cut + 1)
  const lastSpace = t.lastIndexOf(' ')
  return lastSpace > 0 ? t.slice(0, lastSpace) + '.' : t
}

export async function generateDailyReport(dateISO?: string) {
  const db = await getDb()
  const day = dateISO ? new Date(`${dateISO}T00:00:00+05:30`) : new Date()
  const from = new Date(day)
  from.setHours(0, 0, 0, 0)

  // For the first days of a demo there is little same-day data, so the window
  // widens to the last 7 days - a report over an empty day is useless.
  const leadCount = (await db.select().from(schema.leads)).length
  const windowStart = leadCount > 0 ? new Date(Date.now() - 7 * 86_400_000) : from
  const metrics = await computeMetrics(windowStart, new Date())

  const { narrative, actions, costUsd, model } = await composeNarrative(metrics)
  const reportDate = (dateISO ?? new Date().toISOString().slice(0, 10)).slice(0, 10)

  await db.delete(schema.reports).where(and(gte(schema.reports.createdAt, from), lte(schema.reports.createdAt, new Date(from.getTime() + 86_400_000))))
  const [row] = await db
    .insert(schema.reports)
    .values({
      reportDate,
      kind: 'daily',
      metrics: metrics as unknown as Record<string, unknown>,
      narrative,
      actions,
      deliveredTo: [config.email.from],
      model,
      costUsd: costUsd.toFixed(8),
    })
    .onConflictDoNothing()
    .returning()

  // Delivery is part of the requirement: a report nobody receives is not a report.
  const body = [
    `AlgoBridge — automated management report (${reportDate})`,
    '',
    narrative,
    '',
    'Recommended actions',
    ...actions.map((a, i) => `${i + 1}. ${a}`),
    '',
    '—',
    'Key metrics',
    `Leads: ${metrics.leads.total} (new in window: ${metrics.leads.newInWindow})`,
    `Counselling booked: ${metrics.conversions.counsellingBooked} | Admissions: ${metrics.conversions.admissions}`,
    `Turns: ${metrics.interactions.turns} | cost ${metrics.ai.totalCostUsd} USD | ungrounded ${metrics.ai.ungroundedRatePct}%`,
    `p50 ${metrics.ai.p50LatencyMs}ms | p95 ${metrics.ai.p95LatencyMs}ms`,
    '',
    'Generated without manual intervention by the AlgoBridge agent.',
  ].join('\n')

  const delivery = await sendEmail(config.email.from, `Daily sales report — ${reportDate}`, body)

  return { reportId: row?.id ?? null, reportDate, metrics, narrative, actions, delivery }
}
