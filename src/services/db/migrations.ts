import schemaSql from './schema.sql?raw'
import { backfillMissingSerials, seedDefaultInventory } from '../inventory/inventoryRepository'

export const CURRENT_SCHEMA_VERSION = 2

const migrationV2Adds: Array<{ table: string; column: string; ddl: string }> = [
  { table: 'sheets', column: 'serial_number', ddl: 'ALTER TABLE sheets ADD COLUMN serial_number TEXT' },
  { table: 'sheets', column: 'parent_serial_number', ddl: 'ALTER TABLE sheets ADD COLUMN parent_serial_number TEXT' },
  { table: 'sheets', column: 'notes', ddl: 'ALTER TABLE sheets ADD COLUMN notes TEXT' },
]

const migrationV2Indexes = [
  'CREATE UNIQUE INDEX IF NOT EXISTS idx_sheets_serial ON sheets(serial_number) WHERE serial_number IS NOT NULL',
]

const migrations: Record<number, string[]> = {
  1: [schemaSql],
}

type MigrationDb = {
  exec: (sql: string) => void
  getOne: <T>(sql: string, params?: unknown[]) => T | undefined
  getAll: <T>(sql: string, params?: unknown[]) => T[]
  getUserVersion: () => number
  setUserVersion: (v: number) => void
}

function tableHasColumn(db: MigrationDb, table: string, column: string): boolean {
  const columns = db.getAll<{ name: string }>(`PRAGMA table_info(${table})`)
  return columns.some((col) => col.name === column)
}

function runMigrationV2(db: MigrationDb): void {
  for (const add of migrationV2Adds) {
    if (!tableHasColumn(db, add.table, add.column)) {
      db.exec(add.ddl)
    }
  }
  for (const sql of migrationV2Indexes) {
    db.exec(sql)
  }
}

export function getMigrations(fromVersion: number, toVersion: number): string[] {
  const statements: string[] = []
  for (let v = fromVersion + 1; v <= toVersion; v++) {
    if (v === 2) continue
    const migration = migrations[v]
    if (!migration) {
      throw new Error(`Missing migration for version ${v}`)
    }
    statements.push(...migration)
  }
  return statements
}

export function runMigrations(db: MigrationDb): void {
  const current = db.getUserVersion()
  if (current >= CURRENT_SCHEMA_VERSION) return

  const statements = getMigrations(current, CURRENT_SCHEMA_VERSION)
  for (const sql of statements) {
    db.exec(sql)
  }

  if (current < 2) {
    runMigrationV2(db)
  }

  db.setUserVersion(CURRENT_SCHEMA_VERSION)
}

export function seedDefaults(db: MigrationDb): void {
  const profile = db.getOne<{ n: number }>(
    'SELECT COUNT(*) as n FROM cutting_profiles',
  )
  if (profile && profile.n === 0) {
    db.exec(`
      INSERT INTO cutting_profiles (material, thickness_mm, kerf_mm, spacing_mm, pierce_factor, cut_speed_mm_min) VALUES
        ('MS', 1.0, 0.2, 2.0, 1.0, 3500),
        ('MS', 2.0, 0.25, 2.5, 1.0, 2800),
        ('SS', 1.0, 0.15, 2.0, 1.2, 2500),
        ('GI', 1.0, 0.2, 2.0, 1.0, 3200);
    `)
  }

  const user = db.getOne<{ n: number }>('SELECT COUNT(*) as n FROM users')
  if (user && user.n === 0) {
    db.exec(`
      INSERT INTO users (id, name, role) VALUES
        ('default-operator', 'Operator', 'operator');
    `)
  }

  seedDefaultInventory(db as Parameters<typeof seedDefaultInventory>[0])
  backfillMissingSerials(db as Parameters<typeof backfillMissingSerials>[0])
}
