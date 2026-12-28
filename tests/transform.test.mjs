import test from 'node:test'
import assert from 'node:assert/strict'
import { useMapTransform } from '../src/composables/useMapTransform.js'

const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-7, `${a} ≈ ${b}`)
function assertCovered(m) {
  const s = m.state
  assert.ok(s.offsetX <= 1e-7 && s.offsetY <= 1e-7)
  assert.ok(s.offsetX + s.imageW * s.scale >= s.containerW - 1e-7)
  assert.ok(s.offsetY + s.imageH * s.scale >= s.containerH - 1e-7)
}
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

test('boundary constraints default off and retain the existing background margin', () => {
  const m = map()
  assert.equal(m.state.constrainBounds, false)
  m.centerAtScale(1, 0, 0)
  m.panBy(10000, 10000)
  close(m.state.offsetX, 100)
  close(m.state.offsetY, 100)
})

test('constrained fit covers mismatched aspect ratios, overriding low zoom limits', () => {
  for (const [imageW, imageH] of [[1600, 400], [400, 1600], [1, 1]]) {
    const m = useMapTransform()
    m.configure({ imageW, imageH, containerW: 800, containerH: 500,
      constrainBounds: true, minScale: 0.01, maxScale: 0.02 })
    m.fitToContainer()
    close(m.state.scale, Math.max(800 / imageW, 500 / imageH))
    assertCovered(m)
    m.zoomBy(799, 499, 10000)
    assertCovered(m)
    m.centerAtScale(0.001, -10000, 10000)
    assertCovered(m)
  }
})

test('constrained panning and off-center zoom never expose background', () => {
  const m = map()
  m.configure({ ...m.state, constrainBounds: true, boundaryMargin: 300 })
  m.centerAtScale(2, 0, 0)
  m.panBy(10000, 10000)
  close(m.state.offsetX, 0)
  close(m.state.offsetY, 0)
  m.panBy(-10000, -10000)
  close(m.state.offsetX, 800 - 1600 * 2)
  close(m.state.offsetY, 500 - 1000 * 2)
  for (const [x, y] of [[0, 0], [800, 500], [800, 0], [0, 500]]) {
    m.zoomAt(x, y, 0.6)
    assertCovered(m)
    m.transformGesture(x, y, x + 1000, y - 1000, 1.8)
    assertCovered(m)
  }
})

test('runtime constraints and resize clamp the view and can be disabled again', () => {
  const m = map()
  m.centerAtScale(1, 0, 0)
  m.panBy(10000, 10000)
  const center = m.screenToUser(400, 250)
  m.configure({ ...m.state, constrainBounds: true, containerH: 1500 })
  m.centerAtScale(m.state.scale, center.ux, center.uy)
  close(m.state.scale, 1.5)
  assertCovered(m)
  m.configure({ ...m.state, constrainBounds: false })
  m.fitToContainer()
  close(m.state.scale, 0.5)
  close(m.state.offsetY, 500)
})
