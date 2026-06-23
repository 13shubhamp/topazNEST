import type { CutLine } from '../../features/nesting/nestEditorStore'
import type { Point2d, Polyline } from '../geometry/types'
import { roundMm } from '../geometry/types'
import type { NestProgress } from '../nest-engine/nestBridge'

function mmToSvgY(yMm: number, sheetHeightMm: number): number {
  return roundMm(sheetHeightMm - yMm)
}

function polylineToPathD(points: Point2d[], offset: Point2d, sheetHeightMm: number, closed: boolean): string {
  if (points.length === 0) return ''
  const cmds = points.map((p, i) => {
    const x = roundMm(p.x + offset.x)
    const y = mmToSvgY(p.y + offset.y, sheetHeightMm)
    return `${i === 0 ? 'M' : 'L'} ${x} ${y}`
  })
  if (closed) cmds.push('Z')
  return cmds.join(' ')
}

function writeSvgPolyline(poly: Polyline, offset: Point2d, sheetHeightMm: number, className: string): string {
  const d = polylineToPathD(poly.points, offset, sheetHeightMm, poly.closed)
  return `<path class="${className}" d="${d}" />`
}

function cutLineToPath(line: CutLine, sheetWidthMm: number, sheetHeightMm: number): string {
  if (line.axis === 'x') {
    const x = roundMm(line.positionMm)
    const y1 = mmToSvgY(0, sheetHeightMm)
    const y2 = mmToSvgY(sheetHeightMm, sheetHeightMm)
    return `<path class="remnant-cut" d="M ${x} ${y1} L ${x} ${y2}" />`
  }
  const y = mmToSvgY(line.positionMm, sheetHeightMm)
  return `<path class="remnant-cut" d="M 0 ${y} L ${sheetWidthMm} ${y}" />`
}

export function nestProgressToSvg(progress: NestProgress, cutLines: CutLine[] = []): string {
  const { sheetWidthMm, sheetHeightMm, placements } = progress
  const paths: string[] = [
    writeSvgPolyline(
      {
        closed: true,
        points: [
          { x: 0, y: 0 },
          { x: sheetWidthMm, y: 0 },
          { x: sheetWidthMm, y: sheetHeightMm },
          { x: 0, y: sheetHeightMm },
        ],
      },
      { x: 0, y: 0 },
      sheetHeightMm,
      'sheet-outline',
    ),
  ]

  for (const placement of placements) {
    const offset = { x: placement.x, y: placement.y }
    paths.push(writeSvgPolyline(placement.geometry.outer, offset, sheetHeightMm, 'cut'))
    for (const hole of placement.geometry.holes) {
      paths.push(writeSvgPolyline(hole, offset, sheetHeightMm, 'cut-hole'))
    }
  }

  for (const line of cutLines) {
    paths.push(cutLineToPath(line, sheetWidthMm, sheetHeightMm))
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${sheetWidthMm} ${sheetHeightMm}" width="${sheetWidthMm}mm" height="${sheetHeightMm}mm">
  <style>
    .sheet-outline { fill: none; stroke: #666; stroke-width: 0.5; }
    .cut { fill: none; stroke: #00b4ff; stroke-width: 0.3; }
    .cut-hole { fill: none; stroke: #00b4ff; stroke-width: 0.3; stroke-dasharray: 2 1; }
    .remnant-cut { fill: none; stroke: #ff6b6b; stroke-width: 0.4; stroke-dasharray: 4 2; }
  </style>
  ${paths.join('\n  ')}
</svg>`
}
