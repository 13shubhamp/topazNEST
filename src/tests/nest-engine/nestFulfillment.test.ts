import { describe, it, expect } from 'vitest'
import { nestFulfillsOrder } from '../../services/nest-engine/nestFulfillment'
import type { NestPartInput, NestProgress } from '../../services/nest-engine/nestBridge'

const square = (id: string, size: number): NestPartInput['geometry'] => ({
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
})

describe('nestFulfillsOrder', () => {
  it('returns true when all quantities are placed', () => {
    const inputs: NestPartInput[] = [
      { partId: 'a', label: 'a', geometry: square('a', 10), quantity: 1, allowRotation: true, spacingMm: 2 },
      { partId: 'b', label: 'b', geometry: square('b', 10), quantity: 1, allowRotation: true, spacingMm: 2 },
    ]
    const result: NestProgress = {
      placements: [
        { partId: 'a-0', label: 'a', x: 0, y: 0, rotationDeg: 0, geometry: inputs[0].geometry },
        { partId: 'b-0', label: 'b', x: 20, y: 0, rotationDeg: 0, geometry: inputs[1].geometry },
      ],
      utilizationPct: 1,
      sheetWidthMm: 500,
      sheetHeightMm: 500,
      complete: true,
      iteration: 1,
    }
    expect(nestFulfillsOrder(result, inputs)).toBe(true)
  })

  it('returns false when a part quantity is missing', () => {
    const inputs: NestPartInput[] = [
      { partId: 'a', label: 'a', geometry: square('a', 10), quantity: 2, allowRotation: true, spacingMm: 2 },
    ]
    const result: NestProgress = {
      placements: [
        { partId: 'a-0', label: 'a', x: 0, y: 0, rotationDeg: 0, geometry: inputs[0].geometry },
      ],
      utilizationPct: 1,
      sheetWidthMm: 500,
      sheetHeightMm: 500,
      complete: true,
      iteration: 1,
    }
    expect(nestFulfillsOrder(result, inputs)).toBe(false)
  })
})
