<script setup>
import { computed, onBeforeUnmount, ref, h, defineComponent, watch } from 'vue'
import MyOwnMap from './components/MyOwnMap.vue'

const demoMap = __DEMO_MAP__
const builtIn = !demoMap.imageWidth
const defaultImage = import.meta.env.BASE_URL + (builtIn ? 'demo-map.svg' : 'maps/test.png')
const defaultName = builtIn ? '内置演示地图 · 1600 × 1000' : 'test.png · 原测试底图'
const demoOptions = builtIn ? { imageWidth: 1600, imageHeight: 1000 } : {
  imageWidth: demoMap.imageWidth,
  imageHeight: demoMap.imageHeight,
  previewSrc: demoMap.hasPreview ? `${import.meta.env.BASE_URL}maps/test.preview.webp` : undefined,
}
const imageSrc = ref(defaultImage)
const defaultTileSource = (builtIn ? __BUILTIN_TILE_SOURCE__ : demoMap.tileSource)
const tileSourceInput = ref(defaultTileSource ? import.meta.env.BASE_URL + defaultTileSource : '')
const selectedTileSource = ref(tileSourceInput.value)
const useTiles = ref(Boolean(defaultTileSource))
const activeTileSource = computed(() => useTiles.value ? selectedTileSource.value : undefined)
const tileStatus = ref(null)
const imageName = ref(defaultName)
const fileInput = ref(null)
const mapRef = ref(null)
const theme = ref('light')
const showLabels = ref(true)
const pixelated = ref(!builtIn)
const showCoordinate = ref(true)
const showFitView = ref(true)
const constrainBounds = ref(false)
const overlap = ref(false)
const detailThreshold = ref(1.2)
const labelBold = ref(true)
const debug = ref(false)
const view = ref(null)
const selectedId = ref(null)
const lastClick = ref(null)
const imageStatus = ref('loading')
const clickCount = ref(0)
let objectUrl = null
const origin = { x: 800, y: 500 }
const styles = builtIn ? [{ fontSize: 20, color: '#fff' }, { fontSize: 14, color: '#fef08a' }] : [
  {}, // 0: unused
  { fontSize: 20, color: '#fde047' }, // 1: 亮黄大字
  { color: '#86efac' }, // 2: 薄荷绿，字号/字重沿用默认
  { color: '#ffffff', stroke: 'none', textShadow: 'none', fontWeight: 400 }, // 3: 无描边白字
  { iconBg: '#1a1a1a', iconColor: '#fde047' }, // 4: 暗底图标 + 黄色图标
]

// Annotations in user coordinates (+x right, +y down, image-pixel units).
// visible: zoom scale threshold — annotation shows when scale >= value.
// Negative / unset = always visible. style: index into `styles`, -1 = default.
const originalAnnotations = [
  { id: 1, x: -1200, y: -900,  text: 'Zone North-West',  style: 1, icon: { lucide: 'Home' } },
  { id: 2, x: 0,  y: 0,  text: 'Zone North-East',  style: 1, icon: { lucide: 'MapPin' } },
  { id: 3, x: 0, y: 0,   text: 'Zone\nSouth-West', style: 2, visible: 0.5 },
  { id: 4, x: 1200,  y: 600,   text: 'Zone South-East',  style: 2, visible: 0.5 },
  { id: 5, x: 0,     y: 0,     text: 'Origin',           style: -1 },
  { id: 6, x: -400,  y: -260,  text: 'Hall A',           style: -1, visible: 2.5 },
  { id: 7, x: 380,   y: -200,  text: 'Hall B',           style: -1, icon: { lucide: 'Plane' }, visible: 2.5 },
  { id: 8, x: -300,  y: 260,   text: 'Garden',           style: 2, icon: { lucide: 'Bookmark' }, visible: 1.2, onClick },
  { id: 9, x: 420,   y: 200,   text: 'Cafeteria',        style: 1, visible: 1.2 },
  { id: 10, x: -120, y: -60,   text: 'Reception\ndesk',  style: 1, icon: { lucide: 'Building' }, visible: 3.0 },
  { id: 11, x: 140,  y: 40,    text: 'Storage room',     style: 2, visible: 3.0 },
  { id: 12, x: -40,  y: 120,   text: 'Fire exit',        style: 4, visible: -1 },
]

// Icon resolver — wire any icon library without shipping it in the bundle.
// Here's a Lucide-style mock: the annotation says {lucide: 'Home'} and we map
// it to a Vue component. Swap the body with lucide-vue-next / heroicons / etc.
// h()-based icon components (no template compiler needed at runtime)
const svg = (attrs, children) => h('svg', { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, ...attrs }, children);
const lucideIcons = {
  Home: defineComponent({ render: () => svg({}, [h('path', { d: 'M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z' })]) }),
  Plane: defineComponent({ render: () => svg({}, [h('path', { d: 'M14.5 6.5l3-3 3 3-3 3-3-3z' }), h('path', { d: 'M2 12h20M12 2v20' })]) }),
  Bookmark: defineComponent({ render: () => svg({}, [h('path', { d: 'M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z' })]) }),
  MapPin: defineComponent({ render: () => svg({}, [h('path', { d: 'M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z' }), h('circle', { cx: 12, cy: 10, r: 3 })]) }),
  Building: defineComponent({ render: () => svg({}, [h('rect', { x: 4, y: 2, width: 16, height: 20, rx: 2 }), h('path', { d: 'M9 22v-4h6v4M8 6h.01M16 6h.01' })]) }),
}
// Supports both {lucide:'Home'} (returns bare component) and
// 'lucide:book-marked' (returns {component, props}) — matching the
// <Icon name="lucide:..." /> pattern used in the host project.
// Stand-in for the host project's globally-registered <Icon name="lucide:..." />
const Icon = null
const getIcon = (desc) => {
  if (typeof desc === 'string') {
    return Icon ? { component: Icon, props: { name: desc } } : null
  }
  if (desc?.lucide && lucideIcons[desc.lucide]) {
    return lucideIcons[desc.lucide]  // the defineComponent(...) component
  }
  return null
}
const builtInAnnotations = [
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
  const labels = builtIn
    ? builtInAnnotations.map(({ detail, ...a }) => ({ ...a, visible: detail ? detailThreshold.value : 0, onClick }))
    : originalAnnotations.map(a => a.visible === 1.2 ? { ...a, visible: detailThreshold.value } : a)
  if (overlap.value) labels.push({ id: 'overlap', x: 0, y: 0, text: '同坐标标注 · 重叠复现', style: 1 })
  return labels
})
function releaseImage() { if (objectUrl) URL.revokeObjectURL(objectUrl); objectUrl = null }
function useLocalImage(e) {
  const file = e.target.files?.[0]
  if (!file) return
  releaseImage()
  useTiles.value = false
  objectUrl = URL.createObjectURL(file)
  lastClick.value = null
  view.value = null
  imageSrc.value = objectUrl
  imageName.value = file.name
  imageStatus.value = 'loading'
}
function restoreDemo() {
  imageName.value = defaultName
  if (activeTileSource.value || imageSrc.value !== defaultImage) {
    useTiles.value = Boolean(defaultTileSource)
    selectedTileSource.value = defaultTileSource ? import.meta.env.BASE_URL + defaultTileSource : ''
    tileSourceInput.value = selectedTileSource.value
  }
  if (imageSrc.value === defaultImage) {
    if (imageStatus.value === 'error') {
      imageStatus.value = 'loading'
      mapRef.value.retryImage()
    } else mapRef.value.resetView()
    return
  }
  releaseImage()
  lastClick.value = null
  view.value = null
  imageSrc.value = defaultImage
  imageName.value = defaultName
  if (fileInput.value) fileInput.value.value = ''
  imageStatus.value = 'loading'
}
function showError() {
  useTiles.value = false
  const brokenImage = 'data:image/png;base64,AA=='
  if (imageSrc.value === brokenImage) {
    mapRef.value.retryImage()
    imageStatus.value = 'loading'
    return
  }
  releaseImage()
  lastClick.value = null
  view.value = null
  imageSrc.value = brokenImage
  imageName.value = '错误状态测试'
  imageStatus.value = 'loading'
}
function onClick(a) { lastClick.value = a; clickCount.value++ }
function loadTileSource() {
  if (!tileSourceInput.value.trim()) return
  if (activeTileSource.value === tileSourceInput.value.trim()) {
    imageStatus.value = 'loading'
    mapRef.value.retryImage()
    return
  }
  selectedTileSource.value = tileSourceInput.value.trim()
  useTiles.value = true
  imageName.value = '切片地图'
}
watch(activeTileSource, () => {
  view.value = null
  tileStatus.value = null
  imageStatus.value = 'loading'
})
onBeforeUnmount(releaseImage)
</script>

<template>
  <main class="demo-page" :class="{ 'demo-page--dark': theme === 'dark' }">
    <header class="demo-header">
      <div class="demo-brand"><span class="demo-logo" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3Zm6-3v15M15 6v15" /></svg></span><strong>MyOwnMap</strong><span class="demo-header-divider" /><span>组件演示</span></div>
      <div class="demo-theme" role="group" aria-label="演示主题">
        <button :aria-pressed="theme === 'light'" @click="theme = 'light'">浅色</button>
        <button :aria-pressed="theme === 'dark'" @click="theme = 'dark'">深色</button>
      </div>
    </header>
    <div class="demo-intro"><div><h1>地图，自由探索。</h1><p>拖动浏览，滚轮缩放。开启调试后可使用工具栏取坐标。</p></div>
      <span class="demo-live" :class="{ 'demo-live--error': imageStatus === 'error' }"><i />{{ imageStatus === 'ready' ? '地图已就绪' : imageStatus === 'error' ? '加载失败' : '正在加载' }}</span>
    </div>
    <div class="demo-workspace">
      <section class="demo-map-section" aria-label="地图演示">
        <MyOwnMap ref="mapRef" v-model:selectedAnnotationId="selectedId" :imageSrc="imageSrc" :origin="origin"
          :tileSource="activeTileSource"
          :constrainBounds="constrainBounds"
          v-bind="imageSrc === defaultImage ? demoOptions : {}"
          :annotations="annotations" :styles="styles" :icons="getIcon" :labelBold="labelBold" :pixelated="pixelated" :theme="theme" :debug="debug" :showCoordinate="showCoordinate" :showFitView="showFitView"
          style="font-family: sans-serif" height="var(--demo-map-height)"
          @view-change="view = $event" @ready="imageStatus = 'ready'" @error="imageStatus = 'error'"
          @tiles-load="tileStatus = $event; imageStatus = $event.state" />
        <div class="demo-map-caption"><span>{{ imageName }}</span><span v-if="view">{{ (view.scale * 100).toFixed(1) }}% <i /> 原点 800, 500</span></div>
        <p class="demo-note">切换底图后沿用演示标注。主题切换仅改变控件。</p>
      </section>
      <aside class="demo-sidebar" aria-label="演示设置">
        <header class="demo-panel-header"><div><h2>演示设置</h2><p>即时调整，探索地图效果</p></div><span class="demo-panel-badge">实时</span></header>
        <div class="demo-sidebar-scroll" tabindex="0" role="region" aria-label="可滚动的演示设置">
        <details class="demo-group" open>
          <summary><span>视图与交互<small>边界、底图与地图工具</small></span><span class="demo-chevron" aria-hidden="true" /></summary>
          <div class="demo-group-body">
            <label class="demo-toggle"><span>限制地图边界<small id="bounds-help">拖动到边缘停止，缩放保持铺满</small></span><input v-model="constrainBounds" type="checkbox" role="switch" aria-describedby="bounds-help" /></label>
            <label class="demo-toggle"><span>像素化底图</span><input v-model="pixelated" type="checkbox" role="switch" /></label>
            <label class="demo-toggle"><span>实时坐标</span><input v-model="showCoordinate" type="checkbox" role="switch" /></label>
            <label class="demo-toggle"><span>显示全图按钮</span><input v-model="showFitView" type="checkbox" role="switch" /></label>
            <p class="demo-small">边界限制优先：开启时隐藏全图按钮，也可同时关闭。</p>
          </div>
        </details>
        <details class="demo-group" open>
          <summary><span>标注显示<small>文字样式与显示层级</small></span><span class="demo-chevron" aria-hidden="true" /></summary>
          <div class="demo-group-body">
            <label class="demo-toggle"><span>显示标注</span><input v-model="showLabels" type="checkbox" role="switch" /></label>
            <label class="demo-toggle"><span>标注粗体</span><input v-model="labelBold" type="checkbox" role="switch" /></label>
            <label class="demo-range"><span>详细标注显示阈值 <output>{{ detailThreshold.toFixed(1) }}×</output></span>
              <input v-model.number="detailThreshold" type="range" min="0.2" max="3" step="0.1" />
            </label>
          </div>
        </details>
        <details class="demo-group">
          <summary><span>地图来源<small>本地图片或在线切片</small></span><span class="demo-chevron" aria-hidden="true" /></summary>
          <div class="demo-group-body">
          <label class="demo-file-button">选择本地底图 <span aria-hidden="true">↗</span><input ref="fileInput" type="file" accept="image/*" @change="useLocalImage" /></label>
          <p class="demo-small">图片仅在浏览器内读取。</p>
          <label class="demo-toggle"><span>按视野加载切片</span><input v-model="useTiles" :disabled="!selectedTileSource" type="checkbox" role="switch" /></label>
          <label class="demo-source-label">切片清单地址
            <input v-model="tileSourceInput" class="demo-source-input" type="text" placeholder="/maps/test/manifest.json" />
          </label>
          <button class="demo-text-button" :disabled="!tileSourceInput.trim()" @click="loadTileSource">加载切片地图</button>
          <p v-if="tileStatus && activeTileSource" class="demo-small" aria-live="polite">层级 {{ tileStatus.level ?? '—' }} · 当前区域 {{ tileStatus.loaded }}/{{ tileStatus.total }}<span v-if="tileStatus.failed"> · {{ tileStatus.failed }} 块失败</span></p>
          <button class="demo-text-button" @click="restoreDemo">恢复演示地图</button>
          </div>
        </details>
        <details class="demo-group">
          <summary><span>调试与事件<small>坐标拾取、异常与点击反馈</small></span><span class="demo-chevron" aria-hidden="true" /></summary>
          <div class="demo-group-body">
          <label class="demo-toggle"><span>调试模式<small>允许使用工具栏取坐标</small></span><input v-model="debug" type="checkbox" role="switch" /></label>
          <label class="demo-toggle"><span>复现同坐标重叠</span><input v-model="overlap" type="checkbox" role="switch" /></label>
          <button class="demo-text-button" @click="showError">测试加载失败 <span aria-hidden="true">↗</span></button>
          <p class="demo-small">{{ builtIn ? '点击任意标注查看事件反馈。' : '点击 Garden 查看事件反馈，其他标注仅展示。' }}</p>
          <div class="demo-event" aria-live="polite"><span>最近点击 <small>{{ clickCount }} 次</small></span><strong>{{ lastClick ? lastClick.text : '等待选择地点' }}</strong><code v-if="lastClick">x {{ lastClick.x }} · y {{ lastClick.y }}</code></div>
          </div>
        </details>
        <p class="demo-scroll-hint">触屏：单指移动 · 双指缩放<br />双击后按住上下滑动，可单手缩放</p>
        </div>
      </aside>
    </div>
  </main>
</template>

<style>
body { margin: 0; font-family: 'Segoe UI', system-ui, sans-serif; }
.demo-source-label { display: block; font-size: 12px; }
.demo-source-input { box-sizing: border-box; display: block; width: 100%; margin-top: 8px; padding: 9px 10px; border: 1px solid var(--demo-line); border-radius: 8px; background: var(--demo-soft); color: var(--demo-text); font: inherit; }
.demo-page { --demo-map-height: clamp(420px, 68vh, 720px); --demo-bg: #fff; --demo-text: #262626; --demo-muted: #858585; --demo-soft: #f5f5f5; --demo-line: #ededed; --demo-scroll-thumb: #c6cbd3; --demo-scroll-hover: #929ba9; min-height: 100vh; box-sizing: border-box; padding: 0 36px 28px; background: var(--demo-bg); color: var(--demo-text); }
.demo-page--dark { --demo-bg: #171717; --demo-text: #ececec; --demo-muted: #a0a0a0; --demo-soft: #262626; --demo-line: #303030; --demo-scroll-thumb: #49515d; --demo-scroll-hover: #727d8d; color-scheme: dark; }
.demo-header, .demo-intro, .demo-workspace { max-width: 1440px; margin: 0 auto; }
.demo-header { display: flex; align-items: center; justify-content: space-between; gap: 24px; height: 80px; border-bottom: 1px solid var(--demo-line); font-size: 13px; }
.demo-brand { display: flex; align-items: center; gap: 12px; }
.demo-brand > span:last-child { color: var(--demo-muted); }
.demo-brand strong { font-weight: 600; font-size: 15px; }
.demo-logo { width: 32px; height: 32px; border-radius: 10px; background: var(--demo-soft); display: grid; place-items: center; }
.demo-logo svg { width: 19px; fill: none; stroke: currentColor; stroke-width: 1.5; stroke-linejoin: round; }
.demo-header-divider { width: 1px; height: 14px; background: var(--demo-line); margin: 0 3px; }
.demo-theme { display: flex; background: var(--demo-soft); border-radius: 9px; padding: 3px; gap: 2px; }
.demo-theme button { padding: 6px 12px; border: 0; border-radius: 6px; background: transparent; color: var(--demo-muted); font: inherit; cursor: pointer; }
.demo-theme button[aria-pressed='true'] { background: var(--demo-bg); color: var(--demo-text); }
.demo-intro { display: flex; justify-content: space-between; align-items: center; padding: 34px 0 26px; gap: 20px; }
.demo-intro h1 { font-size: 25px; font-weight: 600; letter-spacing: -.6px; margin: 0; }
.demo-intro p { font-size: 13px; color: var(--demo-muted); margin: 10px 0 0; }
.demo-live { display: flex; align-items: center; gap: 7px; color: var(--demo-muted); font-size: 12px; white-space: nowrap; }
.demo-live i { width: 5px; height: 5px; border-radius: 50%; background: #329876; }
.demo-live--error i { background: #d98d40; }
.demo-workspace { display: grid; grid-template-columns: minmax(0, 1fr) 300px; align-items: start; gap: 24px; }
.demo-sidebar { height: var(--demo-map-height); min-width: 0; box-sizing: border-box; display: flex; flex-direction: column; overflow: hidden; border: 1px solid var(--demo-line); border-radius: 14px; background: var(--demo-bg); }
.demo-panel-header { display: flex; align-items: center; justify-content: space-between; flex: none; padding: 18px; border-bottom: 1px solid var(--demo-line); }
.demo-panel-header h2 { margin: 0; font-size: 14px; font-weight: 600; }
.demo-panel-header p { margin: 5px 0 0; font-size: 11px; color: var(--demo-muted); }
.demo-panel-badge { padding: 4px 8px; border-radius: 6px; background: var(--demo-soft); color: var(--demo-muted); font-size: 10px; }
.demo-sidebar-scroll { flex: 1; min-height: 0; overflow-y: auto; overflow-x: hidden; overscroll-behavior-y: contain; scrollbar-gutter: stable; scrollbar-width: thin; scrollbar-color: var(--demo-scroll-thumb) var(--demo-soft); padding: 0 10px 12px 16px; }
.demo-sidebar-scroll::-webkit-scrollbar { width: 7px; }
.demo-sidebar-scroll::-webkit-scrollbar-track { background: var(--demo-soft); border-radius: 10px; }
.demo-sidebar-scroll::-webkit-scrollbar-thumb { background: var(--demo-scroll-thumb); border: 2px solid var(--demo-soft); border-radius: 10px; }
.demo-sidebar-scroll::-webkit-scrollbar-thumb:hover { background: var(--demo-scroll-hover); }
.demo-sidebar-scroll:focus-visible { outline: 2px solid #2563eb; outline-offset: -2px; }
.demo-map-section { min-width: 0; }
.demo-map-caption { display: flex; justify-content: space-between; gap: 16px; color: var(--demo-muted); font-size: 11px; margin-top: 14px; }
.demo-map-caption > span { overflow-wrap: anywhere; }
.demo-map-caption > span:last-child { display: flex; gap: 10px; align-items: center; white-space: nowrap; }
.demo-map-caption i { width: 1px; height: 9px; background: var(--demo-line); }
.demo-note { color: var(--demo-muted); font-size: 11px; margin: 8px 0; }
.demo-group { border-bottom: 1px solid var(--demo-line); }
.demo-group summary { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 17px 2px; list-style: none; font-size: 12px; font-weight: 600; cursor: pointer; }
.demo-group summary::-webkit-details-marker { display: none; }
.demo-group summary:hover { color: #2563eb; }
.demo-group summary small { display: block; margin-top: 5px; font-size: 10px; font-weight: 400; color: var(--demo-muted); }
.demo-chevron { width: 6px; height: 6px; margin-right: 4px; flex: none; border-right: 1.5px solid var(--demo-muted); border-bottom: 1.5px solid var(--demo-muted); transform: rotate(-45deg); transition: transform .15s ease; }
.demo-group[open] > summary .demo-chevron { transform: rotate(45deg); }
.demo-group-body { padding: 0 2px 16px; }
.demo-group p { color: var(--demo-muted); font-size: 12px; line-height: 1.8; margin: 0 0 14px; }
.demo-scroll-hint { margin: 16px 2px 0; font-size: 10px; line-height: 1.8; color: var(--demo-muted); }
.demo-file-button { position: relative; display: flex; justify-content: space-between; align-items: center; padding: 10px 12px; background: var(--demo-soft); border-radius: 8px; font-size: 12px; cursor: pointer; }
.demo-file-button input { position: absolute; inset: 0; width: 100%; opacity: 0; cursor: pointer; }
.demo-text-button { display: block; padding: 8px 0; margin: 4px 0 0; border: 0; color: var(--demo-muted); background: transparent; line-height: 1.5; font-family: inherit; font-size: 12px; cursor: pointer; }
.demo-text-button:hover { color: var(--demo-text); }
.demo-text-button:disabled { opacity: .45; cursor: not-allowed; }
.demo-group .demo-small { font-size: 11px; margin: 5px 0 0; }
.demo-toggle { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 38px; margin: 0; padding: 3px 0; font-size: 12px; cursor: pointer; }
.demo-toggle > span { min-width: 0; }
.demo-toggle small { display: block; color: var(--demo-muted); font-size: 10px; line-height: 1.6; margin-top: 4px; }
.demo-toggle input { appearance: none; position: relative; width: 29px; height: 17px; border-radius: 12px; margin: 0; flex: none; background: #d8d8d8; cursor: pointer; transition: background .15s ease; }
.demo-toggle input::after { content: ''; position: absolute; top: 3px; left: 3px; width: 11px; height: 11px; border-radius: 50%; background: #fff; transition: transform .15s ease; }
.demo-toggle input:checked { background: #2563eb; }
.demo-toggle input:checked::after { transform: translateX(12px); }
.demo-toggle input:disabled { opacity: .45; cursor: not-allowed; }
.demo-range { display: block; margin-top: 14px; font-size: 12px; }
.demo-range > span { display: flex; justify-content: space-between; }
.demo-range output { color: var(--demo-muted); font-variant-numeric: tabular-nums; }
.demo-range input { width: 100%; margin: 12px 0 0; accent-color: #2563eb; height: 3px; cursor: pointer; }
.demo-event { padding: 12px; margin-top: 14px; border-radius: 9px; background: var(--demo-soft); }
.demo-event > span { display: flex; justify-content: space-between; font-size: 11px; color: var(--demo-muted); }
.demo-event small { font-size: inherit; }
.demo-event strong { display: block; font-size: 12px; font-weight: 500; margin-top: 9px; }
.demo-event code { display: block; font-size: 11px; margin-top: 6px; color: var(--demo-muted); }
.demo-page button:not(.cmap-label):focus-visible, .demo-page input:focus-visible, .demo-group summary:focus-visible, .demo-file-button:focus-within { outline: 2px solid #2563eb; outline-offset: 3px; }
@media (max-width: 900px) { .demo-page { padding: 0 20px 20px; } .demo-workspace { grid-template-columns: 1fr; gap: 20px; } .demo-sidebar { height: clamp(360px, 60vh, 520px); } }
@media (max-width: 600px) { .demo-page { padding: 0 12px 16px; } .demo-header { height: 64px; gap: 8px; } .demo-brand { gap: 7px; } .demo-brand > span:last-child, .demo-header-divider { display: none; } .demo-intro { padding: 25px 0 20px; align-items: flex-start; } .demo-intro h1 { font-size: 22px; } .demo-intro p { max-width: 210px; line-height: 1.8; } .demo-map-caption { font-size: 10px; gap: 10px; } }
@media (prefers-reduced-motion: reduce) { .demo-page * { transition: none !important; } }
</style>
