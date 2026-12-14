import { scenarios } from '@/content/scenarios'
import { Shell } from '@/components/Shell'
import OpsConsole from '@/components/OpsConsole'

export const dynamic = 'force-dynamic'

export default function ConsolePage() {
  const catalogue = scenarios.map((s) => ({
    code: s.code,
    name: s.name,
    requirement: s.requirement,
    watchFor: s.watchFor,
    script: s.script,
    fault: s.fault ?? null,
  }))
  return (
    <Shell active="console">
      <OpsConsole catalogue={catalogue} />
    </Shell>
  )
}
