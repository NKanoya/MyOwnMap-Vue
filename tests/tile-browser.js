import { createApp, h, reactive } from 'vue'
import MyOwnMap from '../src/components/MyOwnMap.vue'

export async function checkTileLoading({ check, waitFor, tick }) {
  const host = document.createElement('div')
  document.body.append(host)
  const originalFetch = window.fetch
  const prefix = new URL('/__tile_browser__/', location.href).href
  const preview = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1031" height="517"><path fill="#aaa" d="M0 0h1031v517H0z"/></svg>')
  const manifest = {
    version: 1, width: 1031, height: 517, tileSize: 512, minZoom: 0, maxZoom: 2,
    format: 'png', overlap: 0, preview, url: './{z}/{x}/{y}.svg',
    levels: [4, 2, 1].map((downsample, z) => {
      const width = Math.ceil(1031 / downsample), height = Math.ceil(517 / downsample)
      return { z, width, height, downsample, scaleX: width / 1031, scaleY: height / 517,
        columns: Math.ceil(width / 512), rows: Math.ceil(height / 512) }
    }),
  }
  const options = reactive({ tileSource: prefix + 'manifest.json', initialScale: 2,
    initialCenter: { x: 512, y: 256 }, width: '600px', height: '400px' })
  const requests = [], blocked = []
  let automatic = false, failing = true, map, status, ready = 0, clicks = 0
  let resolveOldManifest
  window.fetch = async (input, init = {}) => {
    const url = String(input)
    if (!url.startsWith(prefix)) return originalFetch(input, init)
    requests.push(url)
    if (url.endsWith('slow.json')) {
      await new Promise(resolve => { resolveOldManifest = resolve })
      const response = new Response(JSON.stringify({ ...manifest, version: 99 }))
      Object.defineProperty(response, 'url', { value: url })
      return response
    }
    if (url.endsWith('manifest.json')) {
      const response = new Response(JSON.stringify(manifest), { headers: { 'Content-Type': 'application/json' } })
      Object.defineProperty(response, 'url', { value: url })
      return response
    }
    if (!automatic) await new Promise((resolve, reject) => {
      blocked.push(resolve)
      init.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true })
    })
    if (failing && url.endsWith('/2/0/0.svg')) return new Response('', { status: 500 })
    const [z, x, y] = url.slice(prefix.length).replace('.svg', '').split('/').map(Number)
    const level = manifest.levels[z]
    const width = Math.min(512, level.width - x * 512), height = Math.min(512, level.height - y * 512)
    return new Response(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><path fill="#369" d="M0 0h${width}v${height}H0z"/></svg>`,
      { headers: { 'Content-Type': 'image/svg+xml' } })
  }
  const app = createApp({
    render: () => h(MyOwnMap, {
      ...options, imageSrc: '/must-not-download-full-image.png', ref: value => { map = value },
      annotations: [{ id: 1, x: 512, y: 256, text: 'Tile place', onClick() { clicks++ } }],
      onTilesLoad: value => { status = value }, onReady: () => { ready++ },
    }),
  })
  const find = s => host.querySelector(s)
  const position = () => JSON.stringify([map.getScale(), map.screenToUser(300, 200)])
  try {
    app.mount(host)
    await waitFor(() => status?.total > 0 && blocked.length)
    check(!find('.cmap-image') && status.state === 'loading' && map.getScale() === 2,
      'tile mode initializes the view without mounting the full image')
    check(requests.slice(1, 3).every(url => /\/2\/[01]\/0.svg$/.test(url)),
      'visible full-resolution tiles are requested before neighbours')
    find('.cmap-label').click()
    check(clicks === 1, 'tile labels work during download')
    automatic = true
    blocked.splice(0).forEach(resolve => resolve())
    await waitFor(() => status?.failed > 0)
    check(find('.cmap-tile') && find('.cmap-retry') && find('.cmap-preview'),
      'a failed tile preserves loaded tiles and the preview with a retry control')
    const world = find('.cmap-world')
    const rendering = selector => getComputedStyle(find(selector)).imageRendering
    check(world.style.transform.startsWith('translate(') && getComputedStyle(world).willChange === 'auto'
      && rendering('.cmap-tile') === 'pixelated' && rendering('.cmap-preview') === 'pixelated',
      'pixelated tiles and preview scale without a forced world compositor layer')
    options.pixelated = false
    await tick()
    check(rendering('.cmap-tile') === 'auto' && rendering('.cmap-preview') === 'auto',
      'smooth mode applies to both tiles and preview')
    options.pixelated = true
    await tick()
    check(requests.filter(url => url.endsWith('/2/0/0.svg')).length === 3, 'tile failures stop after two automatic retries')
    const before = position()
    failing = false
    find('.cmap-retry').click()
    await waitFor(() => status?.state === 'ready' && ready === 1)
    check(position() === before, 'retry loads the failed tile without resetting the view')
    const cacheCount = requests.length
    map.zoomIn()
    await tick()
    await tick()
    check(requests.length === cacheCount, 'cached visible tiles are reused during zoom')
    options.width = '120px'
    options.height = '60px'
    await tick()
    map.fitView()
    await waitFor(() => status?.state === 'ready' && status.level < 2)
    check(ready === 1 && find('.cmap-tile').dataset.tile.startsWith(status.level + '/'),
      'fit selects a lower level and ready fires once per tile source')
    const clip = find('clipPath path')
    check(clip.getAttribute('clip-rule') === 'evenodd' && clip.getAttribute('d').split('M').length > 2,
      'loaded tile regions are cut out of the preview to preserve transparency')
    options.tileSource = { ...manifest, baseUrl: prefix }
    await waitFor(() => ready === 2 && status.state === 'ready')
    check(!find('.cmap-image'), 'inline manifests use baseUrl and retain tile-source precedence')
    options.tileSource = prefix + 'slow.json'
    await waitFor(() => resolveOldManifest)
    options.tileSource = { ...manifest, baseUrl: prefix }
    await waitFor(() => ready === 3 && status.state === 'ready')
    resolveOldManifest()
    await tick()
    check(find('.cmap-tile') && !find('.cmap-retry'), 'a stale manifest cannot replace or fail the new tile source')
    options.tileSource = { ...manifest, version: 99 }
    await waitFor(() => find('.cmap-retry'))
    check(!find('.cmap-tile'), 'invalid manifests clear old tiles and provide a retry control')
    options.tileSource = undefined
    await waitFor(() => find('.cmap-image'))
    check(!find('.cmap-tile-world'), 'switching to single-image mode removes the tile layer')
  } finally {
    app.unmount()
    window.fetch = originalFetch
    host.remove()
  }
}
