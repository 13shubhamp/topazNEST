/** Millimeter geometry types — bottom-left origin, +X right, +Y up */

export interface Point2d {
  x: number
  y: number
}

export interface Polyline {
  points: Point2d[]
  closed: boolean
}

export interface PartGeometry {
  outer: Polyline
  holes: Polyline[]
}

export interface Bounds {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

export interface SheetBoundary {
  widthMm: number
  heightMm: number
  /** Closed polygon; if omitted, rectangular sheet */
  outline?: Polyline
}

export const MACHINE_BED = {
  widthMm: 2500,
  heightMm: 6500,
} as const

export const TOLERANCE_MM = 0.1

export function boundsFromPoints(points: Point2d[]): Bounds {
  if (points.length === 0) {
    return { minX: 0, minY: 0, maxX: 0, maxY: 0 }
  }
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const p of points) {
    minX = Math.min(minX, p.x)
    minY = Math.min(minY, p.y)
    maxX = Math.max(maxX, p.x)
    maxY = Math.max(maxY, p.y)
  }
  return { minX, minY, maxX, maxY }
}

export function boundsFromGeometry(geometry: PartGeometry): Bounds {
  return boundsFromPoints(geometry.outer.points)
}

export function polygonArea(points: Point2d[]): number {
  if (points.length < 3) return 0
  let sum = 0
  for (let i = 0; i < points.length; i++) {
    const a = points[i]
    const b = points[(i + 1) % points.length]
    sum += a.x * b.y - b.x * a.y
  }
  return Math.abs(sum) / 2
}

export function rectangularSheetBoundary(widthMm: number, heightMm: number): Polyline {
  return {
    closed: true,
    points: [
      { x: 0, y: 0 },
      { x: widthMm, y: 0 },
      { x: widthMm, y: heightMm },
      { x: 0, y: heightMm },
    ],
  }
}

export function translatePoints(points: Point2d[], dx: number, dy: number): Point2d[] {
  return points.map((p) => ({ x: p.x + dx, y: p.y + dy }))
}

export function rotatePoints(points: Point2d[], angleDeg: number, origin: Point2d): Point2d[] {
  const rad = (angleDeg * Math.PI) / 180
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)
  return points.map((p) => {
    const ox = p.x - origin.x
    const oy = p.y - origin.y
    return {
      x: origin.x + ox * cos - oy * sin,
      y: origin.y + ox * sin + oy * cos,
    }
  })
}

/** Round for export only — 0.001 mm precision */
export function roundMm(value: number): number {
  return Math.round(value * 1000) / 1000
}
