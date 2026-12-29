// The quiet line that shows where the partner would fly if a ball struck right now: dabs of ink for
// Ink, chalk dashes for Chalk. Thin, still and never red, so it cannot be taken for a threat.

import type { Painter } from '../gfx/api.ts'
import { C } from '../palette.ts'
import { SIDES, settings } from '../settings.ts'
import { preview } from '../sim/balls.ts'
import { other, type BallId, type World } from '../sim/types.ts'
import { clamp01, creep, lerp } from './ease.ts'
import type { Strokes } from './strokes.ts'

/** A worked out path, kept for a few frames. */
interface Path { pts: Float32Array; n: number; ghost: boolean; hit: number; self: boolean; rests: boolean; key: number; tick: number; x: number; y: number }
const path = (): Path => ({ pts: new Float32Array(340), n: 0, ghost: false, hit: -1, self: false, rests: false, key: 0, tick: -99, x: 0, y: 0 })

export class Aim {
  private seen: [number, number] = [0, 0]
  private paths: [Path, Path] = [path(), path()]

  clear(): void { this.seen[0] = this.seen[1] = 0; this.paths[0].tick = this.paths[1].tick = -99 }

  /**
   * Working a path out means flying it, which costs more than everything else in this folder together.
   * So it is redone 40 times a second while something moves and 10 times while the balls rest, and
   * in between the last one is moved along with its ball.
   */
  private find(w: World, striker: BallId): Path {
    const o = this.paths[striker], a = w.balls[striker], q0 = w.held.orders, old = w.tick - o.tick
    // Whose flight it is: normally the partner's, during a whirl the ball's own.
    const t = w.whirl ? a : w.balls[other(striker)]
    // Time standing still, an order given or a whirl beginning changes the path at once.
    const key = (w.held.on ? 1 : 0) | (q0[0].jump ? 2 : 0) | (q0[0].strike ? 4 : 0) | (q0[1].jump ? 8 : 0) | (q0[1].strike ? 16 : 0) | (w.whirl ? 32 : 0)
    if (o.key === key && old >= 0 && old < (w.whirl ? 1 : a.restT > 0.1 && t.restT > 0.1 ? 12 : 3)) return o
    const q = preview(w, striker)
    o.n = Math.min(q.n, o.pts.length >> 1); o.ghost = q.ghost; o.hit = q.hit; o.self = q.self; o.rests = q.rests; o.key = key; o.tick = w.tick; o.x = t.x; o.y = t.y
    for (let i = 0; i < o.n * 2; i++) o.pts[i] = q.pts[i]!
    return o
  }

  step(w: World, dt: number): void {
    for (const b of w.balls) {
      const can = !b.down && !w.over && (!!w.whirl || (b.mode !== 'seek' && (b.charges > 0 || w.held.orders[b.id].strike)))
      // With time standing still, planning is the whole point, so then it always shows.
      const when = w.held.on || settings.preview === 'always' || (settings.preview === 'slow' && ((w.slow.t > 0 && w.slow.scale < 0.95) || b.restT > 0.1))
      // Gone at once when the strike begins, back a little slower, so it does not flicker in a rally.
      const on = can && when
      this.seen[b.id] = creep(this.seen[b.id], on ? 1 : 0, dt * (w.held.on ? 20 : on ? 5 : 14))
    }
  }

  /** beat: which drawing it is. */
  draw(p: Painter, s: Strokes, w: World, a: number, strong: number, beat: number): void {
    if (SIDES) return // that version draws its own
    const o = w.held.orders
    // Both strike: they meet, and neither path will happen.
    if (w.held.on && o[0].strike && o[1].strike) return
    for (const b of w.balls) {
      if (b.down || (b.mode === 'seek' && !w.whirl)) continue
      // While planning, the strike that was ordered is bold and the other one steps back.
      const chosen = o[b.id].strike, up = w.balls[other(b.id)]
      // A jumping partner is being aimed: its line swings with the jump, so that is the one to read.
      const aimed = !w.held.on && !w.whirl && up.mode === 'free' && !up.grounded && up.jumped
      const bold = w.held.on ? (chosen ? 1.55 : o[0].strike || o[1].strike ? 0.8 : 1.2) : w.whirl ? 1.2 : aimed ? 1.5 : 1
      const k = this.seen[b.id]! * (w.held.on ? (chosen ? 1 : o[0].strike || o[1].strike ? 0.3 : 0.95) : aimed ? 1 : strong)
      if (k > 0.02) this.path(p, s, w, a, b.id, k, bold, beat)
    }
  }

  private path(p: Painter, s: Strokes, w: World, a: number, striker: BallId, k: number, bold: number, beat: number): void {
    const o = this.find(w, striker), t = o.self ? w.balls[striker] : w.balls[other(striker)], n = o.n, pts = o.pts, mx = t.x - o.x, my = t.y - o.y
    if (n < 2) return
    const color = striker === 0 ? C.ink : C.chalk, bx = lerp(t.px, t.x, a), by = lerp(t.py, t.y, a), clear = t.r + 14
    let total = 0
    for (let i = 1; i < n; i++) total += Math.hypot(pts[i * 2]! - pts[i * 2 - 2]!, pts[i * 2 + 1]! - pts[i * 2 - 1]!)
    if (o.ghost) k *= 0.5 // a wall is in the way
    this.circle(p, s, w, a, o.hit, k, color, bold, beat)
    if (total < 40) return
    const gap = (striker === 0 ? 23 : 33) * (0.75 + 0.25 * bold), end = total - 16 // the last stretch belongs to the arrow head
    let at = 0, next = gap * 0.5, j = 0
    let hx = pts[0]! + mx, hy = pts[1]! + my, ux = 1, uy = 0
    for (let i = 1; i < n; i++) {
      const x0 = pts[i * 2 - 2]! + mx, y0 = pts[i * 2 - 1]! + my, x1 = pts[i * 2]! + mx, y1 = pts[i * 2 + 1]! + my, d = Math.hypot(x1 - x0, y1 - y0)
      if (d < 0.01) continue
      ux = (x1 - x0) / d; uy = (y1 - y0) / d
      hx = x1; hy = y1
      while (next <= at + d && next < end) {
        const x = x0 + ux * (next - at), y = y0 + uy * (next - at), f = next / total
        const al = k * (1 - f * (w.held.on ? 0.3 : 0.62)) * clamp01((Math.hypot(x - bx, y - by) - clear) / 14), z = (1 - f * 0.35) * bold
        next += gap; j++
        if (al < 0.03) continue
        if (striker === 0) p.sprite(s.dot[j & 3]!, x, y, z, z, j * 1.7, al, color)
        else p.sprite(s.mini[j & 3]!, x, y, 0.5 + 0.5 * bold, z, Math.atan2(uy, ux), al, color)
      }
      at += d
    }
    if (o.hit >= 0) return // it ends in the circle
    // Where it comes to rest: a ring on the ground. If it does not, the arrow says where it goes.
    if (o.rests) { p.sprite(s.loop[striker]!, hx, hy + t.r - 4, 0.42 * (0.7 + 0.3 * bold), 0.13, 0, Math.min(1, k * 1.2), color); return }
    const al = k * 0.75 * clamp01((Math.hypot(hx - bx, hy - by) - clear) / 30), z = 0.62 * (0.6 + 0.4 * bold)
    if (al > 0.03) p.sprite(s.arrow[striker]!, hx, hy, z, z, Math.atan2(uy, ux), al, color)
  }

  /** The enemy this shot would hit, circled. */
  private circle(p: Painter, s: Strokes, w: World, a: number, id: number, k: number, color: number, bold: number, beat: number): void {
    if (id < 0) return
    for (const e of w.enemies) {
      if (e.id !== id || e.act === 'dead') continue
      const z = ((e.r + 15) / 64) * (1 + 0.02 * bold)
      p.sprite(s.loop[(beat >> 1) % s.loop.length]!, lerp(e.px, e.x, a), lerp(e.py, e.y, a), z, z, 0, k * (w.held.on ? 1 : 0.7), color)
      return
    }
  }
}
