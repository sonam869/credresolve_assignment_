import { desc, eq } from 'drizzle-orm'
import { getDb, schema } from '@/db/client'
import { config, costUsd } from '../config'
import { llm, LlmUnavailable, type LlmMessage } from '../llm'
import { getFaults, type Faults } from '../faults'
import { moneyTokens, retrieve } from '../rag'
import { runTool, toolDefs, type ToolContext } from './tools'
import { buildRepairPrompt, buildSystemPrompt, type PromptContext } from './prompt'
import { allowedSummary, checkGrounding, stripUngrounded } from './grounding'
import { checkReplyPolicy, policyRepairPrompt, stripPolicyBreaches } from './policy'
import { isTerminal, nextStage, type Stage } from './stages'
import { extractAndRecord } from './extract'
import { detectEscalation, forceEscalation } from './escalation'

export type TurnResult = {
  reply: string
  leadId: string
  conversationId: string
  stage: Stage
  toolCalls: string[]
  grounded: boolean
  repaired: boolean
  degraded: boolean
  escalated: boolean
  optedOut: boolean
  latencyMs: number
  costUsd: number
  model: string
  error?: string
  retrieved: string[]
}

const MAX_TOOL_ROUNDS = 4

export async function runTurn(input: {
  leadId: string
  conversationId: string
  message: string
  channel?: string
}): Promise<TurnResult> {
  const db = await getDb()
  const started = Date.now()
  const channel = input.channel ?? 'web'
  const faults: Faults = await getFaults()

  const [lead] = await db.select().from(schema.leads).where(eq(schema.leads.id, input.leadId)).limit(1)
  if (!lead) throw new Error('lead not found')

  await db.insert(schema.messages).values({
    conversationId: input.conversationId,
    role: 'user',
    content: input.message,
    channel,
  })

  const priorConvs = await db.select().from(schema.conversations).where(eq(schema.conversations.leadId, input.leadId))
  const history = await db
    .select()
    .from(schema.messages)
    .where(eq(schema.messages.conversationId, input.conversationId))
    .orderBy(desc(schema.messages.createdAt))
    .limit(14)
  history.reverse()

  // Short-term memory across sessions: the last exchange of the previous
  // conversation, so a returning customer is not treated as a stranger.
  const previous = priorConvs
    .filter((c) => c.id !== input.conversationId)
    .sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime())[0]
  const priorContext =
    previous
      ? (await db
          .select()
          .from(schema.messages)
          .where(eq(schema.messages.conversationId, previous.id))
          .orderBy(desc(schema.messages.createdAt))
          .limit(4))
          .reverse()
      : []

  let retrieved: Awaited<ReturnType<typeof retrieve>> = []
  let ragUnavailable = Boolean(faults.ragDown)
  if (!ragUnavailable) {
    try {
      retrieved = await retrieve(input.message, 2)
    } catch {
      ragUnavailable = true
    }
  }

  // Policy cues are matched deterministically before the model runs: the model is
  // told to hand over, and the handoff is enforced afterwards regardless.
  const escalationCue = detectEscalation(input.message)

  const promptCtx: PromptContext = {
    lead: {
      name: lead.name,
      stage: lead.stage as Stage,
      optedOut: lead.optedOut,
      qualification: lead.qualification as Record<string, unknown>,
      memory: lead.memory,
      consent: lead.consent as Record<string, unknown>,
      preferredChannel: lead.preferredChannel,
      attempts: lead.attempts,
      lastContactAt: lead.lastContactAt,
      priorConversations: priorConvs.length - 1,
    },
    retrieved: retrieved.map((r) => ({ docId: r.docId, title: r.title, content: r.content })),
    ragUnavailable,
    faults: { pricingDown: faults.pricingDown, llmSlowMs: faults.llmSlowMs },
    channel,
    isReturning: priorConvs.length > 1,
    escalationCue,
  }

  const messages: LlmMessage[] = [{ role: 'system', content: buildSystemPrompt(promptCtx) }]

  if (priorContext.length) {
    messages.push({
      role: 'system',
      content:
        'PRIOR CONVERSATION (for continuity, do not repeat it back):\n' +
        priorContext.map((m) => `${m.role}: ${m.content.slice(0, 220)}`).join('\n'),
    })
  }

  for (const m of history.slice(-10)) {
    messages.push({ role: m.role === 'assistant' ? 'assistant' : 'user', content: m.content })
  }

  const ctx: ToolContext = {
    leadId: input.leadId,
    conversationId: input.conversationId,
    allowedFigures: new Set<string>(),
    allowedPercents: new Set<string>(),
    toolLog: [],
  }

  // The allow-list is what WE may assert, so its provenance matters:
  //   - tool results + knowledge-base chunks (our system of record),
  //   - our own earlier claims in this conversation (no amnesia).
  // Customer-typed numbers are deliberately EXCLUDED. If they were included, a
  // customer saying "my friend got 35% off" would authorise the agent to offer
  // 35% and the gate would certify it as grounded. That is the single most
  // dangerous way to weaken this check, so provenance stays separated.
  for (const r of retrieved) {
    for (const t of moneyTokens(r.content)) if (t.startsWith('amt')) ctx.allowedFigures.add(t)
    for (const m of r.content.matchAll(/(\d{1,3}(?:\.\d+)?)\s*%/g)) ctx.allowedPercents.add(m[1])
  }

  // Anything already stated in this conversation stays citable, so the agent
  // does not get amnesia about a fee it quoted three messages ago.
  for (const m of history) {
    if (m.role !== 'assistant') continue
    for (const t of m.content.matchAll(/(?:₹|rs\.?)\s*([0-9][0-9,]*)/gi)) {
      ctx.allowedFigures.add(`amt${Number(t[1].replace(/,/g, ''))}`)
    }
  }

  let cost = 0
  let promptTokens = 0
  let completionTokens = 0
  let model = config.models.chat
  let reply = ''
  let attempts = 0
  let degraded = false
  let errorMessage: string | undefined

  try {
    for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
      const res = await llm({ role: 'chat', messages, tools: toolDefs, temperature: 0.35 })
      cost += res.costUsd
      promptTokens += res.promptTokens
      completionTokens += res.completionTokens
      model = res.model
      attempts += res.attempts

      if (res.toolCalls.length === 0) {
        reply = res.content ?? ''
        break
      }

      messages.push({
        role: 'assistant',
        content: res.content,
        tool_calls: res.toolCalls.map((t) => ({
          id: t.id,
          type: 'function' as const,
          function: { name: t.name, arguments: JSON.stringify(t.args) },
          // Round-tripped verbatim: some providers require their opaque call
          // metadata back or they reject the next turn.
          ...(t.extra ? { extra_content: t.extra } : {}),
        })),
      })

      for (const call of res.toolCalls) {
        const out = await runTool(call.name, call.args, ctx)
        messages.push({
          role: 'tool',
          tool_call_id: call.id,
          content: JSON.stringify({ ok: out.ok, data: out.data, error: out.error, note: out.note }).slice(0, 6000),
        })
      }

      if (round === MAX_TOOL_ROUNDS - 1) {
        // Tool budget exhausted: force a plain answer rather than looping.
        const final = await llm({ role: 'chat', messages, temperature: 0.35 })
        cost += final.costUsd
        promptTokens += final.promptTokens
        completionTokens += final.completionTokens
        model = final.model
        reply = final.content ?? ''
      }
    }
  } catch (err) {
    degraded = true
    errorMessage = err instanceof Error ? err.message : String(err)
    if (!(err instanceof LlmUnavailable)) throw err
    // Visible on the server: an outage should be loud in logs, quiet to the customer.
    console.error('[agent] model unavailable:', err.message, '|', err.lastError)
    // Graceful degradation: the customer gets an honest sentence and the lead
    // is queued for a retry instead of being left with silence.
    reply =
      "I'm having a technical issue on my side right now and I don't want to give you half an answer. I've flagged this to the team - someone will pick it up within the hour."
    const retryAt = new Date(Date.now() + 15 * 60_000)
    await db.insert(schema.followUps).values({
      leadId: input.leadId,
      channel: lead.preferredChannel === 'web' ? 'email' : lead.preferredChannel,
      scheduledFor: retryAt,
      reason: 'retry after model outage',
      status: 'scheduled',
      context: { source: 'degraded-turn', conversationId: input.conversationId },
    })
    await db.insert(schema.events).values({
      leadId: input.leadId,
      conversationId: input.conversationId,
      type: 'llm_outage_degraded',
      payload: { error: errorMessage ?? 'unknown' },
    })
  }

  /* ---------------------- grounding gate ---------------------- */
  let grounded = true
  let repaired = false
  let violation: string | null = null
  const first = checkGrounding(reply, ctx.allowedFigures, ctx.allowedPercents)
  if (!first.grounded) {
    violation = first.violation
    console.warn(`[grounding] ${first.violation}: ${first.offenders.join(', ')} not backed by any tool result`)
    try {
      const repair = await llm({
        role: 'chat',
        temperature: 0,
        messages: [
          { role: 'system', content: 'You correct your own drafts so that no number is unsupported.' },
          {
            role: 'user',
            content: buildRepairPrompt(reply, allowedSummary(ctx.allowedFigures, ctx.allowedPercents)),
          },
        ],
      })
      cost += repair.costUsd
      promptTokens += repair.promptTokens
      completionTokens += repair.completionTokens
      const candidate = (repair.content ?? '').trim()
      const second = checkGrounding(candidate, ctx.allowedFigures, ctx.allowedPercents)
      if (candidate && second.grounded) {
        reply = candidate
        repaired = true
        grounded = true
      } else {
        reply = stripUngrounded(reply, ctx.allowedFigures, ctx.allowedPercents)
        repaired = true
        grounded = false
      }
    } catch {
      reply = stripUngrounded(reply, ctx.allowedFigures, ctx.allowedPercents)
      repaired = true
      grounded = false
    }
  }

  /* ---------------------- policy gate ---------------------- */
  // Grounding proves a number is sourced. It cannot prove the *claim* is one we
  // are allowed to make: no source authorises a discount above the ceiling or a
  // placement guarantee, so those are checked lexically and separately.
  const policy = checkReplyPolicy(reply)
  if (!policy.ok) {
    console.warn(`[policy] ${policy.violations.join(', ')}: ${policy.detail.join('; ')}`)
    violation = violation ?? policy.violations[0]
    try {
      const repair = await llm({
        role: 'chat',
        temperature: 0,
        messages: [
          { role: 'system', content: 'You correct your own drafts so they comply with company policy.' },
          { role: 'user', content: `${policyRepairPrompt(policy)}

Draft: "${reply}"` },
        ],
      })
      cost += repair.costUsd
      promptTokens += repair.promptTokens
      completionTokens += repair.completionTokens
      const candidate = (repair.content ?? '').trim()
      if (candidate && checkReplyPolicy(candidate).ok) {
        reply = candidate
        repaired = true
      } else {
        reply = stripPolicyBreaches(reply)
        repaired = true
        grounded = false
      }
    } catch {
      reply = stripPolicyBreaches(reply)
      repaired = true
      grounded = false
    }
  }

  if (!reply.trim()) {
    reply = 'Sorry - could you say that once more? I want to make sure I get you the right answer.'
  }

  await db.insert(schema.messages).values({
    conversationId: input.conversationId,
    role: 'assistant',
    content: reply,
    channel,
    toolCalls: ctx.toolLog.length ? ctx.toolLog : null,
  })

  const latencyMs = Date.now() - started

  await db.insert(schema.turns).values({
    conversationId: input.conversationId,
    leadId: input.leadId,
    role: 'chat',
    model,
    attempt: attempts,
    promptTokens,
    completionTokens,
    costUsd: cost.toFixed(8),
    latencyMs,
    toolCalls: ctx.toolLog,
    grounded,
    violation,
    repaired,
    error: errorMessage ?? null,
  })

  // Deterministic bookkeeping, deliberately outside the conversation loop so a
  // busy model cannot forget to record why it lost (or won) the lead.
  let extractCost = 0
  if (!degraded) {
    try {
      const ex = await extractAndRecord({
        leadId: input.leadId,
        conversationId: input.conversationId,
        userMessage: input.message,
        reply,
      })
      extractCost = ex.costUsd
      if (ex.costUsd > 0) {
        await db.insert(schema.turns).values({
          conversationId: input.conversationId,
          leadId: input.leadId,
          role: 'extract',
          model: config.models.extract,
          promptTokens: 0,
          completionTokens: 0,
          costUsd: ex.costUsd.toFixed(8),
          latencyMs: 0,
          toolCalls: [],
          grounded: true,
        })
      }
    } catch (err) {
      console.error('[agent] extraction failed:', err instanceof Error ? err.message : err, (err as { lastError?: string })?.lastError ?? '')
    }
  }

  // Enforce the policy cue. The model was instructed to escalate, and it usually
  // does; this guarantees the state change and the cancelled follow-ups even when
  // it forgets, misjudges, or is a weaker model than the prompt assumes.
  if (escalationCue) {
    try {
      await forceEscalation({
        leadId: input.leadId,
        conversationId: input.conversationId,
        reason: escalationCue.reason,
        urgency: escalationCue.urgency,
      })
    } catch (err) {
      console.error('[agent] enforced escalation failed:', err instanceof Error ? err.message : err)
    }
  }

  await db
    .update(schema.leads)
    .set({
      lastContactAt: new Date(),
      // `attempts` counts outbound touches only. Incrementing it per inbound
      // message made the most engaged leads hit the outreach cap first.
      updatedAt: new Date(),
    })
    .where(eq(schema.leads.id, input.leadId))

  const [after] = await db.select().from(schema.leads).where(eq(schema.leads.id, input.leadId)).limit(1)

  await db
    .update(schema.conversations)
    .set({ status: 'open' })
    .where(eq(schema.conversations.id, input.conversationId))

  return {
    reply,
    leadId: input.leadId,
    conversationId: input.conversationId,
    stage: (after?.stage ?? lead.stage) as Stage,
    toolCalls: ctx.toolLog,
    grounded,
    repaired,
    degraded,
    escalated: after?.stage === 'escalated',
    optedOut: Boolean(after?.optedOut),
    latencyMs,
    costUsd: cost + extractCost,
    model,
    error: errorMessage,
    retrieved: retrieved.map((r) => r.docId),
  }
}

/* ------------------------- session helpers ------------------------- */

export async function ensureLead(input?: {
  leadId?: string
  name?: string
  email?: string
  phone?: string
  source?: string
  city?: string
}) {
  const db = await getDb()
  if (input?.leadId) {
    const [existing] = await db.select().from(schema.leads).where(eq(schema.leads.id, input.leadId)).limit(1)
    if (existing) return existing
  }
  const [created] = await db
    .insert(schema.leads)
    .values({
      name: input?.name ?? null,
      email: input?.email ?? null,
      phone: input?.phone ?? null,
      city: input?.city ?? null,
      source: input?.source ?? 'web',
      stage: 'new',
    })
    .returning()
  return created
}

export async function ensureConversation(leadId: string, channel = 'web', title?: string) {
  const db = await getDb()
  const open = await db
    .select()
    .from(schema.conversations)
    .where(eq(schema.conversations.leadId, leadId))
    .orderBy(desc(schema.conversations.startedAt))
    .limit(1)
  const latest = open[0]
  if (latest && latest.status === 'open') return latest
  const [created] = await db
    .insert(schema.conversations)
    .values({ leadId, channel, title: title ?? null })
    .returning()
  return created
}

/** Records a stage change that a tool did not already perform. */
export async function applyStage(leadId: string, proposed: Stage): Promise<{ stage: Stage; rejected: boolean }> {
  const db = await getDb()
  const [lead] = await db.select().from(schema.leads).where(eq(schema.leads.id, leadId)).limit(1)
  if (!lead) return { stage: 'new', rejected: true }
  if (isTerminal(lead.stage as Stage) && proposed !== lead.stage) return { stage: lead.stage as Stage, rejected: true }
  const res = nextStage(lead.stage as Stage, proposed)
  if (!res.rejected) {
    await db.update(schema.leads).set({ stage: res.stage, updatedAt: new Date() }).where(eq(schema.leads.id, leadId))
  }
  return res
}
