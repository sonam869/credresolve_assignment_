import { loadEnv } from '../src/lib/env'
loadEnv()

async function main() {
  const { generateDailyReport } = await import('../src/lib/agent/report')
  const date = process.argv.find((a) => /^\d{4}-\d{2}-\d{2}$/.test(a))
  const result = await generateDailyReport(date)
  console.log(`\n=== Report ${result.reportDate} ===\n`)
  console.log(result.narrative)
  console.log('\nActions:')
  result.actions.forEach((a, i) => console.log(`${i + 1}. ${a}`))
  console.log(`\ndelivery: ${result.delivery.ok ? 'delivered' : result.delivery.reason}`)
  process.exit(0)
}
main()
