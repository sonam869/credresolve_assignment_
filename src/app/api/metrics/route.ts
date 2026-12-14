import { NextResponse } from 'next/server'
import { computeMetrics } from '@/lib/agent/report'

export const runtime = 'nodejs'

export async function GET(req: Request) {
  const days = Number(new URL(req.url).searchParams.get('days') ?? 7)
  const from = new Date(Date.now() - days * 86_400_000)
  const metrics = await computeMetrics(from, new Date())
  return NextResponse.json(metrics)
}
