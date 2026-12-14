'use client'

import { useEffect, useRef, useState } from 'react'

type Turn = {
  role: 'user' | 'assistant'
  content: string
  meta?: {
    toolCalls: string[]
    grounded: boolean
    repaired: boolean
    degraded: boolean
    latencyMs: number
    costUsd: number
    stage: string
    model: string
  }
}

const OPENERS = [
  'Hi, I want to move into AI. What do you offer?',
  'How much is the Data Science and GenAI programme?',
  'My budget is 50,000. Can I do the AI fellowship?',
  'Simplilearn is cheaper. Why should I pick you?',
]

function rupees(n: number) {
  return '₹' + Math.round(n).toLocaleString('en-IN')
}

export default function Chat() {
  const [turns, setTurns] = useState<Turn[]>([])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [leadId, setLeadId] = useState<string | null>(null)
  const [conversationId, setConversationId] = useState<string | null>(null)
  const [stage, setStage] = useState('new')
  const [error, setError] = useState<string | null>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const [showLedger, setShowLedger] = useState(true)
  // Last message that did not get an answer, kept so the customer can retry it
  // instead of retyping their question.
  const [failed, setFailed] = useState<string | null>(null)

  useEffect(() => {
    setLeadId(localStorage.getItem('ab_lead'))
    setConversationId(localStorage.getItem('ab_conv'))
  }, [])

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' })
  }, [turns, busy])

  async function send(text: string) {
    const message = text.trim()
    if (!message || busy) return
    setError(null)
    setInput('')
    setTurns((t) => [...t, { role: 'user', content: message }])
    setBusy(true)
    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ leadId, conversationId, message }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.message ?? data.error ?? 'Request failed')
      setFailed(null)
      localStorage.setItem('ab_lead', data.leadId)
      localStorage.setItem('ab_conv', data.conversationId)
      setLeadId(data.leadId)
      setConversationId(data.conversationId)
      setStage(data.stage)
      setTurns((t) => [
        ...t,
        {
          role: 'assistant',
          content: data.reply,
          meta: {
            toolCalls: data.toolCalls ?? [],
            grounded: data.grounded,
            repaired: data.repaired,
            degraded: data.degraded,
            latencyMs: data.latencyMs,
            costUsd: data.costUsd,
            stage: data.stage,
            model: data.model,
          },
        },
      ])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong')
      // The customer's message stays on screen. Deleting what someone typed is the
      // worst failure mode available here: it looks like the agent ignored them, and
      // it made the earlier "nothing was lost" copy actively untrue.
      setFailed(message)
    } finally {
      setBusy(false)
    }
  }

  function reset() {
    localStorage.removeItem('ab_lead')
    localStorage.removeItem('ab_conv')
    setLeadId(null)
    setConversationId(null)
    setTurns([])
    setStage('new')
  }

  return (
    <div className="paper min-h-screen">
      <div className="mx-auto flex min-h-screen max-w-[1080px] flex-col px-[var(--space-s)] md:px-[var(--space-l)]">
        <header className="flex flex-wrap items-center justify-between gap-[var(--space-2xs)] border-b border-[var(--paper-line)] py-[var(--space-m)]">
          <div>
            <div className="flex items-baseline gap-[var(--space-2xs)]">
              <span
                className="inline-block h-[10px] w-[10px] translate-y-[-1px]"
                style={{ background: 'var(--paper-accent)' }}
                aria-hidden
              />
              <h1 className="text-[var(--step-2)]">AlgoBridge</h1>
            </div>
            <p className="mt-[2px] text-[var(--step--1)]" style={{ color: 'var(--paper-ink-2)' }}>
              Admissions · an AI advisor, not a form
            </p>
          </div>
          <div className="flex items-center gap-[var(--space-2xs)]">
            {/* .tag sets display itself, so the responsive hide needs a wrapper */}
            <span className="hidden sm:inline-flex">
              <span className="tag" style={{ borderColor: 'var(--paper-line)', color: 'var(--paper-ink-2)' }}>
                stage {stage}
              </span>
            </span>
            <button
              className="btn whitespace-nowrap text-[0.75rem]"
              onClick={reset}
              type="button"
              aria-label="Start a new conversation"
            >
              new chat
            </button>
          </div>
        </header>

        <div className="grid flex-1 grid-cols-1 gap-[var(--space-l)] py-[var(--space-m)] md:grid-cols-[1fr_270px]">
          <div className="flex min-h-[54vh] flex-col">
            <div
              ref={listRef}
              className="flex flex-1 flex-col space-y-[var(--space-s)] overflow-y-auto pr-[var(--space-2xs)]"
            >
              {turns.length === 0 && (
                <div className="flex flex-1 flex-col justify-center">
                  <div className="max-w-[560px]">
                    <p className="mb-[var(--space-xs)] text-[var(--step-1)] leading-[1.4]">
                      Tell me where you are in your career and what you want next. I will tell you which programme fits,
                      what it costs, and what it will not do for you.
                    </p>
                    <ol className="mb-[var(--space-m)] space-y-[3px] font-mono text-[0.6875rem]" style={{ color: 'var(--paper-ink-2)' }}>
                      <li>— every fee is checked against the live catalogue before it reaches you</li>
                      <li>— no placement or salary is ever promised, because we cannot guarantee one</li>
                      <li>— if you ask us to stop, we stop, permanently, on every channel</li>
                    </ol>
                    <div className="flex flex-wrap gap-[var(--space-2xs)]">
                    {OPENERS.map((o) => (
                        <button
                          key={o}
                          className="btn w-full justify-start whitespace-normal text-left sm:w-auto"
                          type="button"
                          onClick={() => send(o)}
                        >
                          {o}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {turns.map((t, i) =>
                t.role === 'user' ? (
                  <div key={i} className="flex justify-end">
                    <div data-role="user" className="bubble-user max-w-[78%] px-[var(--space-xs)] py-[var(--space-2xs)]">
                      {t.content}
                    </div>
                  </div>
                ) : (
                  <div key={i} className="max-w-[86%]">
                    <div data-role="assistant" className="bubble-agent px-[var(--space-xs)] py-[var(--space-2xs)] whitespace-pre-wrap">
                      {t.content}
                    </div>
                    {showLedger && t.meta && (
                      <div className="mt-[var(--space-2xs)]" style={{ color: 'var(--paper-ink-2)' }}>
                        <div
                          className="border-l pl-[var(--space-2xs)] font-mono text-[0.6875rem] leading-[1.5]"
                          style={{ borderColor: 'var(--paper-line)' }}
                        >
                          <div className="flex flex-wrap items-center gap-[var(--space-2xs)]">
                            <span>{t.meta.grounded ? 'verified' : 'unverified'}</span>
                            {t.meta.repaired && <span>· corrected</span>}
                            {t.meta.degraded && <span>· degraded</span>}
                            <span>· {t.meta.toolCalls.length ? t.meta.toolCalls.join(' → ') : 'no tools'}</span>
                            <span>· {(t.meta.latencyMs / 1000).toFixed(1)}s</span>
                            <span>· ${t.meta.costUsd.toFixed(4)}</span>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                ),
              )}

              {busy && (
                <div className="max-w-[86%]">
                  <div className="bubble-agent px-[var(--space-xs)] py-[var(--space-2xs)] working">thinking</div>
                </div>
              )}
              {error && (
                <div className="flex flex-wrap items-center gap-[var(--space-2xs)]">
                  <p className="text-[var(--step--1)]" style={{ color: '#a3271c' }}>
                    {error} — that message was not answered. Your text is kept below.
                  </p>
                  {failed && (
                    <button
                      type="button"
                      className="btn"
                      data-variant="ghost"
                      onClick={() => send(failed)}
                    >
                      retry
                    </button>
                  )}
                </div>
              )}
            </div>

            <form
              className="mt-[var(--space-s)] flex items-end gap-[var(--space-2xs)]"
              onSubmit={(e) => {
                e.preventDefault()
                send(input)
              }}
            >
              <label htmlFor="msg" className="sr-only">
                Your message
              </label>
              <textarea
                id="msg"
                className="paper-input"
                rows={2}
                placeholder="Ask about fees, eligibility, EMI, or a programme…"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault()
                    send(input)
                  }
                }}
                aria-busy={busy}
              />
              <button className="btn" data-variant="accent" type="submit" disabled={busy || !input.trim()}>
                {busy ? 'sending' : 'send'}
              </button>
            </form>
            <p className="mt-[var(--space-2xs)] text-[0.6875rem]" style={{ color: 'var(--paper-ink-2)' }}>
              Synthetic demo data. This agent will not contact any real customer.
            </p>
          </div>

          <aside className="hidden md:block">
            <div className="sticky top-[var(--space-m)]">
              <p className="eyebrow" style={{ color: 'var(--paper-ink-2)' }}>
                verification ledger
              </p>
              <p className="mt-[var(--space-2xs)] text-[var(--step--1)]" style={{ color: 'var(--paper-ink-2)' }}>
                A fee is only spoken if a tool returned it this turn. When the model drifts, the turn is corrected
                before you see it.
              </p>
              <label className="mt-[var(--space-s)] flex items-center gap-[var(--space-2xs)] text-[var(--step--1)]">
                <input
                  type="checkbox"
                  checked={showLedger}
                  onChange={(e) => setShowLedger(e.target.checked)}
                />
                show ledger under replies
              </label>
              <div className="mt-[var(--space-m)] border-t pt-[var(--space-2xs)]" style={{ borderColor: 'var(--paper-line)' }}>
                <a href="/ops" className="text-[var(--step--1)] underline underline-offset-4">
                  Operator console →
                </a>
              </div>
            </div>
          </aside>
        </div>
      </div>
    </div>
  )
}
