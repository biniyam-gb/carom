// The letters. Each one is drawn once on a small 2D canvas, turned into a distance field and kept in
// one texture, so text and its outlines stay sharp at any size. Plain letters are made before the
// game starts; anything rarer (an arrow in a key name) is added the first time it is used.

import '@fontsource/caveat-brush/index.css'
import '@fontsource/kalam/700.css'
import '@fontsource/cormorant-garamond/600.css'

export type FontName = 'display' | 'text' | 'old'

export const ATLAS_W = 2048, ATLAS_H = 1024

interface Face { css: string; em: number; pad: number; mid: number; glyphs: Map<number, Glyph>; kern: Map<number, number> }

export interface Glyph {
  adv: number // everything here is in ems
  x: number; y: number; w: number; h: number // rectangle from the pen position, y from the middle of the capitals
  u: number; v: number; uw: number; vh: number // where it is in the texture, 0..1
}

const PLAIN = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join('') + '×–—•…’“”·°←↑→↓'
const INF = 1e20

export class Glyphs {
  /** One byte a pixel: 128 is the edge of a letter, higher is inside. */
  readonly pixels = new Uint8Array(ATLAS_W * ATLAS_H)
  /** The part changed since the last upload, or y1 = 0 for none. */
  dirty = { y0: 0, y1: ATLAS_H }
  readonly faces: Record<FontName, Face> = {
    display: { css: '400 80px "Caveat Brush", "Kalam", sans-serif', em: 80, pad: 14, mid: 0, glyphs: new Map(), kern: new Map() },
    text: { css: '700 46px "Kalam", "Caveat Brush", sans-serif', em: 46, pad: 10, mid: 0, glyphs: new Map(), kern: new Map() },
    old: { css: '600 58px "Cormorant Garamond", Georgia, serif', em: 58, pad: 9, mid: 0, glyphs: new Map(), kern: new Map() },
  }
  private readonly ctx: CanvasRenderingContext2D
  private atX = 1; private atY = 1; private rowH = 0
  private readonly size = 160
  // Working space for the distance transform, kept so a late letter costs no garbage.
  private readonly out = new Float64Array(160 * 160)
  private readonly inn = new Float64Array(160 * 160)
  private readonly f = new Float64Array(160)
  private readonly z = new Float64Array(161)
  private readonly v = new Uint16Array(160)

  constructor() {
    const c = document.createElement('canvas')
    c.width = c.height = this.size
    this.ctx = c.getContext('2d', { willReadFrequently: true })!
  }

  async load(): Promise<void> {
    // A missing font must not stop the game: the browser's own font takes over.
    await Promise.all(Object.values(this.faces).map((f) => document.fonts.load(f.css, PLAIN).catch(() => null)))
    // Anything drawn before now used the wrong font.
    this.atX = this.atY = 1; this.rowH = 0
    this.pixels.fill(0)
    this.dirty.y0 = 0; this.dirty.y1 = ATLAS_H
    for (const f of Object.values(this.faces)) {
      this.ctx.font = f.css
      f.glyphs.clear(); f.kern.clear()
      f.mid = this.ctx.measureText('H').actualBoundingBoxAscent / 2
      for (const ch of PLAIN) this.add(f, ch.codePointAt(0)!)
    }
  }

  /** How many units of size 1 one step of the stored distance (0..1) is worth. */
  range(font: FontName): number { const f = this.faces[font]; return (2 * f.pad) / f.em }

  get(font: FontName, code: number): Glyph {
    const f = this.faces[font]
    return f.glyphs.get(code) ?? this.add(f, code)
  }

  /** Extra space between two letters, in ems. */
  kern(font: FontName, a: number, b: number): number {
    const f = this.faces[font], key = a * 65536 + b
    let k = f.kern.get(key)
    if (k === undefined) {
      this.ctx.font = f.css
      const p = String.fromCodePoint(a), q = String.fromCodePoint(b)
      k = (this.ctx.measureText(p + q).width - this.ctx.measureText(p).width - this.ctx.measureText(q).width) / f.em
      f.kern.set(key, k)
    }
    return k
  }

  private add(f: Face, code: number): Glyph {
    const { ctx, size } = this, ch = String.fromCodePoint(code)
    ctx.font = f.css
    ctx.textBaseline = 'alphabetic'
    const m = ctx.measureText(ch)
    const left = Math.ceil(m.actualBoundingBoxLeft), up = Math.ceil(m.actualBoundingBoxAscent)
    const w = Math.min(size, left + Math.ceil(m.actualBoundingBoxRight) + 2 * f.pad), h = Math.min(size, up + Math.ceil(m.actualBoundingBoxDescent) + 2 * f.pad)
    const g: Glyph = { adv: m.width / f.em, x: 0, y: 0, w: 0, h: 0, u: 0, v: 0, uw: 0, vh: 0 }
    f.glyphs.set(code, g)
    if (ch.trim() === '' || w <= 2 * f.pad || h <= 2 * f.pad) return g
    if (this.atX + w + 1 > ATLAS_W) { this.atX = 1; this.atY += this.rowH + 1; this.rowH = 0 }
    if (this.atY + h + 1 > ATLAS_H) return g // full: a blank is better than a wrong letter
    ctx.clearRect(0, 0, size, size)
    ctx.fillStyle = '#fff'
    ctx.fillText(ch, f.pad + left, f.pad + up)
    this.field(ctx.getImageData(0, 0, w, h).data, w, h, f.pad)
    g.x = -(left + f.pad) / f.em; g.y = (f.mid - up - f.pad) / f.em
    g.w = w / f.em; g.h = h / f.em
    g.u = this.atX / ATLAS_W; g.v = this.atY / ATLAS_H; g.uw = w / ATLAS_W; g.vh = h / ATLAS_H
    this.dirty.y0 = Math.min(this.dirty.y0, this.atY); this.dirty.y1 = Math.max(this.dirty.y1, this.atY + h)
    this.atX += w + 1; this.rowH = Math.max(this.rowH, h)
    return g
  }

  /** Distance to the edge for every pixel, by the exact transform of Felzenszwalb and Huttenlocher. */
  private field(rgba: Uint8ClampedArray, w: number, h: number, pad: number): void {
    const { out, inn, pixels, atX, atY } = this, n = w * h
    for (let i = 0; i < n; i++) {
      const a = rgba[i * 4 + 3]! / 255
      out[i] = a === 1 ? 0 : a === 0 ? INF : Math.max(0, 0.5 - a) ** 2
      inn[i] = a === 1 ? INF : a === 0 ? 0 : Math.max(0, a - 0.5) ** 2
    }
    this.transform(out, w, h); this.transform(inn, w, h)
    for (let y = 0, i = 0; y < h; y++) {
      for (let x = 0; x < w; x++, i++) {
        const d = Math.sqrt(out[i]!) - Math.sqrt(inn[i]!)
        pixels[(atY + y) * ATLAS_W + atX + x] = Math.max(0, Math.min(255, Math.round(255 * (0.5 - d / (2 * pad)))))
      }
    }
  }

  private transform(g: Float64Array, w: number, h: number): void {
    for (let x = 0; x < w; x++) this.pass(g, x, w, h)
    for (let y = 0; y < h; y++) this.pass(g, y * w, 1, w)
  }

  private pass(g: Float64Array, at: number, step: number, n: number): void {
    const { f, z, v } = this
    let k = 0
    v[0] = 0; z[0] = -INF; z[1] = INF
    for (let q = 0; q < n; q++) f[q] = g[at + q * step]!
    for (let q = 1; q < n; q++) {
      let s: number
      do {
        const r = v[k]!
        s = (f[q]! - f[r]! + q * q - r * r) / (q - r) / 2
      } while (s <= z[k]! && --k > -1)
      k++
      v[k] = q; z[k] = s; z[k + 1] = INF
    }
    for (let q = 0, i = 0; q < n; q++) {
      while (z[i + 1]! < q) i++
      const r = v[i]!
      g[at + q * step] = f[r]! + (q - r) * (q - r)
    }
  }
}
