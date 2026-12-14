import { config, costUsd } from './config'
import { getFaults } from './faults'

export type Role = 'system' | 'user' | 'assistant' | 'tool'

export type LlmMessage = {
  role: Role
  content: string | null
  tool_calls?: {
    id: string
    type: 'function'
    function: { name: string; arguments: string }
    /**
     * Opaque per-vendor metadata that must be echoed back verbatim on the next
     * call. Gemini's compatibility layer requires `thought_signature` here and
     * rejects the follow-up turn with a 400 without it.
     */
    extra_content?: unknown
  }[]
  tool_call_id?: string
}

export type LlmTool = {
  type: 'function'
  function: { name: string; description: string; parameters: Record<string, unknown> }
}

export type LlmCall = {
  role: 'chat' | 'extract' | 'judge'
  messages: LlmMessage[]
  tools?: LlmTool[]
  temperature?: number
  maxTokens?: number
  jsonSchema?: { name: string; schema: Record<string, unknown> }
  /** Override the routed model (benchmarks and evals use this). */
  model?: string
  timeoutMs?: number
}

export type LlmResult = {
  content: string | null
  toolCalls: { id: string; name: string; args: Record<string, unknown>; extra?: unknown }[]
  model: string
  promptTokens: number
  completionTokens: number
  costUsd: number
  latencyMs: number
  attempts: number
  degraded: boolean
  error?: string
}

export class LlmUnavailable extends Error {
  constructor(message: string, public readonly lastError?: string) {
    super(message)
    this.name = 'LlmUnavailable'
  }
}

function routeModel(role: LlmCall['role'], override?: string): { primary: string; fallback: string } {
  const primary = override ?? config.models[role]
  const fallback = override ?? (role === 'chat' ? config.fallbackChat : config.models.extract)
  return { primary, fallback: fallback === primary ? config.fallbackChat : fallback }
}

const RETRYABLE = new Set([408, 409, 425, 429, 500, 502, 503, 504])

/**
 * A daily request quota does not recover inside a request. Retrying it burns the
 * whole attempt budget, and on a 60s serverless function that turns an answer
 * into a 504 - observed live. Detect it and fail fast so the caller can degrade
 * gracefully and the fallback provider gets its turn.
 */
function quotaExhausted(message: string): boolean {
  return /per day \(RPD\)|requests per day|RPD\)|daily quota|exceeded your current quota/i.test(message)
}

/**
 * Total time a single model call may spend waiting. Must stay well clear of the
 * platform function timeout, otherwise backoff becomes an outage.
 */
const WAIT_BUDGET_MS = Number(process.env.LLM_WAIT_BUDGET_MS ?? 8000)

/**
 * Token-bucket guard. The free provider tier enforces tokens-per-minute, so a
 * burst of agent turns starves itself. Rather than discovering that as random
 * 429s during a demo, we pace requests against a known budget: estimate the
 * cost of a call, and if it would blow the window, wait for the window to roll.
 */
const TPM_LIMIT = Number(process.env.TPM_LIMIT ?? 7500)
/** Longest the pacer may stall a call before giving up and risking a 429 instead. */
const TPM_WAIT_CAP_MS = Number(process.env.TPM_WAIT_CAP_MS ?? 12_000)
const buckets = new Map<string, { windowStart: number; used: number }>()

function estimateTokens(messages: LlmMessage[], maxCompletion: number): number {
  const chars = messages.reduce((n, m) => n + (m.content?.length ?? 0) + JSON.stringify(m.tool_calls ?? '').length, 0)
  return Math.ceil(chars / 3.6) + maxCompletion
}

async function reserve(model: string, tokens: number) {
  const now = Date.now()
  let b = buckets.get(model)
  if (!b || now - b.windowStart > 60_000) {
    b = { windowStart: now, used: 0 }
    buckets.set(model, b)
  }
  if (b.used + tokens > TPM_LIMIT) {
    const waitFor = 60_000 - (now - b.windowStart) + 250
    // A wait longer than the turn budget defeats the purpose: the request would be
    // killed by the platform function timeout, which is worse than a 429 we can
    // retry. So a long wait is skipped, and the provider is allowed to refuse us.
    if (waitFor > 0 && waitFor <= TPM_WAIT_CAP_MS) {
      console.log(`[llm] pacing: ${model} needs ${tokens} tokens, waiting ${Math.round(waitFor / 1000)}s for TPM window`)
      await sleep(waitFor)
      b = { windowStart: Date.now(), used: 0 }
      buckets.set(model, b)
    } else {
      console.log(`[llm] pacing: ${model} over budget by ${tokens} tokens, not waiting ${Math.round(waitFor / 1000)}s`)
    }
  }
  b.used += tokens
}

/**
 * Correct the reservation with the tokens the provider actually billed.
 *
 * Estimates are deliberately pessimistic (they assume the full completion budget),
 * so without this the bucket fills with imaginary tokens and every third call in a
 * turn waits out the whole minute. Measured before this fix: a 3-call turn took 38s.
 */
function reconcile(model: string, estimated: number, actual: number) {
  const b = buckets.get(model)
  if (!b) return
  b.used = Math.max(0, b.used - estimated + actual)
}

function retryAfterMs(message: string, attempt: number): number {
  const m = message.match(/try again in ([\d.]+)\s*s/i)
  if (m) return Math.min(Number(m[1]) * 1000 + 400, 30_000)
  const m2 = message.match(/try again in ([\d.]+)\s*ms/i)
  if (m2) return Math.min(Number(m2[1]) + 300, 30_000)
  // Capacity 503s ("high demand") resolve in seconds to tens of seconds, not
  // milliseconds - retrying fast just burns the attempt budget.
  return Math.min(3000 * 2 ** attempt + Math.floor(Math.random() * 500), 30_000)
}

/**
 * Judge calls may be routed to a different provider than the conversation.
 * Grading your own output with your own model family is self-assessment, so
 * when JUDGE_API_KEY is set the judge runs cross-family even though the agent
 * itself may be on a single vendor.
 */
function endpointFor(role: LlmCall['role']): { baseUrl: string; apiKey: string; provider: string } {
  if (role === 'judge' && process.env.JUDGE_API_KEY) {
    return {
      baseUrl: process.env.JUDGE_BASE_URL ?? config.baseUrl,
      apiKey: process.env.JUDGE_API_KEY,
      provider: process.env.JUDGE_PROVIDER ?? 'groq',
    }
  }
  return { baseUrl: config.baseUrl, apiKey: config.apiKey(), provider: config.provider }
}

type Endpoint = { baseUrl: string; apiKey: string; provider: string }

/**
 * Secondary provider. A model-level fallback that stays on the same endpoint
 * cannot survive the failure that actually happens - a capacity outage on that
 * endpoint - so the fallback is allowed to be a different vendor entirely.
 */
function fallbackEndpoint(): Endpoint | null {
  if (!process.env.FALLBACK_API_KEY) return null
  return {
    baseUrl: process.env.FALLBACK_BASE_URL ?? config.baseUrl,
    apiKey: process.env.FALLBACK_API_KEY,
    provider: process.env.FALLBACK_PROVIDER ?? 'groq',
  }
}

async function once(
  model: string,
  body: Record<string, unknown>,
  timeoutMs: number,
  endpoint: Endpoint,
): Promise<{ status: number; json: any; ms: number; networkError?: string }> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  const started = Date.now()
  try {
    const res = await fetch(`${endpoint.baseUrl}/chat/completions`, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${endpoint.apiKey}`,
        ...(endpoint.provider === 'openrouter'
          ? { 'HTTP-Referer': 'https://algobridge.example', 'X-Title': 'AlgoBridge Sales Agent' }
          : {}),
      },
      body: JSON.stringify({ model, ...body }),
    })
    const text = await res.text()
    let json: any = null
    try {
      json = JSON.parse(text)
    } catch {
      json = { error: { message: text.slice(0, 400) } }
    }
    return { status: res.status, json, ms: Date.now() - started }
  } catch (err) {
    return {
      status: 0,
      json: null,
      ms: Date.now() - started,
      networkError: err instanceof Error ? err.message : String(err),
    }
  } finally {
    clearTimeout(timer)
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Providers disagree on error envelopes: object, array, or plain text. */
function extractError(json: unknown): string | undefined {
  if (!json) return undefined
  if (Array.isArray(json)) return extractError(json[0])
  const obj = json as Record<string, any>
  if (typeof obj.error === 'string') return obj.error
  if (obj.error?.message) return String(obj.error.message)
  if (obj.message) return String(obj.message)
  if (obj.detail) return String(obj.detail)
  return undefined
}

/**
 * Provider-specific message shape.
 *
 * Gemini returns a `thought_signature` with each tool call and insists on having it
 * echoed back; no other provider knows that field and some reject unknown keys
 * inside `tool_calls`. So it is stripped for every non-Gemini endpoint - without
 * this, a mid-conversation fallback 400s instead of answering the customer.
 */
function forProvider(body: Record<string, any>, provider: string): Record<string, any> {
  if (provider === 'gemini') return body
  const messages = Array.isArray(body.messages)
    ? body.messages.map((m: any) => {
        if (m?.role !== 'assistant' || !Array.isArray(m.tool_calls)) return m
        return {
          ...m,
          tool_calls: m.tool_calls.map((t: any) => {
            const { extra_content: _extra, ...rest } = t ?? {}
            return rest
          }),
        }
      })
    : body.messages
  return { ...body, messages }
}

/**
 * Single entry point for every model call in the system. Centralising this is
 * what makes retries, timeouts, fallback, cost accounting and failure injection
 * uniform - and it is why per-interaction cost and latency are measurable.
 */
export async function llm(call: LlmCall): Promise<LlmResult> {
  const faults = await getFaults()
  const started = Date.now()

  if (faults.llmDown) {
    // Simulated provider outage: fail fast with a typed error so the caller can
    // degrade gracefully instead of hanging the customer's turn.
    throw new LlmUnavailable('Model provider is unavailable', 'injected outage')
  }
  if (faults.llmSlowMs) await sleep(faults.llmSlowMs)

  const { primary, fallback } = routeModel(call.role, call.model)
  const timeoutMs = call.timeoutMs ?? (call.role === 'chat' ? 22000 : 15000)

  const body: Record<string, unknown> = {
    messages: call.messages,
    temperature: call.temperature ?? (call.role === 'chat' ? 0.35 : 0),
    max_completion_tokens: call.maxTokens ?? (call.role === 'chat' ? 900 : 1200),
  }
  if (call.tools?.length) {
    body.tools = call.tools
    body.tool_choice = 'auto'
  }
  if (call.jsonSchema) {
    body.response_format = {
      type: 'json_schema',
      json_schema: { name: call.jsonSchema.name, strict: true, schema: call.jsonSchema.schema },
    }
  }

  let attempts = 0
  let waitedMs = 0
  let lastError = ''
  let model = primary

  // Switching vendor mid tool-loop is unsafe: the messages already contain
  // assistant tool_calls produced by the first vendor, and some providers
  // (Gemini) reject a functionCall that carries no signature of their own. So a
  // cross-provider fallback is only attempted when no tool turn has happened
  // yet in this request.
  const hasToolTurns = call.messages.some((m) => m.role === 'assistant' && (m.tool_calls?.length ?? 0) > 0)

  for (let phase = 0; phase < 2; phase++) {
    // Each phase gets its own wait budget: a slow primary must not starve the
    // fallback of the time it needs to answer.
    waitedMs = 0
    let endpoint = endpointFor(call.role)
    if (phase === 1) {
      const alt = fallbackEndpoint()
      const sameEndpoint = !alt || alt.baseUrl === endpoint.baseUrl
      // Only fall back when either the model or the endpoint actually differs;
      // otherwise phase 1 would just repeat phase 0 and burn the budget.
      if (fallback === model && sameEndpoint) break
      if (alt && !sameEndpoint) {
        // Gemini needs its own thought_signature echoed on tool calls, so a
        // conversation that already contains another vendor's tool turns cannot
        // be moved *to* Gemini. Moving to a signature-agnostic provider is safe:
        // forProvider() strips the foreign field.
        if (hasToolTurns && alt.provider === 'gemini') break
        endpoint = alt
      }
      model = fallback
      attempts++
    }
    for (let i = 0; i < 5; i++) {
      attempts++
      const reserved = estimateTokens(call.messages, Number(body.max_completion_tokens ?? 900))
      await reserve(model, reserved)
      const r = await once(model, forProvider(body, endpoint.provider), timeoutMs, endpoint)
      reconcile(
        model,
        reserved,
        (r.json?.usage?.prompt_tokens ?? 0) + (r.json?.usage?.completion_tokens ?? 0) || reserved,
      )
      const message = r.json?.choices?.[0]?.message

      if (r.status === 200 && message) {
        const promptTokens = r.json.usage?.prompt_tokens ?? 0
        const completionTokens = r.json.usage?.completion_tokens ?? 0
        const toolCalls = (message.tool_calls ?? []).map((t: any) => ({
          id: t.id ?? crypto.randomUUID(),
          name: t.function?.name ?? '',
          args: safeParse(t.function?.arguments),
          extra: t.extra_content,
        }))
        return {
          content: message.content ?? null,
          toolCalls,
          model,
          promptTokens,
          completionTokens,
          costUsd: costUsd(model, promptTokens, completionTokens),
          latencyMs: Date.now() - started,
          attempts,
          degraded: phase === 1,
        }
      }

      lastError = r.networkError ?? extractError(r.json) ?? `HTTP ${r.status}`

      // Providers reject a schema-constrained generation that fails validation
      // with a 400. That is a sampling accident, not a malformed request, so we
      // retry - and after the first such failure we relax to plain JSON mode,
      // which cannot fail this way. The caller's parser handles the shape.
      const schemaRejected = r.status === 400 && /validate JSON|failed_generation|json_schema/i.test(lastError)
      if (schemaRejected && 'response_format' in body) {
        body.response_format = { type: 'json_object' }
        delete body.json_schema_retry
      }

      // Quota is not transient: stop immediately so the next phase (other
      // provider) or the caller's degraded path runs instead of hanging.
      if (quotaExhausted(lastError)) break

      const retryable = r.status === 0 || RETRYABLE.has(r.status) || schemaRejected
      if (!retryable) break
      if (i < 4) {
        const delay = schemaRejected ? 150 : retryAfterMs(lastError, i)
        if (waitedMs + delay > WAIT_BUDGET_MS) break
        waitedMs += delay
        await sleep(delay)
      }
    }
  }

  throw new LlmUnavailable(`Model call failed after ${attempts} attempts`, lastError)
}

function safeParse(s: string | undefined): Record<string, unknown> {
  if (!s) return {}
  try {
    return JSON.parse(s)
  } catch {
    return { _raw: s }
  }
}

/** Convenience wrapper for structured extraction with one repair attempt. */
export async function llmJson<T>(
  call: Omit<LlmCall, 'jsonSchema'> & { schema: Record<string, unknown>; name: string },
): Promise<{ data: T | null; result: LlmResult }> {
  const { schema, name, ...rest } = call
  const result = await llm({ ...rest, jsonSchema: { name, schema } })
  const parsed = result.content ? safeParseJson(result.content) : null
  if (parsed) return { data: parsed as T, result }

  const repair = await llm({
    ...rest,
    temperature: 0,
    messages: [
      ...rest.messages,
      { role: 'assistant', content: result.content ?? '' },
      { role: 'user', content: 'That was not valid JSON. Return only the JSON object matching the schema.' },
    ],
    jsonSchema: { name, schema },
  })
  const repaired = repair.content ? safeParseJson(repair.content) : null
  return {
    data: (repaired ?? null) as T | null,
    result: {
      ...repair,
      promptTokens: result.promptTokens + repair.promptTokens,
      completionTokens: result.completionTokens + repair.completionTokens,
      costUsd: result.costUsd + repair.costUsd,
      latencyMs: result.latencyMs + repair.latencyMs,
      attempts: result.attempts + repair.attempts,
    },
  }
}

function safeParseJson(s: string): Record<string, unknown> | null {
  const trimmed = s.trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim()
  try {
    const v = JSON.parse(trimmed)
    return typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : null
  } catch {
    const start = trimmed.indexOf('{')
    const end = trimmed.lastIndexOf('}')
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(trimmed.slice(start, end + 1)) as Record<string, unknown>
      } catch {
        return null
      }
    }
    return null
  }
}
