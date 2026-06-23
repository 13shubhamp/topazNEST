import type { PartGeometry } from '../geometry/types'
import type { NestPartInput, Placement } from './nestBridge'
import type { ParsedPart } from '../../features/ingestion/partTypes'
import { templatePartIdFromPlacement } from '../geometry/placementEdit'

export const FIXED_PART_ID_SEP = '__fixed__'

export interface FixedOrientation {
  geometry: PartGeometry
  rotationDeg: number
}

export function fixedPartInputId(templateId: string, slotIndex: number): string {
  return `${templateId}${FIXED_PART_ID_SEP}${slotIndex}`
}

export function isFixedOrientPartId(partId: string): boolean {
  return partId.includes(FIXED_PART_ID_SEP)
}

/** Nest input id from a placement id (`uuid-2` → `uuid`, `uuid__fixed__0-0` → `uuid__fixed__0`). */
export function nestInputPartIdFromPlacement(placementPartId: string): string {
  return placementPartId.replace(/-(\d+)$/, '')
}

/** How many sheet instances exist per nest input id in a layout. */
export function countPlacementsByNestInputId(placements: Placement[]): Map<string, number> {
  const counts = new Map<string, number>()
  for (const placement of placements) {
    const inputId = nestInputPartIdFromPlacement(placement.partId)
    counts.set(inputId, (counts.get(inputId) ?? 0) + 1)
  }
  return counts
}

/** Rotatable instance count for a template part (excludes `__fixed__` virtual inputs). */
export function countRotatablePlacementsForTemplate(
  placements: Placement[],
  templatePartId: string,
): number {
  return placements.filter((placement) => {
    const inputId = nestInputPartIdFromPlacement(placement.partId)
    if (isFixedOrientPartId(inputId)) return false
    return templatePartIdFromPlacement(placement.partId) === templatePartId
  }).length
}

/** Expand parts into nest inputs, splitting fixed-orientation instances from rotatable copies. */
export function buildNestInputsWithFixedOrientations(
  parts: ParsedPart[],
  quantities: Record<string, number>,
  fixedByTemplate: Record<string, FixedOrientation[]>,
  spacingMm: number,
  fillSheet: boolean,
): NestPartInput[] {
  const inputs: NestPartInput[] = []

  for (const p of parts) {
    const fixed = (fixedByTemplate[p.id] ?? []).filter((fo) => fo.rotationDeg !== 0)
    const baseQty = quantities[p.id] ?? 1

    fixed.forEach((fo, i) => {
      inputs.push({
        partId: fixedPartInputId(p.id, i),
        label: p.label,
        geometry: fo.geometry,
        quantity: 1,
        allowRotation: false,
        spacingMm,
      })
    })

    const rotatableQty = fillSheet ? baseQty : Math.max(0, baseQty - fixed.length)

    if (fillSheet || rotatableQty > 0) {
      inputs.push({
        partId: p.id,
        label: p.label,
        geometry: p.geometry,
        quantity: rotatableQty > 0 ? rotatableQty : baseQty,
        allowRotation: true,
        spacingMm,
      })
    }
  }

  return inputs
}
