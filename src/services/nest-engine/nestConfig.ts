/** Nesting layout parameters (aligned with industry tools like Kenzap Nesting). */

export type RotationStepDeg = 90 | 45 | 15

export interface NestLayoutConfig {
  /** Gap between parts and sheet edge (mm). */
  sheetMarginMm: number
  /** Minimum gap between part bounding boxes (mm). */
  partSpacingMm: number
  /** Rotation increment when allowRotation is true. */
  rotationStepDeg: RotationStepDeg
  /** Milliseconds to spend trying alternate part orderings. */
  optimizationBudgetMs: number
}

export const DEFAULT_NEST_LAYOUT: NestLayoutConfig = {
  sheetMarginMm: 5,
  partSpacingMm: 2,
  rotationStepDeg: 90,
  optimizationBudgetMs: 800,
}

export interface NestOptions {
  fillSheet?: boolean
  layout?: Partial<NestLayoutConfig>
}

export function resolveNestLayout(options: NestOptions = {}): NestLayoutConfig {
  return { ...DEFAULT_NEST_LAYOUT, ...options.layout }
}

export function rotationAngles(step: RotationStepDeg, allowRotation: boolean): number[] {
  if (!allowRotation) return [0]
  const angles: number[] = []
  for (let deg = 0; deg < 360; deg += step) {
    angles.push(deg)
  }
  return angles
}
