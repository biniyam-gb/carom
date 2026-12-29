// The small stuff that flies: dabs of chalk dust, drops of ink, crayon strokes, splinters, torn
// paper. One pool of plain number arrays, written in a circle, so the oldest makes way when it is
// full and nothing is ever allocated while playing. They move smoothly but are redrawn only about
// twelve times a second, like everything drawn by hand here.

import type { Painter, Sprite, View } from '../gfx/api.ts'
import { distanceTo } from '../sim/collide.ts'
import type { Solid } from '../sim/types.ts'
import { clamp01 } from './ease.ts'
import type { Strokes } from './strokes.ts'

export const PUFF = 0 // a dab of powder that breaks up
export const CRUMB = 1 // a drop of ink or a crumb of chalk: leaves a dot where it lands
export const PIECE = 2 // a crayon stroke that tumbles, bounces and comes to rest
export const PLANK = 3 // a splinter, the same
export const SCRAP = 4 // torn paper, flutters down
export const PLUS = 5 // rises
export const DASH = 6 // a flick of the brush along its flight
export const MAX_BITS = 1400

export class Bits {
  limit = 600
  /** Called when a crumb meets terrain: where, and which medium (0 ink, 1 chalk, 2 red). */
  onLand: (x: number, y: number, medium: number, size: number, color: number) => void = () => {}
  private next = 0
  private kind = new Uint8Array(MAX_BITS)
  private medium = new Uint8Array(MAX_BITS)
  private over = new Uint8Array(MAX_BITS)
  private still = new Uint8Array(MAX_BITS) // lying on the ground, no longer simulated
  private x = new Float32Array(MAX_BITS)
  private y = new Float32Array(MAX_BITS)
  private vx = new Float32Array(MAX_BITS)
  private vy = new Float32Array(MAX_BITS)
  private life = new Float32Array(MAX_BITS) // seconds left, 0 = free
  private max = new Float32Array(MAX_BITS)
  private size = new Float32Array(MAX_BITS) // scale of its picture
  private turn = new Float32Array(MAX_BITS)
  private spin = new Float32Array(MAX_BITS)
  private drag = new Float32Array(MAX_BITS)
  private grav = new Float32Array(MAX_BITS)
  private color = new Uint32Array(MAX_BITS)

  clear(): void { this.life.fill(0) }
  get count(): number { let n = 0; for (const l of this.life) if (l > 0) n++; return n }

  add(kind: number, medium: number, x: number, y: number, vx: number, vy: number, life: number, size: number, color: number, drag: number, grav: number, turn = 0, spin = 0, over = false): void {
    if (this.next >= this.limit) this.next = 0
    const i = this.next++
    this.kind[i] = kind; this.medium[i] = medium; this.over[i] = over ? 1 : 0; this.still[i] = 0
    this.x[i] = x; this.y[i] = y; this.vx[i] = vx; this.vy[i] = vy
    this.life[i] = this.max[i] = life
    this.size[i] = size; this.color[i] = color
    this.drag[i] = drag; this.grav[i] = grav; this.turn[i] = turn; this.spin[i] = spin
  }

  /** Something it may be lying on went away: let everything fall again. */
  rouse(): void { this.still.fill(0) }

  step(dt: number, solids: Solid[]): void {
    const { kind, still, x, y, vx, vy, life, turn, spin, drag, grav } = this
    for (let i = 0; i < MAX_BITS; i++) {
      if (life[i]! <= 0) continue
      if (i >= this.limit) { life[i] = 0; continue }
      life[i]! -= dt
      if (still[i]) continue
      const k = kind[i]!, slow = 1 / (1 + drag[i]! * dt)
      vx[i]! *= slow
      vy[i] = (vy[i]! + grav[i]! * dt) * slow
      turn[i]! += spin[i]! * dt
      if (k === PIECE || k === PLANK) this.tumble(i, dt, solids)
      else if (k === CRUMB) this.fly(i, dt, solids)
      else {
        // Paper glides from side to side.
        x[i]! += (vx[i]! + (k === SCRAP ? Math.sin(turn[i]! * 0.7) * 60 : 0)) * dt
        y[i]! += vy[i]! * dt
      }
    }
  }

  /** Until it touches something, where it ends as a dot. */
  private fly(i: number, dt: number, solids: Solid[]): void {
    const { x, y, vx, vy } = this, n = Math.min(4, Math.max(1, Math.ceil((Math.hypot(vx[i]!, vy[i]!) * dt) / 14))), h = dt / n
    for (let j = 0; j < n; j++) {
      const px = x[i]! += vx[i]! * h, py = y[i]! += vy[i]! * h
      for (const s of solids) {
        if (!s.on || s.kind === 'hazard' || px < s.x0 || px > s.x1 || py < s.y0 || py > s.y1 || distanceTo(s, px, py).d > 0) continue
        this.life[i] = 0
        this.onLand(px, py, this.medium[i]!, this.size[i]!, this.color[i]!)
        return
      }
    }
  }

  /** Flight and bounces of one piece. Fast ones move in several small steps so they do not pass through floors. */
  private tumble(i: number, dt: number, solids: Solid[]): void {
    const { x, y, vx, vy, spin } = this, r = this.size[i]! * (this.kind[i] === PLANK ? 9 : 8)
    const n = Math.min(8, Math.max(1, Math.ceil((Math.hypot(vx[i]!, vy[i]!) * dt) / Math.max(r, 5)))), h = dt / n
    for (let j = 0; j < n; j++) {
      const down = vy[i]! * h
      x[i]! += vx[i]! * h
      y[i]! += down
      for (const s of solids) {
        const px = x[i]!, py = y[i]!
        if (!s.on || px + r < s.x0 || px - r > s.x1 || py + r < s.y0 || py - r > s.y1) continue
        if (s.kind === 'ledge' && (down <= 0 || py + r - down > s.y0 + 4)) continue
        const c = distanceTo(s, px, py), depth = r - c.d
        if (depth <= 0) continue
        const nx = c.nx, ny = c.ny
        x[i]! += nx * depth
        y[i]! += ny * depth
        const into = -(vx[i]! * nx + vy[i]! * ny)
        if (into <= 0) continue
        const hop = into > 60 ? 1.42 : 1
        vx[i]! += nx * into * hop
        vy[i]! += ny * into * hop
        // Rubbing along the surface slows it and sets how it tumbles.
        const along = vx[i]! * -ny + vy[i]! * nx, rub = along * Math.min(0.5, 0.16 + 4 * h)
        vx[i]! += ny * rub
        vy[i]! -= nx * rub
        spin[i] = (along * 0.7) / Math.max(r, 3)
        if (ny < -0.7 && into < 60 && Math.abs(along) < 22) {
          this.still[i] = 1
          this.turn[i] = Math.round(this.turn[i]! / Math.PI) * Math.PI + (i % 5 - 2) * 0.12 // comes to rest lying flat
          return
        }
      }
    }
  }

  /** beat: which drawing it is, counted at about twelve a second. over: the few that may be on top of the balls. */
  draw(p: Painter, s: Strokes, v: View, over: boolean, beat: number, dust: number): void {
    const { kind, x, y, vx, vy, life, max, size, color, medium } = this
    const hw = v.w * 0.5 + 80, hh = v.h * 0.5 + 80, layer = over ? 1 : 0
    for (let i = 0; i < MAX_BITS; i++) {
      const left = life[i]!
      if (left <= 0 || this.over[i] !== layer) continue
      const px = x[i]!, py = y[i]!
      if (Math.abs(px - v.x) > hw || Math.abs(py - v.y) > hh) continue
      const k = kind[i]!, t = 1 - left / max[i]!, m = medium[i]! & 1, c = color[i]!, z = size[i]!
      // Turned in jerks, a new drawing each time.
      const turn = Math.round(this.turn[i]! * 2.6) / 2.6
      switch (k) {
        case PUFF: {
          const stage = t < 0.3 ? 0 : t < 0.65 ? 1 : 2, set = s.puff[stage]!
          p.sprite(pick(set, i + (beat >> 1)), px, py, z * (0.72 + 0.5 * t), z * (0.72 + 0.5 * t), i, dust, c)
          break
        }
        case CRUMB: {
          const q = Math.hypot(vx[i]!, vy[i]!)
          p.sprite(pick(s.crumb[m]!, i), px, py, z * (m ? 1 : 0.7 + Math.min(1.3, q / 700)), z, m ? turn : Math.atan2(vy[i]!, vx[i]!), 1, c)
          break
        }
        case PIECE: { const g = z * Math.min(1, left * 3); p.sprite(pick(s.piece, i), px, py, g, g, turn, 1, c); break }
        case PLANK: { const g = z * Math.min(1, left * 3); p.sprite(pick(s.plank, i), px, py, g, g, turn, 1, 0xffffff); break }
        case SCRAP: {
          // Turns about its own axis: the width breathes.
          const f = Math.cos(turn * 1.7), g = z * clamp01(left * 1.8)
          p.sprite(pick(s.scrap, i), px, py, g * (Math.abs(f) < 0.18 ? 0.18 : f), g, turn * 0.45, 1, c)
          break
        }
        case PLUS: { const g = z * Math.min(1, t * 7) * clamp01(left * 4); p.sprite(pick(s.plus, i + beat), px, py, g, g, 0, 1, c); break }
        case DASH: {
          const q = Math.hypot(vx[i]!, vy[i]!), l = Math.sin(Math.PI * Math.min(1, 0.3 + t * 0.7))
          p.sprite(pick(s.dash[m]!, i + beat), px, py, l * Math.min(1.7, q / 950) * (0.6 + 0.4 * z), z * (0.4 + 0.6 * l), Math.atan2(vy[i]!, vx[i]!), 1, c)
          break
        }
      }
    }
  }
}

const pick = (set: Sprite[], i: number): Sprite => set[i % set.length]!
