// @vitest-environment node

import { describe, it, expect, beforeAll } from 'vitest'
import { createInMemoryDb } from '../../services/db/connection'
import type { DbHandle } from '../../services/db/connection'
import {
  createCuttingInstance,
  savePart,
  saveSourceFile,
} from '../../services/db/repositories/instances'
import {
  buildQueuedPayload,
  findQueuedJobForMaterial,
  listQueuedJobs,
  submitJobToQueue,
  submitMaterialGroupsToQueue,
} from '../../services/jobs/jobQueue'
import type { NestProgress } from '../../services/nest-engine/nestBridge'
import type { MaterialNestPreview } from '../../features/nesting/nestEditorStore'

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

const SHEET = {
  id: 'test',
  label: 'Test sheet',
  widthMm: 500,
  heightMm: 500,
  material: 'MS',
  thicknessMm: 2,
  kind: 'fresh' as const,
}

describe('jobQueue', () => {
  let db: DbHandle
  let instanceId: string
  let partA: string

  beforeAll(async () => {
    db = await createInMemoryDb()
    const inst = createCuttingInstance(db, 'MS', 2)
    instanceId = inst.id
    const sourceId = saveSourceFile(db, instanceId, 'part.dxf', new Uint8Array([1]), [])
    partA = savePart(db, sourceId, instanceId, 'part-a', SQUARE_GEOMETRY, 1)
  })

  it('submits and lists queued jobs grouped by material', () => {
    const payload = buildQueuedPayload(SAMPLE_PROGRESS, SHEET, [], 'dxf', [partA])
    submitJobToQueue(db, instanceId, payload)
    const jobs = listQueuedJobs(db)
    expect(jobs.length).toBe(1)
    expect(jobs[0].materialLabel).toBe('MS 2 mm')
    expect(jobs[0].payload.cutExportFormat).toBe('dxf')
  })

  it('merges a new nest into an existing queued job for the same material', () => {
    const queued = findQueuedJobForMaterial(db, 'MS', 2)
    expect(queued).not.toBeNull()

    const draft = createCuttingInstance(db, 'MS', 2)
    const sourceId = saveSourceFile(db, draft.id, 'part-b.dxf', new Uint8Array([2]), [])
    const partB = savePart(db, sourceId, draft.id, 'part-b', SQUARE_GEOMETRY, 1)

    const preview: MaterialNestPreview = {
      key: 'MS|2',
      material: 'MS',
      thicknessMm: 2,
      label: 'MS 2 mm',
      partIds: [partA, partB],
      newPartIds: [partB],
      mergeIntoInstanceId: queued!.instance.id,
      progress: { ...SAMPLE_PROGRESS, utilizationPct: 20, placements: [] },
      sheet: SHEET,
      cutLines: [],
    }

    const result = submitMaterialGroupsToQueue(db, draft.id, [preview], 'dxf')
    expect(result.created).toBe(0)
    expect(result.updated).toBe(1)

    const jobs = listQueuedJobs(db)
    expect(jobs.length).toBe(1)
    expect(jobs[0].payload.partIds).toEqual([partA, partB])
    expect(jobs[0].payload.progress.utilizationPct).toBe(20)
  })
})
