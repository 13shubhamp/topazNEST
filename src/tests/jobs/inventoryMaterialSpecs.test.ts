// @vitest-environment node

import { describe, it, expect, beforeAll } from 'vitest'
import { createInMemoryDb } from '../../services/db/connection'
import type { DbHandle } from '../../services/db/connection'
import { seedDefaultInventory } from '../../services/inventory/inventoryRepository'
import { listInventoryMaterialSpecs } from '../../features/jobs/inventoryMaterialSpecs'
import { SUPPORTED_SHEET_SPECS } from '../../features/jobs/materialSpecs'

describe('inventoryMaterialSpecs', () => {
  let db: DbHandle

  beforeAll(async () => {
    db = await createInMemoryDb()
    seedDefaultInventory(db)
  })

  it('lists distinct material and thickness from available stock', () => {
    const specs = listInventoryMaterialSpecs(db)
    expect(specs.length).toBeGreaterThanOrEqual(2)
    expect(specs.some((s) => s.material === 'MS' && s.thicknessMm === 2)).toBe(true)
    expect(specs.some((s) => s.material === 'SS' && s.thicknessMm === 1)).toBe(true)
    expect(specs[0].label).toMatch(/sheet/)
  })

  it('falls back to defaults when no sheets in inventory', async () => {
    const empty = await createInMemoryDb()
    empty.run('DELETE FROM sheets')
    const specs = listInventoryMaterialSpecs(empty)
    expect(specs).toEqual(SUPPORTED_SHEET_SPECS)
  })
})
