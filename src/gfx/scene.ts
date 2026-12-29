// Puts the picture together: the page and the room on it, then everybody alive. Reads the simulation and
// never changes it. Movement that only exists for the eye (swinging, falling shut, unfurling) lives here.

import { C } from '../palette.ts'
import { settings } from '../settings.ts'
import type { SimEvent, World } from '../sim/types.ts'
import type { Sprite, View } from './api.ts'
import { Cast } from './cast/cast.ts'
import { clamp, ease } from './look.ts'
import type { FullPainter } from './painter.ts'
import { bell, checkpoint, contact, crate, gate } from './props.ts'
import { Terrain } from './terrain.ts'
import { Deep } from './deep/deep.ts'
import { FolkArt } from './deep/folk.ts'
import { Heroes } from './deep/heroes.ts'

export class Scene {
  /** While t > 0 one hard, two-tone picture replaces the normal one. Effects sets it; the clock runs here. */
  impact = { t: 0, x: 0, y: 0, dx: 1, dy: 0 }

  readonly cast = new Cast()
  private terrain: Terrain | null = null
  private deep: Deep | null = null
  private heroes: Heroes | null = null
  private folk: FolkArt | null = null
  private pending: World | null = null
  private gates = new Map<number, { shut: number; v: number }>()
  private flags: number[] = []
  private bells: { a: number; v: number; ta: number; tv: number }[] = []
  private t = 0
  private held = 0 // eases in while time stands still on purpose

  build(w: World): void {
    this.pending = w
    this.gates.clear()
    for (const s of w.solids) if (s.kind === 'gate') this.gates.set(s.id, { shut: s.on ? 1 : 0, v: 0 })
    this.flags = w.checkpoints.map((c) => (c.lit ? 1 : 0))
    this.bells = w.bells.map(() => ({ a: 0, v: 0, ta: 0, tv: 0 }))
    this.impact.t = 0
  }

  event(e: SimEvent, w: World): void {
    if (w.place === 'test') this.cast.event(e, w)
    this.deep?.event(e, w)
    this.heroes?.event(e, w)
    if (e.type !== 'bell') return
    for (let i = 0; i < w.bells.length; i++) {
      const b = w.bells[i]!, k = this.bells[i], side = e.dx >= 0 ? 1 : -1
      if (k && Math.hypot(b.x - e.x, b.y - e.y) < b.r * 4) { k.v -= side * 7; k.tv += side * 9 }
    }
  }

  update(w: World, dt: number): void {
    this.held = ease(this.held, w.held.on ? 1 : 0, 12, dt)
    // Plants stop swaying as well while time stands still.
    this.t += dt * (1 - this.held)
    this.impact.t = Math.max(0, this.impact.t - dt)
    if (w.place === 'test') this.cast.update(w, dt)
    this.deep?.update(w, dt)
    this.heroes?.update(w, dt)
    this.folk?.update(w, dt)

    const n = Math.max(1, Math.ceil(dt * 240)), h = dt / n
    for (const s of w.solids) {
      if (s.kind !== 'gate') continue
      const g = this.gates.get(s.id)
      if (!g) continue
      // It falls shut and bounces a little, and is pulled up smoothly.
      if (s.on) for (let i = 0; i < n; i++) { g.v += 16 * h; g.shut += g.v * h; if (g.shut > 1) { g.shut = 1; g.v = g.v > 0.6 ? -g.v * 0.22 : 0 } }
      else { g.v = 0; g.shut = ease(g.shut, 0, 7, dt) }
    }
    for (let i = 0; i < this.flags.length; i++) this.flags[i] = ease(this.flags[i]!, w.checkpoints[i]?.lit ? 1 : 0, 7, dt)
    for (const b of this.bells) for (let i = 0; i < n; i++) {
      b.v += (-b.a * 46 - b.v * 1.1) * h; b.a += b.v * h
      b.tv += (-(b.ta - b.a * 0.4) * 30 - b.tv * 1.3) * h; b.ta += b.tv * h
    }
  }

  back(p: FullPainter, w: World, _a: number, v: View): void {
    if (w.place === 'well') {
      if (!this.deep) { this.deep = new Deep(p); this.heroes = new Heroes(p); this.folk = new FolkArt(p) }
      if (this.pending) { this.deep.build(this.pending); this.pending = null }
      this.deep.back(w, v)
      return
    }
    p.grade(0xffffff, 0)
    if (!this.terrain) { this.terrain = new Terrain(p); this.cast.build(p) }
    if (this.pending) { this.terrain.build(this.pending); this.pending = null }
    const flip = this.flip, art = this.terrain.art, seen = (x: number, y: number, r: number): boolean => Math.abs(x - v.x) < v.w * 0.62 + r && Math.abs(y - v.y) < v.h * 0.62 + r
    this.terrain.back(flip, this.held)
    if (flip !== 0) this.wedges(p, flip)
    for (const s of w.solids) if (s.kind === 'gate' && seen((s.x0 + s.x1) / 2, (s.y0 + s.y1) / 2, 420)) { const g = this.gates.get(s.id); gate(p, art, s, g?.shut ?? (s.on ? 1 : 0), g ? clamp(g.v, -2, 2) * Math.sin(this.t * 70) : 0) }
    this.terrain.front(flip, this.held, this.t)
    if (flip !== 0) return
    for (let i = 0; i < w.checkpoints.length; i++) { const c = w.checkpoints[i]!; if (seen(c.x, c.y, 160)) checkpoint(p, art, c, this.flags[i] ?? 0, this.t) }
    for (let i = 0; i < w.bells.length; i++) { const b = w.bells[i]!, k = this.bells[i]; if (k && seen(b.x, b.y, 200)) bell(p, art, b, w.solids, k.a, k.ta) }
    for (const s of w.solids) if (s.kind === 'crate' && s.on && seen(s.x0, s.y0, 120)) crate(p, art, s)
  }

  /** Patterns of sound, for the effects. */
  get figures(): Sprite[] { return this.deep?.art.figures ?? [] }

  /** What lies in front of everybody. */
  front(w: World, v: View): void { if (w.place === 'well') this.deep?.front(w, v) }

  actors(p: FullPainter, w: World, a: number, v: View): void {
    if (w.place === 'well') {
      this.folk?.draw(p, w, a, v)
      this.heroes?.draw(p, w, a, v)
      return
    }
    if (!this.terrain) return
    if (w.freeze > 0) a = 1
    const flip = this.flip
    if (flip === 0) {
      const art = this.terrain.art, far = v.w * 0.6 + 60
      for (const b of w.balls) contact(p, art, w.solids, b.px + (b.x - b.px) * a, b.py + (b.y - b.py) * a, b.r, 460)
      for (const e of w.enemies) if (Math.abs(e.x - v.x) < far && e.act !== 'dead') contact(p, art, w.solids, e.px + (e.x - e.px) * a, e.py + (e.y - e.py) * a, e.r * 1.1, 460)
    }
    this.cast.impact = Math.abs(flip)
    this.cast.enemies(p, w, a, v)
    this.cast.shots(p, w, a, v)
    this.cast.balls(p, w, a, v)
  }

  /** The impact frame turns the page to bare white. It is a flash, so it only happens while flashes are wanted. */
  private get flip(): number { return this.impact.t > 0 && settings.flash > 0.25 ? 1 : 0 }

  /** A few long wedges that leave the point of impact, most of them along the hit. */
  private wedges(p: FullPainter, flip: number): void {
    const { x, y, dx, dy } = this.impact, main = flip < 0 ? C.chalk : C.ink
    p.dry(0.35)
    for (let i = 0; i < WEDGES.length; i += 4) {
      const t = WEDGES[i]!, c = Math.cos(t), s = Math.sin(t), ux = dx * c - dy * s, uy = dx * s + dy * c
      const from = WEDGES[i + 1]!, to = WEDGES[i + 2]!, wide = WEDGES[i + 3]!
      p.tri(x + ux * from, y + uy * from, x + ux * to - uy * wide, y + uy * to + ux * wide, x + ux * to + uy * wide, y + uy * to - ux * wide, i % 8 ? main : C.danger, 1)
    }
    p.dry(0)
  }
}

// angle from the hit's direction, start, end, half width at the end
const WEDGES = [
  0.05, 70, 1500, 120, 0.3, 120, 1500, 36, -0.27, 110, 1500, 60, -0.52, 190, 1500, 26,
  3.19, 90, 1500, 84, 2.85, 140, 1500, 30, 3.5, 150, 1500, 40, 1.6, 210, 1500, 22, -1.5, 230, 1500, 26,
]
