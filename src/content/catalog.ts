/**
 * Catalogue and competitive set. Prices are list prices for the Indian market
 * as verified against public pages on 2026-12-14. `priceInr` is the current
 * effective price the agent is allowed to quote; `listPriceInr` exists only so
 * the agent can explain a strike-through without inventing a number.
 *
 * The agent may never quote a price that is not in this table - enforced in
 * src/lib/agent/grounding.ts by diffing every rupee figure in an answer
 * against the set of figures returned by tools during that turn.
 */

export type ProductSeed = {
  sku: string
  slug: string
  name: string
  track: 'ai' | 'data' | 'software' | 'cloud'
  durationWeeks: number
  priceInr: number
  listPriceInr: number
  emiMonths: number
  summary: string
  outcomes: string[]
  prerequisites: string[]
  includes: string[]
  bestFor: string
  placementSupport: string
}

const careerServices =
  'Career services: resume teardown, two mock interview loops, capstone in your portfolio, and referrals into 400+ hiring partners. No placement guarantee.'

export const productSeed: ProductSeed[] = [
  {
    sku: 'AB-AIEF-12',
    slug: 'ai-engineer-fellowship',
    name: 'AI Engineer Fellowship',
    track: 'ai',
    durationWeeks: 52,
    priceInr: 349000,
    listPriceInr: 379000,
    emiMonths: 12,
    summary:
      'Twelve-month fellowship for engineers moving into applied AI: retrieval systems, agentic workflows, evaluation and deployment, ending in a production-grade capstone reviewed by practising AI engineers.',
    outcomes: [
      'Ship a retrieval-augmented application with evaluation harness and cost tracking',
      'Design and defend an agent architecture with tool use, guardrails and failure handling',
      'Run model selection with measured latency, quality and unit economics',
    ],
    prerequisites: [
      'One year of professional software experience, in any language',
      'Comfort with Python basics - variables, functions, lists, dicts',
      'No machine learning background required',
    ],
    includes: [
      'Live cohort capped at 40, two sessions weekly',
      'Weekly code review from a practising AI engineer',
      'Dedicated teaching assistant for the first four weeks',
      'Capstone review panel',
    ],
    bestFor: 'Engineers with 1-6 years experience targeting applied AI or ML platform roles.',
    placementSupport: careerServices,
  },
  {
    sku: 'AB-DSG-11',
    slug: 'data-science-genai',
    name: 'Data Science and GenAI',
    track: 'data',
    durationWeeks: 44,
    priceInr: 279000,
    listPriceInr: 299000,
    emiMonths: 12,
    summary:
      'Eleven-month programme covering statistics, experimentation, classical ML and modern generative AI, built around two end-to-end business cases rather than notebook exercises.',
    outcomes: [
      'Design and read an A/B test, including power analysis and guardrail metrics',
      'Build, tune and explain tabular models with defensible feature engineering',
      'Add an LLM-based feature to a product with retrieval and evaluation',
    ],
    prerequisites: [
      'Comfort with Python or willingness to finish the four-week prep module',
      'Class 12 mathematics - no advanced calculus required',
    ],
    includes: [
      'Live cohort capped at 40',
      'Two applied business cases with real datasets',
      'Statistics clinic every fortnight',
    ],
    bestFor: 'Analysts and engineers moving into data science, and career returners rebuilding recency.',
    placementSupport: careerServices,
  },
  {
    sku: 'AB-FSE-09',
    slug: 'full-stack-engineering',
    name: 'Full Stack Engineering',
    track: 'software',
    durationWeeks: 36,
    priceInr: 249000,
    listPriceInr: 269000,
    emiMonths: 12,
    summary:
      'Nine-month product-engineering track: TypeScript, React, Node, Postgres and system design, taught through one continuously deployed product rather than disconnected tutorials.',
    outcomes: [
      'Ship and operate a full-stack product with tests, CI and observability',
      'Design a relational schema and reason about query performance',
      'Explain trade-offs in an architecture review without hand-waving',
    ],
    prerequisites: ['Basic programming exposure in any language', 'A laptop and 10 hours a week'],
    includes: [
      'Live cohort capped at 40',
      'Code review on every milestone',
      'Deployment walkthrough on a real cloud account',
    ],
    bestFor: 'Service-company developers and non-CS graduates targeting product companies.',
    placementSupport: careerServices,
  },
  {
    sku: 'AB-DSA-14',
    slug: 'dsa-system-design-pro',
    name: 'DSA and System Design Pro',
    track: 'software',
    durationWeeks: 14,
    priceInr: 189000,
    listPriceInr: 199000,
    emiMonths: 12,
    summary:
      'Fourteen-week interview-readiness sprint: 220 curated problems, patterns over memorisation, plus system design fundamentals and eight live mock interviews.',
    outcomes: [
      'Recognise and apply the twelve recurring problem patterns under time pressure',
      'Design a scalable service and defend capacity and consistency trade-offs',
      'Perform in a mock interview format with structured feedback',
    ],
    prerequisites: ['Working knowledge of one programming language', 'Willingness to solve problems outside class hours'],
    includes: ['220 curated problems with editorial', 'Eight live mock interviews', 'Weekly contest with leaderboard'],
    bestFor: 'Working engineers preparing for a switch in the next two quarters.',
    placementSupport:
      'Interview-focused: eight mock interviews and a resume teardown. Career services available but this track does not include hiring-partner referrals.',
  },
  {
    sku: 'AB-CDO-06',
    slug: 'cloud-devops-accelerator',
    name: 'Cloud and DevOps Accelerator',
    track: 'cloud',
    durationWeeks: 24,
    priceInr: 159000,
    listPriceInr: 169000,
    emiMonths: 12,
    summary:
      'Six-month accelerator on Linux, containers, Kubernetes, Terraform and CI/CD, run as an on-call simulation where learners operate what they build.',
    outcomes: [
      'Containerise and deploy a multi-service application with a reproducible pipeline',
      'Write infrastructure as code with state management and environments',
      'Diagnose an incident from metrics, logs and traces',
    ],
    prerequisites: ['Familiarity with the Linux command line', 'Some scripting experience'],
    includes: ['Live cohort capped at 30', 'On-call incident simulation', 'Cloud credits for the duration'],
    bestFor: 'Support and infrastructure engineers moving into platform or SRE roles.',
    placementSupport: careerServices,
  },
  {
    sku: 'AB-ADD-MENTOR',
    slug: 'mentorship-pack',
    name: '1:1 Mentorship Pack',
    track: 'software',
    durationWeeks: 12,
    priceInr: 45000,
    listPriceInr: 45000,
    emiMonths: 12,
    summary: 'Six one-hour sessions with a senior engineer, used for architecture review, career strategy or interview preparation. Add-on to any programme.',
    outcomes: ['Six hours of focused 1:1 time', 'Written summary after each session'],
    prerequisites: ['Enrolled in or completed a programme'],
    includes: ['Six 60-minute sessions', 'Session summaries and action items'],
    bestFor: 'Learners who want senior review alongside a cohort programme.',
    placementSupport: 'Not applicable - mentorship only.',
  },
  {
    sku: 'AB-ADD-SPRINT',
    slug: 'interview-sprint',
    name: 'Interview Sprint',
    track: 'software',
    durationWeeks: 4,
    priceInr: 29000,
    listPriceInr: 29000,
    emiMonths: 12,
    summary: 'Four-week add-on of six mock interviews across DSA, system design and behavioural rounds, with a written debrief after each.',
    outcomes: ['Six scored mock interviews', 'Written debrief with a practice plan'],
    prerequisites: ['Enrolled in or completed a programme'],
    includes: ['Six mock interviews', 'Written debriefs', 'Recorded sessions'],
    bestFor: 'Learners within eight weeks of an interview loop.',
    placementSupport: 'Not applicable - interview practice only.',
  },
]

export type CompetitorSeed = {
  name: string
  program: string
  priceInr: number
  durationWeeks: number | null
  sourceUrl: string
  verifiedOn: string
  strengths: string[]
  weaknesses: string[]
}

/**
 * Verified against public pages on 2026-12-14. The agent is allowed to quote
 * these, and is required to be candid when a competitor is genuinely cheaper.
 */
export const competitorSeed: CompetitorSeed[] = [
  {
    name: 'Scaler',
    program: 'Data Science and Machine Learning',
    priceInr: 399000,
    durationWeeks: 48,
    sourceUrl: 'https://www.scaler.com/topics/scaler-data-science-dsml-course-fees/',
    verifiedOn: '2026-12-14',
    strengths: ['Strongest brand recall in the Indian market', 'Large alumni network and hiring events', 'Rigorous entrance test filters the cohort'],
    weaknesses: ['Higher fee than ours for a comparable duration', 'Requires about Rs 20,000 upfront commitment', 'Entrance test is a hard gate'],
  },
  {
    name: 'upGrad',
    program: 'Executive Diploma in Data Science and AI (IIIT-B)',
    priceInr: 280000,
    durationWeeks: 36,
    sourceUrl: 'https://www.upgrad.com/',
    verifiedOn: '2026-12-14',
    strengths: ['University credential from IIIT-B', 'Broad catalogue across business and tech', 'Recognised certificate for visa and higher-study routes'],
    weaknesses: ['Larger cohort sizes, less individual review', 'More recorded than live instruction', 'Career services are shared across a very large learner base'],
  },
  {
    name: 'Simplilearn',
    program: 'Full Stack Developer Masters',
    priceInr: 63720,
    durationWeeks: 26,
    sourceUrl: 'https://www.simplilearn.com/full-stack-developer-course-mern-certification-training',
    verifiedOn: '2026-12-14',
    strengths: ['Genuinely the cheapest option at Rs 54,000 plus GST', 'Self-paced, flexible for full-time workers', 'Good for certification on a CV'],
    weaknesses: ['Self-paced with limited live mentorship', 'Weak on career services and referrals', 'Certificate carries less weight with product-company recruiters'],
  },
]
