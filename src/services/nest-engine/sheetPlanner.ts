import type { DbHandle } from '../db/connection'
import {
  listAvailableFreshSheets,
  listAvailableRemnants,
  type SheetRow,
} from '../db/repositories/instances'
import type {
  NestEngine,
  NestOptions,
  NestPartInput,
  NestProgress,
} from '../nest-engine/nestBridge'
import { nestFulfillsOrder, sheetArea } from '../nest-engine/nestFulfillment'
import { FRESH_SHEET_PRESETS } from '../../features/inventory/sheetCatalog'
import type { SheetOption } from '../../features/inventory/sheetOptions'
import { sheetRowToOption } from '../../features/inventory/sheetOptions'

export interface SheetSelectionResult {
  sheet: SheetOption
  result: NestProgress
  autoSelected: boolean
  triedRemnantFirst: boolean
}

function presetsForMaterial(material: string, thicknessMm: number): SheetOption[] {
  return FRESH_SHEET_PRESETS.filter(
    (preset) => preset.material === material && preset.thicknessMm === thicknessMm,
  )
    .map((preset) => ({
      id: preset.id,
      label: preset.label,
      widthMm: preset.widthMm,
      heightMm: preset.heightMm,
      material: preset.material,
      thicknessMm: preset.thicknessMm,
      kind: 'preset' as const,
    }))
    .sort((a, b) => sheetArea(a.widthMm, a.heightMm) - sheetArea(b.widthMm, b.heightMm))
}

/** Remnants first, then CSV fresh stock — smallest fitting sheet preferred. Presets are fallback templates only. */
export function buildSheetCandidates(db: DbHandle, material: string, thicknessMm: number): SheetOption[] {
  const remnants = listAvailableRemnants(db)
    .filter((row) => row.material === material && row.thickness_mm === thicknessMm)
    .map((row: SheetRow) => sheetRowToOption(row))

  const freshStock = listAvailableFreshSheets(db)
    .filter((row) => row.material === material && row.thickness_mm === thicknessMm)
    .map((row: SheetRow) => sheetRowToOption(row))

  return [
    ...remnants.sort((a, b) => sheetArea(a.widthMm, a.heightMm) - sheetArea(b.widthMm, b.heightMm)),
    ...freshStock.sort((a, b) => sheetArea(a.widthMm, a.heightMm) - sheetArea(b.widthMm, b.heightMm)),
  ]
}

function fallbackPreset(material: string, thicknessMm: number): SheetOption {
  const presets = presetsForMaterial(material, thicknessMm)
  if (presets.length > 0) {
    return presets[presets.length - 1]
  }
  const defaultPreset = FRESH_SHEET_PRESETS[0]
  return {
    id: defaultPreset.id,
    label: defaultPreset.label,
    widthMm: defaultPreset.widthMm,
    heightMm: defaultPreset.heightMm,
    material: defaultPreset.material,
    thicknessMm: defaultPreset.thicknessMm,
    kind: 'preset',
  }
}

export async function planSheetAndNest(
  db: DbHandle,
  material: string,
  thicknessMm: number,
  inputs: NestPartInput[],
  engine: NestEngine,
  options: NestOptions,
  onProgress: (progress: NestProgress) => void,
  signal?: AbortSignal,
): Promise<SheetSelectionResult> {
  const candidates = buildSheetCandidates(db, material, thicknessMm)
  const triedRemnantFirst = candidates.some((c) => c.kind === 'remnant')

  for (const sheet of candidates) {
    const result = await engine.nest(
      inputs,
      sheet.widthMm,
      sheet.heightMm,
      onProgress,
      signal,
      options,
    )
    if (nestFulfillsOrder(result, inputs)) {
      onProgress(result)
      return {
        sheet,
        result,
        autoSelected: true,
        triedRemnantFirst,
      }
    }
  }

  const fallback = fallbackPreset(material, thicknessMm)
  const result = await engine.nest(
    inputs,
    fallback.widthMm,
    fallback.heightMm,
    onProgress,
    signal,
    options,
  )

  return {
    sheet: fallback,
    result,
    autoSelected: true,
    triedRemnantFirst,
  }
}

export function describeSelectedSheet(sheet: SheetOption): string {
  if (sheet.serialNumber) {
    const kind = sheet.kind === 'remnant' ? 'Remnant' : sheet.kind === 'fresh' ? 'Stock' : 'Sheet'
    return `${sheet.serialNumber} (${kind} ${Math.round(sheet.widthMm)}×${Math.round(sheet.heightMm)} mm)`
  }
  if (sheet.kind === 'remnant') {
    return `Remnant ${Math.round(sheet.widthMm)}×${Math.round(sheet.heightMm)} mm`
  }
  return `Fresh sheet ${Math.round(sheet.widthMm)}×${Math.round(sheet.heightMm)} mm`
}

/** Nest on a fixed sheet (e.g. re-nest onto a job already reserved in the queue). */
export async function nestOnSheet(
  sheet: SheetOption,
  inputs: NestPartInput[],
  engine: NestEngine,
  options: NestOptions,
  onProgress: (progress: NestProgress) => void,
  signal?: AbortSignal,
): Promise<SheetSelectionResult> {
  const result = await engine.nest(
    inputs,
    sheet.widthMm,
    sheet.heightMm,
    onProgress,
    signal,
    options,
  )
  onProgress(result)
  return {
    sheet,
    result,
    autoSelected: false,
    triedRemnantFirst: sheet.kind === 'remnant',
  }
}
