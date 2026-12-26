import { fileURLToPath, URL } from 'node:url'
import { closeSync, openSync, readSync, statSync } from 'node:fs'

import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import vueDevTools from 'vite-plugin-vue-devtools'

// The demo map is local and git-ignored. Read just the PNG header at startup
// so the demo can position a replacement map without downloading it first.
function demoMapInfo() {
  const source = new URL('./public/maps/test.png', import.meta.url)
  const file = statSync(source, { throwIfNoEntry: false })
  if (!file) return {}
  const header = Buffer.alloc(24)
  const fd = openSync(source, 'r')
  try {
    readSync(fd, header)
  } finally {
    closeSync(fd)
  }
  if (header.toString('ascii', 12, 16) !== 'IHDR') return {}
  const preview = statSync(new URL('./public/maps/test.preview.webp', import.meta.url), { throwIfNoEntry: false })
  return {
    imageWidth: header.readUInt32BE(16),
    imageHeight: header.readUInt32BE(20),
    hasPreview: preview?.mtimeMs >= file.mtimeMs,
  }
}

// https://vite.dev/config/
export default defineConfig({
  define: { __DEMO_MAP__: JSON.stringify(demoMapInfo()) },
  plugins: [
    vue(),
    vueDevTools(),
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
})
