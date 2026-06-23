/**
 * CLI helper — migrations run in-app on first connect.
 * This script validates the schema file exists for CI/docs.
 */
import { readFileSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const schemaPath = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'services', 'db', 'schema.sql')

if (!existsSync(schemaPath)) {
  console.error('[db:migrate] schema.sql not found')
  process.exit(1)
}

readFileSync(schemaPath, 'utf8')
console.log('[db:migrate] schema.sql OK — migrations applied at runtime via initDb()')
