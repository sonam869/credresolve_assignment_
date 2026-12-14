import { loadEnv } from '../src/lib/env'
loadEnv()

async function main() {
  const { runFollowUps } = await import('../src/lib/agent/followup')
  const dryRun = process.argv.includes('--dry')
  const result = await runFollowUps({ dryRun })
  console.log(JSON.stringify(result, null, 2))
  process.exit(0)
}
main()
