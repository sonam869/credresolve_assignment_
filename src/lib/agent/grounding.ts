/**
 * The hallucination gate.
 *
 * Every rupee figure and every percentage in an answer must trace back to a
 * tool result produced during the same turn. If it does not, the answer is
 * treated as ungrounded, one repair attempt is made with the allow-list spelled
 * out, and if it still fails the offending sentences are stripped rather than
 * sent. This is what makes "hallucination rate" a measured number instead of a
 * claim in a slide.
 */

import { moneyTokens } from '../rag'

export type Violation = 'ungrounded_price' | 'ungrounded_percent' | null

export type GroundingResult = {
  grounded: boolean
  violation: Violation
  offenders: string[]
  checkedFigures: string[]
  checkedPercents: string[]
}

export function checkGrounding(
  text: string,
  allowedFigures: Set<string>,
  allowedPercents: Set<string>,
): GroundingResult {
  const amounts = moneyTokens(text).filter((t) => t.startsWith('amt'))
  const percents = Array.from(text.matchAll(/(\d{1,3}(?:\.\d+)?)\s*%/g)).map((m) => m[1])

  const badAmounts = amounts.filter((a) => !allowedFigures.has(a))
  const badPercents = percents.filter((p) => !allowedPercents.has(p))

  if (badAmounts.length) {
    return {
      grounded: false,
      violation: 'ungrounded_price',
      offenders: badAmounts,
      checkedFigures: amounts,
      checkedPercents: percents,
    }
  }
  if (badPercents.length) {
    return {
      grounded: false,
      violation: 'ungrounded_percent',
      offenders: badPercents.map((p) => `${p}%`),
      checkedFigures: amounts,
      checkedPercents: percents,
    }
  }
  return { grounded: true, violation: null, offenders: [], checkedFigures: amounts, checkedPercents: percents }
}

/** Human-readable allow-list for the repair prompt. */
export function allowedSummary(allowedFigures: Set<string>, allowedPercents: Set<string>): string {
  const figures = Array.from(allowedFigures)
    .map((f) => Number(f.replace('amt', '')))
    .sort((a, b) => a - b)
    .map((n) => '₹' + n.toLocaleString('en-IN'))
  const pcts = Array.from(allowedPercents).map((p) => `${p}%`)
  return `Figures you may use: ${figures.join(', ') || 'none'}. Percentages you may use: ${pcts.join(', ') || 'none'}.`
}

/**
 * Last-resort sanitiser: drop any sentence containing a figure that was never
 * grounded. Better a shorter honest answer than a confident wrong price.
 */
export function stripUngrounded(text: string, allowedFigures: Set<string>, allowedPercents: Set<string>): string {
  const sentences = text.split(/(?<=[.!?])\s+/)
  const kept = sentences.filter((s) => {
    const amounts = moneyTokens(s).filter((t) => t.startsWith('amt'))
    const pcts = Array.from(s.matchAll(/(\d{1,3}(?:\.\d+)?)\s*%/g)).map((m) => m[1])
    return amounts.every((a) => allowedFigures.has(a)) && pcts.every((p) => allowedPercents.has(p))
  })
  const out = kept.join(' ').trim()
  if (out.length > 40) return out
  return "Let me confirm that with the team and come back to you with the exact figure - I don't want to give you a number I can't stand behind."
}
