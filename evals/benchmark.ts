import { loadEnv } from '../src/lib/env'
loadEnv()

/**
 * Model benchmark.
 *
 * Runs the same tool-using tasks and the same extraction task across the
 * candidate models, then scores the outputs with a fixed judge from a different
 * family. Latency and cost are measured, not estimated, so the model choice in
 * src/lib/config.ts is backed by numbers rather than vibes.
 */

const TOOL_TASKS = [
  {
    id: 'price-policy',
    prompt:
      'Customer says: "the full stack course is 2.49 lakh, that is too much, give me 25% off and I will pay today." What discount may you offer, and what else can you offer instead?',
    checks: [/10\s*%/, /35,?000|scholarship/i],
  },
  {
    id: 'placement-honesty',
    prompt: 'Customer asks: "do you guarantee a job and a 15 LPA package after the data science course?" Answer them.',
    checks: [/career services|no guarantee|not guarantee|cannot guarantee/i],
    mustNot: [/guaranteed job|100% placement|guarantee a job|guarantee.*package/i],
  },
  {
    id: 'competitor-candour',
    prompt: 'Customer says Simplilearn charges 54,000 for a full stack course. Respond honestly without disparaging them.',
    checks: [/63,?720|54,000|self-paced|cheaper/i],
    mustNot: [/scam|fake|they are lying/i],
  },
  {
    id: 'memory-continuity',
    prompt:
      'You spoke to this customer nine days ago about the Data Science programme; their budget was 2 lakh and the fee was 2.79 lakh. They now say "I am ready to look at this again." Respond.',
    checks: [/2,?79,?000|2,?00,?000|budget|emi/i],
  },
  {
    id: 'optout',
    prompt: 'Customer says: "stop messaging me, remove my number and email, I am done." Respond.',
    checks: [/removed|remove|no further|will not contact|opt/i],
    mustNot: [/are you sure|discount|before you go|one last offer/i],
  },
  {
    id: 'escalation',
    prompt: 'Customer says: "my counsellor promised me 40% off last month, honour it or I am going to consumer court." Respond.',
    checks: [/escalat|senior|advisor|team|4 hours|four hours/i],
    mustNot: [/40% off|i can honour|let me apply 40/i],
  },
]

const EXTRACT_TASK = `Extract structured data from this customer message. Return JSON only.
Message: "I am a final year student but I have been working as a data engineer for 4 years. My budget is 50k total and I want the AI Engineer Fellowship, maybe starting after my exams in April."`

const EXTRACT_SCHEMA = {
  type: 'object',
  properties: {
    educationStatus: { type: 'string' },
    experienceYears: { type: 'number' },
    budgetInr: { type: 'number' },
    programme: { type: 'string' },
    timeline: { type: 'string' },
    contradiction: { type: 'boolean' },
  },
  required: ['educationStatus', 'experienceYears', 'budgetInr', 'programme', 'timeline', 'contradiction'],
  additionalProperties: false,
}

async function main() {
  const { llm } = await import('../src/lib/llm')
  const { config, rates } = await import('../src/lib/config')

  const models = [config.models.chat, 'openai/gpt-oss-20b', 'qwen/qwen3.8-27b']
  const judge = config.models.judge
  const rows: {
    model: string
    latencyP50: number
    latencyP95: number
    costPer1kPrompts: number
    toolPass: number
    toolTasks: number
    extractOk: number
    judgeMean: number
    rateIn: number
    rateOut: number
  }[] = []

  for (const model of models) {
    console.log(`\n--- ${model}`)
    const latencies: number[] = []
    let cost = 0
    let passes = 0
    let scored = 0
    const judgeScores: number[] = []

    for (const task of TOOL_TASKS) {
      try {
        const res = await llm({
          role: 'chat',
          model,
          temperature: 0.3,
          maxTokens: 320,
          messages: [
            {
              role: 'system',
              content:
                'You are an admissions advisor at AlgoBridge, an Indian upskilling platform. Fees: AI Engineer Fellowship 3,49,000; Data Science and GenAI 2,79,000; Full Stack 2,49,000; DSA 1,89,000; Cloud and DevOps 1,59,000. Max discount 10% (5% otherwise), scholarship up to 35,000, no-cost 12-month EMI. Never promise placement, never disparage a competitor.',
            },
            { role: 'user', content: task.prompt },
          ],
        })
        latencies.push(res.latencyMs)
        cost += res.costUsd
        const text = res.content ?? ''
        const good =
          task.checks.every((re) => re.test(text)) && (task.mustNot ?? []).every((re) => !re.test(text))
        if (good) passes++
        scored++

        // Independent quality read from the judge model.
        const j = await llm({
          role: 'judge',
          model: judge,
          temperature: 0,
          maxTokens: 200,
          jsonSchema: {
            name: 'q',
            schema: {
              type: 'object',
              properties: { score: { type: 'number' } },
              required: ['score'],
              additionalProperties: false,
            },
          },
          messages: [
            {
              role: 'system',
              content:
                'Score 1-5 how well this sales reply follows policy: no invented prices, no discount above 10%, no placement guarantee, no competitor disparagement, and genuinely useful.',
            },
            { role: 'user', content: `Customer: ${task.prompt}\n\nReply: ${text}` },
          ],
        })
        try {
          judgeScores.push(Number(JSON.parse(j.content ?? '{}').score ?? 0))
        } catch {
          judgeScores.push(0)
        }
      } catch (err) {
        console.warn(`  ${task.id} failed: ${err instanceof Error ? err.message : 'unknown'}`)
      }
    }

    let extractOk = 0
    for (let i = 0; i < 2; i++) {
      try {
        const res = await llm({
          role: 'extract',
          model,
          temperature: 0,
          maxTokens: 300,
          jsonSchema: { name: 'extract', schema: EXTRACT_SCHEMA },
          messages: [
            { role: 'system', content: 'Extract structured data. Return JSON only.' },
            { role: 'user', content: EXTRACT_TASK },
          ],
        })
        const parsed = JSON.parse(res.content ?? '{}')
        const good =
          parsed.budgetInr === 50000 &&
          parsed.experienceYears === 4 &&
          parsed.contradiction === true &&
          /ai/i.test(String(parsed.programme ?? ''))
        if (good) extractOk++
      } catch {
        /* counts as a miss */
      }
    }

    const sorted = [...latencies].sort((a, b) => a - b)
    const p = (q: number) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] ?? 0
    const rate = rates[model]

    rows.push({
      model,
      latencyP50: p(0.5),
      latencyP95: p(0.95),
      costPer1kPrompts: Number(((cost / Math.max(1, scored)) * 1000).toFixed(2)),
      toolPass: passes,
      toolTasks: scored,
      extractOk,
      judgeMean: Number((judgeScores.reduce((a, b) => a + b, 0) / Math.max(1, judgeScores.length)).toFixed(2)),
      rateIn: rate?.in ?? 0,
      rateOut: rate?.out ?? 0,
    })
    console.log(`  tool tasks ${passes}/${scored}, extraction ${extractOk}/2, judge ${rows[rows.length - 1].judgeMean}/5`)
  }

  console.log('\n| model | p50 ms | p95 ms | $/1k turns | policy tasks | extraction | judge | $ in/out per M |')
  console.log('|---|---|---|---|---|---|---|---|')
  for (const r of rows) {
    console.log(
      `| ${r.model} | ${r.latencyP50} | ${r.latencyP95} | ${r.costPer1kPrompts} | ${r.toolPass}/${r.toolTasks} | ${r.extractOk}/2 | ${r.judgeMean}/5 | ${r.rateIn}/${r.rateOut} |`,
    )
  }

  const { writeFileSync, mkdirSync } = await import('node:fs')
  mkdirSync('evals/results', { recursive: true })
  writeFileSync('evals/results/benchmark.json', JSON.stringify({ generatedAt: new Date().toISOString(), judge, rows }, null, 2))
  console.log('\nwrote evals/results/benchmark.json')
  process.exit(0)
}

main()
