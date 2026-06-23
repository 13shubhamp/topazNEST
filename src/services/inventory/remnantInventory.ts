import type { DbHandle } from '../db/connection'
import {
  createFreshSheet,
  createRemnantSheet,
  listAvailableRemnants,
  markSheetConsumed,
  type SheetRow,
} from '../db/repositories/instances'
import type { CutLine } from '../../features/nesting/nestEditorStore'
import type { NestProgress } from '../nest-engine/nestBridge'
import {
  computeRemnantWithCutLines,
  remnantBoundaryJson,
} from '../geometry/remnant'
import type { SheetOption } from '../../features/inventory/sheetOptions'
import { sheetRowToOption } from '../../features/inventory/sheetOptions'

export interface AutoFinalizeResult {
  remnantSaved?: { widthMm: number; heightMm: number; areaMm2: number; serialNumber?: string }
}

export interface RemnantOverride {
  widthMm: number
  heightMm: number
}

/** Mark the used sheet consumed and optionally save a remnant with calculated or user-edited dimensions. */
export function finalizeNestInventory(
  db: DbHandle,
  instanceId: string,
  usedSheetId: string,
  material: string,
  thicknessMm: number,
  nestResult: NestProgress,
  cutLines: CutLine[] = [],
  remnantOverride?: RemnantOverride | null,
): AutoFinalizeResult {
  markSheetConsumed(db, usedSheetId)

  if (remnantOverride === null) return {}

  const calculated = computeRemnantWithCutLines(
    nestResult.sheetWidthMm,
    nestResult.sheetHeightMm,
    nestResult.placements,
    cutLines,
  )

  let offcut = calculated
  if (remnantOverride && calculated) {
    offcut = {
      ...calculated,
      widthMm: remnantOverride.widthMm,
      heightMm: remnantOverride.heightMm,
      areaMm2: remnantOverride.widthMm * remnantOverride.heightMm,
    }
  }

  if (!offcut || offcut.widthMm <= 0 || offcut.heightMm <= 0) return {}

  const remnantSheet = createRemnantSheet(
    db,
    usedSheetId,
    instanceId,
    material,
    thicknessMm,
    remnantBoundaryJson(offcut),
    offcut.areaMm2,
  )

  return {
    remnantSaved: {
      widthMm: offcut.widthMm,
      heightMm: offcut.heightMm,
      areaMm2: offcut.areaMm2,
      serialNumber: remnantSheet.serial_number ?? undefined,
    },
  }
}

/** @deprecated Use finalizeNestInventory for user-confirmed remnant dimensions. */
export function autoFinalizeNestSheets(
  db: DbHandle,
  instanceId: string,
  usedSheetId: string,
  material: string,
  thicknessMm: number,
  nestResult: NestProgress,
  cutLines: CutLine[] = [],
): AutoFinalizeResult {
  return finalizeNestInventory(
    db,
    instanceId,
    usedSheetId,
    material,
    thicknessMm,
    nestResult,
    cutLines,
  )
}

export function resolveUsedSheetRecord(
  db: DbHandle,
  selection: SheetOption,
  material: string,
  thicknessMm: number,
): SheetRow {
  if ((selection.kind === 'remnant' || selection.kind === 'fresh') && selection.dbSheetId) {
    const existing = db.getOne<SheetRow>('SELECT * FROM sheets WHERE id = ?', [selection.dbSheetId])
    if (existing) return existing
  }
  return createFreshSheet(db, material, thicknessMm, selection.widthMm, selection.heightMm)
}

export function listRemnantOptionsForJob(
  db: DbHandle,
  material: string,
  thicknessMm: number,
): SheetOption[] {
  return listAvailableRemnants(db)
    .filter((row) => row.material === material && row.thickness_mm === thicknessMm)
    .map(sheetRowToOption)
    .sort((a, b) => sheetArea(a.widthMm, a.heightMm) - sheetArea(b.widthMm, b.heightMm))
}

function sheetArea(widthMm: number, heightMm: number): number {
  return widthMm * heightMm
}

export function countAvailableRemnants(
  db: DbHandle,
  material: string,
  thicknessMm: number,
): number {
  return listRemnantOptionsForJob(db, material, thicknessMm).length
}
