import path from 'path'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import { db } from '@/db/client'

const run = async (): Promise<void> => {
  migrate(db, {
    migrationsFolder: path.resolve(process.cwd(), 'src/db/migrations'),
  })
}

run().catch((error) => {
  console.error(error)
  process.exit(1)
})
