import { polygonArea } from '../geometry/types'
import type { PackItem } from './packTypes'

export type OrderingStrategyId =
  | 'area-desc'
  | 'area-asc'
  | 'width-desc'
  | 'height-desc'
  | 'perimeter-desc'
  | 'shuffle'

function perimeter(points: { x: number; y: number }[]): number {
  let len = 0
  for (let i = 0; i < points.length; i++) {
    const a = points[i]
    const b = points[(i + 1) % points.length]
    len += Math.hypot(b.x - a.x, b.y - a.y)
  }
  return len
}

function bounds(points: { x: number; y: number }[]) {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const p of points) {
    minX = Math.min(minX, p.x)
    minY = Math.min(minY, p.y)
    maxX = Math.max(maxX, p.x)
    maxY = Math.max(maxY, p.y)
  }
  return { width: maxX - minX, height: maxY - minY }
}

export function orderPackItems(items: PackItem[], strategy: OrderingStrategyId, seed = 0): PackItem[] {
  const copy = [...items]
  switch (strategy) {
    case 'area-desc':
      return copy.sort(
        (a, b) =>
          polygonArea(b.geometry.outer.points) * b.quantity -
          polygonArea(a.geometry.outer.points) * a.quantity,
      )
    case 'area-asc':
      return copy.sort(
        (a, b) =>
          polygonArea(a.geometry.outer.points) * a.quantity -
          polygonArea(b.geometry.outer.points) * b.quantity,
      )
    case 'width-desc':
      return copy.sort(
        (a, b) => bounds(b.geometry.outer.points).width - bounds(a.geometry.outer.points).width,
      )
    case 'height-desc':
      return copy.sort(
        (a, b) => bounds(b.geometry.outer.points).height - bounds(a.geometry.outer.points).height,
      )
    case 'perimeter-desc':
      return copy.sort(
        (a, b) => perimeter(b.geometry.outer.points) - perimeter(a.geometry.outer.points),
      )
    case 'shuffle':
      return shuffle(copy, seed)
    default:
      return copy
  }
}

function shuffle<T>(arr: T[], seed: number): T[] {
  const copy = [...arr]
  let s = seed
  for (let i = copy.length - 1; i > 0; i--) {
    s = (s * 1103515245 + 12345) & 0x7fffffff
    const j = s % (i + 1)
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}

export const ORDERING_STRATEGIES: OrderingStrategyId[] = [
  'area-desc',
  'width-desc',
  'height-desc',
  'perimeter-desc',
  'area-asc',
  'shuffle',
]
