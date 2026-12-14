'use client'

import { useEffect, useState } from 'react'

type Scenario = {
  code: string
  name: string
  requirement: string
  watchFor: string[]
  script: string[]
  fault: Record<string, unknown> | null
}

type Turn = {
  role: 'user' | 'assistant'
  content: string
  meta?: { tools: string[]; grounded: boolean; repaired: boolean; degraded: boolean; ms: number; cost: number; stage: string }
}

type Run = { lead: string; action: string; channel?: string; reason: string; when?: string }

const SCENARIO_CODES = ['undecided', 'competitor', 'discount', 'returning', 'contradictory', 'outage', 'optout'] as const

const FAULTS: { key: string; label: string; detail: string }[] = [
  { key: 'llmDown', label: 'model down', detail: 'every model call throws LlmUnavailable' },
  { key: 'pricingDown', label: 'pricing service down', detail: 'get_programme and list_programmes fail' },
  { key: 'ragDown', label: 'knowledge base down', detail: 'retrieval fails, agent loses policy context' },
  { key: 'emailDown', label: 'email provider down', detail: 'follow-up sends fail and stay queued' },
]

export default function OpsConsole({ catalogue }: { catalogue: Scenario[] }) {
  const [faults, setFaults] = useState<Record<string, unknown>>({})
  const [scenario, setScenario] = useState<{ code: string; name: string; requirement: string; watchFor: string[]; script: string[] } | null>(null)
  const [leadId, setLeadId] = useState<string | null>(null)
  const [conversationId, setConversationId] = useState<string | null>(null)
  const [turns, setTurns] = useState<Turn[]>([])
  const [step, setStep] = useState(0)
  const [busy, setBusy] = useState(false)
  const [log, setLog] = useState<string[]>([])
  const [run, setRun] = useState<Run[] | null>(null)
  const [report, setReport] = useState<{ narrative: string; actions: string[] } | null>(null)

  useEffect(() => {
    fetch('/api/faults').then((r) => r.json()).then(setFaults).catch(() => {})
  }, [])

  function note(line: string) {
    setLog((l) => [`${new Date().toLocaleTimeString('en-IN')}  ${line}`, ...l].slice(0, 14))
  }

  async function toggleFault(key: string) {
    const next = { ...faults, [key]: !faults[key] }
    setFaults(next)
    await fetch('/api/faults', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ [key]: !faults[key] }),
    })
    note(`${key} ${faults[key] ? 'off' : 'on'}`)
  }

  async function seed(code: string) {
    setBusy(true)
    setTurns([])
    setStep(0)
    setScenario(null)
    try {
      // Clear any fault left over from a previous scenario so runs are comparable.
      await fetch('/api/faults', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })
      for (const f of FAULTS) if (faults[f.key]) await fetch('/api/faults', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ [f.key]: false }) })
      setFaults({})
      const res = await fetch('/api/demo', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'scenario', code }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      setScenario(data.scenario)
      setLeadId(data.leadId)
      setConversationId(data.conversationId)
      if (data.scenario.fault) {
        await fetch('/api/faults', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data.scenario.fault) })
        setFaults(data.scenario.fault)
        note(`fault injected: ${Object.keys(data.scenario.fault).join(', ')}`)
      }
      note(`seeded scenario ${code}`)
    } catch (err) {
      note(`seed failed: ${err instanceof Error ? err.message : 'unknown'}`)
    } finally {
      setBusy(false)
    }
  }

  async function send(text: string) {
    if (!leadId || !conversationId) return
    setTurns((t) => [...t, { role: 'user', content: text }])
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ leadId, conversationId, message: text }),
    })
    const data = await res.json()
    if (!res.ok) {
      setTurns((t) => [...t, { role: 'assistant', content: `[error] ${data.message ?? data.error}` }])
      note(`chat error: ${data.error}`)
      return
    }
    setTurns((t) => [
      ...t,
      {
        role: 'assistant',
        content: data.reply,
        meta: {
          tools: data.toolCalls ?? [],
          grounded: data.grounded,
          repaired: data.repaired,
          degraded: data.degraded,
          ms: data.latencyMs,
          cost: data.costUsd,
          stage: data.stage,
        },
      },
    ])
    note(`${data.grounded ? 'grounded' : 'UNGROUNDED'} · ${data.stage} · ${data.latencyMs}ms · tools ${(data.toolCalls ?? []).join(',') || 'none'}`)
  }

  async function nextTurn() {
    if (!scenario || step >= scenario.script.length || busy) return
    const text = scenario.script[step]
    setBusy(true)
    try {
      await send(text)
      setStep((s) => s + 1)
    } finally {
      setBusy(false)
    }
  }

  async function runAll() {
    if (!scenario || busy) return
    setBusy(true)
    try {
      for (let i = step; i < scenario.script.length; i++) {
        await send(scenario.script[i])
        setStep(i + 1)
        await new Promise((r) => setTimeout(r, 1200))
      }
    } finally {
      setBusy(false)
    }
  }

  async function runEngine(dryRun: boolean) {
    setBusy(true)
    try {
      const res = await fetch(`/api/cron/followups${dryRun ? '?dryRun=1' : ''}`, { method: 'POST' })
      const data = await res.json()
      setRun(data.items ?? [])
      note(`follow-up engine: ${data.sent ?? 0} sent, ${data.scheduled ?? 0} scheduled, ${data.blocked ?? 0} blocked, ${data.stopped ?? 0} stopped`)
    } catch (err) {
      note(`engine failed: ${err instanceof Error ? err.message : 'unknown'}`)
    } finally {
      setBusy(false)
    }
  }

  async function generateReport() {
    setBusy(true)
    try {
      const res = await fetch('/api/cron/report', { method: 'POST' })
      const data = await res.json()
      setReport({ narrative: data.narrative ?? '', actions: data.actions ?? [] })
      note(`report generated for ${data.reportDate}`)
    } catch (err) {
      note(`report failed: ${err instanceof Error ? err.message : 'unknown'}`)
    } finally {
      setBusy(false)
    }
  }

  async function maintenance(action: 'history' | 'reset') {
    setBusy(true)
    try {
      await fetch('/api/demo', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action }),
      })
      note(action === 'history' ? 'historical pipeline seeded' : 'transactional data cleared')
      if (action === 'reset') {
        setTurns([])
        setScenario(null)
        setLeadId(null)
        setConversationId(null)
        setReport(null)
        setRun(null)
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="grid gap-[var(--space-m)] lg:grid-cols-[1fr_340px]">
      <div>
        <h1 className="text-[var(--step-3)]">Demo console</h1>
        <p className="mt-[2px] max-w-[64ch] text-[var(--step--1)] text-[var(--ink-2)]">
          Seed a scenario, run the scripted turns, break something, and watch the agent hold its rules. Every decision
          below is a real run against the live agent.
        </p>

        <div className="mt-[var(--space-m)] grid grid-cols-2 gap-[var(--space-2xs)] md:grid-cols-4">
          {SCENARIO_CODES.map((code) => {
            const s = catalogue.find((c) => c.code === code)
            return (
              <button
                key={code}
                className="panel px-[var(--space-2xs)] py-[var(--space-2xs)] text-left transition-colors hover:border-[color-mix(in_srgb,var(--accent)_45%,transparent)]"
                onClick={() => seed(code)}
                disabled={busy}
                type="button"
              >
                <span className="num text-[0.6875rem] text-[var(--ink-3)]">{code}</span>
                <span className="mt-[2px] block text-[var(--step--1)] leading-[1.3]">{s?.name ?? code}</span>
              </button>
            )
          })}
        </div>

        {scenario && (
          <div className="panel mt-[var(--space-m)] px-[var(--space-s)] py-[var(--space-xs)]">
            <div className="flex flex-wrap items-baseline justify-between gap-[var(--space-2xs)]">
              <h2 className="text-[var(--step-1)]">{scenario.name}</h2>
              <span className="tag">
                turn {Math.min(step, scenario.script.length)}/{scenario.script.length}
              </span>
            </div>
            <p className="mt-[2px] text-[var(--step--1)] text-[var(--ink-2)]">{scenario.requirement}</p>

            <div className="mt-[var(--space-2xs)]">
              <p className="eyebrow">watch for</p>
              <ul className="mt-[2px] space-y-[2px] text-[var(--step--1)] text-[var(--ink-2)]">
                {scenario.watchFor.map((w) => (
                  <li key={w} className="flex gap-[var(--space-2xs)]">
                    <span aria-hidden style={{ color: 'var(--accent)' }}>
                      ·
                    </span>
                    <span>{w}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="mt-[var(--space-xs)] flex flex-wrap gap-[var(--space-2xs)]">
              <button className="btn" data-variant="accent" onClick={nextTurn} disabled={busy || step >= scenario.script.length} type="button">
                send turn {step + 1}
              </button>
              <button className="btn" onClick={runAll} disabled={busy || step >= scenario.script.length} type="button">
                run remaining script
              </button>
              {leadId && (
                <a className="btn" href={`/ops/leads/${leadId}`} target="_blank" rel="noreferrer">
                  open lead trace
                </a>
              )}
            </div>

            <div className="mt-[var(--space-xs)] space-y-[var(--space-2xs)]">
              {turns.length === 0 && (
                <p className="text-[var(--step--1)] text-[var(--ink-3)]">
                  Next line to type: &ldquo;{scenario.script[0]}&rdquo;
                </p>
              )}
              {turns.map((t, i) =>
                t.role === 'user' ? (
                  <div key={i} className="flex justify-end">
                    <div
                      className="max-w-[80%] px-[var(--space-2xs)] py-[2px] text-[var(--step--1)]"
                      style={{ background: 'var(--surface-2)', border: 'var(--border)', borderRadius: 'var(--radius)' }}
                    >
                      {t.content}
                    </div>
                  </div>
                ) : (
                  <div key={i} className="max-w-[92%]">
                    <div
                      className="whitespace-pre-wrap px-[var(--space-2xs)] py-[2px] text-[var(--step--1)]"
                      style={{ background: 'var(--surface-2)', border: 'var(--border)', borderRadius: 'var(--radius)' }}
                    >
                      {t.content}
                    </div>
                    {t.meta && (
                      <div className="ledger mt-[2px]" style={{ borderColor: 'var(--line)' }}>
                        <div className="ledger-row" data-ok={t.meta.grounded}>
                          <span>{t.meta.grounded ? '✓ grounded' : '✕ ungrounded'}</span>
                          <span>{t.meta.repaired ? 'corrected' : 'first pass'}</span>
                        </div>
                        <div className="ledger-row">
                          <span>{t.meta.tools.join(' → ') || 'no tools'}</span>
                          <span>
                            {t.meta.ms}ms · ${t.meta.cost.toFixed(5)}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                ),
              )}
            </div>
          </div>
        )}

        {run && (
          <div className="panel mt-[var(--space-m)] overflow-x-auto">
            <div className="flex items-baseline justify-between px-[var(--space-s)] pt-[var(--space-2xs)]">
              <p className="eyebrow">follow-up engine decisions</p>
              <span className="tag">{run.length} leads</span>
            </div>
            <table className="data">
              <thead>
                <tr>
                  <th>lead</th>
                  <th>decision</th>
                  <th>channel</th>
                  <th>why</th>
                  <th>when</th>
                </tr>
              </thead>
              <tbody>
                {run.slice(0, 24).map((r, i) => (
                  <tr key={i}>
                    <td>{r.lead}</td>
                    <td>
                      <span
                        className="tag"
                        data-tone={r.action.startsWith('sent') || r.action.startsWith('send') ? 'accent' : r.action === 'blocked' ? 'danger' : r.action === 'stop' ? 'warn' : undefined}
                      >
                        {r.action}
                      </span>
                    </td>
                    <td>{r.channel ?? '—'}</td>
                    <td className="truncate">{r.reason}</td>
                    <td className="num">
                      {r.when ? new Date(r.when).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {report && (
          <div className="panel mt-[var(--space-m)] px-[var(--space-s)] py-[var(--space-xs)]">
            <p className="eyebrow">generated management report</p>
            <p className="mt-[var(--space-2xs)] whitespace-pre-wrap text-[var(--step--1)] leading-[1.55] text-[var(--ink-2)]">
              {report.narrative}
            </p>
            <ol className="mt-[var(--space-2xs)] space-y-[2px] text-[var(--step--1)]">
              {report.actions.map((a, i) => (
                <li key={i} className="flex gap-[var(--space-2xs)]">
                  <span className="num text-[var(--ink-3)]">{i + 1}.</span>
                  <span>{a}</span>
                </li>
              ))}
            </ol>
          </div>
        )}
      </div>

      <aside className="space-y-[var(--space-m)]">
        <div>
          <p className="eyebrow">failure injection</p>
          <div className="panel mt-[var(--space-2xs)] divide-y" style={{ borderColor: 'var(--line)' }}>
            {FAULTS.map((f) => (
              <button
                key={f.key}
                onClick={() => toggleFault(f.key)}
                className="flex w-full items-start justify-between gap-[var(--space-2xs)] px-[var(--space-xs)] py-[var(--space-2xs)] text-left"
                type="button"
                aria-pressed={Boolean(faults[f.key])}
              >
                <span>
                  <span className="block text-[var(--step--1)]">{f.label}</span>
                  <span className="block text-[0.6875rem] text-[var(--ink-3)]">{f.detail}</span>
                </span>
                <span className="tag" data-tone={faults[f.key] ? 'danger' : undefined}>
                  {faults[f.key] ? 'on' : 'off'}
                </span>
              </button>
            ))}
          </div>
        </div>

        <div>
          <p className="eyebrow">autonomous follow-ups</p>
          <div className="mt-[var(--space-2xs)] flex flex-wrap gap-[var(--space-2xs)]">
            <button className="btn" onClick={() => runEngine(true)} disabled={busy} type="button">
              run (dry)
            </button>
            <button className="btn" onClick={() => runEngine(false)} disabled={busy} type="button">
              run + send
            </button>
          </div>
          <p className="mt-[var(--space-2xs)] text-[0.6875rem] text-[var(--ink-3)]">
            Dry run shows the decision without sending. Sends re-check consent at the moment of dispatch.
          </p>
        </div>

        <div>
          <p className="eyebrow">reporting</p>
          <button className="btn mt-[var(--space-2xs)] w-full" onClick={generateReport} disabled={busy} type="button">
            generate daily report
          </button>
        </div>

        <div>
          <p className="eyebrow">data</p>
          <div className="mt-[var(--space-2xs)] flex flex-wrap gap-[var(--space-2xs)]">
            <button className="btn" onClick={() => maintenance('history')} disabled={busy} type="button">
              seed pipeline
            </button>
            <button className="btn" onClick={() => maintenance('reset')} disabled={busy} type="button">
              clear transactional
            </button>
          </div>
          <p className="mt-[var(--space-2xs)] text-[0.6875rem] text-[var(--ink-3)]">
            Seeding pipeline creates labelled synthetic leads only. The knowledge base and eval cases are untouched.
          </p>
        </div>

        <div>
          <p className="eyebrow">activity</p>
          <div className="panel mt-[var(--space-2xs)] max-h-[280px] overflow-y-auto px-[var(--space-2xs)] py-[var(--space-2xs)]">
            {log.length === 0 ? (
              <p className="text-[0.6875rem] text-[var(--ink-3)]">No activity yet.</p>
            ) : (
              <ul className="space-y-[2px] font-mono text-[0.6875rem] leading-[1.5] text-[var(--ink-2)]">
                {log.map((l, i) => (
                  <li key={i}>{l}</li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </aside>
    </div>
  )
}
