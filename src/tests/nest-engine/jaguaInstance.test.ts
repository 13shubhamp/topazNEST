import { describe, it, expect } from 'vitest'
import { buildJaguaStripInstance, stripLayoutFitsSheet } from '../../services/nest-engine/jaguaInstance'
import type { NestPartInput } from '../../services/nest-engine/nestBridge'

const part = (id: string, size: number, qty = 1): NestPartInput => ({
  partId: id,
  label: id,
  quantity: qty,
  allowRotation: true,
  spacingMm: 2,
  geometry: {
    outer: {
      closed: true,
      points: [
        { x: 10, y: 20 },
        { x: 10 + size, y: 20 },
        { x: 10 + size, y: 20 + size },
        { x: 10, y: 20 + size },
      ],
    },
    holes: [],
  },
})

describe('buildJaguaStripInstance', () => {
  it('normalizes polygons to origin and maps strip height from sheet', () => {
    const instance = buildJaguaStripInstance(
      [part('a', 100)],
      2500,
      6500,
      { sheetMarginMm: 5, partSpacingMm: 2, rotationStepDeg: 90, optimizationBudgetMs: 800 },
      false,
    )

    expect(instance.strip_height).toBe(6490)
    expect(instance.items).toHaveLength(1)
    expect(instance.items[0].demand).toBe(1)
    expect(instance.items[0].allowed_orientations).toEqual([0, 90, 180, 270])
    expect(instance.items[0].shape.data[0]).toEqual([0, 0])
  })

  it('checks strip width against usable sheet width', () => {
    expect(stripLayoutFitsSheet(2400, 2500, 5)).toBe(true)
    expect(stripLayoutFitsSheet(2491, 2500, 5)).toBe(false)
  })
})
