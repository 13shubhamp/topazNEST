import type { PartGeometry, Point2d } from '../geometry/types'
import { boundsFromPoints, rotatePoints, translatePoints } from '../geometry/types'
import type { Placement } from './nestBridge'

interface ParsedTransform {
  x: number
  y: number
  rotationDeg: number
}

function parseTransform(transform: string | null): ParsedTransform {
  if (!transform) return { x: 0, y: 0, rotationDeg: 0 }

  const translate = transform.match(/translate\(\s*([-\d.]+)(?:[,\s]+([-\d.]+))?\s*\)/)
  if (translate) {
    const x = parseFloat(translate[1])
    const y = parseFloat(translate[2] ?? '0')
    const rotate = transform.match(/rotate\(\s*([-\d.]+)/)
    return { x, y, rotationDeg: rotate ? parseFloat(rotate[1]) : 0 }
  }

  const matrix = transform.match(/matrix\(\s*([-\d.eE+]+)[,\s]+([-\d.eE+]+)[,\s]+([-\d.eE+]+)[,\s]+([-\d.eE+]+)[,\s]+([-\d.eE+]+)[,\s]+([-\d.eE+]+)\s*\)/)
  if (matrix) {
    const a = parseFloat(matrix[1])
    const b = parseFloat(matrix[2])
    const e = parseFloat(matrix[5])
    const f = parseFloat(matrix[6])
    const rotationDeg = (Math.atan2(b, a) * 180) / Math.PI
    return { x: e, y: f, rotationDeg }
  }

  return { x: 0, y: 0, rotationDeg: 0 }
}

function parsePolygonPoints(attr: string): Point2d[] {
  const nums = attr
    .trim()
    .split(/[\s,]+/)
    .map((n) => parseFloat(n))
  const points: Point2d[] = []
  for (let i = 0; i + 1 < nums.length; i += 2) {
    points.push({ x: nums[i], y: nums[i + 1] })
  }
  return points
}

function applyPlacementTransform(points: Point2d[], t: ParsedTransform): Point2d[] {
  const rotated = rotatePoints(points, t.rotationDeg, { x: 0, y: 0 })
  return translatePoints(rotated, t.x, t.y)
}

/**
 * Extract placed polygons from Sparrow / jagua-rs layout SVG.
 * Returns world-space outer rings in mm (bottom-left origin).
 */
export function parsePlacedPolygonsFromSparrowSvg(svg: string): Point2d[][] {
  if (typeof DOMParser === 'undefined') return []

  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml')
  const polygons: Point2d[][] = []

  for (const element of doc.querySelectorAll('polygon')) {
    const pointsAttr = element.getAttribute('points')
    if (!pointsAttr) continue
    const local = parsePolygonPoints(pointsAttr)
    const t = parseTransform(element.getAttribute('transform'))
    polygons.push(applyPlacementTransform(local, t))
  }

  for (const element of doc.querySelectorAll('path')) {
    const d = element.getAttribute('d')
    if (!d || !/^M/i.test(d)) continue
    const nums = d.match(/-?\d*\.?\d+(?:e[-+]?\d+)?/gi)?.map(Number) ?? []
    if (nums.length < 4) continue
    const local: Point2d[] = [{ x: nums[0], y: nums[1] }]
    for (let i = 2; i + 1 < nums.length; i += 2) {
      local.push({ x: nums[i], y: nums[i + 1] })
    }
    const t = parseTransform(element.getAttribute('transform'))
    polygons.push(applyPlacementTransform(local, t))
  }

  return polygons
}

export function polygonsToPlacements(
  polygons: Point2d[][],
  templates: Array<{ partId: string; label: string; geometry: PartGeometry }>,
  sheetMarginMm: number,
): Placement[] {
  const placements: Placement[] = []

  for (let i = 0; i < polygons.length; i++) {
    const world = polygons[i]
    if (world.length < 3) continue
    const b = boundsFromPoints(world)
    const template = templates[i % templates.length]
    const normalized = {
      outer: { closed: true, points: translatePoints(world, -b.minX, -b.minY) },
      holes: template.geometry.holes,
    }
    placements.push({
      partId: `${template.partId}-${i}`,
      label: template.label,
      x: b.minX + sheetMarginMm,
      y: b.minY + sheetMarginMm,
      rotationDeg: 0,
      geometry: normalized,
    })
  }

  return placements
}
