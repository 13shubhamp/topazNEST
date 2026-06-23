import { describe, it, expect } from 'vitest'
import { mockNestEngine } from '../services/nest-engine/nestBridge'
import type { NestPartInput } from '../services/nest-engine/nestBridge'

const squarePart = (id: string, size: number): NestPartInput => ({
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
        { x: size, y: 0 },
        { x: size, y: size },
        { x: 0, y: size },
      ],
    },
    holes: [],
  },
})

describe('mockNestEngine', () => {
  it('places non-overlapping parts on sheet', async () => {
    const progressUpdates: number[] = []
    const result = await mockNestEngine.nest(
      [squarePart('a', 100), squarePart('b', 100)],
      500,
      500,
      (p: { placements: { length: number } }) => progressUpdates.push(p.placements.length),
      undefined,
      { fillSheet: false },
    )

    expect(result.complete).toBe(true)
    expect(result.placements.length).toBe(2)
    expect(result.utilizationPct).toBeGreaterThan(0)
    expect(progressUpdates.length).toBeGreaterThan(0)
  })

  it('fills sheet when fillSheet is enabled', async () => {
    const result = await mockNestEngine.nest(
      [{ ...squarePart('a', 100), quantity: 500 }],
      500,
      500,
      () => {},
      undefined,
      { fillSheet: true },
    )

    expect(result.placements.length).toBeGreaterThan(2)
    expect(result.utilizationPct).toBeGreaterThan(10)
  })

  it('respects quantity of one per part type', async () => {
    const result = await mockNestEngine.nest(
      [squarePart('a', 100), squarePart('b', 80)],
      2500,
      6500,
      () => {},
      undefined,
      { fillSheet: false },
    )

    expect(result.placements.length).toBe(2)
  })

  it('respects abort signal', async () => {
    const controller = new AbortController()
    controller.abort()
    const result = await mockNestEngine.nest(
      [squarePart('a', 100)],
      500,
      500,
      () => {},
      controller.signal,
    )
    expect(result.placements.length).toBe(0)
  })
})
