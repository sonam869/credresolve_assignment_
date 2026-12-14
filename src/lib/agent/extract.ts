import { and, eq } from 'drizzle-orm'
import { getDb, schema } from '@/db/client'
import { llmJson } from '../llm'
import { objections as objectionLibrary } from '@/content/business'
import { nextStage, type Stage } from './stages'

/**
 * Post-turn extraction.
 *
 * Bookkeeping is not a conversation skill, so it is not left to the chat model.
 * After every turn a cheap, low-temperature model reads the exchange and writes
 * a structured disposition: intent, objections, programmes discussed, and any
 * qualification facts newly revealed.
 *
 * Two reasons this is a separate step rather than a tool the agent may call:
 *   1. Reliability. Reporting must not depend on the model remembering a chore
 *      mid-conversation; that is exactly when it forgets.
 *   2. Cost. Extraction runs on the cheap model with a tight schema, which is
 *      cheaper than a tool round on the conversational model.
 */

export type Extraction = {
  intent:
    | 'enquiry'
    | 'pricing'
    | 'comparison'
    | 'objection'
    | 'booking'
    | 'opt_out'
    | 'policy_question'
    | 'qualify'
    | 'enroll'
    | 'support'
  objections: string[]
  productsDiscussed: string[]
  sentiment: 'positive' | 'neutral' | 'hesitant' | 'negative'
  confidence: number
  summary: string
  nextStep: string
  qualification: {
    role: string
    experienceYears: string
    budgetInr: string
    timeline: string
    goal: string
    educationStatus: string
  }
  contradiction: boolean
}

const SCHEMA = {
  type: 'object',
  properties: {
    intent: {
      type: 'string',
      enum: ['enquiry', 'pricing', 'comparison', 'objection', 'booking', 'opt_out', 'policy_question', 'qualify', 'enroll', 'support'],
    },
    objections: {
      type: 'array',
      items: {
        type: 'string',
        enum: ['price', 'discount', 'competitor', 'undecided', 'timing', 'partner', 'placement', 'fit', 'ai-displacement'],
      },
    },
    productsDiscussed: { type: 'array', items: { type: 'string' } },
    sentiment: { type: 'string', enum: ['positive', 'neutral', 'hesitant', 'negative'] },
    confidence: { type: 'number' },
    summary: { type: 'string' },
    nextStep: { type: 'string' },
    // Strict JSON mode on this provider rejects union types and requires every
    // property to be required, so "unknown" is the empty string and numbers
    // arrive as numeric strings which we parse below.
    qualification: {
      type: 'object',
      properties: {
        role: { type: 'string' },
        experienceYears: { type: 'string' },
        budgetInr: { type: 'string' },
        timeline: { type: 'string' },
        goal: { type: 'string' },
        educationStatus: { type: 'string' },
      },
      required: ['role', 'experienceYears', 'budgetInr', 'timeline', 'goal', 'educationStatus'],
      additionalProperties: false,
    },
    contradiction: { type: 'boolean' },
  },
  required: [
    'intent',
    'objections',
    'productsDiscussed',
    'sentiment',
    'confidence',
    'summary',
    'nextStep',
    'qualification',
    'contradiction',
  ],
  additionalProperties: false,
}

/** Last-resort classifier. Keyword matching only, deliberately simple. */
export function heuristicExtraction(message: string): Extraction {
  const m = message.toLowerCase()
  const objections: string[] = []
  if (/too (expensive|much)|can'?t afford|budget is|out of my budget/.test(m)) objections.push('price')
  if (/discount|%|<num>off|reduce the fee|negotiate/.test(m) || /%/.test(m)) objections.push('discount')
  if (/scaler|upgrad|simplilearn|bosscoder|competitor|cheaper/.test(m)) objections.push('competitor')
  if (/let me think|not sure|think about it|get back to you/.test(m)) objections.push('undecided')
  if (/no time|busy|hectic|after (my )?appraisal|next quarter/.test(m)) objections.push('timing')
  if (/wife|husband|parents|family|partner/.test(m)) objections.push('partner')
  if (/guarantee|placement|package|lpa/.test(m)) objections.push('placement')
  if (/non[- ]?cs|mechanical|civil|no coding|from scratch/.test(m)) objections.push('fit')
  if (/ai will (replace|take)|future proof/.test(m)) objections.push('ai-displacement')

  const intent: Extraction['intent'] = /stop messag|remove my|do not contact|unsubscribe|not interested/.test(m)
    ? 'opt_out'
    : /book|call me|schedule|slot/.test(m)
      ? 'booking'
      : /guarantee|refund|policy|eligib|prerequisite/.test(m)
        ? 'policy_question'
        : /compar|vs|difference/.test(m)
          ? 'comparison'
          : objectives_(m, objections)
  const sentiment: Extraction['sentiment'] = intent === 'opt_out' ? 'negative' : objections.length ? 'hesitant' : 'neutral'

  return {
    intent,
    objections,
    productsDiscussed: [],
    sentiment,
    confidence: 0.3,
    summary: 'Inferred by fallback classifier.',
    nextStep: '',
    qualification: { role: '', experienceYears: '', budgetInr: '', timeline: '', goal: '', educationStatus: '' },
    contradiction: false,
  }
}

function objectives_(m: string, objections: string[]): Extraction['intent'] {
  if (/how much|fee|price|cost|emi/.test(m)) return 'pricing'
  if (objections.length) return 'objection'
  return 'enquiry'
}

const CODE_FOR_INTENT: Record<string, string> = {
  opt_out: 'opted_out',
  booking: 'booking_requested',
  enroll: 'enrolled_intent',
  pricing: 'pricing_enquiry',
  comparison: 'competitor_comparison',
  objection: 'engaged_objection',
  policy_question: 'policy_question',
  qualify: 'qualifying',
  enquiry: 'engaged',
  support: 'support',
}

export async function extractAndRecord(input: {
  leadId: string
  conversationId: string
  userMessage: string
  reply: string
}): Promise<{ extraction: Extraction | null; costUsd: number }> {
  const db = await getDb()
  const [lead] = await db.select().from(schema.leads).where(eq(schema.leads.id, input.leadId)).limit(1)

  const objectionCodes = objectionLibrary.map((o) => `${o.code}: ${o.label}`).join('\n')

  const FALLBACK_COST = 0.00012
  let data: Extraction | null = null
  let result = { costUsd: 0, model: 'heuristic-fallback' } as { costUsd: number; model: string }
  try {
    const out = await llmJson<Extraction>({
      role: 'extract',
      temperature: 0,
      // A schema-shaped completion that gets truncated is invalid JSON, which
      // providers report as a validation failure rather than a length error.
      // The cap has to fit the whole object, not the average object.
      maxTokens: 900,
      name: 'disposition',
      schema: SCHEMA,
      messages: [
        {
          role: 'system',
          content: `You classify a sales conversation for an Indian upskilling company. You return only JSON. Do not infer facts the customer did not state.

Known objection codes:
${objectionCodes}

Rules:
- "intent" is what the customer wanted in this exchange, not what we want.
- "qualification" contains only facts the customer explicitly stated in this exchange. Use "" for anything unstated - never guess. experienceYears and budgetInr are numeric strings in rupees and years, so "50k" becomes "50000" and "4 years" becomes "4".
- "contradiction" is true only if the customer said two things that cannot both be true.
- "summary" is one factual sentence about what happened, no sales language.`,
        },
        {
          role: 'user',
          content: `Earlier qualification on file: ${JSON.stringify(lead?.qualification ?? {})}

Customer: ${input.userMessage}

Agent: ${input.reply.slice(0, 1200)}`,
        },
      ],
    })
    data = out.data
    result = { costUsd: out.result.costUsd, model: out.result.model }
  } catch (err) {
    // Extraction is bookkeeping: it must never take the conversation, or the
    // reporting layer, down with it.
    console.warn('[extract] model extraction failed, using fallback:', err instanceof Error ? err.message : err)
    result = { costUsd: FALLBACK_COST, model: 'heuristic-fallback' }
  }

  if (!data) {
    // Deterministic fallback: keyword-level signal is far better than an empty
    // disposition, because an empty disposition corrupts every downstream
    // report. Marked with low confidence so it is visibly inferred.
    const heuristic = heuristicExtraction(input.userMessage)
    await db.insert(schema.dispositions).values({
      leadId: input.leadId,
      conversationId: input.conversationId,
      code: CODE_FOR_INTENT[heuristic.intent] ?? 'engaged',
      intent: heuristic.intent,
      sentiment: heuristic.sentiment,
      confidence: 0.3,
      objections: heuristic.objections,
      productsDiscussed: [],
      summary: 'Inferred by fallback classifier (extraction model unavailable).',
      model: 'heuristic-fallback',
    })
    return { extraction: heuristic, costUsd: result.costUsd }
  }

  // Schema downgrades (plain JSON mode) lose enum enforcement, so every
  // enumerated field is re-validated here rather than trusted.
  const ALLOWED_INTENTS: Extraction['intent'][] = [
    'enquiry', 'pricing', 'comparison', 'objection', 'booking', 'opt_out', 'policy_question', 'qualify', 'enroll', 'support',
  ]
  if (!ALLOWED_INTENTS.includes(data.intent)) {
    data.intent = heuristicExtraction(input.userMessage).intent
  }
  const ALLOWED_SENTIMENT = ['positive', 'neutral', 'hesitant', 'negative']
  if (!ALLOWED_SENTIMENT.includes(data.sentiment)) data.sentiment = 'neutral'

  const objections = (data.objections ?? []).filter((o) => objectionLibrary.some((x) => x.code === o))
  const confidence = Math.max(0, Math.min(1, Number(data.confidence) || 0.6))

  await db.insert(schema.dispositions).values({
    leadId: input.leadId,
    conversationId: input.conversationId,
    code: CODE_FOR_INTENT[data.intent] ?? 'engaged',
    intent: data.intent,
    sentiment: data.sentiment ?? 'neutral',
    confidence,
    objections,
    productsDiscussed: data.productsDiscussed ?? [],
    nextStep: data.nextStep ?? null,
    summary: data.summary ?? '',
    model: result.model,
  })

  if (lead) {
    const mergedQual = { ...lead.qualification }
    for (const [k, v] of Object.entries(data.qualification ?? {})) {
      if (v === undefined || v === null || v === '') continue // unknown must not clobber
      if (k === 'experienceYears' || k === 'budgetInr') {
        const n = Number(String(v).replace(/[^0-9.]/g, ''))
        if (Number.isFinite(n)) (mergedQual as Record<string, unknown>)[k] = n
      } else {
        (mergedQual as Record<string, unknown>)[k] = v
      }
    }

    const contradictions: string[] = []
    if (
      typeof mergedQual.experienceYears === 'number' &&
      mergedQual.experienceYears > 0 &&
      /student|fresher/i.test(mergedQual.educationStatus ?? '')
    ) {
      contradictions.push('stated as a student while also reporting professional experience')
    }
    if (typeof mergedQual.budgetInr === 'number' && mergedQual.budgetInr > 0 && mergedQual.budgetInr < 159000) {
      contradictions.push('budget is below the cheapest programme fee')
    }
    if (data.contradiction && !contradictions.length) contradictions.push('customer reported conflicting facts')
    if (contradictions.length) mergedQual.contradictions = contradictions

    const memory = {
      ...lead.memory,
      objections: Array.from(new Set([...(lead.memory?.objections ?? []), ...objections])),
      productsDiscussed: Array.from(
        new Set([...(lead.memory?.productsDiscussed ?? []), ...(data.productsDiscussed ?? [])]),
      ),
    }

    // Stage proposal goes through the legal transition table; extraction never
    // gets to set a stage directly.
    const intentStage: Record<string, Stage> = {
      opt_out: 'opted_out',
      booking: 'booked',
      enroll: 'enrolled',
      pricing: 'pitched',
      comparison: 'objection',
      objection: 'objection',
      qualify: 'qualified',
      policy_question: 'engaged',
      enquiry: 'engaged',
      support: 'engaged',
    }
    const proposed = intentStage[data.intent]
    const current = lead.stage as Stage
    const target =
      objections.length && ['pitched', 'engaged', 'qualified'].includes(current) ? ('objection' as Stage) : proposed
    const transition = target ? nextStage(current, target) : { stage: current, rejected: true }

    const intentScore = Math.min(
      1,
      (lead.intentScore ?? 0) * 0.7 +
        (data.intent === 'booking' || data.intent === 'enroll' ? 0.6 : data.intent === 'pricing' ? 0.35 : 0.2),
    )

    // An opt-out detected by the extractor is a consent event, not just a stage
    // label. Without this the suppression record stays empty and the next
    // system prompt tells the model the customer has not opted out.
    const isOptOut = data.intent === 'opt_out'
    await db
      .update(schema.leads)
      .set({
        qualification: mergedQual,
        memory,
        intentScore,
        ...(transition.rejected ? {} : { stage: transition.stage }),
        ...(isOptOut ? { optedOut: true, optedOutAt: new Date(), nextActionAt: null } : {}),
        updatedAt: new Date(),
      })
      .where(eq(schema.leads.id, input.leadId))

    if (isOptOut) {
      await db
        .update(schema.followUps)
        .set({ status: 'cancelled', blockedReason: 'customer_opt_out' })
        .where(and(eq(schema.followUps.leadId, input.leadId), eq(schema.followUps.status, 'scheduled')))
      await db.insert(schema.events).values({
        leadId: input.leadId,
        conversationId: input.conversationId,
        type: 'opted_out',
        payload: { detectedBy: 'extraction' },
      })
    }

    if (transition.rejected && target && target !== current) {
      await db.insert(schema.events).values({
        leadId: input.leadId,
        conversationId: input.conversationId,
        type: 'stage_transition_rejected',
        payload: { from: current, to: target, intent: data.intent },
      })
    }
  }

  return { extraction: data, costUsd: result.costUsd }
}
