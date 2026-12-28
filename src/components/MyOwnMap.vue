<script>
export default { name: 'MyOwnMap' }
</script>

<script setup>
import { ref, shallowRef, computed, onMounted, onBeforeUnmount, watch } from 'vue'
import MapImageLayer from './MapImageLayer.vue'
import MapTileLayer from './MapTileLayer.vue'
import { useMapTransform } from '@/composables/useMapTransform'
import { createMapGestures } from '@/composables/mapGestures'
import { annotationUrl, isActionableAnnotation } from '@/composables/mapAnnotation'

const props = defineProps({
  // container dimensions — any CSS length (e.g. "800px", "100%")
  width: { type: String, default: '100%' },
  height: { type: String, default: '600px' },

  // base map image
  imageSrc: String,
  tileSource: [String, Object],
  imageAlt: { type: String, default: 'map' },
  imageWidth: Number,
  imageHeight: Number,
  previewSrc: String,

  // the image pixel that becomes user-space (0,0)
  origin: {
    type: Object,
    default: () => ({ x: 0, y: 0 }),
    validator: (v) => Number.isFinite(v.x) && Number.isFinite(v.y),
  },

  // developer-specified annotations in user coordinates.
  // { id, x, y, text, visible? } — visible defaults to true.
  annotations: { type: Array, default: () => [] },

  // base font-size (px) for annotations — stays constant regardless of zoom
  labelFontSize: { type: Number, default: 14 },

  // toggle label weight — true = bold (700), false = normal (400)
  labelBold: { type: Boolean, default: true },

  // style groups referenced by annotations via `style` index. Each group
  // overrides whatever fields it declares; anything omitted falls back to
  // the component defaults (labelFontSize / labelBold / outlined white).
  styles: {
    type: Array,
    default: () => [],
  },

  // icon resolver: a function that receives the annotation's `icon` field and
  // returns a Vue component (or null). Use it to wire Lucide / Heroicons /
  // any icon library without bundling it into this package:
  //
  //   :icons="getIcon"
  //   getIcon: (desc) => desc?.lucide ? lucideIcons[desc.lucide] : null
  //
  // When unset, `icon` is treated as a plain image URL (legacy behavior).
  icons: { type: Function, default: null },

  // render the base map with nearest-neighbor scaling (pixel art style)
  // instead of the browser's smooth interpolation. Default true.
  pixelated: { type: Boolean, default: true },

  // initial zoom scale (multiple of natural size). When omitted (or null) the
  // image is auto-fitted to the container. When set, initialCenter is used as
  // the anchor; if initialCenter is also omitted the origin is centered.
  initialScale: { type: Number, default: null },

  // Positive natural-image scale limits; null retains automatic bounds.
  minScale: { type: Number, default: null, validator: (v) => v == null || (Number.isFinite(v) && v > 0) },
  maxScale: { type: Number, default: null, validator: (v) => v == null || (Number.isFinite(v) && v > 0) },

  // initial view center expressed in user coordinates (relative to origin).
  // Defaults to (0,0) — i.e. the origin itself. Ignored when initialScale is
  // null (auto-fit centers the image within the scale limits).
  initialCenter: {
    type: Object,
    default: () => ({ x: 0, y: 0 }),
    validator: (v) => Number.isFinite(v.x) && Number.isFinite(v.y),
  },

  // max background margin (px) allowed around the image when panning / zooming.
  // The map cannot be panned further than this past the container edge, nor
  // zoomed out beyond minScale (auto-fit by default). Default 100.
  boundaryMargin: { type: Number, default: 100 },

  // Keep the viewport inside the map, including during zoom and resize.
  constrainBounds: { type: Boolean, default: false },

  // show a live readout of the cursor's user-space coordinate
  showCoordinate: { type: Boolean, default: true },

  // Show the fit-to-container action unless constrainBounds takes precedence.
  // fitView remains available via ref and respects the boundary constraints.
  showFitView: { type: Boolean, default: true },

  // number of decimals for the coordinate readout
  coordinatePrecision: { type: Number, default: 1 },

  // Make coordinate picking available without entering picker mode automatically.
  debug: { type: Boolean, default: false },
  // Theme only affects controls; the base image keeps its original colors.
  theme: { type: String, default: 'light', validator: (v) => ['light', 'dark', 'auto'].includes(v) },
  // Undefined uses internal selection. Pass null or an id with v-model to control it.
  selectedAnnotationId: { type: [String, Number], default: undefined },
})

const emit = defineEmits(['view-ready', 'ready', 'error', 'tiles-load', 'view-change', 'annotation-click', 'annotation-hover', 'update:selectedAnnotationId'])

const {
  state,
  configure,
  userToImage,
  userToScreen,
  screenToUser,
  fitToContainer,
  centerAtScale,
  zoomAt,
  transformGesture,
  zoomBy,
  panBy,
  fitScale,
  minScale,
  maxScale,
} = useMapTransform()

// ---- refs ----
const rootRef = ref(null)
const containerRef = ref(null)
const fullscreenAvailable = ref(false)
const isFullscreen = ref(false)
const fullscreenPending = ref(false)
const viewReady = ref(false)
const naturalSize = ref(null)
const loadState = ref('loading')
const imageAttempt = ref(0)
const localSelectedId = ref(null)
const selectedId = computed(() => props.selectedAnnotationId !== undefined ? props.selectedAnnotationId : localSelectedId.value)
const selectedAnnotation = computed(() => viewReady.value ? props.annotations.flat().find(a => a.id === selectedId.value && isActionableAnnotation(a)) : null)
const notice = ref(null)
let noticeTimer = null
const zoomPercent = computed(() => `${Number((state.scale * 100).toFixed(1))}%`)
const canZoomIn = computed(() => viewReady.value && state.scale < maxScale() - 1e-8)
const canZoomOut = computed(() => viewReady.value && state.scale > minScale() + 1e-8)
const effectiveShowFitView = computed(() => props.showFitView && !props.constrainBounds)
function showNotice(text) {
  clearTimeout(noticeTimer)
  notice.value = text
  noticeTimer = setTimeout(() => { notice.value = null }, 1800)
}
function selectAnnotation(id) {
  localSelectedId.value = id
  emit('update:selectedAnnotationId', id)
}
const pan = ref(null)
const canPickCoordinates = computed(() => props.debug === true)
const pickingCoordinates = ref(false)
const copyFeedback = ref(null)
const hasUsedTouch = ref(false)
let feedbackTimer = null
let copyRequest = 0
let disposed = false

const pickerMessage = computed(() => {
  if (copyFeedback.value?.status === 'success') return `已复制：${copyFeedback.value.text}`
  if (copyFeedback.value?.status === 'error') return '复制失败，请手动复制下方坐标'
  if (copyFeedback.value?.status === 'pending') return '正在复制坐标…'
  return '点击复制坐标'
})

function setCoordinatePicking(active) {
  if (active && (!canPickCoordinates.value || !viewReady.value)) return
  cancelPan()
  pickingCoordinates.value = active
  copyFeedback.value = null
  copyRequest++
  clearTimeout(feedbackTimer)
}
function onEscape(e) {
  if (e.key !== 'Escape') return
  if (pickingCoordinates.value) setCoordinatePicking(false)
  else if (containerRef.value?.contains(document.activeElement)) selectAnnotation(null)
}

// live cursor position in user coordinates (for the readout overlay)
const pointerUser = ref(null)
const computedPointerUser = computed(() =>
  pointerUser.value
    ? {
        x: pointerUser.value.ux.toFixed(props.coordinatePrecision),
        y: pointerUser.value.uy.toFixed(props.coordinatePrecision),
      }
    : null,
)

// buffered mirror of scale/offset, written SYNCHRONOUSLY when the view
// mutates so the labels computed tracks the image with zero frame lag
const buffered = shallowRef({ scale: 1, offsetX: 0, offsetY: 0 })

// ---- view transform (what we bind to DOM) ----
const worldStyle = computed(() => viewReady.value ? {
  width: `${state.imageW}px`, height: `${state.imageH}px`,
  // A forced compositor layer can resample the entire world after the images
  // have been painted with nearest-neighbour filtering.
  transform: props.pixelated
    ? `translate(${state.offsetX}px, ${state.offsetY}px) scale(${state.scale})`
    : `translate3d(${state.offsetX}px, ${state.offsetY}px, 0) scale(${state.scale})`,
} : null)

// Resolve a single annotation's style group, indexed by `a.style`. The group
// only overrides `color` and `fontSize`; everything else (weight, outline,
// shadow) stays at the component defaults. `style === -1` or an out-of-range
// index falls back to defaults.
const baseFontWeight = computed(() => (props.labelBold ? 700 : 400))
function resolveIcon(icon) {
  if (!icon || typeof props.icons !== 'function') return null
  const resolved = props.icons(icon)
  if (!resolved) return null
  // allow resolver to return { component, props } or a bare component
  if (typeof resolved === 'object' && resolved.component) return resolved
  return { component: resolved, props: {} }
}
function resolveLabelStyle(a) {
  const g = props.styles[a.style]
  return {
    fontSize: g?.fontSize ?? props.labelFontSize,
    fontWeight: g?.fontWeight ?? baseFontWeight.value,
    color: g?.color ?? '#fff',
    stroke: g?.stroke ?? '0.6px rgba(0, 0, 0, 0.55)',
    textShadow: g?.textShadow ?? '0 0 2px rgba(0, 0, 0, 0.45), 0 1px 3px rgba(0, 0, 0, 0.35)',
    iconColor: g?.iconColor ?? null,
    iconBg: g?.iconBg ?? null,
  }
}

// ---- annotations rendered in SCREEN space (outside the transformed world) ----
// Recomputes in the same tick as the image transform (via buffered) so labels
// never visibly lag; living outside the scaled world keeps text crisp.
// Per-level zoom gating: level 1 always, level 2+3 gated by their thresholds.
const positionedLabels = computed(() => {
  const { scale, offsetX, offsetY } = buffered.value
  // flat + nested both work: [{...}, {...}] or [[...], [...]] -- one-pass flat
  const all = props.annotations.flatMap((a) => (Array.isArray(a) ? a : [a]))
  if (!viewReady.value) return []
  return all
    .filter((a) => {
      // x or y missing → hidden (0 is a valid coordinate, so check strictly)
      if (!Number.isFinite(a.x) || !Number.isFinite(a.y)) return false;
      const t = a.visible;
      if (t == null || t === 0) return true; // always visible
      if (t < 0) return false;               // never visible
      return scale >= t;                     // visible when scale >= threshold
    })
    .map((a) => {
      const { px, py } = userToImage(a.x, a.y)
      // vertical offset: icon center (0.6rem) when present, otherwise center of the text block
      const fontSize = resolveLabelStyle(a).fontSize;
      const numLines = (a.text || '').split('\n').length;
      const offsetRem = a.icon ? 0.6 : (fontSize * 1.2 * numLines) / 32;
      return { ...a, sx: px * scale + offsetX, sy: py * scale + offsetY - offsetRem * 16, resolvedStyle: resolveLabelStyle(a) }
    })
})

// ---- image load ----
function onImageLoad(size) {
  naturalSize.value = size
  measureAndFit()
  loadState.value = 'ready'
  emit('ready')
}
function onImageError() {
  loadState.value = 'error'
  emit('error', props.tileSource ? { tileSource: props.tileSource } : { imageSrc: props.imageSrc })
}
function onTileDimensions(size) {
  naturalSize.value = size
  measureAndFit()
}
function onTilesStatus(status) {
  loadState.value = status.state
  emit('tiles-load', status)
}
function prepareImage() {
  loadState.value = 'loading'
  naturalSize.value = null
  viewReady.value = false
  setCoordinatePicking(false)
  selectAnnotation(null)
  notice.value = null
  clearTimeout(noticeTimer)
  onPointerLeaveContainer()
  if (!props.tileSource && !props.imageSrc) onImageError()
}
function retryImage() {
  loadState.value = 'loading'
  imageAttempt.value++
}

// Preview pixels never define map coordinates. Only the original size does.
function measureAndFit() {
  const el = containerRef.value
  const { w, h } = naturalSize.value ?? (props.tileSource
    ? { w: 0, h: 0 } : { w: props.imageWidth, h: props.imageHeight })
  if (!el || !Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return
  const rect = el.getBoundingClientRect()
  if (!rect.width || !rect.height) return
  const firstView = !viewReady.value
  // A matching full image must not re-center the map during navigation.
  if (!firstView && w === state.imageW && h === state.imageH
    && rect.width === state.containerW && rect.height === state.containerH
    && props.origin.x === state.originX && props.origin.y === state.originY
    && props.boundaryMargin === state.boundaryMargin
    && props.constrainBounds === state.constrainBounds
    && props.minScale === state.minScale && props.maxScale === state.maxScale) return
  const center = screenToUser(state.containerW / 2, state.containerH / 2)
  const scaleLimitsChanged = props.minScale !== state.minScale || props.maxScale !== state.maxScale
  const wasFit = Math.abs(state.scale - Math.min(maxScale(), Math.max(minScale(), fitScale()))) < 1e-8
  configure({
    originX: props.origin.x, originY: props.origin.y,
    imageW: w, imageH: h,
    containerW: rect.width, containerH: rect.height,
    boundaryMargin: props.boundaryMargin,
    constrainBounds: props.constrainBounds,
    minScale: props.minScale, maxScale: props.maxScale,
  })
  if (firstView) {
    if (props.initialScale != null) centerAtScale(props.initialScale, props.initialCenter.x, props.initialCenter.y)
    else fitToContainer()
  } else if (wasFit && !scaleLimitsChanged) fitToContainer()
  else centerAtScale(state.scale, center.ux, center.uy)
  viewReady.value = true
  syncBuffered()
  emitViewChange()
  if (firstView) emit('view-ready')
}

// mirror the readonly transform state into the buffered ref for labels
function syncBuffered() {
  buffered.value = { scale: state.scale, offsetX: state.offsetX, offsetY: state.offsetY }
}

// ---- coordinate picker ----
function isMapPoint(e) {
  const rect = containerRef.value?.getBoundingClientRect()
  return rect && e.clientX >= rect.left && e.clientX < rect.right
    && e.clientY >= rect.top && e.clientY < rect.bottom
    && !document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-map-ui]')
}

async function copyCoordinates(e, withScale = false) {
  if (!canPickCoordinates.value || !pickingCoordinates.value || !viewReady.value || !isMapPoint(e)) return
  const rect = containerRef.value.getBoundingClientRect()
  const { ux, uy } = screenToUser(e.clientX - rect.left, e.clientY - rect.top)
  const text = withScale
    ? `x: ${Math.round(ux)}, y: ${Math.round(uy)}, visible: ${state.scale.toFixed(2)}`
    : `x: ${Math.round(ux)}, y: ${Math.round(uy)}`
  const request = ++copyRequest
  clearTimeout(feedbackTimer)
  copyFeedback.value = { status: 'pending', text }
  try {
    if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable')
    await navigator.clipboard.writeText(text)
    if (disposed || request !== copyRequest || !pickingCoordinates.value) return
    copyFeedback.value = { status: 'success', text }
    feedbackTimer = setTimeout(() => { copyFeedback.value = null }, 1800)
  } catch {
    if (disposed || request !== copyRequest || !pickingCoordinates.value) return
    copyFeedback.value = { status: 'error', text }
  }
}

function onContextMenu(e) {
  if (pickingCoordinates.value && !e.target.closest('[data-map-ui]')) {
    e.preventDefault()
    copyCoordinates(e, true)
  }
}

// ---- mouse, touch pan, pinch and one-thumb zoom ----
const gestures = createMapGestures({
  panBy,
  transformGesture(fromX, fromY, toX, toY, factor) {
    const rect = containerRef.value.getBoundingClientRect()
    transformGesture(fromX - rect.left, fromY - rect.top, toX - rect.left, toY - rect.top, factor)
  },
  onTap(e) {
    if (pickingCoordinates.value) copyCoordinates(e)
    else if (isMapPoint(e) && !e.target.closest('[data-map-action]')) selectAnnotation(null)
  },
  onChange() { syncBuffered(); emitViewChange() },
  onStateChange(s) { pan.value = s.active ? { moved: s.moved } : null },
})
function attachGestureListeners() {
  window.addEventListener('pointermove', onPointerMove, { passive: false })
  window.addEventListener('pointerup', onPointerUp)
  window.addEventListener('pointercancel', onPointerCancel)
  window.addEventListener('blur', cancelPan)
}
function detachGestureListeners() {
  window.removeEventListener('pointermove', onPointerMove)
  window.removeEventListener('pointerup', onPointerUp)
  window.removeEventListener('pointercancel', onPointerCancel)
  window.removeEventListener('blur', cancelPan)
}
function onPointerDown(e) {
  if (!viewReady.value || e.target.closest('[data-map-ui]')) return
  const accepted = gestures.down({
    pointerId: e.pointerId, pointerType: e.pointerType, button: e.button,
    clientX: e.clientX, clientY: e.clientY, timeStamp: e.timeStamp,
    quickZoom: !pickingCoordinates.value && !e.target.closest('[data-map-action]'),
  })
  if (!accepted) return
  if (e.pointerType === 'touch') hasUsedTouch.value = true
  attachGestureListeners()
}
function onPointerMove(e) {
  if (gestures.move(e) && pan.value?.moved && e.cancelable) e.preventDefault()
}
function onPointerUp(e) {
  gestures.up(e)
  if (!gestures.active) detachGestureListeners()
}
function onPointerCancel(e) {
  gestures.cancel(e)
  if (!gestures.active) detachGestureListeners()
}
function cancelPan() {
  gestures.cancel()
  detachGestureListeners()
}
function onAnnotationClick(a, e) {
  const keyboard = e.detail === 0 && !e.pointerType
  if (pickingCoordinates.value || !isActionableAnnotation(a) || (!keyboard && gestures.suppressClick)) {
    e.preventDefault()
    return
  }
  selectAnnotation(a.id)
  if (typeof a.onClick === 'function') a.onClick(a, e)
  emit('annotation-click', a)
}
function onAnnotationHover(a, e) {
  if (!pickingCoordinates.value && isActionableAnnotation(a)) emit('annotation-hover', a, e)
}

// ---- live cursor coordinate (independent of pan) ----
function onPointerMoveContainer(e) {
  if (!viewReady.value || e.target.closest('[data-map-ui]')) {
    onPointerLeaveContainer()
    return
  }
  if (!props.showCoordinate) {
    if (pointerUser.value) pointerUser.value = null
    return
  }
  const rect = containerRef.value.getBoundingClientRect()
  const pt = screenToUser(e.clientX - rect.left, e.clientY - rect.top)
  pointerUser.value = pt
}
function onPointerLeaveContainer() {
  pointerUser.value = null
}

// ---- wheel zoom (anchor at cursor) ----
function onWheel(e) {
  if (!viewReady.value || gestures.active || e.target.closest('[data-map-ui]')) return
  e.preventDefault()
  const rect = containerRef.value.getBoundingClientRect()
  const ax = e.clientX - rect.left
  const ay = e.clientY - rect.top
  zoomBy(ax, ay, e.deltaY)
  syncBuffered()
  emitViewChange()
}

function emitViewChange() {
  const { ux: tlX, uy: tlY } = screenToUser(0, 0)
  const { ux: brX, uy: brY } = screenToUser(state.containerW, state.containerH)
  emit('view-change', {
    scale: state.scale,
    offsetX: state.offsetX,
    offsetY: state.offsetY,
    visibleUserRect: { x: tlX, y: tlY, w: brX - tlX, h: brY - tlY },
  })
}

// ---- toolbar controls ----
function onFullscreenChange() {
  isFullscreen.value = document.fullscreenElement === rootRef.value
  cancelPan()
  onPointerLeaveContainer()
  measureAndFit()
}
async function toggleFullscreen() {
  const el = rootRef.value
  if (!el || !fullscreenAvailable.value || fullscreenPending.value) return
  fullscreenPending.value = true
  cancelPan()
  try {
    if (document.fullscreenElement === el) await document.exitFullscreen()
    else await el.requestFullscreen()
  } catch {
    if (!disposed) showNotice('全屏切换失败，请重试')
  } finally {
    if (!disposed) fullscreenPending.value = false
  }
}
function zoomIn() {
  if (!canZoomIn.value) return
  const cx = state.containerW / 2
  const cy = state.containerH / 2
  zoomAt(cx, cy, 1.25)
  syncBuffered()
  emitViewChange()
}
function zoomOut() {
  if (!canZoomOut.value) return
  const cx = state.containerW / 2
  const cy = state.containerH / 2
  zoomAt(cx, cy, 0.8)
  syncBuffered()
  emitViewChange()
}
function fitView() {
  if (!viewReady.value) return
  fitToContainer()
  syncBuffered()
  emitViewChange()
  showNotice('已显示全图')
}
function resetView() {
  if (!viewReady.value) return
  if (props.initialScale != null) centerAtScale(props.initialScale, props.initialCenter.x, props.initialCenter.y)
  else fitToContainer()
  syncBuffered()
  emitViewChange()
  showNotice('已恢复初始视图')
}

// ---- lifecycle ----
let resizeObserver = null
onMounted(() => {
  fullscreenAvailable.value = Boolean(document.fullscreenEnabled && rootRef.value?.requestFullscreen)
  document.addEventListener('fullscreenchange', onFullscreenChange)
  window.addEventListener('keydown', onEscape)
  measureAndFit()
  if (!props.tileSource && !props.imageSrc) onImageError()
  resizeObserver = new ResizeObserver(measureAndFit)
  if (containerRef.value) resizeObserver.observe(containerRef.value)
})
onBeforeUnmount(() => {
  disposed = true
  copyRequest++
  clearTimeout(feedbackTimer)
  clearTimeout(noticeTimer)
  document.removeEventListener('fullscreenchange', onFullscreenChange)
  window.removeEventListener('keydown', onEscape)
  resizeObserver?.disconnect()
  cancelPan()
})

watch(() => props.tileSource || props.imageSrc, prepareImage, { deep: true })
watch(canPickCoordinates, enabled => {
  if (!enabled && pickingCoordinates.value) setCoordinatePicking(false)
})
watch(() => [props.tileSource, props.imageSrc, props.imageWidth, props.imageHeight, props.origin.x, props.origin.y, props.boundaryMargin, props.constrainBounds, props.minScale, props.maxScale],
  measureAndFit, { flush: 'post' })
watch(() => props.annotations, () => {
  if (selectedId.value != null && !props.annotations.flat().some(a => a.id === selectedId.value && isActionableAnnotation(a))) selectAnnotation(null)
}, { deep: true })

// ---- public API (exposed for parent ref usage) ----
defineExpose({
  zoomIn, zoomOut, resetView, fitView, retryImage, toggleFullscreen,
  userToScreen, screenToUser,
  getScale: () => state.scale,
})
</script>

<template>
  <div ref="rootRef" class="cmap-root" :class="{ 'cmap-root--pixelated': pixelated }" :data-theme="theme" :style="{ width, height }">
    <div ref="containerRef" class="cmap-container"
      :class="{ 'cmap-container--picking': pickingCoordinates, 'cmap-container--panning': pan?.moved }"
      :aria-busy="!viewReady && loadState === 'loading'" :aria-label="imageAlt"
      @pointerdown="onPointerDown" @pointermove="onPointerMoveContainer" @pointerleave="onPointerLeaveContainer"
      @contextmenu="onContextMenu" @wheel="onWheel">
      <MapTileLayer v-if="tileSource" :source="tileSource" :view="state" :active="viewReady"
        :attempt="imageAttempt" :pixelated="pixelated" :style="worldStyle"
        @dimensions="onTileDimensions" @status="onTilesStatus" @ready="emit('ready')" @error="onImageError" />
      <MapImageLayer v-else-if="imageSrc" :key="imageSrc" :image-src="imageSrc" :image-alt="imageAlt" :preview-src="previewSrc"
        :attempt="imageAttempt" :pixelated="pixelated" :style="worldStyle" :class="{ 'cmap-world--fit': !viewReady }"
        @loaded="onImageLoad" @error="onImageError" />

      <div v-if="positionedLabels.length" class="cmap-labels">
        <component :is="!isActionableAnnotation(a) ? 'span' : annotationUrl(a) ? 'a' : 'button'" v-for="a in positionedLabels" :key="a.id"
          class="cmap-label" :class="{ 'cmap-label--interactive': isActionableAnnotation(a), 'cmap-label--selected': selectedId === a.id }"
          :type="isActionableAnnotation(a) && !annotationUrl(a) ? 'button' : undefined"
          :href="isActionableAnnotation(a) && !pickingCoordinates ? annotationUrl(a) : undefined"
          :target="annotationUrl(a) ? a.target : undefined" :rel="annotationUrl(a) ? 'noopener noreferrer' : undefined"
          :data-map-action="isActionableAnnotation(a) ? '' : undefined"
          :tabindex="pickingCoordinates || !isActionableAnnotation(a) ? -1 : 0"
          :aria-pressed="!isActionableAnnotation(a) || annotationUrl(a) ? undefined : selectedId === a.id"
          :aria-label="!isActionableAnnotation(a) ? undefined : a.text?.replaceAll('\n', ' ')"
          :disabled="isActionableAnnotation(a) && !annotationUrl(a) && pickingCoordinates ? true : undefined"
          :aria-disabled="isActionableAnnotation(a) && pickingCoordinates ? true : undefined"
          :style="{ left: a.sx + 'px', top: a.sy + 'px', fontSize: a.resolvedStyle.fontSize + 'px',
            fontWeight: a.resolvedStyle.fontWeight, color: a.resolvedStyle.color,
            '-webkit-text-stroke': a.resolvedStyle.stroke, textShadow: a.resolvedStyle.textShadow }"
          data-map-label @dragstart.prevent @click.stop="onAnnotationClick(a, $event)" @mouseenter="onAnnotationHover(a, $event)">
          <span v-if="resolveIcon(a.icon) || (a.icon && typeof a.icon === 'string')" class="cmap-label-icon-wrap"
            :style="{ background: a.resolvedStyle.iconBg ?? 'var(--cmap-icon-bg)', '--icon-color': a.resolvedStyle.iconColor ?? 'var(--cmap-icon-color)' }">
            <component v-if="resolveIcon(a.icon)" :is="resolveIcon(a.icon).component" v-bind="resolveIcon(a.icon).props" class="cmap-label-icon" />
            <img v-else class="cmap-label-icon" :src="a.icon" alt="" draggable="false" />
          </span>
          <span v-for="(line, idx) in (a.text || '').split('\n')" :key="idx" class="cmap-label-line">{{ line }}</span>
        </component>
      </div>

      <div v-if="loadState !== 'ready'" class="cmap-load-state" :class="{ 'cmap-load-state--compact': viewReady || previewSrc }">
        <template v-if="loadState === 'loading'">
          <span class="cmap-spinner" aria-hidden="true" />
          <div role="status">{{ tileSource ? '正在加载当前区域' : '正在加载底图' }}</div>
        </template>
        <template v-else>
          <span class="cmap-state-icon" aria-hidden="true">!</span>
          <div role="alert">{{ tileSource && viewReady ? '部分切片加载失败' : '底图加载失败' }}</div>
          <button type="button" class="cmap-retry" data-map-ui @pointerdown.stop @click.stop="retryImage" @wheel.stop>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 10a8 8 0 1 0-1 6M20 4v6h-6" /></svg>重新加载
          </button>
        </template>
      </div>

      <div v-if="viewReady && !pickingCoordinates && !selectedAnnotation && !hasUsedTouch" class="cmap-touch-help" aria-hidden="true">
        单指移动 · 双指缩放<span>单手缩放：双击后按住上下滑动</span>
      </div>
      <div v-if="viewReady" class="cmap-topline">
        <Transition name="cmap-feedback" mode="out-in">
          <div v-if="pickingCoordinates" key="picker" class="cmap-picker-status" :data-status="copyFeedback?.status"
            data-map-ui @pointerdown.stop @click.stop @wheel.stop @contextmenu.stop>
            <svg class="cmap-status-icon" viewBox="0 0 24 24" aria-hidden="true">
              <path v-if="copyFeedback?.status === 'success'" d="m5 12 4.5 4.5L19 7" />
              <path v-else-if="copyFeedback?.status === 'error'" d="M12 8v5m0 3v.1M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0" />
              <path v-else d="M4.5 4.5 20 11l-6.5 2.5L11 20z" />
            </svg>
            <div class="cmap-picker-message">
              <span role="status" aria-live="polite" aria-atomic="true">{{ pickerMessage }}</span>
              <span v-if="!copyFeedback" class="cmap-pan-hint">拖动平移</span>
              <input v-if="copyFeedback?.status === 'error'" class="cmap-picker-fallback" :value="copyFeedback.text"
                readonly aria-label="待复制的地图坐标" @focus="$event.target.select()" @click="$event.target.select()" />
            </div>
            <button class="cmap-btn cmap-btn--exit" type="button" aria-label="退出取坐标" aria-keyshortcuts="Escape"
              title="退出取坐标 (Esc)" @click="setCoordinatePicking(false)">
              <kbd>Esc</kbd>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg>
            </button>
          </div>
          <div v-else-if="selectedAnnotation" key="selection" class="cmap-selection" data-map-ui
            @pointerdown.stop @click.stop @wheel.stop @contextmenu.stop>
            <div role="status" aria-live="polite"><strong>{{ selectedAnnotation.text.replaceAll('\n', ' ') }}</strong>
              <span>x {{ selectedAnnotation.x }}<i />y {{ selectedAnnotation.y }}</span></div>
            <button class="cmap-btn cmap-btn--close" type="button" aria-label="取消选择" @click="selectAnnotation(null)">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 7 10 10M17 7 7 17" /></svg>
            </button>
          </div>
          <div v-else-if="showCoordinate && computedPointerUser" key="coordinate" class="cmap-coordinate">
            <span>x <b>{{ computedPointerUser.x }}</b></span><i /><span>y <b>{{ computedPointerUser.y }}</b></span>
          </div>
        </Transition>
      </div>
      <Transition name="cmap-feedback"><div v-if="notice" class="cmap-notice" role="status">{{ notice }}</div></Transition>

      <div class="cmap-controls" role="group" aria-label="地图工具" data-map-ui
        @pointerdown.stop @click.stop @wheel.stop @contextmenu.stop>
        <template v-if="canPickCoordinates">
          <span class="cmap-control" :data-tooltip="pickingCoordinates ? '退出取坐标 · Esc' : '取坐标'">
            <button type="button" class="cmap-btn cmap-btn--picker" :class="{ 'cmap-btn--selected': pickingCoordinates }"
              :aria-pressed="pickingCoordinates" aria-label="取坐标" :disabled="!viewReady" @click="setCoordinatePicking(!pickingCoordinates)">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <circle cx="12" cy="12" r="7.5" /><circle cx="12" cy="12" r="1.75" fill="currentColor" stroke="none" />
                <path d="M12 2v4m0 12v4M2 12h4m12 0h4" />
              </svg>
            </button>
          </span>
          <span class="cmap-divider" aria-hidden="true" />
        </template>
        <span class="cmap-control" :data-tooltip="!viewReady ? '地图尚未就绪' : canZoomOut ? '缩小' : '已到最小倍率'">
          <button type="button" class="cmap-btn" aria-label="缩小" :disabled="!canZoomOut" @click="zoomOut"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14" /></svg></button>
        </span>
        <output class="cmap-scale" aria-label="当前缩放倍率" title="100% 表示底图原始像素大小">{{ viewReady ? zoomPercent : '—' }}</output>
        <span class="cmap-control" :data-tooltip="!viewReady ? '地图尚未就绪' : canZoomIn ? '放大' : '已到最大倍率'">
          <button type="button" class="cmap-btn" aria-label="放大" :disabled="!canZoomIn" @click="zoomIn"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg></button>
        </span>
        <span class="cmap-divider" aria-hidden="true" />
        <span v-if="effectiveShowFitView" class="cmap-control" data-tooltip="显示全图">
          <button type="button" class="cmap-btn" aria-label="显示全图" :disabled="!viewReady" @click="fitView">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 4H5a2 2 0 0 0-2 2v2m13-4h3a2 2 0 0 1 2 2v2M3 16v2a2 2 0 0 0 2 2h3m8 0h3a2 2 0 0 0 2-2v-2" /><rect x="7" y="9" width="10" height="6" rx="1" /></svg>
          </button>
        </span>
        <span class="cmap-control" data-tooltip="恢复初始视图">
          <button type="button" class="cmap-btn" aria-label="恢复初始视图" :disabled="!viewReady" @click="resetView"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10a8 8 0 1 1 1 6M4 4v6h6" /></svg></button>
        </span>
        <span v-if="fullscreenAvailable" class="cmap-control" :data-tooltip="isFullscreen ? '退出全屏 · Esc' : '全屏显示'">
          <button type="button" class="cmap-btn" :aria-label="isFullscreen ? '退出全屏' : '全屏显示'"
            :aria-pressed="isFullscreen" :disabled="fullscreenPending" @click="toggleFullscreen">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path v-if="isFullscreen" d="M3 8h5V3m8 0v5h5M3 16h5v5m8 0v-5h5" />
              <path v-else d="M8 3H3v5m13-5h5v5M3 16v5h5m8 0h5v-5" />
            </svg>
          </button>
        </span>
      </div>
    </div>
  </div>
</template>
