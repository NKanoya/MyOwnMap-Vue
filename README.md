# @nkanoya/my-own-map-vue

English · [中文文档](./README.zh.md)

A self-rolled image-map component for **Vue 3**. Drop in any image as a base
map, then pan, zoom, and annotate it with a real pixel-space coordinate system
— the thing you'd normally reach a mapping library for, but with **your own
image** and pixel coordinates. Use a single image or a multi-resolution tile
pyramid served from your own files, without a third-party map service or API key.

> This is a **developer tool**: the developer wires up the image, the origin,
> and the annotations. The end user just gets a finished, interactive map.

---

## Features

- **Your image as the base map** — any `imageSrc` (PNG / JPG / SVG / WebP).
- **Optional large-image tiles** — generate a lossless tile pyramid offline and
  load the current viewport through `tileSource`, with a preview, cache and retries.
- **Custom pixel coordinate system** — pick any image pixel as user-space
  `(0,0)`; +x → right, +y → down. All positions are expressed in those units.
- **Pan & zoom** — drag to pan, scroll to zoom (anchored at the cursor),
  plus on-screen zoom-in / zoom-out / reset controls.
- **Crisp annotation labels** — native HTML elements positioned in screen
  space, so text stays sharp at any zoom and never scales with the image.
- **Per-annotation zoom thresholds** — use `visible` to keep a label visible,
  hide it, or show it only at or above a chosen scale.
- **Optional live coordinate readout** — cursor's user-space coordinate, hidable.
- **Sharp-pixel base map** — pixelated (nearest-neighbor) rendering by default so
  zoomed-in maps stay crisp; toggleable.
- Compact black/white UI with a small footprint.

---

## Install

```sh
npm install @nkanoya/my-own-map-vue
```

This component is **dependency-free** aside from Vue itself: the controls are
plain HTML buttons styled inside the package. No extra setup is needed in the
host project — you only need Vue >= 3.5.

Tile loading through `tileSource` is available starting with `2.1.0`. The offline
tile generator is a repository tool and is not included in the npm package; use
a source checkout to generate tiles.

---

## Quick start

```js
// main.js — register globally (optional)
import { install as installMap } from '@nkanoya/my-own-map-vue'

app.use(installMap)
```

```vue
<!-- AnyView.vue — or import the component directly -->
<script setup>
import { MyOwnMap } from '@nkanoya/my-own-map-vue'

const imageSrc = '/maps/my-map.png'

// Say image pixel (1200, 900) is the spot you call (0,0).
const origin = { x: 1200, y: 900 }

const annotations = [
  { id: 1, x: -500, y: -300, text: 'Building A', visible: 0 },
  { id: 2, x:  200, y: -150, text: 'Building B', visible: 0 },
  { id: 3, x: -120, y:   60, text: 'Reception',  visible: 1 },
  { id: 4, x:   80, y:  100, text: 'Fire exit',  visible: 0 },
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

On mount, the view uses `initialScale` + `initialCenter` if set, otherwise the
image auto-fits the container. Annotations appear immediately. Drag to pan,
scroll to zoom. The home button restores the initial view. Panning and zooming
are bounded by `boundaryMargin` — the map can't be dragged past the container
edge (plus the margin) and, by default, can't zoom out smaller than the fit-to-container
scale.

---

## Coordinate system

Three spaces, chained:

```
user ──[ shift by origin ]──▶ image px ──[ *scale + offset ]──▶ screen
```

- **image px** — the bitmap's own pixels, origin top-left, +x right +y down.
- **user** — developer-defined. The pixel `origin` on the image becomes
  `(0,0)`; +x → right, +y → down (same orientation, just shifted).
- **screen** — actual on-screen pixels inside the component.

A point `{ x: 100, y: 50 }` in user space means "100 px right and 50 px down
from the origin" on the underlying image.

---

## Props

| Prop | Type | Default | Description |
|------|------|---------|-------------|
| `imageSrc` | `String` | unset | Base-map image URL. Supply this or `tileSource`. |
| `tileSource` | `String \| TileManifest` | unset | Tile manifest URL or object. Takes precedence over `imageSrc`. |
| `imageAlt` | `String` | `'map'` | Alt text for the image. |
| `imageWidth`, `imageHeight` | `Number` | unset | Original image width and height in pixels. Provide both to enable early navigation. |
| `previewSrc` | `String` | unset | Optional smaller version of the same map, with matching bounds and aspect ratio. |
| `width` | `String` | `'100%'` | Any CSS length — component width. |
| `height` | `String` | `'600px'` | Any CSS length — component height. |
| `origin` | `{ x, y }` | `{ x: 0, y: 0 }` | Image pixel mapped to user `(0,0)`. |
| `annotations` | `Array` | `[]` | Flat or nested annotation arrays; see [Annotations](#annotations). |
| `labelFontSize` | `Number` | `14` | Label font size in px — constant at any zoom. |
| `labelBold` | `Boolean` | `true` | Label weight: `true`→700, `false`→400. |
| `pixelated` | `Boolean` | `true` | Render the base map with nearest-neighbor scaling (sharp pixels when zoomed) instead of smooth interpolation. |
| `initialScale` | `Number\|null` | `null` | Initial zoom scale (multiple of natural size). When `null` the image auto-fits the container. When set, `initialCenter` is used as the anchor. |
| `initialCenter` | `{ x, y }` | `{ x: 0, y: 0 }` | Initial view center in user coordinates (relative to origin). Ignored when `initialScale` is `null`. |
| `boundaryMargin` | `Number` | `100` | Max background margin (px) allowed when panning. Images smaller than the container stay centered; zoom limits are set by `minScale` / `maxScale`. |
| `constrainBounds` | `Boolean` | `false` | Keep the viewport inside the map. Ignores `boundaryMargin`, stops panning at edges and corrects zoom offsets. Zoom cannot go below the scale needed to cover the container, even with lower `minScale` / `maxScale` values. |
| `icons` | `Function` | `null` | Icon resolver: `(desc) => Component \| { component, props } \| null`. Receives the annotation's `icon` field and returns a Vue component, or `{ component, props }` to also pass props. Leave `null` to treat `icon` as a plain image URL. |
| `styles` | `Array<{ fontSize?, fontWeight?, color?, stroke?, textShadow?, iconColor?, iconBg? }>` | `[]` | Per-label style groups. Each annotation points at one via its `style` index; omitted fields and out-of-range / `-1` indices fall back to the component defaults. Independent of `visible`. |
| `showCoordinate` | `Boolean` | `true` | Show the live cursor coordinate readout. |
| `showFitView` | `Boolean` | `true` | Show the full-map toolbar button unless `constrainBounds` is `true`. Both may be `false`. `fitView()` remains available via ref and respects boundary constraints. |
| `minScale` | `Number\|null` | `null` | Minimum zoom (1 = 100%). Defaults to the fit scale, capped by the effective maximum. |
| `maxScale` | `Number\|null` | `null` | Maximum zoom (1 = 100%). Defaults to the larger of 50 and the fit scale. |
| `coordinatePrecision` | `Number` | `1` | Decimal places in the readout. |
| `debug` | `Boolean` | `false` | Show the coordinate picker button. Turning this off exits picker mode and hides the button. |
| `theme` | `"light" \| "dark" \| "auto"` | `"light"` | Control theme; image colors stay unchanged. |
| `selectedAnnotationId` | `string \| number \| null` | `undefined` | Controlled selection; omit for internal state. |

### Offline tile generation

```sh
npm run tiles -- --input ./test.png --output ./public/maps/test
npm run tiles -- --help
```

Run this from the repository after installing development dependencies. The tool
generates a multi-resolution pyramid, a preview and a versioned manifest.
Defaults are 512px tiles, lossless WebP and nearest-neighbour resizing. Use
`--format png` for PNG or `--kernel lanczos3` for smooth images. The output
directory must be new. Existing files are preserved.

Tile URLs are relative to the manifest. Level 0 fits in one tile and the highest
level retains the EXIF-oriented original resolution. Each level records its exact
dimensions, row/column counts and `scaleX`/`scaleY` for coordinate conversion.
Edge tiles keep their actual size without padding. Both formats preserve alpha.
The tool holds one decoded level at a time and rejects animated/multi-page input.
Sharp is a development dependency and is excluded from the component runtime.

See the [manifest and tool reference (Chinese)](./docs/tiles.md).
Load the generated manifest directly in the component.

```vue
<MyOwnMap
  tileSource="/maps/test/manifest.json"
  :origin="{ x: 800, y: 500 }"
  :initialScale="2"
  :annotations="annotations"
/>
```

Manifest URLs resolve resources relative to the final response URL. Inline
manifest objects can specify a directory `baseUrl` with a trailing slash,
otherwise resources are relative to the current page directory.

Tile mode initializes navigation from manifest dimensions and never mounts the
full image, even when `imageSrc` is also supplied. It selects a resolution using
zoom and device pixel ratio, prioritizes visible tiles from the center outward,
then preloads one surrounding ring with at most six concurrent downloads.
Obsolete requests are aborted. A preview covers areas awaiting tiles.

The LRU cache targets 64 MiB of decoded pixels and 256 entries. Current tiles and
their surrounding ring remain protected even if that exceeds the target.
Each failed tile retries twice automatically. `retryImage()` retries failures
without resetting the view. Switching sources or unmounting clears the cache.
Cross-origin manifests and tiles require CORS headers. A page using CSP must
allow the servers in `connect-src` and blob URLs in `img-src`.

In tile mode, `ready` fires once when a viewport first finishes loading.
`tiles-load` reports `{ state, level, loaded, total, failed }` for the current
viewport, excluding prefetch. Manifest failures emit `error` with `{ tileSource }`.
The demo includes a tile-mode switch, manifest URL input and live level/progress.

### Coordinate picking

Set `:debug="true"` to show the **取坐标** (Pick coordinates) toolbar button. Click it to enter picker mode. The button highlights and the cursor becomes a crosshair. The live cursor readout is controlled separately by `showCoordinate`.

Click or tap to copy `x: <rounded x>, y: <rounded y>` in user coordinates. Right-click to include the zoom scale as `visible: %.2f`. Dragging still pans the map without copying. Picking stays active after each copy. Press Escape, click the button again or turn off `debug` to exit.

The map shows copy success and failure. If clipboard access is unavailable or denied, a read-only field lets you select and copy the coordinates manually. Clipboard access normally requires HTTPS or localhost and browser permission. Touch devices show the mode instruction without requiring a hover cursor.

Toolbar and feedback controls do not trigger map gestures. Labels can be dragged to pan; their existing click events continue to work when not picking, while picking temporarily suppresses annotation interactions and copies the actual pointer position instead.

### View controls, loading and selection

The toolbar displays the natural-image zoom percentage: 100% means one image
pixel per CSS pixel. **Show full map** fits the whole image; **Restore initial
view** applies `initialScale` and `initialCenter` again (or fits when unset).
Zoom buttons are disabled at the limits. For large maps, pass the full image dimensions and optionally a small preview.

Set `:showFitView="false"` to hide the full-map button. When the browser supports
and permits the Fullscreen API, **Fullscreen** expands the map and its controls.
Click again or press Escape to exit. Container resizing keeps a fitted map fitted
and otherwise preserves the center and zoom where possible. Unsupported browsers
hide the button; failed requests show a notice.

Use `:minScale="0.25" :maxScale="4"` to limit zoom to 25%–400% of the original
image size. Both limits accept positive finite numbers or `null` for automatic
bounds. Invalid numbers fall back to automatic bounds. If the minimum exceeds
the maximum, the maximum wins (zoom is locked there). Limits apply to initial
views, reset, fit, buttons, wheel and touch gestures. Changing them at runtime
clamps the current zoom while preserving the center where possible. Fit and
fullscreen resizing also respect the limits, so a minimum above the fit scale
can crop the image; a minimum below it allows extra background around the map.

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

Once the container has a measurable size and both image dimensions are positive and finite,
the map applies the initial view and emits `view-ready`. Navigation, annotations and
coordinate conversion are available immediately. Without both dimensions, a preview can
still appear fitted to the container, but navigation waits for the full image.

The original downloads in parallel with the preview. The decoded image replaces the
preview at the current position and zoom. If the supplied dimensions were inaccurate,
the map corrects the bounds using the original dimensions and keeps the center and zoom
where possible. A failed preview is ignored. If the original fails, the map keeps the
preview and any initialized view available during retry. Changing `imageSrc` starts a new view.

Labels are display-only by default. Only a non-empty `url` or an `onClick`
function opts a label into hover, press, keyboard activation and selection.
A parent `annotation-click` listener or `interactive: true` alone does not
make ordinary labels actionable. `interactive: false` can disable a configured action.

```js
const annotations = [
  { id: 1, x: 0, y: 0, text: 'Display only' },
  { id: 2, x: 100, y: 50, text: 'Open article', url: '/wiki/garden' },
  { id: 3, x: 200, y: 80, text: 'Show details', onClick: (annotation, event) => openDetails(annotation) },
]
```

URLs render as native links (optional `target`); callbacks render as buttons.
If both are supplied, the callback runs before normal link navigation and can
cancel it with `event.preventDefault()`. Buttons support Enter and Space;
links support Enter. Display-only labels pass gestures through to the map.
Feedback is limited to subtle opacity; selection adds no background, border,
brightness filter or underline to the label. Keyboard focus stays visible.
A selected label shows a compact coordinate summary. Click empty map space,
its dismiss button, or press Escape while the map has focus to clear selection.
Use `v-model:selectedAnnotationId` for controlled selection; otherwise selection
is stored internally. Dragging and multitouch never activate a label.

### Touch navigation

- Drag with one finger to pan. Pinch with two fingers to zoom around their midpoint;
  move both fingers together to pan at the same time.
- Lift one finger to continue panning with the other without restarting the gesture.
- Double-tap empty map space to zoom in. For one-thumb zoom, double-tap and hold
  the second touch, then drag upward to zoom in or downward to zoom out.
- Coordinate picking disables double-tap zoom so every fresh tap can copy a point.
  Panning and pinching remain available and do not copy or activate labels.
- Touch cancellation and lost window focus clear the gesture. Controls and
  actionable-label hit areas are at least 44px for coarse pointers.

### Control themes

`theme="light"` (default), `theme="dark"`, or `theme="auto"` changes controls
without recoloring the image or overriding annotation style groups. Override
CSS variables on the component for host integration:

```vue
<MyOwnMap theme="dark" style="--cmap-accent: #8ab4ff; --cmap-radius: 16px" ... />
```

| CSS variable | Purpose |
| --- | --- |
| `--cmap-bg`, `--cmap-surface` | Canvas and control backgrounds |
| `--cmap-text`, `--cmap-muted`, `--cmap-border` | Control text and separators |
| `--cmap-accent`, `--cmap-accent-soft` | Focus and selected states |
| `--cmap-hover`, `--cmap-active` | Button feedback |
| `--cmap-radius`, `--cmap-control-size` | Canvas radius and control size |

Controls use 44px targets for coarse pointers, tooltips for hover and focus,
and reduced motion when requested by the system. The map owns gestures inside
its canvas; cooperative page scrolling remains a separate option for future work.

### annotations

```ts
type Annotation = {
  id: string | number   // stable key, also echoed by events
  x?: number             // user-space x (+x → right); omit to hide
  y?: number             // user-space y (+y → down); omit to hide
  text: string           // label text; use \n for multi-line (each line is centered)
  visible?: number       // 0 / unset = always · < 0 = never · > 0 = scale >= value
  style?: number         // index into the component's `styles` prop (default -1)
  url?: string           // opts into native link behavior
  target?: string        // link target, e.g. _blank
  onClick?: (annotation: Annotation, event: MouseEvent) => void
  interactive?: boolean  // false disables an action; true alone does not opt in
  icon?: string | object // image URL, or a descriptor passed to `icons()` (e.g. {lucide:'Home'})
}
```

### Visibility

Each annotation carries a numeric `visible` threshold:

- `visible: 0` or unset — always visible.
- `visible: <0` — never visible.
- `visible: >0` — visible only once zoom `scale >= value`.

Annotations with `x` or `y` omitted are always hidden.

### Per-label style groups

`styles` is an array of `{ fontSize?, color?, fontWeight?, stroke?, textShadow?, iconColor?, iconBg? }` groups.
Each annotation declares its group via `style` (default `-1`, meaning component
defaults). Group members override only the fields they declare; everything else
(weight, outline, shadow) stays at the component defaults. An out-of-range index
behaves like `-1`.

```js
const styles = [
  { fontSize: 20, color: '#ffd166' }, // index 0
  { color: '#ff5555' },               // index 1, default size
]
const annotations = [
  { id: 1, x: 100, y: 50, text: 'VIP',     style: 0 },
  { id: 2, x: 200, y: 80, text: 'Warning', style: 1 },
  { id: 3, x: 0,   y: 0,  text: 'Plain',   style: -1 }, // default white
]
```

### Icons

The `icons` resolver lets you wire any icon library without shipping it in the
bundle. The annotation's `icon` field can be a string or any descriptor — the
resolver decides what to render.

```js
// Globally registered <Icon name="lucide:..." /> (e.g. Nuxt, plugin, etc.)
const getIcon = (desc) => {
  if (typeof desc === 'string') {
    return { component: Icon, props: { name: desc } };
  }
  return null;
};
const annotations = [
  { id: 1, x: 100, y: 50, text: 'Library', icon: 'lucide:book-marked' },
];
```

```js
// lucide-vue-next (per-component import)
import { Home, Plane } from 'lucide-vue-next';
const lucideIcons = { Home, Plane };
const getIcon = (desc) => (desc?.lucide ? lucideIcons[desc.lucide] : null);
const annotations = [
  { id: 1, x: 100, y: 50, text: 'Home', icon: { lucide: 'Home' } },
];
```

---

## Events

| Event | Payload | When |
|-------|---------|------|
| `view-change` | `{ scale, offsetX, offsetY, visibleUserRect }` | Every pan / zoom. `visibleUserRect` is `{ x, y, w, h }` of the currently visible user-space rectangle — handy for your own dynamic annotations. |
| `annotation-click` | `annotation` | An interactive label is activated by click or keyboard. |
| `annotation-hover` | `(annotation, mouseEvent)` | Pointer enters an interactive label. |
| `view-ready` | None | The view is initialized for this source. May precede `ready` and requires a nonzero container size. |
| `ready` | None | Full image decoded, or the first tile viewport completed. |
| `tiles-load` | `{ state, level, loaded, total, failed }` | Current viewport tile progress. |
| `error` | `{ imageSrc }` or `{ tileSource }` | Image or tile manifest failed to load or validate. |
| `update:selectedAnnotationId` | `string \| number \| null` | Selection changes; used by `v-model:selectedAnnotationId`. |


---

## Expose (imperative handle)

Access via template ref:

```vue
<MyOwnMap ref="map" ... />
```

```js
const map = ref(null)
map.value.zoomIn()                  // +25% at view center
map.value.zoomOut()                 // -20% at view center
map.value.resetView()               // restore initial view
map.value.fitView()                 // show the whole image
map.value.toggleFullscreen()        // toggle browser fullscreen from a user gesture; returns Promise<void>
map.value.retryImage()              // retry loading the current image
map.value.getScale()                // → current scale factor
map.value.userToScreen(ux, uy)      // → { sx, sy }
map.value.screenToUser(sx, sy)      // → { ux, uy }
```

---

## Local development / demo

```sh
npm install
npm run dev         # interactive demo
npm test            # transforms, gestures, tile generation and tile loading
npm run build       # demo -> dist-demo/
npm run preview     # preview dist-demo/
npm run build:lib   # library -> dist/
npm pack --dry-run  # rebuild and inspect the npm package; does not publish
```

The demo uses the built-in 1600 × 1000 SVG with clickable labels when no local
`public/maps/test.png` is present. With the local PNG, only Garden is actionable.
You can select a local file, change the detail threshold, test overlapping labels,
toggle the coordinate readout, and enable debug mode to try coordinate picking.
Vite generates tiles for the built-in SVG automatically. For a local PNG, it uses
`public/maps/test/manifest.json` or `public/maps/test.tiles-complete/manifest.json`
when the dimensions match and the manifest is at least as recent as the PNG.
The demo enables tile mode when a matching source is available; use the switch
to compare with single-image mode, or enter another manifest URL. Restart Vite
after changing local map files. Generated maps are git-ignored and are not shipped
in the npm package.

Open `/tests/browser-smoke.html` through the dev server for automated image-loading,
tile-loading and DOM/pointer checks (synthetic events, not real-device touch input).

The demo reads the local PNG dimensions at Vite startup. To test progressive loading,
put a matching `public/maps/test.preview.webp` next to the PNG and restart Vite.
Older previews are ignored. You can generate one with ImageMagick.

```sh
magick public/maps/test.png -resize "384x384>" -strip -quality 80 public/maps/test.preview.webp
```

The npm file allowlist excludes the demo, tests, public maps, and development
tools. `prepack` rebuilds the library before packaging or publishing. Only library
JavaScript/CSS/types, documentation, and license are shipped; Vue stays external.


---

## Project layout

```
src/
  index.js                        # library entry
  types.d.ts                      # public type declarations
  components/MyOwnMap.vue         # main component
  components/MapImageLayer.vue    # single image and progressive preview
  components/MapTileLayer.vue     # viewport tile rendering
  composables/mapTiles.js         # manifest, level selection, queue and cache
  composables/useMapTransform.js  # pure reactive transform math (no DOM)
  App.vue                         # local demo (not shipped)
scripts/generate-tiles.mjs         # offline tile generator (not shipped)
docs/tiles.md                      # tile manifest and integration reference
dist/                             # published output (git-ignored)
```

---

## License

[MIT](./LICENSE)
