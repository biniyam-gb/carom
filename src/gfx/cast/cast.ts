// Everybody on the page: the two balls, the beasts of the margins and their shots. All of it is drawn
// once at load with the brush kit; a frame only places finished drawings.

import { settings } from '../../settings.ts'
import type { Enemy, SimEvent, World } from '../../sim/types.ts'
import type { Painter, View } from '../api.ts'
import { Atlas } from '../brush.ts'
import { TAU } from '../look.ts'
import { ballSet, type BallSet } from './ballArt.ts'
import { BallActor } from './ball.ts'
import { bakeBeasts, type Beasts } from './beasts.ts'
import { BeastActor } from './beast.ts'
import { bakeMarks, type Marks } from './marks.ts'
import { Rig } from './rig.ts'

export class Cast {
  /** Above 0 for the hard two-tone frame of a big impact: beasts become black shapes, warnings go. Set by the scene. */
  impact = 0
  /** Milliseconds the drawing took, and how many pages it filled. */
  cost = { ms: 0, pages: 0 }

  private art: { balls: [BallSet, BallSet]; beasts: Beasts; marks: Marks } | null = null
  private readonly rig = new Rig()
  private actors: [BallActor, BallActor] = [new BallActor(), new BallActor()]
  private readonly beasts = new Map<number, BeastActor>()
  private readonly spare: BeastActor[] = []
  private world: World | null = null
  private t = 0
  private frame = 0

  build(p: Painter): void {
    if (this.art) return
    const from = performance.now(), at = new Atlas()
    this.art = { balls: [ballSet(at, 0), ballSet(at, 1)], beasts: bakeBeasts(at), marks: bakeMarks(at) }
    at.finish(p)
    this.cost.ms = performance.now() - from
    this.cost.pages = at.pages.length
  }

  /** A new room: nobody remembers anything. */
  private meet(w: World): void {
    if (w === this.world) return
    this.world = w
    this.actors = [new BallActor(), new BallActor()]
    for (const b of this.beasts.values()) this.spare.push(b)
    this.beasts.clear()
  }

  private actor(e: Enemy): BeastActor {
    let b = this.beasts.get(e.id)
    if (!b) { b = this.spare.pop() ?? new BeastActor(); b.reset(e); this.beasts.set(e.id, b) }
    return b
  }

  event(e: SimEvent, w: World): void {
    this.meet(w)
    this.actors[0].event(e, w, 0)
    this.actors[1].event(e, w, 1)
    if ('enemy' in e) for (const f of w.enemies) if (f.id === e.enemy) { this.actor(f).event(e, f); break }
  }

  update(w: World, dt: number): void {
    this.meet(w)
    this.t += dt
    this.frame++
    this.actors[0].update(w, w.balls[0], dt)
    this.actors[1].update(w, w.balls[1], dt)
    for (const e of w.enemies) { const b = this.actor(e); b.seen = this.frame; b.update(w, e, dt) }
    for (const [id, b] of this.beasts) if (b.seen !== this.frame) { this.beasts.delete(id); this.spare.push(b) }
  }

  private near(v: View, x: number, y: number, more: number): boolean { return Math.abs(x - v.x) < v.w * 0.6 + more && Math.abs(y - v.y) < v.h * 0.6 + more }

  /** Warnings on the ground first, then the beasts themselves. */
  enemies(p: Painter, w: World, a: number, v: View): void {
    if (!this.art) return
    this.meet(w)
    if (w.freeze > 0) a = 1
    const { beasts, marks } = this.art
    // An attack may come from outside the picture, so its warning is drawn wherever its owner is.
    if (this.impact <= 0) for (const e of w.enemies) this.beasts.get(e.id)?.under(p, marks, w, e)
    for (const e of w.enemies) if (this.near(v, e.x, e.y, 130)) this.beasts.get(e.id)?.draw(p, this.rig, beasts, marks, e, a, this.impact > 0)
  }

  shots(p: Painter, w: World, a: number, v: View): void {
    if (!this.art) return
    if (w.freeze > 0) a = 1
    const m = this.art.marks, n = Math.floor(this.t * 12), big = settings.highContrast ? 1.15 : 1
    for (const s of w.shots) {
      const x = s.px + (s.x - s.px) * a, y = s.py + (s.y - s.py) * a
      if (!this.near(v, x, y, 80)) continue
      const k = (s.r / 14) * big, dir = Math.atan2(s.vy, s.vx), i = (n + s.id) % 3
      if (s.side === 'enemy') { p.sprite(m.burrTail[i]!, x, y, k, n % 2 ? k : -k, dir); p.sprite(m.burr[i]!, x, y, k, k, n * 0.55 + (s.id % 7)) }
      else { p.sprite(m.blotTail[i]!, x, y, k, n % 2 ? k : -k, dir); p.sprite(m.blot[i]!, x, y, k, k, (n * TAU) / 5) }
    }
  }

  /** The balls, what they wear, and the signs that must lie over everything. */
  balls(p: Painter, w: World, a: number, v: View): void {
    if (!this.art) return
    if (w.freeze > 0) a = 1
    const { balls, marks } = this.art, flat = this.impact > 0
    // Whoever is moving as a weapon is drawn on top.
    const top = w.balls[1].mode !== 'free' || w.balls[0].mode === 'free' ? 1 : 0
    for (let j = 0; j < 2; j++) { const i = j === 0 ? 1 - top : top; this.actors[i]!.draw(p, balls[i]!, marks, w.balls[i]!, a, flat) }
    if (flat) return
    this.actors[0].around(p, marks, w.balls[0])
    this.actors[1].around(p, marks, w.balls[1])
    for (const e of w.enemies) if (this.near(v, e.x, e.y, 130)) this.beasts.get(e.id)?.over(p, marks, e)
  }
}
