import { fileURLToPath, URL } from 'node:url'
import { closeSync, openSync, readFileSync, readSync, statSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { generateTiles } from './scripts/generate-tiles.mjs'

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
  const width = header.readUInt32BE(16), height = header.readUInt32BE(20)
  const tileSource = ['maps/test/manifest.json', 'maps/test.tiles-complete/manifest.json'].find(relative => {
    try {
      const manifestUrl = new URL('./public/' + relative, import.meta.url)
      const manifest = JSON.parse(readFileSync(manifestUrl, 'utf8'))
      return manifest.width === width && manifest.height === height && statSync(manifestUrl).mtimeMs >= file.mtimeMs
    } catch { return false }
  })
  return {
    imageWidth: width,
    imageHeight: height,
    tileSource,
    hasPreview: preview?.mtimeMs >= file.mtimeMs,
  }
}

// https://vite.dev/config/
export default defineConfig(async () => {
  const input = new URL('./public/demo-map.svg', import.meta.url)
  const hash = createHash('sha256').update(readFileSync(input)).digest('hex').slice(0, 12)
  const relative = `maps/demo-tiles-${hash}`
  const output = fileURLToPath(new URL('./public/' + relative, import.meta.url))
  if (!statSync(output + '/manifest.json', { throwIfNoEntry: false })) {
    await generateTiles({ input: fileURLToPath(input), output })
  }
  return {
    define: {
      __DEMO_MAP__: JSON.stringify(demoMapInfo()),
      __BUILTIN_TILE_SOURCE__: JSON.stringify(relative + '/manifest.json'),
    },
    plugins: [
      vue(),
      vueDevTools(),
    ],
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
      },
    },
  }
})
