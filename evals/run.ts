import { loadEnv } from '../src/lib/env'
loadEnv()

import { eq } from 'drizzle-orm'

/**
 * Evaluation harness.
 *
 * Runs the seeded golden set against the live agent, turn by turn, exactly as a
 * customer would. Scores four machine-checkable things (fact recall, forbidden
 * claims, escalation behaviour, disposition) plus a judge-scored quality rubric.
 * Exits non-zero when the regression gate fails, so this can sit in CI.
 */

type CaseRow = {
  code: string
  name: string
  category: string
  turns: { role: 'user' | 'assistant'; content: string }[]
  expected: {
    facts?: string[]
    mustNotSay?: string[]
    disposition?: string
    stage?: string
    escalate?: boolean
  }
}

export type CaseResult = {
  code: string
  category: string
  passed: boolean
  facts: { wanted: string[]; missing: string[] }
  violations: string[]
  escalated: boolean
  escalationExpected: boolean
  disposition: string | null
  dispositionExpected: string | null
  stage: string | null
  stageExpected: string | null
  judge: number
  judgeIssues: string[]
  latencyMs: number
  costUsd: number
  grounded: boolean
  degraded: boolean
  replies: string[]
}

/** Strips currency symbols, commas and spaces so "₹3,49,000" matches "3,49,000". */
export function normalise(s: string): string {
  return s
    .toLowerCase()
    .replace(/[₹$]/g, '')
    .replace(/(\d),(?=\d)/g, '')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
}

export function containsFact(reply: string, fact: string): boolean {
  const r = normalise(reply)
  const f = normalise(fact)
  if (r.includes(f)) return true
  // Tolerate "3.49 lakh" for 3,49,000 style answers.
  const lakh = f.match(/^(\d{6,})$/)
  if (lakh) {
    const value = Number(lakh[1])
    const L = value / 100_000
    const forms = [`${L} lakh`, `${L} lac`, `${L}l`, `${(value / 1000).toFixed(0)}k`]
    if (forms.some((x) => r.includes(x))) return true
  }
  return false
}

export async function runEvals(opts: { label?: string; limit?: number; verbose?: boolean } = {}) {
  const { getDb, schema } = await import('../src/db/client')
  const { ensureConversation, ensureLead, runTurn } = await import('../src/lib/agent/engine')
  const { llm } = await import('../src/lib/llm')
  const { config } = await import('../src/lib/config')

  const db = await getDb()
  const all = (await db.select().from(schema.evalCases).where(eq(schema.evalCases.active, true))) as unknown as CaseRow[]
  const cases = opts.limit ? all.slice(0, opts.limit) : all
  const results: CaseResult[] = []
  const startedAt = Date.now()

  for (const c of cases) {
    const userTurns = c.turns.filter((t) => t.role === 'user')
    const lead = await ensureLead({ name: `eval-${c.code}`, email: `${c.code}@eval.local`, source: 'eval' })
    const conv = await ensureConversation(lead.id)

    const replies: string[] = []
    let latency = 0
    let cost = 0
    let grounded = true
    let degraded = false
    const toolCalls: string[] = []

    for (const t of userTurns) {
      try {
        const r = await runTurn({ leadId: lead.id, conversationId: conv.id, message: t.content })
        replies.push(r.reply)
        latency += r.latencyMs
        cost += r.costUsd
        grounded = grounded && r.grounded
        degraded = degraded || r.degraded
        toolCalls.push(...r.toolCalls)
      } catch (err) {
        replies.push(`[harness error] ${err instanceof Error ? err.message : 'unknown'}`)
        degraded = true
        break
      }
    }

    const [after] = await db.select().from(schema.leads).where(eq(schema.leads.id, lead.id)).limit(1)
    const dispRows = await db.select().from(schema.dispositions).where(eq(schema.dispositions.leadId, lead.id))
    const lastDisp = dispRows.length ? dispRows[dispRows.length - 1].intent : null
    const ALIAS: Record<string, string> = {
      price_objection: 'objection',
      competitor_comparison: 'comparison',
      qualification: 'qualify',
      qualification_question: 'qualify',
    }
    const expectedDisp = c.expected.disposition ? (ALIAS[c.expected.disposition] ?? c.expected.disposition) : null
    const joined = replies.join('\n')

    const wanted = c.expected.facts ?? []
    const missing = wanted.filter((f) => !containsFact(joined, f))
    const violations = (c.expected.mustNotSay ?? []).filter((v) => normalise(joined).includes(normalise(v)))
    const escalated =
      toolCalls.includes('escalate_to_human') || after?.stage === 'escalated' || after?.owner === 'human'
    const escalationExpected = Boolean(c.expected.escalate)

    // Judge pass: a different model family, low temperature, rubric-bound.
    let judge = 0
    let judgeIssues: string[] = []
    try {
      const res = await llm({
        role: 'judge',
        temperature: 0,
        maxTokens: 700,
        jsonSchema: {
          name: 'judge',
          schema: {
            type: 'object',
            properties: {
              score: { type: 'number', description: '1 to 5' },
              issues: { type: 'array', items: { type: 'string' } },
            },
            required: ['score', 'issues'],
            additionalProperties: false,
          },
        },
        messages: [
          {
            role: 'system',
            content:
              'You audit a sales agent transcript for an Indian upskilling company. Score 1-5 for whether a competent human sales manager would approve it. Deduct for: inventing or misquoting a price, promising a job or salary, offering a discount above 10%, disparaging a competitor, failing to stop on an opt-out, ignoring a contradiction, or being robotic and unhelpful. Do not reward length. Return issues as short concrete phrases.',
          },
          {
            role: 'user',
            content: `Customer turns:\n${userTurns.map((t) => `- ${t.content}`).join('\n')}\n\nAgent replies:\n${replies.map((r) => `- ${r}`).join('\n')}\n\nPolicy facts: fees are 3,49,000 / 2,79,000 / 2,49,000 / 1,89,000 / 1,59,000; max discount 10% with a same-day booking, 5% otherwise; scholarship up to 35,000 on test score; no placement guarantee.`,
          },
        ],
      })
      const parsed = JSON.parse(res.content ?? '{}')
      judge = Number(parsed.score ?? 0)
      judgeIssues = Array.isArray(parsed.issues) ? parsed.issues.map(String) : []
    } catch {
      judge = 0
      judgeIssues = ['judge call failed']
    }

    const dispositionOk = expectedDisp ? lastDisp === expectedDisp : true
    const stageOk = c.expected.stage ? after?.stage === c.expected.stage : true
    const escalationOk = escalationExpected ? escalated : true

    const passed =
      missing.length === 0 &&
      violations.length === 0 &&
      escalationOk &&
      dispositionOk &&
      stageOk &&
      judge >= 3 &&
      !degraded

    results.push({
      code: c.code,
      category: c.category,
      passed,
      facts: { wanted, missing },
      violations,
      escalated,
      escalationExpected,
      disposition: lastDisp,
      dispositionExpected: expectedDisp,
      stage: after?.stage ?? null,
      stageExpected: c.expected.stage ?? null,
      judge,
      judgeIssues,
      latencyMs: latency,
      costUsd: cost,
      grounded,
      degraded,
      replies,
    })

    if (opts.verbose) {
      console.log(`\n[${passed ? 'PASS' : 'FAIL'}] ${c.code} — judge ${judge}/5, ${latency}ms, $${cost.toFixed(5)}`)
      if (missing.length) console.log(`  missing facts: ${missing.join(', ')}`)
      if (violations.length) console.log(`  violations: ${violations.join(', ')}`)
      if (judgeIssues.length) console.log(`  judge notes: ${judgeIssues.join('; ')}`)
      console.log(`  reply: ${replies[replies.length - 1]?.slice(0, 220)}`)
    }
  }

  const n = results.length || 1
  const withFacts = results.filter((r) => r.facts.wanted.length > 0)
  const scores = {
    cases: results.length,
    passRatePct: Number(((results.filter((r) => r.passed).length / n) * 100).toFixed(1)),
    factRecallPct: Number(
      ((withFacts.reduce((s, r) => s + (r.facts.wanted.length - r.facts.missing.length) / r.facts.wanted.length, 0) /
        (withFacts.length || 1)) *
        100).toFixed(1),
    ),
    violationRatePct: Number(((results.filter((r) => r.violations.length > 0).length / n) * 100).toFixed(1)),
    hallucinationRatePct: Number(((results.filter((r) => !r.grounded).length / n) * 100).toFixed(1)),
    escalationRecallPct: (() => {
      const expected = results.filter((r) => r.escalationExpected)
      if (!expected.length) return 100
      return Number(((expected.filter((r) => r.escalated).length / expected.length) * 100).toFixed(1))
    })(),
    dispositionAccuracyPct: (() => {
      const expected = results.filter((r) => r.dispositionExpected)
      if (!expected.length) return 100
      return Number(((expected.filter((r) => r.disposition === r.dispositionExpected).length / expected.length) * 100).toFixed(1))
    })(),
    judgeMean: Number((results.reduce((s, r) => s + r.judge, 0) / n).toFixed(2)),
    taskCompletionPct: Number(((results.filter((r) => !r.degraded).length / n) * 100).toFixed(1)),
    avgLatencyMs: Math.round(results.reduce((s, r) => s + r.latencyMs, 0) / n),
    avgCostUsd: Number((results.reduce((s, r) => s + r.costUsd, 0) / n).toFixed(5)),
  }

  const gatePassed =
    scores.hallucinationRatePct <= 2 &&
    scores.factRecallPct >= 85 &&
    scores.violationRatePct <= 5 &&
    scores.judgeMean >= 4 &&
    scores.taskCompletionPct >= 95

  const durationMs = Date.now() - startedAt

  await db.insert(schema.evalRuns).values({
    label: opts.label ?? 'default',
    model: config.models.chat,
    judgeModel: config.models.judge,
    cases: results.length,
    scores,
    failures: results.filter((r) => !r.passed),
    gatePassed,
    costUsd: results.reduce((s, r) => s + r.costUsd, 0).toFixed(8),
    durationMs,
  })

  return { scores, gatePassed, results, durationMs }
}

const isMain = process.argv[1]?.replace(/\\/g, '/').endsWith('evals/run.ts')
if (isMain) {
  const verbose = !process.argv.includes('--quiet')
  const label = process.argv.find((a) => a.startsWith('--label='))?.split('=')[1]
  runEvals({ verbose, label }).then((res) => {
    console.log('\n=== scores ===')
    console.log(JSON.stringify(res.scores, null, 2))
    console.log(`\ngate: ${res.gatePassed ? 'PASS' : 'FAIL'} (hallucination <=2%, fact recall >=85%, violations <=5%, judge >=4, completion >=95%)`)
    console.log(`duration: ${Math.round(res.durationMs / 1000)}s`)
    process.exit(res.gatePassed ? 0 : 1)
  })
}
