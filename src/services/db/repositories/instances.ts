import { v4 as uuid } from 'uuid'
import type { DbHandle } from '../connection'
import { generateSerialNumber, getSheetSerialById } from '../../inventory/serialNumbers'

export type InstanceStatus = 'draft' | 'nested' | 'approved' | 'cut' | 'closed'

export interface CuttingInstanceRow {
  id: string
  status: InstanceStatus
  customer_ref: string | null
  material: string
  thickness_mm: number
  sheet_id: string | null
  nest_result_id: string | null
  created_at: string
  updated_at: string
}

export interface SheetRow {
  id: string
  type: 'fresh' | 'remnant'
  material: string
  thickness_mm: number
  boundary_geometry_json: string
  area_mm2: number
  status: string
  serial_number?: string | null
  parent_serial_number?: string | null
  notes?: string | null
}

export function createCuttingInstance(
  db: DbHandle,
  material: string,
  thicknessMm: number,
): CuttingInstanceRow {
  const id = uuid()
  const now = new Date().toISOString()
  db.run(
    `INSERT INTO cutting_instances (id, status, material, thickness_mm, created_at, updated_at)
     VALUES (?, 'draft', ?, ?, ?, ?)`,
    [id, material, thicknessMm, now, now],
  )
  db.run(
    `INSERT INTO audit_log (id, instance_id, action, created_at) VALUES (?, ?, 'instance_created', ?)`,
    [uuid(), id, now],
  )
  return db.getOne<CuttingInstanceRow>('SELECT * FROM cutting_instances WHERE id = ?', [id])!
}

export function listCuttingInstances(db: DbHandle): CuttingInstanceRow[] {
  return db.getAll<CuttingInstanceRow>(
    'SELECT * FROM cutting_instances ORDER BY created_at DESC LIMIT 50',
  )
}

export function getCuttingInstance(db: DbHandle, instanceId: string): CuttingInstanceRow | undefined {
  return db.getOne<CuttingInstanceRow>('SELECT * FROM cutting_instances WHERE id = ?', [instanceId])
}

export function updateInstanceStatus(
  db: DbHandle,
  instanceId: string,
  status: InstanceStatus,
): void {
  const now = new Date().toISOString()
  db.run('UPDATE cutting_instances SET status = ?, updated_at = ? WHERE id = ?', [
    status,
    now,
    instanceId,
  ])
}

export function updateCuttingInstanceMaterial(
  db: DbHandle,
  instanceId: string,
  material: string,
  thicknessMm: number,
): void {
  const now = new Date().toISOString()
  db.run('UPDATE cutting_instances SET material = ?, thickness_mm = ?, updated_at = ? WHERE id = ?', [
    material,
    thicknessMm,
    now,
    instanceId,
  ])
}

export function createFreshSheet(
  db: DbHandle,
  material: string,
  thicknessMm: number,
  widthMm: number,
  heightMm: number,
  options?: { serialNumber?: string; notes?: string },
): SheetRow {
  const id = uuid()
  const serial = options?.serialNumber ?? generateSerialNumber(db, 'fresh', material, thicknessMm)
  const boundary = {
    widthMm,
    heightMm,
    outline: {
      closed: true,
      points: [
        { x: 0, y: 0 },
        { x: widthMm, y: 0 },
        { x: widthMm, y: heightMm },
        { x: 0, y: heightMm },
      ],
    },
  }
  const area = widthMm * heightMm
  db.run(
    `INSERT INTO sheets (id, type, material, thickness_mm, boundary_geometry_json, area_mm2, status, serial_number, notes)
     VALUES (?, 'fresh', ?, ?, ?, ?, 'available', ?, ?)`,
    [id, material, thicknessMm, JSON.stringify(boundary), area, serial, options?.notes ?? null],
  )
  return db.getOne<SheetRow>('SELECT * FROM sheets WHERE id = ?', [id])!
}

export function listAvailableSheets(
  db: DbHandle,
  material: string,
  thicknessMm: number,
): SheetRow[] {
  return db.getAll<SheetRow>(
    `SELECT * FROM sheets WHERE material = ? AND thickness_mm = ? AND status = 'available' ORDER BY area_mm2 DESC`,
    [material, thicknessMm],
  )
}

export function listAvailableRemnants(db: DbHandle): SheetRow[] {
  return db.getAll<SheetRow>(
    `SELECT * FROM sheets WHERE type = 'remnant' AND status = 'available' ORDER BY created_at DESC`,
  )
}

export function listAvailableFreshSheets(db: DbHandle): SheetRow[] {
  return db.getAll<SheetRow>(
    `SELECT * FROM sheets WHERE type = 'fresh' AND status = 'available' ORDER BY area_mm2 ASC`,
  )
}

export function getSheetById(db: DbHandle, sheetId: string): SheetRow | undefined {
  return db.getOne<SheetRow>('SELECT * FROM sheets WHERE id = ?', [sheetId])
}

export function createRemnantSheet(
  db: DbHandle,
  parentSheetId: string,
  instanceId: string,
  material: string,
  thicknessMm: number,
  boundaryGeometryJson: string,
  areaMm2: number,
): SheetRow {
  const id = uuid()
  const parentSerial = getSheetSerialById(db, parentSheetId)
  const serial = generateSerialNumber(db, 'remnant', material, thicknessMm)
  db.run(
    `INSERT INTO sheets (id, type, material, thickness_mm, boundary_geometry_json, area_mm2, status,
     created_from_instance_id, serial_number, parent_serial_number)
     VALUES (?, 'remnant', ?, ?, ?, ?, 'available', ?, ?, ?)`,
    [
      id,
      material,
      thicknessMm,
      boundaryGeometryJson,
      areaMm2,
      instanceId,
      serial,
      parentSerial ?? null,
    ],
  )
  db.run(
    `INSERT INTO remnant_events (id, parent_sheet_id, resulting_sheet_id, instance_id)
     VALUES (?, ?, ?, ?)`,
    [uuid(), parentSheetId, id, instanceId],
  )
  return db.getOne<SheetRow>('SELECT * FROM sheets WHERE id = ?', [id])!
}

export function markSheetConsumed(db: DbHandle, sheetId: string): void {
  const now = new Date().toISOString()
  db.run(`UPDATE sheets SET status = 'consumed', updated_at = ? WHERE id = ?`, [now, sheetId])
}

export function saveSourceFile(
  db: DbHandle,
  instanceId: string,
  filename: string,
  rawBlob: Uint8Array,
  warnings: string[],
): string {
  const id = uuid()
  db.run(
    `INSERT INTO source_files (id, instance_id, filename, raw_blob, warnings_json, parsed_at)
     VALUES (?, ?, ?, ?, ?, datetime('now'))`,
    [id, instanceId, filename, rawBlob, JSON.stringify(warnings)],
  )
  return id
}

export function updatePartGeometry(
  db: DbHandle,
  partId: string,
  geometryJson: string,
  allowRotation = true,
): void {
  db.run('UPDATE parts SET geometry_json = ?, allow_rotation = ? WHERE id = ?', [
    geometryJson,
    allowRotation ? 1 : 0,
    partId,
  ])
}

export function listPartIdsForInstance(db: DbHandle, instanceId: string): string[] {
  return db
    .getAll<{ id: string }>('SELECT id FROM parts WHERE instance_id = ? ORDER BY rowid', [instanceId])
    .map((row) => row.id)
}

export function reassignPartsToInstance(
  db: DbHandle,
  partIds: string[],
  instanceId: string,
): void {
  for (const partId of partIds) {
    db.run('UPDATE parts SET instance_id = ? WHERE id = ?', [instanceId, partId])
  }
}

export function savePart(
  db: DbHandle,
  sourceFileId: string,
  instanceId: string,
  label: string,
  geometryJson: string,
  qtyRequested: number,
  layer: 'cut' | 'mark' = 'cut',
): string {
  const id = uuid()
  db.run(
    `INSERT INTO parts (id, source_file_id, instance_id, label, geometry_json, qty_requested, layer)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [id, sourceFileId, instanceId, label, geometryJson, qtyRequested, layer],
  )
  return id
}

export function listPartsForInstance(db: DbHandle, instanceId: string) {
  return db.getAll<{
    id: string
    label: string
    geometry_json: string
    qty_requested: number
    warnings_json?: string
  }>(
    `SELECT p.*, sf.warnings_json FROM parts p
     JOIN source_files sf ON sf.id = p.source_file_id
     WHERE p.instance_id = ?`,
    [instanceId],
  )
}

export function saveNestResult(
  db: DbHandle,
  instanceId: string,
  sheetId: string,
  layoutJson: string,
  utilizationPct: number,
  estCutLengthMm: number,
  estPierceCount: number,
): string {
  const id = uuid()
  db.run(
    `INSERT INTO nest_results (id, instance_id, sheet_id, layout_geometry_json, utilization_pct, est_cut_length_mm, est_pierce_count)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [id, instanceId, sheetId, layoutJson, utilizationPct, estCutLengthMm, estPierceCount],
  )
  db.run(
    `UPDATE cutting_instances SET nest_result_id = ?, status = 'nested', updated_at = datetime('now') WHERE id = ?`,
    [id, instanceId],
  )
  return id
}
