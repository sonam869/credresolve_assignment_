import { getDb, schema } from '@/db/client'
import { eq } from 'drizzle-orm'
import { guard, getFaults } from './faults'

/**
 * Hybrid retrieval over the knowledge base.
 *
 * Why not embeddings: every high-stakes question here is an exact-value lookup
 * (a fee, an EMI, a refund window, a discount ceiling). Dense vectors are good
 * at "similar meaning" and bad at "the number 3,49,000". BM25 plus money-aware
 * tokenisation gets exact recall on the figures that matter, and trigrams cover
 * the fuzzy half (typos, product-name variants). It also runs with zero external
 * calls, so a provider outage cannot degrade policy answers.
 */

export type Retrieved = {
  docId: string
  kind: string
  title: string
  content: string
  score: number
  why: string
}

const STOP = new Set(
  'a an and are as at be but by can could do does for from has have how i if in into is it its me my of on or our so than that the their them there these they this to was we were what when where which who why will with you your'.split(
    ' ',
  ),
)

const UNITS: Record<string, number> = {
  k: 1_000,
  thousand: 1_000,
  lakh: 100_000,
  lakhs: 100_000,
  lac: 100_000,
  lacs: 100_000,
  cr: 10_000_000,
  crore: 10_000_000,
  crores: 10_000_000,
}

/**
 * Canonicalises money mentions so "2.49 lakh", "Rs 2,49,000" and "250k" all
 * produce the same token. Without this, the single most common customer
 * phrasing ("it's 2.5 lakh") would never retrieve the pricing chunk.
 */
export function moneyTokens(text: string): string[] {
  const out: string[] = []
  const re = /(?:rs\.?|inr|₹)?\s*([0-9][0-9,]*(?:\.[0-9]+)?)\s*(lakhs?|lacs?|crores?|cr|k|thousand)?/gi
  for (const m of text.matchAll(re)) {
    const raw = m[1].replace(/,/g, '')
    const num = Number(raw)
    if (!Number.isFinite(num)) continue
    const unit = m[2]?.toLowerCase()
    const value = unit && UNITS[unit] ? num * UNITS[unit] : num
    // A bare four-digit number in 1990-2035 is almost always a year, not money.
    // Treating it as an amount produced false grounding violations.
    const hasCurrency = /(rs\.?|inr|₹)/i.test(m[0])
    const looksLikeYear = !unit && !hasCurrency && Number.isInteger(num) && num >= 1990 && num <= 2035
    if (looksLikeYear) out.push(`yr${Math.round(num)}`)
    else if (value >= 1000) out.push(`amt${Math.round(value)}`)
    else out.push(`num${Math.round(value)}`)
  }
  return out
}

function tokenize(text: string, weight = 1): string[] {
  const base = text
    .toLowerCase()
    .replace(/[^a-z0-9₹.,\s-]/g, ' ')
    .split(/\s+/)
    .flatMap((t) => t.split(/[.,]/).filter(Boolean))
    .filter((t) => t.length > 1 && !STOP.has(t))
  const money = moneyTokens(text)
  const toks: string[] = []
  for (let i = 0; i < weight; i++) toks.push(...base, ...money)
  return toks
}

function trigrams(text: string): Set<string> {
  const s = ` ${text.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim()} `
  const set = new Set<string>()
  for (let i = 0; i < s.length - 2; i++) set.add(s.slice(i, i + 3))
  return set
}

type Doc = {
  docId: string
  kind: string
  title: string
  content: string
  tags: string[]
  tokens: string[]
  tf: Map<string, number>
  len: number
  tri: Set<string>
}

type Index = { docs: Doc[]; df: Map<string, number>; avgLen: number; at: number }

const CACHE: { index?: Index } = {}
const TTL = 20_000

async function buildIndex(): Promise<Index> {
  const db = await getDb()
  const rows = await db.select().from(schema.kbChunks).where(eq(schema.kbChunks.active, true))
  const docs: Doc[] = rows.map((r) => {
    // Field weights: the title and tags carry the identity of the policy, the
    // body carries the numbers. Weighting title/tags higher improves precision
    // on terse queries like "discount" or "refund".
    const tokens = [
      ...tokenize(r.title, 2),
      ...tokenize((r.tags ?? []).join(' '), 2),
      ...tokenize(r.content, 1),
    ]
    const tf = new Map<string, number>()
    for (const t of tokens) tf.set(t, (tf.get(t) ?? 0) + 1)
    return {
      docId: r.docId,
      kind: r.kind,
      title: r.title,
      content: r.content,
      tags: r.tags ?? [],
      tokens,
      tf,
      len: tokens.length,
      tri: trigrams(`${r.title} ${(r.tags ?? []).join(' ')} ${r.content}`),
    }
  })
  const df = new Map<string, number>()
  for (const d of docs) for (const t of d.tf.keys()) df.set(t, (df.get(t) ?? 0) + 1)
  const avgLen = docs.reduce((s, d) => s + d.len, 0) / Math.max(1, docs.length)
  return { docs, df, avgLen, at: Date.now() }
}

async function index(): Promise<Index> {
  if (CACHE.index && Date.now() - CACHE.index.at < TTL) return CACHE.index
  CACHE.index = await buildIndex()
  return CACHE.index
}

export function invalidateIndex() {
  CACHE.index = undefined
}

export async function retrieve(query: string, k = 5, kinds?: string[]): Promise<Retrieved[]> {
  const faults = await getFaults()
  await guard('rag')
  const idx = await index()
  if (!idx.docs.length) return []

  const qTokens = tokenize(query, 1)
  const qTri = trigrams(query)
  const N = idx.docs.length
  const k1 = 1.4
  const b = 0.75

  const scored = idx.docs
    .filter((d) => !kinds || kinds.includes(d.kind))
    .map((d) => {
      let bm25 = 0
      let matched = 0
      for (const t of new Set(qTokens)) {
        const tf = d.tf.get(t)
        if (!tf) continue
        matched++
        const df = idx.df.get(t) ?? 0
        const idf = Math.log(1 + (N - df + 0.5) / (df + 0.5))
        bm25 += idf * ((tf * (k1 + 1)) / (tf + k1 * (1 - b + (b * d.len) / idx.avgLen)))
      }
      // trigram Jaccard-ish overlap, cheap fuzzy signal for typos and names
      let overlap = 0
      for (const g of qTri) if (d.tri.has(g)) overlap++
      const fuzzy = qTri.size ? overlap / qTri.size : 0
      const score = bm25 + fuzzy * 2.2
      const why = `${matched} term hits${fuzzy > 0.35 ? `, fuzzy ${(fuzzy * 100).toFixed(0)}%` : ''}`
      return { ...d, score, why }
    })
    .filter((d) => d.score > 0.35)
    .sort((a, b2) => b2.score - a.score)
    .slice(0, k)

  // Pricing questions are usually paired with policy ones; make sure the
  // governing policy is always in front of the model rather than hoped for.
  if (faults.ragDown === undefined && scored.length) {
    const hasPolicy = scored.some((s) => s.kind === 'policy' || s.kind === 'objection')
    if (query.match(/discount|fee|price|emi|refund|scholarship|off/i) && !hasPolicy) {
      const extra = await retrieve('kb:policy:discount', 2, ['objection'])
      for (const e of extra) {
        if (scored.some((s) => s.docId === e.docId)) continue
        const doc = idx.docs.find((d) => d.docId === e.docId)
        if (doc) scored.push({ ...doc, score: e.score, why: 'policy companion' })
      }
    }
  }

  return scored.map((d) => ({
    docId: d.docId,
    kind: d.kind,
    title: d.title,
    content: d.content,
    score: Number(d.score.toFixed(3)),
    why: d.why,
  }))
}

/** Direct fetch by docId - used by tools that must be exact. */
export async function getChunk(docId: string): Promise<Retrieved | null> {
  const db = await getDb()
  const rows = await db.select().from(schema.kbChunks).where(eq(schema.kbChunks.docId, docId)).limit(1)
  const r = rows[0]
  return r ? { docId: r.docId, kind: r.kind, title: r.title, content: r.content, score: 1, why: 'direct' } : null
}
