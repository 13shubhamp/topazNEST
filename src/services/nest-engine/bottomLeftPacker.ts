import type { PartGeometry } from '../geometry/types'
import {
  boundsFromGeometry,
  polygonArea,
  rotatePoints,
  translatePoints,
} from '../geometry/types'
import { polygonsViolateGap } from '../geometry/polygonCollision'
import type { NestEngine, NestPartInput, NestProgress, Placement } from './nestBridge'
import { resolveNestLayout, rotationAngles, type NestOptions } from './nestConfig'
import { ORDERING_STRATEGIES, orderPackItems } from './orderingStrategies'
import { compactPlacements } from './placementCompaction'
import type { PackItem } from './packTypes'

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
  const origin = { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 }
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

function normalizeGeometry(geometry: PartGeometry): PartGeometry {
  const b = boundsFromGeometry(geometry)
  return translateGeometry(geometry, -b.minX, -b.minY)
}

function worldOuterPoints(placement: Placement) {
  return translatePoints(placement.geometry.outer.points, placement.x, placement.y)
}

function placedBounds(placement: Placement) {
  const b = boundsFromGeometry(placement.geometry)
  return {
    minX: b.minX + placement.x,
    minY: b.minY + placement.y,
    maxX: b.maxX + placement.x,
    maxY: b.maxY + placement.y,
  }
}

function aabbOverlaps(
  a: ReturnType<typeof placedBounds>,
  b: ReturnType<typeof placedBounds>,
  gap: number,
): boolean {
  return !(
    a.maxX + gap <= b.minX ||
    b.maxX + gap <= a.minX ||
    a.maxY + gap <= b.minY ||
    b.maxY + gap <= a.minY
  )
}

function collidesWithPlaced(trial: Placement, placements: Placement[], spacing: number): boolean {
  const trialOuter = worldOuterPoints(trial)
  const trialBounds = placedBounds(trial)

  for (const existing of placements) {
    const existingBounds = placedBounds(existing)
    if (!aabbOverlaps(trialBounds, existingBounds, spacing)) continue

    const existingOuter = worldOuterPoints(existing)
    if (polygonsViolateGap(trialOuter, existingOuter, spacing)) return true
  }
  return false
}

interface OrientedPart {
  templateId: string
  label: string
  geometry: PartGeometry
  rotationDeg: number
  area: number
}

function buildOrientedVariants(item: PackItem, rotationStep: number): OrientedPart[] {
  const normalized = normalizeGeometry(item.geometry)
  const angles = rotationAngles(rotationStep as 90 | 45 | 15, item.allowRotation)
  return angles.map((rotationDeg) => {
    const geometry =
      rotationDeg === 0 ? normalized : normalizeGeometry(rotateGeometry(normalized, rotationDeg))
    return {
      templateId: item.templateId,
      label: item.label,
      geometry,
      rotationDeg,
      area: polygonArea(geometry.outer.points),
    }
  })
}

/**
 * Candidate positions inspired by SVGnest / Deepnest NFP point generation:
 * bottom-left corners plus vertices of placed parts as attachment points.
 */
function candidatePositions(
  geometry: PartGeometry,
  placements: Placement[],
  sheetWidthMm: number,
  sheetHeightMm: number,
  margin: number,
  spacing: number,
): Array<{ x: number; y: number }> {
  const b = boundsFromGeometry(geometry)
  const positions = new Map<string, { x: number; y: number }>()

  const add = (x: number, y: number) => {
    const key = `${x.toFixed(2)},${y.toFixed(2)}`
    if (!positions.has(key)) positions.set(key, { x, y })
  }

  add(margin - b.minX, margin - b.minY)

  for (const placement of placements) {
    const pb = placedBounds(placement)
    add(pb.maxX + spacing - b.minX, pb.minY)
    add(pb.minX, pb.maxY + spacing - b.minY)
    add(pb.maxX + spacing - b.minX, margin - b.minY)
    add(margin - b.minX, pb.maxY + spacing - b.minY)

    for (const vertex of placement.geometry.outer.points) {
      const vx = placement.x + vertex.x
      const vy = placement.y + vertex.y
      add(vx + spacing - b.minX, vy - b.minY)
      add(vx - b.minX, vy + spacing - b.minY)
      add(vx - b.minX, vy - b.minY)
    }
  }

  const usable: Array<{ x: number; y: number }> = []
  for (const pos of positions.values()) {
    const maxX = pos.x + b.maxX
    const maxY = pos.y + b.maxY
    if (pos.x + b.minX >= margin && pos.y + b.minY >= margin) {
      if (maxX <= sheetWidthMm - margin && maxY <= sheetHeightMm - margin) {
        usable.push(pos)
      }
    }
  }

  usable.sort((a, b) => (a.y !== b.y ? a.y - b.y : a.x - b.x))
  return usable
}

function utilization(placements: Placement[], sheetArea: number): number {
  if (sheetArea <= 0) return 0
  const used = placements.reduce((sum, p) => sum + polygonArea(p.geometry.outer.points), 0)
  return (used / sheetArea) * 100
}

function packOnce(
  items: PackItem[],
  sheetWidthMm: number,
  sheetHeightMm: number,
  layout: ReturnType<typeof resolveNestLayout>,
  fillSheet: boolean,
): { placements: Placement[]; utilizationPct: number; iteration: number } {
  const spacing = Math.max(layout.partSpacingMm, ...items.map((p) => p.spacingMm))
  const margin = layout.sheetMarginMm
  const placements: Placement[] = []
  const placedCounts = new Map<string, number>()
  let iteration = 0
  const sheetArea = sheetWidthMm * sheetHeightMm

  const queue = [...items]

  while (true) {
    let placedThisRound = false

    for (const item of queue) {
      const count = placedCounts.get(item.templateId) ?? 0
      const maxQty = fillSheet ? Number.MAX_SAFE_INTEGER : Math.max(item.quantity, 1)
      if (count >= maxQty) continue

      const variants = buildOrientedVariants(item, layout.rotationStepDeg)
      let best: { variant: OrientedPart; x: number; y: number; score: number } | null = null

      for (const variant of variants) {
        for (const pos of candidatePositions(
          variant.geometry,
          placements,
          sheetWidthMm,
          sheetHeightMm,
          margin,
          spacing,
        )) {
          const trial: Placement = {
            partId: item.templateId,
            label: item.label,
            x: pos.x,
            y: pos.y,
            rotationDeg: variant.rotationDeg,
            geometry: variant.geometry,
          }
          if (collidesWithPlaced(trial, placements, spacing)) continue
          const score = pos.y * 10_000 + pos.x
          if (!best || score < best.score) {
            best = { variant, x: pos.x, y: pos.y, score }
          }
        }
      }

      if (!best) continue

      iteration++
      const instanceIndex = count
      placedCounts.set(item.templateId, instanceIndex + 1)
      placements.push({
        partId: `${item.templateId}-${instanceIndex}`,
        label: best.variant.label,
        x: best.x,
        y: best.y,
        rotationDeg: best.variant.rotationDeg,
        geometry: best.variant.geometry,
      })
      placedThisRound = true
    }

    if (!placedThisRound) break
  }

  const compacted = compactPlacements(placements, sheetWidthMm, sheetHeightMm, margin, spacing)

  return {
    placements: compacted,
    utilizationPct: utilization(compacted, sheetArea),
    iteration,
  }
}

/**
 * Hybrid heuristic packer combining ideas from:
 * - SVGnest / Deepnest: vertex attachment points, compaction, multi-ordering search
 * - Sparrow / Kenzap: configurable rotation step and optimization budget (WASM Sparrow when bundled)
 *
 * Uses polygon-accurate gap checks instead of pure AABB overlap.
 */
export const bottomLeftPackerEngine: NestEngine = {
  name: 'hybrid-heuristic',

  async nest(parts, sheetWidthMm, sheetHeightMm, onProgress, signal, options: NestOptions = {}) {
    const layout = resolveNestLayout(options)
    const fillSheet = options.fillSheet ?? false
    const items: PackItem[] = parts.map((p) => ({
      templateId: p.partId,
      label: p.label,
      geometry: p.geometry,
      quantity: p.quantity,
      allowRotation: p.allowRotation,
      spacingMm: p.spacingMm,
    }))

    const deadline = Date.now() + layout.optimizationBudgetMs
    let bestResult = packOnce(
      orderPackItems(items, 'area-desc'),
      sheetWidthMm,
      sheetHeightMm,
      layout,
      fillSheet,
    )
    let attempt = 0

    const tryPack = (ordered: PackItem[]) => {
      const trial = packOnce(ordered, sheetWidthMm, sheetHeightMm, layout, fillSheet)
      if (trial.utilizationPct > bestResult.utilizationPct) {
        bestResult = trial
        onProgress({
          placements: [...bestResult.placements],
          utilizationPct: bestResult.utilizationPct,
          sheetWidthMm,
          sheetHeightMm,
          complete: false,
          iteration: bestResult.iteration,
        })
      }
    }

    for (const strategy of ORDERING_STRATEGIES) {
      if (Date.now() >= deadline) break
      if (signal?.aborted) break
      tryPack(orderPackItems(items, strategy, attempt))
      attempt++
      await new Promise((r) => setTimeout(r, 0))
    }

    while (Date.now() < deadline) {
      if (signal?.aborted) break
      attempt++
      tryPack(orderPackItems(items, 'shuffle', attempt))
      await new Promise((r) => setTimeout(r, 0))
    }

    const result: NestProgress = {
      placements: bestResult.placements,
      utilizationPct: bestResult.utilizationPct,
      sheetWidthMm,
      sheetHeightMm,
      complete: true,
      iteration: bestResult.iteration,
    }
    onProgress(result)
    return result
  },
}

export function partsToPackItems(parts: NestPartInput[]): PackItem[] {
  return parts.map((p) => ({
    templateId: p.partId,
    label: p.label,
    geometry: p.geometry,
    quantity: p.quantity,
    allowRotation: p.allowRotation,
    spacingMm: p.spacingMm,
  }))
}

export { type PackItem } from './packTypes'
