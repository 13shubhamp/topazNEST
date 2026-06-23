import { describe, it, expect } from 'vitest'
import { boundsFromPoints, polygonArea, roundMm, translatePoints } from '../../services/geometry/types'

describe('geometry types', () => {
  it('computes rectangle area in mm', () => {
    const pts = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 50 },
      { x: 0, y: 50 },
    ]
    expect(polygonArea(pts)).toBe(5000)
  })

  it('computes bounds', () => {
    const b = boundsFromPoints([
      { x: 10, y: 20 },
      { x: 110, y: 70 },
    ])
    expect(b.minX).toBe(10)
    expect(b.maxY).toBe(70)
  })

  it('translates points', () => {
    const moved = translatePoints([{ x: 0, y: 0 }], 5, 10)
    expect(moved[0]).toEqual({ x: 5, y: 10 })
  })

  it('rounds to 0.001 mm for export', () => {
    expect(roundMm(1.23456)).toBe(1.235)
    expect(roundMm(1.2344)).toBe(1.234)
  })
})
