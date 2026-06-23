import { copyFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const root = join(__dirname, '..')
const publicDir = join(root, 'public')
const sparroDir = join(publicDir, 'sparro-wasm')

mkdirSync(publicDir, { recursive: true })
mkdirSync(sparroDir, { recursive: true })

// Legacy placeholder (unused when Sparrow WASM is present)
const legacyWasm = join(publicDir, 'nesting-worker.wasm')
const PLACEHOLDER_WASM = Buffer.from([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00])
if (!existsSync(legacyWasm)) {
  writeFileSync(legacyWasm, PLACEHOLDER_WASM)
  console.log('[copy-wasm] wrote placeholder nesting-worker.wasm')
}

const sparroJs = join(sparroDir, 'sparro_wasm.js')
const sparroWasm = join(sparroDir, 'sparro_wasm_bg.wasm')
if (existsSync(sparroJs) && existsSync(sparroWasm)) {
  console.log('[copy-wasm] sparroWASM bundle detected — Sparrow (jagua-rs) engine enabled')
} else {
  console.log(
    '[copy-wasm] sparroWASM not bundled. To enable Sparrow + jagua-rs:\n' +
      '  git clone https://github.com/JeroenGar/sparroWASM\n' +
      '  cd sparroWASM && wasm-pack build --target web --release\n' +
      '  cp pkg/sparro_wasm.js pkg/sparro_wasm_bg.wasm pkg/sparro_wasm_bg.wasm.d.ts ' +
      `${sparroDir}/`,
  )
}

const sqlJsWasm = join(root, 'node_modules', 'sql.js', 'dist', 'sql-wasm-browser.wasm')
const sqlDest = join(publicDir, 'sql-wasm-browser.wasm')
if (existsSync(sqlJsWasm)) {
  copyFileSync(sqlJsWasm, sqlDest)
  console.log('[copy-wasm] copied sql-wasm-browser.wasm')
}
