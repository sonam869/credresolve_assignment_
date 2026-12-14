import { loadEnv } from '../src/lib/env'
loadEnv()

/**
 * Clears transactional data but keeps the knowledge base and eval cases.
 * `npm run db:reset` referenced this file but it did not exist.
 */
async function main() {
  const { resetTransactionalData } = await import('../src/lib/demo')
  const result = await resetTransactionalData()
  console.log('transactional data cleared:', result)
  process.exit(0)
}

main()
