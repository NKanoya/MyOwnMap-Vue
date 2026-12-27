const positive = n => Number.isSafeInteger(n) && n > 0

export function normalizeTileSource(value, baseUrl) {
  if (!value || value.version !== 1 || !positive(value.width) || !positive(value.height)
    || !positive(value.tileSize) || value.tileSize > 4096 || value.minZoom !== 0
    || !Number.isInteger(value.maxZoom) || value.maxZoom < 0 || value.maxZoom > 30
    || value.maxZoom !== Math.max(0, Math.ceil(Math.log2(Math.max(value.width, value.height) / value.tileSize)))
    || value.overlap !== 0 || !['png', 'webp'].includes(value.format)
    || typeof value.url !== 'string' || !['{z}', '{x}', '{y}'].every(t => value.url.includes(t))
    || (value.preview != null && typeof value.preview !== 'string')
    || !Array.isArray(value.levels) || value.levels.length !== value.maxZoom + 1) {
    throw new Error('Invalid version 1 tile manifest')
  }
  const levels = value.levels.map((l, z) => {
    const downsample = 2 ** (value.maxZoom - z)
    const width = Math.ceil(value.width / downsample), height = Math.ceil(value.height / downsample)
    if (l.z !== z || l.width !== width || l.height !== height
      || l.downsample !== downsample || l.scaleX !== width / value.width || l.scaleY !== height / value.height
      || l.columns !== Math.ceil(width / value.tileSize) || l.rows !== Math.ceil(height / value.tileSize)) {
      throw new Error('Invalid tile level dimensions')
    }
    return { ...l }
  })
  const resolve = url => {
    const result = new URL(url, baseUrl)
    if (!['http:', 'https:', 'blob:', 'data:'].includes(result.protocol)) throw new Error('Unsupported tile URL protocol')
    return result.href
  }
  const tileUrl = (z, x, y) => resolve(value.url.replaceAll('{z}', z).replaceAll('{x}', x).replaceAll('{y}', y))
  tileUrl(0, 0, 0)
  return {
    ...value, levels, preview: value.preview ? resolve(value.preview) : null,
    tileUrl,
  }
}

export function selectTileLevel(source, scale, pixelRatio = 1) {
  const density = scale * Math.max(1, pixelRatio)
  return source.levels.find(l => Math.min(l.scaleX, l.scaleY) >= density) ?? source.levels.at(-1)
}

export function visibleTiles(source, view, pixelRatio = 1, padding = 1) {
  const level = selectTileLevel(source, view.scale, pixelRatio)
  const left = Math.max(0, -view.offsetX / view.scale)
  const top = Math.max(0, -view.offsetY / view.scale)
  const right = Math.min(source.width, (view.containerW - view.offsetX) / view.scale)
  const bottom = Math.min(source.height, (view.containerH - view.offsetY) / view.scale)
  if (right <= left || bottom <= top) return { level, tiles: [] }
  const x0 = Math.floor(left * level.scaleX / source.tileSize)
  const y0 = Math.floor(top * level.scaleY / source.tileSize)
  const x1 = Math.ceil(right * level.scaleX / source.tileSize) - 1
  const y1 = Math.ceil(bottom * level.scaleY / source.tileSize) - 1
  const cx = (left + right) / 2, cy = (top + bottom) / 2
  const tiles = []
  for (let y = Math.max(0, y0 - padding); y <= Math.min(level.rows - 1, y1 + padding); y++) {
    for (let x = Math.max(0, x0 - padding); x <= Math.min(level.columns - 1, x1 + padding); x++) {
      const width = Math.min(source.tileSize, level.width - x * source.tileSize)
      const height = Math.min(source.tileSize, level.height - y * source.tileSize)
      const tile = {
        key: `${level.z}/${x}/${y}`, z: level.z, x, y, width, height,
        left: x * source.tileSize / level.scaleX, top: y * source.tileSize / level.scaleY,
        displayWidth: width / level.scaleX, displayHeight: height / level.scaleY,
        visible: x >= x0 && x <= x1 && y >= y0 && y <= y1,
        url: source.tileUrl(level.z, x, y),
      }
      tile.distance = Math.hypot(tile.left + tile.displayWidth / 2 - cx, tile.top + tile.displayHeight / 2 - cy)
      tiles.push(tile)
    }
  }
  tiles.sort((a, b) => Number(b.visible) - Number(a.visible) || a.distance - b.distance)
  return { level, tiles }
}

// Six requests share a queue. A changed viewport replaces queued work and
// aborts obsolete downloads. Cache eviction releases decoded-image blob URLs.
export function createTileQueue({ load, release, changed, concurrency = 6, budget = 64 * 1024 * 1024 }) {
  const cache = new Map(), active = new Map()
  let wanted = [], stopped = false
  function trim() {
    const keep = new Set(wanted.map(t => t.key))
    let bytes = [...cache.values()].reduce((n, e) => n + (e.bytes || 0), 0)
    for (const [key, entry] of cache) {
      if ((bytes <= budget && cache.size <= 256) || keep.has(key)) continue
      if (entry.resource) release(entry.resource)
      bytes -= entry.bytes || 0
      cache.delete(key)
    }
  }
  function pump() {
    if (stopped) return
    for (const tile of wanted) {
      if (active.size >= concurrency) break
      if (cache.has(tile.key) || active.has(tile.key)) continue
      const controller = new AbortController()
      active.set(tile.key, controller)
      ;(async () => {
        try {
          let resource
          for (let attempt = 0; ; attempt++) {
            try { resource = await load(tile, controller.signal); break }
            catch (error) {
              if (controller.signal.aborted || attempt === 2) throw error
            }
          }
          if (stopped || controller.signal.aborted) { release(resource); return }
          cache.set(tile.key, { resource, bytes: tile.width * tile.height * 4 })
        } catch {
          if (!controller.signal.aborted && !stopped) cache.set(tile.key, { error: true })
        } finally {
          active.delete(tile.key)
          if (!stopped) { trim(); changed(); pump() }
        }
      })()
    }
  }
  return {
    cache,
    update(tiles) {
      wanted = tiles
      const keep = new Set(tiles.map(t => t.key))
      for (const [key, controller] of active) if (!keep.has(key)) controller.abort()
      const waiting = tiles.filter(t => t.visible && !cache.has(t.key) && !active.has(t.key)).length
      let preempt = Math.max(0, [...active.values()].filter(c => !c.signal.aborted).length + waiting - concurrency)
      const descriptors = new Map(tiles.map(t => [t.key, t]))
      for (const [key, controller] of active) {
        if (preempt > 0 && !controller.signal.aborted && descriptors.get(key)?.visible === false) {
          controller.abort()
          preempt--
        }
      }
      // Touch entries in LRU order.
      for (const tile of tiles) if (cache.has(tile.key)) {
        const e = cache.get(tile.key)
        cache.delete(tile.key); cache.set(tile.key, e)
      }
      trim(); pump()
    },
    retry() {
      for (const [key, e] of cache) if (e.error) cache.delete(key)
      pump()
    },
    dispose() {
      stopped = true
      for (const c of active.values()) c.abort()
      for (const e of cache.values()) if (e.resource) release(e.resource)
      cache.clear()
    },
  }
}
