import path from 'path'
import { defineConfig } from 'drizzle-kit'

const dbURL = process.env.DATABASE_URL || 'file:./.db'
const sqlitePath = dbURL.startsWith('file:') ? dbURL.slice(5) : dbURL
const resolved = path.isAbsolute(sqlitePath) ? sqlitePath : path.resolve(process.cwd(), sqlitePath)

export default defineConfig({
  schema: './src/db/schema/*.ts',
  out: './src/db/migrations',
  dialect: 'sqlite',
  dbCredentials: {
    url: resolved,
  },
  verbose: true,
  strict: true,
})
