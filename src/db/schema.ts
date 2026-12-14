import {
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  real,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'

const id = () => uuid('id').primaryKey().$defaultFn(() => crypto.randomUUID())
const now = () => timestamp('created_at', { withTimezone: true }).defaultNow().notNull()

/* ------------------------------------------------------------------ */
/* Knowledge base: versioned so product/pricing edits are auditable     */
/* and the agent never hardcodes a number.                             */
/* ------------------------------------------------------------------ */

export const products = pgTable(
  'products',
  {
    id: id(),
    sku: text('sku').notNull(),
    slug: text('slug').notNull(),
    name: text('name').notNull(),
    track: text('track').notNull(), // data | software | cloud | ai
    durationWeeks: integer('duration_weeks').notNull(),
    priceInr: integer('price_inr').notNull(),
    emiMonths: integer('emi_months').notNull().default(12),
    emiInr: integer('emi_inr').notNull(),
    listPriceInr: integer('list_price_inr').notNull(),
    summary: text('summary').notNull(),
    outcomes: jsonb('outcomes').$type<string[]>().notNull().default([]),
    prerequisites: jsonb('prerequisites').$type<string[]>().notNull().default([]),
    includes: jsonb('includes').$type<string[]>().notNull().default([]),
    bestFor: text('best_for').notNull(),
    placementSupport: text('placement_support').notNull(),
    version: integer('version').notNull().default(1),
    effectiveFrom: timestamp('effective_from', { withTimezone: true }).defaultNow().notNull(),
    active: boolean('active').notNull().default(true),
    createdAt: now(),
  },
  (t) => [uniqueIndex('products_slug_uq').on(t.slug), index('products_track_idx').on(t.track)],
)

export const priceHistory = pgTable('price_history', {
  id: id(),
  sku: text('sku').notNull(),
  priceInr: integer('price_inr').notNull(),
  effectiveFrom: timestamp('effective_from', { withTimezone: true }).defaultNow().notNull(),
  reason: text('reason'),
  createdAt: now(),
})

export const competitors = pgTable('competitors', {
  id: id(),
  name: text('name').notNull(),
  program: text('program').notNull(),
  priceInr: integer('price_inr').notNull(),
  durationWeeks: integer('duration_weeks'),
  sourceUrl: text('source_url').notNull(),
  verifiedOn: text('verified_on').notNull(),
  strengths: jsonb('strengths').$type<string[]>().notNull().default([]),
  weaknesses: jsonb('weaknesses').$type<string[]>().notNull().default([]),
  createdAt: now(),
})

export const kbChunks = pgTable(
  'kb_chunks',
  {
    id: id(),
    docId: text('doc_id').notNull(), // stable citation handle, e.g. kb:policy:discount
    kind: text('kind').notNull(), // product | policy | faq | objection | competitor | placement
    title: text('title').notNull(),
    content: text('content').notNull(),
    tags: jsonb('tags').$type<string[]>().notNull().default([]),
    version: integer('version').notNull().default(1),
    effectiveFrom: timestamp('effective_from', { withTimezone: true }).defaultNow().notNull(),
    active: boolean('active').notNull().default(true),
    createdAt: now(),
  },
  (t) => [uniqueIndex('kb_docid_version_uq').on(t.docId, t.version), index('kb_kind_idx').on(t.kind)],
)

/* ------------------------------------------------------------------ */
/* Leads and the sales state machine                                   */
/* ------------------------------------------------------------------ */

export const leads = pgTable(
  'leads',
  {
    id: id(),
    name: text('name'),
    email: text('email'),
    phone: text('phone'),
    city: text('city'),
    source: text('source').notNull().default('web'),
    // funnel stage - see src/lib/stages.ts for legal transitions
    stage: text('stage').notNull().default('new'),
    intentScore: real('intent_score').notNull().default(0),
    qualification: jsonb('qualification')
      .$type<{
        role?: string
        experienceYears?: number
        currentCtc?: number
        targetRole?: string
        budgetInr?: number
        timeline?: string
        goal?: string
        educationStatus?: string
        confidence?: number
        missing?: string[]
        contradictions?: string[]
      }>()
      .notNull()
      .default({}),
    owner: text('owner').notNull().default('ai'), // ai | human
    attempts: integer('attempts').notNull().default(0),
    optedOut: boolean('opted_out').notNull().default(false),
    optedOutAt: timestamp('opted_out_at', { withTimezone: true }),
    consent: jsonb('consent')
      .$type<{ email?: boolean; whatsapp?: boolean; call?: boolean; updatedAt?: string }>()
      .notNull()
      .default({ email: true, whatsapp: false, call: false }),
    preferredChannel: text('preferred_channel').notNull().default('web'),
    timezone: text('timezone').notNull().default('Asia/Kolkata'),
    lastContactAt: timestamp('last_contact_at', { withTimezone: true }),
    nextActionAt: timestamp('next_action_at', { withTimezone: true }),
    lostReason: text('lost_reason'),
    convertedAt: timestamp('converted_at', { withTimezone: true }),
    score: jsonb('score').$type<Record<string, number>>().notNull().default({}),
    memory: jsonb('memory')
      .$type<{ facts?: string[]; objections?: string[]; productsDiscussed?: string[]; notes?: string[] }>()
      .notNull()
      .default({}),
    createdAt: now(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('leads_stage_idx').on(t.stage), index('leads_next_action_idx').on(t.nextActionAt)],
)

export const conversations = pgTable(
  'conversations',
  {
    id: id(),
    leadId: uuid('lead_id')
      .notNull()
      .references(() => leads.id, { onDelete: 'cascade' }),
    channel: text('channel').notNull().default('web'), // web | email | whatsapp
    status: text('status').notNull().default('open'), // open | closed
    title: text('title'),
    summary: text('summary'),
    disposition: text('disposition'),
    startedAt: now(),
    endedAt: timestamp('ended_at', { withTimezone: true }),
  },
  (t) => [index('conv_lead_idx').on(t.leadId)],
)

export const messages = pgTable(
  'messages',
  {
    id: id(),
    conversationId: uuid('conversation_id')
      .notNull()
      .references(() => conversations.id, { onDelete: 'cascade' }),
    role: text('role').notNull(), // user | assistant | system | tool
    content: text('content').notNull(),
    channel: text('channel').notNull().default('web'),
    toolCalls: jsonb('tool_calls').$type<unknown>(),
    createdAt: now(),
  },
  (t) => [index('msg_conv_idx').on(t.conversationId, t.createdAt)],
)

/* Trace of every model call - the evidence base for cost/latency/quality */
export const turns = pgTable(
  'turns',
  {
    id: id(),
    conversationId: uuid('conversation_id').references(() => conversations.id, { onDelete: 'cascade' }),
    leadId: uuid('lead_id'),
    role: text('role').notNull().default('chat'), // chat | extract | judge | followup | report
    model: text('model').notNull(),
    attempt: integer('attempt').notNull().default(1),
    promptTokens: integer('prompt_tokens').notNull().default(0),
    completionTokens: integer('completion_tokens').notNull().default(0),
    costUsd: numeric('cost_usd', { precision: 12, scale: 8 }).notNull().default('0'),
    latencyMs: integer('latency_ms').notNull().default(0),
    toolCalls: jsonb('tool_calls').$type<string[]>().notNull().default([]),
    grounded: boolean('grounded').notNull().default(true),
    violation: text('violation'), // ungrounded_price | policy | none
    repaired: boolean('repaired').notNull().default(false),
    error: text('error'),
    createdAt: now(),
  },
  (t) => [index('turns_conv_idx').on(t.conversationId), index('turns_created_idx').on(t.createdAt)],
)

export const dispositions = pgTable(
  'dispositions',
  {
    id: id(),
    leadId: uuid('lead_id').notNull().references(() => leads.id, { onDelete: 'cascade' }),
    conversationId: uuid('conversation_id').references(() => conversations.id, { onDelete: 'cascade' }),
    code: text('code').notNull(), // interested | undecided | price_objection | competitor | booked | opted_out | ...
    intent: text('intent').notNull(), // enquiry | pricing | comparison | objection | booking | opt_out | churn
    sentiment: text('sentiment').notNull().default('neutral'),
    confidence: real('confidence').notNull().default(0),
    objections: jsonb('objections').$type<string[]>().notNull().default([]),
    productsDiscussed: jsonb('products_discussed').$type<string[]>().notNull().default([]),
    nextStep: text('next_step'),
    summary: text('summary').notNull().default(''),
    model: text('model'),
    createdAt: now(),
  },
  (t) => [index('disp_lead_idx').on(t.leadId), index('disp_code_idx').on(t.code)],
)

export const followUps = pgTable(
  'follow_ups',
  {
    id: id(),
    leadId: uuid('lead_id').notNull().references(() => leads.id, { onDelete: 'cascade' }),
    channel: text('channel').notNull(),
    scheduledFor: timestamp('scheduled_for', { withTimezone: true }).notNull(),
    reason: text('reason').notNull(),
    score: real('score').notNull().default(0),
    body: text('body'),
    subject: text('subject'),
    status: text('status').notNull().default('scheduled'), // scheduled | sent | skipped | blocked | cancelled
    blockedReason: text('blocked_reason'),
    context: jsonb('context').$type<Record<string, unknown>>().notNull().default({}),
    sentAt: timestamp('sent_at', { withTimezone: true }),
    createdAt: now(),
  },
  (t) => [index('fu_due_idx').on(t.status, t.scheduledFor), index('fu_lead_idx').on(t.leadId)],
)

export const callbacks = pgTable('callbacks', {
  id: id(),
  leadId: uuid('lead_id').notNull().references(() => leads.id, { onDelete: 'cascade' }),
  slotStart: timestamp('slot_start', { withTimezone: true }).notNull(),
  slotEnd: timestamp('slot_end', { withTimezone: true }).notNull(),
  status: text('status').notNull().default('booked'), // booked | held | no_show | cancelled
  advisor: text('advisor'),
  notes: text('notes'),
  createdAt: now(),
})

export const events = pgTable(
  'events',
  {
    id: id(),
    leadId: uuid('lead_id'),
    conversationId: uuid('conversation_id'),
    type: text('type').notNull(),
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: now(),
  },
  (t) => [index('events_type_idx').on(t.type), index('events_lead_idx').on(t.leadId)],
)

/* ------------------------------------------------------------------ */
/* Reporting + evaluation                                              */
/* ------------------------------------------------------------------ */

export const reports = pgTable(
  'reports',
  {
    id: id(),
    reportDate: text('report_date').notNull(), // YYYY-MM-DD (IST)
    kind: text('kind').notNull().default('daily'),
    metrics: jsonb('metrics').$type<Record<string, unknown>>().notNull().default({}),
    narrative: text('narrative').notNull().default(''),
    actions: jsonb('actions').$type<string[]>().notNull().default([]),
    deliveredTo: jsonb('delivered_to').$type<string[]>().notNull().default([]),
    model: text('model'),
    costUsd: numeric('cost_usd', { precision: 12, scale: 8 }).notNull().default('0'),
    createdAt: now(),
  },
  (t) => [uniqueIndex('reports_date_kind_uq').on(t.reportDate, t.kind)],
)

export const evalCases = pgTable('eval_cases', {
  id: id(),
  code: text('code').notNull(),
  name: text('name').notNull(),
  category: text('category').notNull(),
  turns: jsonb('turns').$type<{ role: 'user' | 'assistant'; content: string }[]>().notNull(),
  expected: jsonb('expected')
    .$type<{ facts?: string[]; mustNotSay?: string[]; disposition?: string; stage?: string; escalate?: boolean }>()
    .notNull(),
  active: boolean('active').notNull().default(true),
  createdAt: now(),
})

export const evalRuns = pgTable('eval_runs', {
  id: id(),
  label: text('label').notNull(),
  model: text('model').notNull(),
  judgeModel: text('judge_model').notNull(),
  cases: integer('cases').notNull(),
  scores: jsonb('scores').$type<Record<string, number>>().notNull(),
  failures: jsonb('failures').$type<unknown[]>().notNull().default([]),
  gatePassed: boolean('gate_passed').notNull().default(false),
  costUsd: numeric('cost_usd', { precision: 12, scale: 8 }).notNull().default('0'),
  durationMs: integer('duration_ms').notNull().default(0),
  createdAt: now(),
})

export type Lead = typeof leads.$inferSelect
export type Conversation = typeof conversations.$inferSelect
export type Message = typeof messages.$inferSelect
export type Product = typeof products.$inferSelect
export type KbChunk = typeof kbChunks.$inferSelect
export type Competitor = typeof competitors.$inferSelect
export type FollowUp = typeof followUps.$inferSelect
export type Disposition = typeof dispositions.$inferSelect
export type Turn = typeof turns.$inferSelect

/** Small operational kv store: failure-injection switches, feature flags. */
export const settings = pgTable('settings', {
  key: text('key').primaryKey(),
  value: jsonb('value').$type<Record<string, unknown>>().notNull().default({}),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
})
