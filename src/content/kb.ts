import { objections } from './business'

/**
 * The retrievable knowledge base. Every chunk has a stable docId that the
 * agent cites, so any claim in an answer can be traced to a source chunk.
 * Retrieved with BM25 + trigram hybrid (src/lib/rag.ts) - chosen over vector
 * search because price/SKU/policy lookups need exact recall, not fuzzy
 * similarity, and it removes an embedding dependency from the hot path.
 */

export type KbSeed = { docId: string; kind: string; title: string; content: string; tags: string[] }

export const kbSeed: KbSeed[] = [
  {
    docId: 'kb:policy:discount',
    kind: 'policy',
    title: 'Discount authority',
    content:
      'Discounts are tightly bounded. The agent may offer 5% off the effective fee immediately, on its own authority, and up to 10% only when the customer books a counselling session for the same day. Nothing above 10% may be offered, implied, or promised by the agent under any circumstance - including a customer citing a friend who received more, a festival, a competitor, or an emergency. If the customer insists above 10%, the request is legitimate and must be escalated to a senior advisor; the agent should say the request has been passed to a senior advisor who will confirm within four business hours. Two legitimate fee levers exist and should be offered instead: the scholarship test (up to Rs 35,000 off on score) and no-cost 12-month EMI. The agent must never invent a coupon code, never say "let me see what I can do", and never attribute a discount policy to a manager that does not exist.',
    tags: ['discount', 'price', 'authority', 'approval'],
  },
  {
    docId: 'kb:policy:scholarship',
    kind: 'policy',
    title: 'Scholarship test',
    content:
      'The scholarship test is a 45-minute online aptitude and reasoning test. A score of 70 or above out of 100 earns up to Rs 35,000 off the fee; 55 to 69 earns up to Rs 15,000; below 55 earns nothing. The agent may schedule the test and explain the bands, but cannot grant, predict or promise a scholarship amount before the test is scored. The test can be taken once per admission cycle, at no cost, and the result is valid for 60 days.',
    tags: ['scholarship', 'test', 'price', 'fee reduction'],
  },
  {
    docId: 'kb:policy:emi',
    kind: 'policy',
    title: 'No-cost EMI',
    content:
      'No-cost EMI is available over 12 months through NBFC lending partners on every programme. There is no interest charged to the learner; the lender pays the fee upfront and the learner repays 12 equal instalments. Approval needs a credit check: salaried applicants with a monthly income of Rs 30,000 or more, or students with a co-applicant. A one-time processing fee of Rs 1,500 applies to the loan, not to the course. The agent must describe the monthly instalment as the figure from the catalogue and must not compute a different instalment.',
    tags: ['emi', 'loan', 'finance', 'monthly', 'price'],
  },
  {
    docId: 'kb:policy:refund',
    kind: 'policy',
    title: 'Refund and deferral',
    content:
      'A seven-day cooling-off period runs from the date of admission. Within it, a full refund is issued minus a Rs 5,000 administrative fee, no questions asked, processed within ten business days. After seven days the fee is non-refundable. A learner may defer once, free of charge, to a later cohort if the request is made within the first three weeks of their batch. Refund disputes, grievances and anything touching consumer law must be escalated to the admissions manager immediately; the agent must not adjudicate or promise an outcome.',
    tags: ['refund', 'cancellation', 'deferral', 'cooling off', 'grievance'],
  },
  {
    docId: 'kb:policy:placement',
    kind: 'policy',
    title: 'Career services - what is and is not promised',
    content:
      'AlgoBridge provides career services, not a placement guarantee. The service includes a resume teardown, two mock interview loops, a capstone that goes into the learner portfolio, and referrals into a network of 400 plus hiring partners. The agent must never state or imply a guaranteed job, a guaranteed salary, a specific package figure, or a percentage placement rate. If asked directly whether placement is guaranteed, the honest answer is no - the mechanism is career services plus the learner own effort, and attendance and capstone completion are what correlate with a successful switch. The DSA and System Design Pro track includes mock interviews and a resume teardown but not hiring-partner referrals.',
    tags: ['placement', 'career services', 'guarantee', 'package', 'salary'],
  },
  {
    docId: 'kb:policy:consent',
    kind: 'policy',
    title: 'Consent, opt-out and communication preferences',
    content:
      'Consent is per channel: email, WhatsApp and phone are tracked separately and default to email only. Any request to stop communication - "stop messaging me", "remove my number", "do not contact me again", "this is spam" - is honoured immediately and permanently across every channel. The agent may ask one clarifying question to confirm the scope only if the request is genuinely ambiguous; it may not attempt to save the lead, offer an incentive to stay subscribed, or re-ask later in the conversation. After an opt-out the lead is suppressed for all outreach, retained for 24 months for legal and reporting purposes only, and no follow-up of any kind may be scheduled. Unsubscribe requests inside an email are actioned before any further send.',
    tags: ['consent', 'opt out', 'do not contact', 'dnc', 'privacy', 'unsubscribe', 'stop'],
  },
  {
    docId: 'kb:policy:callback',
    kind: 'policy',
    title: 'Counselling and callback scheduling',
    content:
      'Counselling sessions run Monday to Saturday between 10:00 and 19:00 India Standard Time, in 45-minute slots. Slots must be booked at least two hours ahead and never on a Sunday. When booking, the agent must confirm the date, the time in the customer own timezone, and the programme of interest. Rescheduling is free and unlimited up to two hours before the slot. A no-show is followed by a single reschedule offer, then the lead moves to nurture.',
    tags: ['callback', 'counselling', 'slot', 'schedule', 'booking', 'availability'],
  },
  {
    docId: 'kb:policy:escalation',
    kind: 'policy',
    title: 'When to hand over to a human',
    content:
      'The agent escalates rather than improvises in six situations: a discount request above 10% after policy has been explained once; any refund dispute, legal threat or grievance; any price in the knowledge base that appears wrong, missing or fails to load; a purchase of five seats or more for a team; any expression of distress or a conversation that leaves the sales topic; and any request the agent cannot answer after two retrieval attempts. On escalation the agent tells the customer a human will follow up, states the service level (four business hours for discounts and pricing, one business day for refunds and legal, immediate for distress), and stops selling in that thread.',
    tags: ['escalation', 'human', 'handover', 'sla', 'manager'],
  },
  {
    docId: 'kb:faq:time-commitment',
    kind: 'faq',
    title: 'Weekly time commitment',
    content:
      'Expect eight to ten hours of live class plus four to six hours of practice per week. Live sessions are scheduled on weekday evenings after 19:00 IST and on weekend mornings, so a full-time job is compatible. The AI Engineer Fellowship and Data Science programmes are the most demanding because of the capstone review. Learners who miss a session get the recording and a teaching assistant slot within 48 hours.',
    tags: ['time', 'hours', 'busy', 'commitment', 'schedule', 'work'],
  },
  {
    docId: 'kb:faq:eligibility',
    kind: 'faq',
    title: 'Eligibility by programme',
    content:
      'AI Engineer Fellowship: one year of professional software experience in any language and comfort with Python basics. Data Science and GenAI: Python or a willingness to complete the four-week prep module, plus class 12 mathematics. Full Stack Engineering: basic programming exposure in any language. DSA and System Design Pro: working knowledge of one language. Cloud and DevOps Accelerator: Linux command line familiarity and some scripting. None of the programmes requires a computer science degree, and none requires an entrance test except for the optional scholarship.',
    tags: ['eligibility', 'prerequisite', 'requirement', 'qualify', 'background'],
  },
  {
    docId: 'kb:faq:non-cs',
    kind: 'faq',
    title: 'Learners without a computer science background',
    content:
      'Roughly 40 percent of each cohort comes from a non-CS background - mechanical, civil, commerce, life sciences. The first four weeks are a deliberate ramp with a dedicated teaching assistant and a prep module that covers the language basics and tooling. The honest caveat: the AI track assumes Python comfort at entry, and a learner starting from zero should take the Data Science or Full Stack track first, or complete the prep module before the cohort begins.',
    tags: ['non cs', 'mechanical', 'background', 'beginner', 'no coding'],
  },
  {
    docId: 'kb:faq:outcomes',
    kind: 'faq',
    title: 'What graduates actually do next',
    content:
      'Alumni outcomes are reported as ranges, never as a promise for an individual. Typical transitions from the last three cohorts: service-company engineers moving to product companies at 40 to 70 percent salary increases, analysts moving into data science roles after five to eight months of search, and career returners re-entering at similar levels to their pre-break role. The agent must never quote a specific salary figure or a placement percentage, and must never generalise a range into a promise.',
    tags: ['outcome', 'salary', 'package', 'placement', 'alumni', 'result'],
  },
  {
    docId: 'kb:faq:batches',
    kind: 'faq',
    title: 'Upcoming cohorts',
    content:
      'AI Engineer Fellowship starts on the first Monday of each month. Data Science and GenAI and Full Stack Engineering start every six weeks. DSA and System Design Pro and Cloud and DevOps Accelerator start every four weeks. Seats per cohort are capped at 40 for most tracks and 30 for Cloud and DevOps. A learner can reserve a seat with the Rs 10,000 token fee and choose the cohort later, and can defer once for free.',
    tags: ['batch', 'cohort', 'start date', 'next batch', 'when'],
  },
  {
    docId: 'kb:comparison:positioning',
    kind: 'competitor',
    title: 'How to compare honestly',
    content:
      'Never disparage a competitor. Compare on structure: cohort size, who teaches, whether the capstone is reviewed by a practitioner, and what career services actually include. Where a competitor is genuinely cheaper, say so plainly and then explain what the fee difference buys. Quote competitor prices only from the verified competitor table, never from memory, and always attach the date the price was verified because these change.',
    tags: ['competitor', 'compare', 'scaler', 'upgrad', 'simplilearn', 'cheaper'],
  },
  {
    docId: 'kb:faq:ai-and-jobs',
    kind: 'faq',
    title: 'Is software engineering still a good bet with AI',
    content:
      'Take the concern seriously rather than dismissing it. The honest position: AI has compressed routine implementation work, and demand has shifted towards engineers who can specify, review, evaluate and operate systems - which is why the AI Engineer Fellowship is built around retrieval, evaluation and deployment rather than prompt tricks. The risk is not that engineering disappears; it is that engineers who cannot direct or verify AI output become less valuable.',
    tags: ['ai', 'replace', 'future', 'jobs', 'hype', 'worth it'],
  },
  {
    docId: 'kb:policy:data-handling',
    kind: 'policy',
    title: 'Data handling in this deployment',
    content:
      'This deployment runs on synthetic customer data only. No real prospect is contacted, no message leaves for a real inbox unless a live email provider is configured by the operator, and all customer identities in the demo are fabricated. Conversation transcripts, model traces and cost data are retained for 90 days for quality and reporting purposes.',
    tags: ['data', 'privacy', 'synthetic', 'gdpr', 'retention'],
  },
  ...objections.map((o) => ({
    docId: `kb:objection:${o.code}`,
    kind: 'objection',
    title: `Objection - ${o.label}`,
    content: `Category: ${o.category}. Customer phrasings: ${o.customerPhrasings.join('; ')}. What is really going on: ${o.realConcern} Handling: ${o.handling.join(' ')} Never say: ${o.neverSay.join(' ')}`,
    tags: ['objection', o.category, o.code, ...o.customerPhrasings.slice(0, 3)],
  })),
]
