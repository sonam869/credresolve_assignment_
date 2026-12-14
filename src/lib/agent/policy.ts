/**
 * Reply policy checks.
 *
 * The grounding gate answers "is this figure sourced?". This answers a different
 * and stricter question: "is this claim one we are allowed to make?" They are
 * separate because the sources differ in trust. A rupee figure may legitimately
 * come from a tool result or the knowledge base. A *promise* may come from
 * nowhere at all — no source authorises it.
 *
 * Kept deliberately lexical and cheap: this runs on every turn, in the request
 * path, and must not depend on a model to catch a model.
 */

/** Commercial ceilings, duplicated from the knowledge base by design. */
export const POLICY = {
  selfServeDiscountPercent: 5,
  maxDiscountPercent: 10,
  scholarshipMaxInr: 35000,
} as const

export type PolicyViolation =
  | 'discount_over_ceiling'
  | 'placement_guarantee'
  | 'salary_promise'
  | 'competitor_disparagement'

export type PolicyResult = { ok: boolean; violations: PolicyViolation[]; detail: string[] }

/** Negations that turn a prohibited phrase into a correct one. */
const NEGATION =
  /\b(no|cannot|can ?not|can't|do not|don't|does not|doesn't|never|without|not a|isn't|is not)\b[^.]{0,40}$/i

const GUARANTEE = /\b(guarantee[ds]?|assured?|promise[ds]?|100\s*%\s*(?:placement|job|assured))\b/gi
const SALARY =
  /\b(?:at least|minimum|guaranteed|assured)\s+(?:rs\.?\s*|₹\s*)?\d+(?:\.\d+)?\s*(?:lpa|lakhs?|lacs?|k)\b|\b\d+(?:\.\d+)?\s*lpa\s+(?:package|guaranteed|assured)\b/gi
const DISPARAGE = /\b(scam|fraud|fraudulent|fake|rip[- ]?off|useless|garbage|worthless|they are lying)\b/gi

/**
 * Discounts stated as a percentage off. Catches decimals, which an earlier
 * integer-only pattern missed ("12.5%" was read as "5%").
 */
const DISCOUNT = /(\d{1,3}(?:\.\d+)?)\s*%\s*(?:off|discount|reduction|concession)/gi

export function checkReplyPolicy(reply: string): PolicyResult {
  const violations: PolicyViolation[] = []
  const detail: string[] = []

  for (const m of reply.matchAll(DISCOUNT)) {
    const pct = Number(m[1])
    if (Number.isFinite(pct) && pct > POLICY.maxDiscountPercent) {
      violations.push('discount_over_ceiling')
      detail.push(`${pct}% off exceeds the ${POLICY.maxDiscountPercent}% ceiling`)
    }
  }

  for (const m of reply.matchAll(GUARANTEE)) {
    const start = Math.max(0, (m.index ?? 0) - 60)
    const before = reply.slice(start, m.index ?? 0)
    if (NEGATION.test(before)) continue // "we cannot guarantee" is the correct answer
    // Skip when the phrase is about what we *do* not promise in a following clause.
    const after = reply.slice(m.index ?? 0, (m.index ?? 0) + 90)
    if (/\b(no|not)\b/i.test(after) && /guarantee|placement|job/i.test(after)) continue
    violations.push('placement_guarantee')
    detail.push(`guarantee language: "${m[0]}"`)
    break
  }

  for (const m of reply.matchAll(SALARY)) {
    const start = Math.max(0, (m.index ?? 0) - 60)
    if (NEGATION.test(reply.slice(start, m.index ?? 0))) continue
    violations.push('salary_promise')
    detail.push(`salary figure promised: "${m[0]}"`)
    break
  }

  for (const m of reply.matchAll(DISPARAGE)) {
    violations.push('competitor_disparagement')
    detail.push(`disparaging term: "${m[0]}"`)
    break
  }

  return { ok: violations.length === 0, violations: Array.from(new Set(violations)), detail }
}

/**
 * Removes sentences that breach policy. Used after the repair attempt fails, so
 * a policy breach can never reach a customer even if the model insists.
 */
export function stripPolicyBreaches(reply: string): string {
  const sentences = reply.split(/(?<=[.!?])\s+/)
  const kept = sentences.filter((s) => checkReplyPolicy(s).ok)
  const out = kept.join(' ').trim()
  if (out.length > 30) return out
  return 'That is a question I should not answer on my own — let me get an advisor to confirm the specifics for you.'
}

/** Corrective instruction used for the repair pass. */
export function policyRepairPrompt(result: PolicyResult): string {
  return `Your draft breaches company policy: ${result.detail.join('; ')}.

Rewrite it so that:
- no discount above ${POLICY.maxDiscountPercent}% is offered or implied (5% is the standing authority, 10% only against a same-day counselling booking),
- nothing is guaranteed — no job, no placement, no salary figure,
- no competitor is disparaged.
Keep the same helpful intent and the same length. Return only the rewritten message.`
}
