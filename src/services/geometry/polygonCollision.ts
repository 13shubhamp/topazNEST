/**
 * Polygon collision helpers (gap + intersection).
 * Production-grade collision belongs in jagua-rs: https://github.com/JeroenGar/jagua-rs
 * Used by our hybrid heuristic fallback; Sparrow WASM uses jagua-rs natively.
 */
import type { Point2d } from './types'

function cross(ax: number, ay: number, bx: number, by: number): number {
  return ax * by - ay * bx
}

function dot(ax: number, ay: number, bx: number, by: number): number {
  return ax * bx + ay * by
}

function segmentDistanceSquared(a: Point2d, b: Point2d, c: Point2d, d: Point2d): number {
  const abx = b.x - a.x
  const aby = b.y - a.y
  const cdx = d.x - c.x
  const cdy = d.y - c.y
  const acx = c.x - a.x
  const acy = c.y - a.y

  const denom = abx * cdy - aby * cdx
  if (Math.abs(denom) > 1e-9) {
    const t = (acx * cdy - acy * cdx) / denom
    const u = (acx * aby - acy * abx) / denom
    if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return 0
  }

  const candidates = [
  pointToSegmentDistanceSquared(a, c, d),
    pointToSegmentDistanceSquared(b, c, d),
    pointToSegmentDistanceSquared(c, a, b),
    pointToSegmentDistanceSquared(d, a, b),
  ]
  return Math.min(...candidates)
}

function pointToSegmentDistanceSquared(p: Point2d, a: Point2d, b: Point2d): number {
  const abx = b.x - a.x
  const aby = b.y - a.y
  const apx = p.x - a.x
  const apy = p.y - a.y
  const abLenSq = abx * abx + aby * aby
  if (abLenSq < 1e-12) {
    const dx = p.x - a.x
    const dy = p.y - a.y
    return dx * dx + dy * dy
  }
  const t = Math.max(0, Math.min(1, dot(apx, apy, abx, aby) / abLenSq))
  const cx = a.x + abx * t
  const cy = a.y + aby * t
  const dx = p.x - cx
  const dy = p.y - cy
  return dx * dx + dy * dy
}

export function pointInPolygon(point: Point2d, polygon: Point2d[]): boolean {
  let inside = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const pi = polygon[i]
    const pj = polygon[j]
    const intersects =
      pi.y > point.y !== pj.y > point.y &&
      point.x < ((pj.x - pi.x) * (point.y - pi.y)) / (pj.y - pi.y + 1e-12) + pi.x
    if (intersects) inside = !inside
  }
  return inside
}

function segmentsIntersect(a: Point2d, b: Point2d, c: Point2d, d: Point2d): boolean {
  const abx = b.x - a.x
  const aby = b.y - a.y
  const cdx = d.x - c.x
  const cdy = d.y - c.y
  const acx = c.x - a.x
  const acy = c.y - a.y
  const denom = cross(abx, aby, cdx, cdy)
  if (Math.abs(denom) < 1e-9) return false
  const t = cross(acx, acy, cdx, cdy) / denom
  const u = cross(acx, acy, abx, aby) / denom
  return t >= 0 && t <= 1 && u >= 0 && u <= 1
}

/** True when polygons share interior or boundary. */
export function polygonsIntersect(a: Point2d[], b: Point2d[]): boolean {
  if (a.length < 3 || b.length < 3) return false

  for (let i = 0; i < a.length; i++) {
    const a0 = a[i]
    const a1 = a[(i + 1) % a.length]
    for (let j = 0; j < b.length; j++) {
      const b0 = b[j]
      const b1 = b[(j + 1) % b.length]
      if (segmentsIntersect(a0, a1, b0, b1)) return true
    }
  }

  if (pointInPolygon(a[0], b) || pointInPolygon(b[0], a)) return true
  return false
}

/** Minimum edge distance between two simple polygons (0 if overlapping). */
export function polygonMinDistance(a: Point2d[], b: Point2d[]): number {
  if (polygonsIntersect(a, b)) return 0

  let minSq = Infinity
  for (let i = 0; i < a.length; i++) {
    const a0 = a[i]
    const a1 = a[(i + 1) % a.length]
    for (let j = 0; j < b.length; j++) {
      const b0 = b[j]
      const b1 = b[(j + 1) % b.length]
      minSq = Math.min(minSq, segmentDistanceSquared(a0, a1, b0, b1))
    }
  }
  return Math.sqrt(minSq)
}

export function polygonsViolateGap(a: Point2d[], b: Point2d[], gapMm: number): boolean {
  if (gapMm <= 0) return polygonsIntersect(a, b)
  return polygonMinDistance(a, b) < gapMm - 1e-6
}

export function translatePolygon(points: Point2d[], dx: number, dy: number): Point2d[] {
  return points.map((p) => ({ x: p.x + dx, y: p.y + dy }))
}
