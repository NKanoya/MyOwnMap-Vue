import test from 'node:test'
import assert from 'node:assert/strict'
import { setImmediate } from 'node:timers/promises'
import { normalizeTileSource, selectTileLevel, visibleTiles, createTileQueue } from '../src/composables/mapTiles.js'

function manifest(width = 4608, height = 4608, tileSize = 512) {
  const maxZoom = Math.max(0, Math.ceil(Math.log2(Math.max(width, height) / tileSize)))
  return {
    version: 1, width, height, tileSize, minZoom: 0, maxZoom, format: 'webp', overlap: 0,
    url: './tiles/{z}/{x}/{y}.webp', preview: './preview.webp',
    levels: Array.from({ length: maxZoom + 1 }, (_, z) => {
      const downsample = 2 ** (maxZoom - z), w = Math.ceil(width / downsample), h = Math.ceil(height / downsample)
      return { z, width: w, height: h, downsample, scaleX: w / width, scaleY: h / height,
        columns: Math.ceil(w / tileSize), rows: Math.ceil(h / tileSize) }
    }),
  }
}
const source = () => normalizeTileSource(manifest(), 'https://example.com/maps/demo/manifest.json')

test('manifest URLs use the manifest directory and malformed levels are rejected', () => {
  assert.equal(source().tileUrl(4, 2, 3), 'https://example.com/maps/demo/tiles/4/2/3.webp')
  assert.equal(source().preview, 'https://example.com/maps/demo/preview.webp')
  for (const change of [{ width: -1 }, { version: 2 }, { overlap: 1 }, { maxZoom: Infinity },
    { levels: [] }, { url: 'javascript:{z}{x}{y}' }]) {
    assert.throws(() => {
      const s = normalizeTileSource({ ...manifest(), ...change }, 'https://example.com/')
      s.tileUrl(0, 0, 0)
    })
  }
  const m = manifest()
  m.levels[1].scaleX = 0.1
  assert.throws(() => normalizeTileSource(m, 'https://example.com/'))
})

test('zoom selects sufficient resolution, including high DPI and maximum zoom', () => {
  assert.equal(selectTileLevel(source(), 0.1).z, 1)
  assert.equal(selectTileLevel(source(), 0.1, 2).z, 2)
  assert.equal(selectTileLevel(source(), 0.5).z, 3)
  assert.equal(selectTileLevel(source(), 20).z, 4)
})

test('viewport tiles are clamped, ordered before neighbours and respect odd edge dimensions', () => {
  const s = normalizeTileSource(manifest(1031, 517), 'https://example.com/')
  const { tiles } = visibleTiles(s, { scale: 1, offsetX: -512, offsetY: 0, containerW: 512, containerH: 512 })
  assert.deepEqual(tiles.filter(t => t.visible).map(t => [t.x, t.y]), [[1, 0]])
  assert.ok(tiles.slice(1).every(t => !t.visible))
  assert.equal(tiles.find(t => t.x === 2).width, 7)
  assert.equal(tiles.find(t => t.y === 1).height, 5)
  assert.equal(visibleTiles(s, { scale: 1, offsetX: 2000, offsetY: 2000, containerW: 100, containerH: 100 }).tiles.length, 0)
})

const tile = key => ({ key, url: key, width: 1, height: 1 })
test('queue limits concurrency, cancels obsolete work and reuses cached tiles', async () => {
  const starts = [], pending = new Map(), released = []
  const q = createTileQueue({
    concurrency: 2, budget: 4, changed() {},
    release: value => released.push(value),
    load(t, signal) {
      starts.push(t.key)
      return new Promise((resolve, reject) => {
        pending.set(t.key, resolve)
        signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true })
      })
    },
  })
  q.update(['a', 'b', 'c'].map(tile))
  assert.deepEqual(starts, ['a', 'b'])
  pending.get('a')('image-a')
  await setImmediate()
  assert.deepEqual(starts, ['a', 'b', 'c'])
  q.update(['a', 'd'].map(tile))
  await setImmediate()
  assert.equal(q.cache.get('a').resource, 'image-a')
  assert.ok(starts.includes('d'))
  assert.equal(starts.filter(k => k === 'a').length, 1)
  pending.get('d')('image-d')
  await setImmediate()
  q.update([tile('d')])
  assert.ok(released.includes('image-a'))
  q.dispose()
  assert.ok(released.includes('image-d'))
})

test('tile errors retry twice, stop, and allow explicit retry', async () => {
  let attempts = 0
  const q = createTileQueue({ changed() {}, release() {}, load: async () => {
    if (++attempts <= 3) throw new Error('network')
    return 'recovered'
  } })
  q.update([tile('a')])
  await setImmediate()
  assert.equal(attempts, 3)
  assert.equal(q.cache.get('a').error, true)
  q.update([tile('a')])
  await setImmediate()
  assert.equal(attempts, 3)
  q.retry()
  await setImmediate()
  assert.equal(q.cache.get('a').resource, 'recovered')
  q.dispose()
})

test('late downloads release their resource after the queue has been disposed', async () => {
  let finish, notifications = 0
  const released = []
  const q = createTileQueue({
    load: () => new Promise(resolve => { finish = resolve }),
    release: resource => released.push(resource),
    changed: () => notifications++,
  })
  q.update([tile('old')])
  q.dispose()
  finish('late-image')
  await setImmediate()
  assert.deepEqual(released, ['late-image'])
  assert.equal(notifications, 0)
  assert.equal(q.cache.size, 0)
})

test('new visible tiles preempt neighbour downloads even inside the new prefetch ring', async () => {
  const starts = [], aborted = []
  const q = createTileQueue({
    concurrency: 1, changed() {}, release() {},
    load(t, signal) {
      starts.push(t.key)
      return new Promise((resolve, reject) => {
        signal.addEventListener('abort', () => { aborted.push(t.key); reject(new Error('aborted')) }, { once: true })
      })
    },
  })
  const neighbour = { ...tile('neighbour'), visible: false }
  q.update([neighbour])
  q.update([{ ...tile('visible'), visible: true }, neighbour])
  await setImmediate()
  assert.deepEqual(starts, ['neighbour', 'visible'])
  assert.deepEqual(aborted, ['neighbour'])
  q.dispose()
})
