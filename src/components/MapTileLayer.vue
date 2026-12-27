<script setup>
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, useId, watch } from 'vue'
import { createTileQueue, normalizeTileSource, visibleTiles } from '../composables/mapTiles'

const props = defineProps({
  source: { type: [String, Object], required: true },
  view: { type: Object, required: true },
  active: Boolean,
  attempt: Number,
  pixelated: Boolean,
})
const emit = defineEmits(['dimensions', 'ready', 'error', 'status'])
const source = shallowRef(null)
const rendered = shallowRef([])
const previewReady = ref(false)
const maskId = 'tile-preview-' + useId().replaceAll(':', '')
let queue, manifestRequest, frame, generation = 0, readyEmitted = false
let ratio = 1

async function load(tile, signal) {
  const response = await fetch(tile.url, { signal })
  if (!response.ok) throw new Error('Tile request failed')
  const url = URL.createObjectURL(await response.blob())
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    if (image.naturalWidth !== tile.width || image.naturalHeight !== tile.height) throw new Error('Tile size mismatch')
    return url
  } catch (error) {
    URL.revokeObjectURL(url)
    throw error
  }
}

function refresh() {
  if (!source.value || !props.active) { rendered.value = []; return }
  const { level, tiles } = visibleTiles(source.value, props.view, ratio)
  const visible = tiles.filter(t => t.visible)
  rendered.value = tiles.filter(t => queue.cache.get(t.key)?.resource)
    .map(t => ({ ...t, resource: queue.cache.get(t.key).resource }))
  const loaded = visible.filter(t => queue.cache.get(t.key)?.resource).length
  const failed = visible.filter(t => queue.cache.get(t.key)?.error).length
  const status = { level: level.z, loaded, total: visible.length, failed,
    state: failed ? 'error' : loaded === visible.length ? 'ready' : 'loading' }
  emit('status', status)
  if (status.state === 'ready' && visible.length && !readyEmitted) {
    readyEmitted = true
    emit('ready')
  }
  queue.update(tiles)
}
function schedule() {
  if (!frame) frame = requestAnimationFrame(() => { frame = null; refresh() })
}
async function open() {
  const request = ++generation
  manifestRequest?.abort()
  queue?.dispose()
  source.value = null
  rendered.value = []
  previewReady.value = false
  readyEmitted = false
  const controller = manifestRequest = new AbortController()
  emit('status', { state: 'loading', level: null, total: 0, loaded: 0, failed: 0 })
  try {
    let manifest, baseUrl
    if (typeof props.source === 'string') {
      const response = await fetch(new URL(props.source, document.baseURI), { signal: controller.signal })
      if (!response.ok) throw new Error('Manifest request failed')
      baseUrl = response.url
      manifest = await response.json()
    } else {
      manifest = props.source
      baseUrl = new URL(manifest.baseUrl || '.', document.baseURI).href
    }
    const normalized = normalizeTileSource(manifest, baseUrl)
    if (request !== generation) return
    source.value = normalized
    queue = createTileQueue({ load, release: url => URL.revokeObjectURL(url), changed: schedule })
    emit('dimensions', { w: normalized.width, h: normalized.height })
    schedule()
  } catch {
    if (controller.signal.aborted || request !== generation) return
    emit('error')
  }
}
const previewClip = computed(() => {
  if (!source.value) return ''
  const rectangle = (x, y, w, h) => `M${x},${y}h${w}v${h}h-${w}Z`
  return rectangle(0, 0, source.value.width, source.value.height)
    + rendered.value.map(t => rectangle(t.left, t.top, t.displayWidth, t.displayHeight)).join('')
})
function resized() { ratio = window.devicePixelRatio || 1; schedule() }
onMounted(() => {
  ratio = window.devicePixelRatio || 1
  open()
  window.addEventListener('resize', resized)
})
watch(() => props.source, open, { deep: true })
watch(() => props.attempt, () => {
  if (source.value) { queue.retry(); schedule() }
  else open()
})
watch(() => [props.active, props.view.scale, props.view.offsetX, props.view.offsetY,
  props.view.containerW, props.view.containerH], schedule)
onBeforeUnmount(() => {
  generation++
  manifestRequest?.abort()
  queue?.dispose()
  cancelAnimationFrame(frame)
  window.removeEventListener('resize', resized)
})
</script>

<template>
  <div class="cmap-world cmap-tile-world" :data-level="source && rendered[0]?.z">
    <svg width="0" height="0" class="cmap-tile-masks" aria-hidden="true">
      <defs><clipPath :id="maskId" clipPathUnits="userSpaceOnUse"><path :d="previewClip" clip-rule="evenodd" /></clipPath></defs>
    </svg>
    <div v-if="source?.preview" class="cmap-tile-preview" :style="{ clipPath: `url(#${maskId})` }">
      <img v-show="previewReady" :src="source.preview" class="cmap-preview" alt="" draggable="false"
        decoding="async" @load="previewReady = true" />
    </div>
    <img v-for="tile in rendered" :key="tile.key" :src="tile.resource" class="cmap-tile"
      :class="{ 'cmap-image--smooth': !pixelated }" :data-tile="tile.key" alt="" draggable="false"
      :style="{ left: tile.left + 'px', top: tile.top + 'px', width: tile.displayWidth + 'px', height: tile.displayHeight + 'px' }" />
  </div>
</template>
