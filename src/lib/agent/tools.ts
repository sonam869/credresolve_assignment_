import { and, asc, eq, gt, gte } from 'drizzle-orm'
import { getDb, schema } from '@/db/client'
import { retrieve } from '../rag'
import { moneyTokens } from '../rag'
import { guard } from '../faults'
import { objections } from '@/content/business'
import { nextStage, type Stage } from './stages'

/**
 * The agent's action surface. Every side effect the agent can have is a typed
 * tool here - it cannot "just decide" to mark a lead enrolled, book a slot,
 * apply a discount or schedule outreach except through these functions, which
 * enforce the business rules in code.
 */

export type ToolContext = {
  leadId: string
  conversationId: string
  /** Figures the agent is allowed to state, accumulated from tool results. */
  allowedFigures: Set<string>
  allowedPercents: Set<string>
  toolLog: string[]
}

export type ToolResult = { ok: boolean; data?: unknown; error?: string; note?: string }

/** Adds every money figure and percentage in a tool result to the allow-list. */
export function noteFigures(ctx: ToolContext, value: unknown) {
  const text = JSON.stringify(value ?? '')
  for (const t of moneyTokens(text)) if (t.startsWith('amt')) ctx.allowedFigures.add(t)
  for (const m of text.matchAll(/(\d{1,3})\s*%/g)) ctx.allowedPercents.add(m[1])
}

const money = (n: number) => '₹' + n.toLocaleString('en-IN')

/* ------------------------------------------------------------------ */
/* Tool declarations (JSON schema, strict - Groq/OpenRouter both accept) */
/* ------------------------------------------------------------------ */

export const toolDefs = [
  {
    type: 'function' as const,
    function: {
      name: 'search_knowledge_base',
      description: 'Search policies, FAQs, objection handling, programme and competitor docs.',
      parameters: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'], additionalProperties: false },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'get_programme',
      description: 'Exact fee, EMI, duration and prerequisites for one programme. Call before stating any fee.',
      parameters: {
        type: 'object',
        properties: { query: { type: 'string', description: 'name, slug or track' } },
        required: ['query'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'list_programmes',
      description: 'Catalogue list, optionally filtered by track or max fee.',
      parameters: {
        type: 'object',
        properties: { track: { type: 'string', enum: ['ai', 'data', 'software', 'cloud'] }, maxFeeInr: { type: 'number' } },
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'compare_competitor',
      description: 'Verified competitor price and positioning. Never quote a competitor without this.',
      parameters: { type: 'object', properties: { name: { type: 'string' } }, required: ['name'], additionalProperties: false },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'check_fee_policy',
      description: 'Max discount allowed, scholarship and EMI levers, whether to escalate. Call before answering any discount request.',
      parameters: {
        type: 'object',
        properties: { requestedDiscountPercent: { type: 'number' }, sameDayBooking: { type: 'boolean' } },
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'save_lead_details',
      description: 'Save contact details and any qualification facts learned: role, experience, budget, timeline, goal.',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          email: { type: 'string' },
          phone: { type: 'string' },
          city: { type: 'string' },
          role: { type: 'string' },
          experienceYears: { type: 'number' },
          budgetInr: { type: 'number', description: 'total budget in rupees, plain number' },
          timeline: { type: 'string' },
          goal: { type: 'string' },
          educationStatus: { type: 'string' },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'list_counselling_slots',
      description: 'Next available 45-minute counselling slots, Mon-Sat 10:00-19:00 IST.',
      parameters: { type: 'object', properties: { daysAhead: { type: 'number' } }, additionalProperties: false },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'book_counselling',
      description: 'Book a counselling session or the free scholarship test, after the customer agrees a specific slot.',
      parameters: {
        type: 'object',
        properties: {
          slotId: { type: 'string' },
          kind: { type: 'string', enum: ['counselling', 'scholarship_test'] },
          programme: { type: 'string' },
        },
        required: ['slotId'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'set_communication_preference',
      description: 'Record consent or opt-out. If they ask to stop, set optOut true immediately.',
      parameters: {
        type: 'object',
        properties: {
          optOut: { type: 'boolean' },
          email: { type: 'boolean' },
          whatsapp: { type: 'boolean' },
          call: { type: 'boolean' },
          preferredChannel: { type: 'string', enum: ['web', 'email', 'whatsapp', 'call'] },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'escalate_to_human',
      description: 'Hand over to a human. Required for discounts above policy, refunds, legal, pricing gaps, team purchases, distress.',
      parameters: {
        type: 'object',
        properties: { reason: { type: 'string' }, urgency: { type: 'string', enum: ['immediate', '4h', '1day'] } },
        required: ['reason', 'urgency'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'schedule_follow_up',
      description: 'Schedule future outreach when the customer names a time or a clear next step exists.',
      parameters: {
        type: 'object',
        properties: {
          channel: { type: 'string', enum: ['email', 'whatsapp', 'call'] },
          delayHours: { type: 'number' },
          reason: { type: 'string' },
        },
        required: ['channel', 'delayHours', 'reason'],
        additionalProperties: false,
      },
    },
  },
]

/* ------------------------------------------------------------------ */
/* Executors                                                          */
/* ------------------------------------------------------------------ */

const NO_MATCH = { type: 'function' as const }

function titleCase(s: string) {
  return s.replace(/\b\w/g, (c) => c.toUpperCase())
}

export async function runTool(name: string, args: Record<string, unknown>, ctx: ToolContext): Promise<ToolResult> {
  const db = await getDb()
  ctx.toolLog.push(name)
  let result: ToolResult

  try {
    switch (name) {
      case 'search_knowledge_base': {
        await guard('rag')
        const kinds = Array.isArray(args.kinds) ? (args.kinds as string[]) : undefined
        const hits = await retrieve(String(args.query ?? ''), 4, kinds)
        // Low scores mean "the KB does not cover this" - surface that explicitly
        // instead of handing the model weak context it will over-read.
        const strong = hits.filter((h) => h.score >= 4)
        result = {
          ok: true,
          data: {
            found: strong.length > 0,
            confidence: strong.length ? 'high' : hits.length ? 'low' : 'none',
            chunks: (strong.length ? strong : hits.slice(0, 2)).map((h) => ({
              docId: h.docId,
              title: h.title,
              content: h.content,
            })),
          },
          note:
            strong.length === 0
              ? 'No strong match in the knowledge base. Do not guess - say you will confirm and escalate if needed.'
              : undefined,
        }
        break
      }

      case 'get_programme': {
        await guard('pricing')
        const q = String(args.query ?? '').toLowerCase()
        const rows = await db.select().from(schema.products).where(eq(schema.products.active, true))
        const scored = rows
          .map((p) => {
            const hay = `${p.name} ${p.slug} ${p.track} ${p.sku} ${p.bestFor}`.toLowerCase()
            let s = 0
            for (const word of q.split(/\s+/).filter((w) => w.length > 2)) if (hay.includes(word)) s += 2
            if (hay.includes(q)) s += 5
            if (p.track === q) s += 3
            return { p, s }
          })
          .sort((a, b) => b.s - a.s)
        const best = scored[0]
        if (!best || best.s === 0) {
          result = {
            ok: false,
            error: 'no_programme_match',
            note: 'No programme matches that query. The catalogue has: ' + rows.map((r) => r.name).join(', ') + '. If the customer asked for something we do not offer, say so and escalate.',
          }
          break
        }
        result = {
          ok: true,
          data: {
            slug: best.p.slug,
            name: best.p.name,
            feeInr: best.p.priceInr,
            feeFormatted: money(best.p.priceInr),
            listPriceInr: best.p.listPriceInr,
            emiMonths: best.p.emiMonths,
            emiPerMonthInr: best.p.emiInr,
            emiFormatted: money(best.p.emiInr) + ' per month',
            durationWeeks: best.p.durationWeeks,
            prerequisites: best.p.prerequisites,
            outcomes: best.p.outcomes,
            includes: best.p.includes,
            bestFor: best.p.bestFor,
            placementSupport: best.p.placementSupport,
          },
        }
        break
      }

      case 'list_programmes': {
        await guard('pricing')
        const rows = await db.select().from(schema.products).where(eq(schema.products.active, true))
        const filtered = rows.filter(
          (p) =>
            (!args.track || p.track === args.track) &&
            (!args.maxFeeInr || p.priceInr <= Number(args.maxFeeInr)),
        )
        result = {
          ok: true,
          data: {
            programmes: filtered.map((p) => ({
              slug: p.slug,
              name: p.name,
              track: p.track,
              feeInr: p.priceInr,
              feeFormatted: money(p.priceInr),
              emiFormatted: money(p.emiInr) + '/month',
              durationWeeks: p.durationWeeks,
              bestFor: p.bestFor,
            })),
            total: filtered.length,
          },
        }
        break
      }

      case 'compare_competitor': {
        const q = String(args.name ?? '').toLowerCase().replace(/[^a-z]/g, '')
        const rows = await db.select().from(schema.competitors)
        const hit = rows.find((r) => r.name.toLowerCase().replace(/[^a-z]/g, '').includes(q) || q.includes(r.name.toLowerCase()))
        if (!hit) {
          result = {
            ok: false,
            error: 'unknown_competitor',
            note: `No verified data for "${args.name}". Known: ${rows.map((r) => r.name).join(', ')}. Do not estimate a competitor price - say you will confirm and escalate.`,
          }
          break
        }
        result = {
          ok: true,
          data: {
            name: hit.name,
            programme: hit.program,
            priceInr: hit.priceInr,
            priceFormatted: money(hit.priceInr),
            verifiedOn: hit.verifiedOn,
            strengths: hit.strengths,
            weaknesses: hit.weaknesses,
            guidance:
              'Be candid if they are cheaper. Compare on cohort size, who teaches, capstone review and career services. Never disparage. Always attach the verification date.',
          },
        }
        break
      }

      case 'check_fee_policy': {
        const requested = Number(args.requestedDiscountPercent ?? 0)
        const sameDay = Boolean(args.sameDayBooking)
        const maxAllowed = sameDay ? 10 : 5
        const needsEscalation = requested > 10
        result = {
          ok: true,
          data: {
            maxDiscountPercentNow: maxAllowed,
            absolutePolicyCeilingPercent: 10,
            requestedPercent: requested || null,
            mayOffer: requested && requested <= maxAllowed ? Math.min(requested, maxAllowed) : maxAllowed,
            needsEscalation,
            scholarshipMaxInr: 35000,
            emiMonths: 12,
            levers: [
              `Up to ${maxAllowed}% today${sameDay ? ' because they are booking a counselling slot today' : ', or 10% if they book a counselling slot today'}`,
              'Scholarship test worth up to ₹35,000 off',
              'No-cost EMI over 12 months',
            ],
            rule:
              requested > 10
                ? 'Above 10% is outside agent authority. Explain the policy once, then escalate to a senior advisor with a 4 business hour SLA. Do not imply a larger discount is possible.'
                : 'Stay within the stated maximum. Never invent a coupon or a manager approval.',
          },
        }
        break
      }

      case 'save_lead_details': {
        const rows = await db.select().from(schema.leads).where(eq(schema.leads.id, ctx.leadId)).limit(1)
        const lead = rows[0]
        if (!lead) {
          result = { ok: false, error: 'lead_not_found' }
          break
        }
        const contact: Record<string, string> = {}
        for (const k of ['name', 'email', 'phone', 'city'] as const) {
          if (typeof args[k] === 'string' && args[k]) contact[k] = args[k] as string
        }
        const merged = { ...lead.qualification }
        for (const k of ['role', 'experienceYears', 'budgetInr', 'timeline', 'goal', 'educationStatus'] as const) {
          if (args[k] !== undefined && args[k] !== null && args[k] !== '') (merged as Record<string, unknown>)[k] = args[k]
        }

        // Contradiction detection: surfaced so the model asks which value is
        // right instead of silently picking one and pitching on it.
        const contradictions: string[] = []
        if (
          typeof merged.experienceYears === 'number' &&
          merged.experienceYears > 0 &&
          /student|fresher/i.test(merged.educationStatus ?? '')
        ) {
          contradictions.push(
            `educationStatus says "${merged.educationStatus}" but experienceYears is ${merged.experienceYears} - ask which is correct`,
          )
        }
        const feeFloor = 159000
        if (typeof merged.budgetInr === 'number' && merged.budgetInr > 0 && merged.budgetInr < feeFloor) {
          contradictions.push(
            `budget of ₹${merged.budgetInr.toLocaleString('en-IN')} is below the cheapest programme at ${money(feeFloor)} - name the gap honestly, or say we cannot help at this budget`,
          )
        }
        merged.contradictions = contradictions
        const required = ['role', 'experienceYears', 'budgetInr', 'timeline', 'goal']
        merged.missing = required.filter((k) => (merged as Record<string, unknown>)[k] === undefined)
        if (contradictions.length) merged.confidence = 0.4

        await db
          .update(schema.leads)
          .set({ ...contact, qualification: merged, updatedAt: new Date() })
          .where(eq(schema.leads.id, ctx.leadId))
        result = {
          ok: true,
          data: { saved: Object.keys(contact), qualification: merged, contradictions, missing: merged.missing },
          note: contradictions.length ? 'Address the contradiction directly - ask which is correct.' : undefined,
        }
        break
      }

      case 'list_counselling_slots': {
        const days = Number(args.daysAhead ?? 5)
        const slots = await availableSlots(days)
        result = {
          ok: true,
          data: {
            timezone: 'Asia/Kolkata (IST)',
            slots: slots.slice(0, 6).map((s) => ({ slotId: s.id, label: s.label, startIst: s.startIst })),
          },
        }
        break
      }

      case 'book_counselling': {
        const kind = String(args.kind ?? 'counselling')
        const slotId = String(args.slotId ?? '')
        const start = new Date(slotId.replace(/^slot-/, ''))
        if (!slotId.startsWith('slot-') || Number.isNaN(start.getTime())) {
          result = { ok: false, error: 'invalid_slot', note: 'Call list_counselling_slots and use a slotId from the result.' }
          break
        }
        if (!isBookable(start)) {
          result = { ok: false, error: 'slot_outside_hours', note: 'Slots are Mon-Sat 10:00-19:00 IST with 2h lead time.' }
          break
        }
        const [lead] = await db.select().from(schema.leads).where(eq(schema.leads.id, ctx.leadId)).limit(1)
        if (!lead) {
          result = { ok: false, error: 'lead_not_found' }
          break
        }
        if (lead.optedOut) {
          result = { ok: false, error: 'opted_out', note: 'This customer has opted out. Do not book anything for them.' }
          break
        }
        const clash = await db.select().from(schema.callbacks).where(eq(schema.callbacks.slotStart, start)).limit(1)
        if (clash.length) {
          result = { ok: false, error: 'slot_taken', note: 'That slot is gone. Offer another from list_counselling_slots.' }
          break
        }
        if (kind === 'scholarship_test') {
          const qualTransition = nextStage(lead.stage as Stage, 'qualified')
          await db
            .update(schema.leads)
            .set({
              ...(qualTransition.rejected ? {} : { stage: qualTransition.stage }),
              nextActionAt: start,
              updatedAt: new Date(),
            })
            .where(eq(schema.leads.id, ctx.leadId))
          await logEvent(ctx, 'scholarship_test_booked', { at: start.toISOString() })
          result = {
            ok: true,
            data: {
              booked: true,
              kind: 'scholarship_test',
              label: istLabel(start),
              format: '45-minute online aptitude and reasoning test',
              note: 'Free to take. 70+ earns up to ₹35,000 off; 55-69 up to ₹15,000. Never promise the amount before the score.',
            },
          }
          break
        }
        const end = new Date(start.getTime() + 45 * 60_000)
        await db.insert(schema.callbacks).values({
          leadId: ctx.leadId,
          slotStart: start,
          slotEnd: end,
          status: 'booked',
          notes: typeof args.programme === 'string' ? `Programme: ${args.programme}` : undefined,
        })
        // Stage changes only through the transition table. Writing 'booked'
        // directly let a booking regress an enrolled lead, resurrect a lost one,
        // or overwrite an opt-out record.
        const bookedTransition = nextStage(lead.stage as Stage, 'booked')
        if (bookedTransition.rejected && lead.stage !== 'booked') {
          result = {
            ok: false,
            error: 'illegal_transition',
            note: `Cannot move this lead from ${lead.stage} to booked. Take the request and escalate instead.`,
          }
          break
        }
        await db
          .update(schema.leads)
          .set({ stage: 'booked', nextActionAt: start, updatedAt: new Date() })
          .where(eq(schema.leads.id, ctx.leadId))
        await logEvent(ctx, 'counselling_booked', { slotId, start: start.toISOString() })
        result = {
          ok: true,
          data: {
            booked: true,
            label: istLabel(start),
            startsAt: start.toISOString(),
            timezone: 'Asia/Kolkata (IST)',
            durationMinutes: 45,
            note: 'Confirm the date, time and timezone back to the customer in your reply.',
          },
        }
        break
      }

      case 'set_communication_preference': {
        const rows = await db.select().from(schema.leads).where(eq(schema.leads.id, ctx.leadId)).limit(1)
        const lead = rows[0]
        if (!lead) {
          result = { ok: false, error: 'lead_not_found' }
          break
        }
        const consent = { ...lead.consent, updatedAt: new Date().toISOString() }
        for (const k of ['email', 'whatsapp', 'call'] as const) {
          if (typeof args[k] === 'boolean') consent[k] = args[k] as boolean
        }
        const optOut = args.optOut === true
        const patch: Record<string, unknown> = {
          consent,
          preferredChannel: typeof args.preferredChannel === 'string' ? args.preferredChannel : lead.preferredChannel,
          updatedAt: new Date(),
        }
        if (optOut) {
          patch.optedOut = true
          patch.optedOutAt = new Date()
          patch.stage = 'opted_out'
          patch.nextActionAt = null
        }
        await db.update(schema.leads).set(patch).where(eq(schema.leads.id, ctx.leadId))
        const withdrawn = (['email', 'whatsapp', 'call'] as const).filter((c) => args[c] === false)
        if (optOut) {
          // Cancelling scheduled outreach is part of the opt-out, not a later step.
          await db
            .update(schema.followUps)
            .set({ status: 'cancelled', blockedReason: 'customer_opt_out' })
            .where(and(eq(schema.followUps.leadId, ctx.leadId), eq(schema.followUps.status, 'scheduled')))
          await logEvent(ctx, 'opted_out', {})
        } else if (withdrawn.length) {
          // Withdrawing consent for ONE channel must cancel that channel's queue.
          // Previously only a full opt-out cancelled anything, so a customer who
          // said "stop emailing me" still received the next scheduled email.
          for (const ch of withdrawn) {
            await db
              .update(schema.followUps)
              .set({ status: 'cancelled', blockedReason: `consent_withdrawn_${ch}` })
              .where(
                and(
                  eq(schema.followUps.leadId, ctx.leadId),
                  eq(schema.followUps.status, 'scheduled'),
                  eq(schema.followUps.channel, ch),
                ),
              )
          }
          await logEvent(ctx, 'consent_updated', consent as unknown as Record<string, unknown>)
        } else {
          await logEvent(ctx, 'consent_updated', consent as unknown as Record<string, unknown>)
        }
        result = {
          ok: true,
          data: {
            consent,
            optedOut: optOut,
            note: optOut
              ? 'All outreach cancelled permanently. Confirm removal in one sentence and do not attempt to retain the customer.'
              : 'Preference saved.',
          },
        }
        break
      }

      case 'escalate_to_human': {
        const urgency = String(args.urgency ?? '4h')
        const sla = urgency === 'immediate' ? 'Immediate' : urgency === '1day' ? '1 business day' : '4 business hours'
        await db
          .update(schema.leads)
          .set({ stage: 'escalated', owner: 'human', nextActionAt: null, updatedAt: new Date() })
          .where(eq(schema.leads.id, ctx.leadId))
        await db
          .update(schema.followUps)
          .set({ status: 'cancelled', blockedReason: 'escalated_to_human' })
          .where(and(eq(schema.followUps.leadId, ctx.leadId), eq(schema.followUps.status, 'scheduled')))
        await logEvent(ctx, 'escalated', { reason: args.reason, urgency, sla })
        result = {
          ok: true,
          data: {
            escalated: true,
            reason: args.reason,
            sla,
            note: `Tell the customer a human advisor will follow up within ${sla}. Stop selling in this thread.`,
          },
        }
        break
      }

      case 'schedule_follow_up': {
        const hours = Number(args.delayHours ?? 24)
        const rows = await db.select().from(schema.leads).where(eq(schema.leads.id, ctx.leadId)).limit(1)
        const lead = rows[0]
        if (!lead) {
          result = { ok: false, error: 'lead_not_found' }
          break
        }
        if (lead.optedOut) {
          result = { ok: false, error: 'opted_out', note: 'This customer has opted out. No follow-up may be scheduled.' }
          break
        }
        const channel = String(args.channel ?? 'email')
        const consentFlags = (lead.consent ?? {}) as { email?: boolean; whatsapp?: boolean; call?: boolean }
        if (channel === 'email' && consentFlags.email !== true) {
          result = { ok: false, error: 'no_email_consent', note: 'No email consent on file. Do not schedule an email.' }
          break
        }
        if (channel === 'whatsapp' && consentFlags.whatsapp !== true) {
          result = { ok: false, error: 'no_whatsapp_consent', note: 'No WhatsApp consent on file. Do not schedule one.' }
          break
        }
        if (channel === 'call' && consentFlags.call !== true) {
          result = { ok: false, error: 'no_call_consent', note: 'No phone consent on file. Do not schedule a call.' }
          break
        }
        const when = new Date(Date.now() + hours * 3600_000)
        await db.insert(schema.followUps).values({
          leadId: ctx.leadId,
          channel,
          scheduledFor: when,
          reason: String(args.reason ?? 'requested by agent'),
          status: 'scheduled',
          context: { source: 'agent', conversationId: ctx.conversationId },
        })
        await db
          .update(schema.leads)
          .set({ nextActionAt: when, updatedAt: new Date() })
          .where(eq(schema.leads.id, ctx.leadId))
        result = {
          ok: true,
          data: { scheduled: true, channel, when: istLabel(when), note: 'Confirm the timing loosely to the customer.' },
        }
        break
      }

      default:
        result = { ok: false, error: `unknown_tool:${name}` }
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    // A tool failure is data for the model, not a crash: it must degrade honestly.
    result = {
      ok: false,
      error: 'tool_failed',
      note: `The ${name} tool failed (${message.slice(0, 120)}). Do not guess the answer. Tell the customer you will confirm and set expectations, and escalate if this blocks the sale.`,
    }
  }

  noteFigures(ctx, result.data ?? result)
  return result
}

function deriveDisposition(intent: string, objectionsList: string[]): string {
  if (intent === 'opt_out') return 'opted_out'
  if (intent === 'booking') return 'booking_requested'
  if (intent === 'enroll') return 'enrolled_intent'
  const known = objectionsList.filter((o) => objections.some((x) => x.code === o))
  if (known.includes('discount') || known.includes('price')) return 'price_objection'
  if (known.includes('competitor')) return 'competitor_comparison'
  if (known.includes('undecided')) return 'undecided'
  if (intent === 'pricing') return 'pricing_enquiry'
  if (intent === 'policy_question') return 'policy_question'
  return intent === 'comparison' ? 'competitor_comparison' : 'engaged'
}

/**
 * Deterministic stage proposal from the disposition signal. The model does not
 * get to set the stage directly - it logs a disposition and this maps it,
 * through the legal transition table.
 */
export function proposeStage(current: Stage, intent: string, hasObjection: boolean): Stage | null {
  const map: Record<string, Stage> = {
    opt_out: 'opted_out',
    booking: 'booked',
    enroll: 'enrolled',
    pricing: 'pitched',
    comparison: 'objection',
    objection: 'objection',
    policy_question: 'engaged',
    qualify: 'qualified',
    enquiry: 'engaged',
    support: 'engaged',
  }
  const target = map[intent]
  if (!target) return null
  const wanted: Stage = hasObjection && ['pitched', 'engaged', 'qualified'].includes(current) ? 'objection' : target
  if (wanted === current) return null
  const res = nextStage(current, wanted)
  return res.rejected ? null : res.stage
}

async function logEvent(ctx: ToolContext, type: string, payload: Record<string, unknown>) {
  const db = await getDb()
  await db.insert(schema.events).values({
    leadId: ctx.leadId,
    conversationId: ctx.conversationId,
    type,
    payload,
  })
}

/* ---------------------------- slots ------------------------------- */

export const IST_OFFSET_MIN = 330

export function istLabel(d: Date): string {
  return d.toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  })
}

/** Business hours in IST: Mon-Sat, 10:00-19:00, 45-minute slots, 2h lead time. */
function isBookable(start: Date): boolean {
  const ist = new Date(start.getTime() + IST_OFFSET_MIN * 60_000)
  const day = ist.getUTCDay()
  const hour = ist.getUTCHours()
  const minute = ist.getUTCMinutes()
  if (day === 0) return false
  if (hour < 10 || hour > 18) return false
  if (hour === 18 && minute > 15) return false
  return start.getTime() > Date.now() + 2 * 3600_000
}

export async function availableSlots(daysAhead = 5) {
  const db = await getDb()
  const now = new Date()
  const horizon = now.getTime() + Math.max(daysAhead, 1) * 86_400_000
  const taken = await db
    .select({ slotStart: schema.callbacks.slotStart })
    .from(schema.callbacks)
    .where(and(gte(schema.callbacks.slotStart, now), eq(schema.callbacks.status, 'booked')))
  const takenSet = new Set(taken.map((t) => t.slotStart.toISOString()))

  const slots: { id: string; label: string; startIst: string; start: Date }[] = []
  for (let t = now.getTime() + 2 * 3600_000; t < horizon && slots.length < 12; t += 45 * 60_000) {
    const d = new Date(Math.ceil(t / (45 * 60_000)) * 45 * 60_000)
    if (!isBookable(d)) continue
    if (takenSet.has(d.toISOString())) continue
    slots.push({ id: `slot-${d.toISOString()}`, label: istLabel(d), startIst: d.toISOString(), start: d })
  }
  return slots
}
