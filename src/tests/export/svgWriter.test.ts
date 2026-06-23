import { describe, it, expect } from 'vitest'
import { nestProgressToSvg } from '../../services/export/svgWriter'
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

describe('svgWriter', () => {
  it('writes SVG with sheet outline and cut paths', () => {
    const svg = nestProgressToSvg(SAMPLE_PROGRESS)
    expect(svg).toContain('<svg')
    expect(svg).toContain('class="cut"')
    expect(svg).toContain('class="sheet-outline"')
  })

  it('includes remnant cut lines when provided', () => {
    const svg = nestProgressToSvg(SAMPLE_PROGRESS, [
      { id: '1', axis: 'y', positionMm: 250 },
    ])
    expect(svg).toContain('class="remnant-cut"')
    expect(svg).toContain('M 0 250 L 500 250')
  })
})
