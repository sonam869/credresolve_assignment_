# AlgoBridge — an end-to-end AI sales agent

A deployed AI agent that sells cohort-based upskilling programmes: it qualifies leads,
pitches the right programme, handles objections under real commercial constraints,
books counselling sessions, follows up on its own, and generates a management report
every day without anyone asking.

Built for the FDE assignment (2026-27). The business is modelled on the Indian
bootcamp market; **all customer data in this deployment is synthetic and no real
person is ever contacted.**

## What it does

| Capability | Where |
|---|---|
| Receives a conversation, understands intent, asks contextual follow-ups | `src/lib/agent/engine.ts` |
| Retrieves accurate product and pricing information | `src/lib/rag.ts` over `kb_chunks` |
| Acts through tools: book, escalate, apply policy, set consent | `src/lib/agent/tools.ts` |
| Qualifies and scores leads, maintains context across sessions | `src/lib/agent/extract.ts` |
| Autonomously decides who to follow up, when, on which channel, and when to stop | `src/lib/agent/followup.ts` |
| Converts interactions into structured dispositions and funnel metrics | `src/lib/agent/report.ts` |
| Generates and delivers a daily management report | `src/lib/agent/report.ts` + cron |
| Refuses to state a number it cannot source | `src/lib/agent/grounding.ts` |

## Quick start

```bash
npm install
cp .env.example .env        # add LLM_API_KEY
npm run db:migrate          # creates the schema
npm run db:seed             # knowledge base + eval cases
npm run dev                 # http://localhost:3000
```

No database server required: with `DATABASE_URL` empty the app runs on an embedded
Postgres (PGlite) on disk. Set `DATABASE_URL` to a Neon/Supabase connection string
for a hosted deployment.

> **PGlite is single-process.** Stop the dev server before running `npm run db:seed`,
> `npm run eval`, or the cron scripts locally, or use a real Postgres.

### Surfaces

| Route | What it is |
|---|---|
| `/` | Customer-facing chat, with a verification ledger under each reply |
| `/ops` | Funnel, objections, product demand, AI performance and cost |
| `/ops/console` | The 7 required demo scenarios, failure-injection switches, follow-up engine |
| `/ops/leads/[id]` | Full lead trace: transcript, qualification, model calls, events |
| `/ops/reports` | Generated management reports |

### Commands

```bash
npm run db:migrate     # apply migrations
npm run db:seed        # load knowledge base and eval cases
npm run followups      # one pass of the autonomous follow-up engine (--dry to preview)
npm run report         # generate and deliver the daily management report
npm run eval           # 22-case evaluation suite with a regression gate (non-zero exit on fail)
npm run bench          # model benchmark across 3 candidates
npm run typecheck
```

## Design decisions worth defending

1. **The grounding gate.** Every rupee figure and percentage must trace to a tool
   result in the same turn, or the turn is repaired and then stripped. A prompt
   instruction is a request; this is a check with a consequence. It also makes
   hallucination rate a measured number rather than a claim.
2. **BM25 over embeddings.** Price and policy questions are exact-value lookups.
   Money-aware tokenisation gets `2.49 lakh` → `amt249000` so the common phrasing
   retrieves the right chunk. No embedding dependency on the hot path.
3. **Bookkeeping is not a conversation skill.** Dispositions and qualification come
   from a deterministic post-turn extraction step, not from the chat model
   remembering to call a tool. It failed that way exactly once, which is why.
4. **The model proposes, the server decides.** Stage changes, discount ceilings,
   consent and cancellation are all enforced server-side through typed tools and a
   transition table.
5. **Failures are switchable.** Every required failure mode can be injected from the
   console, because a demo that only works when nothing breaks is not a demo.

## Documentation

- [Business problem and solution](docs/business.md) — segments, funnel leaks, conversion definition, objections, commercial rules
- [Architecture](docs/architecture.md) — the turn loop, data model, failure behaviour, and what was deliberately left out
- [Models and evaluation](docs/models-and-evaluation.md) — selection and trade-offs, benchmark, metrics, improvement loop
- [Unit economics](docs/unit-economics.md) — measured cost per turn and per conversion, and where the money actually moves
- [Demo script](docs/demo-script.md) — the seven required scenarios in run order, with the honest answers to likely interruptions
- [Limitations](docs/limitations.md) — what is not production-ready, and what I would do next

## Stack

Next.js 15 (App Router) · TypeScript · Postgres + Drizzle (Neon or embedded PGlite) ·
OpenAI-compatible model API behind a swappable adapter · Tailwind.
Single deployable, two crons, one external dependency.
