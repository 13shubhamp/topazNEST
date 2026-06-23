import { describe, it, expect } from 'vitest'
import {
  buildPrimitiveShape,
  primitiveShapeToSvg,
  toMillimeters,
} from '../../features/ingestion/primitiveShapes'
import { polygonArea } from '../../services/geometry/types'

describe('primitiveShapes', () => {
  it('converts length units to millimeters', () => {
    expect(toMillimeters(2, 'cm')).toBe(20)
    expect(toMillimeters(1, 'in')).toBeCloseTo(25.4)
    expect(toMillimeters(10, 'mm')).toBe(10)
  })

  it('builds a square from side length', () => {
    const shape = buildPrimitiveShape({ kind: 'square', unit: 'mm', primary: 50 })
    expect(shape.label).toBe('Square 50 mm')
    expect(shape.areaMm2).toBe(2500)
    expect(shape.geometry.outer.points).toHaveLength(4)
  })

  it('builds a rectangle from length and width', () => {
    const shape = buildPrimitiveShape({
      kind: 'rectangle',
      unit: 'cm',
      primary: 10,
      secondary: 5,
    })
    expect(shape.label).toBe('Rectangle 10 cm × 5 cm')
    expect(shape.areaMm2).toBe(5000)
  })

  it('builds a right triangle from base and height', () => {
    const shape = buildPrimitiveShape({
      kind: 'triangle',
      unit: 'mm',
      primary: 100,
      secondary: 50,
    })
    expect(shape.areaMm2).toBe(2500)
    expect(polygonArea(shape.geometry.outer.points)).toBe(2500)
    expect(shape.geometry.outer.points).toHaveLength(3)
  })

  it('exports a minimal svg for storage', () => {
    const shape = buildPrimitiveShape({ kind: 'square', unit: 'mm', primary: 10 })
    const svg = primitiveShapeToSvg(shape)
    expect(svg).toContain('<svg')
    expect(svg).toContain('path')
  })

  it('rejects non-positive dimensions', () => {
    expect(() =>
      buildPrimitiveShape({ kind: 'square', unit: 'mm', primary: 0 }),
    ).toThrow()
  })
})
