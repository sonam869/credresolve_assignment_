# Deploying AlgoBridge

Everything is built and tested locally. This document is the deployment runbook, including
the path that needs no CLI token.

## What is already done

- **Deployed**: <https://algobridge-sales-agent.vercel.app> (Vercel, production).
- Neon Postgres **migrated and seeded**: 7 products, 3 competitors, 35 knowledge-base
  chunks, 22 eval cases, 18 synthetic leads.
- `vercel.json` defines one daily cron (`/api/cron/daily`, 02:30 UTC) that runs the
  follow-up pass and then the daily report. See the plan note below for why it is one
  job rather than two.
- 40 Playwright tests green; evaluation harness runs against the same code.

## Environment variables (production)

Copy these into the Vercel project. Values marked **generate** must not be reused from
a laptop, and must never be committed.

| Variable | Value |
|---|---|
| `DATABASE_URL` | your Neon pooled URL, with `?sslmode=require` |
| `LLM_PROVIDER` | `groq` |
| `LLM_BASE_URL` | `https://api.groq.com/openai/v1` |
| `LLM_API_KEY` | Groq key |
| `MODEL_CHAT` | `openai/gpt-oss-120b` |
| `MODEL_EXTRACT` | `openai/gpt-oss-20b` |
| `MODEL_FALLBACK` | `gemini-3.5-flash-lite` |
| `JUDGE_PROVIDER` | `gemini` |
| `JUDGE_BASE_URL` | `https://generativelanguage.googleapis.com/v1beta/openai` |
| `JUDGE_API_KEY` | Gemini key |
| `MODEL_JUDGE` | `gemini-3.5-flash-lite` |
| `FALLBACK_PROVIDER` | `gemini` |
| `FALLBACK_BASE_URL` | `https://generativelanguage.googleapis.com/v1beta/openai` |
| `FALLBACK_API_KEY` | Gemini key |
| `TPM_LIMIT` | `5000` (raise this if you move to a paid Groq tier) |
| `CRON_SECRET` | **generate**: `openssl rand -hex 18` |
| `OPS_TOKEN` | **generate**: `openssl rand -hex 18` |
| `EMAIL_FROM` | `admissions@algobridge.example` |
| `RESEND_API_KEY` | optional; without it, email follow-ups stay in the simulated outbox |
| `NODE_OPTIONS` | `--dns-result-order=ipv4first` (Neon resolves IPv6-first; this avoids `ENOTFOUND`) |
| `USD_INR` | `88` |

`OPS_TOKEN` protects `/ops` and every privileged API. It fails **closed** in production:
if it is unset the operator surface returns 503 rather than going public.

## Path A — CLI with a token

```bash
export VERCEL_TOKEN=...           # vercel.com/account/tokens, ~24 chars
export DB_URL='postgresql://...'  # Neon pooled URL
bash .tmp/deploy.sh               # links, sets env vars, deploys production
```

The script writes the generated `OPS_TOKEN` / `CRON_SECRET` to `.tmp/deploy-secrets.txt`
(git-ignored) and prints nothing sensitive.

## Path B — no token, run it yourself

```bash
cd /c/Users/kunal/Projects/ai-sales-agent
npx vercel login
npx vercel link --yes --project algobridge-sales-agent
# paste the env vars from the table above into the dashboard, or:
#   npx vercel env add DATABASE_URL production   (repeat per variable)
npx vercel --prod
```

## Path C — GitHub import

```bash
git remote add origin git@github.com:<you>/ai-sales-agent.git
git push -u origin main
```

Then import the repo at vercel.com/new, paste the env table, deploy. This also satisfies
the assignment's "source code with meaningful commit history" deliverable in public.

## After deploying

```bash
BASE=https://<your-deployment>
curl -s -o /dev/null -w '%{http_code}\n' $BASE/                     # 200
curl -s -o /dev/null -w '%{http_code}\n' $BASE/ops                  # 401 (auth gate)
curl -s -o /dev/null -w '%{http_code}\n' -u "ops:$OPS_TOKEN" $BASE/ops   # 200
curl -s -X POST -H "Authorization: Bearer $CRON_SECRET" $BASE/api/cron/followups?dryRun=1
```

An unauthenticated `POST /api/demo` returning **401** is the proof the destructive
endpoint is protected.

## Vercel plan note (this deployment is Hobby)

This account is on **Hobby**, which rejects any cron that runs more than once a day:

```
Error: Hobby accounts are limited to daily cron jobs.
This expression (*/15 * * * *) would run more than once per day.
```

So the shipped `vercel.json` is a single daily job, `/api/cron/daily`, which runs the
follow-up pass and the report back to back. Two consequences, stated honestly:

1. **Follow-ups do not fire every 15 minutes on this plan.** The cadence logic is
   unchanged and correct; only the tick frequency is limited by the plan. To restore
   the intended cadence, `.github/workflows/followups.yml` calls
   `/api/cron/followups` every 15 minutes from GitHub Actions (set the repo secret
   `CRON_SECRET`, optional variable `APP_URL`). That endpoint is the same code the
   platform cron would call.
2. **Function time limit is 60s on Hobby.** The daily job is bounded for that reason.
   `getDb`/LLM calls also carry a wait budget (`LLM_WAIT_BUDGET_MS`, default 8s) so an
   exhausted provider quota fails fast instead of turning the request into a 504.

On **Pro**, delete `/api/cron/daily`, put both fine-grained schedules back in
`vercel.json` (`*/15 * * * *` and `30 2 * * *`), and drop the workflow.

## Provider quota note

The free Groq tier allows **100 requests per model per day**, which a demo exhausts
quickly and which cannot host a 22-case evaluation run. Primary/fallback model choice is
therefore a quota decision as much as a quality one; `docs/models-and-evaluation.md`
records the measurements and the resulting configuration.

## Rollback

`npx vercel rollback <deployment-url>` or promote a previous deployment in the dashboard.
The database is independent of the deployment; migrations are forward-only and additive.
