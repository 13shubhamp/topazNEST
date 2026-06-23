import type { CutLine } from '../../features/nesting/nestEditorStore'
import type { Point2d } from './types'
import { boundsFromGeometry } from './types'
import type { Placement } from '../nest-engine/nestBridge'

export interface RectRemnant {
  x: number
  y: number
  widthMm: number
  heightMm: number
  areaMm2: number
}

export const MIN_REMNANT_EDGE_MM = 100

function rectArea(widthMm: number, heightMm: number): number {
  return widthMm * heightMm
}

function isUsableRemnant(widthMm: number, heightMm: number, minEdge = MIN_REMNANT_EDGE_MM): boolean {
  return widthMm >= minEdge && heightMm >= minEdge
}

function packExtents(
  sheetWidthMm: number,
  sheetHeightMm: number,
  placements: Placement[],
  spacingMm: number,
): { packMaxX: number; packMaxY: number } {
  let packMaxX = spacingMm
  let packMaxY = spacingMm
  for (const placement of placements) {
    const b = boundsFromGeometry(placement.geometry)
    packMaxX = Math.max(packMaxX, b.maxX + placement.x + spacingMm)
    packMaxY = Math.max(packMaxY, b.maxY + placement.y + spacingMm)
  }
  return { packMaxX, packMaxY }
}

/** Largest axis-aligned rectangular offcut for bottom-left row packing. */
export function computeLargestRectRemnant(
  sheetWidthMm: number,
  sheetHeightMm: number,
  placements: Placement[],
  spacingMm = 2,
): RectRemnant | null {
  if (placements.length === 0) {
    return {
      x: 0,
      y: 0,
      widthMm: sheetWidthMm,
      heightMm: sheetHeightMm,
      areaMm2: rectArea(sheetWidthMm, sheetHeightMm),
    }
  }

  const { packMaxX, packMaxY } = packExtents(sheetWidthMm, sheetHeightMm, placements, spacingMm)
  const candidates: RectRemnant[] = []

  const rightWidth = sheetWidthMm - packMaxX
  if (isUsableRemnant(rightWidth, sheetHeightMm)) {
    candidates.push({
      x: packMaxX,
      y: 0,
      widthMm: rightWidth,
      heightMm: sheetHeightMm,
      areaMm2: rectArea(rightWidth, sheetHeightMm),
    })
  }

  const topHeight = sheetHeightMm - packMaxY
  if (isUsableRemnant(sheetWidthMm, topHeight)) {
    candidates.push({
      x: 0,
      y: packMaxY,
      widthMm: sheetWidthMm,
      heightMm: topHeight,
      areaMm2: rectArea(sheetWidthMm, topHeight),
    })
  }

  if (candidates.length === 0) return null
  candidates.sort((a, b) => b.areaMm2 - a.areaMm2)
  return candidates[0]
}

/**
 * Remnant rectangle above/right of placed parts, optionally bounded by user cut lines.
 * Vertical cut (axis x) sets minimum X; horizontal cut (axis y) sets minimum Y.
 */
export function computeRemnantWithCutLines(
  sheetWidthMm: number,
  sheetHeightMm: number,
  placements: Placement[],
  cutLines: CutLine[],
  spacingMm = 2,
): RectRemnant | null {
  if (cutLines.length === 0) {
    return computeLargestRectRemnant(sheetWidthMm, sheetHeightMm, placements, spacingMm)
  }

  const { packMaxX, packMaxY } = packExtents(sheetWidthMm, sheetHeightMm, placements, spacingMm)

  let originX = packMaxX
  let originY = packMaxY

  for (const line of cutLines) {
    if (line.axis === 'x') {
      originX = Math.max(originX, line.positionMm)
    } else {
      originY = Math.max(originY, line.positionMm)
    }
  }

  const widthMm = sheetWidthMm - originX
  const heightMm = sheetHeightMm - originY
  if (!isUsableRemnant(widthMm, heightMm)) return null

  return {
    x: originX,
    y: originY,
    widthMm,
    heightMm,
    areaMm2: rectArea(widthMm, heightMm),
  }
}

export function remnantBoundaryJson(rect: RectRemnant): string {
  return JSON.stringify({
    widthMm: rect.widthMm,
    heightMm: rect.heightMm,
    parentOffsetMm: { x: rect.x, y: rect.y },
    outline: {
      closed: true,
      points: [
        { x: 0, y: 0 },
        { x: rect.widthMm, y: 0 },
        { x: rect.widthMm, y: rect.heightMm },
        { x: 0, y: rect.heightMm },
      ] satisfies Point2d[],
    },
  })
}
