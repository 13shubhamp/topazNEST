import { describe, it, expect } from 'vitest'
import { parseDxf } from '../../features/ingestion/dxfParser'
import { nestProgressToDxf } from '../../services/export/dxfWriter'
import type { NestProgress } from '../../services/nest-engine/nestBridge'

const SAMPLE_PROGRESS: NestProgress = {
  sheetWidthMm: 500,
  sheetHeightMm: 500,
  utilizationPct: 4,
  complete: true,
  iteration: 1,
  placements: [
    {
      partId: 'a-0',
      label: 'part-a',
      x: 2,
      y: 2,
      rotationDeg: 0,
      geometry: {
        outer: {
          closed: true,
          points: [
            { x: 0, y: 0 },
            { x: 100, y: 0 },
            { x: 100, y: 100 },
            { x: 0, y: 100 },
          ],
        },
        holes: [],
      },
    },
  ],
}

describe('dxfParser', () => {
  it('parses cut geometry exported from nestProgressToDxf', () => {
    const dxf = nestProgressToDxf(SAMPLE_PROGRESS, { includeSheetOutline: false })
    const result = parseDxf(dxf)
    expect(result.parts.length).toBeGreaterThanOrEqual(1)
    expect(result.parts[0].geometry.outer.points.length).toBeGreaterThanOrEqual(4)
  })
})

describe('dxfWriter', () => {
  it('writes DXF with CUT and SHEET layers', () => {
    const dxf = nestProgressToDxf(SAMPLE_PROGRESS)
    expect(dxf).toContain('SECTION')
    expect(dxf).toContain('LWPOLYLINE')
    expect(dxf).toContain('CUT')
    expect(dxf).toContain('SHEET')
    expect(dxf).toContain('EOF')
    expect(dxf).toContain('102')
  })

  it('includes remnant cut lines on REM-CUT layer', () => {
    const dxf = nestProgressToDxf(SAMPLE_PROGRESS, {
      cutLines: [{ id: '1', axis: 'y', positionMm: 250 }],
    })
    expect(dxf).toContain('REM-CUT')
    expect(dxf).toContain('250')
  })
})
