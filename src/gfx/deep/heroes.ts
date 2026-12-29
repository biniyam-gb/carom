// Ink and Chalk as they look in the story: two halves of one bell clapper that became rubber. Each half kept
// one eye. Alone they look a little lost; side by side they are a face. Each is the negative of the other:
// a white eye in black rubber, a black eye in white.

import type { Ball, BallId, SimEvent, World } from '../../sim/types.ts'
import type { Sprite, View } from '../api.ts'
import { Atlas, arcPts, blobPts, flat, inside, rng, type Ctx } from '../brush.ts'
import { Squish, clamp, clamp01, ease, lerp } from '../look.ts'
import type { FullPainter } from '../painter.ts'
import { stroke } from './motifs.ts'

const R = 26
interface Set { body: Sprite; dull: Sprite; seam: Sprite; light: Sprite; eye: Sprite; pupil: Sprite; lid: Sprite; wince: Sprite }

export class Heroes {
  private readonly sets: [Set, Set]
  private readonly acts = [new Hero(), new Hero()]
  private world: World | null = null

  constructor(p: FullPainter) {
    const at = new Atlas(1024), r = rng(5)
    const one = (id: BallId): Set => {
      const ink = id === 0, fill = ink ? 0x0e0912 : 0xfff6e6, rim = ink ? 0xffe9c8 : 0x140a14, add = (w: number, h: number, d: (c: Ctx) => void): Sprite => at.add(w, h, 3, d)
      const body = (dull: boolean) => (c: Ctx): void => {
        flat(c, blobPts(0, 0, R + 2.6, R + 2.6, 0.006, r), rim, dull && ink ? 0.55 : 1)
        flat(c, blobPts(0, 0, R - (ink ? 0.2 : 1.2), R - (ink ? 0.2 : 1.2), 0.006, r), dull ? (ink ? 0x3a2a3a : 0xb39c98) : fill)
        inside(c, blobPts(0, 0, R - 1, R - 1, 0, r), () => { const g = c.createRadialGradient(-7, -9, 4, 0, 0, R + 2); if (ink) { g.addColorStop(0, 'rgba(132,84,96,.5)'); g.addColorStop(1, 'rgba(14,9,18,0)') } else { g.addColorStop(0.45, 'rgba(190,130,120,0)'); g.addColorStop(1, 'rgba(160,92,96,.66)') } c.fillStyle = g; c.fillRect(-30, -30, 60, 60) })
      }
      const line = ink ? 0x7a5560 : 0xb9928a, ball = ink ? 0xfff6e6 : 0x140a14, core = ink ? 0x140a14 : 0xfff6e6
      return {
        body: add(66, 66, body(false)), dull: add(66, 66, body(true)),
        // Two seams of the mould and the broken edge where the other half once was.
        seam: add(56, 56, (c) => inside(c, blobPts(0, 0, R - 2, R - 2, 0, r), () => { for (const s of [-1, 1]) stroke(c, arcPts(s * 33, 0, 23, 23, s < 0 ? -0.95 : Math.PI - 0.95, s < 0 ? 0.95 : Math.PI + 0.95), 2, line, r, 0.85, 0.1); stroke(c, [-9, 17, -4, 21, 1, 16.5, 6, 20.5, 10, 17], 2, line, r, 0.8, 0.1) })),
        light: add(56, 56, (c) => { stroke(c, arcPts(0, 0, 19, 19, -2.75, -1.75), ink ? 3.4 : 3, 0xffffff, r, ink ? 0.62 : 0.95, 0.5); flat(c, blobPts(-3, -20, 2, 1.7, 0.05, r), 0xffffff, ink ? 0.7 : 1) }),
        eye: add(32, 36, (c) => { flat(c, blobPts(0, 0, 12, 13.6, 0.012, r), ball); inside(c, blobPts(0, 0, 12, 13.6, 0.012, r), () => { const g = c.createLinearGradient(0, -14, 0, 4); g.addColorStop(0, ink ? 'rgba(150,96,100,.5)' : 'rgba(120,70,84,.5)'); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(-14, -15, 28, 20) }) }),
        pupil: add(18, 20, (c) => { flat(c, blobPts(0, 0, 5.4, 6.6, 0.015, r), core); flat(c, blobPts(-1.9, -2.5, 1.7, 1.9, 0, r), ball) }),
        lid: add(34, 16, (c) => stroke(c, arcPts(0, -8, 12.5, 12.5, 0.42, Math.PI - 0.42), 3.6, ball, r, 1, 0.3)),
        wince: add(30, 26, (c) => { stroke(c, [-8, -8, 6, 0, -8, 8], 4, ball, r, 1, 0.2) }),
      }
    }
    this.sets = [one(0), one(1)]
    at.finish(p)
  }

  event(e: SimEvent, w: World): void { this.meet(w); this.acts[0]!.event(e, w, 0); this.acts[1]!.event(e, w, 1) }
  update(w: World, dt: number): void { this.meet(w); for (const b of w.balls) this.acts[b.id]!.update(w, b, dt) }
  private meet(w: World): void { if (w !== this.world) { this.world = w; for (const a of this.acts) a.reset() } }

  draw(p: FullPainter, w: World, a: number, _v: View): void {
    if (w.freeze > 0) a = 1
    const first = w.balls[1].mode !== 'free' ? 0 : 1
    for (const id of [first, 1 - first] as BallId[]) this.acts[id]!.draw(p, this.sets[id], w.balls[id], a)
  }
}

class Hero {
  private q = new Squish()
  private t = Math.random() * 5
  private lookX = 0; private lookY = 0
  private blink = 0; private next = 2
  private pain = 0
  private hush = 0
  private droop = 0

  reset(): void { this.q.clear(); this.pain = this.hush = this.droop = 0 }

  event(e: SimEvent, w: World, id: BallId): void {
    if (e.type === 'launch') { if (e.ball === id) this.q.knock(e.dx, e.dy, -0.42); else this.q.knock(e.dx, e.dy, -0.24) }
    else if (e.type === 'clash') this.q.knock(e.dx, e.dy, -0.5)
    else if ((e.type === 'land' || e.type === 'bounce') && e.ball === id) { const nx = e.type === 'bounce' ? e.nx : 0, ny = e.type === 'bounce' ? e.ny : -1; this.q.knock(nx, ny, -clamp(e.speed / 2600, 0.05, 0.4)) }
    else if (e.type === 'jump' && e.ball === id) this.q.knock(0, 1, 0.22)
    else if (e.type === 'hit' && e.by === id) this.q.knock(e.dx, e.dy, -0.3)
    else if (e.type === 'hurt' && e.ball === id) { this.pain = 1; this.q.knock(e.dx, e.dy, -0.4) }
    else if (e.type === 'recharge' && e.ball === id && w.balls[id].mode === 'free') this.q.knock(0, 1, 0.05)
  }

  update(w: World, b: Ball, dt: number): void {
    this.t += dt
    const o = w.balls[b.id === 0 ? 1 : 0], v = Math.hypot(b.vx, b.vy)
    if (b.mode !== 'free' && v > 300) this.q.aim(b.vx / v, b.vy / v, clamp((v - 300) / 7000, 0, 0.24))
    else this.q.aim(0, 1, 0.012 * Math.sin(this.t * 2.1 + b.id * 1.7)) // breathing
    this.q.step(w.freeze > 0 ? dt * 0.15 : dt)
    // They watch danger first, then each other.
    let tx = o.x - b.x, ty = o.y - b.y, near = 1e9
    for (const e of w.enemies) if (e.act === 'windup' || e.act === 'attack' || e.act === 'listen') { const d = Math.hypot(e.x - b.x, e.y - b.y); if (d < near && d < 700) { near = d; tx = e.x - b.x; ty = e.y - b.y } }
    if (b.mode !== 'free' && v > 1) { tx = b.vx; ty = b.vy }
    const l = Math.hypot(tx, ty) || 1
    this.lookX = ease(this.lookX, (tx / l) * 6.5, 11, dt); this.lookY = ease(this.lookY, (ty / l) * 5 - 1, 11, dt)
    this.next -= dt
    if (this.next < 0) { this.blink = 0.13; this.next = 1.8 + Math.random() * 3.6 }
    this.blink = Math.max(0, this.blink - dt)
    this.pain = Math.max(0, this.pain - dt * 2.4)
    this.hush = ease(this.hush, b.charges < 1 && !b.down ? 1 : 0, 14, dt)
    this.droop = ease(this.droop, b.down ? 1 : 0, 6, dt)
  }

  draw(p: FullPainter, s: Set, b: Ball, a: number): void {
    if (b.inv > 0 && b.inv < 0.97 && Math.floor(b.inv * 12) % 2 === 0) return
    const x = lerp(b.px, b.x, a), y = lerp(b.py, b.y, a) + this.droop * 5, q = this.q, turn = Math.atan2(q.ay, q.ax), an = lerp(b.pangle, b.angle, a)
    const along = q.along * (1 + this.droop * 0.12), across = q.across * (1 - this.droop * 0.2)
    if (b.mode === 'hot') p.glow(x, y, 86, 0xffc27a, 0.3 * clamp01(1.3 - b.modeT))
    if (b.parryT > 0) p.ring(x, y, R + 12, 2.6, 0xfff0d0, 0.9)
    p.sprite(s.body, x, y, along, across, turn)
    // Spent: the strength has gone out of the rubber until it touches something again.
    const dull = Math.max(this.hush * 0.62, this.droop)
    if (dull > 0.02) p.sprite(s.dull, x, y, along, across, turn, dull)
    p.sprite(s.seam, x, y, q.reach(1, 0), q.reach(0, 1), an, 0.9)
    p.sprite(s.light, x, y, q.reach(1, 0), q.reach(0, 1), 0, 1 - dull * 0.6)
    // The eye slides over the ball as if it were painted on the front of it; the pupil goes a little further.
    const wx = q.reach(1, 0), wy = q.reach(0, 1), ex = x + this.lookX * 0.95 * wx, ey = y + this.lookY * 0.95 * wy, side = clamp(1 - Math.abs(this.lookX) * 0.018, 0.8, 1)
    if (this.pain > 0.05) { p.sprite(s.wince, ex, ey, this.lookX < 0 ? 1 : -1, 1); return }
    const open = (this.blink > 0 && b.mode === 'free' ? 0 : 1) * (b.mode === 'seek' ? 0.58 : b.mode === 'hot' ? 1.1 : 1) * (1 - this.droop * 0.72)
    if (open < 0.12) { p.sprite(s.lid, ex, ey + 5); return }
    p.sprite(s.eye, ex, ey, side * wx, open * wy)
    p.sprite(s.pupil, ex + this.lookX * 0.62, ey + this.lookY * 0.62, (b.mode === 'hot' ? 0.72 : 1) * side, (b.mode === 'hot' ? 0.72 : 1) * Math.min(1, open * 1.1))
  }
}
