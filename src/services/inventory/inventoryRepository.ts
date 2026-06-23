import { v4 as uuid } from 'uuid'
import type { DbHandle } from '../db/connection'
import type { SheetRow } from '../db/repositories/instances'
import {
  inventoryToCsv,
  parseInventoryCsv,
  type InventoryCsvRow,
  SAMPLE_INVENTORY_ROWS,
} from './inventoryCsv'
import { generateSerialNumber } from './serialNumbers'

export interface InventoryImportResult {
  inserted: number
  updated: number
  removed: number
  errors: string[]
}

export interface InventorySheetRecord extends SheetRow {
  serial_number: string | null
  parent_serial_number: string | null
  notes: string | null
}

interface SheetBoundaryPayload {
  widthMm: number
  heightMm: number
  parentOffsetMm?: { x: number; y: number }
}

function boundaryJson(widthMm: number, heightMm: number, parentOffsetMm?: { x: number; y: number }): string {
  return JSON.stringify({
    widthMm,
    heightMm,
    ...(parentOffsetMm ? { parentOffsetMm } : {}),
    outline: {
      closed: true,
      points: [
        { x: 0, y: 0 },
        { x: widthMm, y: 0 },
        { x: widthMm, y: heightMm },
        { x: 0, y: heightMm },
      ],
    },
  })
}

function sheetToCsvRow(row: InventorySheetRecord): InventoryCsvRow {
  const boundary = JSON.parse(row.boundary_geometry_json) as SheetBoundaryPayload
  return {
    serial_number: row.serial_number ?? row.id,
    type: row.type,
    material: row.material,
    thickness_mm: row.thickness_mm,
    width_mm: boundary.widthMm,
    height_mm: boundary.heightMm,
    status: row.status as InventoryCsvRow['status'],
    parent_serial_number: row.parent_serial_number ?? '',
    notes: row.notes ?? '',
  }
}

export function listInventorySheets(db: DbHandle): InventorySheetRecord[] {
  return db.getAll<InventorySheetRecord>(
    `SELECT * FROM sheets ORDER BY
      CASE status WHEN 'available' THEN 0 WHEN 'reserved' THEN 1 WHEN 'consumed' THEN 2 ELSE 3 END,
      type, material, thickness_mm, serial_number`,
  )
}

/** Active stock rows for the inventory table — matches uploaded CSV stock. */
export function listActiveInventorySheets(db: DbHandle): InventorySheetRecord[] {
  return db.getAll<InventorySheetRecord>(
    `SELECT * FROM sheets
     WHERE status IN ('available', 'reserved')
     ORDER BY type, material, thickness_mm, serial_number`,
  )
}

function sheetIsReferenced(db: DbHandle, sheetId: string): boolean {
  const refs = db.getOne<{ n: number }>(
    `SELECT (
      (SELECT COUNT(*) FROM cutting_instances WHERE sheet_id = ?) +
      (SELECT COUNT(*) FROM nest_results WHERE sheet_id = ?) +
      (SELECT COUNT(*) FROM remnant_events WHERE parent_sheet_id = ? OR resulting_sheet_id = ?)
    ) AS n`,
    [sheetId, sheetId, sheetId, sheetId],
  )
  return (refs?.n ?? 0) > 0
}

export function exportInventoryCsv(db: DbHandle): string {
  return inventoryToCsv(listInventorySheets(db).map(sheetToCsvRow))
}

export function importInventoryCsv(db: DbHandle, csvText: string): InventoryImportResult {
  const parsed = parseInventoryCsv(csvText)
  if (parsed.errors.length > 0) {
    return { inserted: 0, updated: 0, removed: 0, errors: parsed.errors }
  }

  let inserted = 0
  let updated = 0
  const importedSerials = parsed.rows.map((r) => r.serial_number)
  const importedSet = new Set(importedSerials)
  const now = new Date().toISOString()

  for (const row of parsed.rows) {
    const existing = db.getOne<InventorySheetRecord>(
      'SELECT * FROM sheets WHERE serial_number = ?',
      [row.serial_number],
    )
    const area = row.width_mm * row.height_mm
    const geometry = boundaryJson(row.width_mm, row.height_mm)

    if (existing) {
      db.run(
        `UPDATE sheets SET type = ?, material = ?, thickness_mm = ?, boundary_geometry_json = ?,
         area_mm2 = ?, status = ?, parent_serial_number = ?, notes = ?, updated_at = ?
         WHERE serial_number = ?`,
        [
          row.type,
          row.material,
          row.thickness_mm,
          geometry,
          area,
          row.status,
          row.parent_serial_number || null,
          row.notes || null,
          now,
          row.serial_number,
        ],
      )
      updated++
    } else {
      db.run(
        `INSERT INTO sheets (id, type, material, thickness_mm, boundary_geometry_json, area_mm2, status,
         serial_number, parent_serial_number, notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          uuid(),
          row.type,
          row.material,
          row.thickness_mm,
          geometry,
          area,
          row.status,
          row.serial_number,
          row.parent_serial_number || null,
          row.notes || null,
          now,
          now,
        ],
      )
      inserted++
    }
  }

  let removed = 0
  if (importedSerials.length > 0) {
    const placeholders = importedSerials.map(() => '?').join(', ')
    const stale = db.getAll<{ id: string }>(
      `SELECT id FROM sheets
       WHERE serial_number IS NOT NULL AND serial_number NOT IN (${placeholders})`,
      importedSerials,
    )
    for (const row of stale) {
      if (sheetIsReferenced(db, row.id)) continue
      db.run('DELETE FROM sheets WHERE id = ?', [row.id])
      removed++
    }
  }

  return { inserted, updated, removed, errors: [] }
}

export function seedDefaultInventory(db: DbHandle): number {
  const count = db.getOne<{ n: number }>('SELECT COUNT(*) as n FROM sheets')
  if (count && count.n > 0) return 0

  const result = importInventoryCsv(db, inventoryToCsv(SAMPLE_INVENTORY_ROWS))
  return result.inserted
}

export function backfillMissingSerials(db: DbHandle): void {
  const rows = db.getAll<InventorySheetRecord>(
    'SELECT * FROM sheets WHERE serial_number IS NULL OR serial_number = ""',
  )
  for (const row of rows) {
    const serial = generateSerialNumber(db, row.type, row.material, row.thickness_mm)
    db.run('UPDATE sheets SET serial_number = ? WHERE id = ?', [serial, row.id])
  }
}
