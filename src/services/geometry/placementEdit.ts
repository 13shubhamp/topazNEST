import type { Placement } from '../nest-engine/nestBridge'
import type { PartGeometry, Point2d } from './types'
import { boundsFromGeometry, rotatePoints, translatePoints } from './types'

function translateGeometry(geometry: PartGeometry, dx: number, dy: number): PartGeometry {
  return {
    outer: { ...geometry.outer, points: translatePoints(geometry.outer.points, dx, dy) },
    holes: geometry.holes.map((hole) => ({
      ...hole,
      points: translatePoints(hole.points, dx, dy),
    })),
  }
}

function rotateGeometry(geometry: PartGeometry, angleDeg: number, origin: Point2d): PartGeometry {
  return {
    outer: {
      ...geometry.outer,
      points: rotatePoints(geometry.outer.points, angleDeg, origin),
    },
    holes: geometry.holes.map((hole) => ({
      ...hole,
      points: rotatePoints(hole.points, angleDeg, origin),
    })),
  }
}

function normalizeGeometry(geometry: PartGeometry): PartGeometry {
  const bounds = boundsFromGeometry(geometry)
  return translateGeometry(geometry, -bounds.minX, -bounds.minY)
}

const FIXED_PART_ID_SEP = '__fixed__'

/** Template part id from a placement id like `uuid-3` or `uuid__fixed__0-0` → `uuid`. */
export function templatePartIdFromPlacement(placementPartId: string): string {
  const withoutIndex = placementPartId.replace(/-(\d+)$/, '')
  if (withoutIndex.includes(FIXED_PART_ID_SEP)) {
    return withoutIndex.split(FIXED_PART_ID_SEP)[0]
  }
  return withoutIndex
}

/** Rotate a placed part to an absolute angle (0–360), keeping its center fixed on the sheet. */
export function rotatePlacementToAngle(placement: Placement, targetRotationDeg: number): Placement {
  const normalized = ((targetRotationDeg % 360) + 360) % 360
  if (normalized === placement.rotationDeg) return placement

  const bounds = boundsFromGeometry(placement.geometry)
  const center: Point2d = {
    x: (bounds.minX + bounds.maxX) / 2,
    y: (bounds.minY + bounds.maxY) / 2,
  }
  const centerWorld: Point2d = {
    x: placement.x + center.x,
    y: placement.y + center.y,
  }

  const delta = normalized - placement.rotationDeg
  const rotated = rotateGeometry(placement.geometry, delta, center)
  const normalizedGeometry = normalizeGeometry(rotated)
  const nextBounds = boundsFromGeometry(normalizedGeometry)
  const nextCenter: Point2d = {
    x: (nextBounds.minX + nextBounds.maxX) / 2,
    y: (nextBounds.minY + nextBounds.maxY) / 2,
  }

  return {
    ...placement,
    rotationDeg: normalized,
    geometry: normalizedGeometry,
    x: centerWorld.x - nextCenter.x,
    y: centerWorld.y - nextCenter.y,
  }
}

export function clampPlacementToSheet(placement: Placement, sheetWidthMm: number, sheetHeightMm: number): Placement {
  const bounds = boundsFromGeometry(placement.geometry)
  const x = Math.max(-bounds.minX, Math.min(sheetWidthMm - bounds.maxX, placement.x))
  const y = Math.max(-bounds.minY, Math.min(sheetHeightMm - bounds.maxY, placement.y))
  return { ...placement, x, y }
}
