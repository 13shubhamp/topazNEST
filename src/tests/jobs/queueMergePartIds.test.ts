// @vitest-environment node

import { describe, it, expect, beforeAll } from 'vitest'
import { createInMemoryDb } from '../../services/db/connection'
import type { DbHandle } from '../../services/db/connection'
import {
  createCuttingInstance,
  listPartIdsForInstance,
  savePart,
  saveSourceFile,
} from '../../services/db/repositories/instances'
import {
  buildQueuedPayload,
  getQueuedPartIds,
  loadNestInputsForQueuedJob,
  listQueuedJobs,
  submitJobToQueue,
} from '../../services/jobs/jobQueue'
import type { NestProgress, Placement } from '../../services/nest-engine/nestBridge'

const SQUARE_GEOMETRY = JSON.stringify({
  outer: {
    closed: true,
    points: [
      { x: 0, y: 0 },
      { x: 50, y: 0 },
      { x: 50, y: 50 },
      { x: 0, y: 50 },
    ],
  },
  holes: [],
})

const SAMPLE_PROGRESS: NestProgress = {
  sheetWidthMm: 500,
  sheetHeightMm: 500,
  utilizationPct: 10,
  complete: true,
  iteration: 1,
  placements: [],
}

describe('queue merge part ids', () => {
  let db: DbHandle

  beforeAll(async () => {
    db = await createInMemoryDb()
  })

  it('getQueuedPartIds prefers parts table over stale payload ids', () => {
    const inst = createCuttingInstance(db, 'MS', 2)
    const sourceId = saveSourceFile(db, inst.id, 'a.dxf', new Uint8Array([1]), [])
    const realPartId = savePart(db, sourceId, inst.id, 'part-a', SQUARE_GEOMETRY, 1)

    const payload = buildQueuedPayload(
      SAMPLE_PROGRESS,
      {
        id: 'sheet',
        label: 'Sheet',
        widthMm: 500,
        heightMm: 500,
        material: 'MS',
        thicknessMm: 2,
        kind: 'fresh',
      },
      [],
      'dxf',
      ['wrong-store-id'],
    )
    submitJobToQueue(db, inst.id, payload)

    const job = listQueuedJobs(db)[0]
    expect(getQueuedPartIds(db, job)).toEqual([realPartId])
    expect(listPartIdsForInstance(db, inst.id)).toEqual([realPartId])
  })

  it('loadNestInputsForQueuedJob preserves instance counts from queued layout', () => {
    const inst = createCuttingInstance(db, 'SS', 1)
    const sourceId = saveSourceFile(db, inst.id, 'mix.dxf', new Uint8Array([1]), [])
    const partA = savePart(db, sourceId, inst.id, 'circle', SQUARE_GEOMETRY, 1)
    const partB = savePart(db, sourceId, inst.id, 'house', SQUARE_GEOMETRY, 1)
    const partC = savePart(db, sourceId, inst.id, 'hex', SQUARE_GEOMETRY, 1)

    const placement = (partId: string, index: number): Placement => ({
      partId: `${partId}-${index}`,
      label: partId,
      x: 0,
      y: 0,
      rotationDeg: 0,
      geometry: JSON.parse(SQUARE_GEOMETRY),
    })

    const progress: NestProgress = {
      sheetWidthMm: 1250,
      sheetHeightMm: 2500,
      utilizationPct: 3,
      complete: true,
      iteration: 1,
      placements: [
        placement(partA, 0),
        placement(partA, 1),
        placement(partA, 2),
        placement(partA, 3),
        placement(partB, 0),
        placement(partC, 0),
        placement(partC, 1),
      ],
    }

    const payload = buildQueuedPayload(
      progress,
      {
        id: 'sheet',
        label: 'Sheet',
        widthMm: 1250,
        heightMm: 2500,
        material: 'SS',
        thicknessMm: 1,
        kind: 'fresh',
      },
      [],
      'dxf',
      [partA, partB, partC],
    )
    submitJobToQueue(db, inst.id, payload)

    const job = listQueuedJobs(db).find((j) => j.instance.id === inst.id)!
    expect(job.partCount).toBe(7)

    const inputs = loadNestInputsForQueuedJob(db, job, 2)
    expect(inputs.find((i) => i.partId === partA)?.quantity).toBe(4)
    expect(inputs.find((i) => i.partId === partB)?.quantity).toBe(1)
    expect(inputs.find((i) => i.partId === partC)?.quantity).toBe(2)
    expect(inputs.reduce((sum, input) => sum + input.quantity, 0)).toBe(7)
  })
})
