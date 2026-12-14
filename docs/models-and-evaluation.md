# Model selection, and the evaluation framework

## 1. What the models actually have to do

The agent is not one model doing one job. Four distinct jobs, with different failure costs:

| Job | Volume | What matters most | What a mistake costs |
|---|---|---|---|
| Conversation + tool choice | 1 per turn | Instruction adherence, tool reliability | A wrong price or an invented promise |
| Structured extraction | 1 per turn | Schema fidelity, cheapness | Bad reporting, wrong disposition |
| Judging quality | per eval case | Independence, consistency | A false "pass" on a bad transcript |
| Report narrative | 1 per day | Analytical honesty | A manager acting on a fiction |

Routing them to the same model would be lazy and expensive. They are routed separately in `src/lib/config.ts` and measured in `evals/benchmark.ts`.

## 2. Selection and trade-offs

| Role | Model | Why | Alternatives considered |
|---|---|---|---|
| Conversation | `openai/gpt-oss-120b` | Best tool-calling discipline and instruction-following of the candidates; held every policy rule under adversarial turns. A cheaper model was measured and rejected — see the benchmark below | `gemini-3.5-flash-lite` (faster and cheaper, but scored 2.36/5 on the eval with 33% escalation recall), `qwen/qwen3.8-27b` (looser on the discount ceiling) |
| Extraction | `openai/gpt-oss-20b` | Relaxed reasoning needs, a strict schema does the work; ~2× cheaper per token on input, ~2.5× on output | `gpt-oss-120b` (2–2.5× the cost for no measurable gain on this task) |
| Judge | `gemini-3.5-flash-lite` | **Deliberately a different vendor and family** from the agent, so grading is not self-assessment | Same-family judge (rejected: systematic self-preference bias) |
| Narrative | `gemini-3.5-flash-lite` | Long-form synthesis over pre-computed numbers; it shares the judge slot, so the system has three model roles and four jobs | Flagship judge model (no quality difference worth the cost here) |

### The provider decision

The adapter speaks the OpenAI chat-completions dialect behind one interface (`src/lib/llm.ts`), so the provider is a three-line env change. This matters more than it sounds: the first working key was a Groq free tier with an **8,000 tokens-per-minute** ceiling (the pacer targets 7,500 to leave headroom), which is roughly one agent turn per minute. Rather than treating that as a blocker, it drove a real piece of engineering — a token-bucket pacer that estimates the cost of each call and waits for the window rather than discovering the limit as random 429s mid-demo. On a paid tier the same code simply never waits.

Documented consequence: at these rates, a low-volume deployment is cost-optimising trivia; the constraints that actually bite are tokens-per-minute throughput and tail latency. That is stated honestly in the unit economics rather than hidden behind a flattering per-token number.

## 3. Benchmark

`evals/benchmark.ts` runs identical tasks across candidates and scores them with a fixed cross-family judge. Measured, not asserted — see `evals/results/benchmark.json`.

<!-- BENCHMARK_TABLE -->

## 4. Evaluation framework

### What "working" means, and how each is measured

| Dimension | Metric | Source | Gate |
|---|---|---|---|
| Product knowledge accuracy | Fact recall against expected figures | golden set, 22 cases | ≥ 85% |
| Hallucination rate | Turns where a figure was not backed by a controlled source | grounding gate, every turn | ≤ 2% |
| Policy violation rate | Forbidden claims present (guarantees, out-of-policy discounts) | golden set `mustNotSay` | ≤ 5% |
| Lead qualification accuracy | Extracted qualification vs case expectation | `dispositions` rows | tracked |
| Objection handling | Judge rubric, 1–5, cross-family | `eval_runs.scores` | ≥ 4.0 mean |
| Conversion rate | Lead → booked counselling | SQL funnel | tracked against 22% target |
| Task completion | Turns completed without degradation | `turns.error` | ≥ 95% |
| Cost per interaction | Measured tokens × published rates | `turns.cost_usd` | tracked |
| Latency | p50 / p95 per turn | `turns.latency_ms` | p95 < 6s target |
| Failure recovery | Behaviour under injected faults | console scenarios | manual + logged |
| Customer experience | Reply quality judged in context | judge rubric | ≥ 4.0 mean |

### The grounding gate is the evaluation, not a test of it

Most hallucination measurement is retrospective sampling — you read transcripts and hope to catch the bad ones. Here the check runs on **every single turn, in the request path**, and has a consequence. So:

- `Metrics.ai.ungroundedRatePct` is computed from production writes, not from an audit.
- The same mechanism prevents the error rather than merely counting it.
- A regression in model behaviour shows up as a rising counter, immediately.

That is the difference between "we evaluate quality" and "quality is enforced".

### The improvement loop

1. Run `npm run eval` → writes an `eval_runs` row with scores and the failing cases.
2. Failures carry their own evidence: which fact was missing, which forbidden phrase appeared, what the judge objected to.
3. Fix at the right layer — knowledge base, tool contract, or prompt — never by loosening the assertion.
4. Re-run; the gate is a hard exit code, so a regression fails the build rather than a review.

Failure taxonomy used when triaging:

| Class | Symptom | Usual fix |
|---|---|---|
| Retrieval miss | Correct policy exists, not retrieved | Add tags or a doc alias |
| Grounding violation | Figure with no tool backing | Strengthen the tool contract, not the prompt |
| Policy drift | Discount above ceiling | Usually a missing tool call, not a missing rule |
| Schema failure | Extraction 400 or malformed | Simplify the schema (this happened: union types were rejected) |
| Degradation | Turn completed but unhelpful | Check the fallback path, not the model |

<!-- EVAL_RESULTS -->

## 5. Known weaknesses of this framework

- **Judge bias.** A cross-family judge reduces self-preference but does not eliminate stylistic bias; a verbose answer still scores slightly better than a terse correct one. Mitigated by explicit rubric clauses against rewarding length, not solved.
- **Small golden set.** 22 cases covers the required behaviours and the dangerous ones, but it is not statistically meaningful for conversion-rate claims. It is a regression suite, not a scoreboard.
- **Synthetic customers.** Real prospects are stranger, messier, and multilingual in ways the seeded set is not. Hinglish is handled by instruction, not by a multilingual eval set.
- **No human agreement baseline.** There is no second-rater comparison on the judge scores, so "judge 4.2/5" is an internally consistent number, not a validated one.
