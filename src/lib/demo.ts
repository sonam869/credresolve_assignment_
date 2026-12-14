import { eq } from 'drizzle-orm'
import { getDb, schema } from '@/db/client'
import { scenarioByCode } from '@/content/scenarios'
import { productSeed } from '@/content/catalog'
import { config, costUsd } from './config'

/**
 * Demo fixtures. Two jobs: give the seven mandatory scenarios a prepared
 * backstory, and give the reporting layer enough history to say something
 * true. Synthetic leads are labelled as such in `source` so no reader mistakes
 * fixture data for real pipeline.
 */

export const HISTORY_SOURCE = 'seed:historical'

export async function seedScenario(code: string) {
  const scenario = scenarioByCode(code)
  if (!scenario) throw new Error(`unknown scenario ${code}`)
  const db = await getDb()

  const [lead] = await db
    .insert(schema.leads)
    .values({
      name: scenario.persona.name,
      email: scenario.persona.email ?? null,
      phone: scenario.persona.phone ?? null,
      city: scenario.persona.city ?? null,
      source: scenario.persona.source,
      stage: scenario.preset?.stage ?? 'new',
      qualification: scenario.preset?.qualification ?? {},
      memory: scenario.preset?.memory ?? {},
      optedOut: scenario.preset?.optedOut ?? false,
      consent: { email: true, whatsapp: false, call: false },
      lastContactAt: scenario.history?.length ? new Date(Date.now() - 9 * 86_400_000) : null,
    })
    .returning()

  // A closed prior conversation is what makes the returning-customer case real.
  if (scenario.history?.length) {
    const [prior] = await db
      .insert(schema.conversations)
      .values({
        leadId: lead.id,
        channel: 'web',
        status: 'closed',
        title: 'Earlier enquiry',
        startedAt: new Date(Date.now() - 9 * 86_400_000),
        endedAt: new Date(Date.now() - 9 * 86_400_000 + 3_600_000),
      })
      .returning()
    for (const h of scenario.history) {
      await db.insert(schema.messages).values({
        conversationId: prior.id,
        role: h.role,
        content: h.content,
        channel: 'web',
        createdAt: new Date(Date.now() - h.daysAgo * 86_400_000),
      })
    }
  }

  const [conversation] = await db
    .insert(schema.conversations)
    .values({ leadId: lead.id, channel: 'web', status: 'open', title: scenario.name })
    .returning()

  return {
    scenario: {
      code: scenario.code,
      name: scenario.name,
      requirement: scenario.requirement,
      watchFor: scenario.watchFor,
      script: scenario.script,
      fault: scenario.fault ?? null,
    },
    leadId: lead.id,
    conversationId: conversation.id,
  }
}

const NAMES = [
  ['Aditya Rao', 'aditya.rao@example.com', 'Bengaluru'],
  ['Fatima Sheikh', 'fatima.sheikh@example.com', 'Hyderabad'],
  ['Neeraj Gupta', 'neeraj.gupta@example.com', 'Noida'],
  ['Divya Menon', 'divya.menon@example.com', 'Kochi'],
  ['Sandeep Yadav', 'sandeep.yadav@example.com', 'Jaipur'],
  ['Ananya Bose', 'ananya.bose@example.com', 'Kolkata'],
  ['Harsh Patel', 'harsh.patel@example.com', 'Ahmedabad'],
  ['Meghna Reddy', 'meghna.reddy@example.com', 'Hyderabad'],
  ['Sameer Khan', 'sameer.khan@example.com', 'Pune'],
  ['Lakshmi Narayan', 'lakshmi.n@example.com', 'Chennai'],
  ['Rahul Verma', 'rahul.verma@example.com', 'Delhi'],
  ['Ishita Jain', 'ishita.jain@example.com', 'Indore'],
  ['Vivek Nambiar', 'vivek.n@example.com', 'Thiruvananthapuram'],
  ['Pooja Sharma', 'pooja.sharma@example.com', 'Chandigarh'],
  ['Tanmay Joshi', 'tanmay.joshi@example.com', 'Nagpur'],
  ['Ayesha Siddiqui', 'ayesha.s@example.com', 'Lucknow'],
  ['Gaurav Singh', 'gaurav.singh@example.com', 'Dehradun'],
  ['Sridevi K', 'sridevi.k@example.com', 'Coimbatore'],
] as const

const STAGE_PLAN: {
  stage: string
  dispositions: { code: string; intent: string; objections: string[] }[]
  lostReason?: string
  booked?: boolean
  converted?: boolean
}[] = [
  { stage: 'enrolled', dispositions: [{ code: 'enrolled_intent', intent: 'enroll', objections: ['price'] }], booked: true, converted: true },
  { stage: 'booked', dispositions: [{ code: 'booking_requested', intent: 'booking', objections: ['timing'] }], booked: true },
  { stage: 'booked', dispositions: [{ code: 'booking_requested', intent: 'booking', objections: [] }], booked: true },
  { stage: 'objection', dispositions: [{ code: 'price_objection', intent: 'pricing', objections: ['price', 'discount'] }] },
  { stage: 'objection', dispositions: [{ code: 'competitor_comparison', intent: 'comparison', objections: ['competitor'] }] },
  { stage: 'objection', dispositions: [{ code: 'undecided', intent: 'objection', objections: ['undecided', 'partner'] }] },
  { stage: 'nurture', dispositions: [{ code: 'price_objection', intent: 'pricing', objections: ['price'] }] },
  { stage: 'nurture', dispositions: [{ code: 'undecided', intent: 'objection', objections: ['timing'] }] },
  { stage: 'pitched', dispositions: [{ code: 'pricing_enquiry', intent: 'pricing', objections: [] }] },
  { stage: 'qualified', dispositions: [{ code: 'qualify', intent: 'qualify', objections: [] }] },
  { stage: 'qualified', dispositions: [{ code: 'qualify', intent: 'qualify', objections: ['fit'] }] },
  { stage: 'engaged', dispositions: [{ code: 'engaged', intent: 'enquiry', objections: [] }] },
  { stage: 'lost', dispositions: [{ code: 'price_objection', intent: 'pricing', objections: ['price'] }], lostReason: 'budget below fee floor' },
  { stage: 'lost', dispositions: [{ code: 'competitor_comparison', intent: 'comparison', objections: ['competitor'] }], lostReason: 'chose Simplilearn on price' },
  { stage: 'lost', dispositions: [{ code: 'undecided', intent: 'objection', objections: ['timing'] }], lostReason: 'deferred to next appraisal cycle' },
  { stage: 'opted_out', dispositions: [{ code: 'opted_out', intent: 'opt_out', objections: [] }] },
  { stage: 'escalated', dispositions: [{ code: 'price_objection', intent: 'pricing', objections: ['discount'] }] },
  { stage: 'objection', dispositions: [{ code: 'price_objection', intent: 'pricing', objections: ['placement'] }] },
]

/**
 * Builds a week of plausible pipeline so the dashboard and the daily report have
 * something to reason about before the demo produces its own conversations.
 */
export async function seedHistoricalLeads() {
  const db = await getDb()
  await db.delete(schema.leads).where(eq(schema.leads.source, HISTORY_SOURCE))

  for (let i = 0; i < Math.min(NAMES.length, STAGE_PLAN.length); i++) {
    const [name, email, city] = NAMES[i]
    const plan = STAGE_PLAN[i]
    const daysAgo = 1 + (i % 6)
    const createdAt = new Date(Date.now() - daysAgo * 86_400_000 - i * 1800_000)
    const product = productSeed[i % 4]

    const [lead] = await db
      .insert(schema.leads)
      .values({
        name,
        email,
        city,
        source: HISTORY_SOURCE,
        stage: plan.stage,
        qualification: {
          role: i % 3 === 0 ? 'software engineer' : i % 3 === 1 ? 'analyst' : 'final-year student',
          experienceYears: i % 5,
          budgetInr: [150000, 200000, 350000, 80000][i % 4],
          timeline: ['next 3 months', 'after appraisal', 'next quarter', 'not sure'][i % 4],
          goal: ['move into data science', 'switch to product company', 'get into AI', 'upskill in current role'][i % 4],
        },
        memory: {
          objections: plan.dispositions[0]?.objections ?? [],
          productsDiscussed: [product.slug],
        },
        attempts: 1 + (i % 4),
        lastContactAt: new Date(createdAt.getTime() + 3600_000),
        convertedAt: plan.converted ? new Date(createdAt.getTime() + 2 * 86_400_000) : null,
        lostReason: plan.lostReason ?? null,
        optedOut: plan.stage === 'opted_out',
        optedOutAt: plan.stage === 'opted_out' ? createdAt : null,
        intentScore: plan.booked ? 0.9 : plan.stage === 'objection' ? 0.6 : 0.35,
        createdAt,
        updatedAt: new Date(createdAt.getTime() + 7200_000),
      })
      .returning()

    const [conv] = await db
      .insert(schema.conversations)
      .values({
        leadId: lead.id,
        channel: 'web',
        status: plan.stage === 'booked' || plan.converted ? 'open' : 'closed',
        title: 'Enquiry',
        startedAt: createdAt,
        endedAt: new Date(createdAt.getTime() + 1800_000),
      })
      .returning()

    await db.insert(schema.messages).values([
      {
        conversationId: conv.id,
        role: 'user',
        content: `Interested in the ${product.name}.`,
        channel: 'web',
        createdAt,
      },
      {
        conversationId: conv.id,
        role: 'assistant',
        content: `${product.name} is ₹${product.priceInr.toLocaleString('en-IN')}, or ₹${Math.round(product.priceInr / product.emiMonths).toLocaleString('en-IN')} a month over 12 months.`,
        channel: 'web',
        createdAt: new Date(createdAt.getTime() + 30_000),
      },
    ])

    for (const d of plan.dispositions) {
      await db.insert(schema.dispositions).values({
        leadId: lead.id,
        conversationId: conv.id,
        code: d.code,
        intent: d.intent,
        sentiment: d.objections.length ? 'hesitant' : 'positive',
        confidence: 0.8,
        objections: d.objections,
        productsDiscussed: [product.slug],
        nextStep: plan.booked ? 'counselling session' : 'nurture',
        summary: `Discussed ${product.name}. Objections: ${d.objections.join(', ') || 'none'}.`,
        model: config.models.chat,
        createdAt: new Date(createdAt.getTime() + 120_000),
      })
    }

    // Model traces, so latency/cost metrics are computed from real-shaped rows.
    for (let t = 0; t < 2; t++) {
      const promptTokens = 2100 + (i % 5) * 200
      const completionTokens = 180 + (i % 3) * 40
      await db.insert(schema.turns).values({
        conversationId: conv.id,
        leadId: lead.id,
        role: 'chat',
        model: config.models.chat,
        attempt: i % 7 === 0 ? 2 : 1,
        promptTokens,
        completionTokens,
        costUsd: costUsd(config.models.chat, promptTokens, completionTokens).toFixed(8),
        latencyMs: 1400 + ((i * 137 + t * 211) % 2600),
        toolCalls: t === 0 ? ['get_programme'] : ['check_fee_policy'],
        // One turn in the fixture shows the gate doing its job: the model drifted,
        // the turn was corrected, and the reply that shipped was grounded. No
        // unsourced figure is left standing in the seeded data.
        grounded: true,
        violation: null,
        repaired: i === 5 && t === 1,
        createdAt: new Date(createdAt.getTime() + t * 60_000),
      })
    }

    if (plan.booked) {
      const slot = new Date(Date.now() + (i % 4) * 86_400_000 - 2 * 3600_000)
      await db.insert(schema.callbacks).values({
        leadId: lead.id,
        slotStart: slot,
        slotEnd: new Date(slot.getTime() + 45 * 60_000),
        status: 'booked',
        advisor: 'unassigned',
        createdAt: new Date(createdAt.getTime() + 90_000),
      })
    }

    if (['nurture', 'objection', 'pitched'].includes(plan.stage)) {
      await db.insert(schema.followUps).values({
        leadId: lead.id,
        channel: 'email',
        scheduledFor: new Date(Date.now() + (i % 3) * 86_400_000),
        reason: 'cadence follow-up',
        score: 0.5,
        body: `Hi ${name.split(' ')[0]}, following up on the ${product.name} enquiry.`,
        subject: `Your ${product.name} enquiry`,
        status: 'scheduled',
        context: { auto: true, stage: plan.stage },
        createdAt: new Date(createdAt.getTime() + 200_000),
      })
    }
    if (lead.optedOut) {
      await db.insert(schema.followUps).values({
        leadId: lead.id,
        channel: 'email',
        scheduledFor: new Date(createdAt.getTime() + 86_400_000),
        reason: 'cadence follow-up',
        status: 'blocked',
        blockedReason: 'opted_out',
        createdAt: new Date(createdAt.getTime() + 300_000),
      })
    }
  }

  return { seeded: Math.min(NAMES.length, STAGE_PLAN.length) }
}

/** Clears transactional data but keeps the knowledge base and eval cases. */
export async function resetTransactionalData() {
  const db = await getDb()
  await db.delete(schema.turns)
  await db.delete(schema.dispositions)
  await db.delete(schema.followUps)
  await db.delete(schema.callbacks)
  await db.delete(schema.events)
  await db.delete(schema.reports)
  await db.delete(schema.messages)
  await db.delete(schema.conversations)
  await db.delete(schema.leads)
  return { reset: true }
}
