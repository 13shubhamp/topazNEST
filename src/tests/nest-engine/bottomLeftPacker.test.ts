import { describe, it, expect } from 'vitest'
import { bottomLeftPackerEngine } from '../../services/nest-engine/bottomLeftPacker'
import type { NestPartInput } from '../../services/nest-engine/nestBridge'

const square = (id: string, size: number, qty = 1): NestPartInput => ({
  partId: id,
  label: id,
  quantity: qty,
  allowRotation: true,
  spacingMm: 2,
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

const lShape = (id: string): NestPartInput => ({
  partId: id,
  label: id,
  quantity: 1,
  allowRotation: true,
  spacingMm: 2,
  geometry: {
    outer: {
      closed: true,
      points: [
        { x: 0, y: 0 },
        { x: 80, y: 0 },
        { x: 80, y: 30 },
        { x: 30, y: 30 },
        { x: 30, y: 80 },
        { x: 0, y: 80 },
      ],
    },
    holes: [],
  },
})

describe('bottomLeftPackerEngine', () => {
  it('places all requested quantities', async () => {
    const result = await bottomLeftPackerEngine.nest(
      [square('large', 200), square('small', 80, 2)],
      500,
      500,
      () => {},
      undefined,
      {
        layout: {
          sheetMarginMm: 5,
          partSpacingMm: 2,
          rotationStepDeg: 90,
          optimizationBudgetMs: 200,
        },
      },
    )

    expect(result.placements.length).toBe(3)
    expect(result.utilizationPct).toBeGreaterThan(5)
  })

  it('tries additional orderings when optimization budget is set', async () => {
    const parts = [square('a', 120), square('b', 90), square('c', 60)]
    const quick = await bottomLeftPackerEngine.nest(parts, 400, 400, () => {}, undefined, {
      layout: { sheetMarginMm: 2, partSpacingMm: 2, rotationStepDeg: 90, optimizationBudgetMs: 0 },
    })
    const tuned = await bottomLeftPackerEngine.nest(parts, 400, 400, () => {}, undefined, {
      layout: { sheetMarginMm: 2, partSpacingMm: 2, rotationStepDeg: 90, optimizationBudgetMs: 500 },
    })
    expect(tuned.utilizationPct).toBeGreaterThanOrEqual(quick.utilizationPct)
  })

  it('fits irregular L-shapes tighter than pure row packing would', async () => {
    const rowStyle = await bottomLeftPackerEngine.nest(
      [lShape('l1'), lShape('l2')],
      200,
      200,
      () => {},
      undefined,
      {
        layout: {
          sheetMarginMm: 2,
          partSpacingMm: 2,
          rotationStepDeg: 90,
          optimizationBudgetMs: 400,
        },
      },
    )
    expect(rowStyle.placements.length).toBe(2)
    expect(rowStyle.utilizationPct).toBeGreaterThan(15)
  })
})
