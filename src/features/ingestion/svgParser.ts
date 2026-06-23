import type { Point2d, Polyline } from '../../services/geometry/types'
import { boundsFromPoints, polygonArea } from '../../services/geometry/types'
import { detectSvgScale, svgToMm } from '../../services/geometry/transforms'
import type { ParsedPart, ParseWarning, PartParseResult } from './partTypes'

export type { ParsedPart, ParseWarning } from './partTypes'

export interface SvgParseResult extends PartParseResult {
  viewBox: { width: number; height: number }
  scaleToMm: number
}

function parsePathD(d: string): Point2d[] {
  const tokens = d.match(/[a-zA-Z]|-?\d*\.?\d+(?:e[-+]?\d+)?/g) ?? []
  const points: Point2d[] = []
  let i = 0
  let cmd = ''
  let cx = 0
  let cy = 0
  let sx = 0
  let sy = 0

  const readNum = () => parseFloat(tokens[i++])

  const cubicBezier = (p0: Point2d, p1: Point2d, p2: Point2d, p3: Point2d, t: number): Point2d => {
    const u = 1 - t
    return {
      x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x,
      y: u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y,
    }
  }

  while (i < tokens.length) {
    if (/[a-zA-Z]/.test(tokens[i])) {
      cmd = tokens[i++]
    }

    switch (cmd) {
      case 'M':
      case 'm': {
        const x = readNum()
        const y = readNum()
        if (cmd === 'm') {
          cx += x
          cy += y
        } else {
          cx = x
          cy = y
        }
        sx = cx
        sy = cy
        points.push({ x: cx, y: cy })
        cmd = cmd === 'm' ? 'l' : 'L'
        break
      }
      case 'L':
      case 'l': {
        const x = readNum()
        const y = readNum()
        cx = cmd === 'l' ? cx + x : x
        cy = cmd === 'l' ? cy + y : y
        points.push({ x: cx, y: cy })
        break
      }
      case 'H':
      case 'h': {
        const x = readNum()
        cx = cmd === 'h' ? cx + x : x
        points.push({ x: cx, y: cy })
        break
      }
      case 'V':
      case 'v': {
        const y = readNum()
        cy = cmd === 'v' ? cy + y : y
        points.push({ x: cx, y: cy })
        break
      }
      case 'C':
      case 'c': {
        const x1 = readNum()
        const y1 = readNum()
        const x2 = readNum()
        const y2 = readNum()
        const x = readNum()
        const y = readNum()
        const p0 = { x: cx, y: cy }
        const p1 =
          cmd === 'c'
            ? { x: cx + x1, y: cy + y1 }
            : { x: x1, y: y1 }
        const p2 =
          cmd === 'c'
            ? { x: cx + x2, y: cy + y2 }
            : { x: x2, y: y2 }
        const p3 = cmd === 'c' ? { x: cx + x, y: cy + y } : { x, y }
        for (let t = 0.05; t <= 1; t += 0.05) {
          points.push(cubicBezier(p0, p1, p2, p3, t))
        }
        cx = p3.x
        cy = p3.y
        break
      }
      case 'Z':
      case 'z':
        cx = sx
        cy = sy
        break
      default:
        // Skip unsupported commands by consuming remaining numbers for this command
        while (i < tokens.length && !/[a-zA-Z]/.test(tokens[i])) i++
        break
    }
  }

  return points
}

function samplePathD(d: string, svg: SVGSVGElement): Point2d[] {
  const path = svg.ownerDocument.createElementNS('http://www.w3.org/2000/svg', 'path')
  path.setAttribute('d', d)
  svg.appendChild(path)

  try {
    if (typeof path.getTotalLength === 'function') {
      const length = path.getTotalLength()
      if (length > 0) {
        const segments = Math.min(256, Math.max(16, Math.ceil(length / 8)))
        const points: Point2d[] = []
        for (let i = 0; i <= segments; i++) {
          const pt = path.getPointAtLength((length * i) / segments)
          points.push({ x: pt.x, y: pt.y })
        }
        return points
      }
    }
  } finally {
    path.remove()
  }

  return parsePathD(d)
}

function isClosed(points: Point2d[], tolerance = 0.01): boolean {
  if (points.length < 3) return false
  const first = points[0]
  const last = points[points.length - 1]
  return Math.hypot(first.x - last.x, first.y - last.y) < tolerance
}

function toMmPolyline(
  points: Point2d[],
  viewBoxHeight: number,
  scaleToMm: number,
  closed: boolean,
): Polyline {
  const mmPoints = points.map((p) => svgToMm(p, viewBoxHeight, scaleToMm))
  return { points: mmPoints, closed }
}

function parseRect(el: Element, vbH: number, scale: number): Polyline {
  const x = parseFloat(el.getAttribute('x') ?? '0')
  const y = parseFloat(el.getAttribute('y') ?? '0')
  const w = parseFloat(el.getAttribute('width') ?? '0')
  const h = parseFloat(el.getAttribute('height') ?? '0')
  const pts = [
    { x, y },
    { x: x + w, y },
    { x: x + w, y: y + h },
    { x, y: y + h },
  ]
  return toMmPolyline(pts, vbH, scale, true)
}

function parseCircle(el: Element, vbH: number, scale: number, segments = 32): Polyline {
  const cx = parseFloat(el.getAttribute('cx') ?? '0')
  const cy = parseFloat(el.getAttribute('cy') ?? '0')
  const r = parseFloat(el.getAttribute('r') ?? '0')
  const pts: Point2d[] = []
  for (let i = 0; i < segments; i++) {
    const a = (2 * Math.PI * i) / segments
    pts.push({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) })
  }
  return toMmPolyline(pts, vbH, scale, true)
}

function parsePolygon(el: Element, vbH: number, scale: number): Polyline {
  const raw = el.getAttribute('points') ?? ''
  const nums = raw.trim().split(/[\s,]+/).map(parseFloat)
  const pts: Point2d[] = []
  for (let i = 0; i + 1 < nums.length; i += 2) {
    pts.push({ x: nums[i], y: nums[i + 1] })
  }
  return toMmPolyline(pts, vbH, scale, true)
}

function detectLayer(el: Element): 'cut' | 'mark' {
  const cls = (el.getAttribute('class') ?? '').toLowerCase()
  const id = (el.getAttribute('id') ?? '').toLowerCase()
  const label = `${cls} ${id}`
  if (label.includes('mark') || label.includes('engrave')) return 'mark'
  return 'cut'
}

export function parseSvg(svgText: string): SvgParseResult {
  const warnings: ParseWarning[] = []
  const parser = new DOMParser()
  const doc = parser.parseFromString(svgText, 'image/svg+xml')
  const parseError = doc.querySelector('parsererror')
  if (parseError) {
    throw new Error('Invalid SVG: parser error')
  }

  const svg = doc.querySelector('svg') as SVGSVGElement | null
  if (!svg) {
    throw new Error('Invalid SVG: missing <svg> root')
  }

  const vb = svg.getAttribute('viewBox')?.split(/\s+/).map(parseFloat)
  const viewBoxWidth = vb?.[2] ?? parseFloat(svg.getAttribute('width') ?? '100')
  const viewBoxHeight = vb?.[3] ?? parseFloat(svg.getAttribute('height') ?? '100')

  const { scaleToMm, unitWarning } = detectSvgScale(
    viewBoxWidth,
    viewBoxHeight,
    svg.getAttribute('width'),
    svg.getAttribute('height'),
  )
  if (unitWarning) {
    warnings.push({ code: 'UNIT_ASSUMED', message: unitWarning })
  }

  const contours: { poly: Polyline; layer: 'cut' | 'mark'; label: string }[] = []
  const shapeSelectors = ['path', 'rect', 'circle', 'polygon', 'polyline']

  for (const tag of shapeSelectors) {
    const elements = svg.querySelectorAll(tag)
    elements.forEach((el, idx) => {
      let poly: Polyline | null = null
      if (tag === 'path') {
        const d = el.getAttribute('d')
        if (!d) return
        const pts = samplePathD(d, svg)
        if (pts.length < 2) return
        const closed = isClosed(pts) || /[zZ]\s*$/.test(d.trim())
        if (!closed) {
          warnings.push({
            code: 'OPEN_PATH',
            message: `Open path in ${tag} #${idx + 1} — may not nest correctly`,
          })
        }
        poly = toMmPolyline(pts, viewBoxHeight, scaleToMm, closed)
      } else if (tag === 'rect') {
        poly = parseRect(el, viewBoxHeight, scaleToMm)
      } else if (tag === 'circle') {
        poly = parseCircle(el, viewBoxHeight, scaleToMm)
      } else if (tag === 'polygon' || tag === 'polyline') {
        poly = parsePolygon(el, viewBoxHeight, scaleToMm)
        if (tag === 'polyline') {
          poly.closed = false
          warnings.push({ code: 'OPEN_PATH', message: `Open polyline #${idx + 1}` })
        }
      }

      if (poly && poly.points.length >= 2) {
        contours.push({
          poly,
          layer: detectLayer(el),
          label: el.getAttribute('id') ?? `${tag}-${idx + 1}`,
        })
      }
    })
  }

  if (contours.length === 0) {
    warnings.push({ code: 'NO_GEOMETRY', message: 'No supported shapes found in SVG' })
    return { parts: [], warnings, viewBox: { width: viewBoxWidth, height: viewBoxHeight }, scaleToMm }
  }

  // Sort by area descending — largest contour is outer, smaller contained ones are holes (simplified)
  const withArea = contours.map((c) => ({
    ...c,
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

  return {
    parts,
    warnings,
    viewBox: { width: viewBoxWidth, height: viewBoxHeight },
    scaleToMm,
  }
}
