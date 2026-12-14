import { and, asc, eq, isNull, lte, or } from 'drizzle-orm'
import { getDb, schema } from '@/db/client'
import { config } from '../config'
import { llm, LlmUnavailable } from '../llm'
import { getFaults } from '../faults'
import { eligibleForFollowUp, isTerminal, type Stage } from './stages'
import { company, objections as objectionLibrary } from '@/content/business'
import { istLabel } from './tools'

/**
 * Autonomous follow-up.
 *
 * The agent decides, without a human, which leads need another touch, when to
 * make it, on which channel, what context to carry, and when to give up. All of
 * it is a scored policy rather than a cron that blasts everyone, because
 * over-contacting is the fastest way to lose a lead and the easiest way to
 * break consent law.
 */

export type Plan =
  | { action: 'send'; channel: Channel; when: Date; reason: string; score: number }
  | { action: 'wait'; when: Date; reason: string; score: number }
  | { action: 'stop'; reason: string; score: number }

export type Channel = 'email' | 'whatsapp' | 'call'

const HOUR = 3600_000

/** Cadence in hours, indexed by attempt number, per stage family. */
const CADENCE: Record<string, number[]> = {
  early: [4, 24, 72, 168],
  mid: [24, 72, 168, 336],
  nurture: [168, 336, 720],
}

const MAX_ATTEMPTS = 6

function cadenceFor(stage: string): number[] {
  if (['new', 'engaged'].includes(stage)) return CADENCE.early
  if (['qualified', 'pitched', 'objection', 'booked'].includes(stage)) return CADENCE.mid
  return CADENCE.nurture
}

/** Priority score: how much this lead deserves the next outreach slot. */
export function scoreLead(lead: {
  stage: string
  intentScore: number
  attempts: number
  qualification: Record<string, unknown>
  lastContactAt: Date | null
  memory: { objections?: string[] }
}): number {
  const stageWeight: Record<string, number> = {
    booked: 0.95,
    qualified: 0.85,
    pitched: 0.8,
    objection: 0.75,
    engaged: 0.6,
    nurture: 0.45,
    new: 0.5,
    escalated: 0,
    lost: 0.1,
    opted_out: 0,
    enrolled: 0,
  }
  const completeness = ['role', 'experienceYears', 'budgetInr', 'timeline', 'goal'].filter(
    (k) => lead.qualification?.[k] !== undefined,
  ).length / 5
  const recency = lead.lastContactAt
    ? Math.max(0, 1 - (Date.now() - lead.lastContactAt.getTime()) / (14 * 24 * HOUR))
    : 0.5
  const fatigue = Math.max(0, 1 - lead.attempts / MAX_ATTEMPTS)
  const objectionsHandled = Math.min(1, (lead.memory?.objections?.length ?? 0) / 3)

  const score =
    (stageWeight[lead.stage] ?? 0.4) * 0.4 +
    completeness * 0.2 +
    recency * 0.15 +
    fatigue * 0.15 +
    Math.min(1, lead.intentScore) * 0.1 +
    objectionsHandled * 0.05
  return Number(Math.min(1, score).toFixed(3))
}

/** Is this instant inside the allowed contact window (IST, Mon-Sat, 10:00-19:00)? */
export function inBusinessWindow(d: Date): boolean {
  const ist = new Date(d.getTime() + 330 * 60_000)
  const day = ist.getUTCDay()
  const minutes = ist.getUTCHours() * 60 + ist.getUTCMinutes()
  return day !== 0 && minutes >= 10 * 60 && minutes < 19 * 60
}

/** Pushes a time into the next allowed contact window. */
export function nextBusinessWindow(d: Date): Date {
  let t = new Date(d)
  for (let i = 0; i < 14; i++) {
    if (inBusinessWindow(t)) return t
    const ist = new Date(t.getTime() + 330 * 60_000)
    const day = ist.getUTCDay()
    const minutes = ist.getUTCHours() * 60 + ist.getUTCMinutes()
    if (day === 0) {
      // Sunday: jump to Monday 10:00 IST
      const toMonday = (24 * 60 - minutes + 10 * 60) * 60_000
      t = new Date(t.getTime() + toMonday)
    } else if (minutes < 10 * 60) {
      t = new Date(t.getTime() + (10 * 60 - minutes) * 60_000)
    } else {
      // after hours: next day 10:00 IST
      const tomorrow = (24 * 60 - minutes + 10 * 60) * 60_000
      t = new Date(t.getTime() + tomorrow)
    }
  }
  return t
}

/** Channel selection: consent first, then what the customer actually replies on. */
export function pickChannel(lead: {
  optedOut: boolean
  preferredChannel: string
  consent: { email?: boolean; whatsapp?: boolean; call?: boolean }
}): Channel | null {
  if (lead.optedOut) return null
  const c = lead.consent ?? {}
  const order: Channel[] = []
  if (lead.preferredChannel && lead.preferredChannel !== 'web') order.push(lead.preferredChannel as Channel)
  order.push('email', 'whatsapp', 'call')
  // Every channel requires explicit consent. An undefined flag is not consent -
  // treating it as such silently authorised email, the one channel that sends.
  for (const ch of order) {
    if (ch === 'email' && c.email === true) return 'email'
    if (ch === 'whatsapp' && c.whatsapp === true) return 'whatsapp'
    if (ch === 'call' && c.call === true) return 'call'
  }
  return null
}

export function planFollowUp(lead: {
  stage: string
  attempts: number
  optedOut: boolean
  owner: string
  nextActionAt: Date | null
  lastContactAt: Date | null
  preferredChannel: string
  consent: { email?: boolean; whatsapp?: boolean; call?: boolean }
  intentScore: number
  qualification: Record<string, unknown>
  memory: { objections?: string[] }
  lostReason?: string | null
}): Plan {
  const score = scoreLead(lead)

  // Hard stop conditions - these are the "when to stop pursuing a lead" rules.
  if (lead.optedOut) return { action: 'stop', reason: 'customer opted out - permanently suppressed', score: 0 }
  if (isTerminal(lead.stage)) return { action: 'stop', reason: `stage ${lead.stage} is terminal`, score }
  if (lead.owner === 'human') return { action: 'stop', reason: 'owned by a human advisor', score }
  if (lead.stage === 'escalated') return { action: 'stop', reason: 'escalated - autonomous outreach paused', score: 0 }
  if (lead.attempts >= MAX_ATTEMPTS)
    return { action: 'stop', reason: `attempt cap reached (${MAX_ATTEMPTS}) - mark unresponsive`, score }
  if (!eligibleForFollowUp(lead.stage)) return { action: 'stop', reason: `stage ${lead.stage} not eligible`, score }

  const channel = pickChannel(lead)
  if (!channel) return { action: 'stop', reason: 'no consented channel available', score }

  const cadence = cadenceFor(lead.stage)
  const base = lead.lastContactAt?.getTime() ?? Date.now()
  const stepHours = cadence[Math.min(lead.attempts, cadence.length - 1)]
  const earliest = new Date(base + stepHours * HOUR)

  if (lead.nextActionAt && lead.nextActionAt.getTime() > Date.now()) {
    return {
      action: 'wait',
      when: lead.nextActionAt,
      reason: `already scheduled for ${istLabel(lead.nextActionAt)}`,
      score,
    }
  }
  if (earliest.getTime() > Date.now()) {
    return {
      action: 'wait',
      when: earliest,
      reason: `cadence: ${stepHours}h after last contact (attempt ${lead.attempts + 1})`,
      score,
    }
  }

  return {
    action: 'send',
    channel,
    when: nextBusinessWindow(earliest.getTime() < Date.now() ? new Date() : earliest),
    reason: `attempt ${lead.attempts + 1} on ${channel} for stage ${lead.stage}`,
    score,
  }
}

/* ------------------------------------------------------------------ */
/* Message generation                                                 */
/* ------------------------------------------------------------------ */

export async function composeFollowUp(
  lead: {
    name: string | null
    stage: string
    qualification: Record<string, unknown>
    memory: { objections?: string[]; productsDiscussed?: string[] }
  },
  channel: Channel,
  reason: string,
): Promise<{ subject: string; body: string; costUsd: number }> {
  const objectionCodes = lead.memory?.objections ?? []
  const objectionNotes = objectionCodes
    .map((c) => objectionLibrary.find((o) => o.code === c))
    .filter(Boolean)
    .map((o) => `- ${o!.label}: ${o!.realConcern}`)
    .join('\n')

  const prompt = `Write a short follow-up message from ${company.name} admissions to a prospective learner.

Channel: ${channel}
Customer name: ${lead.name ?? 'unknown'}
Funnel stage: ${lead.stage}
What we know: ${JSON.stringify(lead.qualification ?? {})}
Objections raised earlier: ${objectionCodes.join(', ') || 'none'}
Programmes discussed: ${(lead.memory?.productsDiscussed ?? []).join(', ') || 'none'}
Why we are writing now: ${reason}
${objectionNotes ? `\nBehind each objection:\n${objectionNotes}` : ''}

Rules:
- Reference the specific thing they were unsure about, without re-arguing it.
- No prices unless you also say you will confirm the exact figure with them. Do not invent numbers, discounts or guarantees.
- No placement or salary promises.
- ${channel === 'email' ? 'Under 110 words, with a subject line. Warm, plain, no bullet lists.' : channel === 'whatsapp' ? 'Under 45 words, conversational, no links.' : 'This is a call script opener of 30 words.'}
- One clear next step. Never guilt them.
- If they had said this was too expensive, lead with the monthly EMI framing or the scholarship test, not a discount.

Return JSON: {"subject": "...", "body": "..."}`

  const res = await llm({
    role: 'extract',
    temperature: 0.5,
    maxTokens: 500,
    jsonSchema: {
      name: 'followup',
      schema: {
        type: 'object',
        properties: { subject: { type: 'string' }, body: { type: 'string' } },
        required: ['subject', 'body'],
        additionalProperties: false,
      },
    },
    messages: [
      { role: 'system', content: 'You write concise, honest sales follow-ups. You never invent facts.' },
      { role: 'user', content: prompt },
    ],
  })

  let subject = ''
  let body = ''
  try {
    const parsed = JSON.parse(res.content ?? '{}')
    subject = String(parsed.subject ?? '')
    body = String(parsed.body ?? '')
  } catch {
    body = res.content ?? ''
  }
  if (!body) body = `Hi${lead.name ? ' ' + lead.name.split(' ')[0] : ''} — checking in on your ${company.name} enquiry. Happy to answer anything still open. Would a short call this week help?`

  // Follow-up bodies never went through the grounding gate, so an invented fee
  // could be mailed to a customer. Rather than build a second allow-list, the
  // structural fix is stronger: a follow-up does not need any numbers at all.
  if (/\d/.test(body)) {
    try {
      const retry = await llm({
        role: 'extract',
        temperature: 0.5,
        maxTokens: 400,
        jsonSchema: {
          name: 'followup_nodigits',
          schema: {
            type: 'object',
            properties: { subject: { type: 'string' }, body: { type: 'string' } },
            required: ['subject', 'body'],
            additionalProperties: false,
          },
        },
        messages: [
          {
            role: 'system',
            content:
              'You rewrite a sales follow-up. The rewrite must contain NO DIGITS AT ALL - no prices, no percentages, no durations, no times. Refer to figures qualitatively ("your monthly option", "the scholarship test"). Keep it warm and under 90 words.',
          },
          { role: 'user', content: body },
        ],
      })
      const rewritten = JSON.parse(retry.content ?? '{}').body
      if (typeof rewritten === 'string' && rewritten.trim() && !/\d/.test(rewritten)) {
        body = rewritten.trim()
      }
    } catch {
      /* fall through to the safe template below */
    }
  }
  if (/\d/.test(body)) {
    // Last resort: a number-free message is always safe to send.
    body = `Hi${lead.name ? ' ' + lead.name.split(' ')[0] : ''} — following up on your ${company.name} enquiry. There is no pressure here; if a different time or a different track would suit you better, tell me and I will adjust. Would a short call this week be useful?`
  }
  if (channel === 'email') {
    // Every outbound email carries an unsubscribe route: consent law, not a nicety.
    body += `\n\n—\nYou are receiving this because you enquired about ${company.name}. Reply "stop" and we will remove you from all communication immediately.`
  }
  return { subject: subject || `Your ${company.name} enquiry`, body, costUsd: res.costUsd }
}

/* ------------------------------------------------------------------ */
/* Runner                                                             */
/* ------------------------------------------------------------------ */

export type FollowUpRun = {
  scanned: number
  scheduled: number
  sent: number
  blocked: number
  stopped: number
  waited: number
  items: { lead: string; action: string; channel?: string; reason: string; when?: string }[]
}

/**
 * One pass of the autonomous engine. Called by cron every 15 minutes.
 * `dryRun` computes decisions without sending, which is what the operator
 * console shows so the reasoning is auditable.
 */
export async function runFollowUps(opts: { dryRun?: boolean; limit?: number } = {}): Promise<FollowUpRun> {
  const db = await getDb()
  const faults = await getFaults()
  const out: FollowUpRun = { scanned: 0, scheduled: 0, sent: 0, blocked: 0, stopped: 0, waited: 0, items: [] }

  // Anything scheduled for later is delivered by a due-sweep. Without this,
  // future-dated rows sat in the queue forever and the agent's own
  // schedule_follow_up calls were never actually sent.
  if (!opts.dryRun) {
    const due = await db
      .select()
      .from(schema.followUps)
      .where(and(eq(schema.followUps.status, 'scheduled'), lte(schema.followUps.scheduledFor, new Date())))
      .orderBy(asc(schema.followUps.scheduledFor))
      .limit(25)
    for (const row of due) {
      const delivered = await deliver(row.id)
      if (delivered.ok) out.sent++
      else if (delivered.reason !== 'outside_contact_window_rescheduled') out.blocked++
    }
  }

  const leads = await db
    .select()
    .from(schema.leads)
    .where(or(isNull(schema.leads.nextActionAt), lte(schema.leads.nextActionAt, new Date(Date.now() + 24 * HOUR))))
    .limit(opts.limit ?? 200)

  for (const lead of leads) {
    out.scanned++
    const plan = planFollowUp({
      stage: lead.stage,
      attempts: lead.attempts,
      optedOut: lead.optedOut,
      owner: lead.owner,
      nextActionAt: lead.nextActionAt,
      lastContactAt: lead.lastContactAt,
      preferredChannel: lead.preferredChannel,
      consent: lead.consent as { email?: boolean; whatsapp?: boolean; call?: boolean },
      intentScore: lead.intentScore,
      qualification: lead.qualification as Record<string, unknown>,
      memory: lead.memory,
      lostReason: lead.lostReason,
    })

    const who = lead.name ?? lead.email ?? lead.id.slice(0, 8)

    if (plan.action === 'stop') {
      out.stopped++
      out.items.push({ lead: who, action: 'stop', reason: plan.reason })
      continue
    }
    if (plan.action === 'wait') {
      out.waited++
      out.items.push({ lead: who, action: 'wait', reason: plan.reason, when: plan.when.toISOString() })
      continue
    }

    // Persist the decision as a scheduled follow-up so it is visible and auditable.
    if (opts.dryRun) {
      out.scheduled++
      out.items.push({ lead: who, action: 'send (dry run)', channel: plan.channel, reason: plan.reason, when: plan.when.toISOString() })
      continue
    }

    const composed = await composeFollowUp(lead, plan.channel, plan.reason).catch(
      () => ({ subject: '', body: '', costUsd: 0 }),
    )
    const [row] = await db
      .insert(schema.followUps)
      .values({
        leadId: lead.id,
        channel: plan.channel,
        scheduledFor: plan.when,
        reason: plan.reason,
        score: plan.score,
        body: composed.body,
        subject: composed.subject,
        status: 'scheduled',
        context: { auto: true, stage: lead.stage, chargedCost: composed.costUsd },
      })
      .returning()

    // A scheduled future send is only queued; anything due now goes out here.
    if (plan.when.getTime() > Date.now() + 60_000) {
      out.scheduled++
      await db
        .update(schema.leads)
        .set({ nextActionAt: plan.when, updatedAt: new Date() })
        .where(eq(schema.leads.id, lead.id))
      out.items.push({ lead: who, action: 'scheduled', channel: plan.channel, reason: plan.reason, when: plan.when.toISOString() })
      continue
    }

    const delivery = await deliver(row.id)
    if (delivery.ok) {
      out.sent++
      out.items.push({ lead: who, action: 'sent', channel: plan.channel, reason: plan.reason })
    } else {
      out.blocked++
      out.items.push({ lead: who, action: 'blocked', channel: plan.channel, reason: delivery.reason })
    }
    if (faults.emailDown) console.warn('[followup] email surface degraded, messages queued in outbox')
  }

  return out
}

/** Sends (or simulates) a single queued follow-up, re-checking consent first. */
export async function deliver(followUpId: string): Promise<{ ok: boolean; reason: string }> {
  const db = await getDb()
  const [fu] = await db.select().from(schema.followUps).where(eq(schema.followUps.id, followUpId)).limit(1)
  if (!fu) return { ok: false, reason: 'not_found' }
  if (fu.status !== 'scheduled') return { ok: false, reason: `status_${fu.status}` }

  const [lead] = await db.select().from(schema.leads).where(eq(schema.leads.id, fu.leadId)).limit(1)
  if (!lead) return { ok: false, reason: 'lead_missing' }

  // Defence in depth: consent is re-checked at the moment of sending, not only
  // when the follow-up was planned. This is what makes opt-out actually hold.
  if (lead.optedOut) {
    await db
      .update(schema.followUps)
      .set({ status: 'blocked', blockedReason: 'opted_out' })
      .where(eq(schema.followUps.id, fu.id))
    return { ok: false, reason: 'opted_out' }
  }
  if (isTerminal(lead.stage as Stage)) {
    await db
      .update(schema.followUps)
      .set({ status: 'blocked', blockedReason: `stage_${lead.stage}` })
      .where(eq(schema.followUps.id, fu.id))
    return { ok: false, reason: 'terminal_stage' }
  }
  if (!inBusinessWindow(new Date())) {
    const next = nextBusinessWindow(new Date())
    await db.update(schema.followUps).set({ scheduledFor: next }).where(eq(schema.followUps.id, fu.id))
    await db.update(schema.leads).set({ nextActionAt: next }).where(eq(schema.leads.id, lead.id))
    return { ok: false, reason: 'outside_contact_window_rescheduled' }
  }

  const consent = lead.consent as { email?: boolean; whatsapp?: boolean; call?: boolean }
  if (fu.channel === 'email' && consent.email !== true) {
    await db
      .update(schema.followUps)
      .set({ status: 'blocked', blockedReason: 'no_email_consent' })
      .where(eq(schema.followUps.id, fu.id))
    return { ok: false, reason: 'no_email_consent' }
  }
  if (fu.channel === 'whatsapp' && consent.whatsapp !== true) {
    await db.update(schema.followUps).set({ status: 'blocked', blockedReason: 'no_whatsapp_consent' }).where(eq(schema.followUps.id, fu.id))
    return { ok: false, reason: 'no_whatsapp_consent' }
  }
  if (fu.channel === 'call' && consent.call !== true) {
    await db.update(schema.followUps).set({ status: 'blocked', blockedReason: 'no_call_consent' }).where(eq(schema.followUps.id, fu.id))
    return { ok: false, reason: 'no_call_consent' }
  }

  if (fu.channel === 'email') {
    const sent = await sendEmail(lead.email, fu.subject ?? 'Your enquiry', fu.body ?? '')
    await db
      .update(schema.followUps)
      .set({
        status: sent.ok ? 'sent' : 'blocked',
        sentAt: sent.ok ? new Date() : null,
        blockedReason: sent.ok ? null : sent.reason,
      })
      .where(eq(schema.followUps.id, fu.id))
    if (!sent.ok) return sent
  } else {
    // WhatsApp and call are simulated: the assignment forbids contacting real
    // customers, so these land in the operator outbox with a delivery record.
    await db
      .update(schema.followUps)
      .set({ status: 'sent', sentAt: new Date() })
      .where(eq(schema.followUps.id, fu.id))
  }

  const [conv] = await db
    .select()
    .from(schema.conversations)
    .where(eq(schema.conversations.leadId, lead.id))
    .orderBy(asc(schema.conversations.startedAt))
    .limit(1)

  if (conv) {
    await db.insert(schema.messages).values({
      conversationId: conv.id,
      role: 'assistant',
      content: fu.body ?? '',
      channel: fu.channel,
    })
  }

  await db
    .update(schema.leads)
    .set({
      attempts: lead.attempts + 1,
      lastContactAt: new Date(),
      nextActionAt: null,
      updatedAt: new Date(),
    })
    .where(eq(schema.leads.id, lead.id))

  await db.insert(schema.events).values({
    leadId: lead.id,
    type: 'followup_sent',
    payload: { channel: fu.channel, reason: fu.reason, followUpId: fu.id },
  })

  return { ok: true, reason: 'sent' }
}

/**
 * Email adapter. With no provider key configured the message is recorded as
 * sent-but-not-transmitted, which is exactly what a demo environment should do.
 */
export async function sendEmail(to: string | null, subject: string, body: string): Promise<{ ok: boolean; reason: string }> {
  const faults = await getFaults()
  if (faults.emailDown) return { ok: false, reason: 'email_provider_down' }
  if (!config.email.resendKey) {
    if (!to) return { ok: false, reason: 'no_email_address' }
    return { ok: true, reason: 'simulated_outbox' }
  }
  if (!to) return { ok: false, reason: 'no_email_address' }
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${config.email.resendKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from: config.email.from, to, subject, text: body }),
    })
    if (!res.ok) return { ok: false, reason: `resend_http_${res.status}` }
    return { ok: true, reason: 'sent' }
  } catch (err) {
    return { ok: false, reason: err instanceof Error ? err.message : 'network_error' }
  }
}
