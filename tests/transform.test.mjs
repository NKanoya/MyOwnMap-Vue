import test from 'node:test'
import assert from 'node:assert/strict'
import { useMapTransform } from '../src/composables/useMapTransform.js'

const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-7, `${a} ≈ ${b}`)
function map() {
  const m = useMapTransform()
  m.configure({ imageW: 1600, imageH: 1000, containerW: 800, containerH: 500, originX: 800, originY: 500 })
  m.fitToContainer()
  return m
}
test('zoom retains the user coordinate below its anchor', () => {
  const m = map()
  const before = m.screenToUser(300, 200)
  m.zoomAt(300, 200, 2)
  const after = m.screenToUser(300, 200)
  close(before.ux, after.ux)
  close(before.uy, after.uy)
})
test('fit and initial views are separate and respect zoom limits', () => {
  const m = map()
  m.centerAtScale(1.2, 100, 50)
  close(m.state.scale, 1.2)
  close(m.screenToUser(400, 250).ux, 100)
  m.fitToContainer()
  close(m.state.scale, 0.5)
  m.zoomAt(400, 250, 0.00001)
  close(m.state.scale, m.fitScale())
  m.centerAtScale(1000, 0, 0)
  close(m.state.scale, m.maxScale())
})
test('invalid initial scales fall back to fit and never poison coordinates', () => {
  for (const value of [0, -2, NaN, Infinity]) {
    const m = map()
    m.centerAtScale(value, 0, 0)
    close(m.state.scale, m.fitScale())
    assert.ok(Number.isFinite(m.screenToUser(100, 100).ux))
  }
})
test('small images can fit above the ordinary maximum without zooming backwards', () => {
  const m = useMapTransform()
  m.configure({ imageW: 1, imageH: 1, containerW: 800, containerH: 500 })
  m.fitToContainer()
  m.zoomAt(400, 250, 2)
  close(m.state.scale, 500)
  assert.ok(m.maxScale() >= m.fitScale())
})

test('custom limits apply to wheel, pinch, initial view and fit', () => {
  const m = map()
  m.configure({ ...m.state, minScale: 0.2, maxScale: 2 })
  m.zoomBy(400, 250, 10000)
  close(m.state.scale, 0.2)
  close(m.state.offsetX, 240)
  close(m.state.offsetY, 150)
  m.transformGesture(300, 200, 400, 250, 1000)
  close(m.state.scale, 2)
  m.centerAtScale(10, 0, 0)
  close(m.state.scale, 2)
  m.centerAtScale(0.01, 0, 0)
  close(m.state.scale, 0.2)
  m.configure({ ...m.state, minScale: 0.75 })
  m.fitToContainer()
  close(m.state.scale, 0.75)
  m.configure({ ...m.state, minScale: null, maxScale: 0.25 })
  m.fitToContainer()
  close(m.state.scale, 0.25)
  close(m.minScale(), 0.25)
})

test('maximum wins over an inverted range and equal limits lock zoom', () => {
  for (const minScale of [2, 3]) {
    const m = map()
    m.configure({ ...m.state, minScale, maxScale: 2 })
    m.fitToContainer()
    close(m.minScale(), 2)
    close(m.state.scale, 2)
    m.zoomAt(400, 250, 0.01)
    close(m.state.scale, 2)
    m.zoomAt(400, 250, 100)
    close(m.state.scale, 2)
  }
})

test('invalid limits fall back to automatic bounds and null restores defaults', () => {
  for (const value of [null, undefined, 0, -1, NaN, Infinity]) {
    const m = map()
    m.configure({ ...m.state, minScale: value, maxScale: value })
    close(m.minScale(), 0.5)
    close(m.maxScale(), 50)
    m.centerAtScale(NaN, 0, 0)
    close(m.state.scale, 0.5)
  }
  const m = map()
  m.configure({ ...m.state, minScale: 0.1, maxScale: 1 })
  m.configure({ ...m.state, minScale: null, maxScale: null })
  close(m.minScale(), 0.5)
  close(m.maxScale(), 50)
})
