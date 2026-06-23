import type { PartGeometry } from '../geometry/types'
import { boundsFromGeometry, translatePoints } from '../geometry/types'
import { polygonsViolateGap, translatePolygon } from '../geometry/polygonCollision'
import type { Placement } from './nestBridge'

function worldOuter(placement: Placement) {
  return translatePolygon(placement.geometry.outer.points, placement.x, placement.y)
}

function violatesAny(
  outer: ReturnType<typeof worldOuter>,
  selfIndex: number,
  placements: Placement[],
  gap: number,
): boolean {
  for (let i = 0; i < placements.length; i++) {
    if (i === selfIndex) continue
    const otherOuter = worldOuter(placements[i])
    if (polygonsViolateGap(outer, otherOuter, gap)) return true
  }
  return false
}

function fitsSheet(
  geometry: PartGeometry,
  x: number,
  y: number,
  sheetWidthMm: number,
  sheetHeightMm: number,
  margin: number,
): boolean {
  const shifted = {
    ...geometry,
    outer: { ...geometry.outer, points: translatePoints(geometry.outer.points, x, y) },
  }
  const b = boundsFromGeometry(shifted)
  return (
    b.minX >= margin &&
    b.minY >= margin &&
    b.maxX <= sheetWidthMm - margin &&
    b.maxY <= sheetHeightMm - margin
  )
}

/**
 * Slide placements toward bottom-left (Deepnest / SVGnest compaction idea).
 * Improves density after greedy placement without full NFP search.
 */
export function compactPlacements(
  placements: Placement[],
  sheetWidthMm: number,
  sheetHeightMm: number,
  margin: number,
  spacing: number,
): Placement[] {
  const result = placements.map((p) => ({ ...p }))
  const step = Math.max(1, spacing / 2)

  for (let pass = 0; pass < 3; pass++) {
    for (let i = 0; i < result.length; i++) {
      const placement = result[i]
      let { x, y } = placement

      while (true) {
        const trialX = x - step
        const outer = translatePolygon(placement.geometry.outer.points, trialX, y)
        if (
          !fitsSheet(placement.geometry, trialX, y, sheetWidthMm, sheetHeightMm, margin) ||
          violatesAny(outer, i, result, spacing)
        ) {
          break
        }
        x = trialX
      }

      while (true) {
        const trialY = y - step
        const outer = translatePolygon(placement.geometry.outer.points, x, trialY)
        if (
          !fitsSheet(placement.geometry, x, trialY, sheetWidthMm, sheetHeightMm, margin) ||
          violatesAny(outer, i, result, spacing)
        ) {
          break
        }
        y = trialY
      }

      result[i] = { ...placement, x, y }
    }
  }

  return result
}
