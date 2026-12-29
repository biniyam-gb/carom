// The drawing kit: ink, chalk and red crayon on a plain 2D canvas (see ART.md). Everything is painted once,
// at load, into atlas pages. Nothing here is meant to run while the game is being played.
//
// Units are whatever the canvas is scaled to. Widths, wobble and grain follow that scale, so a drawing
// looks the same whether it is baked at 1 or at 3 pixels a unit. Angles are radians, colours 0xRRGGBB,
// point lists are flat: x0, y0, x1, y1...
//
//   inkLine(c, [0, 0, 40, -10, 90, 5], 6, { dry: 0.6 })       a brush stroke that runs dry at its end
//   const body = curve([...], true)                            a smooth closed outline from a few points
//   crayonFill(c, body, C.enemy); hatch(c, body, 0.8, 4, 1); contour(c, body, 3)
//
// Pass the same rng(seed) to get the same drawing again, another seed for the next frame of a boil.

import { C } from '../palette.ts'
import type { Painter, Sprite } from './api.ts'

export type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
export type Rand = () => number

const TAU = Math.PI * 2

/** Seeded random numbers, 0..1. */
export function rng(seed: number): Rand {
  let s = (seed * 0x9e3779b1) >>> 0
  return () => {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const loose = rng(7) // for whoever does not bring their own

const names = new Map<number, string>()
/** 0xRRGGBB as a style for the canvas. */
export function css(color: number): string {
  let s = names.get(color)
  if (!s) names.set(color, s = '#' + color.toString(16).padStart(6, '0'))
  return s
}

/** A colour between two others. */
export function mix(a: number, b: number, t: number): number {
  const f = (sh: number): number => Math.round(((a >> sh) & 255) + (((b >> sh) & 255) - ((a >> sh) & 255)) * t) << sh
  return f(16) | f(8) | f(0)
}

export function makeCanvas(w: number, h: number): HTMLCanvasElement | OffscreenCanvas {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h)
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  return c
}

// Drawn on the processor: thousands of small strokes, read back once for the graphics card.
export function contextOf(c: HTMLCanvasElement | OffscreenCanvas): Ctx {
  return (c as HTMLCanvasElement).getContext('2d', { willReadFrequently: true })!
}

// --- points ------------------------------------------------------------------------------

/** A smooth line through the points, as a dense point list. Closed joins the end to the start. A point given twice is a corner. */
export function curve(pts: ArrayLike<number>, closed = false, step = 2): number[] {
  const n = pts.length / 2, out: number[] = []
  if (n < 3) { for (let i = 0; i < pts.length; i++) out.push(pts[i]!); return out }
  const at = (i: number): number => closed ? ((i % n) + n) % n : Math.max(0, Math.min(n - 1, i))
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const a = at(i - 1), b = at(i), d = at(i + 1), e = at(i + 2)
    const x0 = pts[a * 2]!, y0 = pts[a * 2 + 1]!, x1 = pts[b * 2]!, y1 = pts[b * 2 + 1]!, x2 = pts[d * 2]!, y2 = pts[d * 2 + 1]!, x3 = pts[e * 2]!, y3 = pts[e * 2 + 1]!
    const l1 = Math.hypot(x2 - x1, y2 - y1)
    if (l1 < 1e-6) continue
    // Tangents are weighted by the distance between points, which keeps uneven points from making loops.
    const l0 = Math.hypot(x1 - x0, y1 - y0), l2 = Math.hypot(x3 - x2, y3 - y2)
    const k0 = l0 < 1e-6 ? 0 : l1 / (l0 + l1), k1 = l2 < 1e-6 ? 0 : l1 / (l1 + l2)
    const mx0 = (x2 - x0) * k0, my0 = (y2 - y0) * k0, mx1 = (x3 - x1) * k1, my1 = (y3 - y1) * k1
    const m = Math.max(1, Math.ceil(l1 / step))
    for (let j = 0; j < m; j++) {
      const t = j / m, t2 = t * t, t3 = t2 * t
      const h1 = 2 * t3 - 3 * t2 + 1, h2 = t3 - 2 * t2 + t, h3 = -2 * t3 + 3 * t2, h4 = t3 - t2
      out.push(h1 * x1 + h2 * mx0 + h3 * x2 + h4 * mx1, h1 * y1 + h2 * my0 + h3 * y2 + h4 * my1)
    }
  }
  if (!closed) out.push(pts[n * 2 - 2]!, pts[n * 2 - 1]!)
  return out
}

/** Points along part of an ellipse, clockwise from `from` to `to`. */
export function arcPts(x: number, y: number, rx: number, ry = rx, from = 0, to = TAU, turn = 0, step = 3): number[] {
  const n = Math.max(3, Math.ceil((Math.abs(to - from) * Math.max(rx, ry)) / step)), out: number[] = [], c = Math.cos(turn), s = Math.sin(turn)
  for (let i = 0; i <= n; i++) {
    const t = from + ((to - from) * i) / n, px = Math.cos(t) * rx, py = Math.sin(t) * ry
    out.push(x + px * c - py * s, y + px * s + py * c)
  }
  return out
}

/** A circle as a hand draws it: closed point list, a little lopsided. rough is the unevenness as a share of r. */
export function blobPts(x: number, y: number, rx: number, ry = rx, rough = 0.03, rand: Rand = loose, turn = 0): number[] {
  const n = Math.max(14, Math.ceil((TAU * Math.max(rx, ry)) / 3)), out: number[] = [], c = Math.cos(turn), s = Math.sin(turn)
  const p1 = rand() * TAU, p2 = rand() * TAU, p3 = rand() * TAU
  for (let i = 0; i < n; i++) {
    const t = (i / n) * TAU, k = 1 + rough * (0.6 * Math.sin(2 * t + p1) + 0.45 * Math.sin(3 * t + p2) + 0.3 * Math.sin(5 * t + p3))
    const px = Math.cos(t) * rx * k, py = Math.sin(t) * ry * k
    out.push(x + px * c - py * s, y + px * s + py * c)
  }
  return out
}

/** Puts a point list on the canvas as the current path. */
export function pathOf(c: Ctx, pts: ArrayLike<number>, closed = true): void {
  c.beginPath()
  c.moveTo(pts[0]!, pts[1]!)
  for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i]!, pts[i + 1]!)
  if (closed) c.closePath()
}

/** One flat colour inside an outline. */
export function flat(c: Ctx, poly: ArrayLike<number>, color: number, a = 1): void {
  pathOf(c, poly)
  c.globalAlpha = a
  c.fillStyle = css(color)
  c.fill()
  c.globalAlpha = 1
}

/** Draws only inside an outline. */
export function inside(c: Ctx, poly: ArrayLike<number>, draw: () => void): void {
  c.save()
  pathOf(c, poly)
  c.clip()
  draw()
  c.restore()
}

/**
 * Draws only where a copy of the shape, moved by dx, dy, leaves it uncovered. Moved to the upper left
 * that is a band along its shaded side, moved to the lower right one along its lit side.
 */
export function onSide(c: Ctx, poly: ArrayLike<number>, dx: number, dy: number, draw: () => void): void {
  c.save()
  pathOf(c, poly)
  c.clip()
  c.beginPath()
  c.rect(-1e4, -1e4, 2e4, 2e4)
  c.moveTo(poly[0]! + dx, poly[1]! + dy)
  for (let i = 2; i < poly.length; i += 2) c.lineTo(poly[i]! + dx, poly[i + 1]! + dy)
  c.closePath()
  c.clip('evenodd')
  draw()
  c.restore()
}

// --- the spine of a stroke ---------------------------------------------------------------

const MOST = 6000
const X = new Float64Array(MOST), Y = new Float64Array(MOST), NX = new Float64Array(MOST), NY = new Float64Array(MOST), S = new Float64Array(MOST)
let N = 0, LENGTH = 0

/** Fills the arrays above with evenly fine points and their normals. */
function spine(pts: ArrayLike<number>, step: number, smooth: boolean): void {
  let rough = 0
  for (let i = 2; i < pts.length; i += 2) rough += Math.hypot(pts[i]! - pts[i - 2]!, pts[i + 1]! - pts[i - 1]!)
  step = Math.max(step, (rough * 1.3) / Math.max(200, MOST - pts.length))
  const src: ArrayLike<number> = smooth && pts.length > 4 ? curve(pts, false, step) : pts
  N = 0
  const put = (x: number, y: number): void => { if (N < MOST && (N === 0 || Math.abs(x - X[N - 1]!) + Math.abs(y - Y[N - 1]!) > 1e-4)) { X[N] = x; Y[N++] = y } }
  put(src[0]!, src[1]!)
  for (let i = 2; i < src.length; i += 2) {
    const x0 = src[i - 2]!, y0 = src[i - 1]!, x1 = src[i]!, y1 = src[i + 1]!, m = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0) / step))
    for (let j = 1; j <= m; j++) put(x0 + ((x1 - x0) * j) / m, y0 + ((y1 - y0) * j) / m)
  }
  normals()
}

function normals(): void {
  LENGTH = 0
  for (let i = 0; i < N; i++) {
    const a = i > 0 ? i - 1 : 0, b = i < N - 1 ? i + 1 : N - 1, dx = X[b]! - X[a]!, dy = Y[b]! - Y[a]!, l = Math.hypot(dx, dy) || 1
    NX[i] = dy / l; NY[i] = -dx / l // to the left of the way it goes, on a screen where y points down
    if (i > 0) LENGTH += Math.hypot(X[i]! - X[i - 1]!, Y[i]! - Y[i - 1]!)
    S[i] = LENGTH
  }
}

/** Stretches both ends by d along their direction. */
function overshoot(d: number): void {
  if (d === 0 || N < 2) return
  const l0 = Math.hypot(X[1]! - X[0]!, Y[1]! - Y[0]!) || 1, l1 = Math.hypot(X[N - 1]! - X[N - 2]!, Y[N - 1]! - Y[N - 2]!) || 1
  X[0] = X[0]! - ((X[1]! - X[0]!) / l0) * d; Y[0] = Y[0]! - ((Y[1]! - Y[0]!) / l0) * d
  X[N - 1] = X[N - 1]! + ((X[N - 1]! - X[N - 2]!) / l1) * d; Y[N - 1] = Y[N - 1]! + ((Y[N - 1]! - Y[N - 2]!) / l1) * d
  normals()
}

/** The hand is never quite steady: a slow sway across the way of the stroke. */
function sway(amount: number, r: Rand): void {
  if (amount <= 0) return
  const f1 = TAU / (26 + r() * 30), f2 = TAU / (9 + r() * 9), p1 = r() * TAU, p2 = r() * TAU
  for (let i = 0; i < N; i++) {
    const s = S[i]!, hold = Math.min(1, s / 6, (LENGTH - s) / 6), d = amount * hold * (0.75 * Math.sin(s * f1 + p1) + 0.35 * Math.sin(s * f2 + p2))
    X[i] = X[i]! + NX[i]! * d; Y[i] = Y[i]! + NY[i]! * d
  }
  normals()
}

// --- strokes -----------------------------------------------------------------------------

export interface LineOpts {
  color?: number
  a?: number // opacity
  /** Share of the length over which the ends thin out, 0 (blunt) to 1. A pair sets start and end. */
  taper?: number | [number, number]
  /** Ink only. 0..1, how much of the end breaks up into single bristles. */
  dry?: number
  /** How unsteady the line is, in widths. */
  wobble?: number
  /** How far the ends run past where they should stop, in units. */
  over?: number
  /** Heavier on the side away from the light, 0..1. For outlines; see contour(). */
  shade?: number
  /** Swelling and thinning along the way, 0..1. */
  swell?: number
  /** Chalk and crayon: how hard it is pressed, 0 (a breath of powder) to 1 (the grain nearly closes). */
  press?: number
  /** Chalk and crayon: size of the grain, 1 is normal. */
  grain?: number
  /** false: straight from point to point. */
  smooth?: boolean
  rand?: Rand
}

const WL = new Float64Array(MOST), WR = new Float64Array(MOST) // half widths to the left and right

const ramp = (t: number): number => { const k = t < 0 ? 0 : t > 1 ? 1 : t; return Math.sin((k * Math.PI) / 2) }

/** Works out how wide the stroke is at each point. rough is the unevenness of its edges. */
function press(width: number, o: LineOpts, r: Rand, rough: number, least: number): void {
  const t = o.taper ?? 0.35, t0 = typeof t === 'number' ? t : t[0], t1 = typeof t === 'number' ? t : t[1], swell = o.swell ?? 0.22
  const f = TAU / Math.max(24, LENGTH * (0.5 + r() * 0.5)), p = r() * TAU, h = width / 2
  const g1 = TAU / (2.6 * width + 5 + r() * 4), g2 = TAU / (1.7 * width + 4 + r() * 4), q1 = r() * TAU, q2 = r() * TAU
  const shade = o.shade ?? 0
  for (let i = 0; i < N; i++) {
    const s = S[i]!, u = LENGTH > 0 ? s / LENGTH : 0
    let k = 1 + swell * Math.sin(s * f + p)
    if (t0 > 0) k *= least + (1 - least) * ramp(u / (t0 * 0.9 + 0.001))
    if (t1 > 0) k *= least + (1 - least) * ramp((1 - u) / (t1 * 0.9 + 0.001))
    if (shade > 0) k *= 1 - shade * 0.62 + shade * 0.95 * Math.max(-0.35, -side * (NX[i]! * lightX + NY[i]! * lightY))
    WL[i] = Math.max(0, h * k * (1 + rough * (Math.sin(s * g1 + q1) + 0.6 * (r() - 0.5))))
    WR[i] = Math.max(0, h * k * (1 + rough * (Math.sin(s * g2 + q2) + 0.6 * (r() - 0.5))))
  }
}
let side = 1 // which side of a closed outline is outside
let lightX = -0.7071, lightY = -0.7071 // the light comes from the upper left

/** Adds the stroke's outline to the current path. scale narrows it, from and to are point numbers. */
function body(c: Ctx, scale: number, from = 0, to = N - 1): void {
  if (to - from < 1) return
  const cap0 = (WL[from]! + WR[from]!) * 0.42 * scale, cap1 = (WL[to]! + WR[to]!) * 0.42 * scale
  c.moveTo(X[from]! + NX[from]! * WL[from]! * scale, Y[from]! + NY[from]! * WL[from]! * scale)
  for (let i = from + 1; i <= to; i++) c.lineTo(X[i]! + NX[i]! * WL[i]! * scale, Y[i]! + NY[i]! * WL[i]! * scale)
  // The normal turned back by a quarter is the way the stroke goes.
  if (cap1 > 0.2) c.quadraticCurveTo(X[to]! - NY[to]! * cap1 * 2, Y[to]! + NX[to]! * cap1 * 2, X[to]! - NX[to]! * WR[to]! * scale, Y[to]! - NY[to]! * WR[to]! * scale)
  for (let i = to; i >= from; i--) c.lineTo(X[i]! - NX[i]! * WR[i]! * scale, Y[i]! - NY[i]! * WR[i]! * scale)
  if (cap0 > 0.2) c.quadraticCurveTo(X[from]! + NY[from]! * cap0 * 2, Y[from]! - NX[from]! * cap0 * 2, X[from]! + NX[from]! * WL[from]! * scale, Y[from]! + NY[from]! * WL[from]! * scale)
  c.closePath()
}

/** Bristles that carry on where the wet part of a brush stroke ends. */
function bristles(c: Ctx, width: number, start: number, r: Rand): void {
  const n = Math.max(3, Math.min(13, Math.round(width / 1.5)))
  for (let b = 0; b < n; b++) {
    const off = ((b + 0.5) / n) * 2 - 1 + (r() - 0.5) * 0.12
    let u = start - 0.12 - r() * 0.2
    const last = start + (1 - start) * (0.25 + 0.75 * r()) * (1 - 0.35 * off * off)
    // A hair may lift off the paper and touch it again.
    while (u < last) {
      const end = Math.min(last, u + (1 - start) * (0.3 + r() * 0.9) + 0.1)
      const i0 = Math.max(0, Math.floor(u * (N - 1))), i1 = Math.min(N - 1, Math.ceil(end * (N - 1)))
      if (i1 - i0 >= 2) {
        const w = (width / n) * (0.32 + r() * 0.5)
        for (let pass = 0; pass < 2; pass++) {
          for (let j = 0; j <= i1 - i0; j++) {
            const i = pass === 0 ? i0 + j : i1 - j, k = (i - i0) / (i1 - i0), hw = w * Math.sin(Math.PI * Math.min(1, 0.12 + k * 0.88)) ** 0.6 * (pass === 0 ? 1 : -1)
            const d = off * (WL[i]! + WR[i]!) * 0.5 + (Number.isFinite(hw) ? hw * 0.5 : 0)
            if (pass === 0 && j === 0) c.moveTo(X[i]! + NX[i]! * d, Y[i]! + NY[i]! * d)
            else c.lineTo(X[i]! + NX[i]! * d, Y[i]! + NY[i]! * d)
          }
        }
        c.closePath()
      }
      u = end + 0.02 + r() * 0.08
    }
  }
}

/** A stroke of a wet brush or a pen: swelling, tapered, and dry at its end if asked. */
export function inkLine(c: Ctx, pts: ArrayLike<number>, width: number, o: LineOpts = {}): void {
  const r = o.rand ?? loose
  if (pts.length < 4) return
  spine(pts, Math.max(0.7, Math.min(6, width * 0.45 + 0.6)), o.smooth !== false)
  overshoot(o.over ?? 0)
  sway((o.wobble ?? 0.1) * Math.min(width, 8) + (o.wobble === 0 ? 0 : 0.12), r)
  press(width, o, r, Math.min(0.07, 0.25 / Math.max(1, width)) + 0.02, 0.04)
  strokeInk(c, width, o, r)
}

function strokeInk(c: Ctx, width: number, o: LineOpts, r: Rand): void {
  if (N < 2) return
  c.fillStyle = css(o.color ?? C.ink)
  c.globalAlpha = o.a ?? 1
  c.beginPath()
  const dry = o.dry ?? 0
  if (dry > 0 && N > 6) {
    const start = 1 - dry * 0.78, last = Math.min(N - 1, Math.max(2, Math.floor((start + 0.06) * (N - 1)))), soft = Math.max(2, Math.floor(N * 0.12))
    bristles(c, width, start, r)
    // The wet part ends in a ragged tongue.
    for (let i = Math.max(0, last - soft); i <= last; i++) { const k = Math.sqrt(Math.max(0, (last - i) / soft)) * 0.85 + 0.1; WL[i] = WL[i]! * k; WR[i] = WR[i]! * k }
    body(c, 1, 0, last)
  } else body(c, 1)
  c.fill()
  c.globalAlpha = 1
}

// --- grain -------------------------------------------------------------------------------
// Chalk and crayon only touch the raised parts of the paper. One tile of paper tooth is worked out once;
// for each colour and pressure it becomes a pattern, and strokes are simply filled with that.

const TILE = 256, TOOTH = 0.36 // units per dot of the tile
let tooth: Uint8Array | null = null

/** Heights of the paper, evenly spread over 0..255, so that a threshold is exactly a coverage. */
function paperTooth(): Uint8Array {
  if (tooth) return tooth
  const r = rng(4711), n = TILE * TILE, a = new Float32Array(n), b = new Float32Array(n), m = TILE - 1
  for (let i = 0; i < n; i++) a[i] = r()
  const blur = (from: Float32Array, to: Float32Array): void => {
    for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
      const u = ((y - 1) & m) * TILE, v = y * TILE, w = ((y + 1) & m) * TILE, l = (x - 1) & m, q = (x + 1) & m
      to[v + x] = (from[u + l]! + from[u + q]! + from[w + l]! + from[w + q]!) * 0.0625 + (from[u + x]! + from[w + x]! + from[v + l]! + from[v + q]!) * 0.125 + from[v + x]! * 0.25
    }
  }
  const fine = a.slice()
  blur(a, b); blur(b, a); blur(a, b)
  let lo = 1, hi = 0
  for (let i = 0; i < n; i++) { const v = b[i]! + (fine[i]! - 0.5) * 0.045; a[i] = v; if (v < lo) lo = v; if (v > hi) hi = v }
  // Evening out through a histogram is much quicker than sorting.
  const bins = new Uint32Array(2049), k = 2048 / (hi - lo)
  for (let i = 0; i < n; i++) bins[Math.floor((a[i]! - lo) * k)]!++
  let sum = 0
  for (let i = 0; i < 2049; i++) { sum += bins[i]!; bins[i] = Math.round((sum / n) * 255) }
  tooth = new Uint8Array(n)
  for (let i = 0; i < n; i++) tooth[i] = bins[Math.floor((a[i]! - lo) * k)]!
  return tooth
}

const patterns = new Map<number, CanvasPattern>()
const grainAt = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }
let shiftX = 0, shiftY = 0

/** Lays the paper differently under the next drawings, so that two of them never share the same specks. */
export function shiftGrain(x: number, y: number): void { shiftX = x; shiftY = y }

/** A fill that covers this share of the paper with a colour. */
export function grainStyle(c: Ctx, color: number, cover: number, grain = 1): CanvasPattern {
  const level = Math.max(1, Math.min(19, Math.round(cover * 20))), key = color * 32 + level
  let p = patterns.get(key)
  if (!p) {
    const t = paperTooth(), tile = makeCanvas(TILE, TILE), g = contextOf(tile), img = g.createImageData(TILE, TILE), d = new Uint32Array(img.data.buffer)
    const rgb = ((color & 255) << 16) | (color & 0xff00) | (color >> 16), soft = new Uint8Array(256)
    for (let i = 0; i < 256; i++) soft[i] = Math.round(255 * Math.max(0, Math.min(1, (level / 20 - i / 255) / 0.16 + 0.5)))
    for (let i = 0; i < d.length; i++) d[i] = ((soft[t[i]!]! << 24) | rgb) >>> 0
    g.putImageData(img, 0, 0)
    p = c.createPattern(tile, 'repeat')!
    patterns.set(key, p)
  }
  grainAt.a = grainAt.d = TOOTH * grain
  grainAt.e = shiftX; grainAt.f = shiftY
  p.setTransform(grainAt)
  return p
}

function grainy(c: Ctx, pts: ArrayLike<number>, width: number, o: LineOpts, color: number, hard: number, rough: number, step = Math.max(0.8, Math.min(6, width * 0.35 + 0.6))): void {
  const r = o.rand ?? loose
  if (pts.length < 4) return
  spine(pts, step, o.smooth !== false)
  overshoot(o.over ?? 0)
  sway((o.wobble ?? 0.12) * Math.min(width, 8), r)
  press(width, o, r, rough, 0.18)
  strokeGrain(c, width, o, color, hard)
}

function strokeGrain(c: Ctx, width: number, o: LineOpts, color: number, hard: number): void {
  if (N < 2) return
  const k = o.press ?? hard, g = o.grain ?? 1
  c.globalAlpha = o.a ?? 1
  // Pressed hardest in the middle, only brushing the paper at the edges.
  c.fillStyle = grainStyle(c, color, 0.16 + 0.4 * k, g)
  c.beginPath(); body(c, width < 3 ? 1.3 : 1.12); c.fill()
  c.fillStyle = grainStyle(c, color, 0.34 + 0.54 * k, g)
  c.beginPath(); body(c, 0.84); c.fill()
  if (k > 0.45 && width > 1.6) {
    c.fillStyle = grainStyle(c, color, 0.45 + 0.5 * k, g)
    c.beginPath(); body(c, 0.5); c.fill()
  }
  c.globalAlpha = 1
}

/** A stroke of chalk: dry, dusty, skipping over the paper. */
export function chalkLine(c: Ctx, pts: ArrayLike<number>, width: number, o: LineOpts = {}): void {
  grainy(c, pts, width, o, o.color ?? C.chalk, 0.6, 0.13)
}

/** A stroke of wax crayon: denser than chalk, with blunter ends. */
export function crayonLine(c: Ctx, pts: ArrayLike<number>, width: number, o: LineOpts = {}): void {
  grainy(c, pts, width, o.taper === undefined ? { ...o, taper: 0.16 } : o, o.color ?? C.enemy, 0.8, 0.09)
}

/**
 * The outline of a closed shape as one confident stroke: it starts where the light is, gets heavy on
 * the far side, and its ends cross a little instead of meeting exactly.
 */
export function contour(c: Ctx, poly: ArrayLike<number>, width: number, o: LineOpts & { medium?: 'ink' | 'chalk' | 'crayon'; /** where the light comes from, if not from the upper left */ from?: number } = {}): void {
  const n = poly.length / 2, r = o.rand ?? loose
  if (n < 3) return
  let area = 0, best = Infinity, at = 0
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, x = poly[i * 2]!, y = poly[i * 2 + 1]!
    area += x * poly[j * 2 + 1]! - poly[j * 2]! * y
    const d = o.from === undefined ? x + y : -(x * Math.cos(o.from) + y * Math.sin(o.from))
    if (d < best) { best = d; at = i }
  }
  at = (at + Math.floor(r() * n * 0.06) + n) % n
  const pts: number[] = [], extra = Math.max(1, Math.round(n * (0.02 + r() * 0.03)))
  for (let i = -extra; i <= n + extra; i++) { const j = (((at + i) % n) + n) % n; pts.push(poly[j * 2]!, poly[j * 2 + 1]!) }
  side = area > 0 ? 1 : -1
  if (o.from !== undefined) { lightX = Math.cos(o.from); lightY = Math.sin(o.from) }
  const opts: LineOpts = { shade: 0.75, taper: 0.09, swell: 0.12, wobble: 0.07, smooth: false, ...o }
  if (o.medium === 'chalk') chalkLine(c, pts, width, opts)
  else if (o.medium === 'crayon') crayonLine(c, pts, width, opts)
  else inkLine(c, pts, width, opts)
  side = 1
  lightX = lightY = -0.7071
}

// --- areas -------------------------------------------------------------------------------

const cuts: number[] = []

export interface HatchOpts extends LineOpts {
  medium?: 'ink' | 'chalk' | 'crayon'
  /** How uneven the spacing, length and direction are, 0..1. */
  loose?: number
  /** Strokes bend by this share of their length, as they do on something round. */
  bend?: number
  /** Leaves out this share of the strokes. */
  gaps?: number
  /** 0..1: strokes get shorter from the start to the end of the row, so the tone thins out. */
  fade?: number
}

/** Rows of strokes that fill an outline, uneven like a hand's. The outline may be hollow or bent. */
export function hatch(c: Ctx, poly: ArrayLike<number>, angle: number, spacing: number, width: number, o: HatchOpts = {}): void {
  const r = o.rand ?? loose, n = poly.length, dx = Math.cos(angle), dy = Math.sin(angle), l = o.loose ?? 0.5
  let lo = Infinity, hi = -Infinity
  for (let i = 0; i < n; i += 2) { const d = poly[i + 1]! * dx - poly[i]! * dy; if (d < lo) lo = d; if (d > hi) hi = d }
  const ink = !o.medium || o.medium === 'ink', opts: LineOpts = { taper: [0.12, 0.6], swell: 0.1, wobble: 0.05, ...o }
  if (ink) { c.fillStyle = css(o.color ?? C.ink); c.globalAlpha = o.a ?? 1; c.beginPath() }
  for (let d = lo + spacing * (0.3 + r() * 0.4); d < hi; d += spacing * (1 + (r() - 0.5) * 0.7 * l)) {
    if (o.gaps && r() < o.gaps) continue
    const lean = (r() - 0.5) * 0.09 * l, ux = dx - dy * lean, uy = dy + dx * lean
    cuts.length = 0
    for (let i = 0; i < n; i += 2) {
      const ax = poly[i]!, ay = poly[i + 1]!, bx = poly[(i + 2) % n]!, by = poly[(i + 3) % n]!
      const da = ay * ux - ax * uy - d, db = by * ux - bx * uy - d
      if ((da < 0) === (db < 0)) continue
      const t = da / (da - db)
      cuts.push((ax + (bx - ax) * t) * ux + (ay + (by - ay) * t) * uy)
    }
    cuts.sort((p, q) => p - q)
    for (let i = 0; i + 1 < cuts.length; i += 2) {
      let a = cuts[i]!, b = cuts[i + 1]!
      const long = b - a
      if (long < width * 1.5) continue
      a += long * r() * 0.12 * l
      b -= long * (r() * 0.22 * l + (o.fade ? o.fade * ((d - lo) / (hi - lo)) * (0.7 + 0.3 * r()) : 0))
      if (b - a < width * 2) continue
      const mid = (a + b) / 2, bow = (o.bend ?? 0) * long + (r() - 0.5) * 0.03 * long * l
      const line = [a * ux - d * uy, a * uy + d * ux, mid * ux - (d + bow) * uy, mid * uy + (d + bow) * ux, b * ux - d * uy, b * uy + d * ux]
      const w = width * (1 + (r() - 0.5) * 0.5 * l)
      if (ink) {
        // All of them in one path: much quicker than a fill for each.
        spine(line, Math.max(1.2, Math.min(8, long / 7)), true)
        press(w, opts, r, 0.04, 0.05)
        body(c, 1)
      } else grainy(c, line, w, opts, o.color ?? (o.medium === 'chalk' ? C.chalk : C.enemy), o.medium === 'chalk' ? 0.6 : 0.8, 0.1, Math.max(1.4, Math.min(8, long / 8)))
    }
  }
  if (ink) { c.fill(); c.globalAlpha = 1 }
}

export interface FillOpts {
  a?: number
  angle?: number // of the strokes
  width?: number // of one stroke
  press?: number // 0..1
  /** Colour rubbed flat underneath, 0 (bare paper shows through) to 1 (nothing shows through). */
  ground?: number
  groundColor?: number
  bend?: number
  grain?: number
  rand?: Rand
}

/** An area rubbed in with the side of a crayon: a grainy tone with single strokes showing in it. */
export function crayonFill(c: Ctx, poly: ArrayLike<number>, color: number, o: FillOpts = {}): void {
  const r = o.rand ?? loose, k = o.press ?? 0.7
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (let i = 0; i < poly.length; i += 2) { x0 = Math.min(x0, poly[i]!); x1 = Math.max(x1, poly[i]!); y0 = Math.min(y0, poly[i + 1]!); y1 = Math.max(y1, poly[i + 1]!) }
  const size = Math.min(x1 - x0, y1 - y0), w = o.width ?? Math.max(2, Math.min(9, size / 6)), angle = o.angle ?? -0.9
  c.save()
  pathOf(c, poly)
  c.clip()
  if (o.ground) { c.globalAlpha = o.ground * (o.a ?? 1); c.fillStyle = css(o.groundColor ?? mix(color, 0x000000, 0.25)); c.fillRect(x0, y0, x1 - x0, y1 - y0) }
  c.globalAlpha = o.a ?? 1
  c.fillStyle = grainStyle(c, color, 0.22 + 0.42 * k, o.grain ?? 1)
  c.fillRect(x0 - 1, y0 - 1, x1 - x0 + 2, y1 - y0 + 2)
  hatch(c, poly, angle, w * 0.92, w, { medium: 'crayon', color, a: o.a ?? 1, press: 0.25 + 0.65 * k, loose: 0.8, bend: o.bend ?? 0.02, taper: 0.1, rand: r, grain: o.grain ?? 1 })
  c.restore()
  c.globalAlpha = 1
}

// --- splashes and dust -------------------------------------------------------------------

export interface SplatOpts {
  color?: number; a?: number
  /** Main direction of the splash and how much it follows it, 0 (all round) to 1. */
  angle?: number; aim?: number
  drops?: number // how many, 1 is normal
  tails?: number // how many arms, 1 is normal
  rand?: Rand
}

/** A wet blot: a lobed middle, arms that end in drops, and loose drops further out. r is the radius of the middle. */
export function splatter(c: Ctx, x: number, y: number, r: number, o: SplatOpts = {}): void {
  const q = o.rand ?? loose, aim = o.aim ?? 0, dir = o.angle ?? 0
  const way = (): number => { const t = (q() - 0.5) * TAU; return dir + t * (1 - aim * 0.85) }
  c.fillStyle = css(o.color ?? C.ink)
  c.globalAlpha = o.a ?? 1
  c.beginPath()
  // The middle.
  const n = 40, p1 = q() * TAU, p2 = q() * TAU, p3 = q() * TAU
  const blot: number[] = []
  for (let i = 0; i < n; i++) {
    const t = (i / n) * TAU, k = 0.8 + 0.1 * Math.sin(3 * t + p1) + 0.08 * Math.sin(5 * t + p2) + 0.06 * Math.sin(9 * t + p3) + 0.05 * q()
    const far = 1 + aim * 0.5 * Math.max(0, Math.cos(t - dir))
    blot.push(x + Math.cos(t) * r * k * far, y + Math.sin(t) * r * k * far)
  }
  const smooth = curve(blot, true, Math.max(0.6, r / 10))
  c.moveTo(smooth[0]!, smooth[1]!)
  for (let i = 2; i < smooth.length; i += 2) c.lineTo(smooth[i]!, smooth[i + 1]!)
  c.closePath()
  // Arms: wide where they leave the blot, a thin neck, a drop at the end.
  const arms = Math.round((5 + q() * 4) * (o.tails ?? 1))
  for (let i = 0; i < arms; i++) {
    const t = way(), ux = Math.cos(t), uy = Math.sin(t), long = r * (0.45 + q() * q() * 1.5) * (1 + aim * Math.max(0, Math.cos(t - dir))), w = r * (0.1 + q() * 0.13), d = r * (0.05 + q() * 0.1)
    const x0 = x + ux * r * 0.7, y0 = y + uy * r * 0.7, x1 = x + ux * (r * 0.8 + long), y1 = y + uy * (r * 0.8 + long), nx = -uy, ny = ux
    c.moveTo(x0 - nx * w * 2, y0 - ny * w * 2)
    c.quadraticCurveTo(x0 + ux * long * 0.35 - nx * w * 0.4, y0 + uy * long * 0.35 - ny * w * 0.4, x1 - nx * d * 0.5, y1 - ny * d * 0.5)
    c.lineTo(x1 + nx * d * 0.5, y1 + ny * d * 0.5)
    c.quadraticCurveTo(x0 + ux * long * 0.35 + nx * w * 0.4, y0 + uy * long * 0.35 + ny * w * 0.4, x0 + nx * w * 2, y0 + ny * w * 2)
    c.closePath()
    drop(c, x1, y1, d, t, 1.25)
  }
  // Loose drops, smaller the further they flew.
  const loosed = Math.round((9 + q() * 8) * (o.drops ?? 1))
  for (let i = 0; i < loosed; i++) {
    const t = way(), k = 1.15 + q() * q() * 2.1, s = r * (0.028 + 0.11 * q() * q()) * (1.6 - k * 0.3)
    if (s > 0.15) drop(c, x + Math.cos(t) * r * k, y + Math.sin(t) * r * k, s, t, 1 + q() * 1.3)
  }
  c.fill('nonzero')
  c.globalAlpha = 1
}

function drop(c: Ctx, x: number, y: number, r: number, angle: number, long: number): void {
  c.moveTo(x + Math.cos(angle) * r * long, y + Math.sin(angle) * r * long)
  c.ellipse(x, y, r * long, r, angle, 0, TAU)
}

export interface DustOpts { color?: number; a?: number; angle?: number; aim?: number; press?: number; grain?: number; rand?: Rand }

/** Chalk dust: dense in the middle, single grains at the edge. r is about where it ends. */
export function powder(c: Ctx, x: number, y: number, r: number, o: DustOpts = {}): void {
  const q = o.rand ?? loose, color = o.color ?? C.chalk, k = o.press ?? 0.5, aim = o.aim ?? 0, dir = o.angle ?? 0
  c.globalAlpha = o.a ?? 1
  // Uneven puffs over each other, each covering less of the paper than the one inside it.
  for (let i = 0; i < 5; i++) {
    const s = 1 - i * 0.17, px = x + Math.cos(dir) * r * aim * 0.35 * (4 - i) * 0.3, py = y + Math.sin(dir) * r * aim * 0.35 * (4 - i) * 0.3
    c.fillStyle = grainStyle(c, color, (0.07 + i * 0.12) * (0.5 + k), o.grain ?? 1)
    pathOf(c, blobPts(px, py, r * 0.86 * s * (1 + aim * 0.5), r * 0.86 * s, 0.16, q, dir))
    c.fill()
  }
  c.fillStyle = css(color)
  c.beginPath()
  const n = Math.round(24 + r * 2.4)
  for (let i = 0; i < n; i++) {
    const t = aim > 0 ? dir + (q() - 0.5) * TAU * (1 - aim * 0.8) : q() * TAU, d = r * (0.35 + 0.85 * Math.sqrt(q())), s = 0.25 + q() * q() * 0.9
    const px = x + Math.cos(t) * d, py = y + Math.sin(t) * d
    c.moveTo(px + s, py)
    c.lineTo(px + s * 0.2, py + s); c.lineTo(px - s * 0.8, py + s * 0.3); c.lineTo(px - s * 0.1, py - s * 0.9)
  }
  c.fill()
  c.globalAlpha = 1
}

// --- paper -------------------------------------------------------------------------------

/**
 * A sheet of paper that repeats on all sides: fibres, tooth and faint clouds in neutral grey, to multiply
 * over any colour. It is about 0.93 bright on average, so it barely darkens. size should be a power of two.
 */
export function paperGrain(size: number, seed: number): HTMLCanvasElement | OffscreenCanvas {
  const r = rng(seed), n = size * size, v = new Float32Array(n), m = size - 1
  // Clouds: soft noise at a few sizes, wrapped at the edges.
  for (const [cells, amount] of [[4, 0.018], [9, 0.014], [32, 0.012]] as const) {
    const g = new Float32Array(cells * cells)
    for (let i = 0; i < g.length; i++) g[i] = r() - 0.5
    const fx = new Float32Array(size), ix = new Uint16Array(size)
    for (let x = 0; x < size; x++) { const p = (x / size) * cells, i = Math.floor(p), t = p - i; ix[x] = i; fx[x] = t * t * (3 - 2 * t) }
    for (let y = 0; y < size; y++) {
      const y0 = ix[y]! * cells, y1 = ((ix[y]! + 1) % cells) * cells, ty = fx[y]!
      for (let x = 0; x < size; x++) {
        const a = ix[x]!, b = (a + 1) % cells, tx = fx[x]!
        v[y * size + x]! += amount * 2 * ((g[y0 + a]! * (1 - tx) + g[y0 + b]! * tx) * (1 - ty) + (g[y1 + a]! * (1 - tx) + g[y1 + b]! * tx) * ty)
      }
    }
  }
  // The tooth: the same bumps the chalk skips over, plus fine specks.
  const t = paperTooth()
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const a = t[(y & (TILE - 1)) * TILE + (x & (TILE - 1))]! / 255 - 0.5
    v[y * size + x]! += a * 0.05 + (r() - 0.5) * 0.022
  }
  // Fibres: short bent hairs, a few darker and a few lighter than the sheet.
  const hairs = Math.round(n / 1500)
  for (let i = 0; i < hairs; i++) {
    let x = r() * size, y = r() * size, a = r() * TAU
    const long = 10 + r() * 34, bend = (r() - 0.5) * 0.12, dark = (r() < 0.6 ? -1 : 0.8) * (0.018 + r() * 0.04)
    for (let s = 0; s < long; s++) {
      x += Math.cos(a); y += Math.sin(a); a += bend + (r() - 0.5) * 0.1
      const k = dark * Math.sin((Math.PI * s) / long), px = Math.floor(x), py = Math.floor(y), fx = x - px
      v[(py & m) * size + (px & m)]! += k * (1 - fx)
      v[(py & m) * size + ((px + 1) & m)]! += k * fx
    }
  }
  const out = makeCanvas(size, size), c = contextOf(out), img = c.createImageData(size, size), d = new Uint32Array(img.data.buffer)
  for (let i = 0; i < n; i++) { const g = Math.max(0, Math.min(255, Math.round((0.93 + v[i]!) * 255))); d[i] = (0xff000000 | (g << 16) | (g << 8) | g) >>> 0 }
  c.putImageData(img, 0, 0)
  return out
}

// --- atlas -------------------------------------------------------------------------------

interface Page { canvas: HTMLCanvasElement | OffscreenCanvas; c: Ctx; shelves: { y: number; h: number; x: number }[]; end: number }

const GAP = 3 // empty pixels round every sprite, so that neighbours never bleed into each other

/** Packs drawings into pages for the graphics card. Add the tall ones first and it wastes little. */
export class Atlas {
  readonly size: number
  readonly pages: Page[] = []
  readonly sprites: Sprite[] = []
  private readonly homes: number[] = []
  private readonly rand = rng(99)

  constructor(size = 2048) { this.size = size }

  /**
   * One drawing, w by h units at `scale` pixels a unit. `draw` gets a canvas whose 0, 0 is the anchor:
   * ax, ay (0..1 of the size, the middle if left out). Whatever sticks out of the box is cut off.
   */
  add(w: number, h: number, scale: number, draw: (c: Ctx) => void, ax = 0.5, ay = 0.5): Sprite {
    const most = this.size - GAP * 2, pw = Math.min(most, Math.ceil(w * scale)), ph = Math.min(most, Math.ceil(h * scale))
    let home = -1, x = 0, y = 0
    for (let i = 0; i < this.pages.length && home < 0; i++) {
      const pg = this.pages[i]!, room = pg.end + ph + GAP <= this.size
      let best: Page['shelves'][number] | null = null
      for (const s of pg.shelves) if (ph <= s.h && s.x + pw + GAP <= this.size && (!best || s.h < best.h)) best = s
      // A shelf much too tall for it is left to others while there is room for a new one.
      if (best && (ph > best.h * 0.7 || !room)) { home = i; x = best.x; y = best.y; best.x += pw + GAP }
      else if (room) { home = i; x = GAP; y = pg.end; pg.shelves.push({ y, h: ph, x: GAP * 2 + pw }); pg.end += ph + GAP }
    }
    if (home < 0) {
      const canvas = makeCanvas(this.size, this.size)
      this.pages.push({ canvas, c: contextOf(canvas), shelves: [{ y: GAP, h: ph, x: GAP * 2 + pw }], end: GAP * 2 + ph })
      home = this.pages.length - 1; x = y = GAP
    }
    const c = this.pages[home]!.c
    c.save()
    c.beginPath(); c.rect(x, y, pw, ph); c.clip()
    c.translate(x + ax * pw, y + ay * ph)
    c.scale(scale, scale)
    shiftGrain(this.rand() * 90, this.rand() * 90)
    draw(c)
    c.restore()
    const s: Sprite = { page: home, u: x, v: y, uw: pw, vh: ph, w: pw / scale, h: ph / scale, ax, ay }
    this.sprites.push(s)
    this.homes.push(home)
    return s
  }

  /** Hands the pages over. From now on the sprites can be drawn. */
  finish(p: Painter): void {
    const ids = this.pages.map((pg) => p.addPage(pg.canvas))
    for (let i = 0; i < this.sprites.length; i++) this.sprites[i]!.page = ids[this.homes[i]!]!
  }
}
