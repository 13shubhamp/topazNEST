/** Shared part types for SVG and DXF ingestion. */

import type { PartGeometry } from '../../services/geometry/types'

export interface ParseWarning {
  code: string
  message: string
}

export interface ParsedPart {
  id: string
  label: string
  geometry: PartGeometry
  layer: 'cut' | 'mark'
  areaMm2: number
  material: string
  thicknessMm: number
  /** When true, re-nest keeps this shape (manual rotation applied). */
  orientationLocked?: boolean
}

export interface PartParseResult {
  parts: ParsedPart[]
  warnings: ParseWarning[]
}
