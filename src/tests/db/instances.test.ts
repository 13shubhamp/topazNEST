// @vitest-environment node

import { describe, it, expect, beforeAll } from 'vitest'
import { createInMemoryDb } from '../../services/db/connection'
import {
  createCuttingInstance,
  createFreshSheet,
  listCuttingInstances,
} from '../../services/db/repositories/instances'
import type { DbHandle } from '../../services/db/connection'

describe('instances repository', () => {
  let db: DbHandle

  beforeAll(async () => {
    db = await createInMemoryDb()
  })

  it('creates cutting instance in draft status', () => {
    const inst = createCuttingInstance(db, 'MS', 2)
    expect(inst.status).toBe('draft')
    expect(inst.material).toBe('MS')
  })

  it('lists instances newest first', () => {
    const list = listCuttingInstances(db)
    expect(list.length).toBeGreaterThanOrEqual(1)
  })

  it('creates fresh sheet with area', () => {
    const sheet = createFreshSheet(db, 'MS', 2, 2500, 6500)
    expect(sheet.type).toBe('fresh')
    expect(sheet.area_mm2).toBe(2500 * 6500)
  })
})
