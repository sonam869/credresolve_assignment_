import { loadEnv } from './env'

loadEnv()

/** Provider-agnostic configuration. One OpenAI-compatible surface, swappable provider. */

function req(name: string, fallback?: string): string {
  const v = process.env[name] ?? fallback
  if (v === undefined || v === '') throw new Error(`Missing env var ${name}`)
  return v
}

export const config = {
  provider: process.env.LLM_PROVIDER ?? 'groq',
  baseUrl: process.env.LLM_BASE_URL ?? 'https://api.groq.com/openai/v1',
  apiKey: () => req('LLM_API_KEY'),
  hasLlm: () => Boolean(process.env.LLM_API_KEY),
  models: {
    chat: process.env.MODEL_CHAT ?? 'openai/gpt-oss-120b',
    extract: process.env.MODEL_EXTRACT ?? 'openai/gpt-oss-20b',
    judge: process.env.MODEL_JUDGE ?? 'qwen/qwen3.8-27b',
  },
  fallbackChat: process.env.MODEL_FALLBACK ?? 'openai/gpt-oss-20b',
  email: {
    resendKey: process.env.RESEND_API_KEY ?? '',
    from: process.env.EMAIL_FROM ?? 'admissions@algobridge.example',
  },
  cronSecret: process.env.CRON_SECRET ?? 'dev-cron-secret',
  usdInr: Number(process.env.USD_INR ?? 88),
  // Business operating window, all times IST.
  businessHours: { startHour: 10, endHour: 19, days: [1, 2, 3, 4, 5, 6] },
} as const

/**
 * Published list rates in USD per million tokens, recorded at build time.
 * Every cost number in this system is measured tokens x these rates, so a
 * rate change is a one-line edit and all historical reports stay comparable.
 */
export const rates: Record<string, { in: number; out: number; verified: boolean }> = {
  'openai/gpt-oss-120b': { in: 0.15, out: 0.75, verified: true },
  'openai/gpt-oss-20b': { in: 0.075, out: 0.3, verified: true },
  'qwen/qwen3.8-27b': { in: 0.2, out: 0.6, verified: false },
  'deepseek/deepseek-v4.1-flash-1017': { in: 0.026, out: 0.26, verified: false },
  'nvidia/nemotron-3.5-lightning': { in: 0.02, out: 0.09, verified: false },
  'z-ai/glm-5.3': { in: 0.0697, out: 1.4, verified: false },
  'gemini-3.5-flash': { in: 0.3, out: 2.5, verified: false },
  'gemini-3.5-flash-lite': { in: 0.1, out: 0.4, verified: false },
}

export function costUsd(model: string, promptTokens: number, completionTokens: number): number {
  const r = rates[model]
  if (!r) return 0
  return (promptTokens / 1e6) * r.in + (completionTokens / 1e6) * r.out
}
