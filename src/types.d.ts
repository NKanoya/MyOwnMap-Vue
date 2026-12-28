import type { App, DefineComponent } from 'vue'

export type Origin = { x: number; y: number }
export type AnnotationId = string | number
export type Annotation = {
  id: AnnotationId
  x?: number
  y?: number
  text: string
  visible?: number
  style?: number
  icon?: string | object
  /** A URL or callback opts this label into interaction. Otherwise it is display-only. */
  url?: string
  target?: string
  onClick?: (annotation: Annotation, event: MouseEvent) => void
  /** Explicitly false disables an existing URL or callback. True alone does not add an action. */
  interactive?: boolean
}
export type LabelStyle = {
  fontSize?: number
  fontWeight?: number
  color?: string
  stroke?: string
  textShadow?: string
  iconColor?: string
  iconBg?: string
}
export type ViewChangePayload = {
  scale: number
  offsetX: number
  offsetY: number
  visibleUserRect: { x: number; y: number; w: number; h: number }
}
export type TileLevel = {
  z: number
  width: number
  height: number
  downsample: number
  scaleX: number
  scaleY: number
  columns: number
  rows: number
}
export type TileManifest = {
  version: 1
  width: number
  height: number
  tileSize: number
  minZoom: 0
  maxZoom: number
  format: 'webp' | 'png'
  overlap: 0
  kernel?: 'nearest' | 'lanczos3'
  preview?: string
  url: string
  levels: TileLevel[]
  /** Directory URL for relative resources when passing a manifest object. */
  baseUrl?: string
}
export type TileLoadPayload = {
  state: 'loading' | 'ready' | 'error'
  level: number | null
  loaded: number
  total: number
  failed: number
}
export type MyOwnMapProps = {
  /** Supply imageSrc or tileSource. tileSource takes precedence if both are provided. */
  imageSrc?: string
  tileSource?: string | TileManifest
  imageAlt?: string
  /** Full-resolution dimensions, in pixels. Supply both to enable early navigation. */
  imageWidth?: number
  imageHeight?: number
  previewSrc?: string
  width?: string
  height?: string
  origin?: Origin
  annotations?: (Annotation | Annotation[])[]
  styles?: LabelStyle[]
  labelFontSize?: number
  labelBold?: boolean
  icons?: (descriptor: string | object) => unknown
  pixelated?: boolean
  initialScale?: number | null
  /** Positive image scale; null defaults to fit, capped by maxScale. */
  minScale?: number | null
  /** Positive image scale; null defaults to max(50, fit). Wins over minScale. */
  maxScale?: number | null
  initialCenter?: Origin
  boundaryMargin?: number
  /** Keep the viewport inside the map. Defaults to false; overrides margin and scales below cover. */
  constrainBounds?: boolean
  showCoordinate?: boolean
  /** Show the full-map toolbar button unless constrainBounds is true. Defaults to true.
   * fitView() remains available and respects boundary constraints. */
  showFitView?: boolean
  coordinatePrecision?: number
  debug?: boolean
  theme?: 'light' | 'dark' | 'auto'
  selectedAnnotationId?: AnnotationId | null
  onViewReady?: () => void
  onReady?: () => void
  onError?: (payload: { imageSrc?: string; tileSource?: string | TileManifest }) => void
  onTilesLoad?: (payload: TileLoadPayload) => void
  onViewChange?: (payload: ViewChangePayload) => void
  onAnnotationClick?: (annotation: Annotation) => void
  onAnnotationHover?: (annotation: Annotation, event: MouseEvent) => void
  'onUpdate:selectedAnnotationId'?: (id: AnnotationId | null) => void
}
export interface MyOwnMapHandle {
  zoomIn(): void
  zoomOut(): void
  resetView(): void
  fitView(): void
  /** Enter or exit browser fullscreen. Call from a user gesture. */
  toggleFullscreen(): Promise<void>
  retryImage(): void
  getScale(): number
  userToScreen(ux: number, uy: number): { sx: number; sy: number }
  screenToUser(sx: number, sy: number): { ux: number; uy: number }
}
export type MapTransformState = {
  scale: number
  offsetX: number
  offsetY: number
  originX: number
  originY: number
  containerW: number
  containerH: number
  imageW: number
  imageH: number
  boundaryMargin: number
  constrainBounds: boolean
  minScale: number | null
  maxScale: number | null
}
export declare const MyOwnMap: DefineComponent<MyOwnMapProps, MyOwnMapHandle>
export declare function install(app: App): void
export declare function useMapTransform(): {
  state: Readonly<MapTransformState>
  configure(options: Partial<Omit<MapTransformState, 'scale' | 'offsetX' | 'offsetY'>>): void
  userToImage(ux: number, uy: number): { px: number; py: number }
  imageToScreen(ix: number, iy: number): { sx: number; sy: number }
  userToScreen(ux: number, uy: number): { sx: number; sy: number }
  screenToUser(sx: number, sy: number): { ux: number; uy: number }
  fitToContainer(): void
  centerAtScale(scale: number, userX: number, userY: number): void
  fitScale(): number
  minScale(): number
  maxScale(): number
  clampOffset(): void
  zoomAt(anchorX: number, anchorY: number, factor: number): void
  transformGesture(fromX: number, fromY: number, toX: number, toY: number, factor: number): void
  zoomBy(anchorX: number, anchorY: number, deltaY: number): void
  panBy(dx: number, dy: number): void
  reset(): void
}
