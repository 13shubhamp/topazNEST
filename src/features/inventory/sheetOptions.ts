import type { DbHandle } from '../../services/db/connection'
import {
  listAvailableFreshSheets,
  listAvailableRemnants,
  type SheetRow,
} from '../../services/db/repositories/instances'
import { FRESH_SHEET_PRESETS } from './sheetCatalog'

export interface SheetOption {
  id: string
  label: string
  widthMm: number
  heightMm: number
  material: string
  thicknessMm: number
  kind: 'preset' | 'remnant' | 'fresh'
  serialNumber?: string
  dbSheetId?: string
}

interface SheetBoundaryPayload {
  widthMm: number
  heightMm: number
}

export function sheetRowToOption(row: SheetRow): SheetOption {
  const boundary = JSON.parse(row.boundary_geometry_json) as SheetBoundaryPayload
  const serial = row.serial_number ?? row.id.slice(0, 8)
  const kind = row.type === 'remnant' ? 'remnant' : 'fresh'
  const typeLabel = kind === 'remnant' ? 'Remnant' : 'Stock'
  return {
    id: `${kind}-${row.id}`,
    label: `${serial} — ${typeLabel} ${Math.round(boundary.widthMm)}×${Math.round(boundary.heightMm)} mm (${row.material} ${row.thickness_mm} mm)`,
    widthMm: boundary.widthMm,
    heightMm: boundary.heightMm,
    material: row.material,
    thicknessMm: row.thickness_mm,
    kind,
    serialNumber: row.serial_number ?? undefined,
    dbSheetId: row.id,
  }
}

export function buildSheetOptions(db: DbHandle): SheetOption[] {
  const presets: SheetOption[] = FRESH_SHEET_PRESETS.map((preset) => ({
    id: preset.id,
    label: preset.label,
    widthMm: preset.widthMm,
    heightMm: preset.heightMm,
    material: preset.material,
    thicknessMm: preset.thicknessMm,
    kind: 'preset',
  }))

  const inventory = [
    ...listAvailableRemnants(db).map(sheetRowToOption),
    ...listAvailableFreshSheets(db).map(sheetRowToOption),
  ]
  return [...inventory, ...presets]
}

export function findSheetOption(options: SheetOption[], id: string): SheetOption | undefined {
  return options.find((option) => option.id === id)
}
