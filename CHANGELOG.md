# Changelog

[![npm version](https://img.shields.io/npm/v/@nkanoya/my-own-map-vue)](https://www.npmjs.com/package/@nkanoya/my-own-map-vue)
[![license](https://img.shields.io/npm/l/@nkanoya/my-own-map-vue)](./LICENSE)
[![downloads](https://img.shields.io/npm/dm/@nkanoya/my-own-map-vue)](https://www.npmjs.com/package/@nkanoya/my-own-map-vue)

## v2.2.0

- 新增地图全屏按钮与 `toggleFullscreen()` 方法，切换全屏时尽量保留视图中心与倍率。
- 新增 `minScale` / `maxScale`，初始视图、复位、全图适配、滚轮、按钮、触摸缩放及容器尺寸变化均遵守有效倍率范围。
- 新增默认关闭的 `constrainBounds`：开启后拖动到边界停止，缩放自动修正偏移，并保证地图铺满视口。此模式忽略 `boundaryMargin`，低于铺满倍率的缩放限制会被修正。
- 新增 `showFitView` 控制全图按钮；`constrainBounds` 开启时优先限制边界并隐藏全图按钮，两者也可同时关闭。通过 ref 调用 `fitView()` 仍遵守边界限制。
- 改进像素化底图渲染，演示设置按功能折叠分组，支持独立滚动、主题滚动条与边界测试开关。
- 更新 TypeScript 声明、中英文文档、发布流程及回归测试。

## v2.1.0

- 新增离线图片切片工具，生成多级无损 WebP 或 PNG 切片、预览图及清单，支持透明像素、奇数宽高和 EXIF 方向。
- 新增 `tileSource`，支持清单 URL 或对象；与 `imageSrc` 同传时优先加载切片，不下载原图。
- 根据倍率与屏幕像素密度选层，优先加载当前视野并预加载周边，支持并发限制、取消过期请求、缓存和失败重试。
- 新增 `tiles-load` 事件；切片模式的 `ready` 在当前数据源首个视野加载完成时触发一次。
- 演示页支持切片开关、清单地址与加载进度，配套切片生成及加载回归测试。
- 同步中英文文档，将旧的 `level` 示例更新为 `visible`，移除已废弃的 `levelThresholds` 说明。

## v0.2.0

- **升级注意**：标注需要配置 `url` 或 `onClick` 才能交互。仅监听 `annotation-click` 不会启用标注点击。
- 取坐标按钮仅在 `debug` 为真时显示。进入取坐标模式后，单击复制坐标，右键额外复制倍率。
- 新增 `imageWidth`、`imageHeight` 和 `previewSrc`，支持提前定位与渐进加载。视图可交互时触发 `view-ready`，原图解码成功后触发 `ready`。
- 支持双指缩放、双击放大和单手缩放，新增控件主题、标注选择、全图适配与加载重试。
- 更新 TypeScript 声明、样式导出及中英文文档。

## v0.1.13 (正式)

- `annotations` 现在同时支持平铺数组 `[{...}, {...}]` 和嵌套数组 `[[...], [...]]`（一次 flatMap 遍历，无深拷贝）。

## v0.1.12 (正式)

- 新增 `debug` prop：左键复制 `x: %d, y: %d`，右键复制 `x: %d, y: %d, visible: %.2f`（均复制到剪贴板）。
- `visible` 语义调整：`<= 0` / 不填 = 始终可见，`> 0` = 缩放 ≥ 该值时显示。
- 新增规则：`x` 或 `y` 未填的标注默认隐藏（`0` 是合法坐标值，不受影响）。
- 标注现在在锚点处水平 + 垂直双向居中；有图标时图标对齐锚点、文字在下方。
- 图标支持圆角背景框（`iconBg` + `iconColor`）。
- 多行文字 `\n` 每行各自居中，整体块垂直居中于锚点。

## v0.1.11 (正式)

- **Breaking:** 用数字 `visible` 字段替代 `level` + `levelThresholds`。
  - `visible: 0` / 不填 → 永远可见
  - `visible: <0` → 永远不可见
  - `visible: >0` → 缩放倍率 ≥ 该值时显示
- 标注现在在锚点处水平 + 垂直双向居中。

## v0.1.10 (beta)

- 图标: 新增圆角底兜（可配 `iconBg` 背景色 + `iconColor` 图标色）。
- 多行文字 `\n` 每行各自居中。

## v0.1.9 (beta)

- 新增 `icons` prop — 图标解析器 `(desc) => Component | { component, props }`，可接 Lucide / Heroicons 等任意图标库而无需打包进来。
- 标注新增可选 `icon` 字段（图片 URL / `{lucide:'…'}` / 字符串描述符）。

## v0.1.8 (beta)

- 多行文字支持（`\n`）。

## v0.1.7 (beta)

- 样式组新增 `fontWeight`、`stroke`、`textShadow` 覆写。

---

## v0.1.6 (alpha)

- 新增 `initialScale`、`initialCenter`、`boundaryMargin`：控制初始视口并约束平移 / 缩放，防止过度操作。
- home 钮恢复初始视口。

## v0.1.5 (alpha)

- 层级索引重做：层级直接等于数组下标。

## v0.1.4 (alpha)

- 新增 `initialScale` + `initialCenter` 初始视口 props。
- 文档清理（删除所有 PrimeVue / primeicons 引用，包名改为 `@nkanoya`，组件名改为 `MyOwnMap`）。

## v0.1.3 (alpha)

- 修复消费者丢样式 bug：组件样式通过 JS 自动注入。
- 彻底移除双许可 PrimeUI 运行时警告。

## v0.1.2 (alpha)

- 样式从 `<style scoped>` 抽到独立的 `src/styles.css`，由库入口 import — 完全自包含。

## v0.1.1 (alpha)

- 包名改为 `@nkanoya/my-own-map-vue` 重新发布。

## v0.1.0 (alpha)

- 初始版本。图片底图、平移 / 缩放、像素坐标系、标注、按层级显影控制。
