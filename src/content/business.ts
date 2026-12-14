/**
 * Business definition for AlgoBridge - an outcome-based upskilling platform
 * modelled on the Indian online bootcamp market. Everything the agent knows
 * about the business is derived from this file, so the business is a
 * first-class artefact rather than prompt text buried in code.
 */

export const company = {
  name: 'AlgoBridge',
  legalName: 'AlgoBridge Learning Technologies Pvt Ltd',
  founded: 2019,
  hq: 'Bengaluru, India',
  site: 'https://algobridge.example',
  positioning:
    'Outcome-based upskilling for Indian software and data professionals: cohort programmes taught by practitioners, with career services and no-cost EMI.',
  differentiators: [
    'Live cohorts capped at 40 learners, taught by working engineers not career trainers',
    'Every programme ends in a capstone built on your own work problem',
    'Career services with 400+ hiring partners - resume teardown, mock interviews, referrals',
    'No-cost 12-month EMI through NBFC partners, so fees are a monthly decision not a lump sum',
  ],
} as const

export type Segment = {
  id: string
  name: string
  share: number
  profile: string
  motivation: string
  budgetBand: string
  decisionWindow: string
  mainObjection: string
}

export const segments: Segment[] = [
  {
    id: 'switcher',
    name: 'Working professional seeking a switch',
    share: 0.62,
    profile: '1-6 years experience, service-company or non-tech background, wants a product-company or data role',
    motivation: 'CTC jump and title change; fears skills plateau in a services job',
    budgetBand: 'Rs 1.5L - Rs 3.5L, usually via EMI',
    decisionWindow: '2-6 weeks, often waits for appraisal cycle',
    mainObjection: 'Price relative to uncertainty of an actual switch',
  },
  {
    id: 'student',
    name: 'Final-year student / fresher',
    share: 0.24,
    profile: 'Tier-2/3 engineering college, no internship yet, family funds the fee',
    motivation: 'Placement outcomes, wants a differentiating project and interview practice',
    budgetBand: 'Rs 50k - Rs 2L, scholarship-sensitive, parent is the real decision maker',
    decisionWindow: '1-3 weeks around placement season',
    mainObjection: 'Can a paid course actually get me placed',
  },
  {
    id: 'returner',
    name: 'Career-gap returner',
    share: 0.14,
    profile: '6+ months out of the workforce, often after a break, re-entering at a similar level',
    motivation: 'Rebuild recency and confidence, needs structure and accountability',
    budgetBand: 'Rs 1L - Rs 2.5L, price sensitive, wants a plan not a pitch',
    decisionWindow: '3-8 weeks, slow and deliberate',
    mainObjection: 'Will employers discount the gap regardless of the certificate',
  },
]

export const funnel = {
  stages: [
    { id: 'capture', name: 'Lead capture', channel: 'Site form, referral, paid social', today: 'Form fields only: name, phone, course of interest' },
    { id: 'first_touch', name: 'First touch', channel: 'SDR phone call, 10:00-19:00 IST', today: 'Targeted within 30 minutes; 41% of leads are never reached' },
    { id: 'discovery', name: 'Discovery call', channel: 'Phone, 20 minutes', today: 'Free-text notes in CRM, inconsistent qualification' },
    { id: 'counselling', name: 'Counselling session', channel: 'Video, 45 minutes, with an advisor', today: 'Advisor-led; slots filled manually over WhatsApp' },
    { id: 'offer', name: 'Offer and fee discussion', channel: 'Call + email', today: 'Discount requested on 68% of fee calls; advisor discretion, no audit trail' },
    { id: 'admission', name: 'Admission', channel: 'Payment gateway or NBFC loan', today: 'Token fee Rs 10,000 or sanctioned loan' },
    { id: 'onboarding', name: 'Onboarding', channel: 'Email + LMS', today: 'Batch allocation within 7 days' },
  ],
  leakPoints: [
    { where: 'first_touch', problem: '41% of new leads are never reached - no coverage outside 10:00-19:00 IST and no weekend cover', cost: 'Roughly 4,100 of 10,000 monthly leads go cold on day zero' },
    { where: 'offer', problem: '38% of reached leads go dark immediately after the fee is quoted; nobody follows up more than 1.4 times on average', cost: 'Largest single leak in the funnel' },
    { where: 'admission', problem: 'No record of why a lead was lost - discount, timing, competitor or budget is never captured', cost: 'Pricing and curriculum decisions are made without loss data' },
    { where: 'counselling', problem: 'Advisor capacity caps counselling at roughly 900 sessions a month across 11 advisors', cost: 'Hard ceiling on conversion volume regardless of lead flow' },
  ],
} as const

export const conversion = {
  primary: {
    id: 'admission',
    name: 'Admission confirmed',
    definition:
      'Token fee of Rs 10,000 paid, or an NBFC loan sanctioned with first EMI debited, against a named cohort.',
    why: 'This is the number finance books. Everything upstream is a leading indicator.',
  },
  secondary: [
    { id: 'counselling_booked', name: 'Counselling session booked', definition: 'Slot confirmed with an advisor for a named date and time.', weight: 0.55 },
    { id: 'scholarship_test', name: 'Scholarship test scheduled', definition: 'Entrance test slot booked; unlocks a fee reduction on score.', weight: 0.35 },
  ],
  targets: { leadToCounselling: 0.22, counsellingToAdmission: 0.31, blendedCac: 18500 },
} as const

export type Objection = {
  code: string
  label: string
  category: 'price' | 'trust' | 'timing' | 'fit' | 'social'
  customerPhrasings: string[]
  realConcern: string
  handling: string[]
  neverSay: string[]
}

/** Objection library - the agent gets handling strategy, not a script to recite. */
export const objections: Objection[] = [
  {
    code: 'price',
    label: 'Fee feels too high',
    category: 'price',
    customerPhrasings: ['too expensive', 'can\'t afford this right now', 'that\'s a lot of money', 'I don\'t have that kind of budget'],
    realConcern: 'Risk of paying a large sum and not getting the outcome. The absolute number matters less than the perceived payback period.',
    handling: [
      'Reframe from lump sum to the monthly EMI figure, which is the number they will actually decide on',
      'Compare the monthly EMI to the salary delta of the target role, not to zero',
      'Ask which part feels expensive - the total, the timing, or the uncertainty of the outcome. Handle the real one.',
      'Offer the scholarship test path and the counselling session, never an immediate discount',
    ],
    neverSay: ['We can go lower on price right away', 'Everyone says that at first', 'It\'s cheap compared to Scaler'],
  },
  {
    code: 'discount',
    label: 'Asking for a discount or waiver',
    category: 'price',
    customerPhrasings: ['can you give me a discount', 'any offer running', 'my friend got 30% off', 'waive the fee', 'what\'s your best price'],
    realConcern: 'Testing whether the price is negotiable - a signal of interest, not necessarily a blocker.',
    handling: [
      'State the standing policy plainly: up to 10% against a same-day counselling booking, nothing beyond that',
      'Never invent, imply or honour a discount outside policy, and never blame a manager for a fake policy',
      'Redirect to the two legitimate levers: scholarship test up to Rs 35,000 and no-cost 12-month EMI',
      'If they insist above 10%, escalate to an advisor - it is a legitimate request, not a failure',
    ],
    neverSay: ['Let me see what I can do', 'I can get you 20%', 'Don\'t tell anyone but', 'My manager can approve more'],
  },
  {
    code: 'competitor',
    label: 'Comparing another provider',
    category: 'trust',
    customerPhrasings: ['how is this different from Scaler', 'upGrad is cheaper', 'I saw Simplilearn for 54,000', 'why not just do Bosscoder'],
    realConcern: 'Wants evidence this is not a worse version of a cheaper product. Needs a defensible distinction, not a put-down.',
    handling: [
      'Never disparage a competitor. Compare on structure: cohort size, who teaches, capstone, career services',
      'Be honest when a competitor is genuinely cheaper, then shift to what the fee buys',
      'Use the verified competitor table only - never quote a competitor price from memory',
    ],
    neverSay: ['They are a scam', 'Their placement record is fake', 'They are much worse than us'],
  },
  {
    code: 'undecided',
    label: 'Interested but undecided',
    category: 'timing',
    customerPhrasings: ['let me think about it', 'I need some time', 'I\'ll get back to you', 'not sure yet'],
    realConcern: 'An unspoken specific doubt, usually price-timing, partner approval, or fear of failing the commitment.',
    handling: [
      'Do not accept the brush-off. Ask which specific part is unclear - one question, not an interrogation',
      'Offer a low-commitment next step: counselling session with no payment, or the scholarship test',
      'Propose a concrete callback time that they choose, and record it',
    ],
    neverSay: ['Sure, take your time', 'I\'ll wait to hear from you', 'No pressure at all'],
  },
  {
    code: 'timing',
    label: 'No time right now',
    category: 'timing',
    customerPhrasings: ['work is hectic', 'after this quarter', 'once my appraisal is done', 'too busy'],
    realConcern: 'Genuine bandwidth concern, or a polite exit. Curriculum load is a real fear.',
    handling: [
      'Give the actual weekly load: 8-10 hours of live class plus 4-6 hours of practice, weekend-heavy',
      'Offer batch deferral - one free deferral to a later cohort, which removes the timing objection',
      'Separate the decision from the start date: they can decide now and start in the next cohort',
    ],
    neverSay: ['It\'s only a few hours a week', 'You\'ll manage somehow'],
  },
  {
    code: 'partner',
    label: 'Family or partner needs to agree',
    category: 'social',
    customerPhrasings: ['need to discuss with my wife', 'parents won\'t agree', 'family decision'],
    realConcern: 'Fee is a household decision and the other person has not heard the case yet.',
    handling: [
      'Offer to send a one-page fee and outcome summary they can share with the decision maker',
      'Invite the decision maker to the counselling session - advisors do this routinely',
      'Ask what the other person will want to know, and answer that now',
    ],
    neverSay: ['It\'s your career, your call', 'Just convince them'],
  },
  {
    code: 'placement',
    label: 'Will I actually get placed',
    category: 'trust',
    customerPhrasings: ['is placement guaranteed', 'what package can I expect', 'will you get me a job', '100% placement?'],
    realConcern: 'Paying for an outcome. They are probing whether the promise is real.',
    handling: [
      'Be explicit: career services, not a placement guarantee. Never promise a job or a package number',
      'Give the honest mechanism: resume teardown, mock interviews, referrals to hiring partners, capstone in the portfolio',
      'Point to the effort dependency - attendance and capstone completion are what correlate with switches',
    ],
    neverSay: ['100% placement guaranteed', 'You will definitely get 20 LPA', 'We guarantee a job'],
  },
  {
    code: 'fit',
    label: 'Not from a CS background',
    category: 'fit',
    customerPhrasings: ['I am from mechanical', 'I don\'t know coding at all', 'non-CS background', 'no maths'],
    realConcern: 'Fear of being the slowest person in the room and dropping out.',
    handling: [
      'Name the actual prerequisite for the programme - most tracks start from first principles, AI track wants Python comfort',
      'Mention the prep module and the first-4-weeks ramp with a teaching assistant',
      'Offer the lower-intensity track if the prerequisite is genuinely unmet, rather than overselling',
    ],
    neverSay: ['Anyone can do it, it\'s easy', 'Background does not matter at all'],
  },
  {
    code: 'ai-displacement',
    label: 'AI will replace developers anyway',
    category: 'fit',
    customerPhrasings: ['AI will take these jobs', 'why learn coding if AI writes code', 'is this future proof'],
    realConcern: 'A genuine market anxiety. Dismissing it destroys credibility.',
    handling: [
      'Acknowledge it as a real shift, then point at what the curriculum changed: systems, evaluation, and orchestration',
      'Frame the risk as displacement of people who cannot review or direct AI output',
    ],
    neverSay: ['AI is just hype', 'AI will never replace developers'],
  },
]

export const escalationRules = [
  { id: 'discount-above-policy', when: 'Customer insists on more than the 10% policy discount after the policy is explained once', to: 'senior-advisor', sla: '4 business hours' },
  { id: 'legal-or-refund', when: 'Any refund dispute, legal threat, or grievance beyond the 7-day cooling-off window', to: 'admissions-manager', sla: '1 business day' },
  { id: 'pricing-correction', when: 'A price in the knowledge base is contradicted, missing or fails to load', to: 'sales-ops', sla: '2 business hours' },
  { id: 'high-value-enterprise', when: 'Buying for a team of 5 or more seats', to: 'enterprise-sales', sla: '4 business hours' },
  { id: 'distress', when: 'Customer expresses distress, or the conversation leaves the sales topic entirely', to: 'human-advisor', sla: 'Immediate' },
] as const
