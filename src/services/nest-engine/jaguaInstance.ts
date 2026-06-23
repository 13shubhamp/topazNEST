/**
 * jagua-rs strip-packing instance format (ExtSPInstance).
 * @see https://github.com/JeroenGar/jagua-rs
 * @see https://github.com/JeroenGar/sparroWASM
 */

import { boundsFromGeometry, translatePoints } from '../geometry/types'
import type { PartGeometry } from '../geometry/types'
import type { NestPartInput } from './nestBridge'
import { rotationAngles, type NestLayoutConfig } from './nestConfig'

export interface JaguaShape {
  type: 'simple_polygon'
  data: number[][]
}

export interface JaguaItem {
  id: number
  demand: number
  allowed_orientations: number[]
  shape: JaguaShape
}

export interface JaguaStripInstance {
  name: string
  items: JaguaItem[]
  strip_height: number
}

function normalizeToOrigin(geometry: PartGeometry): PartGeometry {
  const b = boundsFromGeometry(geometry)
  return {
    outer: {
      ...geometry.outer,
      points: translatePoints(geometry.outer.points, -b.minX, -b.minY),
    },
    holes: geometry.holes.map((hole) => ({
      ...hole,
      points: translatePoints(hole.points, -b.minX, -b.minY),
    })),
  }
}

function polygonToJaguaData(points: { x: number; y: number }[]): number[][] {
  return points.map((p) => [roundMm(p.x), roundMm(p.y)])
}

function roundMm(value: number): number {
  return Math.round(value * 1000) / 1000
}

/**
 * Map TopazNEST parts to jagua-rs strip packing JSON for Sparrow / sparroWASM.
 *
 * Fixed sheet (W×H) maps to strip packing with strip_height = usable height.
 * After optimization, strip width must be ≤ usable width for the layout to fit.
 */
export function buildJaguaStripInstance(
  parts: NestPartInput[],
  _sheetWidthMm: number,
  sheetHeightMm: number,
  layout: NestLayoutConfig,
  fillSheet: boolean,
): JaguaStripInstance {
  const margin = layout.sheetMarginMm
  const usableHeight = Math.max(1, sheetHeightMm - margin * 2)
  const orientations = rotationAngles(layout.rotationStepDeg, true)

  const items: JaguaItem[] = parts.map((part, index) => {
    const normalized = normalizeToOrigin(part.geometry)
    const demand = fillSheet
      ? Math.max(part.quantity, 50)
      : Math.max(part.quantity, 1)

    return {
      id: index,
      demand,
      allowed_orientations: part.allowRotation ? orientations : [0],
      shape: {
        type: 'simple_polygon',
        data: polygonToJaguaData(normalized.outer.points),
      },
    }
  })

  return {
    name: 'topaznest-job',
    items,
    strip_height: roundMm(usableHeight),
  }
}

export function maxUsableStripWidth(sheetWidthMm: number, marginMm: number): number {
  return Math.max(1, sheetWidthMm - marginMm * 2)
}

/** Parse strip width from Sparrow SVG title / metadata when present. */
export function parseStripWidthFromSvg(svg: string): number | null {
  const match = svg.match(/strip[_\s-]*width[:\s]*([0-9]+(?:\.[0-9]+)?)/i)
  if (match) return parseFloat(match[1])
  const viewBox = svg.match(/viewBox="[\d.\s-]+\s+([\d.]+)"/)
  if (viewBox) return parseFloat(viewBox[1])
  return null
}

export function stripLayoutFitsSheet(
  stripWidth: number,
  sheetWidthMm: number,
  marginMm: number,
): boolean {
  return stripWidth <= maxUsableStripWidth(sheetWidthMm, marginMm) + 0.5
}
