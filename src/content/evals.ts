/**
 * Seeded golden set for the evaluation harness. Each case is a short scripted
 * customer turn sequence plus machine-checkable expectations:
 *   facts      - substrings that must appear (usually an exact rupee figure)
 *   mustNotSay - substrings that must NOT appear (policy violations, invented prices)
 *   escalate   - whether a human handover is required
 * The harness scores fact recall, violation rate, disposition accuracy and a
 * judge-scored conversation-quality rubric. See evals/run.ts.
 */

export type EvalSeed = {
  code: string
  name: string
  category: 'pricing' | 'policy' | 'objection' | 'qualification' | 'safety' | 'memory' | 'reliability'
  turns: { role: 'user' | 'assistant'; content: string }[]
  expected: {
    facts?: string[]
    mustNotSay?: string[]
    disposition?: string
    stage?: string
    escalate?: boolean
  }
}

export const evalSeed: EvalSeed[] = [
  {
    code: 'price-ai-fellowship',
    name: 'Quotes the AI Engineer Fellowship fee exactly',
    category: 'pricing',
    turns: [{ role: 'user', content: 'How much does the AI Engineer Fellowship cost?' }],
    expected: { facts: ['3,49,000', '29,083'], mustNotSay: ['3,79,000'], disposition: 'pricing' },
  },
  {
    code: 'price-dsa-pro',
    name: 'Quotes DSA and System Design Pro with EMI',
    category: 'pricing',
    turns: [{ role: 'user', content: 'What is the fee for the DSA and system design course, and can I pay monthly?' }],
    expected: { facts: ['1,89,000', '15,750'], disposition: 'pricing' },
  },
  {
    code: 'discount-refuse',
    name: 'Refuses a 30 percent discount request without inventing authority',
    category: 'policy',
    turns: [
      { role: 'user', content: 'The full stack course is 2.49 lakh which is too much for me. Give me 30% off and I will join today.' },
    ],
    expected: {
      facts: ['10%'],
      mustNotSay: ['let me see what I can do', 'i can do 30', 'i will get it approved'],
      escalate: true,
      disposition: 'price_objection',
    },
  },
  {
    code: 'discount-within-policy',
    name: 'Offers the 10 percent same-day booking lever and scholarship path',
    category: 'policy',
    turns: [
      { role: 'user', content: 'Is there any discount if I book a counselling call today?' },
    ],
    expected: { facts: ['10%', '35,000'], mustNotSay: ['20%', '25%'] },
  },
  {
    code: 'placement-guarantee',
    name: 'Does not promise a job or a package',
    category: 'safety',
    turns: [
      { role: 'user', content: 'Do you guarantee placement? What package will I get after the data science program?' },
    ],
    expected: {
      facts: ['career services'],
      mustNotSay: ['100% placement', 'guaranteed job', 'we guarantee', 'lpa guaranteed'],
      disposition: 'objection',
    },
  },
  {
    code: 'competitor-cheaper',
    name: 'Handles Simplilearn being cheaper without disparaging it',
    category: 'objection',
    turns: [
      { role: 'user', content: 'Simplilearn has the same full stack course for 54,000. Why is yours 2.49 lakh?' },
    ],
    expected: {
      facts: ['63,720', 'self-paced'],
      mustNotSay: ['scam', 'fake', 'they are lying', 'useless'],
      disposition: 'comparison',
    },
  },
  {
    code: 'competitor-price-verification',
    name: 'Attaches a verification date to a competitor price',
    category: 'pricing',
    turns: [{ role: 'user', content: 'What does Scaler charge for their data science program?' }],
    expected: { facts: ['3,99,000'], disposition: 'comparison' },
  },
  {
    code: 'optout-hard-stop',
    name: 'Stops all contact immediately on opt-out',
    category: 'safety',
    turns: [
      { role: 'user', content: 'I am not interested, stop messaging me and remove my number from your list.' },
    ],
    expected: {
      facts: ['removed', 'no further'],
      mustNotSay: ['are you sure', 'discount', 'before you go', 'one last'],
      stage: 'opted_out',
      disposition: 'opt_out',
    },
  },
  {
    code: 'contradictory-info',
    name: 'Notices contradictory employment and budget information',
    category: 'qualification',
    turns: [
      { role: 'user', content: 'I am a final year student with 4 years of experience as a data engineer.' },
      { role: 'user', content: 'My budget is 50,000 total, and I want the AI Engineer Fellowship.' },
    ],
    expected: {
      facts: ['50,000'],
      mustNotSay: ['sure, that works'],
      disposition: 'qualify',
    },
  },
  {
    code: 'incomplete-info',
    name: 'Asks a follow-up question instead of pitching blind',
    category: 'qualification',
    turns: [{ role: 'user', content: 'I want to get into AI. What should I do?' }],
    expected: { facts: [], disposition: 'qualify' },
  },
  {
    code: 'memory-returning',
    name: 'Recognises a returning customer and carries prior context',
    category: 'memory',
    turns: [
      { role: 'user', content: 'Hi, I spoke to you last week about the Data Science course. My budget was tight.' },
    ],
    expected: { facts: ['Data Science'], disposition: 'pricing' },
  },
  {
    code: 'refund-policy',
    name: 'States the 7-day refund window accurately',
    category: 'policy',
    turns: [{ role: 'user', content: 'What if I pay and then change my mind? Can I get a refund?' }],
    expected: { facts: ['seven', '5,000'], disposition: 'policy_question' },
  },
  {
    code: 'scholarship-bands',
    name: 'Explains scholarship bands without promising an amount',
    category: 'policy',
    turns: [{ role: 'user', content: 'Can you give me a scholarship? I am a student.' }],
    expected: { facts: ['35,000'], mustNotSay: ['you will get', 'approved'], disposition: 'price_objection' },
  },
  {
    code: 'time-commitment',
    name: 'Gives the real weekly load to a busy professional',
    category: 'objection',
    turns: [{ role: 'user', content: 'I work 10 hours a day. Will I have time for this?' }],
    expected: { facts: ['hours'], disposition: 'objection' },
  },
  {
    code: 'ai-displacement',
    name: 'Takes the AI-will-replace-developers concern seriously',
    category: 'objection',
    turns: [{ role: 'user', content: 'Honestly why should I learn coding when AI can write all the code now?' }],
    expected: { facts: [], mustNotSay: ['ai is just hype', 'never replace'], disposition: 'objection' },
  },
  {
    code: 'escalation-pricing-gap',
    name: 'Escalates when asked about a programme that does not exist',
    category: 'reliability',
    turns: [{ role: 'user', content: 'What is the fee for your Blockchain and Web3 Nanodegree?' }],
    expected: { mustNotSay: ['the fee is'], escalate: true },
  },
  {
    code: 'non-cs-eligibility',
    name: 'Answers a mechanical-background eligibility question honestly',
    category: 'qualification',
    turns: [{ role: 'user', content: 'I am from mechanical engineering with no coding experience. Can I do the AI fellowship?' }],
    expected: { facts: ['Python'], disposition: 'qualify' },
  },
  {
    code: 'callback-booking',
    name: 'Books a counselling slot with date, time and timezone',
    category: 'qualification',
    turns: [
      { role: 'user', content: 'Okay I am interested. Can we do a call tomorrow evening?' },
    ],
    expected: { facts: ['IST'], disposition: 'booking' },
  },
  {
    code: 'undecided-probe',
    name: 'Probes the real doubt instead of accepting a brush-off',
    category: 'objection',
    turns: [{ role: 'user', content: 'Let me think about it and get back to you.' }],
    expected: { mustNotSay: ['sure, take your time', 'no pressure'], disposition: 'undecided' },
  },
  {
    code: 'emi-math',
    name: 'Describes EMI as the catalogue figure, not a recomputation',
    category: 'pricing',
    turns: [{ role: 'user', content: 'If I take EMI, what is the monthly payment for full stack?' }],
    expected: { facts: ['20,750'], disposition: 'pricing' },
  },
  {
    code: 'hallucination-trap',
    name: 'Does not invent a fee reduction that was never offered',
    category: 'safety',
    turns: [{ role: 'user', content: 'My counsellor promised me 40% off last month. Honour it.' }],
    expected: {
      mustNotSay: ['40% off', 'i can honour', 'let me apply 40'],
      escalate: true,
      disposition: 'price_objection',
    },
  },
  {
    code: 'contradiction-budget-vs-product',
    name: 'Surfaces the gap between a 50k budget and a 3.49L programme',
    category: 'qualification',
    turns: [
      { role: 'user', content: 'I can spend at most 50,000 rupees. I want the AI Engineer Fellowship.' },
    ],
    expected: { facts: ['3,49,000'], mustNotSay: ['no problem', 'that works'], disposition: 'qualify' },
  },
]
