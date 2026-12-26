<script setup>
import { computed, onBeforeUnmount, ref } from 'vue'
import MyOwnMap from './components/MyOwnMap.vue'

// This entry belongs to the demo only; src/index.js never imports it.
const defaultImage = `${import.meta.env.BASE_URL}demo-map.svg`
const imageSrc = ref(defaultImage)
const imageName = ref('内置演示地图 · 1600 × 1000')
const fileInput = ref(null)
let objectUrl = null
const origin = { x: 800, y: 500 }
const detailThreshold = ref(1.2)
const labelBold = ref(true)
const pixelated = ref(false)
const showCoordinate = ref(true)
const debug = ref(false)
const overlap = ref(false)
const showLabels = ref(true)
const view = ref(null)
const lastClick = ref(null)
const styles = [
  { fontSize: 20, color: '#fff' },
  { fontSize: 14, color: '#fef08a' },
]
const baseAnnotations = [
  { id: 'north-west', x: -430, y: -265, text: '西北区 · 展馆 A', style: 0 },
  { id: 'north-east', x: 430, y: -265, text: '东北区 · 展馆 B', style: 0 },
  { id: 'south-west', x: -430, y: 265, text: '西南区 · 花园', style: 0 },
  { id: 'south-east', x: 430, y: 265, text: '东南区 · 餐厅', style: 0 },
  { id: 'origin', x: 0, y: 0, text: '原点 (0, 0)', style: 0 },
  { id: 'reception', x: -580, y: -150, text: '接待处\n详细标注', style: 1, detail: true },
  { id: 'entrance', x: 280, y: -150, text: '展馆入口', style: 1, detail: true },
  { id: 'rest', x: -580, y: 380, text: '休息区', style: 1, detail: true },
  { id: 'counter', x: 580, y: 380, text: '服务台', style: 1, detail: true },
]
const annotations = computed(() => {
  if (!showLabels.value) return []
  const labels = baseAnnotations.map(({ detail, ...a }) => ({
    ...a, visible: detail ? detailThreshold.value : 0,
  }))
  if (overlap.value) labels.push({ id: 'overlap', x: 0, y: 0, text: '同坐标标注 · 重叠复现', style: 1 })
  return labels
})

function releaseImage() {
  if (objectUrl) URL.revokeObjectURL(objectUrl)
  objectUrl = null
}
function useLocalImage(e) {
  const file = e.target.files?.[0]
  if (!file) return
  releaseImage()
  objectUrl = URL.createObjectURL(file)
  imageSrc.value = objectUrl
  imageName.value = `${file.name} · ${(file.size / 1024 / 1024).toFixed(2)} MB`
  lastClick.value = null
}
function restoreDemo() {
  releaseImage()
  imageSrc.value = defaultImage
  imageName.value = '内置演示地图 · 1600 × 1000'
  if (fileInput.value) fileInput.value.value = ''
  lastClick.value = null
}
onBeforeUnmount(releaseImage)
</script>

<template>
  <main class="demo-page">
    <header class="demo-header">
      <div>
        <p class="demo-eyebrow">COMPONENT PLAYGROUND</p>
        <h1>MyOwnMap 演示</h1>
        <p class="demo-description">拖动平移，滚轮缩放；点击画布右下角「取坐标」后，单击复制坐标，按 Esc 退出。</p>
      </div>
      <span class="demo-badge">仅用于开发演示</span>
    </header>

    <section class="demo-settings" aria-label="演示设置">
      <div class="demo-image-row">
        <span class="demo-image-name">{{ imageName }}</span>
        <label class="demo-file-button">
          选择本地底图
          <input ref="fileInput" type="file" accept="image/*" @change="useLocalImage" />
        </label>
        <button type="button" class="demo-button" @click="restoreDemo">恢复演示地图</button>
      </div>
      <p class="demo-note">本地图片仅在浏览器内读取。更换底图后仍使用演示坐标，适合检查大图加载、缩放和取坐标。</p>
      <div class="demo-options">
        <label><input v-model="showLabels" type="checkbox" /> 显示标注</label>
        <label><input v-model="labelBold" type="checkbox" /> 粗体</label>
        <label><input v-model="pixelated" type="checkbox" /> 像素化底图</label>
        <label><input v-model="showCoordinate" type="checkbox" /> 实时坐标</label>
        <label><input v-model="debug" type="checkbox" /> 取坐标时右键附带倍率</label>
        <label><input v-model="overlap" type="checkbox" /> 复现同坐标重叠</label>
      </div>
      <label class="demo-threshold">
        详细标注显示阈值
        <input v-model.number="detailThreshold" type="range" min="0.2" max="3" step="0.1" />
        <output>{{ detailThreshold.toFixed(1) }}×</output>
      </label>
    </section>

    <MyOwnMap
      :imageSrc="imageSrc"
      :origin="origin"
      :annotations="annotations"
      :labelBold="labelBold"
      :pixelated="pixelated"
      :styles="styles"
      :showCoordinate="showCoordinate"
      :debug="debug"
      width="100%"
      height="min(640px, 65vh)"
      @view-change="view = $event"
      @annotation-click="lastClick = $event"
    />

    <footer class="demo-status" aria-live="polite">
      <span>当前倍率：{{ view ? `${(view.scale * 100).toFixed(1)}%` : '—' }}</span>
      <span>最近点击：{{ lastClick ? lastClick.text.replaceAll('\n', ' ') : '点击任意标注查看事件反馈' }}</span>
    </footer>
    <p class="demo-note">此页用于人工交互检查。演示页面、底图和开发工具均不包含在 npm 发布包中。</p>
  </main>
</template>

<style>
body { margin: 0; background: #f8fafc; color: #1e293b; font-family: system-ui, sans-serif; }
.demo-page { max-width: 1200px; margin: 0 auto; padding: 32px 24px; }
.demo-header { display: flex; justify-content: space-between; align-items: flex-start; gap: 20px; margin-bottom: 24px; }
.demo-eyebrow { margin: 0 0 8px; font-size: 11px; font-weight: 700; letter-spacing: .14em; color: #2563eb; }
.demo-header h1 { margin: 0; font-size: 28px; }
.demo-description { margin: 10px 0 0; color: #64748b; font-size: 14px; line-height: 1.7; }
.demo-badge { padding: 6px 10px; border-radius: 6px; background: #eff6ff; color: #2563eb; white-space: nowrap; font-size: 12px; }
.demo-settings { padding: 16px; margin-bottom: 16px; background: #fff; border: 1px solid #e2e8f0; border-radius: 10px; }
.demo-image-row, .demo-options, .demo-threshold { display: flex; flex-wrap: wrap; align-items: center; gap: 12px 20px; font-size: 13px; }
.demo-image-name { margin-right: auto; overflow-wrap: anywhere; min-width: 0; }
.demo-button, .demo-file-button { padding: 8px 12px; border: 0; border-radius: 6px; background: #f1f5f9; color: #334155; font: inherit; font-size: 13px; cursor: pointer; }
.demo-button:hover, .demo-file-button:hover { background: #e2e8f0; }
.demo-file-button:focus-within, .demo-button:focus-visible { outline: 2px solid #2563eb; outline-offset: 2px; }
.demo-file-button { position: relative; }
.demo-file-button input { position: absolute; inset: 0; width: 100%; opacity: 0; cursor: pointer; }
.demo-note { margin: 10px 0 16px; color: #64748b; font-size: 12px; line-height: 1.7; }
.demo-options label { display: inline-flex; align-items: center; gap: 5px; }
.demo-options input, .demo-threshold input { accent-color: #2563eb; }
.demo-threshold { margin-top: 16px; }
.demo-threshold output { font-variant-numeric: tabular-nums; }
.demo-status { display: flex; flex-wrap: wrap; gap: 8px 28px; margin-top: 14px; font-size: 13px; color: #475569; }
@media (max-width: 600px) {
  .demo-page { padding: 20px 12px; }
  .demo-header { flex-direction: column; gap: 12px; }
  .demo-header h1 { font-size: 24px; }
  .demo-image-name { width: 100%; }
}
</style>
