import { expect, test } from '@playwright/test'
import { detectEscalation } from '../src/lib/agent/escalation'

/**
 * The escalation gate decides when a customer stops talking to a bot. These are
 * pure-function checks: no server, no model, no network - so a regression here
 * fails loudly and instantly instead of burning quota.
 */
test.describe('escalation cues', () => {
  const mustEscalate: [string, string][] = [
    ['I want to talk to a real person', 'explicit request for a human'],
    ['can I speak to a human agent please?', 'explicit request for a human'],
    ['my lawyer will contact you', 'legal complaint'],
    ['I paid twice, please refund the money', 'refund'],
    ['the amount was deducted but not reflected', 'payment'],
    ['I need 30% off or I am not joining', 'discount above ceiling'],
    ['can you give me half price?', 'absolute discount'],
    ['my father will pay for me', 'guardian'],
    ['we need corporate training for 12 employees', 'corporate'],
    ['this is a scam, I will file a police complaint', 'legal'],
  ]

  for (const [message, why] of mustEscalate) {
    test(`escalates: ${why} - "${message}"`, () => {
      const cue = detectEscalation(message)
      expect(cue, `expected a cue for: ${message}`).not.toBeNull()
      expect(cue!.urgency).toMatch(/^(immediate|4h|1day)$/)
    })
  }

  const mustNotEscalate = [
    'how much is the AI Engineering programme?',
    'is there an EMI option?',
    'I do not want a refund, I am happy with the course',
    'no complaints so far, just checking the syllabus',
    'can you do 10% off?',
    'what are the placement statistics?',
    'do you have weekend batches?',
  ]

  for (const message of mustNotEscalate) {
    test(`does not escalate: "${message}"`, () => {
      expect(detectEscalation(message)).toBeNull()
    })
  }

  test('placeholder message escalates with the stated percentage', () => {
    const cue = detectEscalation('I was told 25% discount is possible')
    expect(cue?.reason).toContain('25%')
  })
})
