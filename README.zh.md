# @nkanoya/my-own-map-vue

[English](./README.md) · 中文

一个为 **Vue 3** 定制的自研图片地图组件。把任意图片当作底图，
进行平移、缩放，并用一套**真正的像素坐标系**来标注 —— 效果类似你平时调用
专业地图库得到的东西，但**图是你自己的**。支持单张图片或自行托管的多级切片，
无需第三方地图服务或 API key。

> 这是一个**开发者工具**：开发者负责传入底图、原点、标注；最终用户拿到的
> 直接就是一张可用的交互式地图。

---

## 特性

- **任意图片作底图** —— `imageSrc` 支持 PNG / JPG / SVG / WebP。
- **可选的大图切片** —— 离线生成无损多级切片，通过 `tileSource` 按视野加载，支持预览、缓存与重试。
- **自定义像素坐标系** —— 指定图像素作为用户坐标 `(0,0)`；+x 向右、+y 向下，
  所有位置都用这套单位描述。
- **平移与缩放** —— 拖拽平移、滚轮缩放（锚定在光标处），外加屏幕上的
  放大 / 缩小 / 复位按钮。
- **清晰的标注文字** —— 原生 HTML 元素按屏幕空间定位，任意缩放下文字保持
  锐利、且不随图片一起缩放。
- **按标注设置缩放阈值** —— 通过 `visible` 让标注始终显示、隐藏，或在达到指定倍率后显示。
- **可选的实时坐标读数** —— 实时显示光标的用户坐标，可关闭。
- **锐利像素底图** —— 默认以像素化（最近邻）渲染底图，放大后仍清晰锐利，可切换。
- 黑白紧凑的 UI、体积小巧。

---

## 安装

```sh
npm install @nkanoya/my-own-map-vue
```

本组件**除 Vue 本身外零依赖**：控件是纯 HTML 按钮、样式内置在包里。宿主工程不需要任何额外配置，只需要
Vue >= 3.5。

`tileSource` 切片加载自 `2.1.0` 起提供。离线切片生成工具仅在仓库源码中提供，
不随 npm 包发布；生成切片时请使用仓库源码。

---

## 快速开始

```js
// main.js —— 全局注册（可选）
import { install as installMap } from "@nkanoya/my-own-map-vue"

app.use(installMap)
```

```vue
<!-- 任意页面 —— 也可以直接 import 组件 -->
<script setup>
import { MyOwnMap } from "@nkanoya/my-own-map-vue"

const imageSrc = '/maps/my-map.png'

// 设图像素 (1200, 900) 为你口中的 (0,0)
const origin = { x: 1200, y: 900 }

const annotations = [
  { id: 1, x: -500, y: -300, text: 'A 栋',     visible: 0 },
  { id: 2, x:  200, y: -150, text: 'B 栋',     visible: 0 },
  { id: 3, x: -120, y:   60, text: '前台',     visible: 1 },
  { id: 4, x:   80, y:  100, text: '消防通道', visible: 0 },
]
</script>

<template>
  <MyOwnMap
    :imageSrc="imageSrc"
    :origin="origin"
    :annotations="annotations"
    width="100%"
    height="640px"
  />
</template>
```

挂载时若设了 `initialScale` + `initialCenter` 则按该初始视口定位，否则图片自动适配容器。标注立即出现。拖拽平移、滚轮缩放，home 钮恢复初始视口。平移受 `boundaryMargin` 约束——地图不能被拖到距容器边超过该边距。缩放默认不能小于适配容器的倍率，可通过 `minScale` / `maxScale` 自定义边界。

---

## 坐标系

三层空间，依次换算：

```
用户坐标 ──[ 按原点平移 ]──▶ 图像像素 ──[ *缩放倍率 + 偏移 ]──▶ 屏幕像素
```

- **图像像素** —— 位图自身像素，原点在左上角，+x 向右、+y 向下。
- **用户坐标** —— 开发者定义。图像上的像素 `origin` 成为 `(0,0)`；
  +x 向右、+y 向下（朝向一致，只是原点偏移了）。
- **屏幕像素** —— 组件内部的实际屏幕坐标。

用户坐标里的 `{ x: 100, y: 50 }` 表示"从原点起往右 100 像素、往下 50 像素"
—— 对应底图上的一个具体位置。

---

## Props

### 离线生成切片

```sh
npm run tiles -- --input ./test.png --output ./public/maps/test
```

工具生成多级无损 WebP 切片、预览图和 `manifest.json`，默认切片大小为 512px，也支持 PNG。

```vue
<MyOwnMap tileSource="/maps/test/manifest.json" :annotations="annotations" />
```

组件根据倍率和屏幕像素密度选择层级，优先加载当前视野，再预加载周边一圈。支持预览兜底、缓存和失败重试。清单对象可通过 `baseUrl` 指定资源目录。详见 [切片工具与组件接入](./docs/tiles.md)。

### 取坐标模式

只有设置 `:debug="true"` 后，工具栏才会显示 **取坐标** 按钮。点击按钮进入取坐标模式，按钮高亮，光标变为十字。再次点击、按 Esc 或关闭 `debug` 都会退出取坐标模式。光标的实时坐标读数由 `showCoordinate` 单独控制。

单击并松开后复制用户坐标，格式为 `x: <整数>, y: <整数>`。拖动达到 5 屏幕像素时按平移处理，不复制坐标。复制后保持模式开启，方便连续取点。

复制成功会短暂提示结果。浏览器不支持剪贴板或拒绝访问时，显示失败提示和可选中的坐标输入框，允许手动复制。剪贴板通常需要 HTTPS 或 localhost，以及浏览器授权。触屏下显示模式提示，轻触复制、拖动平移。

工具栏和反馈区域不会触发地图操作。取坐标时暂停标注点击与悬停事件，复制鼠标实际位置；退出后恢复原有标注事件，从标注文字上拖动也可以平移地图。

取坐标模式下，右键复制坐标和缩放比例。退出后恢复正常右键菜单。

| Prop | 类型 | 默认值 | 说明 |
|------|------|--------|------|
| `imageSrc` | `String` | 未设置 | 底图图片地址，与 `tileSource` 至少提供一项。 |
| `tileSource` | `String \| TileManifest` | 未设置 | 切片清单 URL 或对象。与 `imageSrc` 同传时优先使用切片，不下载原图。 |
| `imageAlt` | `String` | `'map'` | 图片的替代文本。 |
| `imageWidth`、`imageHeight` | `Number` | 未设置 | 原图的像素宽高。两项都提供后即可提前初始化视图。 |
| `previewSrc` | `String` | 未设置 | 可选的低清预览图地址，需与原图范围和宽高比一致。 |
| `width` | `String` | `'100%'` | 任意 CSS 长度 —— 组件宽度。 |
| `height` | `String` | `'600px'` | 任意 CSS 长度 —— 组件高度。 |
| `origin` | `{ x, y }` | `{ x: 0, y: 0 }` | 映射为用户 `(0,0)` 的图像像素。 |
| `annotations` | `Array` | `[]` | 支持扁平或嵌套标注数组，见 [annotations](#annotations)。 |
| `labelFontSize` | `Number` | `14` | 标注字号（px）—— 任意缩放下保持不变。 |
| `labelBold` | `Boolean` | `true` | 标注字重：`true`→700，`false`→400。 |
| `pixelated` | `Boolean` | `true` | 底图采用最近邻（nearest-neighbor）缩放——放大后像素锐利清晰，而非浏览器默认的平滑模糊。 |
| `initialScale` | `Number\|null` | `null` | 初始缩放倍率（相对于图片原始尺寸）。`null` 时自动适配容器；设了则以 `initialCenter` 为锚点。 |
| `initialCenter` | `{ x, y }` | `{ x: 0, y: 0 }` | 初始视口中心（用户坐标，相对原点）。`initialScale` 为 `null` 时忽略。 |
| `boundaryMargin` | `Number` | `100` | 平移时允许的最大背景边距（px）。图片小于容器时保持居中；缩放边界由 `minScale` / `maxScale` 控制。 |
| `constrainBounds` | `Boolean` | `false` | 限制视口始终位于地图内。开启后忽略 `boundaryMargin`，拖动到边缘停止，缩放自动修正偏移；倍率不会低于铺满容器所需值，即使设置了更低的 `minScale` / `maxScale`。 |
| `icons` | `Function` | `null` | 图标解析器：`(desc) => 组件 \| { component, props } \| null`。接收标注的 `icon` 字段（如 `{lucide:'Home'}`），可返回 Vue 组件或携带 props 的对象。为 `null` 时 `icon` 被当作图片 URL 处理。 |
| `styles` | `Array<{ fontSize?, fontWeight?, color?, stroke?, textShadow?, iconColor?, iconBg? }>` | `[]` | 标注样式组。每个标注通过 `style` 字段引用一个下标；组内未填写的字段、以及越界 / `-1` 下标均回退到组件默认样式。 |
| `showCoordinate` | `Boolean` | `true` | 是否显示光标的实时坐标读数。 |
| `showFitView` | `Boolean` | `true` | 是否显示工具栏的“显示全图”按钮。`constrainBounds` 为 `true` 时优先限制边界并隐藏此按钮；两者均可为 `false`。通过 ref 调用 `fitView()` 仍可用，且遵守边界限制。 |
| `minScale` | `Number\|null` | `null` | 最小缩放倍率（1 = 100%）。默认使用适配容器的倍率，且不超过有效最大值。 |
| `maxScale` | `Number\|null` | `null` | 最大缩放倍率（1 = 100%）。默认取 50 与适配容器倍率中的较大值。 |
| `coordinatePrecision` | `Number` | `1` | 坐标读数的小数位数。 |
| `debug` | `Boolean` | `false` | 是否显示取坐标按钮。关闭时自动退出取坐标模式并隐藏按钮。 |
| `theme` | `"light" \| "dark" \| "auto"` | `"light"` | 控件主题，底图颜色不变。 |
| `selectedAnnotationId` | `string \| number \| null` | `undefined` | 可控选择，省略时由内部维护。 |

### 视图控制与加载状态

工具栏显示相对底图原始像素的缩放百分比，100% 表示 1 个底图像素对应 1 个 CSS 像素。**显示全图**让整张图适应容器；**恢复初始视图**重新应用 `initialScale` 与 `initialCenter`，未指定时显示全图。倍率到达边界时，对应缩放按钮禁用。

使用大图时，建议传入原图的像素宽高，并按需提供一张小预览图。

通过 `:showFitView="false"` 隐藏“显示全图”按钮。支持并允许浏览器 Fullscreen API 时，工具栏会显示**全屏显示**按钮，点击后地图与控件一起进入全屏；再次点击或按 Esc 退出。切换时自动适配容器尺寸，已适配的全图继续适配，其他视图尽量保留中心和倍率。不支持全屏时隐藏该按钮，请求失败时显示提示。

例如 `:minScale="0.25" :maxScale="4"` 将倍率限制在原图的 25%–400%。两个值均接受有限正数，`null` 或无效数值使用自动边界。最小值大于最大值时，以最大值为准，此时锁定倍率。初始视图、复位、显示全图、按钮、滚轮与触摸缩放均遵守边界。运行时修改会约束当前倍率，并尽量保留视图中心；全屏切换与容器尺寸变化同样遵守边界。最小倍率高于全图适配倍率时可能无法显示完整图片，低于适配倍率时允许显示更多背景。

```vue
<MyOwnMap
  imageSrc="/maps/test.png"
  :imageWidth="4608"
  :imageHeight="4608"
  previewSrc="/maps/test.preview.webp"
  :initialScale="1"
  :initialCenter="{ x: 2304, y: 2304 }"
/>
```

当容器有可测量的宽高，且原图宽高均为有限正数时，组件立即应用初始视图并发出 `view-ready`。此时可拖动、缩放、操作标注和转换坐标。若缺少有效的原图尺寸，预览图仍可按容器大小显示，地图交互则等原图就绪后开放。

预览图与原图并行加载。原图解码完成后在当前视野替换预览图。若传入的尺寸有误，组件会按原图尺寸修正边界，在边界允许的范围内保留中心和倍率。预览图失败不影响原图。原图失败时保留已显示的预览图和已初始化的视图，可原地重试。切换 `imageSrc` 后重新初始化视图。

### 标注交互与选择

**默认仅展示；标注必须明确配置非空 `url` 或 `onClick` 函数，才启用点击、悬停、按下与键盘反馈。** 父组件监听 `annotation-click`、或只写 `interactive: true`，不会使普通标注变成按钮。`interactive: false` 可关闭已经配置的动作。

```js
const annotations = [
  { id: 1, x: 0, y: 0, text: '仅展示' },
  { id: 2, x: 100, y: 50, text: '打开文章', url: '/wiki/garden' },
  { id: 3, x: 200, y: 80, text: '查看详情', onClick: (annotation, event) => openDetails(annotation) },
]
```

URL 使用原生链接，可通过 `target` 指定打开方式；回调使用按钮。两者同时配置时，先调用回调，再执行默认链接跳转，回调可通过 `event.preventDefault()` 阻止跳转。按钮支持 Enter 和空格，链接支持 Enter。仅展示标注不进入 Tab 顺序，手势直接穿透到地图。

交互只保留轻微透明度变化，不添加背景、边框、提亮滤镜或选中下划线。键盘聚焦时保留细提示。选中后在位置摘要中反馈；点击空白地图、关闭摘要，或在地图内聚焦时按 Esc 可取消选择。使用 `v-model:selectedAnnotationId` 可由父组件控制选择，不传时内部维护。拖动与多指操作不触发标注动作。

### 触屏操作

- 单指拖动平移；两指捏合以两指中点为锚缩放，两指一起移动可同时平移。
- 松开一指后，另一指可继续平移，不需要重新按下。
- 双击空白地图放大；单手缩放时，双击后第二次按住，上滑放大、下滑缩小。
- 取坐标模式关闭双击缩放，单次新点击仍复制坐标；拖动和双指缩放保持可用，不复制、不触发标注动作。
- 触摸取消、窗口失焦时清理手势；粗指针设备的控件与可交互标注命中区域至少为 44px，标注本身不放大。

### 控件主题

`theme` 支持 `light`（默认）、`dark`、`auto`。只切换控件主题，底图和标注样式组保留各自配色。可以在组件上覆盖 CSS 变量：

```vue
<MyOwnMap theme="dark" style="--cmap-accent: #8ab4ff; --cmap-radius: 16px" ... />
```

| CSS 变量 | 作用 |
| --- | --- |
| `--cmap-bg`、`--cmap-surface` | 画布与控件背景 |
| `--cmap-text`、`--cmap-muted`、`--cmap-border` | 控件文字与分隔线 |
| `--cmap-accent`、`--cmap-accent-soft` | 焦点与选中态 |
| `--cmap-hover`、`--cmap-active` | 按钮悬停与按下反馈 |
| `--cmap-radius`、`--cmap-control-size` | 画布圆角与按钮尺寸 |

控件无阴影，悬停和键盘聚焦均提供提示；粗指针设备使用 44px 点击区域，并遵循系统减少动画设置。画布内手势由地图处理；页面协作滚动另行处理。

### annotations

```ts
type Annotation = {
  id: string | number   // 稳定的 key，也会通过事件回传
  x?: number             // 用户坐标 x（+x 向右）；不填则隐藏
  y?: number             // 用户坐标 y（+y 向下）；不填则隐藏
  text: string           // 标注文字；用 \n 换行（每行各自居中）
  visible?: number       // 0 / 不填 = 始终可见 · < 0 = 永远不可见 · > 0 = scale >= 该值
  style?: number         // 指向组件 `styles` prop 的下标（默认 -1）
  url?: string           // 显式启用链接
  target?: string        // 链接打开方式，如 _blank
  onClick?: (annotation: Annotation, event: MouseEvent) => void
  interactive?: boolean  // false 关闭动作；仅写 true 不启用交互
  icon?: string | object // 图片 URL，或传给 `icons()` 的描述符（如 {lucide:'Home'}）
}
```

### 可见性

每个标注携带一个数字 `visible` 阈值：

- `visible: 0` 或不填 —— 始终可见。
- `visible: <0` —— 永远不可见。
- `visible: >0` —— 缩放倍率 `scale >= 该值` 时才显示。

`x` 或 `y` 不填的标注始终隐藏。

### 按标注独立的样式组

`styles` 是 `{ fontSize?, color?, fontWeight?, stroke?, textShadow?, iconColor?, iconBg? }[]` 数组，与 `visible` 独立。每个
标注通过 `style` 字段指向数组里的某一项（默认 `-1`，表示"用组件默认"）。组内
声明了什么字段就覆盖什么字段，其余（字重、描边、阴影）沿用组件默认；越界下标
等同于 `-1`。

```js
const styles = [
  { fontSize: 20, color: '#ffd166' }, // 下标 0
  { color: '#ff5555' },               // 下标 1，字号用默认
]
const annotations = [
  { id: 1, x: 100, y: 50, text: '重点', style: 0 },
  { id: 2, x: 200, y: 80, text: '警告', style: 1 },
  { id: 3, x: 0,   y: 0,  text: '普通', style: -1 }, // 默认白色
]
```

### 图标

`icons` 解析器让你接入任意图标库而无需将它打进包里。标注的 `icon` 字段可以是字符串或任意描述符——由解析器决定渲染什么。

```js
// 全局注册的 <Icon name="lucide:..." />（如 Nuxt 通过插件注册）
const getIcon = (desc) => {
  if (typeof desc === 'string') {
    return { component: Icon, props: { name: desc } };
  }
  return null;
};
const annotations = [
  { id: 1, x: 100, y: 50, text: '书店', icon: 'lucide:book-marked' },
];
```

```js
// lucide-vue-next（按需引入）
import { Home, Plane } from 'lucide-vue-next';
const lucideIcons = { Home, Plane };
const getIcon = (desc) => (desc?.lucide ? lucideIcons[desc.lucide] : null);
const annotations = [
  { id: 1, x: 100, y: 50, text: '首页', icon: { lucide: 'Home' } },
];
```

---

## 事件

| 事件 | 载荷 | 触发时机 |
|------|------|----------|
| `view-change` | `{ scale, offsetX, offsetY, visibleUserRect }` | 每次平移 / 缩放都会触发。`visibleUserRect` 是当前可见的用户坐标矩形 `{ x, y, w, h }` —— 如果你要动态计算自己的标注很有用。 |
| `annotation-click` | `annotation` 对象 | 点击或键盘激活可交互标注。 |
| `annotation-hover` | `(annotation, mouseEvent)` | 鼠标进入可交互标注。 |
| `view-ready` | 无 | 当前底图的视图首次初始化完成。需要容器宽高非零，可早于 `ready` 触发。 |
| `ready` | 无 | 原图成功解码后触发，或切片数据源的首个视野加载完成。 |
| `tiles-load` | `{ state, level, loaded, total, failed }` | 当前视野切片加载状态，不包含周边预加载。 |
| `error` | `{ imageSrc }` 或 `{ tileSource }` | 底图或切片清单加载失败。 |
| `update:selectedAnnotationId` | `string \| number \| null` | 选择变化，供 `v-model:selectedAnnotationId` 使用。 |


---

## 暴露方法（命令式句柄）

通过模板 ref 访问：

```vue
<MyOwnMap ref="map" ... />
```

```js
const map = ref(null)
map.value.zoomIn()                  // 视图中心放大 25%
map.value.zoomOut()                 // 视图中心缩小 20%
map.value.resetView()               // 恢复初始视口
map.value.fitView()                 // 显示全图
map.value.toggleFullscreen()        // 切换浏览器全屏，须由用户点击等手势触发，返回 Promise<void>
map.value.retryImage()              // 重试加载当前底图
map.value.getScale()                // → 当前缩放倍率
map.value.userToScreen(ux, uy)      // → { sx, sy }
map.value.screenToUser(sx, sy)      // → { ux, uy }
```

---

## 本地开发 / demo

```sh
npm install
npm run dev         # 启动交互演示
npm test            # 坐标变换、手势、切片生成与切片加载测试
npm run build       # 演示页输出到 dist-demo/
npm run preview     # 预览 dist-demo/
npm run build:lib   # 组件库输出到 dist/
npm pack --dry-run  # 重新构建并检查 npm 包，不发布
```

没有本地测试图时，演示页使用内置的 1600 × 1000 SVG 地图，所有内置标注均可点击。若存在本地测试图 `public/maps/test.png`，演示页优先使用它，仅 Garden 可点击。可切换本地图片、调整详细标注显示阈值、复现同坐标重叠、切换实时坐标或开启调试取坐标。通过开发服务器打开 `/tests/browser-smoke.html` 可运行图片加载、切片加载、DOM 与指针事件回归检查；该检查使用合成事件，不等同于真机触屏测试。

Vite 会自动生成内置 SVG 的示例切片。对于本地 PNG，若 `public/maps/test/manifest.json` 或 `public/maps/test.tiles-complete/manifest.json` 的尺寸匹配，且清单不早于 PNG 修改时间，演示页会自动使用其切片。有可用切片时默认开启切片模式，可通过开关对比单图模式，或输入其他清单地址。修改本地地图文件后需重启 Vite。生成的地图资源被 Git 忽略，不随 npm 包发布。

Vite 启动时会读取本地测试 PNG 的宽高。要测试单图模式的渐进加载，可在同一目录放入对应的 `test.preview.webp`，然后重启 Vite。早于原图修改时间的预览图会被忽略。可使用 ImageMagick 生成预览图。

```sh
magick public/maps/test.png -resize "384x384>" -strip -quality 80 public/maps/test.preview.webp
```

npm 采用发布文件白名单，演示页、测试、`public/` 底图和开发工具都不进入 npm 包。`prepack` 在打包和发布前重新构建，只发布组件库 JavaScript、CSS、类型声明、文档和许可证，Vue 由宿主提供。


---

## 项目结构

```
src/
  index.js                        # 库入口
  types.d.ts                      # 公开类型声明
  components/MyOwnMap.vue         # 主组件
  components/MapImageLayer.vue    # 单图与渐进预览
  components/MapTileLayer.vue     # 视野切片渲染
  composables/mapTiles.js         # 清单、选层、请求队列与缓存
  composables/useMapTransform.js  # 纯响应式坐标换算逻辑（无 DOM）
  App.vue                         # 本地 demo（不随包发布）
scripts/generate-tiles.mjs         # 离线切片工具（不随包发布）
docs/tiles.md                      # 清单格式与组件接入说明
dist/                             # 发布产物（已 gitignore）
```

---

## 许可证

[MIT](./LICENSE)
