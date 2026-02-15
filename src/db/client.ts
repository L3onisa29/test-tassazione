import path from 'path'
import Database from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'

const resolveSQLitePath = (): string => {
  const dbURL = process.env.DATABASE_URL || 'file:./.db'
  const normalized = dbURL.startsWith('file:') ? dbURL.slice(5) : dbURL
  return path.isAbsolute(normalized) ? normalized : path.resolve(process.cwd(), normalized)
}

const sqlite = new Database(resolveSQLitePath())

export const db = drizzle(sqlite)
export { sqlite }
