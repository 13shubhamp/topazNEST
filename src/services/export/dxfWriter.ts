import type { CutLine } from '../../features/nesting/nestEditorStore'
import type { Point2d, Polyline } from '../geometry/types'
import { roundMm } from '../geometry/types'
import type { NestProgress } from '../nest-engine/nestBridge'

function dxfPair(code: number, value: string | number): string {
  return `${code}\n${value}\n`
}

function writePolyline(layer: string, poly: Polyline, offset: Point2d): string {
  let out = dxfPair(0, 'LWPOLYLINE')
  out += dxfPair(8, layer)
  out += dxfPair(90, poly.points.length)
  out += dxfPair(70, poly.closed ? 1 : 0)
  for (const p of poly.points) {
    out += dxfPair(10, roundMm(p.x + offset.x))
    out += dxfPair(20, roundMm(p.y + offset.y))
  }
  return out
}

function writeLine(layer: string, start: Point2d, end: Point2d): string {
  return writePolyline(layer, { closed: false, points: [start, end] }, { x: 0, y: 0 })
}

export interface DxfExportOptions {
  includeSheetOutline?: boolean
  cutLines?: CutLine[]
}

/** Minimal ASCII DXF for laser CAM — CUT layer contours in mm, bottom-left origin. */
export function nestProgressToDxf(progress: NestProgress, options: DxfExportOptions = {}): string {
  const { includeSheetOutline = true, cutLines = [] } = options
  let entities = ''

  if (includeSheetOutline !== false) {
    entities += writePolyline(
      'SHEET',
      {
        closed: true,
        points: [
          { x: 0, y: 0 },
          { x: progress.sheetWidthMm, y: 0 },
          { x: progress.sheetWidthMm, y: progress.sheetHeightMm },
          { x: 0, y: progress.sheetHeightMm },
        ],
      },
      { x: 0, y: 0 },
    )
  }

  for (const placement of progress.placements) {
    const offset = { x: placement.x, y: placement.y }
    const layer = placement.label.toLowerCase().includes('mark') ? 'MARK' : 'CUT'
    entities += writePolyline(layer, placement.geometry.outer, offset)
    for (const hole of placement.geometry.holes) {
      entities += writePolyline(layer, hole, offset)
    }
  }

  for (const line of cutLines) {
    if (line.axis === 'x') {
      entities += writeLine(
        'REM-CUT',
        { x: line.positionMm, y: 0 },
        { x: line.positionMm, y: progress.sheetHeightMm },
      )
    } else {
      entities += writeLine(
        'REM-CUT',
        { x: 0, y: line.positionMm },
        { x: progress.sheetWidthMm, y: line.positionMm },
      )
    }
  }

  return (
    dxfPair(0, 'SECTION') +
    dxfPair(2, 'HEADER') +
    dxfPair(9, '$INSUNITS') +
    dxfPair(70, 4) + // millimeters
    dxfPair(0, 'ENDSEC') +
    dxfPair(0, 'SECTION') +
    dxfPair(2, 'ENTITIES') +
    entities +
    dxfPair(0, 'ENDSEC') +
    dxfPair(0, 'EOF')
  )
}
