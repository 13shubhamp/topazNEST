import type { DbHandle } from '../db/connection'
import type { NestPartInput, NestProgress } from '../nest-engine/nestBridge'
import type { CutLine, MaterialNestPreview } from '../../features/nesting/nestEditorStore'
import type { SheetOption } from '../../features/inventory/sheetOptions'
import type { CutExportFormat } from '../export/downloadNestCut'
import {
  createCuttingInstance,
  getCuttingInstance,
  listPartIdsForInstance,
  reassignPartsToInstance,
  saveNestResult,
  updateInstanceStatus,
  type CuttingInstanceRow,
} from '../db/repositories/instances'
import { resolveUsedSheetRecord } from '../inventory/remnantInventory'
import { finalizeNestInventory } from '../inventory/remnantInventory'
import { formatMaterialSpec } from '../../features/jobs/materialSpecs'
import type { PartGeometry } from '../geometry/types'
import {
  countPlacementsByNestInputId,
  FIXED_PART_ID_SEP,
  isFixedOrientPartId,
  nestInputPartIdFromPlacement,
} from '../nest-engine/nestInputs'

export interface QueuedNestPayload {
  version: 1
  progress: NestProgress
  sheet: SheetOption
  cutLines: CutLine[]
  cutExportFormat: CutExportFormat
  partIds: string[]
}

export interface QueuedJob {
  instance: CuttingInstanceRow
  payload: QueuedNestPayload
  partCount: number
  materialLabel: string
}

export function buildQueuedPayload(
  progress: NestProgress,
  sheet: SheetOption,
  cutLines: CutLine[],
  cutExportFormat: CutExportFormat,
  partIds: string[],
): QueuedNestPayload {
  return { version: 1, progress, sheet, cutLines, cutExportFormat, partIds }
}

export function findQueuedJobForMaterial(
  db: DbHandle,
  material: string,
  thicknessMm: number,
): QueuedJob | null {
  return (
    listQueuedJobs(db).find(
      (job) => job.instance.material === material && job.instance.thickness_mm === thicknessMm,
    ) ?? null
  )
}

/** Part ids on the queued instance — source of truth for merge (not payload JSON alone). */
export function getQueuedPartIds(db: DbHandle, job: QueuedJob): string[] {
  const dbIds = listPartIdsForInstance(db, job.instance.id)
  if (dbIds.length > 0) return dbIds
  return job.payload.partIds ?? []
}

export function loadNestInputsForPartIds(
  db: DbHandle,
  partIds: string[],
  spacingMm = 2,
): NestPartInput[] {
  if (partIds.length === 0) return []

  const rows = db.getAll<{
    id: string
    label: string
    geometry_json: string
    qty_requested: number
    allow_rotation: number
  }>(
    `SELECT id, label, geometry_json, qty_requested, allow_rotation FROM parts WHERE id IN (${partIds.map(() => '?').join(',')})`,
    partIds,
  )
  const byId = new Map(rows.map((row) => [row.id, row]))

  return partIds
    .map((id) => {
      const row = byId.get(id)
      if (!row) return null
      return {
        partId: row.id,
        label: row.label,
        geometry: JSON.parse(row.geometry_json) as PartGeometry,
        quantity: Math.max(1, row.qty_requested),
        allowRotation: row.allow_rotation !== 0,
        spacingMm,
      }
    })
    .filter((input): input is NestPartInput => input !== null)
}

/**
 * Build nest inputs for a queued job, preserving how many of each part are
 * already on the sheet (from layout placements), not just DB qty_requested.
 */
export function loadNestInputsForQueuedJob(
  db: DbHandle,
  job: QueuedJob,
  spacingMm = 2,
): NestPartInput[] {
  const partIds = getQueuedPartIds(db, job)
  const placements = job.payload.progress.placements ?? []
  const placementCounts = countPlacementsByNestInputId(placements)

  if (partIds.length === 0 && placements.length === 0) return []

  const rows =
    partIds.length === 0
      ? []
      : db.getAll<{
          id: string
          label: string
          geometry_json: string
          qty_requested: number
          allow_rotation: number
        }>(
          `SELECT id, label, geometry_json, qty_requested, allow_rotation FROM parts WHERE id IN (${partIds.map(() => '?').join(',')})`,
          partIds,
        )
  const byId = new Map(rows.map((row) => [row.id, row]))

  const inputs: NestPartInput[] = []
  const handled = new Set<string>()

  for (const id of partIds) {
    const row = byId.get(id)
    if (!row) continue
    const placedCount = placementCounts.get(id) ?? 0
    const quantity = Math.max(placedCount, row.qty_requested, 1)
    inputs.push({
      partId: row.id,
      label: row.label,
      geometry: JSON.parse(row.geometry_json) as PartGeometry,
      quantity,
      allowRotation: row.allow_rotation !== 0,
      spacingMm,
    })
    handled.add(id)
  }

  for (const [inputId, quantity] of placementCounts) {
    if (handled.has(inputId) || !isFixedOrientPartId(inputId)) continue

    const templateId = inputId.split(FIXED_PART_ID_SEP)[0]
    const templateRow = byId.get(templateId)
    const samplePlacement = placements.find(
      (p) => nestInputPartIdFromPlacement(p.partId) === inputId,
    )
    if (!samplePlacement) continue

    inputs.push({
      partId: inputId,
      label: templateRow?.label ?? samplePlacement.label,
      geometry: samplePlacement.geometry,
      quantity,
      allowRotation: false,
      spacingMm,
    })
    handled.add(inputId)
  }

  return inputs
}

export function submitJobToQueue(
  db: DbHandle,
  instanceId: string,
  payload: QueuedNestPayload,
): void {
  const instance = getCuttingInstance(db, instanceId)
  if (!instance) throw new Error('Job not found')

  const sheetRef = resolveUsedSheetRecord(
    db,
    payload.sheet,
    instance.material,
    instance.thickness_mm,
  )

  saveNestResult(
    db,
    instanceId,
    sheetRef.id,
    JSON.stringify(payload),
    payload.progress.utilizationPct,
    0,
    payload.progress.placements.length,
  )
}

export function updateQueuedJob(
  db: DbHandle,
  instanceId: string,
  payload: QueuedNestPayload,
): void {
  const instance = getCuttingInstance(db, instanceId)
  if (!instance || instance.status !== 'nested') {
    throw new Error('Queued job not found')
  }

  db.run(
    `UPDATE nest_results
     SET layout_geometry_json = ?, utilization_pct = ?, est_pierce_count = ?
     WHERE instance_id = ?`,
    [
      JSON.stringify(payload),
      payload.progress.utilizationPct,
      payload.progress.placements.length,
      instanceId,
    ],
  )
}

/**
 * Submit draft nests to the queue. Merges into an existing queued job per material
 * when one is already waiting (same sheet, re-nested with all parts).
 */
export function submitMaterialGroupsToQueue(
  db: DbHandle,
  draftInstanceId: string,
  previews: MaterialNestPreview[],
  cutExportFormat: CutExportFormat,
): { created: number; updated: number } {
  if (previews.length === 0) return { created: 0, updated: 0 }

  let created = 0
  let updated = 0

  for (const preview of previews) {
    let partIds = preview.partIds

    if (preview.mergeIntoInstanceId) {
      const existingIds = listPartIdsForInstance(db, preview.mergeIntoInstanceId)
      partIds = [...new Set([...existingIds, ...preview.newPartIds])]
    }

    const payload = buildQueuedPayload(
      preview.progress,
      preview.sheet,
      preview.cutLines,
      cutExportFormat,
      partIds,
    )

    if (preview.mergeIntoInstanceId) {
      reassignPartsToInstance(db, preview.newPartIds, preview.mergeIntoInstanceId)
      updateQueuedJob(db, preview.mergeIntoInstanceId, payload)
      updated++
    } else {
      const instance = createCuttingInstance(db, preview.material, preview.thicknessMm)
      reassignPartsToInstance(db, preview.newPartIds, instance.id)
      submitJobToQueue(db, instance.id, payload)
      created++
    }
  }

  updateInstanceStatus(db, draftInstanceId, 'closed')
  return { created, updated }
}

export function listQueuedJobs(db: DbHandle): QueuedJob[] {
  const rows = db.getAll<{
    id: string
    status: string
    material: string
    thickness_mm: number
    created_at: string
    layout_geometry_json: string
  }>(
    `SELECT ci.id, ci.status, ci.material, ci.thickness_mm, ci.created_at,
            nr.layout_geometry_json
     FROM cutting_instances ci
     JOIN nest_results nr ON nr.id = ci.nest_result_id
     WHERE ci.status = 'nested'
     ORDER BY ci.material, ci.thickness_mm, ci.created_at ASC`,
  )

  return rows
    .map((row) => {
      try {
        const payload = JSON.parse(row.layout_geometry_json) as QueuedNestPayload
        if (payload.version !== 1 || !payload.progress) return null
        const partIds = payload.partIds ?? []
        const dbPartIds = listPartIdsForInstance(db, row.id)
        const resolvedPartIds = dbPartIds.length > 0 ? dbPartIds : partIds
        const placedCount = payload.progress.placements?.length ?? 0
        return {
          instance: {
            id: row.id,
            status: row.status as CuttingInstanceRow['status'],
            customer_ref: null,
            material: row.material,
            thickness_mm: row.thickness_mm,
            sheet_id: null,
            nest_result_id: null,
            created_at: row.created_at,
            updated_at: row.created_at,
          },
          payload: { ...payload, partIds: resolvedPartIds },
          partCount: placedCount > 0 ? placedCount : resolvedPartIds.length,
          materialLabel: formatMaterialSpec(row.material, row.thickness_mm),
        } satisfies QueuedJob
      } catch {
        return null
      }
    })
    .filter((job): job is QueuedJob => job !== null)
}

export function groupQueuedJobs(jobs: QueuedJob[]): Map<string, QueuedJob[]> {
  const groups = new Map<string, QueuedJob[]>()
  for (const job of jobs) {
    const key = job.materialLabel
    const list = groups.get(key) ?? []
    list.push(job)
    groups.set(key, list)
  }
  return groups
}

export function acceptQueuedJob(
  db: DbHandle,
  instanceId: string,
  remnantOverride: { widthMm: number; heightMm: number } | null,
  saveRemnant: boolean,
): { remnantSaved?: { serialNumber?: string; widthMm: number; heightMm: number } } {
  const instance = getCuttingInstance(db, instanceId)
  if (!instance) throw new Error('Job not found')

  const nestRow = db.getOne<{ layout_geometry_json: string; sheet_id: string }>(
    'SELECT layout_geometry_json, sheet_id FROM nest_results WHERE instance_id = ? ORDER BY created_at DESC LIMIT 1',
    [instanceId],
  )
  if (!nestRow) throw new Error('Nest result not found')

  const payload = JSON.parse(nestRow.layout_geometry_json) as QueuedNestPayload

  const finalize = finalizeNestInventory(
    db,
    instanceId,
    nestRow.sheet_id,
    instance.material,
    instance.thickness_mm,
    payload.progress,
    payload.cutLines,
    saveRemnant ? remnantOverride : null,
  )

  updateInstanceStatus(db, instanceId, 'cut')
  db.run(
    `UPDATE nest_results SET is_approved = 1, layout_geometry_json = ? WHERE instance_id = ?`,
    [JSON.stringify(payload.progress.placements), instanceId],
  )

  return {
    remnantSaved: finalize.remnantSaved,
  }
}

export function cancelQueuedJob(db: DbHandle, instanceId: string): void {
  updateInstanceStatus(db, instanceId, 'closed')
}
