import type { NestEngine, NestPartInput, NestProgress } from './nestBridge'
import { resolveNestLayout, type NestOptions } from './nestConfig'
import { bottomLeftPackerEngine } from './bottomLeftPacker'
import {
  buildJaguaStripInstance,
  parseStripWidthFromSvg,
  stripLayoutFitsSheet,
} from './jaguaInstance'
import { polygonsToPlacements, parsePlacedPolygonsFromSparrowSvg } from './sparrowLayoutParser'
import { polygonArea } from '../geometry/types'

type SparrowWorkerMessage =
  | { type: 'progress'; svg: string }
  | { type: 'done'; svg: string }
  | { type: 'error'; message: string }

let workerFactory: (() => Worker) | null = null

export function setSparrowWorkerFactory(factory: (() => Worker) | null): void {
  workerFactory = factory
}

function sparrowTimeLimitSec(layoutBudgetMs: number): number {
  return Math.max(5, Math.round(layoutBudgetMs / 1000))
}

function templatesFromParts(parts: NestPartInput[]) {
  const templates: Array<{ partId: string; label: string; geometry: NestPartInput['geometry'] }> =
    []
  for (const part of parts) {
    const qty = Math.max(part.quantity, 1)
    for (let i = 0; i < qty; i++) {
      templates.push({ partId: part.partId, label: part.label, geometry: part.geometry })
    }
  }
  return templates
}

function utilization(placements: NestProgress['placements'], sheetArea: number): number {
  if (sheetArea <= 0) return 0
  const used = placements.reduce((sum, p) => sum + polygonArea(p.geometry.outer.points), 0)
  return (used / sheetArea) * 100
}

/**
 * Sparrow via sparroWASM (jagua-rs collision + Sparrow optimizer).
 * Falls back to hybrid heuristic when WASM is unavailable or fails.
 */
export const sparrowWasmEngine: NestEngine = {
  name: 'sparrow-wasm',

  async nest(parts, sheetWidthMm, sheetHeightMm, onProgress, signal, options: NestOptions = {}) {
    const layout = resolveNestLayout(options)
    const fillSheet = options.fillSheet ?? false

    if (!workerFactory) {
      return bottomLeftPackerEngine.nest(
        parts,
        sheetWidthMm,
        sheetHeightMm,
        onProgress,
        signal,
        options,
      )
    }

    const instance = buildJaguaStripInstance(
      parts,
      sheetWidthMm,
      sheetHeightMm,
      layout,
      fillSheet,
    )

    return new Promise<NestProgress>((resolve) => {
      const worker = workerFactory!()
      let lastSvg = ''

      const finishWithFallback = async (reason: string) => {
        console.warn(`[sparrow-wasm] ${reason} — using hybrid heuristic`)
        worker.terminate()
        const fallback = await bottomLeftPackerEngine.nest(
          parts,
          sheetWidthMm,
          sheetHeightMm,
          onProgress,
          signal,
          options,
        )
        resolve(fallback)
      }

      const timeout = window.setTimeout(() => {
        void finishWithFallback('timed out')
      }, sparrowTimeLimitSec(layout.optimizationBudgetMs) * 1000 + 15_000)

      worker.onmessage = (event: MessageEvent<SparrowWorkerMessage>) => {
        if (signal?.aborted) {
          worker.terminate()
          clearTimeout(timeout)
          void finishWithFallback('aborted')
          return
        }

        const msg = event.data
        if (msg.type === 'error') {
          clearTimeout(timeout)
          void finishWithFallback(msg.message)
          return
        }

        if (msg.type === 'progress' || msg.type === 'done') {
          lastSvg = msg.svg
          const polygons = parsePlacedPolygonsFromSparrowSvg(msg.svg)
          const stripWidth = parseStripWidthFromSvg(msg.svg)
          const templates = templatesFromParts(parts)
          const placements = polygonsToPlacements(polygons, templates, layout.sheetMarginMm)
          const sheetArea = sheetWidthMm * sheetHeightMm
          const progress: NestProgress = {
            placements,
            utilizationPct: utilization(placements, sheetArea),
            sheetWidthMm,
            sheetHeightMm,
            complete: msg.type === 'done',
            iteration: placements.length,
          }
          onProgress(progress)

          if (msg.type === 'done') {
            clearTimeout(timeout)
            worker.terminate()
            if (stripWidth !== null && !stripLayoutFitsSheet(stripWidth, sheetWidthMm, layout.sheetMarginMm)) {
              void finishWithFallback(`strip width ${stripWidth}mm exceeds sheet`)
              return
            }
            if (placements.length === 0) {
              void finishWithFallback('no placements parsed from SVG')
              return
            }
            resolve(progress)
          }
        }
      }

      worker.onerror = () => {
        clearTimeout(timeout)
        void finishWithFallback('worker error')
      }

      worker.postMessage({
        type: 'nest',
        instance,
        timeLimitSec: sparrowTimeLimitSec(layout.optimizationBudgetMs),
        showPreviewSvg: true,
        nWorkers: Math.min(4, navigator.hardwareConcurrency || 2),
      })

      if (!lastSvg && signal) {
        signal.addEventListener('abort', () => {
          worker.postMessage({ type: 'abort' })
        })
      }
    })
  },
}
