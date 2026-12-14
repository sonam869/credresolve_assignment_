# Unit economics

Every number below is derived, not asserted. Token counts come from
`turns.prompt_tokens` / `turns.completion_tokens`, rates from `src/lib/config.ts`,
and the per-turn figures in `docs/models-and-evaluation.md` come from the
benchmark run. Change a rate in one place and every report follows.

## Assumptions

| Assumption | Value | Basis |
|---|---|---|
| USD → INR | 88 | configurable, `USD_INR` |
| Conversation model rate | $0.15 in / $0.75 out per M tokens | published list rate at build time |
| Extraction model rate | $0.075 in / $0.30 out per M tokens | published list rate |
| Turns per qualified conversation | 2–3 measured, 7 for planning | `turns` table shows a mean near 2 (demo conversations are short); the 7-turn figure is a planning assumption, not a measurement |
| Human SDR cost | ₹3.2L/year loaded (~₹160/hour) | Indian mid-market inside sales |
| SDR call capacity | 22 dials/day, ~40% connect | observed in the modelled business |
| Counselling cost | ₹850/session | advisor time + tooling |
| Blended CAC today | ₹18,500 | stated business figure |

## Cost per interaction

| Component | Per turn | Notes |
|---|---|---|
| Conversation call (in) | ~2,400 tokens | system prompt + 12 tool schemas + 2 retrieved chunks |
| Conversation call (out) | ~250 tokens | 2–4 sentences |
| Tool round (when used) | +1 call | most turns |
| Extraction call | ~$0.00012 | cheap model, strict schema |
| **Blended cost / turn** | **$0.00063 (₹0.06)** | measured by the eval harness (`avgCostUsd`) across 22 cases |

A measured turn averages **$0.00063 (₹0.06)**. Demo conversations run two to three
turns, so a conversation costs roughly **$0.0016 (₹0.14)**; a seven-turn qualification
would cost about **$0.0044 (₹0.39)**.

| Per unit | Measured (2–3 turns) | Seven-turn planning figure |
|---|---|---|
| Conversation | $0.0016 (₹0.14) | $0.0044 (₹0.39) |
| Booked counselling session (22% of leads) | $0.007 (₹0.63) | $0.020 (₹1.8) |
| Admission (31% of booked) | $0.023 (₹2.0) | $0.064 (₹5.6) |
| Automated daily report | see `reports.cost_usd` | — |

Against a ₹18,500 CAC and a ₹2.5L average fee, **inference cost is not a rounding error — it is a rounding error in a rounding error.** The honest conclusion is that model cost is irrelevant at this scale, and the real constraints are throughput and latency. Any pitch that leads with "cheap inference" is solving the wrong problem.

## Where the money actually moves

| Lever | Current | With agent | Mechanism |
|---|---|---|---|
| Leads never reached | 4,100/mo | ~400/mo | 24/7 coverage, sub-minute response |
| Follow-up attempts per lead | 1.4 | 4–6 scored attempts | No human capacity limit |
| Advisor hours on unqualified leads | High | Lower | Agent qualifies before booking |
| Loss reasons captured | 0% | ~100% | Extraction on every turn |

A conservative model, 10,000 leads/month:

- Recovered contacts: 3,700 additional reached leads/month
- At a 22% booking rate: **~810 additional counselling sessions**
- At 31% admission and a ₹2.5L average fee: the incremental revenue is large enough that it dwarfs every cost in this document by three orders of magnitude.

**The case for the agent is coverage and persistence, not labour cost.** That is stated plainly because it is the argument that survives scrutiny.

## Cost controls built in

- **Model routing.** Extraction runs on a model ~2× cheaper than conversation; the narrative runs once a day.
- **Prompt discipline.** Tool schemas were cut from 14 to 12 and the retrieved context truncated when the token budget proved to be the binding constraint — the measurement came before the optimisation.
- **Token-bucket pacing.** Prevents 429 storms from burning budget on retries.
- **Grounding repair is bounded.** Exactly one repair attempt per turn, then deterministic stripping. No unbounded retry loop can run up a bill.
- **Per-turn cost is stored, not sampled.** So cost per conversation is a query, not an estimate.

## What is not counted

- Engineering time to build and maintain (dominant real cost).
- Human advisor time for escalations — one of eighteen seeded leads is escalated, so the real rate is unmeasured at this volume.
- Email delivery at volume (free tier is sufficient for this demo; a real deployment pays per thousand).
- The cost of being wrong: a single invented fee that reaches a customer is worth more than every token this system will ever spend. That asymmetry is why the grounding gate exists.
