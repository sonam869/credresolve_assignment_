# System architecture

![Architecture: one agent turn, the enforcement gates that check it in code, the model adapter with its primary and fallback, and the state layer.](architecture.svg)

## Shape of the system

```mermaid
flowchart TB
  subgraph Customer
    W[Web chat] 
    E[Email]
  end

  subgraph "Next.js app (single deployable)"
    R1[/api/chat/]
    R2[/api/cron/followups/]
    R3[/api/cron/report/]
    ENG[Agent engine<br/>tool loop + grounding gate]
    FU[Follow-up policy engine]
    REP[Reporting layer]
    UI[Operator console]
  end

  subgraph Data
    PG[(Postgres<br/>Neon or embedded PGlite)]
  end

  subgraph External
    LLM[OpenAI-compatible model API]
    RAG[BM25 + trigram index<br/>in-process, over kb_chunks]
  end

  W --> R1 --> ENG
  ENG --> RAG
  RAG --> PG
  ENG --> LLM
  ENG --> PG
  R2 --> FU --> PG
  FU --> LLM
  FU --> E
  R3 --> REP --> PG
  REP --> LLM
  UI --> R2
  UI --> R3
```

One deployable. No microservices, no queue. For a five-day build with a live demo, every additional moving part is a new way to fail on stage; the only external dependency is a model API, and that failure mode is handled explicitly.

## The turn, step by step

1. **Persist and load.** The user message is written first, so nothing is lost if the model call fails. Then the lead, the open conversation, the last 10 messages, and the last exchange of any *previous* conversation are loaded — that last part is what makes a returning customer feel recognised.
2. **Retrieve.** Top 2 knowledge-base chunks for the incoming message, injected into the prompt with their `docId`s.
3. **Reason and act.** The model gets 11 typed tools. It loops up to 4 rounds: call tool → observe result → decide. Every tool result is parsed for rupee figures and percentages, which are added to a per-turn allow-list.
4. **Ground.** Every figure in the drafted reply is checked against that allow-list. If any figure was never returned by a tool, one repair pass is attempted with the allow-list spelled out; if that still fails, offending sentences are stripped. The turn is recorded as `grounded=false, repaired=true`.
5. **Persist.** The reply, the tool calls, the cost, the latency and the grounding verdict are all written. The lead's stage is changed only through the transition table.
6. **Trace.** One `turns` row per turn: model, tokens, cost, latency, tools, grounding outcome, error.

## Why a grounding gate and not a better prompt

A prompt saying "never invent prices" is a request. It is not a guarantee, and it degrades exactly when the stakes rise — an unusual product question, a partial retrieval, a long conversation. The gate converts the instruction into a *check with a consequence*: the model cannot ship an unbacked number because something downstream inspects the number. It also produces the metric. Hallucination rate is not a claim in a slide; it is `ungrounded turns / total turns`, computed from rows written by the gate itself.

This is the single most important design decision in the build, because pricing errors are the failure mode a business actually cares about — a wrong fee costs a deal and a reputation, and a confident wrong fee costs both quietly.

## Retrieval: why BM25 rather than embeddings

Every high-stakes question in this domain is an **exact-value lookup**: a fee, an EMI, a refund window, a discount ceiling. Dense vectors are strong at "similar meaning" and weak at "the number ₹3,49,000". So retrieval is BM25 with field weighting (title and tags ×2) plus two additions that matter here:

- **Money-aware tokenisation.** `2.49 lakh`, `Rs 2,49,000`, `250k` all canonicalise to `amt249000`. Without this, the single most common phrasing a customer uses ("it's 2.5 lakh") would never retrieve the pricing chunk.
- **Trigram overlap**, which absorbs typos and product-name variants.

Scores below a threshold are surfaced to the model as `found: false` rather than as weak context it will over-read — that is what makes an unknown product ("Blockchain and Web3 Nanodegree") produce an honest "we don't offer that" plus an escalation instead of a fabrication.

The trade-off: no semantic generalisation. A customer asking about "career change help" will not match the `objection:undecided` chunk on meaning alone. Accepted, because the corpus is small and curated, and because a wrong number is worse than a missed paraphrase.

## Data model

16 tables. The four that carry the design:

| Table | Purpose |
|---|---|
| `leads` | Funnel stage, qualification, memory, consent, opt-out, next action |
| `turns` | Every model call: model, tokens, cost, latency, tools, grounding verdict (one row for the agent turn, one for the post-turn extraction) |
| `kb_chunks` | Versioned knowledge base with stable citation ids |
| `follow_ups` | Every outreach decision, its reason, status and blocked reason |

The `kb_chunks` versioning exists so that when the grader changes a product's price mid-demo, the change is an insert with a version and an `effective_from`, not an edit that silently rewrites history.

## Failure behaviour

Failures are a feature with switches, not an afterthought.

| Failure | Behaviour |
|---|---|
| Model API down | `LlmUnavailable` → one honest sentence to the customer, a retry follow-up queued in 15 minutes, an `llm_outage_degraded` event, turn recorded with its error. No stack trace, no silence. |
| Model slow | Timeout at 22s, retry with provider backoff hint, then fallback model. |
| Rate limited (TPM) | Token-bucket pacer waits for the window before sending rather than burning retries. |
| Pricing service down | `get_programme` returns a failure with an instruction: do not quote, confirm and escalate. The grounding gate makes quoting from memory impossible anyway. |
| Knowledge base down | Prompt tells the model the KB is unreachable and forbids policy answers from memory. |
| Email provider down | Follow-up stays `blocked` with a reason; the queue is visible in the console. |
| Tool throws | The error is returned to the model as data, with an instruction to degrade honestly. |
| Consent revoked mid-queue | Re-checked at send time, not just at plan time. |

The pattern: **the customer gets one honest sentence, the operator gets a record, nothing is silently lost.** Failure is loud in logs and quiet to the customer.

## What is deliberately not built

- **No queue or worker.** Cron + Postgres is sufficient at demo scale, and a queue that is misconfigured at 9am on demo day is worse than no queue.
- **No vector database.** See above.
- **No per-channel consent matrix beyond email / WhatsApp / phone.** A real deployment needs purpose-scoped consent with expiry; see `docs/limitations.md`.
- **No voice pipeline.** It would consume a day and add a failure surface that does not strengthen the story.
- **No auth on the operator console.** Out of scope for a demo, and stated as a limitation rather than half-built.
