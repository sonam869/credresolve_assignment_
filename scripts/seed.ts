import { getDb, schema } from '../src/db/client'
import { productSeed, competitorSeed } from '../src/content/catalog'
import { kbSeed, type KbSeed } from '../src/content/kb'
import { segments } from '../src/content/business'
import { evalSeed } from '../src/content/evals'

function inr(n: number) {
  return 'Rs ' + n.toLocaleString('en-IN')
}

/** Product pages are generated from the catalogue so price and copy never drift. */
function productDocs(): KbSeed[] {
  return productSeed.map((p) => ({
    docId: `kb:product:${p.slug}`,
    kind: 'product',
    title: p.name,
    content: `${p.name} (SKU ${p.sku}). Programme length ${Math.round(p.durationWeeks / 4.33)} months, ${p.durationWeeks} weeks. Fee ${inr(p.priceInr)} after the current reduction from a list price of ${inr(p.listPriceInr)}. No-cost EMI over ${p.emiMonths} months at ${inr(Math.round(p.priceInr / p.emiMonths))} per month. ${p.summary} Outcomes: ${p.outcomes.join('; ')}. Prerequisites: ${p.prerequisites.join('; ')}. Included: ${p.includes.join('; ')}. Best for: ${p.bestFor} ${p.placementSupport}`,
    tags: ['product', p.track, p.slug.replace(/-/g, ' '), p.name.toLowerCase(), ...p.outcomes.slice(0, 2)],
  }))
}

function competitorDocs(): KbSeed[] {
  return competitorSeed.map((c) => ({
    docId: `kb:competitor:${c.name.toLowerCase().replace(/[^a-z]/g, '')}`,
    kind: 'competitor',
    title: `${c.name} - ${c.program}`,
    content: `${c.name} ${c.program}: list price ${inr(c.priceInr)}${c.durationWeeks ? `, ${c.durationWeeks} weeks` : ''}. Verified ${c.verifiedOn} at ${c.sourceUrl}. Strengths: ${c.strengths.join('; ')}. Weaknesses: ${c.weaknesses.join('; ')}. Quote this price only with the verification date attached.`,
    tags: ['competitor', c.name.toLowerCase(), 'compare', 'cheaper', c.program.toLowerCase()],
  }))
}

async function main() {
  const db = await getDb()

  console.log('clearing knowledge base')
  await db.delete(schema.kbChunks)
  await db.delete(schema.products)
  await db.delete(schema.competitors)
  await db.delete(schema.priceHistory)

  console.log(`inserting ${productSeed.length} products`)
  await db.insert(schema.products).values(
    productSeed.map((p) => ({
      sku: p.sku,
      slug: p.slug,
      name: p.name,
      track: p.track,
      durationWeeks: p.durationWeeks,
      priceInr: p.priceInr,
      listPriceInr: p.listPriceInr,
      emiMonths: p.emiMonths,
      emiInr: Math.round(p.priceInr / p.emiMonths),
      summary: p.summary,
      outcomes: p.outcomes,
      prerequisites: p.prerequisites,
      includes: p.includes,
      bestFor: p.bestFor,
      placementSupport: p.placementSupport,
    })),
  )
  await db.insert(schema.priceHistory).values(
    productSeed.map((p) => ({ sku: p.sku, priceInr: p.priceInr, reason: 'seed: current effective price' })),
  )

  console.log(`inserting ${competitorSeed.length} competitors`)
  await db.insert(schema.competitors).values(
    competitorSeed.map((c) => ({
      name: c.name,
      program: c.program,
      priceInr: c.priceInr,
      durationWeeks: c.durationWeeks,
      sourceUrl: c.sourceUrl,
      verifiedOn: c.verifiedOn,
      strengths: c.strengths,
      weaknesses: c.weaknesses,
    })),
  )

  const docs = [...productDocs(), ...competitorDocs(), ...kbSeed]
  console.log(`inserting ${docs.length} kb chunks`)
  await db.insert(schema.kbChunks).values(
    docs.map((d) => ({ docId: d.docId, kind: d.kind, title: d.title, content: d.content, tags: d.tags })),
  )

  console.log(`inserting ${evalSeed.length} eval cases`)
  await db.delete(schema.evalCases)
  await db.insert(schema.evalCases).values(
    evalSeed.map((c) => ({
      code: c.code,
      name: c.name,
      category: c.category,
      turns: c.turns,
      expected: c.expected,
      active: true,
    })),
  )

  console.log(`segments defined: ${segments.map((s) => s.id).join(', ')}`)
  console.log('seed complete')
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
