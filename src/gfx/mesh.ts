// Collects shapes that never change into one list of triangles for the graphics card.

import type { Sprite } from './api.ts'

const STRIDE = 5 // x, y, out x, out y, colour

/** sheet: made of drawings from the pages instead of plain colour. */
export interface MeshData { verts: ArrayBuffer; index: Uint32Array; sheet?: boolean }

const pack = (c: number, a: number): number =>
  ((Math.round(Math.max(0, Math.min(1, a)) * 255) << 24) | ((c & 255) << 16) | (c & 0xff00) | (c >> 16)) >>> 0

/** The colour at a point: one colour, or a function for gradients. */
export type Paint = number | ((x: number, y: number) => number)

export class MeshBuilder {
  private f: number[] = [] // x, y, ox, oy
  private c: number[] = []
  private ix: number[] = []

  /** A convex shape. Its edges are not smoothed: they lie under an inked contour or outside the view. */
  flat(pts: ArrayLike<number>, paint: Paint): void {
    const n = pts.length / 2, first = this.c.length
    for (let i = 0; i < n; i++) { const x = pts[i * 2]!, y = pts[i * 2 + 1]!; this.f.push(x, y, 0, 0); this.c.push(pack(typeof paint === 'number' ? paint : paint(x, y), 1)) }
    for (let i = 2; i < n; i++) this.ix.push(first, first + i - 1, first + i)
  }

  data(): MeshData {
    const n = this.c.length, verts = new ArrayBuffer(n * STRIDE * 4), f = new Float32Array(verts), u = new Uint32Array(verts)
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 4; k++) f[i * STRIDE + k] = this.f[i * 4 + k]!
      u[i * STRIDE + 4] = this.c[i]!
    }
    return { verts, index: new Uint32Array(this.ix) }
  }
}

/** Lays out drawings from the pages, each turned, stretched and tinted, as one mesh. */
export class SheetBuilder {
  private v: number[] = [] // x, y, u, v, colour, page, sway
  private ix: number[] = []

  /** Like Painter.sprite. sway: how far the wind moves the end that is away from the anchor. */
  put(s: Sprite, x: number, y: number, sx = 1, sy = sx, angle = 0, a = 1, tint = 0xffffff, sway = 0): void {
    const c = Math.cos(angle), q = Math.sin(angle), n = this.v.length / 7, k = pack(tint, a)
    for (let i = 0; i < 4; i++) {
      const u = i === 1 || i === 2 ? 1 : 0, v = i > 1 ? 1 : 0, dx = (u - s.ax) * s.w * sx, dy = (v - s.ay) * s.h * sy
      this.v.push(x + c * dx - q * dy, y + q * dx + c * dy, s.u + u * s.uw, s.v + v * s.vh, k, s.page, v ? 0 : sway)
    }
    this.ix.push(n, n + 1, n + 2, n, n + 2, n + 3)
  }

  data(): MeshData {
    const n = this.v.length / 7, verts = new ArrayBuffer(n * 28), f = new Float32Array(verts), u = new Uint32Array(verts)
    for (let i = 0; i < n * 7; i++) { if (i % 7 === 4) u[i] = this.v[i]!; else f[i] = this.v[i]! }
    return { verts, index: new Uint32Array(this.ix), sheet: true }
  }
}

export const mix = (a: number, b: number, t: number): number => {
  const k = Math.max(0, Math.min(1, t))
  const r = (a >> 16) + (((b >> 16) - (a >> 16)) * k), g = ((a >> 8) & 255) + ((((b >> 8) & 255) - ((a >> 8) & 255)) * k), l = (a & 255) + (((b & 255) - (a & 255)) * k)
  return (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(l)
}
