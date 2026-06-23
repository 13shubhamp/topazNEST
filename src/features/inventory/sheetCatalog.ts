import { MACHINE_BED } from '../../services/geometry/types'

export interface FreshSheetPreset {
  id: string
  label: string
  widthMm: number
  heightMm: number
  material: string
  thicknessMm: number
}

export const FRESH_SHEET_PRESETS: FreshSheetPreset[] = [
  {
    id: 'ms-2mm-2500x6500',
    label: 'MS 2 mm — full bed (2500×6500)',
    widthMm: MACHINE_BED.widthMm,
    heightMm: MACHINE_BED.heightMm,
    material: 'MS',
    thicknessMm: 2,
  },
  {
    id: 'ms-2mm-1250x2500',
    label: 'MS 2 mm — half sheet (1250×2500)',
    widthMm: 1250,
    heightMm: 2500,
    material: 'MS',
    thicknessMm: 2,
  },
  {
    id: 'ss-1mm-2500x6500',
    label: 'SS 1 mm — full bed (2500×6500)',
    widthMm: MACHINE_BED.widthMm,
    heightMm: MACHINE_BED.heightMm,
    material: 'SS',
    thicknessMm: 1,
  },
]

export function findPreset(id: string): FreshSheetPreset | undefined {
  return FRESH_SHEET_PRESETS.find((p) => p.id === id)
}
