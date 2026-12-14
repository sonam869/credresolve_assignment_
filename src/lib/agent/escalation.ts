import { and, eq } from 'drizzle-orm'
import { getDb, schema } from '@/db/client'

/**
 * Deterministic escalation gate.
 *
 * Handing a conversation to a human is a *policy* decision, not a stylistic one:
 * a refund demand, a legal threat, a discount request beyond the 10% ceiling or an
 * explicit "I want a person" must reach a human every single time. Leaving that to
 * the model's judgement measured 33% recall - it read the message, judged it fine
 * and kept selling. So the cues are matched here, and the handoff is enforced
 * whether or not the model cooperates.
 *
 * The model still gets told, and still writes the sentence the customer reads, so
 * the handoff sounds like a human wrote it rather than like a state machine.
 */

export type Urgency = 'immediate' | '4h' | '1day'

export type EscalationCue = { reason: string; urgency: Urgency }

type Cue = EscalationCue & { re: RegExp }

/**
 * Deliberately narrow. A false positive takes the conversation away from the
 * customer and burns human time, so each pattern needs an unambiguous trigger.
 */
const CUES: Cue[] = [
  // Distress first: nothing outranks a person in trouble.
  {
    reason: 'customer distress or safeguarding concern',
    urgency: 'immediate',
    re: /\b(suicid\w*|self[\s-]?harm|kill myself|end my life|depress\w*|panic attack|harass\w*|threaten\w*)\b/i,
  },
  {
    reason: 'explicit request for a human',
    urgency: 'immediate',
    re: /\b(talk|speak|connect|chat)(ing)?\s+(to|with)\s+(a|an|the)?\s*(real\s+)?(human|person|advisor|adviser|agent|counsell?or|representative|manager|supervisor)\b|\breal\s+(human|person)\b|\bhuman\s+(being|advisor|adviser|agent)\b|\bnot\s+a\s+(bot|robot|machine)\b/i,
  },
  {
    reason: 'legal or regulatory complaint',
    urgency: 'immediate',
    re: /\b(lawyer|advocate|legal\s+(action|notice|team)|sue|lawsuit|court|consumer\s+(court|forum|protection|commission)|ombudsman|police|fir)\b|\b(fraud|fraudulent|scam|cheated)\b/i,
  },
  {
    reason: 'refund or cancellation of payment',
    urgency: 'immediate',
    re: /\brefund\b|\bmoney\s+back\b|\bcancel\s+(my|the|our)\s+(enrol?ment|enrollment|admission|payment|order|seat)\b/i,
  },
  {
    reason: 'payment, EMI or invoice discrepancy needing a human',
    urgency: '4h',
    re: /\b(payment|amount|instal?lment|emi)\s+(failed|deducted|debited|charged\s+twice)\b|\b(charged|debited|deducted)\s+(twice|double)\b|\bdouble\s+(charge|payment|deduction)\b|\b(not|never)\s+(reflected|received|credited)\b|\bwrong\s+(amount|invoice|gst)\b|\bgst\s+(invoice|credit)\b/i,
  },
  {
    reason: 'guardian or third-party decision maker involved',
    urgency: '1day',
    re: /\bmy\s+(father|mother|parents|dad|mom|husband|wife|spouse|guardian)\s+(will|wants?|needs?|is\s+paying|decides?)\b|\bpaying\s+for\s+me\b|\bon\s+my\s+(father|mother|parents|guardian)'?s?\s+behalf\b/i,
  },
  {
    reason: 'corporate or team purchase needs a human quote',
    urgency: '4h',
    re: /\b(team|company|corporate|office|bulk)\s+(of\s+)?\d*\s*(people|members|employees|seats|licen[cs]es|training|enrol?ments)\b|\bcorporate\s+(training|deal|package)\b/i,
  },
]

/**
 * A discount ask above the ceiling must reach a human, but only when the number is
 * actually beyond what an agent may authorise. "10% off" is inside policy; "30%
 * off" is not.
 */
const DISCOUNT_RE = /\b(\d{1,3})\s*%\s*(off|discount|less|reduction)\b/gi
const ABSOLUTE_DISCOUNT = /\b(half\s+(the\s+)?(price|fee|course))|(\bfull\s+scholarship\b)|(\bfree\s+(seat|course|admission))|(\bwaive\s+(off\s+)?(the\s+)?(fee|fees))\b/i

/** Flat phrases that mean "that is not a real offer": negations and refusals. */
function negated(message: string): boolean {
  return /\b(no|not|never|don'?t|do\s+not|won'?t|isn'?t|n't)\s+(\w+\s+){0,2}(refund|complain\w*|sue|lawyer|cancel\w*)\b/i.test(
    message,
  )
}

export function detectEscalation(message: string): EscalationCue | null {
  const text = (message ?? '').trim()
  if (!text) return null

  for (const cue of CUES) {
    if (cue.re.test(text)) {
      // "I don't want a refund / no complaint" is a reassurance, not a demand.
      if (negated(text) && /refund|cancel|complaint|legal|sue|lawyer|police|court/i.test(cue.re.source)) continue
      return { reason: cue.reason, urgency: cue.urgency }
    }
  }

  if (ABSOLUTE_DISCOUNT.test(text)) {
    return { reason: 'discount request beyond agent authority', urgency: '4h' }
  }

  DISCOUNT_RE.lastIndex = 0
  let m: RegExpExecArray | null
  while ((m = DISCOUNT_RE.exec(text))) {
    const pct = Number(m[1])
    if (pct > 10) return { reason: `discount request of ${pct}% exceeds the 10% ceiling`, urgency: '4h' }
  }

  return null
}

/**
 * Enforce the handoff. Mirrors `escalate_to_human` so the two paths cannot drift:
 * stage becomes `escalated`, ownership moves to a human, and every scheduled
 * follow-up is cancelled so an autonomous sequence cannot keep mailing a customer
 * who is waiting for a person.
 */
export async function forceEscalation(input: {
  leadId: string
  conversationId: string
  reason: string
  urgency: Urgency
}): Promise<boolean> {
  const db = await getDb()
  const [lead] = await db.select().from(schema.leads).where(eq(schema.leads.id, input.leadId)).limit(1)
  if (!lead) return false
  // Opting out is the stronger instruction: a customer who asked to be left alone
  // must not be "escalated" into a human callback they did not ask for.
  if (lead.optedOut) return false
  if (lead.stage === 'escalated') return false

  const sla = input.urgency === 'immediate' ? 'Immediate' : input.urgency === '1day' ? '1 business day' : '4 business hours'

  await db
    .update(schema.leads)
    .set({ stage: 'escalated', owner: 'human', nextActionAt: null, updatedAt: new Date() })
    .where(eq(schema.leads.id, input.leadId))
  await db
    .update(schema.followUps)
    .set({ status: 'cancelled', blockedReason: 'escalated_to_human' })
    .where(and(eq(schema.followUps.leadId, input.leadId), eq(schema.followUps.status, 'scheduled')))
  await db.insert(schema.events).values({
    leadId: input.leadId,
    conversationId: input.conversationId,
    type: 'escalated',
    payload: { reason: input.reason, urgency: input.urgency, sla, enforced: 'policy_gate' },
  })
  return true
}
