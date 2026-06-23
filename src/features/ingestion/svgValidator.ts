import type { ParseWarning, ParsedPart } from './partTypes'

export interface ValidationResult {
  valid: boolean
  warnings: ParseWarning[]
  errors: ParseWarning[]
}

export function validateParsedParts(parts: ParsedPart[]): ValidationResult {
  const warnings: ParseWarning[] = []
  const errors: ParseWarning[] = []

  if (parts.length === 0) {
    errors.push({ code: 'NO_PARTS', message: 'No closed contours found to nest' })
  }

  for (const part of parts) {
    if (!part.geometry.outer.closed) {
      errors.push({ code: 'OPEN_OUTER', message: `Part "${part.label}" has open outer contour` })
    }
    if (part.areaMm2 <= 0) {
      warnings.push({ code: 'ZERO_AREA', message: `Part "${part.label}" has zero or negative area` })
    }
    if (part.geometry.outer.points.length < 3) {
      errors.push({ code: 'DEGENERATE', message: `Part "${part.label}" has fewer than 3 points` })
    }
  }

  return {
    valid: errors.length === 0,
    warnings,
    errors,
  }
}
