import type { DbHandle } from '../../services/db/connection'
import { SUPPORTED_SHEET_SPECS, type SheetMaterialSpec } from './materialSpecs'

/** Distinct material + thickness pairs from available inventory stock. */
export function listInventoryMaterialSpecs(db: DbHandle): SheetMaterialSpec[] {
  const rows = db.getAll<{
    material: string
    thickness_mm: number
    sheet_count: number
  }>(
    `SELECT material, thickness_mm, COUNT(*) AS sheet_count
     FROM sheets
     WHERE status IN ('available', 'reserved')
     GROUP BY material, thickness_mm
     ORDER BY material, thickness_mm`,
  )

  if (rows.length === 0) {
    return [...SUPPORTED_SHEET_SPECS]
  }

  return rows.map((row) => ({
    material: row.material,
    thicknessMm: row.thickness_mm,
    label: `${row.material} ${row.thickness_mm} mm (${row.sheet_count} sheet${row.sheet_count === 1 ? '' : 's'})`,
  }))
}
