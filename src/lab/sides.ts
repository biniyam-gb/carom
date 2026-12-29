// Fixed sides: Ink always knocks Chalk to the right, Chalk always knocks Ink to the left. The striker comes
// round to the correct side first, so a button always means the same direction, wherever the two are.

import { hazards, hitThings, moveBall, runTimers, separate } from '../sim/balls.ts'
import { C } from '../palette.ts'
import { DT, type BallId, type World } from '../sim/types.ts'
import { Early, arc, calm, crush, dist, ground, hurtFoes, idea, mate, noKeys, send, sideOf, type Idea } from './kit.ts'

interface Sides { go: { by: BallId; high: boolean; t: number; x: number; y: number } | null; dry: number; early: [Early, Early, Early, Early] }
const MOST = 5 // strikes in a row without landing or hitting anyone, so nobody can hover for good
const FLAT: [number, number] = [1130, -470], HIGH: [number, number] = [640, -1090], HOT = 1800

export const sides: Idea<Sides> = idea<Sides>({
  name: 'Fixed sides',
  how: 'Ink always knocks Chalk to the right. Chalk always knocks Ink to the left. Wherever they are, the striker comes round to the correct side first.',
  keys: [['F', 'Chalk flies right'], ['D', 'Chalk flies high right'], ['J', 'Ink flies left'], ['K', 'Ink flies high left']],
  start: () => ({ go: null, dry: 0, early: [new Early(), new Early(), new Early(), new Early()] }),
  step(w, s, k) {
    if (k.f) s.early[0].press(); if (k.d) s.early[1].press(); if (k.j) s.early[2].press(); if (k.k) s.early[3].press()
    for (const e of s.early) e.step()
    const [a, b] = w.balls
    const inkOn = s.early[0].on || s.early[1].on, chalkOn = s.early[2].on || s.early[3].on
    if (inkOn && chalkOn && (!s.go || s.go.t < 0.1)) {
      // Both at once: they meet in the middle and burst apart again.
      for (const e of s.early) e.take()
      s.go = null
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, d = sideOf(a, b)
      crush(w, a.x, a.y, b.x, b.y, 20, 40)
      a.x = mx - d * 28; b.x = mx + d * 28; a.y = b.y = my - 4
      send(w, a, -d * 700, -420, 1); send(w, b, d * 700, -420, 1)
      return
    }
    if (!s.go) for (const id of [0, 1] as const) {
      const flat = s.early[id * 2]!, high = s.early[id * 2 + 1]!
      if (!flat.on && !high.on) continue
      if (w.balls[id].down || s.dry >= MOST) continue // only too long in empty air stops it
      const up = high.take(); flat.take()
      const c = w.balls[id]
      s.go = { by: id, high: up, t: 0, x: c.x, y: c.y }
      c.mode = 'seek'; c.modeT = 0
      const p = mate(w, c)
      w.events.push({ type: 'seek', ball: id, x: c.x, y: c.y, tx: p.x, ty: p.y, ghost: false })
      break
    }
    if (s.go) {
      const g = s.go, c = w.balls[g.by], p = mate(w, c), side = g.by === 0 ? 1 : -1
      g.t += DT
      // Round to the far side in a quick curve, so the blow always comes from the same direction.
      const time = Math.min(0.24, 0.09 + dist(c, p) / 6000), f = Math.min(1, g.t / time), tx = p.x - side * 46, ty = p.y + (g.high ? 26 : 4)
      const over = (tx - g.x) * side > 0 ? 0 : Math.sin(f * Math.PI) * -70
      const nx = g.x + (tx - g.x) * f, ny = g.y + (ty - g.y) * f + over
      c.vx = (nx - c.x) / DT; c.vy = (ny - c.y) / DT; c.x = nx; c.y = ny
      p.vx = p.vy = 0
      hurtFoes(w, c, 5, 0.15)
      if (f < 1) return
      const [vx, vy] = g.high ? HIGH : FLAT
      send(w, p, vx * side, vy, 0.55)
      calm(c)
      c.vx = c.y > 0 || (ground(w, c.x + side * 150, c.y - 10) && ground(w, c.x + side * 80, c.y - 10)) ? side * 330 : 0; c.vy = -300; c.guard = 0.25; c.grounded = false
      s.dry++
      s.go = null
    }
    for (const c of w.balls) {
      const hits = w.events.length
      moveBall(w, c)
      if (c.grounded) s.dry = 0
      hitThings(w, c)
      for (let i = hits; i < w.events.length; i++) if (w.events[i]!.type === 'hit') s.dry = 0
    }
    separate(w)
    for (const c of w.balls) c.charges = s.dry >= MOST ? 0 : 1
  },
  draw(p, w, s) {
    if (s.go) return
    const [a, b] = w.balls
    if (s.dry < MOST) { arc(p, w, b.x, b.y, ...FLAT, HOT, C.ink, 0.7, 90); arc(p, w, b.x, b.y, ...HIGH, HOT, C.ink, 0.3, 150) }
    if (s.dry < MOST) { arc(p, w, a.x, a.y, -FLAT[0], FLAT[1], HOT, C.chalk, 0.7, 90); arc(p, w, a.x, a.y, -HIGH[0], HIGH[1], HOT, C.chalk, 0.3, 150) }
  },
})

/** The same rules inside the full game, where presses arrive as each ball's jump and strike. */
export function sidesRule(s: Sides): (w: World) => void {
  return (w) => {
    runTimers(w)
    const k = noKeys(), [a, b] = w.balls
    if (!a.down) { k.f = a.strikeBuf > 0; k.d = a.jumpBuf > 0 }
    if (!b.down) { k.j = b.strikeBuf > 0; k.k = b.jumpBuf > 0 }
    for (const c of w.balls) c.strikeBuf = c.jumpBuf = 0
    sides.step(w, s, k)
    for (const c of w.balls) { hazards(w, c); c.angle += c.spin * DT; if (c.down) c.charges = 0 }
  }
}
