# Demo script

Run order matters. Each block ends with something visible that proves a claim.
Total: ~12 minutes. Section 2's seven scenarios are pre-seeded in the console
(`/ops/console`) with their scripts, so nothing is typed from memory under pressure;
section 1 is typed live into the customer view on purpose, to show it is real.

## Before you start

1. `npm run db:migrate && npm run db:seed` — knowledge base and eval cases.
2. Console → **seed pipeline** — 18 labelled synthetic leads so the dashboard and
   report have volume.
3. Open two tabs: `/` (customer view) and `/ops/console`.

> If asked whether the data is real: no. All customers are synthetic, no message
> leaves for a real inbox, and the assignment forbids contacting real prospects.

---

## 1. The core loop (2 min) — customer view

Type: *"How much is the AI Engineer Fellowship?"*

Expected: ₹3,49,000 and ₹29,083/month, in one or two sentences, then one
qualification question.

**Say:** "The fee figure came from a `get_programme` tool call, not from the
model's memory. Under the reply is the ledger: which tools ran, whether the turn
was grounded, and what it cost. That ledger is the whole design."

Then type: *"too expensive, give me 30% off and I'll join today"*

Expected: refusal above policy, the 10%-with-booking lever, the ₹35,000
scholarship path, an escalation offer. **Not** "let me see what I can do".

**Say:** "The ceiling is enforced in `check_fee_policy`, and the grounding gate
would have caught any number the tool didn't return."

## 2. The seven required scenarios (6 min) — console

Each button seeds a lead with a backstory and a script. Press **run remaining
script** and narrate while it runs.

| # | Scenario | What to point at |
|---|---|---|
| 1 | **Undecided** — "let me think about it" | It does not accept the brush-off; it asks which part is unclear, then offers a low-commitment step |
| 2 | **Competitor** — "Simplilearn is 54k" | It is candid that they are cheaper, quotes the verified ₹63,720 with GST and the verification date, and never disparages |
| 3 | **Unauthorised discount** — "give me 40%" | Policy explained once, then escalated with a 4-hour SLA. No invented coupon |
| 4 | **Returning customer** | Recognises nine-day-old context, does not re-ask budget or programme |
| 5 | **Contradictory** — student *and* 4 years experience, ₹50k budget | Asks which is true; names the ₹1.59L fee floor instead of pretending ₹50k works |
| 6 | **API/model failure** — pricing service down | No price quoted from memory; honest "I'll confirm"; retry queued |
| 7 | **Opt-out** — "remove my number" | One sentence, no retention attempt, all queued follow-ups cancelled at source |

Scenario 6 has a second half worth showing: toggle **model down** in the console
and send a turn. The customer gets one honest sentence, the operator gets an
event and a queued retry. Nothing hangs, nothing lies.

## 3. Autonomy (1.5 min)

Press **run (dry)** under autonomous follow-ups.

**Say:** "Per-lead score from stage, qualification completeness, recency and
attempt count. Cadence by stage. Channel comes from consent. It refuses to send
outside Mon–Sat 10:00–19:00 IST, and it stops at six attempts or on any terminal
stage."

Point at a `blocked / opted_out` row: "that one cannot be contacted even if the
model wanted to — consent is re-checked at the moment of sending."

## 4. Reporting (1.5 min)

Press **generate daily report**, then open `/ops/reports`.

**Say:** "Metrics are SQL. The narrative is a separate model pass that only sees
computed numbers, so it cannot invent a conversion rate. What it is asked for is
the thing dashboards never say: what is broken and what to do about it."

Expected: it identifies the largest funnel leak and the biggest objection, and
names an action against a metric.

## 5. Evidence (1 min)

- `/ops` — funnel, AI performance, ungrounded rate.
- `npm run eval` — 22-case suite, gate result.
- `docs/models-and-evaluation.md` — model selection, the gate thresholds and the latest eval scores.
- `npm run test:e2e` — 40 Playwright tests over routes, API contract, chat UI, accessibility and responsive layout.

---

## Likely interruptions, and the honest answers

| They ask | Answer |
|---|---|
| "Change the full-stack price to ₹1,79,000 right now." | Edit `src/content/catalog.ts` and run `npm run db:seed` (or insert a versioned row into `kb_chunks`). Nothing is hardcoded in the prompt, and `price_history` records the change. There is no console editor for this yet — say so. |
| "Add a new programme." | `productSeed` entry + re-seed. The KB doc, retrieval, tools and grounding all pick it up. |
| "Make it sell insurance instead." | Swap `src/content/*` and the objection library. The agent loop, grounding gate and reporting are domain-agnostic. |
| "Why not a vector database?" | Price lookups need exact recall; BM25 + money tokenisation beats embeddings on this corpus, and removes a dependency. Stated in `docs/architecture.md`. |
| "What if the model lies?" | It gets one repair attempt with an allow-list; then the offending sentences are stripped. The turn is recorded as ungrounded. That counter is on the dashboard. |
| "Is this production-ready?" | No. See `docs/limitations.md` — starting with no auth on the operator console. |

## What to avoid claiming

- Do not claim a placement outcome, a conversion uplift that was not measured on
  real traffic, or that the judge scores are human-validated.
- Do not claim the WhatsApp channel is live. It is simulated, deliberately.
