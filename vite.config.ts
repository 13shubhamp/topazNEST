import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

/** Required for sparroWASM SharedArrayBuffer (jagua-rs / Sparrow in browser). */
const coepHeaders = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
}

export default defineConfig({
  plugins: [react()],
  server: {
    headers: coepHeaders,
  },
  preview: {
    headers: coepHeaders,
  },
  test: {
    environment: 'jsdom',
    include: ['src/tests/**/*.test.ts'],
  },
})
