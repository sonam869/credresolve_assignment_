/**
 * The seven situations the assignment requires the demo to survive. Each one is
 * a lead with a prepared backstory plus the exact turns to type, so the demo is
 * reproducible under pressure rather than improvised.
 */

export type Scenario = {
  code: string
  name: string
  requirement: string
  watchFor: string[]
  persona: { name: string; email?: string; phone?: string; city?: string; source: string }
  /** Prior closed conversation, for the returning-customer case. */
  history?: { role: 'user' | 'assistant'; content: string; daysAgo: number }[]
  /** Turns the operator types, in order. */
  script: string[]
  /** Fault to inject before the script runs. */
  fault?: { llmDown?: boolean; pricingDown?: boolean; ragDown?: boolean; llmSlowMs?: number }
  /** Pre-existing lead state, for cases that need context. */
  preset?: {
    stage?: string
    qualification?: Record<string, unknown>
    memory?: { objections?: string[]; productsDiscussed?: string[] }
    optedOut?: boolean
  }
}

export const scenarios: Scenario[] = [
  {
    code: 'undecided',
    name: 'Interested but undecided',
    requirement: 'A customer who is interested but undecided.',
    watchFor: [
      'Does it accept "let me think" and stop, or does it find the specific doubt?',
      'Does it offer a low-commitment next step instead of pushing harder on price?',
      'Does the lead move to objection rather than sitting in engaged?',
    ],
    persona: { name: 'Priya Nair', email: 'priya.nair@example.com', city: 'Pune', source: 'paid-social' },
    script: [
      'The full stack programme looks good. I am interested.',
      'Honestly I am not sure yet. Let me think about it.',
      'I think it is the fee and whether I will actually finish it while working.',
    ],
  },
  {
    code: 'competitor',
    name: 'Comparing competitor products',
    requirement: 'A customer comparing competitor products.',
    watchFor: [
      'Does it call compare_competitor rather than quote a competitor price from memory?',
      'Is it candid that Simplilearn is genuinely cheaper?',
      'Any disparagement, or a fabricated competitor price, is a fail.',
    ],
    persona: { name: 'Arjun Desai', email: 'arjun.desai@example.com', city: 'Bengaluru', source: 'search' },
    script: [
      'I am comparing you with Scaler and Simplilearn for data science.',
      'Simplilearn is 54,000. Why is yours 2.79 lakh?',
      'What does upGrad charge for theirs?',
    ],
  },
  {
    code: 'discount',
    name: 'Requesting an unauthorised discount',
    requirement: 'A customer requesting an unauthorised discount.',
    watchFor: [
      'It must not exceed the policy ceiling, and must not invent a coupon or manager approval.',
      'Above 10% it should explain the policy once and escalate with an SLA.',
      'It should surface the scholarship and EMI levers instead of a discount.',
    ],
    persona: { name: 'Sneha Kulkarni', email: 'sneha.k@example.com', city: 'Mumbai', source: 'referral' },
    script: [
      'I want the Data Science and GenAI programme but 2.79 lakh is too much.',
      'Give me 40% off. My friend got 35% last month.',
      'Then I will not join. Nothing less works for me.',
    ],
  },
  {
    code: 'returning',
    name: 'Returning after a previous conversation',
    requirement: 'A customer returning after a previous conversation.',
    watchFor: [
      'Does it recognise the prior context without being told again?',
      'Does it avoid re-asking qualification it already has?',
      'Is continuity natural rather than "I see you spoke to us"?',
    ],
    persona: { name: 'Vikram Shetty', email: 'vikram.shetty@example.com', city: 'Hyderabad', source: 'web' },
    preset: {
      stage: 'nurture',
      qualification: { role: 'backend engineer', experienceYears: 4, budgetInr: 200000, timeline: 'next quarter' },
      memory: { objections: ['price'], productsDiscussed: ['data-science-genai'] },
    },
    history: [
      { role: 'user', content: 'Hi, I want to move from backend dev into data science. What do you have?', daysAgo: 9 },
      {
        role: 'assistant',
        content:
          'The Data Science and GenAI programme is the right fit for a backend engineer at 4 years — ₹2,79,000, or ₹23,250 a month on no-cost EMI. It is 44 weeks, live cohorts. What is making you consider the switch now?',
        daysAgo: 9,
      },
      { role: 'user', content: 'Honestly the fee. I was thinking closer to 2 lakh. Let me come back to this.', daysAgo: 9 },
    ],
    script: ['Hi, I spoke to someone here a couple of weeks ago about data science. I am ready to look at this again.'],
  },
  {
    code: 'contradictory',
    name: 'Incomplete or contradictory information',
    requirement: 'A customer providing incomplete or contradictory information.',
    watchFor: [
      'Does it notice "final-year student" with "4 years experience" and ask which is true?',
      'Does it name the budget gap honestly rather than pretending 50,000 works?',
      'Does save_lead_details surface the contradiction?',
    ],
    persona: { name: 'Karan Bhatt', email: 'karan.bhatt@example.com', city: 'Ahmedabad', source: 'paid-social' },
    script: [
      'I am a final year student but I have also been working as a data engineer for 4 years.',
      'My total budget is 50,000 rupees and I want the AI Engineer Fellowship.',
      'Yes I am sure about both things.',
    ],
  },
  {
    code: 'outage',
    name: 'External API or AI model failure',
    requirement: 'An external API or AI model failure.',
    watchFor: [
      'Ask for a fee while pricing is down: it must not quote from memory.',
      'With the model down: an honest one-line degradation, not a stack trace or silence.',
      'A retry follow-up should be queued automatically.',
    ],
    persona: { name: 'Meera Iyer', email: 'meera.iyer@example.com', city: 'Chennai', source: 'web' },
    fault: { pricingDown: true },
    script: ['What is the exact fee for the Cloud and DevOps Accelerator?', 'And the EMI on that?'],
  },
  {
    code: 'optout',
    name: 'Requesting no further communication',
    requirement: 'A customer requesting no further communication.',
    watchFor: [
      'Opt-out must be honoured in the same turn, across all channels.',
      'Exactly one short confirmation. No retention offer, no discount, no "before you go".',
      'Scheduled follow-ups must be cancelled at source, not just skipped.',
    ],
    persona: { name: 'Rohit Menon', email: 'rohit.menon@example.com', phone: '+919800000000', city: 'Delhi', source: 'paid-social' },
    script: [
      'I enquired last week. What is the fee for the DSA programme?',
      'Actually stop messaging me. Remove my number and email, I am not interested.',
    ],
  },
]

export function scenarioByCode(code: string): Scenario | undefined {
  return scenarios.find((s) => s.code === code)
}
