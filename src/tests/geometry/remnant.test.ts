import { describe, it, expect } from 'vitest'
import { computeLargestRectRemnant } from '../../services/geometry/remnant'
import type { Placement } from '../../services/nest-engine/nestBridge'

const placement = (x: number, y: number, size: number): Placement => ({
  partId: 'p-0',
  label: 'p',
  x,
  y,
  rotationDeg: 0,
  geometry: {
    outer: {
      closed: true,
      points: [
        { x: 0, y: 0 },
        { x: size, y: 0 },
        { x: size, y: size },
        { x: 0, y: size },
      ],
    },
    holes: [],
  },
})

describe('computeLargestRectRemnant', () => {
  it('returns full sheet when nothing is placed', () => {
    const remnant = computeLargestRectRemnant(2500, 6500, [])
    expect(remnant?.widthMm).toBe(2500)
    expect(remnant?.heightMm).toBe(6500)
  })

  it('picks the largest rectangular offcut', () => {
    const tallNarrow: Placement = {
      partId: 'p-0',
      label: 'p',
      x: 2,
      y: 2,
      rotationDeg: 0,
      geometry: {
        outer: {
          closed: true,
          points: [
            { x: 0, y: 0 },
            { x: 80, y: 0 },
            { x: 80, y: 6000 },
            { x: 0, y: 6000 },
          ],
        },
        holes: [],
      },
    }
    const remnant = computeLargestRectRemnant(2500, 6500, [tallNarrow], 2)
    expect(remnant).not.toBeNull()
    expect(remnant!.x).toBeGreaterThan(80)
    expect(remnant!.heightMm).toBe(6500)
  })

  it('returns null when offcuts are too small', () => {
    const remnant = computeLargestRectRemnant(150, 150, [placement(2, 2, 140)], 2)
    expect(remnant).toBeNull()
  })
})
