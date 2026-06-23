import { describe, it, expect } from 'vitest'
import { rotatePlacementToAngle, templatePartIdFromPlacement } from '../../services/geometry/placementEdit'
import type { Placement } from '../../services/nest-engine/nestBridge'

const squarePlacement = (): Placement => ({
  partId: 'a-0',
  label: 'square',
  x: 10,
  y: 20,
  rotationDeg: 0,
  geometry: {
    outer: {
      closed: true,
      points: [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
        { x: 100, y: 50 },
        { x: 0, y: 50 },
      ],
    },
    holes: [],
  },
})

describe('placementEdit', () => {
  it('rotates a placement to 90 degrees', () => {
    const rotated = rotatePlacementToAngle(squarePlacement(), 90)
    expect(rotated.rotationDeg).toBe(90)
    expect(rotated.geometry.outer.points.length).toBeGreaterThan(0)
  })

  it('extracts template part id from placement id', () => {
    expect(templatePartIdFromPlacement('abc-0')).toBe('abc')
    expect(templatePartIdFromPlacement('abc-12')).toBe('abc')
    expect(templatePartIdFromPlacement('plain-id')).toBe('plain-id')
    expect(templatePartIdFromPlacement('abc__fixed__0-0')).toBe('abc')
  })

  it('keeps placement center fixed when rotating', () => {
    const original = squarePlacement()
    const originalCenter = { x: original.x + 50, y: original.y + 25 }
    const rotated = rotatePlacementToAngle(original, 180)
    const bounds = rotated.geometry.outer.points.reduce(
      (acc, p) => ({
        minX: Math.min(acc.minX, p.x),
        maxX: Math.max(acc.maxX, p.x),
        minY: Math.min(acc.minY, p.y),
        maxY: Math.max(acc.maxY, p.y),
      }),
      { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity },
    )
    const newCenter = {
      x: rotated.x + (bounds.minX + bounds.maxX) / 2,
      y: rotated.y + (bounds.minY + bounds.maxY) / 2,
    }
    expect(newCenter.x).toBeCloseTo(originalCenter.x, 0)
    expect(newCenter.y).toBeCloseTo(originalCenter.y, 0)
  })
})
