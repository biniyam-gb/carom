// Drawings that are there for a moment: brush slashes, stars, blots, circles. Each is a handful of
// quick drawings, one after the other, and then it is simply gone, as in hand-drawn film. Nothing
// fades. A mark can ride on a ball.

import type { Painter, Sprite, View } from '../gfx/api.ts'
import type { World } from '../sim/types.ts'
import { clamp01, lerp, outCubic, rnd } from './ease.ts'
import { part } from './strokes.ts'

export const POP = 0 // grows from s0 to s1, redrawn at every beat
export const WIPE = 1 // a stroke pulled across the page that then runs out from its beginning
export const STEPS = 2 // its versions are the stages of one drawing, shown in order
export const RAYS = 3 // many long strokes around it that point at it

const MAX = 110

export class Marks {
  /** Drawings a second. */
  beat = 14
  private next = 0
  private set: (Sprite[] | null)[] = new Array<Sprite[] | null>(MAX).fill(null)
  private how = new Uint8Array(MAX)
  private over = new Uint8Array(MAX)
  private on = new Int8Array(MAX) // ball it rides on, -1 = stays in place
  private n = new Uint8Array(MAX)
  private x = new Float32Array(MAX)
  private y = new Float32Array(MAX)
  private angle = new Float32Array(MAX)
  private s0 = new Float32Array(MAX)
  private s1 = new Float32Array(MAX)
  private flat = new Float32Array(MAX) // height against width
  private t = new Float32Array(MAX)
  private dur = new Float32Array(MAX) // 0 = free
  private seed = new Uint16Array(MAX)
  private tint = new Uint32Array(MAX)

  clear(): void { this.dur.fill(0) }
  get count(): number { let n = 0; for (const d of this.dur) if (d > 0) n++; return n }

  /** Returns its place, for the few that need more than this. */
  add(how: number, set: Sprite[], x: number, y: number, angle: number, s0: number, s1: number, dur: number, tint: number, wait = 0, over = false): number {
    const i = this.next
    this.next = (i + 1) % MAX
    this.set[i] = set; this.how[i] = how; this.over[i] = over ? 1 : 0; this.on[i] = -1; this.n[i] = 14
    this.x[i] = x; this.y[i] = y; this.angle[i] = angle; this.s0[i] = s0; this.s1[i] = s1; this.flat[i] = 1
    this.t[i] = -wait; this.dur[i] = dur; this.seed[i] = Math.floor(rnd() * 60000); this.tint[i] = tint
    return i
  }
  /** Squashes it across its direction. */
  squash(i: number, flat: number): void { this.flat[i] = flat }
  /** How many strokes a mark of rays has. */
  rays(i: number, n: number): void { this.n[i] = n }
  /** Keeps its distance to a ball from now on. */
  ride(i: number, ball: number, w: World): void {
    this.on[i] = ball
    this.x[i]! -= w.balls[ball]!.x
    this.y[i]! -= w.balls[ball]!.y
  }

  step(dt: number): void {
    for (let i = 0; i < MAX; i++) if (this.dur[i]! > 0 && (this.t[i]! += dt) >= this.dur[i]!) this.dur[i] = 0
  }

  /** only: everything in this one colour, for the black and white frame; -1 for normal. */
  draw(p: Painter, w: World, a: number, v: View, over: boolean, only = -1): void {
    const layer = over ? 1 : 0, hw = v.w * 0.5, hh = v.h * 0.5
    for (let i = 0; i < MAX; i++) {
      const dur = this.dur[i]!, set = this.set[i]
      if (dur <= 0 || this.over[i] !== layer || this.t[i]! < 0 || !set) continue
      let x = this.x[i]!, y = this.y[i]!
      const on = this.on[i]!, s1 = this.s1[i]!, far = Math.max(this.s0[i]!, s1) * set[0]!.w
      if (on >= 0) { const b = w.balls[on]!; x += lerp(b.px, b.x, a); y += lerp(b.py, b.y, a) }
      if (Math.abs(x - v.x) > hw + far || Math.abs(y - v.y) > hh + far) continue
      // Held for a whole beat, then the next drawing.
      const step = Math.floor(this.t[i]! * this.beat), t = Math.min(1, (step / this.beat + 0.5 / this.beat) / dur), seed = this.seed[i]!
      const s = lerp(this.s0[i]!, s1, outCubic(t)), f = this.flat[i]!, an = this.angle[i]!, c = only < 0 ? this.tint[i]! : only
      switch (this.how[i]) {
        case POP: p.sprite(set[(seed + step) % set.length]!, x, y, s, s * f, an, 1, c); break
        // Pulled across quickly; at the end it gets thinner and lets go of its thin beginning, so no cut edge shows.
        case WIPE: { const end = clamp01((t - 0.45) / 0.55); part(p, set[seed % set.length]!, end * 0.22, clamp01(0.5 + t * 2.4), x, y, s, s * f * (1 - 0.82 * end * end), an, 1, c); break }
        case STEPS: p.sprite(set[Math.min(set.length - 1, Math.floor(t * set.length))]!, x, y, s, s, an, 1, c); break
        case RAYS: {
          const n = this.n[i]!
          for (let j = 0; j < n; j++) {
            const q = ((seed + step * 7) * 0.377 + j * 0.618) % 1, b = ((j + q * 0.9) / n) * Math.PI * 2, at = s * (1 + 0.45 * q), l = 0.55 + 0.75 * q
            p.sprite(set[(j + step) % set.length]!, x + Math.cos(b) * at, y + Math.sin(b) * at, l, 0.7 + 0.6 * q, b, 1, c)
          }
          break
        }
      }
    }
  }
}
