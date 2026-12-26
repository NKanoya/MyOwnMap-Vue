<script setup>
import { onMounted, ref, watch } from 'vue'

const props = defineProps({
  imageSrc: { type: String, required: true },
  imageAlt: String,
  previewSrc: String,
  pixelated: Boolean,
  attempt: Number,
})
const emit = defineEmits(['loaded', 'error'])
const image = ref(null)
const preview = ref(null)
const showPreview = ref(false)
const ready = ref(false)
let decoding = null

watch(() => props.previewSrc, () => { showPreview.value = false })
watch(() => props.attempt, () => {
  decoding = null
  ready.value = false
})

function onPreviewLoad(e) {
  if (e.target === preview.value) showPreview.value = true
}

// The parent keys this layer by source. Retries replace only the full image.
async function onLoad(e) {
  const img = image.value
  if (!img || (e && e.target !== img) || decoding === img) return
  decoding = img
  if (!img.naturalWidth || !img.naturalHeight) return emit('error')
  try {
    await img.decode?.()
  } catch {
    if (img === image.value) emit('error')
    return
  }
  if (img !== image.value) return
  showPreview.value = false
  ready.value = true
  emit('loaded', { w: img.naturalWidth, h: img.naturalHeight })
}

onMounted(() => {
  if (preview.value?.complete && preview.value.naturalWidth) showPreview.value = true
  if (image.value.complete && image.value.naturalWidth) onLoad()
})
</script>

<template>
  <div class="cmap-world">
    <img v-if="previewSrc && !ready" v-show="showPreview" :key="previewSrc" ref="preview"
      class="cmap-preview" :src="previewSrc" alt="" draggable="false" decoding="async"
      fetchpriority="high" @load="onPreviewLoad" />
    <img v-show="ready" :key="attempt" ref="image" class="cmap-image"
      :class="{ 'cmap-image--smooth': !pixelated }" :src="imageSrc" :alt="imageAlt"
      draggable="false" decoding="async" @load="onLoad" @error="$event.target === image && emit('error')" />
  </div>
</template>
