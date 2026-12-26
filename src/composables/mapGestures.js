// Pointer state only; DOM capture and rendering stay in the component.
export function createMapGestures({ panBy, transformGesture, onTap, onChange, onStateChange, threshold = 5 }) {
  const points = new Map()
  let gesture = null
  let suppressClick = false
  let hadMultiple = false
  let lastTap = null
  const now = e => e.timeStamp ?? Date.now()
  const position = e => ({ x: e.clientX, y: e.clientY, type: e.pointerType, quickZoom: e.quickZoom })
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
  function pair() {
    const [a, b] = points.values()
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, distance: Math.max(1, distance(a, b)) }
  }
  function report() {
    onStateChange?.({ active: points.size > 0, moved: Boolean(gesture?.moved), kind: gesture?.kind })
  }
  function rebase() {
    if (points.size >= 2) {
      hadMultiple = true
      suppressClick = true
      lastTap = null
      gesture = { kind: 'pinch', moved: true, ...pair() }
    } else if (points.size === 1) {
      const [id, p] = points.entries().next().value
      gesture = { kind: 'pan', id, x: p.x, y: p.y, origin: p, moved: suppressClick }
    } else gesture = null
    report()
  }
  function down(e) {
    if (points.has(e.pointerId) || (e.button !== 0 && e.pointerType !== 'touch')) return false
    if (points.size && (e.pointerType !== 'touch' || [...points.values()].some(p => p.type !== 'touch'))) return false
    const p = position(e)
    const quick = !points.size && e.pointerType === 'touch' && e.quickZoom !== false && lastTap
      && now(e) - lastTap.time >= 0 && now(e) - lastTap.time < 300 && distance(p, lastTap) < 24
    lastTap = null
    if (!points.size) { suppressClick = false; hadMultiple = false }
    points.set(e.pointerId, p)
    rebase()
    if (quick) {
      gesture = { kind: 'quickZoom', id: e.pointerId, anchor: p, y: p.y, moved: false }
      suppressClick = true
      lastTap = null
      report()
    }
    return true
  }
  function move(e) {
    if (!points.has(e.pointerId)) return false
    const p = position(e)
    points.set(e.pointerId, p)
    if (gesture.kind === 'pinch') {
      const current = pair()
      transformGesture(gesture.x, gesture.y, current.x, current.y, current.distance / gesture.distance)
      Object.assign(gesture, current)
    } else if (gesture.kind === 'quickZoom') {
      if (!gesture.moved && Math.abs(p.y - gesture.anchor.y) < threshold) return true
      gesture.moved = true
      const a = gesture.anchor
      transformGesture(a.x, a.y, a.x, a.y, Math.exp((gesture.y - p.y) * .01))
      gesture.y = p.y
    } else {
      if (!gesture.moved && distance(p, gesture.origin) < threshold) return true
      gesture.moved = true
      panBy(p.x - gesture.x, p.y - gesture.y)
      gesture.x = p.x
      gesture.y = p.y
    }
    suppressClick = true
    lastTap = null
    onChange()
    report()
    return true
  }
  function up(e) {
    if (!points.has(e.pointerId)) return false
    // Account for the final displacement even if no move event was delivered.
    move(e)
    const tap = points.size === 1 && !suppressClick && !hadMultiple
    if (gesture.kind === 'quickZoom' && !gesture.moved) {
      const a = gesture.anchor
      transformGesture(a.x, a.y, a.x, a.y, 2)
      onChange()
    }
    if (tap && e.pointerType === 'touch' && gesture.origin.quickZoom !== false) {
      lastTap = { x: e.clientX, y: e.clientY, time: now(e) }
    }
    points.delete(e.pointerId)
    rebase()
    if (tap) onTap(e)
    return true
  }
  function cancel(e) {
    if (e && !points.has(e.pointerId)) return
    suppressClick = true
    lastTap = null
    if (e) points.delete(e.pointerId)
    else points.clear()
    rebase()
  }
  return { down, move, up, cancel, get active() { return points.size > 0 }, get suppressClick() { return suppressClick } }
}
