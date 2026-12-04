<script>
export default { name: 'MyOwnMap' }
</script>

<script setup>
import { ref, shallowRef, computed, onMounted, onBeforeUnmount, watch } from 'vue'
import { useMapTransform } from '@/composables/useMapTransform'

const props = defineProps({
  // container dimensions — any CSS length (e.g. "800px", "100%")
  width: { type: String, default: '100%' },
  height: { type: String, default: '600px' },

  // base map image
  imageSrc: { type: String, required: true },
  imageAlt: { type: String, default: 'map' },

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

  // initial view center expressed in user coordinates (relative to origin).
  // Defaults to (0,0) — i.e. the origin itself. Ignored when initialScale is
  // null (auto-fit always frames the whole image).
  initialCenter: {
    type: Object,
    default: () => ({ x: 0, y: 0 }),
    validator: (v) => Number.isFinite(v.x) && Number.isFinite(v.y),
  },

  // max background margin (px) allowed around the image when panning / zooming.
  // The map cannot be panned further than this past the container edge, nor
  // zoomed out beyond fitting the container. Default 100.
  boundaryMargin: { type: Number, default: 100 },

  // show a live readout of the cursor's user-space coordinate
  showCoordinate: { type: Boolean, default: true },

  // number of decimals for the coordinate readout
  coordinatePrecision: { type: Number, default: 1 },

  // In coordinate-picker mode, debug also enables right-click copying with scale.
  debug: { type: Boolean, default: false },
})

const emit = defineEmits(['ready', 'view-change', 'annotation-click', 'annotation-hover'])

const {
  state,
  configure,
  userToImage,
  userToScreen,
  screenToUser,
  fitToContainer,
  centerAtScale,
  zoomAt,
  zoomBy,
  panBy,
  reset,
} = useMapTransform()

// ---- refs ----
const containerRef = ref(null)
const imageRef = ref(null)
const naturalSize = ref({ w: 0, h: 0 })
const pan = ref(null)
const pickingCoordinates = ref(false)
const pickerPointer = ref(null)
const copyFeedback = ref(null)
const suppressLabelClick = ref(false)
let feedbackTimer = null
let copyRequest = 0
let disposed = false
const DRAG_THRESHOLD = 5

const pickerMessage = computed(() => {
  if (copyFeedback.value?.status === 'success') return `已复制：${copyFeedback.value.text}`
  if (copyFeedback.value?.status === 'error') return '复制失败，请手动复制下方坐标'
  if (copyFeedback.value?.status === 'pending') return '正在复制坐标…'
  return '取坐标中 · 点击复制，拖动平移 · Esc 退出'
})
const pickerHintStyle = computed(() => ({
  left: `${Math.max(8, Math.min(pickerPointer.value?.x + 16 || 8, state.containerW - 124))}px`,
  top: `${Math.max(8, Math.min(pickerPointer.value?.y + 20 || 8, state.containerH - 40))}px`,
}))

function setCoordinatePicking(active) {
  cancelPan()
  pickingCoordinates.value = active
  pickerPointer.value = null
  copyFeedback.value = null
  copyRequest++
  clearTimeout(feedbackTimer)
}
function onEscape(e) {
  if (e.key === 'Escape' && pickingCoordinates.value) setCoordinatePicking(false)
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
const imageTransform = computed(
  () => `translate3d(${state.offsetX}px, ${state.offsetY}px, 0) scale(${state.scale})`,
)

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
  return all
    .filter((a) => {
      // x or y missing → hidden (0 is a valid coordinate, so check strictly)
      if (a.x == null || a.y == null) return false;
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
function onImageLoad() {
  const img = imageRef.value
  if (!img) return
  naturalSize.value = { w: img.naturalWidth, h: img.naturalHeight }
  measureAndFit(true)
}

function measureAndFit(forceFit = false) {
  const el = containerRef.value
  if (!el) return
  const rect = el.getBoundingClientRect()
  configure({
    originX: props.origin.x,
    originY: props.origin.y,
    imageW: naturalSize.value.w,
    imageH: naturalSize.value.h,
    containerW: rect.width,
    containerH: rect.height,
    boundaryMargin: props.boundaryMargin,
  })
  if (forceFit) {
    if (props.initialScale != null) {
      centerAtScale(props.initialScale, props.initialCenter.x, props.initialCenter.y)
    } else {
      fitToContainer()
    }
  }
  syncBuffered()
  emitViewChange()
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
  if (!pickingCoordinates.value || !naturalSize.value.w || !isMapPoint(e)) return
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
  if (pickingCoordinates.value && props.debug && !e.target.closest('[data-map-ui]')) {
    e.preventDefault()
    copyCoordinates(e, true)
  }
}

// ---- pointer pan ----
function onPointerDown(e) {
  if (e.target.closest('[data-map-ui]')) return
  if (e.isPrimary === false) {
    suppressLabelClick.value = true
    cancelPan()
    return
  }
  if (e.button !== 0 || pan.value) return
  suppressLabelClick.value = false
  pan.value = {
    pointerId: e.pointerId, originX: e.clientX, originY: e.clientY,
    lastX: e.clientX, lastY: e.clientY, moved: false,
  }
  window.addEventListener('pointermove', onPointerMove)
  window.addEventListener('pointerup', onPointerUp)
  window.addEventListener('pointercancel', cancelPan)
  window.addEventListener('blur', cancelPan)
}

function onPointerMove(e) {
  const gesture = pan.value
  if (!gesture || e.pointerId !== gesture.pointerId) return
  if (!gesture.moved) {
    if (Math.hypot(e.clientX - gesture.originX, e.clientY - gesture.originY) < DRAG_THRESHOLD) return
    gesture.moved = true
    suppressLabelClick.value = true
  }
  const dx = e.clientX - gesture.lastX
  const dy = e.clientY - gesture.lastY
  gesture.lastX = e.clientX
  gesture.lastY = e.clientY
  panBy(dx, dy)
  syncBuffered()
  emitViewChange()
}

function onPointerUp(e) {
  const gesture = pan.value
  if (!gesture || e.pointerId !== gesture.pointerId) return
  const didMove = gesture.moved
    || Math.hypot(e.clientX - gesture.originX, e.clientY - gesture.originY) >= DRAG_THRESHOLD
  suppressLabelClick.value = didMove
  cancelPan()
  if (!didMove) copyCoordinates(e)
}

function cancelPan() {
  pan.value = null
  window.removeEventListener('pointermove', onPointerMove)
  window.removeEventListener('pointerup', onPointerUp)
  window.removeEventListener('pointercancel', cancelPan)
  window.removeEventListener('blur', cancelPan)
}

function onAnnotationClick(a) {
  if (!pickingCoordinates.value && !suppressLabelClick.value) emit('annotation-click', a)
}
function onAnnotationHover(a, e) {
  if (!pickingCoordinates.value) emit('annotation-hover', a, e)
}

// ---- live cursor coordinate (independent of pan) ----
function onPointerMoveContainer(e) {
  if (e.target.closest('[data-map-ui]')) {
    onPointerLeaveContainer()
    return
  }
  const rect = containerRef.value.getBoundingClientRect()
  pickerPointer.value = e.pointerType !== 'touch'
    ? { x: e.clientX - rect.left, y: e.clientY - rect.top } : null
  if (!props.showCoordinate) {
    if (pointerUser.value) pointerUser.value = null
    return
  }
  const pt = screenToUser(e.clientX - rect.left, e.clientY - rect.top)
  pointerUser.value = pt
}
function onPointerLeaveContainer() {
  pointerUser.value = null
  pickerPointer.value = null
}

// ---- wheel zoom (anchor at cursor) ----
function onWheel(e) {
  if (e.target.closest('[data-map-ui]')) return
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
function zoomIn() {
  const cx = state.containerW / 2
  const cy = state.containerH / 2
  zoomAt(cx, cy, 1.25)
  syncBuffered()
  emitViewChange()
}
function zoomOut() {
  const cx = state.containerW / 2
  const cy = state.containerH / 2
  zoomAt(cx, cy, 0.8)
  syncBuffered()
  emitViewChange()
}
function resetView() {
  if (props.initialScale != null) {
    centerAtScale(props.initialScale, props.initialCenter.x, props.initialCenter.y)
  } else {
    reset()
  }
  syncBuffered()
  emitViewChange()
}

// ---- lifecycle ----
let resizeObserver = null
onMounted(() => {
  window.addEventListener('keydown', onEscape)
  if (imageRef.value && imageRef.value.complete) onImageLoad()
  resizeObserver = new ResizeObserver(() => measureAndFit(false))
  if (containerRef.value) resizeObserver.observe(containerRef.value)
})
onBeforeUnmount(() => {
  disposed = true
  copyRequest++
  clearTimeout(feedbackTimer)
  window.removeEventListener('keydown', onEscape)
  resizeObserver?.disconnect()
  cancelPan()
})

watch(() => props.imageSrc, () => {
  naturalSize.value = { w: 0, h: 0 }
  setCoordinatePicking(false)
})

watch(() => [props.origin.x, props.origin.y], () => {
  configure({
    originX: props.origin.x,
    originY: props.origin.y,
    imageW: naturalSize.value.w,
    imageH: naturalSize.value.h,
    containerW: containerRef.value?.getBoundingClientRect().width || 0,
    containerH: containerRef.value?.getBoundingClientRect().height || 0,
    boundaryMargin: props.boundaryMargin,
  })
})

// ---- public API (exposed for parent ref usage) ----
defineExpose({
  zoomIn, zoomOut, resetView,
  userToScreen, screenToUser,
  getScale: () => state.scale,
})
</script>

<template>
  <div class="cmap-root" :style="{ width, height }">
    <div
      ref="containerRef"
      class="cmap-container"
      :class="{ 'cmap-container--picking': pickingCoordinates, 'cmap-container--panning': pan?.moved }"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMoveContainer"
      @contextmenu="onContextMenu"
      @pointerleave="onPointerLeaveContainer"
      @wheel="onWheel"
    >
      <!-- transformed image world (GPU-composited) -->
      <div class="cmap-world" :style="{ transform: imageTransform }">
        <img
          ref="imageRef"
          class="cmap-image"
          :class="{ 'cmap-image--smooth': !pixelated }"
          :src="imageSrc"
          :alt="imageAlt"
          draggable="false"
          @load="onImageLoad"
        />
      </div>

      <!-- labels: native HTML in SCREEN space, positioned each frame from
           buffered transform. Never lives inside a scaled element => crisp.
           JS-driven position, NOT CSS transform. Per-level zoom gating. -->
      <div v-if="positionedLabels.length" class="cmap-labels">
        <div
          v-for="a in positionedLabels"
          :key="a.id"
          class="cmap-label"
          :style="{
            left: a.sx + 'px',
            top: a.sy + 'px',
            fontSize: a.resolvedStyle.fontSize + 'px',
            fontWeight: a.resolvedStyle.fontWeight,
            color: a.resolvedStyle.color,
            '-webkit-text-stroke': a.resolvedStyle.stroke,
            textShadow: a.resolvedStyle.textShadow,
          }"
          data-map-label
          @click.stop="onAnnotationClick(a)"
          @mouseenter="onAnnotationHover(a, $event)"
        >
          <div
            v-if="resolveIcon(a.icon) || (a.icon && typeof a.icon === 'string')"
            class="cmap-label-icon-wrap"
            :style="{
              background: a.resolvedStyle.iconBg ?? '#fff',
              '--icon-color': a.resolvedStyle.iconColor ?? '#1a1a1a',
            }"
          >
            <component
              v-if="resolveIcon(a.icon)"
              :is="resolveIcon(a.icon).component"
              v-bind="resolveIcon(a.icon).props"
              class="cmap-label-icon"
            />
            <img
              v-else-if="a.icon && typeof a.icon === 'string'"
              class="cmap-label-icon"
              :src="a.icon"
              alt=""
            />
          </div>
          <span
            v-for="(line, idx) in (a.text || '').split('\n')"
            :key="idx"
            class="cmap-label-line"
          >{{ line }}</span>
        </div>
      </div>

      <!-- live cursor coordinate readout (top-left), hideable via prop -->
      <div v-if="showCoordinate && computedPointerUser && !pickingCoordinates" class="cmap-coordinate">
        x: {{ computedPointerUser.x }} &nbsp; y: {{ computedPointerUser.y }}
      </div>

      <div v-if="pickingCoordinates" class="cmap-picker-status" data-map-ui
        :class="{ 'cmap-picker-status--error': copyFeedback?.status === 'error' }"
        @pointerdown.stop @click.stop @wheel.stop @contextmenu.stop>
        <span role="status" aria-live="polite" aria-atomic="true">{{ pickerMessage }}</span>
        <input v-if="copyFeedback?.status === 'error'" class="cmap-picker-fallback"
          :value="copyFeedback.text" readonly aria-label="待复制的地图坐标"
          @focus="$event.target.select()" @click="$event.target.select()" />
      </div>
      <div v-if="pickingCoordinates && pickerPointer && !pan?.moved" class="cmap-picker-hint"
        :style="pickerHintStyle" aria-hidden="true">点击复制坐标</div>

      <!-- UI events never start a map gesture. -->
      <div class="cmap-controls" role="group" aria-label="map controls" data-map-ui
        @pointerdown.stop @click.stop @wheel.stop @contextmenu.stop>
        <button type="button" class="cmap-btn cmap-btn--picker"
          :class="{ 'cmap-btn--selected': pickingCoordinates }"
          :aria-pressed="pickingCoordinates" aria-label="取坐标"
          :title="pickingCoordinates ? '退出取坐标（Esc）' : '取坐标'"
          @click="setCoordinatePicking(!pickingCoordinates)">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="12" r="7" /><path d="M12 2v5m0 10v5M2 12h5m10 0h5" /></svg>
          <span>取坐标</span>
        </button>
        <button type="button" class="cmap-btn" @click="zoomIn" aria-label="zoom in">
          <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6z" fill="currentColor" /></svg>
        </button>
        <button type="button" class="cmap-btn" @click="zoomOut" aria-label="zoom out">
          <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M5 11h14v2H5z" fill="currentColor" /></svg>
        </button>
        <button type="button" class="cmap-btn" @click="resetView" aria-label="reset view">
          <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M3 11.5L12 4l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" fill="currentColor" /></svg>
        </button>
      </div>
    </div>
  </div>
</template>

