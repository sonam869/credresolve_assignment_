# Business problem and solution

## 1. The business

**AlgoBridge** is an outcome-based upskilling platform for Indian software and data professionals — cohort programmes taught by working practitioners, with career services and no-cost EMI. It is a model of the real Indian bootcamp market: five core programmes between ₹1.59L and ₹3.49L plus two add-ons (₹29,000 and ₹45,000), sold to people making a career decision worth a year of their life.

This is a *considered* purchase, not a transactional one. The buyer is anxious about two things: whether the fee is worth it, and whether they will actually finish. Everything in the sales conversation follows from that.

### Target segments

| Segment | Share | Who | Real driver | Main objection |
|---|---|---|---|---|
| Working professional seeking a switch | 62% | 1–6 yrs experience, service company or non-tech | CTC jump and escaping a skills plateau | Fee relative to the uncertainty of the switch |
| Final-year student / fresher | 24% | Tier-2/3 college, no internship | Placement outcomes; a project that differentiates | "Can a paid course actually get me placed?" |
| Career-gap returner | 14% | 6+ months out of work | Rebuild recency and confidence | "Will employers discount the gap anyway?" |

## 2. The existing funnel and where it leaks

Capture (site form) → first touch (SDR call, 10:00–19:00 IST) → discovery → counselling session → offer and fee discussion → admission → onboarding.

Four leaks, in order of money lost:

| Stage | Problem | Cost |
|---|---|---|
| First touch | 41% of new leads are never reached. No cover outside 10:00–19:00 IST, none at weekends. | ~4,100 of 10,000 monthly leads go cold on day zero |
| Offer | 38% of reached leads go dark immediately after the fee is quoted. Average follow-up attempts: 1.4. | The single largest leak |
| Admission | No record of *why* a lead was lost — discount, timing, competitor, budget. | Pricing and curriculum decisions made without loss data |
| Counselling | 11 advisors cap counselling at ~900 sessions/month | Hard ceiling on conversion regardless of lead flow |

## 3. What counts as a conversion

**Primary — Admission confirmed:** a ₹10,000 token fee paid, or an NBFC loan sanctioned with the first EMI debited, against a named cohort. This is what finance books.

**Leading indicators:**
- Counselling session booked (weight 0.55) — target 22% of leads
- Scholarship test scheduled (weight 0.35)

Current targets: 22% lead → counselling, 31% counselling → admission, blended CAC ₹18,500.

## 4. Where AI creates measurable value

Not "chatbot on the website". Three specific leaks the agent attacks:

1. **Coverage (first touch).** An agent answers in seconds, 24/7, in English or Hinglish. The 41% never-reached problem is largely a staffing-hours problem.
2. **Persistence (offer stage).** 1.4 follow-up attempts is a capacity limit, not a strategy. The agent runs a scored cadence per lead, forever, for near-zero marginal cost.
3. **Loss data (admission).** Every interaction produces a structured disposition: intent, objections, programmes discussed, reason for non-conversion. The business currently has none of this.

What it deliberately does **not** do: replace the advisor. Counselling stays human. The agent's job is to arrive at that session with a qualified, informed, booked lead — and to never say something the business would not stand behind.

## 5. The objection library

Objections were researched as *real concerns*, not as phrases to rebut. The agent gets handling strategy; it does not recite scripts.

| Code | Stated as | What is actually going on | The trap to avoid |
|---|---|---|---|
| `price` | "too expensive" | Paying a lot for an uncertain outcome | Discounting immediately |
| `discount` | "my friend got 35%" | Testing whether the price is negotiable | Inventing authority you do not have |
| `competitor` | "Simplilearn is 54k" | Wants a defensible distinction, not a put-down | Disparagement or a made-up competitor price |
| `undecided` | "let me think" | An unspoken specific doubt | Accepting the brush-off |
| `timing` | "work is hectic" | Genuine bandwidth fear, or a polite exit | Pretending the load is light |
| `partner` | "need to ask my wife" | The household has not heard the case | "It's your call" |
| `placement` | "is placement guaranteed?" | Probing whether the promise is real | Promising a job or a package |
| `fit` | "I'm from mechanical" | Fear of being the slowest in the room | "Anyone can do it" |
| `ai-displacement` | "AI writes code now" | A real market anxiety | Dismissing it as hype |

## 6. Commercial rules the agent must obey

These are enforced in code, not in prompt text — see `src/lib/agent/tools.ts`.

- **Discount:** 5% on the agent's own authority; up to 10% only against a same-day counselling booking. Above 10% is escalated with a 4-business-hour SLA. No invented coupons, no fictional manager approvals.
- **Scholarship:** up to ₹35,000 off, earned by a test score. The agent may schedule the test; it may never promise the amount before the score exists.
- **Career services:** real, and explicitly *not* a placement guarantee. No package figures, ever.
- **Consent:** per channel, defaulting to email. An opt-out is immediate, permanent, cross-channel, and cancels queued outreach at source.
- **Contact window:** Mon–Sat, 10:00–19:00 IST only.

## 7. Why this business, for this assignment

It exercises every required behaviour without contrivance: a genuine undecided buyer, a competitor set with public pricing, real discount pressure, a returning lead with history, contradictory self-description, and a hard opt-out obligation. Nothing had to be invented to make the demo work — which is the point of choosing a domain whose objections are real.
