import type { NestPartInput, NestProgress, Placement } from '../nest-engine/nestBridge'

/** True when every requested part quantity was placed on the sheet. */
export function nestFulfillsOrder(result: NestProgress, inputs: NestPartInput[]): boolean {
  for (const input of inputs) {
    const placed = result.placements.filter((p) =>
      p.partId.startsWith(`${input.partId}-`),
    ).length
    if (placed < input.quantity) return false
  }
  return inputs.length > 0
}

export function countPlacedForPart(placements: Placement[], partId: string): number {
  return placements.filter((p) => p.partId.startsWith(`${partId}-`)).length
}

export function sheetArea(widthMm: number, heightMm: number): number {
  return widthMm * heightMm
}
