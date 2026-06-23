import type { PartGeometry, Point2d } from '../../services/geometry/types'
import {
  boundsFromGeometry,
  polygonArea,
  rotatePoints,
  translatePoints,
} from '../../services/geometry/types'

export interface NestPartInput {
  partId: string
  label: string
  geometry: PartGeometry
  quantity: number
  allowRotation: boolean
  spacingMm: number
}

export interface Placement {
  partId: string
  label: string
  x: number
  y: number
  rotationDeg: number
  geometry: PartGeometry
}

export interface NestProgress {
  placements: Placement[]
  utilizationPct: number
  sheetWidthMm: number
  sheetHeightMm: number
  complete: boolean
  iteration: number
}

import type { NestOptions } from './nestConfig'

export type { NestOptions, NestLayoutConfig, RotationStepDeg } from './nestConfig'
export { DEFAULT_NEST_LAYOUT, resolveNestLayout } from './nestConfig'

export interface NestEngine {
  name: string
  nest(
    parts: NestPartInput[],
    sheetWidthMm: number,
    sheetHeightMm: number,
    onProgress: (progress: NestProgress) => void,
    signal?: AbortSignal,
    options?: NestOptions,
  ): Promise<NestProgress>
}

function placedBounds(placement: Placement): ReturnType<typeof boundsFromGeometry> {
  const b = boundsFromGeometry(placement.geometry)
  return {
    minX: b.minX + placement.x,
    minY: b.minY + placement.y,
    maxX: b.maxX + placement.x,
    maxY: b.maxY + placement.y,
  }
}

function overlaps(
  a: ReturnType<typeof boundsFromGeometry>,
  b: ReturnType<typeof boundsFromGeometry>,
  gap: number,
): boolean {
  return !(
    a.maxX + gap <= b.minX ||
    b.maxX + gap <= a.minX ||
    a.maxY + gap <= b.minY ||
    b.maxY + gap <= a.minY
  )
}

function normalizeGeometry(geometry: PartGeometry): PartGeometry {
  const b = boundsFromGeometry(geometry)
  return translateGeometry(geometry, -b.minX, -b.minY)
}

function translateGeometry(geometry: PartGeometry, dx: number, dy: number): PartGeometry {
  return {
    outer: { ...geometry.outer, points: translatePoints(geometry.outer.points, dx, dy) },
    holes: geometry.holes.map((h) => ({
      ...h,
      points: translatePoints(h.points, dx, dy),
    })),
  }
}

function rotateGeometry(geometry: PartGeometry, angleDeg: number): PartGeometry {
  const b = boundsFromGeometry(geometry)
  const origin: Point2d = { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 }
  return {
    outer: {
      ...geometry.outer,
      points: rotatePoints(geometry.outer.points, angleDeg, origin),
    },
    holes: geometry.holes.map((h) => ({
      ...h,
      points: rotatePoints(h.points, angleDeg, origin),
    })),
  }
}

function orientationsForPart(
  geometry: PartGeometry,
  allowRotation: boolean,
): Array<{ geometry: PartGeometry; rotationDeg: number }> {
  const normalized = normalizeGeometry(geometry)
  if (!allowRotation) return [{ geometry: normalized, rotationDeg: 0 }]
  const rotated = normalizeGeometry(rotateGeometry(normalized, 90))
  return [
    { geometry: normalized, rotationDeg: 0 },
    { geometry: rotated, rotationDeg: 90 },
  ]
}

interface PackCandidate {
  templateId: string
  label: string
  geometry: PartGeometry
  rotationDeg: number
}

function buildCandidates(parts: NestPartInput[]): PackCandidate[] {
  const candidates: PackCandidate[] = []
  for (const part of parts) {
    for (const { geometry, rotationDeg } of orientationsForPart(part.geometry, part.allowRotation)) {
      candidates.push({
        templateId: part.partId,
        label: part.label,
        geometry,
        rotationDeg,
      })
    }
  }
  return candidates
}

function pickBestCandidate(
  candidates: PackCandidate[],
  placements: Placement[],
  placedCounts: Map<string, number>,
  sheetWidthMm: number,
  sheetHeightMm: number,
  spacing: number,
  cursorX: number,
  cursorY: number,
  rowHeight: number,
): { candidate: PackCandidate; x: number; y: number; partW: number; partH: number } | null {
  let best: {
    candidate: PackCandidate
    x: number
    y: number
    partW: number
    partH: number
    score: number
  } | null = null

  for (const candidate of candidates) {
    const b = boundsFromGeometry(candidate.geometry)
    const partW = b.maxX - b.minX
    const partH = b.maxY - b.minY

    let x = cursorX
    let y = cursorY
    if (x + partW + spacing > sheetWidthMm) {
      x = spacing
      y = cursorY + rowHeight + spacing
    }
    if (y + partH + spacing > sheetHeightMm) continue

    const placement: Placement = {
      partId: candidate.templateId,
      label: candidate.label,
      x,
      y,
      rotationDeg: candidate.rotationDeg,
      geometry: candidate.geometry,
    }
    const pb = placedBounds(placement)
    if (placements.some((existing) => overlaps(pb, placedBounds(existing), spacing))) continue

    const area = partW * partH
    const placedCount = placedCounts.get(candidate.templateId) ?? 0
    const score = placedCount * 1_000_000 - area // prefer under-placed types, then larger parts
    if (!best || score < best.score) {
      best = { candidate, x, y, partW, partH, score }
    }
  }

  return best
}

/** Row-packing mock — replaces WASM engine until jagua-rs integration. */
export const mockNestEngine: NestEngine = {
  name: 'mock-row-packer',

  async nest(parts, sheetWidthMm, sheetHeightMm, onProgress, signal, options = {}) {
    const fillSheet = options.fillSheet ?? false
    const spacing = Math.max(...parts.map((p) => p.spacingMm), 2)
    const candidates = buildCandidates(parts)
    const maxPerTemplate = new Map(
      parts.map((p) => [p.partId, Math.max(p.quantity, 1)]),
    )
    const placedCounts = new Map<string, number>()
    const placements: Placement[] = []
    let cursorX = spacing
    let cursorY = spacing
    let rowHeight = 0
    let iteration = 0

    const sheetArea = sheetWidthMm * sheetHeightMm
    let usedArea = 0

    const emitProgress = (complete: boolean) => {
      onProgress({
        placements: [...placements],
        utilizationPct: sheetArea > 0 ? (usedArea / sheetArea) * 100 : 0,
        sheetWidthMm,
        sheetHeightMm,
        complete,
        iteration,
      })
    }

    while (true) {
      if (signal?.aborted) break

      const available = candidates.filter((c) => {
        const count = placedCounts.get(c.templateId) ?? 0
        const max = maxPerTemplate.get(c.templateId) ?? 1
        return count < max
      })
      if (available.length === 0) break

      const best = pickBestCandidate(
        available,
        placements,
        placedCounts,
        sheetWidthMm,
        sheetHeightMm,
        spacing,
        cursorX,
        cursorY,
        rowHeight,
      )
      if (!best) break

      iteration++
      const { candidate, x, y, partW, partH } = best
      const instanceIndex = placedCounts.get(candidate.templateId) ?? 0
      placedCounts.set(candidate.templateId, instanceIndex + 1)

      const placement: Placement = {
        partId: `${candidate.templateId}-${instanceIndex}`,
        label: candidate.label,
        x,
        y,
        rotationDeg: candidate.rotationDeg,
        geometry: candidate.geometry,
      }
      placements.push(placement)
      usedArea += polygonArea(candidate.geometry.outer.points)

      if (y > cursorY + 0.001) {
        cursorY = y
        rowHeight = partH
      } else {
        rowHeight = Math.max(rowHeight, partH)
      }
      cursorX = x + partW + spacing

      emitProgress(false)
      if (iteration % 4 === 0) {
        await new Promise((r) => setTimeout(r, 0))
      }
    }

    const result: NestProgress = {
      placements,
      utilizationPct: sheetArea > 0 ? (usedArea / sheetArea) * 100 : 0,
      sheetWidthMm,
      sheetHeightMm,
      complete: true,
      iteration,
    }
    emitProgress(true)
    return result
  },
}

export async function getNestEngine(): Promise<NestEngine> {
  const { resolveNestEngine } = await import('./engineRegistry')
  return resolveNestEngine()
}

export function normalizePlacementsToSheet(placements: Placement[]): Point2d[][] {
  return placements.map((p) => translatePoints(p.geometry.outer.points, p.x, p.y))
}
