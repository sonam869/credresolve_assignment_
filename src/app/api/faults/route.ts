import { NextResponse } from 'next/server'
import { getFaults, setFaults, type Faults } from '@/lib/faults'

export const runtime = 'nodejs'

export async function GET() {
  return NextResponse.json(await getFaults())
}

export async function POST(req: Request) {
  const patch = (await req.json().catch(() => ({}))) as Faults
  const clean: Faults = {}
  if (typeof patch.llmDown === 'boolean') clean.llmDown = patch.llmDown
  if (typeof patch.pricingDown === 'boolean') clean.pricingDown = patch.pricingDown
  if (typeof patch.ragDown === 'boolean') clean.ragDown = patch.ragDown
  if (typeof patch.emailDown === 'boolean') clean.emailDown = patch.emailDown
  if (typeof patch.llmSlowMs === 'number') clean.llmSlowMs = patch.llmSlowMs
  return NextResponse.json(await setFaults(clean))
}
