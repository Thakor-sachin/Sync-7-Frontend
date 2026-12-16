import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const EXIFTOOL_WASM_PATH = path.resolve(
  __dirname,
  'node_modules/@colorhythm/exiftool-wasm/dist/esm/zeroperl-nrhse5vr.wasm'
)

function exiftoolWasmAssetPlugin() {
  return {
    name: 'exiftool-wasm-asset',
    generateBundle() {
      if (fs.existsSync(EXIFTOOL_WASM_PATH)) {
        this.emitFile({
          type: 'asset',
          fileName: 'assets/zeroperl-nrhse5vr.wasm',
          source: fs.readFileSync(EXIFTOOL_WASM_PATH),
        })
      }
    },
  }
}

// https://vitejs.dev/config/
export default defineConfig({
  assetsInclude: ['**/*.wasm'],
  plugins: [
    react(),
    tailwindcss(),
    exiftoolWasmAssetPlugin()
  ],
  optimizeDeps: {
    exclude: ['@colorhythm/exiftool-wasm']
  },
  worker: {
    format: 'es'
  },
  server: {
    host: '0.0.0.0',
    port: 5173,
    watch: {
      usePolling: true
    },
    proxy: {
      '/api': {
        target: 'http://localhost:8000',
        changeOrigin: true
      }
    }
  }
})
