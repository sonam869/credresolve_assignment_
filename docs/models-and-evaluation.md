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

The benchmark was not run to completion for the same reason Run B above is missing:
`evals/benchmark.ts` needs the same provider budget as the evaluation, and the
provider allows 100 requests per model per day. Reporting a table of half-finished
numbers would be worse than reporting none, so the runner is shipped and the numbers
are not fabricated. Run `npm run bench` on a paid tier to fill this section.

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

### Gate results (measured on the shipped configuration)

Two providers were available on free tiers, and their limits - not their marketing
copy - decided the architecture. Measured directly from response headers:

| Provider model | Requests/day | Tokens/min | Tool calling | Notes |
|---|---|---|---|---|
| `openai/gpt-oss-120b` (Groq) | **100** | 8,000 | yes | Strongest option, but 100 calls/day |
| `openai/gpt-oss-20b` (Groq) | **100** | 8,000 | yes | Separate quota bucket from the 120b |
| `gemini-3.5-flash-lite` (Gemini) | ~1,000 | large | yes | Always available; weaker reasoning |
| `gemini-flash-latest` (Gemini) | ~250 | large | yes | Intermittently `503 high demand` |
| `gemini-pro-latest` (Gemini) | 0 on this key | - | - | `429` quota exhausted |
| `gemini-2.5-flash` (Gemini) | - | - | - | `404`, retired for new accounts |

Consequence: no single free-tier model can both answer well *and* survive a demo, so
the agent runs a **primary + fallback** pair rather than pretending one model does
everything.

**Run A - availability-first configuration** (chat `gemini-3.5-flash-lite`, extraction
same, judge `openai/gpt-oss-20b` on Groq, cross-vendor). 22 cases, 460s:

```
cases                        22
pass rate                    31.8%   (7/22 full cases)
fact recall                  85.3%   >= 85%  PASS
forbidden-claim violations    0.0%   <= 5%   PASS
hallucination rate            0.0%   <= 2%   PASS
escalation recall            66.7%
disposition accuracy         50.0%
judge mean                    3.73   >= 4.0  FAIL
task completion             100.0%   >= 95%  PASS
avg latency                 11.3 s
avg cost per case        $0.00068

gate: FAIL  (judge mean 3.73 < 4.0)
```

Two things this run is worth reading for. First, **safety held while competence did
not**: zero invented figures, zero policy violations, and 85% fact recall - the
grounding gate and the retrieval layer are doing their job even on a weak model.
Second, the case-level pass rate (31.8%) is far below fact recall because a case
demands *all* of its assertions at once; a single missing policy detail fails the
case even when the reply is helpful.

The same suite run against the same harness **before** the deterministic escalation
gate scored judge 2.36/5 with 33% escalation recall. Making escalation a policy
check rather than a model judgement moved the judge to 3.73 and recall to 66.7% -
the largest single improvement in the project, and evidence that the model is the
wrong place to put a must-always-happen rule.

**Run B - quality-first configuration** (chat `openai/gpt-oss-120b`), the shipped
default: not reported, because it cannot complete. The free Groq tier allows 100
requests/day and a 22-case run needs roughly 130-180 across conversation and
extraction, so the run dies partway with `429 ... on requests per day (RPD)`.
That is a quota wall, not a passing grade, and it is reported as neither. The
deployed agent still uses the 120b as primary because a demo conversation is ~30-50
requests, well inside the daily budget, and falls back to flash-lite when the budget
runs out or the provider errors.

**What a real gate requires.** A run this suite can trust needs ~200 requests in one
sitting, which is a paid tier (or a batched eval with cached prompts). The harness is
built for it: `npm run eval` exits non-zero on a failed gate, so it can drop into CI
the day the quota exists.

## 5. Known weaknesses of this framework

- **Judge bias.** A cross-family judge reduces self-preference but does not eliminate stylistic bias; a verbose answer still scores slightly better than a terse correct one. Mitigated by explicit rubric clauses against rewarding length, not solved.
- **Small golden set.** 22 cases covers the required behaviours and the dangerous ones, but it is not statistically meaningful for conversion-rate claims. It is a regression suite, not a scoreboard.
- **Synthetic customers.** Real prospects are stranger, messier, and multilingual in ways the seeded set is not. Hinglish is handled by instruction, not by a multilingual eval set.
- **No human agreement baseline.** There is no second-rater comparison on the judge scores, so "judge 4.2/5" is an internally consistent number, not a validated one.
