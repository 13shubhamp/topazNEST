import { describe, it, expect } from 'vitest'
import { groupPartsByMaterial } from '../../features/jobs/materialGrouping'
import type { ParsedPart } from '../../features/ingestion/partTypes'

const part = (id: string, material: string, thicknessMm: number): ParsedPart => ({
  id,
  label: id,
  material,
  thicknessMm,
  layer: 'cut',
  areaMm2: 100,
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

describe('groupPartsByMaterial', () => {
  it('splits MS and SS into separate groups', () => {
    const groups = groupPartsByMaterial([
      part('a', 'MS', 2),
      part('b', 'SS', 1),
      part('c', 'MS', 2),
    ])
    expect(groups).toHaveLength(2)
    expect(groups.find((g) => g.material === 'MS')?.parts).toHaveLength(2)
    expect(groups.find((g) => g.material === 'SS')?.parts).toHaveLength(1)
  })
})
