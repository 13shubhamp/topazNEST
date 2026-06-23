import type { ParsedPart } from '../ingestion/partTypes'
import { formatMaterialSpec } from './materialSpecs'

export function materialKey(material: string, thicknessMm: number): string {
  return `${material}|${thicknessMm}`
}

export function parseMaterialKey(key: string): { material: string; thicknessMm: number } {
  const [material, thickness] = key.split('|')
  return { material, thicknessMm: Number(thickness) }
}

export interface MaterialPartGroup {
  key: string
  material: string
  thicknessMm: number
  label: string
  parts: ParsedPart[]
}

export function groupPartsByMaterial(parts: ParsedPart[]): MaterialPartGroup[] {
  const map = new Map<string, MaterialPartGroup>()
  for (const part of parts) {
    const key = materialKey(part.material, part.thicknessMm)
    const existing = map.get(key)
    if (existing) {
      existing.parts.push(part)
    } else {
      map.set(key, {
        key,
        material: part.material,
        thicknessMm: part.thicknessMm,
        label: formatMaterialSpec(part.material, part.thicknessMm),
        parts: [part],
      })
    }
  }
  return [...map.values()]
}
