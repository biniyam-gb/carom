// Puts a figure together from its parts. A part is a drawing in the atlas with its joint as the anchor;
// the rig keeps track of where each joint is, so a head can sit on a body and eyes on a head.

import { rng, type Ctx, type Rand, Atlas } from '../brush.ts'
import type { Painter, Sprite } from '../api.ts'
import type { Squish } from '../look.ts'

/** The same drawing done two or three times, for the boil. */
export type Take = readonly Sprite[]

/** Draws a part `n` times, each with another hand. */
export function takes(at: Atlas, n: number, seed: number, w: number, h: number, scale: number, draw: (c: Ctx, r: Rand, n: number) => void, ax = 0.5, ay = 0.5): Take {
  const out: Sprite[] = []
  for (let i = 0; i < n; i++) out.push(at.add(w, h, scale, (c) => draw(c, rng(seed * 31 + i * 7 + 1), i), ax, ay))
  return out
}

/** Copies a point list, each point moved a little: the next frame of a boiling outline. */
export function jog(pts: readonly number[], by: number, r: Rand): number[] {
  const out: number[] = []
  for (let i = 0; i < pts.length; i++) out.push(pts[i]! + (r() - 0.5) * 2 * by)
  return out
}

const DEEP = 6

export class Rig {
  private p!: Painter
  // Six numbers a level: x = a*u + c*v + e, y = b*u + d*v + f
  private readonly m = new Float64Array(6 * DEEP)
  private at = 0
  boil = 0 // which take of each drawing is shown
  alpha = 1
  tint = 0xffffff
  flash = 0
  /** 0..1 while a figure is being drawn onto the page; parts appear one after the other. */
  drawn = 1
  private part = 0; parts = 10
  private readonly cut: Sprite = { page: 0, u: 0, v: 0, uw: 0, vh: 0, w: 0, h: 0, ax: 0, ay: 0 }

  /**
   * The whole figure: middle at x, y, mirrored by face, turned and scaled around the point 0, hold of the
   * figure (its feet, usually), then squashed by the spring.
   */
  begin(p: Painter, x: number, y: number, face: number, turn: number, sx: number, sy: number, q: Squish | null, hold: number): void {
    this.p = p
    this.at = 0; this.part = 0
    const c = Math.cos(turn), s = Math.sin(turn)
    let a = c * sx * face, b = s * sx * face, cc = -s * sy, d = c * sy
    if (q) {
      const ex = q.along - q.across, xx = q.across + ex * q.ax * q.ax, xy = ex * q.ax * q.ay, yy = q.across + ex * q.ay * q.ay
      const a2 = xx * a + xy * b, b2 = xy * a + yy * b, c2 = xx * cc + xy * d, d2 = xy * cc + yy * d
      a = a2; b = b2; cc = c2; d = d2
    }
    const m = this.m
    m[0] = a; m[1] = b; m[2] = cc; m[3] = d
    m[4] = x - cc * hold; m[5] = y + hold - d * hold
  }

  /** Goes into a joint: what follows is placed relative to it. */
  push(x: number, y: number, turn = 0, sx = 1, sy = 1): void {
    const m = this.m, i = this.at * 6, j = i + 6, c = Math.cos(turn), s = Math.sin(turn)
    const a = m[i]!, b = m[i + 1]!, cc = m[i + 2]!, d = m[i + 3]!
    m[j] = (a * c + cc * s) * sx; m[j + 1] = (b * c + d * s) * sx
    m[j + 2] = (cc * c - a * s) * sy; m[j + 3] = (d * c - b * s) * sy
    m[j + 4] = a * x + cc * y + m[i + 4]!; m[j + 5] = b * x + d * y + m[i + 5]!
    this.at++
  }
  pop(): void { this.at-- }

  /** World position of a point of the current joint. */
  wx(x: number, y: number): number { const i = this.at * 6, m = this.m; return m[i]! * x + m[i + 2]! * y + m[i + 4]! }
  wy(x: number, y: number): number { const i = this.at * 6, m = this.m; return m[i + 1]! * x + m[i + 3]! * y + m[i + 5]! }

  /** One part with its joint at x, y. A skewed frame is approached by the nearest turn and stretch. */
  put(t: Take, x: number, y: number, turn = 0, sx = 1, sy = 1, a = 1): void {
    this.one(t[(this.boil + this.part * 5) % t.length]!, x, y, turn, sx, sy, a)
  }

  one(s: Sprite, x: number, y: number, turn = 0, sx = 1, sy = 1, a = 1): void {
    const i = this.at * 6, m = this.m, c = Math.cos(turn), q = Math.sin(turn)
    let ux = (m[i]! * c + m[i + 2]! * q) * sx, uy = (m[i + 1]! * c + m[i + 3]! * q) * sx
    const vx = (m[i + 2]! * c - m[i]! * q) * sy, vy = (m[i + 3]! * c - m[i + 1]! * q) * sy
    const l = Math.hypot(ux, uy) || 1e-6
    ux /= l; uy /= l
    const h = ux * vy - uy * vx // negative when mirrored
    const px = m[i]! * x + m[i + 2]! * y + m[i + 4]!, py = m[i + 1]! * x + m[i + 3]! * y + m[i + 5]!
    let show = s
    this.part++
    if (this.drawn < 1) {
      // Wiped on from one side, like a hand passing over it.
      const k = this.drawn * (this.parts + 2.5) - (this.part - 1), t = k < 0 ? 0 : k / 2.5
      if (t <= 0.02) return
      if (t < 1) show = this.crop(s, t)
    }
    this.p.sprite(show, px, py, l, h, Math.atan2(uy, ux), a * this.alpha, this.tint, this.flash)
  }

  /** The left share t of a drawing, still hanging from the same joint. */
  private crop(s: Sprite, t: number): Sprite {
    const o = this.cut
    o.page = s.page; o.u = s.u; o.v = s.v; o.uw = s.uw * t; o.vh = s.vh; o.w = s.w * t; o.h = s.h; o.ax = s.ax / t; o.ay = s.ay
    return o
  }
}
