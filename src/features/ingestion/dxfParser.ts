import type { Point2d, Polyline } from '../../services/geometry/types'
import {
  boundsFromPoints,
  polygonArea,
} from '../../services/geometry/types'
import type { PartParseResult, ParsedPart, ParseWarning } from './partTypes'

interface DxfPair {
  code: number
  value: string
}

interface RawContour {
  poly: Polyline
  layer: 'cut' | 'mark'
  label: string
}

function parseDxfPairs(text: string): DxfPair[] {
  const lines = text.split(/\r?\n/)
  const pairs: DxfPair[] = []
  for (let i = 0; i + 1 < lines.length; i += 2) {
    const code = Number.parseInt(lines[i].trim(), 10)
    if (Number.isNaN(code)) continue
    pairs.push({ code, value: lines[i + 1].trim() })
  }
  return pairs
}

function detectLayer(layerName: string): 'cut' | 'mark' {
  const label = layerName.toLowerCase()
  if (label.includes('mark') || label.includes('engrave')) return 'mark'
  if (label.includes('sheet') || label.includes('border')) return 'mark'
  return 'cut'
}

function circleToPolyline(center: Point2d, radius: number, segments = 32): Polyline {
  const points: Point2d[] = []
  for (let i = 0; i < segments; i++) {
    const angle = (2 * Math.PI * i) / segments
    points.push({
      x: center.x + radius * Math.cos(angle),
      y: center.y + radius * Math.sin(angle),
    })
  }
  return { closed: true, points }
}

function contoursToParts(contours: RawContour[], warnings: ParseWarning[]): ParsedPart[] {
  const withArea = contours.map((c, idx) => ({
    ...c,
    idx,
    area: polygonArea(c.poly.points),
    bounds: boundsFromPoints(c.poly.points),
  }))
  withArea.sort((a, b) => b.area - a.area)

  const parts: ParsedPart[] = []
  const used = new Set<number>()

  for (let i = 0; i < withArea.length; i++) {
    if (used.has(i)) continue
    const outer = withArea[i]
    if (!outer.poly.closed || outer.area < 0.01) continue

    const holes: Polyline[] = []
    for (let j = i + 1; j < withArea.length; j++) {
      if (used.has(j)) continue
      const candidate = withArea[j]
      if (!candidate.poly.closed) continue
      const b = candidate.bounds
      const o = outer.bounds
      if (
        b.minX >= o.minX &&
        b.maxX <= o.maxX &&
        b.minY >= o.minY &&
        b.maxY <= o.maxY &&
        candidate.area < outer.area
      ) {
        holes.push(candidate.poly)
        used.add(j)
      }
    }
    used.add(i)

    parts.push({
      id: outer.label,
      label: outer.label,
      layer: outer.layer,
      geometry: { outer: outer.poly, holes },
      areaMm2: outer.area - holes.reduce((s, h) => s + polygonArea(h.points), 0),
      material: '',
      thicknessMm: 0,
    })
  }

  if (parts.length === 0 && contours.length > 0) {
    warnings.push({ code: 'NO_CLOSED', message: 'No closed contours found in DXF' })
  }

  return parts
}

function readEntities(pairs: DxfPair[]): RawContour[] {
  const contours: RawContour[] = []
  let inEntities = false
  let entityIndex = 0

  for (let i = 0; i < pairs.length; i++) {
    const pair = pairs[i]
    if (pair.code === 0 && pair.value === 'SECTION') {
      const next = pairs[i + 1]
      inEntities = next?.code === 2 && next.value === 'ENTITIES'
      continue
    }
    if (pair.code === 0 && pair.value === 'ENDSEC' && inEntities) {
      inEntities = false
      continue
    }
    if (!inEntities || pair.code !== 0) continue

    const type = pair.value
    if (type === 'LWPOLYLINE') {
      let layer = '0'
      let closed = false
      let vertexCount = 0
      const points: Point2d[] = []
      let j = i + 1
      for (; j < pairs.length; j++) {
        const p = pairs[j]
        if (p.code === 0) break
        if (p.code === 8) layer = p.value
        if (p.code === 70) closed = (Number.parseInt(p.value, 10) & 1) === 1
        if (p.code === 90) vertexCount = Number.parseInt(p.value, 10)
        if (p.code === 10) {
          const x = Number.parseFloat(p.value)
          const yCode = pairs[j + 1]
          if (yCode?.code === 20) {
            points.push({ x, y: Number.parseFloat(yCode.value) })
            j++
          }
        }
      }
      if (points.length >= 2 && (closed || points.length >= 3)) {
        entityIndex++
        contours.push({
          poly: { closed: closed || points.length >= 3, points },
          layer: detectLayer(layer),
          label: `${layer || 'poly'}-${entityIndex}`,
        })
      }
      i = j - 1
      continue
    }

    if (type === 'LINE') {
      let layer = '0'
      let x1 = 0
      let y1 = 0
      let x2 = 0
      let y2 = 0
      let j = i + 1
      for (; j < pairs.length; j++) {
        const p = pairs[j]
        if (p.code === 0) break
        if (p.code === 8) layer = p.value
        if (p.code === 10) x1 = Number.parseFloat(p.value)
        if (p.code === 20) y1 = Number.parseFloat(p.value)
        if (p.code === 11) x2 = Number.parseFloat(p.value)
        if (p.code === 21) y2 = Number.parseFloat(p.value)
      }
      entityIndex++
      contours.push({
        poly: { closed: false, points: [{ x: x1, y: y1 }, { x: x2, y: y2 }] },
        layer: detectLayer(layer),
        label: `${layer || 'line'}-${entityIndex}`,
      })
      i = j - 1
      continue
    }

    if (type === 'CIRCLE') {
      let layer = '0'
      let cx = 0
      let cy = 0
      let radius = 0
      let j = i + 1
      for (; j < pairs.length; j++) {
        const p = pairs[j]
        if (p.code === 0) break
        if (p.code === 8) layer = p.value
        if (p.code === 10) cx = Number.parseFloat(p.value)
        if (p.code === 20) cy = Number.parseFloat(p.value)
        if (p.code === 40) radius = Number.parseFloat(p.value)
      }
      if (radius > 0) {
        entityIndex++
        contours.push({
          poly: circleToPolyline({ x: cx, y: cy }, radius),
          layer: detectLayer(layer),
          label: `${layer || 'circle'}-${entityIndex}`,
        })
      }
      i = j - 1
    }
  }

  return contours
}

export function parseDxf(dxfText: string): PartParseResult {
  const warnings: ParseWarning[] = []
  const pairs = parseDxfPairs(dxfText)

  if (pairs.length === 0) {
    throw new Error('Invalid DXF: empty file')
  }

  const insunits = pairs.find((p) => p.code === 9 && p.value === '$INSUNITS')
  const insunitsIdx = pairs.indexOf(insunits!)
  const unitsCode = insunitsIdx >= 0 ? pairs[insunitsIdx + 1] : undefined
  if (unitsCode && unitsCode.code === 70 && unitsCode.value !== '4') {
    warnings.push({
      code: 'UNIT_ASSUMED',
      message: 'DXF units assumed to be millimeters — confirm scale if incorrect',
    })
  }

  const rawContours = readEntities(pairs).filter((c) => c.layer === 'cut')
  if (rawContours.length === 0) {
    warnings.push({ code: 'NO_GEOMETRY', message: 'No supported cut geometry found in DXF' })
    return { parts: [], warnings }
  }

  const parts = contoursToParts(rawContours, warnings)
  return { parts, warnings }
}
