import { describe, it, expect } from 'vitest'
import {
  buildNestInputsWithFixedOrientations,
  countPlacementsByNestInputId,
  fixedPartInputId,
  isFixedOrientPartId,
} from '../../services/nest-engine/nestInputs'
import type { ParsedPart } from '../../features/ingestion/partTypes'

const squarePart = (id: string): ParsedPart => ({
  id,
  label: 'square',
  layer: 'cut',
  areaMm2: 100,
  material: 'SS',
  thicknessMm: 1,
  geometry: {
    outer: {
      closed: true,
      points: [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 10, y: 10 },
        { x: 0, y: 10 },
      ],
    },
    holes: [],
  },
})

describe('nestInputs', () => {
  it('identifies fixed-orientation virtual part ids', () => {
    expect(isFixedOrientPartId('abc__fixed__0')).toBe(true)
    expect(isFixedOrientPartId('abc-0')).toBe(false)
  })

  it('splits one fixed instance from rotatable copies', () => {
    const part = squarePart('p1')
    const rotated = {
      ...part.geometry,
      outer: { ...part.geometry.outer, points: part.geometry.outer.points.map((p) => ({ x: p.y, y: p.x })) },
    }
    const inputs = buildNestInputsWithFixedOrientations(
      [part],
      { p1: 5 },
      { p1: [{ geometry: rotated, rotationDeg: 90 }] },
      2,
      false,
    )
    expect(inputs).toHaveLength(2)
    expect(inputs[0].partId).toBe(fixedPartInputId('p1', 0))
    expect(inputs[0].quantity).toBe(1)
    expect(inputs[0].allowRotation).toBe(false)
    expect(inputs[1].partId).toBe('p1')
    expect(inputs[1].quantity).toBe(4)
    expect(inputs[1].allowRotation).toBe(true)
  })

  it('keeps fill-sheet rotatable pool when one instance is fixed', () => {
    const part = squarePart('p1')
    const inputs = buildNestInputsWithFixedOrientations(
      [part],
      { p1: 1 },
      { p1: [{ geometry: part.geometry, rotationDeg: 90 }] },
      2,
      true,
    )
    expect(inputs).toHaveLength(2)
    expect(inputs[1].quantity).toBe(1)
    expect(inputs[1].allowRotation).toBe(true)
  })

  it('counts placements per nest input id', () => {
    const counts = countPlacementsByNestInputId([
      { partId: 'a-0', label: '', x: 0, y: 0, rotationDeg: 0, geometry: squarePart('a').geometry },
      { partId: 'a-1', label: '', x: 0, y: 0, rotationDeg: 0, geometry: squarePart('a').geometry },
      { partId: 'a__fixed__0-0', label: '', x: 0, y: 0, rotationDeg: 90, geometry: squarePart('a').geometry },
    ])
    expect(counts.get('a')).toBe(2)
    expect(counts.get(fixedPartInputId('a', 0))).toBe(1)
  })
})
