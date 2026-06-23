// @vitest-environment node

import { describe, it, expect } from 'vitest'
import { createInMemoryDb } from '../../services/db/connection'
import { CURRENT_SCHEMA_VERSION, runMigrations } from '../../services/db/migrations'

describe('runMigrations', () => {
  it('applies v2 serial columns idempotently', async () => {
    const db = await createInMemoryDb()
    expect(db.getUserVersion()).toBe(CURRENT_SCHEMA_VERSION)

    const columns = db.getAll<{ name: string }>('PRAGMA table_info(sheets)')
    expect(columns.some((c) => c.name === 'serial_number')).toBe(true)
    expect(columns.some((c) => c.name === 'parent_serial_number')).toBe(true)
    expect(columns.some((c) => c.name === 'notes')).toBe(true)

    db.setUserVersion(1)
    expect(() => runMigrations(db)).not.toThrow()
    expect(db.getUserVersion()).toBe(CURRENT_SCHEMA_VERSION)
  })
})
