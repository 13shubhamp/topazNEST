import type { PartGeometry } from '../../services/geometry/types'
import { polygonArea, rectangularSheetBoundary } from '../../services/geometry/types'

export type PrimitiveShapeKind = 'square' | 'rectangle' | 'triangle'

export type LengthUnit = 'mm' | 'cm' | 'in'

const MM_PER_CM = 10
const MM_PER_IN = 25.4

export function toMillimeters(value: number, unit: LengthUnit): number {
  switch (unit) {
    case 'mm':
      return value
    case 'cm':
      return value * MM_PER_CM
    case 'in':
      return value * MM_PER_IN
  }
}

export function formatLengthMm(mm: number, unit: LengthUnit): string {
  const rounded =
    unit === 'mm' ? Math.round(mm * 10) / 10 : unit === 'cm' ? mm / MM_PER_CM : mm / MM_PER_IN
  const suffix = unit === 'mm' ? 'mm' : unit === 'cm' ? 'cm' : 'in'
  return `${rounded} ${suffix}`
}

export interface PrimitiveShapeParams {
  kind: PrimitiveShapeKind
  unit: LengthUnit
  /** Square side, or triangle base / rectangle width. */
  primary: number
  /** Rectangle height or triangle height. */
  secondary?: number
}

export interface BuiltPrimitiveShape {
  kind: PrimitiveShapeKind
  label: string
  geometry: PartGeometry
  areaMm2: number
}

function closedRectGeometry(widthMm: number, heightMm: number): PartGeometry {
  return {
    outer: rectangularSheetBoundary(widthMm, heightMm),
    holes: [],
  }
}

export function buildPrimitiveShape(params: PrimitiveShapeParams): BuiltPrimitiveShape {
  const primaryMm = toMillimeters(params.primary, params.unit)
  const secondaryMm =
    params.secondary !== undefined ? toMillimeters(params.secondary, params.unit) : undefined

  if (primaryMm <= 0 || (secondaryMm !== undefined && secondaryMm <= 0)) {
    throw new Error('Dimensions must be greater than zero')
  }

  let geometry: PartGeometry
  let label: string

  switch (params.kind) {
    case 'square': {
      geometry = closedRectGeometry(primaryMm, primaryMm)
      label = `Square ${formatLengthMm(primaryMm, params.unit)}`
      break
    }
    case 'rectangle': {
      if (secondaryMm === undefined) throw new Error('Rectangle requires length and width')
      geometry = closedRectGeometry(primaryMm, secondaryMm)
      label = `Rectangle ${formatLengthMm(primaryMm, params.unit)} × ${formatLengthMm(secondaryMm, params.unit)}`
      break
    }
    case 'triangle': {
      if (secondaryMm === undefined) throw new Error('Triangle requires base and height')
      geometry = {
        outer: {
          closed: true,
          points: [
            { x: 0, y: 0 },
            { x: primaryMm, y: 0 },
            { x: 0, y: secondaryMm },
          ],
        },
        holes: [],
      }
      label = `Triangle ${formatLengthMm(primaryMm, params.unit)} × ${formatLengthMm(secondaryMm, params.unit)}`
      break
    }
  }

  const areaMm2 = polygonArea(geometry.outer.points)
  return { kind: params.kind, label, geometry, areaMm2 }
}

/** Minimal SVG for storing generated shapes in source_files. */
export function primitiveShapeToSvg(shape: BuiltPrimitiveShape): string {
  const pts = shape.geometry.outer.points
  const path = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(3)} ${p.y.toFixed(3)}`).join(' ')
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${Math.max(...pts.map((p) => p.x))} ${Math.max(...pts.map((p) => p.y))}">
  <path d="${path} Z" fill="none" stroke="#000"/>
</svg>`
}
