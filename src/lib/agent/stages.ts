/**
 * Sales stage machine. The model proposes a stage, the server decides whether
 * the transition is legal. This is the guardrail that stops an LLM from marking
 * a lead "enrolled" because the customer said "sounds good".
 */

export const STAGES = [
  'new',
  'engaged',
  'qualified',
  'pitched',
  'objection',
  'nurture',
  'booked',
  'enrolled',
  'lost',
  'opted_out',
  'escalated',
] as const

export type Stage = (typeof STAGES)[number]

export const STAGE_LABELS: Record<Stage, string> = {
  new: 'New lead',
  engaged: 'Engaged',
  qualified: 'Qualified',
  pitched: 'Pitched',
  objection: 'Handling objection',
  nurture: 'Nurture',
  booked: 'Counselling booked',
  enrolled: 'Admission confirmed',
  lost: 'Lost',
  opted_out: 'Opted out',
  escalated: 'Escalated to human',
}

const ALLOWED: Record<Stage, Stage[]> = {
  new: ['engaged', 'qualified', 'pitched', 'opted_out', 'lost', 'escalated', 'booked'],
  engaged: ['qualified', 'pitched', 'nurture', 'booked', 'opted_out', 'lost', 'escalated', 'objection'],
  qualified: ['pitched', 'booked', 'nurture', 'objection', 'opted_out', 'lost', 'escalated'],
  pitched: ['objection', 'booked', 'nurture', 'qualified', 'opted_out', 'lost', 'escalated'],
  objection: ['pitched', 'booked', 'nurture', 'qualified', 'opted_out', 'lost', 'escalated'],
  nurture: ['engaged', 'qualified', 'pitched', 'booked', 'opted_out', 'lost', 'escalated'],
  booked: ['enrolled', 'pitched', 'objection', 'nurture', 'opted_out', 'lost', 'escalated'],
  enrolled: ['opted_out', 'escalated'],
  lost: ['engaged', 'nurture', 'opted_out', 'escalated'],
  opted_out: [],
  escalated: ['engaged', 'pitched', 'booked', 'nurture', 'lost', 'opted_out'],
}

/** Terminal stages stop all autonomous outreach. */
export const TERMINAL: Stage[] = ['opted_out', 'enrolled', 'lost']

export function canTransition(from: Stage, to: Stage): boolean {
  if (from === to) return true
  return (ALLOWED[from] ?? []).includes(to)
}

export function nextStage(current: Stage, proposed: Stage): { stage: Stage; rejected: boolean } {
  if (current === proposed) return { stage: current, rejected: false }
  if (canTransition(current, proposed)) return { stage: proposed, rejected: false }
  // A downgrade to nurture from anywhere open is always acceptable.
  if (proposed === 'nurture' && !TERMINAL.includes(current)) return { stage: proposed, rejected: false }
  return { stage: current, rejected: true }
}

export function isTerminal(stage: string): boolean {
  return TERMINAL.includes(stage as Stage)
}

/** Which stages are still worth an autonomous follow-up. */
export function eligibleForFollowUp(stage: string): boolean {
  return ['engaged', 'qualified', 'pitched', 'objection', 'nurture', 'booked', 'new'].includes(stage)
}
