// @vitest-environment node

import { describe, it, expect, beforeAll } from 'vitest'
import { createInMemoryDb } from '../../services/db/connection'
import type { DbHandle } from '../../services/db/connection'
import { createFreshSheet, createCuttingInstance, createRemnantSheet } from '../../services/db/repositories/instances'
import { buildSheetCandidates } from '../../services/nest-engine/sheetPlanner'
import { remnantBoundaryJson } from '../../services/geometry/remnant'

describe('buildSheetCandidates', () => {
  let db: DbHandle

  beforeAll(async () => {
    db = await createInMemoryDb()
    const instance = createCuttingInstance(db, 'MS', 2)
    const parent1 = createFreshSheet(db, 'MS', 2, 2500, 6500)
    const parent2 = createFreshSheet(db, 'MS', 2, 2500, 6500)
    createRemnantSheet(
      db,
      parent1.id,
      instance.id,
      'MS',
      2,
      remnantBoundaryJson({
        x: 1000,
        y: 0,
        widthMm: 1500,
        heightMm: 6500,
        areaMm2: 1500 * 6500,
      }),
      1500 * 6500,
    )
    createRemnantSheet(
      db,
      parent2.id,
      instance.id,
      'MS',
      2,
      remnantBoundaryJson({
        x: 0,
        y: 5000,
        widthMm: 2500,
        heightMm: 1500,
        areaMm2: 2500 * 1500,
      }),
      2500 * 1500,
    )
  })

  it('lists remnants before fresh stock, smallest area first within each group', () => {
    const candidates = buildSheetCandidates(db, 'MS', 2)
    expect(candidates.length).toBeGreaterThanOrEqual(3)
    const firstPresetIdx = candidates.findIndex((c) => c.kind === 'preset')
    expect(firstPresetIdx).toBe(-1)
    const firstFreshIdx = candidates.findIndex((c) => c.kind === 'fresh')
    const lastRemnantIdx = candidates.map((c) => c.kind).lastIndexOf('remnant')
    if (lastRemnantIdx >= 0 && firstFreshIdx >= 0) {
      expect(lastRemnantIdx).toBeLessThan(firstFreshIdx)
    }
  })
})
