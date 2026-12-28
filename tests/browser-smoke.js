import { createApp, h, nextTick, ref } from 'vue'
import MyOwnMap from '../src/components/MyOwnMap.vue'
import { checkImageLoading } from './image-loading.js'
import { checkTileLoading } from './tile-browser.js'
import '../src/styles.css'

const lines = []
const output = document.querySelector('#results')
const tick = async () => { await nextTick(); await new Promise(resolve => requestAnimationFrame(resolve)) }
async function waitFor(condition) {
  const deadline = performance.now() + 2000
  while (!condition()) {
    if (performance.now() > deadline) throw new Error('Timed out waiting for UI feedback')
    await tick()
  }
}
const check = (condition, message) => {
  if (!condition) throw new Error(message)
  lines.push(`PASS ${message}`)
  output.textContent = lines.join('\n')
}
let map, loaded
const ready = new Promise(resolve => { loaded = resolve })
let callbacks = 0
let emitted = 0
const writes = []
const debug = ref()
const showFitView = ref()
const constrainBounds = ref(false)
const minScale = ref(null)
const maxScale = ref(null)
Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { async writeText(text) { writes.push(text) } } })
const imageSrc = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="2000" height="1500"/>')}`
createApp({
  render: () => h(MyOwnMap, {
    ref: value => { map = value }, imageSrc, width: '800px', height: '500px',
    origin: { x: 1000, y: 750 }, initialScale: 1, debug: debug.value, showFitView: showFitView.value,
    minScale: minScale.value, maxScale: maxScale.value, constrainBounds: constrainBounds.value,
    annotations: [
      { id: 1, x: -120, y: -100, text: 'Plain' },
      { id: 2, x: 0, y: 0, text: 'Callback', onClick() { callbacks++ } },
      { id: 3, x: 120, y: 100, text: 'Link', url: '#destination' },
    ],
    onReady() { loaded?.() }, onAnnotationClick() { emitted++ },
  }),
}).mount('#app')

await ready
await tick()
const container = document.querySelector('.cmap-container')
const plain = document.querySelector('.cmap-label:nth-child(1)')
const callback = document.querySelector('.cmap-label:nth-child(2)')
const link = document.querySelector('.cmap-label:nth-child(3)')
const click = target => target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }))
const picker = () => container.querySelector('.cmap-btn--picker')
const contextMenu = () => {
  const r = container.getBoundingClientRect()
  return container.dispatchEvent(new MouseEvent('contextmenu', {
    bubbles: true, cancelable: true, button: 2, clientX: r.left + 400, clientY: r.top + 250,
  }))
}
const fire = (target, type, id, x, y, pointerType = 'touch') => {
  const r = container.getBoundingClientRect()
  target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: id, pointerType,
    clientX: r.left + x, clientY: r.top + y, button: 0, isPrimary: id === 1 }))
}
try {
  const fitButton = () => container.querySelector('button[aria-label="显示全图"]')
  check(Boolean(fitButton()), 'the full-map button is visible by default')
  showFitView.value = false
  await tick()
  check(!fitButton(), 'showFitView=false hides the full-map button')
  map.fitView()
  check(Math.abs(map.getScale() - 1 / 3) < 1e-6, 'fitView remains callable when its button is hidden')
  showFitView.value = true
  await tick()
  check(Boolean(fitButton()), 'showFitView=true restores the full-map button')
  constrainBounds.value = true
  await tick()
  check(!fitButton(), 'boundary constraints take priority when both props are true')
  map.fitView()
  check(Math.abs(map.getScale() - 0.4) < 1e-6, 'programmatic fit still respects boundary constraints')
  showFitView.value = false
  await tick()
  check(!fitButton() && Math.abs(map.getScale() - 0.4) < 1e-6, 'hiding fit does not disable boundary constraints')
  constrainBounds.value = false
  await tick()
  check(!fitButton(), 'both props may be false')
  showFitView.value = true
  await tick()
  check(Boolean(fitButton()), 'the requested button returns when boundary constraints are disabled')
  map.resetView()
  minScale.value = 0.75
  maxScale.value = 0.8
  await tick()
  check(Math.abs(map.getScale() - 0.8) < 1e-6, 'changing maxScale clamps the current view')
  check(container.querySelector('button[aria-label="放大"]').disabled, 'zoom-in is disabled at custom maxScale')
  map.zoomOut()
  await tick()
  check(Math.abs(map.getScale() - 0.75) < 1e-6, 'zoom-out stops at custom minScale')
  check(container.querySelector('button[aria-label="缩小"]').disabled, 'zoom-out is disabled at custom minScale')
  map.fitView()
  check(Math.abs(map.getScale() - 0.75) < 1e-6, 'fitView respects custom minScale')
  minScale.value = null
  maxScale.value = null
  await tick()
  map.resetView()
  check(!picker(), 'the picker is hidden by default')
  debug.value = false
  await tick()
  check(!picker() && contextMenu() && writes.length === 0, 'debug=false hides the picker and preserves the context menu')
  check(plain.tagName === 'SPAN' && getComputedStyle(plain).pointerEvents === 'none', 'plain label has no action even with parent event listener')
  check(callback.tagName === 'BUTTON' && link.tagName === 'A', 'callbacks use buttons and URLs use native links')
  click(plain)
  check(callbacks === 0 && emitted === 0, 'plain labels never emit activation')
  click(callback)
  await tick()
  check(callbacks === 1 && emitted === 1, 'callback and activation event each fire exactly once')
  check(getComputedStyle(callback).textDecorationLine === 'none' && getComputedStyle(callback).backgroundColor === 'rgba(0, 0, 0, 0)', 'selection adds no label underline or background')
  fire(callback, 'pointerdown', 1, 400, 250, 'mouse')
  fire(container, 'pointermove', 1, 425, 270, 'mouse')
  fire(callback, 'pointerup', 1, 425, 270, 'mouse')
  click(callback)
  check(callbacks === 1, 'dragging an actionable label never runs its callback')
  map.resetView()
  const anchor = map.screenToUser(400, 250)
  fire(container, 'pointerdown', 1, 300, 250)
  fire(container, 'pointerdown', 2, 500, 250)
  fire(container, 'pointermove', 1, 250, 290)
  fire(container, 'pointermove', 2, 650, 290)
  check(Math.abs(map.getScale() - 2) < 1e-6, 'two non-primary/primary touch pointers produce pinch zoom')
  const after = map.screenToUser(450, 290)
  check(Math.abs(anchor.ux - after.ux) < 1e-6 && Math.abs(anchor.uy - after.uy) < 1e-6, 'pinch midpoint remains anchored during translation')
  fire(container, 'pointerup', 2, 650, 290)
  const x = map.userToScreen(0, 0).sx
  fire(container, 'pointermove', 1, 270, 290)
  check(Math.abs(map.userToScreen(0, 0).sx - x - 20) < 1e-6, 'one remaining finger immediately continues panning')
  fire(container, 'pointerup', 1, 270, 290)
  check(click(link) === false, 'pinch suppresses accidental link navigation')
  fire(link, 'pointerdown', 1, 400, 250, 'mouse')
  fire(link, 'pointerup', 1, 400, 250, 'mouse')
  link.click()
  await tick()
  check(location.hash === '#destination', 'a deliberate URL activation follows its link')
  debug.value = true
  await tick()
  check(picker()?.getAttribute('aria-pressed') === 'false' && contextMenu(), 'debug=true offers the picker without activating it')
  picker().click()
  await tick()
  const scale = map.getScale()
  fire(container, 'pointerdown', 1, 300, 250)
  fire(container, 'pointerdown', 2, 500, 250)
  fire(container, 'pointermove', 2, 550, 250)
  fire(container, 'pointerup', 2, 550, 250)
  fire(container, 'pointerup', 1, 300, 250)
  check(writes.length === 0 && map.getScale() > scale, 'picker mode supports pinch without copying')
  fire(container, 'pointerdown', 1, 400, 250)
  fire(container, 'pointerup', 1, 400, 250)
  await tick()
  check(writes.length === 1, 'fresh single tap after pinch copies one coordinate')
  await waitFor(() => document.querySelector('.cmap-picker-status')?.dataset.status === 'success')
  check(document.querySelector('.cmap-picker-status').dataset.status === 'success', 'copy result appears in the UI')
  const beforePick = callbacks
  click(callback)
  check(callbacks === beforePick, 'picker mode suppresses label actions')
  check(!contextMenu() && writes.length === 2 && writes[1].endsWith(`visible: ${map.getScale().toFixed(2)}`), 'right-click in picker mode copies the scale')
  debug.value = false
  await tick()
  check(!picker() && !container.classList.contains('cmap-container--picking'), 'turning debug off exits picker mode')
  await waitFor(() => !container.querySelector('.cmap-picker-status'))
  fire(container, 'pointerdown', 1, 400, 250)
  fire(container, 'pointerup', 1, 400, 250)
  check(contextMenu() && writes.length === 2, 'tap and right-click stop copying when debug is disabled')
  click(callback)
  check(callbacks === beforePick + 1, 'label actions resume when debug is disabled')
  debug.value = true
  await tick()
  check(picker()?.getAttribute('aria-pressed') === 'false', 're-enabling debug leaves the picker inactive')
  picker().click()
  await waitFor(() => container.querySelector('button[aria-label="退出取坐标"]'))
  container.querySelector('button[aria-label="退出取坐标"]').click()
  await tick()
  check(picker().getAttribute('aria-pressed') === 'false' && writes.length === 2, 'the exit button ends picking without copying')
  picker().click()
  await tick()
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
  await tick()
  check(picker().getAttribute('aria-pressed') === 'false', 'Escape still exits picker mode')
  await checkImageLoading({ check, waitFor, tick })
  await checkTileLoading({ check, waitFor, tick })
  output.dataset.result = 'passed'
  output.textContent = `${lines.join('\n')}\n\n${lines.length} browser checks passed.`
} catch (error) {
  output.dataset.result = 'failed'
  output.textContent = `${lines.join('\n')}\nFAIL ${error.stack}`
}
