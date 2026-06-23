import type { DbHandle } from '../db/connection'

function padSeq(n: number): string {
  return String(n).padStart(3, '0')
}

/** Generate the next unique serial for a sheet type/material/thickness combo. */
export function generateSerialNumber(
  db: DbHandle,
  type: 'fresh' | 'remnant',
  material: string,
  thicknessMm: number,
): string {
  const prefix =
    type === 'fresh'
      ? `${material}-${thicknessMm}-F`
      : `RM-${material}-${thicknessMm}`

  const existing = db.getAll<{ serial_number: string }>(
    `SELECT serial_number FROM sheets WHERE serial_number LIKE ? ORDER BY serial_number DESC`,
    [`${prefix}-%`],
  )

  let maxSeq = 0
  for (const row of existing) {
    const match = row.serial_number.match(/-(\d+)$/)
    if (match) {
      maxSeq = Math.max(maxSeq, parseInt(match[1], 10))
    }
  }

  return `${prefix}-${padSeq(maxSeq + 1)}`
}

export function getSheetSerialById(db: DbHandle, sheetId: string): string | undefined {
  const row = db.getOne<{ serial_number: string | null }>(
    'SELECT serial_number FROM sheets WHERE id = ?',
    [sheetId],
  )
  return row?.serial_number ?? undefined
}
