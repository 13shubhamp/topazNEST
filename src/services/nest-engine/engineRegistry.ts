import type { NestEngine } from './nestBridge'
import { bottomLeftPackerEngine } from './bottomLeftPacker'
import { mockNestEngine } from './nestBridge'
import { sparrowWasmEngine, setSparrowWorkerFactory } from './sparrowWasmEngine'

export type NestEngineId = 'bottom-left' | 'row-legacy' | 'sparrow-wasm'

export interface NestEngineInfo {
  id: NestEngineId
  name: string
  description: string
  quality: 'production' | 'improved' | 'legacy'
}

export const NEST_ENGINE_CATALOG: Record<NestEngineId, NestEngineInfo> = {
  'bottom-left': {
    id: 'bottom-left',
    name: 'Hybrid heuristic',
    description:
      'TypeScript placement with polygon gaps and compaction. Fallback when jagua-rs / Sparrow WASM is not bundled.',
    quality: 'improved',
  },
  'row-legacy': {
    id: 'row-legacy',
    name: 'Row packer (legacy)',
    description: 'Simple left-to-right rows. Fast but lowest utilization.',
    quality: 'legacy',
  },
  'sparrow-wasm': {
    id: 'sparrow-wasm',
    name: 'Sparrow (jagua-rs WASM)',
    description:
      'Research-grade nesting: Sparrow optimizer on jagua-rs collision detection via sparroWASM.',
    quality: 'production',
  },
}

let activeEngineId: NestEngineId = 'bottom-left'
let sparrowAvailable = false

export function getActiveEngineInfo(): NestEngineInfo {
  if (sparrowAvailable) {
    return NEST_ENGINE_CATALOG['sparrow-wasm']
  }
  if (activeEngineId === 'row-legacy') {
    return NEST_ENGINE_CATALOG['row-legacy']
  }
  return NEST_ENGINE_CATALOG['bottom-left']
}

export function setPreferredEngineId(id: NestEngineId): void {
  activeEngineId = id
}

export function isSparrowWasmAvailable(): boolean {
  return sparrowAvailable
}

/**
 * Probe for sparroWASM artifacts (built from https://github.com/JeroenGar/sparroWASM).
 * Sparrow uses jagua-rs for polygon collision: https://github.com/JeroenGar/jagua-rs
 */
export async function probeSparrowWasm(): Promise<boolean> {
  try {
    const [jsResponse, wasmResponse] = await Promise.all([
      fetch('/sparro-wasm/sparro_wasm.js', { method: 'HEAD' }),
      fetch('/sparro-wasm/sparro_wasm_bg.wasm', { method: 'HEAD' }),
    ])
    sparrowAvailable = jsResponse.ok && wasmResponse.ok
    if (sparrowAvailable) {
      setSparrowWorkerFactory(
        () =>
          new Worker(new URL('../../workers/sparrowNestWorker.ts', import.meta.url), {
            type: 'module',
          }),
      )
      if (activeEngineId !== 'row-legacy') {
        activeEngineId = 'sparrow-wasm'
      }
    } else {
      setSparrowWorkerFactory(null)
    }
    return sparrowAvailable
  } catch {
    sparrowAvailable = false
    setSparrowWorkerFactory(null)
    return false
  }
}

export async function resolveNestEngine(): Promise<NestEngine> {
  await probeSparrowWasm()

  if (sparrowAvailable && activeEngineId !== 'row-legacy') {
    return sparrowWasmEngine
  }
  if (activeEngineId === 'row-legacy') {
    return mockNestEngine
  }
  return bottomLeftPackerEngine
}
