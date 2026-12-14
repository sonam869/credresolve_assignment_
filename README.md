# AlgoBridge — an end-to-end AI sales agent

A deployed AI agent that sells cohort-based upskilling programmes: it qualifies leads,
pitches the right programme, handles objections under real commercial constraints,
books counselling sessions, follows up on its own, and generates a management report
every day without anyone asking.

Live: **https://algobridge-sales-agent.vercel.app** · operator console at `/ops`
(HTTP Basic, password = `OPS_TOKEN`).

Built for the FDE assignment (2026-27). The business is modelled on the Indian
bootcamp market; **all customer data in this deployment is synthetic and no real
person is ever contacted.**

## Architecture

![AlgoBridge architecture: customer chat and operator console enter the Next.js server, one agent turn runs retrieval, a dynamic prompt, a tool loop and deterministic bookkeeping, three enforcement gates check the reply in code, and a model adapter prefers Groq with Gemini as fallback. State lives in Postgres via Neon or embedded PGlite.](docs/architecture.svg)

Read left to right: a message enters through the Next.js surface, one agent turn
retrieves from the knowledge base, assembles a dynamic prompt, runs a bounded tool
loop and then records what happened **outside** the model's control. Before the reply
leaves, three gates check it in code — grounding, policy, escalation — because a rule
that must never be broken cannot live in a prompt. The model adapter sits last so
pacing, retries, fallback and cost accounting are uniform for every call.

The source of truth for this diagram is `src/lib/agent/*`, `src/lib/llm.ts` and
`src/db/schema.ts`; `docs/architecture.md` explains the reasoning behind each block.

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

The operator surface (`/ops` and the privileged APIs) is behind `OPS_TOKEN` using HTTP
Basic auth: any username, password = token. Unset in production it returns **503**
rather than going public; unset in development it is open so tests can run.

> **PGlite is single-process, one process per directory.** Stop the dev server before
> running `npm run db:seed`, `npm run eval`, or the cron scripts locally, or use a real
> Postgres.
>
> To run the UI and a long job at the same time, give them separate databases. The
> `:ui` scripts do this for you, and use `cross-env` because a Windows `cmd` shell
> silently ignores a `VAR=value command` prefix — which is exactly how a stray dev
> server once opened the database an eval was using:
>
> ```bash
> npm run seed:ui     # seed the UI database
> npm run dev:ui      # http://localhost:3100 against .pglite-ui
> npm run report:ui   # generate its daily report
> ```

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
npm run test:e2e       # Playwright suite: routes, API contract, chat UI, a11y, responsive
npm run typecheck
```

## Design decisions worth defending

1. **The grounding gate.** Every rupee figure and percentage the agent states must
   come from a source we control — a tool result, a retrieved knowledge-base chunk,
   or an earlier claim of its own. Customer-typed numbers are deliberately *excluded*,
   so "my friend got 35% off" can never authorise the agent to offer 35%. Anything
   unsourced is repaired once, then stripped. A prompt instruction is a request; this
   is a check with a consequence, and it makes hallucination rate a measured number.
2. **A separate policy gate.** No source authorises a discount above the ceiling, a
   placement guarantee or a salary figure, so those are checked lexically on every
   turn (`src/lib/agent/policy.ts`) rather than left to the model's discretion.
3. **BM25 over embeddings.** Price and policy questions are exact-value lookups.
   Money-aware tokenisation gets `2.49 lakh` → `amt249000` so the common phrasing
   retrieves the right chunk. No embedding dependency on the hot path.
4. **Bookkeeping is not a conversation skill.** Dispositions and qualification come
   from a deterministic post-turn extraction step, not from the chat model
   remembering to call a tool. It failed that way exactly once, which is why.
5. **The model proposes, the server decides.** Stage changes, discount ceilings,
   consent and cancellation are all enforced server-side through typed tools and a
   transition table.
6. **Failures are switchable.** Every required failure mode can be injected from the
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
Single deployable, two crons, two external dependencies (a model API and, optionally, an email
provider).
