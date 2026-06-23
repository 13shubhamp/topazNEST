/**
 * Web Worker bridge for sparroWASM (Sparrow + jagua-rs).
 * Requires COOP/COEP headers and built artifacts in /public/sparro-wasm/.
 *
 * Build (separate repo):
 *   git clone https://github.com/JeroenGar/sparroWASM
 *   cd sparroWASM && wasm-pack build --target web --release
 *   cp -R pkg/* ../topaznest/public/sparro-wasm/
 */

export type SparrowWorkerRequest =
  | {
      type: 'nest'
      instance: unknown
      timeLimitSec: number
      showPreviewSvg: boolean
      nWorkers: number
    }
  | { type: 'abort' }

export type SparrowWorkerResponse =
  | { type: 'progress'; svg: string }
  | { type: 'done'; svg: string }
  | { type: 'error'; message: string }

type WasmModule = {
  default: (url?: string) => Promise<unknown>
  init_logger: (level: number, instant: boolean) => Promise<void>
  initThreadPool: (n: number) => Promise<void>
  run_sparrow: (
    json: unknown,
    preview: boolean,
    timeLimit?: bigint,
    seed?: number,
    early?: boolean,
    workers?: number,
  ) => void
}

let wasmModule: WasmModule | null = null
let wasmReady = false

async function ensureWasm(nWorkers: number): Promise<WasmModule | null> {
  if (wasmReady && wasmModule) return wasmModule
  try {
    const wasmUrl = '/sparro-wasm/sparro_wasm.js'
    const loaded = (await import(/* @vite-ignore */ wasmUrl)) as WasmModule
    await loaded.default('/sparro-wasm/sparro_wasm_bg.wasm')
    await loaded.init_logger(2, false)
    if (typeof SharedArrayBuffer !== 'undefined') {
      await loaded.initThreadPool(nWorkers)
    }
    wasmModule = loaded
    wasmReady = true
    return wasmModule
  } catch (err) {
    wasmModule = null
    wasmReady = false
    self.postMessage({
      type: 'error',
      message: err instanceof Error ? err.message : String(err),
    })
    return null
  }
}

self.onmessage = async (event: MessageEvent<SparrowWorkerRequest>) => {
  const msg = event.data
  if (msg.type === 'abort') return
  if (msg.type !== 'nest') return

  const module = await ensureWasm(msg.nWorkers)
  if (!module) return

  const previousPostMessage = globalThis.postMessage.bind(globalThis)
  globalThis.postMessage = ((payload: { type?: string; result?: string }) => {
    if (!payload?.result) return
    const status = String(payload.type ?? '').toLowerCase()
    if (status.includes('intermediate') || status.includes('progress')) {
      self.postMessage({ type: 'progress', svg: payload.result })
      return
    }
    if (status.includes('finished') || status.includes('final')) {
      self.postMessage({ type: 'done', svg: payload.result })
    }
  }) as typeof globalThis.postMessage

  try {
    module.run_sparrow(
      JSON.stringify(msg.instance),
      msg.showPreviewSvg,
      BigInt(msg.timeLimitSec),
      42,
      true,
      msg.nWorkers,
    )
  } catch (err) {
    self.postMessage({
      type: 'error',
      message: err instanceof Error ? err.message : String(err),
    })
  } finally {
    globalThis.postMessage = previousPostMessage
  }
}

export {}
