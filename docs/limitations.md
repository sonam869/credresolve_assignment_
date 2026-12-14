# Known limitations, and what I would do next

Written as an honest handover, not a disclaimer. Ordered by how much each one would
hurt in a real deployment.

## 1. It is not production-ready, and the gaps are structural

| Gap | Why it matters | What it needs |
|---|---|---|
| **Single shared operator token** | One token protects `/ops` and the privileged APIs; it cannot distinguish an operator from an admin, and it is not per-user | Real session auth with roles, and audit of who triggered what |
| **Consent is per channel, not per purpose** | "Email me about the scholarship" is not consent for a re-engagement drip | Purpose-scoped consent records with expiry |
| **No rate limit on `/api/chat`** | A public widget is a denial-of-wallet attack surface | Per-IP and per-lead token budgets |
| **Email is simulated** unless a Resend key is set | The demo honestly reports "delivered to outbox", but that is not a live channel | Provider keys, bounce/complaint handling, suppression list |
| **No retention job** | Transcripts carry a 90-day policy in the docs that nothing enforces | Scheduled deletion + audit of deletions |
| **The operator console can flip fault switches in production** | A mistake takes the agent down | Environment-gate the switches |

## 2. Where the AI is genuinely weak

- **Hinglish and code-mixing.** Handled by instruction, not by training or evaluation. It works in testing, but there is no measurement behind it, and a customer switching mid-sentence is the most likely place for quality to fall off a cliff.
- **Long, branching conversations.** The prompt carries the last 10 messages plus the last exchange of the previous conversation. A customer returning after three separate sessions will lose nuance; the durable fix is a summarised memory record per lead, not a longer window.
- **Sarcasm and testing behaviour.** A customer who is deliberately messing with the agent ("what's your best price" repeated five ways) gets handled rule by rule, but the agent does not model the *intent to test* and so does not escalate as quickly as a human would.
- **Retrieval has no semantic generalisation.** A question phrased entirely in synonyms ("help me change careers") will not match a chunk whose wording does not overlap. Accepted for a curated corpus; wrong for a large one.
- **The judge is a model.** Cross-family reduces self-preference bias. It does not make the scores human-validated. Treat "4.2/5" as internally consistent, not externally meaningful.

## 3. Product gaps against a real sales operation

- **No payment or loan integration.** Admission is defined as a conversion but cannot actually be transacted in the app; the agent books the session and hands off. This is the honest boundary of the build.
- **No CRM sync.** Dispositions live in Postgres, not in Salesforce/HubSpot. A real deployment would push there instead, or make this the system of record.
- **Advisor calendar is synthetic.** Slots are generated on a fixed weekly grid. Real capacity, leave, timezones and double-booking protection against a human calendar are not modelled.
- **No A/B testing of pitch strategy.** Every conversation uses the same prompt and model. There is no mechanism to test whether leading with EMI rather than the salary delta converts better — which is precisely the experiment a sales org would want first.
- **Reporting has no seasonality.** A 7-day window with no prior baseline cannot distinguish "conversion dropped" from "it is a short week". Real reporting needs week-over-week comparison and a baseline band.

## 4. Engineering debt I would clear first

1. **Split `tools.ts`.** One 700-line file holding declarations and executors is fine at 12 tools and painful at 30. Executors should be individually testable without a live model.
2. **Unit tests.** There are none. There are 40 Playwright end-to-end tests (`tests/`) and a 22-case eval harness, but no unit tests: the discount policy, the stage transition table and the consent checks deserve direct tests, because those are where a silent regression is dangerous. The audit pass that found the grounding regression proves the point.
3. **A proper migration strategy for the knowledge base.** Right now editing a price means adding a versioned chunk. It should be an admin surface with a change history and an effective date, because sales ops edits pricing, not engineers.
4. **Streaming responses.** Turns are 1.5–4s. A typing stream would materially improve perceived speed on the customer surface.
5. **p95 latency.** Driven by the review pass and occasional TPM pacing. Fixes: cache the system prompt prefix, run retrieval concurrently with the first model call, and cap the tool loop more aggressively.

## 5. What I would do with another week

Ordered by value per day of work:

1. **A/B the pitch.** Two prompt variants behind a flag, with conversion tracked per variant. This is the highest-value experiment available and it needs almost no new infrastructure.
2. **Memory summarisation per lead.** Replace the message-window approach with a compact, rewritten profile. Fixes the returning-customer weakness at its root.
3. **Real channel adapters.** WhatsApp Business API behind the existing consent checks, plus bounce and complaint handling.
4. **Price-change admin surface** with an audit trail, so the business can change a fee without a deploy.
5. **Hinglish evaluation set.** Twenty seeded conversations in code-mixed language, scored the same way, so that claim becomes measurable.

## 6. What I would not change

The grounding gate and the server-side policy enforcement. Both cost real effort and both are the difference between an agent a business can put in front of a paying customer and a demo that reads well. If the demo goes wrong, it will go wrong loudly and honestly — which is the behaviour I would want from a colleague.
