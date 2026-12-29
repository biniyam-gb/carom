// What a fight leaves behind: blots, chalk smudges, skid strokes, red scribbles. This is the drawing
// the balls make, and it stays. Marks only go when the room for them runs out, the oldest first.

import type { Painter, Sprite, View } from '../gfx/api.ts'
import { distanceTo } from '../sim/collide.ts'
import type { Solid } from '../sim/types.ts'
import { clamp01, rnd } from './ease.ts'

export const MAX_DECALS = 400

const spot = { x: 0, y: 0, nx: 0, ny: 0, at: -1 }

/** The nearest bit of surface to a point, within reach. The result is reused; at is -1 when there is none. */
export function surface(solids: Solid[], x: number, y: number, reach: number): typeof spot {
  spot.at = -1
  let best = reach
  for (let i = 0; i < solids.length; i++) {
    const s = solids[i]!
    if (!s.on || s.kind === 'hazard' || x + reach < s.x0 || x - reach > s.x1 || y + reach < s.y0 || y - reach > s.y1) continue
    const c = distanceTo(s, x, y), d = Math.abs(c.d)
    if (d < best) { best = d; spot.x = c.x; spot.y = c.y; spot.nx = c.nx; spot.ny = c.ny; spot.at = i }
  }
  return spot
}

export class Decals {
  limit = 220
  private next = 0
  private set: (Sprite[] | null)[] = new Array<Sprite[] | null>(MAX_DECALS).fill(null)
  private ver = new Uint8Array(MAX_DECALS)
  private on = new Int16Array(MAX_DECALS) // the solid it is on, so it goes when a crate breaks or a gate opens; -1: on the page itself
  private x = new Float32Array(MAX_DECALS)
  private y = new Float32Array(MAX_DECALS)
  private angle = new Float32Array(MAX_DECALS)
  private sx = new Float32Array(MAX_DECALS)
  private sy = new Float32Array(MAX_DECALS)
  private alpha = new Float32Array(MAX_DECALS)
  private tint = new Uint32Array(MAX_DECALS)

  clear(): void { this.set.fill(null) }
  get count(): number { let n = 0; for (const s of this.set) if (s) n++; return n }

  /** Leaves a mark on the surface nearest to a point, if there is one within `reach`. */
  add(set: Sprite[], solids: Solid[], x: number, y: number, reach: number, sx: number, sy: number, tint: number, alpha: number): void {
    const s = surface(solids, x, y, reach)
    if (s.at < 0) return
    const on = solids[s.at]!, tx = -s.ny, ty = s.nx, half = set[0]!.w * sx * 0.36, px = s.x, py = s.y, at = s.at
    // Not hanging out over the end of the surface it is on: smaller there, and a little further in.
    let fit = 1
    for (let i = 0; i < 3; i++) {
      if (Math.abs(distanceTo(on, px + tx * half * fit, py + ty * half * fit).d) < 2 && Math.abs(distanceTo(on, px - tx * half * fit, py - ty * half * fit).d) < 2) break
      fit *= 0.66
    }
    for (let i = 0; i < MAX_DECALS; i++) {
      // The same thing on the same spot goes over the old one instead of piling up.
      if (this.set[i] !== set || this.on[i] !== at || this.tint[i] !== tint || Math.hypot(this.x[i]! - px, this.y[i]! - py) > 12 + half * 0.35) continue
      this.alpha[i] = Math.min(0.95, this.alpha[i]! + 0.06)
      if (Math.abs(this.sx[i]!) < sx * 1.3) { this.sx[i]! *= 1.07; this.sy[i]! *= 1.05 }
      return
    }
    this.put(set, at, px, py, Math.atan2(ty, tx), (rnd() < 0.5 ? -1 : 1) * sx * fit, sy * Math.sqrt(fit), tint, alpha)
  }

  /** On the page itself, behind everything: for what happens in the air. */
  page(set: Sprite[], x: number, y: number, angle: number, size: number, tint: number, alpha: number): void { this.put(set, -1, x, y, angle, size, size, tint, alpha) }

  private put(set: Sprite[], on: number, x: number, y: number, angle: number, sx: number, sy: number, tint: number, alpha: number): void {
    const limit = Math.min(this.limit, MAX_DECALS)
    if (limit < 1) return
    if (this.next >= limit) this.next = 0
    const i = this.next++
    this.set[i] = set; this.ver[i] = Math.floor(rnd() * set.length); this.on[i] = on
    this.x[i] = x; this.y[i] = y; this.angle[i] = angle; this.sx[i] = sx; this.sy[i] = sy; this.tint[i] = tint; this.alpha[i] = alpha
  }

  draw(p: Painter, v: View, solids: Solid[]): void {
    const limit = Math.min(this.limit, MAX_DECALS), hw = v.w * 0.5 + 110, hh = v.h * 0.5 + 110
    for (let i = 0; i < MAX_DECALS; i++) {
      const set = this.set[i]
      if (!set) continue
      const on = this.on[i]!
      if (i >= limit || (on >= 0 && !solids[on]?.on)) { this.set[i] = null; continue }
      const x = this.x[i]!, y = this.y[i]!
      if (Math.abs(x - v.x) > hw || Math.abs(y - v.y) > hh) continue
      // The next few in line to be replaced grow pale first, so none of them blinks out.
      const wait = (i - this.next + limit) % limit
      p.sprite(set[this.ver[i]!]!, x, y, this.sx[i]!, this.sy[i]!, this.angle[i]!, this.alpha[i]! * clamp01((wait + 1) / 12), this.tint[i]!)
    }
  }
}
