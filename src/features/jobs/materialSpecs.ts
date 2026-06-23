export interface SheetMaterialSpec {
  material: string
  thicknessMm: number
  label: string
}

/** Supported stock types aligned with default inventory. */
export const SUPPORTED_SHEET_SPECS: SheetMaterialSpec[] = [
  { material: 'MS', thicknessMm: 2, label: 'Mild steel — 2 mm' },
  { material: 'SS', thicknessMm: 1, label: 'Stainless steel — 1 mm' },
]

export function formatMaterialSpec(material: string, thicknessMm: number): string {
  return `${material} ${thicknessMm} mm`
}

export function findMaterialSpec(material: string, thicknessMm: number): SheetMaterialSpec | undefined {
  return SUPPORTED_SHEET_SPECS.find(
    (s) => s.material === material && s.thicknessMm === thicknessMm,
  )
}

export function defaultMaterialSpec(): SheetMaterialSpec {
  return SUPPORTED_SHEET_SPECS[0]
}
