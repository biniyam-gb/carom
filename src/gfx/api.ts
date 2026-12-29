// What the rest of the game may draw with. Colours are 0xRRGGBB, alpha is 0..1, angles are radians.
// Shapes appear in the order they are drawn. Nothing here may allocate per call in the hot path.

export interface View {
  x: number; y: number // world point in the middle of the screen
  zoom: number // 1 shows VIEW_H world pixels from top to bottom
  roll: number // radians
  w: number; h: number // visible world size at this zoom, set by the camera
}

export interface TextStyle {
  align?: 'left' | 'center' | 'right'
  font?: 'display' | 'text' | 'old' // old: IM Fell English, cut in the seventeenth century, the quiet voice of the story; Caveat Brush for numbers and big words, Kalam bold for sentences
  outline?: number // width in the same units as size
  outlineColor?: number
  angle?: number
}

/** A picture inside an atlas page. Pixels per world unit is up to whoever drew it; w and h are in world units at scale 1. */
export interface Sprite {
  page: number // from addPage
  u: number; v: number; uw: number; vh: number // pixels in the page
  w: number; h: number
  ax: number; ay: number // the anchor, 0..1 of the size: what x, y points at and what it turns around
}

export interface Painter {
  /** Hands over a finished 2D canvas once, at load. Colours are used as drawn. At most 8 pages of 2048 x 2048. */
  addPage(page: HTMLCanvasElement | OffscreenCanvas): number
  /** sx, sy stretch (negative mirrors). tint multiplies the colours, 0xffffff leaves them. flash 0..1 pushes it to plain white. */
  sprite(s: Sprite, x: number, y: number, sx?: number, sy?: number, angle?: number, a?: number, tint?: number, flash?: number): void
  /**
   * Shapes and lines that follow look dragged on with a dry brush or with chalk: 0 smooth and wet, 1 hardly any paint left.
   * Costs next to nothing. Set it back to 0 afterwards; it also is at the start of every frame.
   */
  dry(k: number): void
  /** world: positions follow the camera. screen: 900 units high, `width` units wide, origin top left. */
  space(which: 'world' | 'screen'): void
  readonly width: number // of the screen space
  readonly height: number // 900
  circle(x: number, y: number, r: number, color: number, a?: number): void
  ellipse(x: number, y: number, rx: number, ry: number, angle: number, color: number, a?: number): void
  ring(x: number, y: number, r: number, width: number, color: number, a?: number): void
  /** part of a ring, from and to in radians, clockwise from the right */
  arc(x: number, y: number, r: number, width: number, from: number, to: number, color: number, a?: number): void
  /** x, y is the middle; round is the corner radius */
  box(x: number, y: number, w: number, h: number, color: number, a?: number, angle?: number, round?: number): void
  /** round ends; endWidth makes it taper */
  line(x0: number, y0: number, x1: number, y1: number, width: number, color: number, a?: number, endWidth?: number): void
  tri(x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, color: number, a?: number): void
  /** convex, x0,y0,x1,y1... */
  poly(pts: ArrayLike<number>, color: number, a?: number): void
  /** soft light, added to what is behind it */
  glow(x: number, y: number, r: number, color: number, a?: number): void
  /**
   * One line of text. y is the middle of the capital letters, x is the edge named by align.
   * size is the font size in the current units. Without a style: Kalam, left aligned, no outline.
   */
  text(str: string, x: number, y: number, size: number, color: number, a?: number, style?: TextStyle): void
  /** width of a text */
  measure(str: string, size: number, font?: 'display' | 'text' | 'old'): number
}
