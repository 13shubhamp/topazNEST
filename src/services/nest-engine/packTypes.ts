import type { PartGeometry } from '../geometry/types'

export interface PackItem {
  templateId: string
  label: string
  geometry: PartGeometry
  quantity: number
  allowRotation: boolean
  spacingMm: number
}
