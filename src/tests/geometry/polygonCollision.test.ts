import { describe, it, expect } from 'vitest'
import {
  pointInPolygon,
  polygonMinDistance,
  polygonsIntersect,
  polygonsViolateGap,
} from '../../services/geometry/polygonCollision'

const square = (x: number, y: number, size: number) => [
  { x, y },
  { x: x + size, y },
  { x: x + size, y: y + size },
  { x, y: y + size },
]

describe('polygonCollision', () => {
  it('detects overlap and separation gap', () => {
    const a = square(0, 0, 10)
    const b = square(8, 0, 10)
    expect(polygonsIntersect(a, b)).toBe(true)
    expect(polygonsViolateGap(a, b, 0)).toBe(true)
    expect(polygonsViolateGap(a, b, 3)).toBe(true)

    const c = square(15, 0, 10)
    expect(polygonsIntersect(a, c)).toBe(false)
    expect(polygonMinDistance(a, c)).toBe(5)
    expect(polygonsViolateGap(a, c, 4)).toBe(false)
    expect(polygonsViolateGap(a, c, 6)).toBe(true)
  })

  it('pointInPolygon works for interior points', () => {
    const poly = square(0, 0, 100)
    expect(pointInPolygon({ x: 50, y: 50 }, poly)).toBe(true)
    expect(pointInPolygon({ x: 150, y: 50 }, poly)).toBe(false)
  })
})
