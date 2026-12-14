import Link from 'next/link'
import { config } from '@/lib/config'
import { usingEmbeddedDb, driverName } from '@/db/client'

export function Shell({
  children,
  active,
}: {
  children: React.ReactNode
  active: 'dashboard' | 'console' | 'reports' | 'chat'
}) {
  const tabs: { id: typeof active; href: string; label: string }[] = [
    { id: 'dashboard', href: '/ops', label: 'Dashboard' },
    { id: 'console', href: '/ops/console', label: 'Console' },
    { id: 'reports', href: '/ops/reports', label: 'Reports' },
    { id: 'chat', href: '/', label: 'Customer view' },
  ]

  return (
    <div className="min-h-screen">
      <header className="border-b" style={{ borderColor: 'var(--line)' }}>
        <div className="mx-auto flex max-w-[1240px] flex-wrap items-center gap-[var(--space-s)] px-[var(--space-s)] py-[var(--space-xs)] md:px-[var(--space-m)]">
          <div className="flex items-center gap-[var(--space-2xs)]">
            <span
              aria-hidden
              className="inline-block h-[10px] w-[10px]"
              style={{ background: 'var(--accent)' }}
            />
            <span className="text-[var(--step-1)] font-semibold tracking-[-0.02em]">AlgoBridge</span>
            <span className="eyebrow">sales agent ops</span>
          </div>

          <nav className="flex items-center gap-[var(--space-3xs)]" aria-label="Sections">
            {tabs.map((t) => (
              <Link
                key={t.id}
                href={t.href}
                className="tag"
                data-tone={active === t.id ? 'accent' : undefined}
                aria-current={active === t.id ? 'page' : undefined}
                style={{ padding: '4px 8px' }}
              >
                {t.label}
              </Link>
            ))}
          </nav>

          <div className="ml-auto flex flex-wrap items-center gap-[var(--space-3xs)]">
            <span className="tag" title="Model routing">
              {config.models.chat.split('/').pop()}
            </span>
            <span className="tag" title={usingEmbeddedDb() ? 'Embedded PGlite' : 'Postgres'}>
              {driverName()}
            </span>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-[1240px] px-[var(--space-s)] py-[var(--space-m)] md:px-[var(--space-m)]">
        {children}
      </main>
    </div>
  )
}

export function Stat({
  label,
  value,
  sub,
  tone,
}: {
  label: string
  value: string
  sub?: string
  tone?: 'accent' | 'warn' | 'danger'
}) {
  return (
    <div className="panel px-[var(--space-xs)] py-[var(--space-xs)]">
      <p className="eyebrow">{label}</p>
      <p
        className="num mt-[2px] text-[var(--step-3)] leading-[1.1]"
        style={{
          color:
            tone === 'accent'
              ? 'var(--accent)'
              : tone === 'danger'
                ? 'var(--danger)'
                : tone === 'warn'
                  ? 'var(--warn)'
                  : 'var(--ink)',
        }}
      >
        {value}
      </p>
      {sub && <p className="mt-[2px] text-[0.6875rem] text-[var(--ink-3)]">{sub}</p>}
    </div>
  )
}

export function SectionHead({ title, note }: { title: string; note?: string }) {
  return (
    <div className="mb-[var(--space-2xs)] flex items-baseline justify-between gap-[var(--space-s)]">
      <h2 className="text-[var(--step-1)]">{title}</h2>
      {note && <span className="eyebrow hidden sm:inline">{note}</span>}
    </div>
  )
}
