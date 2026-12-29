// The stroke a ball leaves behind while it is launched or striking. It is laid down in short pieces,
// like a brush that is dragged along: wet and full near the ball, then the hairs show, then only a
// few of them still touch the paper.

import type { Painter } from '../gfx/api.ts'
import type { Ball } from '../sim/types.ts'
import { clamp01 } from './ease.ts'
import type { Strokes } from './strokes.ts'

const N = 60, GAP = 26, LONG = 64 // a piece is 64 long at full size; laid this close, they follow the tight circle of a whirl

export class Trail {
  private x = new Float32Array(N)
  private y = new Float32Array(N)
  private age = new Float32Array(N)
  private wide = new Float32Array(N) // scale across, 0 = the brush was lifted here
  private dry = new Uint8Array(N) // 1: laid down with little ink, so the hairs show from the start
  private since = 0 // pieces since the brush touched down
  private head = 0
  private made = 0 // counts all pieces ever, so that a piece keeps its look
  private lastX = NaN
  private lastY = NaN

  clear(): void { this.age.fill(9); this.wide.fill(0); this.lastX = NaN }

  /** wide: 0 lifts the brush. */
  step(b: Ball, dt: number, wide: number, dry: boolean): void {
    for (let i = 0; i < N; i++) this.age[i]! += dt
    let dx = b.x - this.lastX, dy = b.y - this.lastY, d = Math.hypot(dx, dy)
    if (!(d < 700)) { this.clear(); this.lastX = b.x; this.lastY = b.y; return } // put somewhere else
    if (wide === 0) {
      if (this.wide[this.head] !== 0) this.put(b.x, b.y, 0, false)
      this.lastX = b.x; this.lastY = b.y
      return
    }
    if (this.wide[this.head] === 0) { this.since = 0; this.put(this.lastX, this.lastY, wide, dry) }
    dx /= d || 1; dy /= d || 1
    for (; d >= GAP; d -= GAP) {
      this.lastX += dx * GAP; this.lastY += dy * GAP
      this.put(this.lastX, this.lastY, wide, dry)
    }
  }
  private put(x: number, y: number, wide: number, dry: boolean): void {
    this.head = (this.head + 1) % N
    this.made++
    this.x[this.head] = x; this.y[this.head] = y; this.age[this.head] = 0; this.dry[this.head] = dry ? 1 : 0
    // It touches down with the tip and spreads as it goes.
    this.wide[this.head] = wide * Math.min(1, 0.28 + 0.16 * this.since++)
  }

  /** (hx, hy) is where the ball is drawn: the stroke starts there. last: seconds a piece stays. */
  draw(p: Painter, s: Strokes, medium: number, hx: number, hy: number, last: number, color: number): void {
    const sets = s.trail[medium]!
    let x = hx, y = hy, open = true
    for (let j = 0; j < N; j++) {
      const i = (this.head - j + N) % N, a = this.age[i]! / last, w = this.wide[i]!
      if (a >= 1) break
      const nx = this.x[i]!, ny = this.y[i]!, dx = x - nx, dy = y - ny, d = Math.hypot(dx, dy)
      // Behind a gap the next piece has nothing to connect to.
      if (w > 0 && open && d > 1) {
        const set = sets[a > 0.66 ? 2 : a > 0.33 || this.dry[i] ? 1 : 0]!, k = this.made - j
        const l = d / LONG + 0.2, flip = k & 1 ? 1 : -1
        p.sprite(set[k % set.length]!, (x + nx) / 2, (y + ny) / 2, l, flip * w * (1 - 0.45 * clamp01(a)), Math.atan2(dy, dx), 1, color)
      }
      open = w > 0
      x = nx; y = ny
    }
  }
}
