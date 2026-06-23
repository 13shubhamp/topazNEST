export const INVENTORY_CSV_HEADER =
  'serial_number,type,material,thickness_mm,width_mm,height_mm,status,parent_serial_number,notes'

export type InventorySheetType = 'fresh' | 'remnant'
export type InventorySheetStatus = 'available' | 'reserved' | 'consumed' | 'scrap'

export interface InventoryCsvRow {
  serial_number: string
  type: InventorySheetType
  material: string
  thickness_mm: number
  width_mm: number
  height_mm: number
  status: InventorySheetStatus
  parent_serial_number: string
  notes: string
}

export interface InventoryParseResult {
  rows: InventoryCsvRow[]
  errors: string[]
}

const VALID_TYPES = new Set<InventorySheetType>(['fresh', 'remnant'])
const VALID_STATUS = new Set<InventorySheetStatus>(['available', 'reserved', 'consumed', 'scrap'])

export function parseCsvLine(line: string): string[] {
  const fields: string[] = []
  let current = ''
  let inQuotes = false

  for (let i = 0; i < line.length; i++) {
    const char = line[i]
    if (char === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"'
        i++
      } else {
        inQuotes = !inQuotes
      }
      continue
    }
    if (char === ',' && !inQuotes) {
      fields.push(current.trim())
      current = ''
      continue
    }
    current += char
  }
  fields.push(current.trim())
  return fields
}

function escapeCsvField(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`
  }
  return value
}

export function inventoryRowToCsvLine(row: InventoryCsvRow): string {
  return [
    row.serial_number,
    row.type,
    row.material,
    String(row.thickness_mm),
    String(row.width_mm),
    String(row.height_mm),
    row.status,
    row.parent_serial_number,
    row.notes,
  ]
    .map(escapeCsvField)
    .join(',')
}

export function inventoryToCsv(rows: InventoryCsvRow[]): string {
  const lines = [
    '# TopazNEST sheet inventory — upload replaces stock; serial_number is the unique key.',
    '# status: available | reserved | consumed | scrap',
    INVENTORY_CSV_HEADER,
    ...rows.map(inventoryRowToCsvLine),
  ]
  return `${lines.join('\n')}\n`
}

export function parseInventoryCsv(text: string): InventoryParseResult {
  const rows: InventoryCsvRow[] = []
  const errors: string[] = []
  const lines = text.split(/\r?\n/).filter((line) => line.trim() && !line.trim().startsWith('#'))

  if (lines.length === 0) {
    return { rows, errors: ['CSV is empty'] }
  }

  const normalizeHeader = (value: string) =>
    value.trim().toLowerCase().replace(/^\ufeff/, '')

  const header = parseCsvLine(lines[0]).map(normalizeHeader)
  const expected = INVENTORY_CSV_HEADER.split(',').map(normalizeHeader)
  if (header.join(',') !== expected.join(',')) {
    errors.push(`Expected header: ${INVENTORY_CSV_HEADER}`)
  }

  const serials = new Set<string>()

  for (let i = 1; i < lines.length; i++) {
    const fields = parseCsvLine(lines[i])
    if (fields.length < 9) {
      errors.push(`Line ${i + 1}: expected 9 columns, got ${fields.length}`)
      continue
    }

    const [
      serial_number,
      typeRaw,
      material,
      thicknessRaw,
      widthRaw,
      heightRaw,
      statusRaw,
      parent_serial_number,
      notes,
    ] = fields

    if (!serial_number) {
      errors.push(`Line ${i + 1}: serial_number is required`)
      continue
    }

    if (serials.has(serial_number)) {
      errors.push(`Line ${i + 1}: duplicate serial_number "${serial_number}"`)
      continue
    }
    serials.add(serial_number)

    const type = typeRaw.toLowerCase() as InventorySheetType
    if (!VALID_TYPES.has(type)) {
      errors.push(`Line ${i + 1}: invalid type "${typeRaw}"`)
      continue
    }

    const status = statusRaw.toLowerCase() as InventorySheetStatus
    if (!VALID_STATUS.has(status)) {
      errors.push(`Line ${i + 1}: invalid status "${statusRaw}"`)
      continue
    }

    const thickness_mm = Number(thicknessRaw)
    const width_mm = Number(widthRaw)
    const height_mm = Number(heightRaw)
    if (!Number.isFinite(thickness_mm) || thickness_mm <= 0) {
      errors.push(`Line ${i + 1}: invalid thickness_mm`)
      continue
    }
    if (!Number.isFinite(width_mm) || width_mm <= 0) {
      errors.push(`Line ${i + 1}: invalid width_mm`)
      continue
    }
    if (!Number.isFinite(height_mm) || height_mm <= 0) {
      errors.push(`Line ${i + 1}: invalid height_mm`)
      continue
    }

    rows.push({
      serial_number,
      type,
      material: material.toUpperCase(),
      thickness_mm,
      width_mm,
      height_mm,
      status,
      parent_serial_number,
      notes,
    })
  }

  return { rows, errors }
}

export const SAMPLE_INVENTORY_ROWS: InventoryCsvRow[] = [
  {
    serial_number: 'MS-2-F-001',
    type: 'fresh',
    material: 'MS',
    thickness_mm: 2,
    width_mm: 2500,
    height_mm: 6500,
    status: 'available',
    parent_serial_number: '',
    notes: 'Full bed mild steel 2 mm',
  },
  {
    serial_number: 'MS-2-F-002',
    type: 'fresh',
    material: 'MS',
    thickness_mm: 2,
    width_mm: 1250,
    height_mm: 2500,
    status: 'available',
    parent_serial_number: '',
    notes: 'Half sheet mild steel 2 mm',
  },
  {
    serial_number: 'SS-1-F-001',
    type: 'fresh',
    material: 'SS',
    thickness_mm: 1,
    width_mm: 2500,
    height_mm: 6500,
    status: 'available',
    parent_serial_number: '',
    notes: 'Full bed stainless 1 mm',
  },
]
