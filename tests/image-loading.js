import { createApp, h, nextTick, reactive } from 'vue'
import MyOwnMap from '../src/components/MyOwnMap.vue'

const svg = (w, h) => 'data:image/svg+xml,' + encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"/>`,
)

export async function checkImageLoading({ check, waitFor, tick }) {
  const host = document.createElement('div')
  document.body.append(host)
  const options = reactive({
    imageSrc: svg(2400, 1600), imageWidth: 2400, imageHeight: 1600,
    previewSrc: svg(240, 160), width: '600px', height: '400px',
    initialCenter: { x: 900, y: 600 }, initialScale: 1,
  })
  const events = []
  let map, clicks = 0
  const app = createApp({
    render: () => h(MyOwnMap, {
      ...options, ref: value => { map = value },
      annotations: [{ id: 1, x: 900, y: 600, text: 'Place', onClick() { clicks++ } }],
      onViewReady: () => events.push('view'),
      onReady: () => events.push('ready'),
      onError: () => events.push('error'),
    }),
  })
  const find = selector => host.querySelector(selector)
  const center = () => map.screenToUser(300, 200)
  const snapshot = () => JSON.stringify([center(), map.getScale(), find('.cmap-world').style.transform])

  // Hold the last step of real image loading so tests control completion order,
  // even for cached data URLs. Other images still use the browser decoder.
  const decode = HTMLImageElement.prototype.decode
  const pending = []
  HTMLImageElement.prototype.decode = function () {
    if (!host.contains(this) || !this.matches('.cmap-image')) return decode.call(this)
    return new Promise((resolve, reject) => pending.push({ resolve, reject }))
  }
  try {
    app.mount(host)
    await nextTick()
    check(events.join() === 'view' && center().ux === 900 && center().uy === 600,
      'known dimensions position the view before full image load')
    await waitFor(() => pending.length && find('.cmap-preview')?.offsetWidth)
    check(find('.cmap-preview').offsetWidth === 2400 && !find('.cmap-image').offsetWidth,
      'the preview covers the full coordinate space while decoding')
    check(getComputedStyle(find('.cmap-load-state')).pointerEvents === 'none', 'loading does not capture map gestures')
    find('.cmap-label').click()
    check(clicks === 1, 'annotations work before full resolution is available')
    const container = find('.cmap-container')
    const r = container.getBoundingClientRect()
    for (const [type, id, x] of [
      ['pointerdown', 1, 200], ['pointerdown', 2, 400], ['pointermove', 2, 500],
      ['pointerup', 2, 500], ['pointerup', 1, 200],
    ]) {
      container.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: id, pointerType: 'touch',
        button: 0, clientX: r.left + x, clientY: r.top + 200 }))
    }
    check(map.getScale() === 1.5, 'pinch zoom works while the full image is pending')
    map.fitView()
    check(map.getScale() === 0.25, 'fit uses original dimensions rather than preview pixels')
    map.resetView()
    check(map.getScale() === 1 && center().ux === 900, 'reset restores the configured view before load')
    for (const [type, x] of [['pointerdown', 200], ['pointermove', 260], ['pointerup', 260]]) {
      container.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 10, pointerType: 'mouse',
        button: 0, clientX: r.left + x, clientY: r.top + 100 }))
    }
    check(center().ux === 840, 'dragging pans the preview')
    container.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true,
      clientX: r.left + 300, clientY: r.top + 200, deltaY: -100 }))
    check(map.getScale() > 1, 'wheel zoom works before ready')
    await tick()
    const before = snapshot()
    pending.shift().resolve()
    await tick()
    check(events.join() === 'view,ready' && !find('.cmap-preview') && find('.cmap-image').offsetWidth === 2400
      && before === snapshot(), 'full image replaces the preview without moving the view')

    options.imageSrc = svg(2401, 1600)
    await waitFor(() => pending.length && find('.cmap-preview')?.offsetWidth)
    map.zoomIn()
    pending.shift().reject(new Error('simulated decode failure'))
    await tick()
    const failed = snapshot()
    check(events.at(-1) === 'error' && find('.cmap-preview').offsetWidth && find('.cmap-retry'),
      'decode failure keeps the preview and offers retry')
    find('.cmap-retry').click()
    await waitFor(() => pending.length)
    check(snapshot() === failed && find('.cmap-preview').offsetWidth, 'retry preserves the zoomed preview')
    pending.shift().resolve()
    await tick()
    check(snapshot() === failed && find('.cmap-image').offsetWidth === 2401
      && events.join() === 'view,ready,view,error,ready', 'actual dimensions correct stale hints without resetting the center')

    options.imageSrc = svg(2402, 1600)
    await waitFor(() => pending.length)
    const stale = pending.shift()
    options.imageSrc = svg(1800, 1200)
    options.previewSrc = 'data:image/png;base64,AA=='
    options.imageWidth = undefined
    options.imageHeight = undefined
    await waitFor(() => pending.length)
    stale.resolve()
    await tick()
    check(!find('.cmap-label') && !find('.cmap-retry') && events.at(-1) === 'view',
      'a late image and a broken preview cannot initialize the next map')
    pending.shift().resolve()
    await tick()
    check(events.slice(-2).join() === 'view,ready' && find('.cmap-image').offsetWidth === 1800,
      'without size hints, the original initializes the map even if the preview fails')

    host.style.display = 'none'
    options.imageSrc = svg(2000, 1200)
    options.previewSrc = undefined
    options.imageWidth = 2000
    options.imageHeight = 1200
    await waitFor(() => pending.length)
    check(!find('.cmap-label'), 'zero-sized containers defer positioning')
    host.style.display = ''
    await waitFor(() => find('.cmap-label'))
    check(center().ux === 900 && events.at(-1) === 'view', 'revealing a hidden map applies its initial view before load')
    pending.shift().resolve()
    await tick()
    options.imageSrc = svg(1600, 1000)
    options.imageWidth = 1600
    options.imageHeight = 0
    await waitFor(() => pending.length)
    check(!find('.cmap-label') && !find('.cmap-preview'), 'invalid or incomplete dimensions use legacy loading')
    options.imageHeight = 1000
    await tick()
    check(find('.cmap-label') && center().uy === 600 && events.at(-1) === 'view',
      'dimensions supplied during download enable early interaction without a preview')
    pending.shift().resolve()
    await tick()
  } finally {
    HTMLImageElement.prototype.decode = decode
    app.unmount()
    host.remove()
  }
}
