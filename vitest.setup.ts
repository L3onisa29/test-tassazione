// Any setup scripts you might need go here

// Load .env files
import 'dotenv/config'
import fs from 'fs'
import path from 'path'

const testDBPath = path.resolve(process.cwd(), '.db-test')

process.env.DATABASE_URL = `file:${testDBPath}`
process.env.PAYLOAD_DB_PUSH = 'true'

if (fs.existsSync(testDBPath)) {
  fs.rmSync(testDBPath, { force: true })
}
