// @vitest-environment node

import { describe, it, expect, beforeAll } from 'vitest'
import { createInMemoryDb } from '../../services/db/connection'
import type { DbHandle } from '../../services/db/connection'
import { parseInventoryCsv, inventoryToCsv, SAMPLE_INVENTORY_ROWS } from '../../services/inventory/inventoryCsv'
import { exportInventoryCsv, importInventoryCsv, seedDefaultInventory } from '../../services/inventory/inventoryRepository'

describe('inventoryCsv', () => {
  it('parses sample rows', () => {
    const csv = inventoryToCsv(SAMPLE_INVENTORY_ROWS)
    const { rows, errors } = parseInventoryCsv(csv)
    expect(errors).toEqual([])
    expect(rows).toHaveLength(3)
    expect(rows[0].serial_number).toBe('MS-2-F-001')
  })
})

describe('inventoryRepository', () => {
  let db: DbHandle

  beforeAll(async () => {
    db = await createInMemoryDb()
    seedDefaultInventory(db)
  })

  it('exports seeded inventory with serial numbers', () => {
    const csv = exportInventoryCsv(db)
    expect(csv).toContain('MS-2-F-001')
    expect(csv).toContain('serial_number,type,material')
  })

  it('syncs updates from uploaded csv', () => {
    const base = exportInventoryCsv(db)
    const updated = `${base.replace('MS-2-F-001,fresh,MS,2,2500,6500,available,,Full bed mild steel 2 mm', 'MS-2-F-001,fresh,MS,2,2500,6500,consumed,,Used on shop floor')}`
    const result = importInventoryCsv(db, updated)
    expect(result.errors).toEqual([])
    expect(result.updated).toBeGreaterThanOrEqual(1)

    const exported = exportInventoryCsv(db)
    expect(exported).toContain('MS-2-F-001,fresh,MS,2,2500,6500,consumed')
  })

  it('adds new rows from csv import', () => {
    const csv = `${exportInventoryCsv(db).trim()}\nMS-2-F-099,fresh,MS,2,500,500,available,,Small test sheet`
    const result = importInventoryCsv(db, csv)
    expect(result.errors).toEqual([])
    expect(result.inserted).toBe(1)
    expect(exportInventoryCsv(db)).toContain('MS-2-F-099')
  })

  it('removes sheets not present in uploaded csv', () => {
    const csv = inventoryToCsv(SAMPLE_INVENTORY_ROWS.slice(0, 2))
    const result = importInventoryCsv(db, csv)
    expect(result.errors).toEqual([])
    expect(result.removed).toBeGreaterThanOrEqual(1)
    expect(exportInventoryCsv(db)).not.toContain('SS-1-F-001')
  })
})
