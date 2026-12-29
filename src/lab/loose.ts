// Ideas in which the two are not tied, but only ever move by using each other.

import { separate } from '../sim/balls.ts'
import { castCircle } from '../sim/collide.ts'
import { hitstop } from '../sim/combat.ts'
import { C } from '../palette.ts'
import { DT, other, type Ball, type BallId, type World } from '../sim/types.ts'
import { Early, arc, arrow, at, band, beside, calm, crush, denied, dist, ground, hurtFoes, idea, mate, send, settle, sideOf, tone, type Idea } from './kit.ts'

const pair = (): [Early, Early] => [new Early(), new Early()]

// --- leapfrog ----------------------------------------------------------------------------

interface Frog { early: [Early, Early]; air: [number, number]; cling: [number, number] } // cling: holding on to a wall, which way it faces
const HOP_G = 2300
/** A hop over the partner: 125 above it, and down well beyond it. */
function hop(w: World, b: Ball, p: Ball): [number, number] {
  const side = sideOf(b, p), top = Math.min(b.y, p.y - 26) - 125, vy = -Math.sqrt(2 * HOP_G * Math.max(60, b.y - top))
  const t = -vy / HOP_G + Math.sqrt((2 * Math.max(10, p.y - top)) / HOP_G)
  // Over a hole it goes as far as it takes, up to twice the usual way.
  let far = 210
  if (!ground(w, p.x + side * far, top)) for (let d = 240; d <= 460; d += 20) if (ground(w, p.x + side * d, top)) { far = d + 24; break }
  return [Math.max(-1150, Math.min(1150, (p.x + side * far - b.x) / t)), vy]
}

export const leapfrog: Idea = idea<Frog>({
  name: 'Leapfrog',
  how: 'Each can only hop over the other. The one behind hops ahead, the one in front hops back. They hold on to walls, so they can climb over each other.',
  keys: [['F', 'Ink hops over Chalk'], ['J', 'Chalk hops over Ink']],
  start: () => ({ early: pair(), air: [2, 2], cling: [0, 0] }),
  step(w, s, k) {
    if (k.f) s.early[0].press()
    if (k.j) s.early[1].press()
    for (const b of w.balls) {
      s.early[b.id].step()
      const p = mate(w, b)
      if (s.early[b.id].on && (b.grounded || s.air[b.id] > 0)) {
        s.early[b.id].take()
        if (dist(b, p) > 900) { denied(w, b.id); continue }
        if (!b.grounded) s.air[b.id]--
        const [vx, vy] = hop(w, b, p)
        s.cling[b.id] = 0
        send(w, b, vx, vy, 0.45)
        // The one used as a post is pushed down a little.
        if (!p.grounded) p.vy = Math.max(p.vy, 60)
      }
    }
    for (const b of w.balls) {
      if (s.cling[b.id]) { b.vx = b.vy = 0; s.air[b.id] = 2 } else if (settle(w, b, HOP_G)) s.air[b.id] = 2
      else {
        // Hops into a wall: holds on there, as a post for the other one.
        const c = beside(w, b, 3)
        if (c && Math.abs(c.nx) > 0.9 && b.modeT > 0.06 && !b.climb && b.vy > -140) { s.cling[b.id] = c.nx; calm(b); w.events.push({ type: 'land', ball: b.id, x: c.x, y: c.y, speed: 380 }) }
      }
      if (b.mode === 'hot' && hurtFoes(w, b, 10, 0.45)) { b.vy = Math.min(b.vy, -420); s.air = [2, 2] }
      b.charges = b.grounded || s.air[b.id] > 0 ? 1 : 0
    }
    separate(w)
  },
  draw(p, w, s) {
    for (const b of w.balls) if (b.grounded || s.air[b.id] > 0) { const [vx, vy] = hop(w, b, mate(w, b)); arc(p, w, b.x, b.y, vx, vy, HOP_G, tone(b.id), 0.6, 110) }
  },
})

// --- catch up ----------------------------------------------------------------------------

interface Catch { early: [Early, Early]; out: BallId | -1; left: number; wait: number; dash: { by: BallId; t: number; x: number; y: number } | null }
const TOSS: [number, number] = [760, -830], TOSS_G = 1750

export const catchUp: Idea = idea<Catch>({
  name: 'Catch up',
  how: 'Side by side, one kicks off the other and flies. Press for the one left behind and it is there, wherever the flyer is right now.',
  keys: [['F', 'together: Ink flies left. Apart: Ink joins'], ['J', 'together: Chalk flies right. Apart: Chalk joins']],
  start: (w) => { const [a, b] = w.balls; b.x = b.px = a.x + 54; return { early: pair(), out: -1, left: 3, wait: 0, dash: null } },
  step(w, s, k) {
    if (k.f) s.early[0].press()
    if (k.j) s.early[1].press()
    for (const e of s.early) e.step()
    const [a, b] = w.balls
    if (s.dash) {
      const g = s.dash, c = w.balls[g.by], p = mate(w, c), f = Math.min(1, (g.t += DT) / 0.09), side = c.id === 0 ? -1 : 1
      c.vx = (p.x - c.x) / DT; c.vy = (p.y - c.y) / DT
      c.x = g.x + (p.x + side * 27 - g.x) * f; c.y = g.y + (p.y - g.y) * f
      c.mode = 'hot'
      hurtFoes(w, c, 12, 0.6)
      if (f < 1) return
      // Together again, for a moment weightless, so there is time for the next one.
      const m = p.x
      p.x = m - side * 27; c.x = m + side * 27
      for (const q of w.balls) { q.vx = 0; q.vy = 0; calm(q); q.guard = 0.2; q.grounded = false }
      s.out = -1; s.dash = null; s.wait = 0.2
      return
    }
    for (const id of [0, 1] as const) {
      if (!s.early[id].on) continue
      const c = w.balls[id], p = mate(w, c)
      if (s.out === -1) {
        if (s.left <= 0) { if (s.early[id].take()) denied(w, id); continue }
        s.early[id].take()
        s.left--
        s.out = id
        s.wait = 0
        send(w, c, (id === 0 ? -1 : 1) * TOSS[0], TOSS[1], 0.5)
        return
      }
      s.early[id].take()
      // Either of them can close the distance: the one that stayed goes to the flyer, or the flyer comes home.
      s.dash = { by: id, t: 0, x: c.x, y: c.y }
      w.events.push({ type: 'seek', ball: id, x: c.x, y: c.y, tx: p.x, ty: p.y, ghost: true })
      return
    }
    if (s.wait > 0) { s.wait -= DT; if (!beside(w, a, 3) && !beside(w, b, 3)) return }
    let ground = false
    for (const c of w.balls) {
      const flies = c.id === s.out, on = settle(w, c, flies ? TOSS_G : 2300)
      ground ||= on
      if (flies && c.mode === 'hot' && hurtFoes(w, c, 10, 0.45)) { c.vx *= -0.35; c.vy = -380 }
    }
    if (s.out === -1 && (a.grounded || b.grounded)) s.left = 3
    if (s.out === -1 && a.grounded && b.grounded && dist(a, b) > 60) { const d = (dist(a, b) - 54) * 0.2 * sideOf(a, b); a.x += d / 2; b.x -= d / 2 }
    a.charges = b.charges = s.left > 0 || s.out !== -1 ? 1 : 0
  },
  draw(p, w, s, a) {
    if (s.out === -1) { if (s.left > 0) for (const b of w.balls) arc(p, w, b.x, b.y, (b.id === 0 ? -1 : 1) * TOSS[0], TOSS[1], TOSS_G, tone(b.id), 0.65, 150); return }
    const u = at(w.balls[other(s.out as BallId)], a), v = at(w.balls[s.out as BallId], a), l = Math.hypot(v.x - u.x, v.y - u.y) || 1
    if (l > 80) arrow(p, u.x, u.y, (v.x - u.x) / l, (v.y - u.y) / l, 38, l - 36, tone(other(s.out as BallId)), 0.4)
  },
})

// --- seesaw ------------------------------------------------------------------------------

interface Saw { early: [Early, Early]; slam: BallId | -1; from: number }
const SAW_G = 2300, BASE = 150, MOST = 620
const lift = (fall: number): number => Math.min(MOST, BASE + fall * 1.12)
/** The one that is thrown goes over the one that slammed, higher and further the further that one fell. */
function thrown(b: Ball, p: Ball, fall: number): [number, number] {
  // Thrown to the same height above the one that slammed, also from further down.
  const up = lift(fall) + Math.max(0, p.y - b.y < 0 ? b.y - p.y : 0), vy = -Math.sqrt(2 * SAW_G * up), t = (-2 * vy) / SAW_G
  return [Math.max(-1300, Math.min(1300, (p.x + sideOf(b, p) * (190 + fall * 0.55) - b.x) / t)), vy]
}

export const seesaw: Idea = idea<Saw>({
  name: 'Seesaw',
  how: 'One slams down and the other is thrown up and over it. The higher the fall, the higher the throw, so take turns to build it up.',
  keys: [['F', 'Ink slams, Chalk flies over it'], ['J', 'Chalk slams, Ink flies over it']],
  start: () => ({ early: pair(), slam: -1, from: 0 }),
  step(w, s, k) {
    if (k.f) s.early[0].press()
    if (k.j) s.early[1].press()
    for (const e of s.early) e.step()
    if (s.slam === -1) for (const id of [0, 1] as const) {
      const b = w.balls[id]
      if (!s.early[id].on) continue
      s.early[id].take()
      s.slam = id
      // How far it falls from here, not from where the press happens to end.
      s.from = b.grounded ? 0 : castCircle(w.solids, b.x, b.y, 0, 1, b.r * 0.9, 1400)
      if (b.grounded) { b.vy = -260; b.grounded = false }
      w.events.push({ type: 'jump', ball: id, x: b.x, y: b.y + b.r })
      break
    }
    for (const b of w.balls) {
      const slams = b.id === s.slam
      if (slams) { b.mode = 'hot'; b.vx = 0; if (b.vy > -60) b.vy = Math.max(b.vy, 1500) }
      const on = settle(w, b, slams ? 5200 : SAW_G)
      if (slams && hurtFoes(w, b, 12, 0.7)) b.vy = 900
      if (slams && on) {
        const p = mate(w, b)
        s.slam = -1
        calm(b)
        crush(w, b.x - 110, b.y + 10, b.x + 110, b.y + 10, 8 + s.from * 0.02, 20, true)
        if (p.grounded || p.y > b.y - 160) send(w, p, ...thrown(p, b, s.from), Math.min(1, s.from / 500))
      } else if (!slams && b.mode === 'hot' && hurtFoes(w, b, 10, 0.45)) b.vy = Math.min(b.vy, -300)
    }
    separate(w)
  },
  draw(p, w, s) {
    if (s.slam !== -1) return
    for (const b of w.balls) {
      const m = mate(w, b)
      if (!m.grounded) continue
      const fall = b.grounded ? 0 : castCircle(w.solids, b.x, b.y, 0, 1, b.r * 0.9, 1400), q = { ...b, y: b.y + fall } as Ball
      arc(p, w, m.x, m.y, ...thrown(m, q, fall), SAW_G, tone(b.id), 0.65, 170)
      if (!b.grounded) arrow(p, b.x, b.y, 0, 1, 34, Math.max(50, fall), tone(b.id), 0.45)
    }
  },
})

// --- pedal -------------------------------------------------------------------------------

interface Pedal { v: number; dir: 1 | -1; last: BallId | -1; idle: number; track: { x: number; y: number }[] } // track: where the front wheel has been, newest first
const GAP = 60, RUN = 1150
export const pedal: Idea = idea<Pedal>({
  name: 'Pedal',
  how: 'Two wheels of one machine. Take turns to run, faster and faster. The same key twice turns round: Ink to the left, Chalk to the right. With speed it runs up walls.',
  keys: [['F', 'push, twice: go left'], ['J', 'push, twice: go right'], ['Space', 'leap, further with speed']],
  start: (w) => { const [a, b] = w.balls; b.x = b.px = a.x + GAP; return { v: 0, dir: 1, last: -1, idle: 9, track: [{ x: b.x, y: b.y }, { x: a.x, y: a.y }] } },
  step(w, s, k) {
    const face = (d: 1 | -1): void => {
      if (d === s.dir) return
      // The other wheel is in front now, and the track runs from it back to the old front.
      const f = w.balls[d > 0 ? 1 : 0], o = mate(w, f)
      s.dir = d
      s.track = [{ x: f.x, y: f.y }, { x: o.x, y: o.y }]
      f.vy = Math.min(f.vy, o.vy); f.climb = 0
    }
    s.idle += DT
    for (const id of [0, 1] as const) {
      if (!(id === 0 ? k.f : k.j)) continue
      const own = id === 0 ? -1 : 1
      if (s.last === -1 || s.last === id) { face(own); s.v = own * Math.max(260, s.v * own) } // from a stand, or twice the same: off to its own side
      else s.v = Math.max(-RUN, Math.min(RUN, s.v + s.dir * 210))
      s.last = id
      s.idle = 0
      const c = w.balls[id]
      w.events.push({ type: 'bounce', ball: id, x: c.x, y: c.y + c.r, nx: 0, ny: -1, speed: 300 + Math.abs(s.v) * 0.5, hot: false })
    }
    if (s.idle > 0.4) s.v *= 1 - 1.5 * DT
    if (Math.abs(s.v) < 40 && s.idle > 0.5) { s.v = 0; s.last = -1 }
    const f = w.balls[s.dir > 0 ? 1 : 0], o = mate(w, f), fast = Math.abs(s.v) > 460
    if (k.space && (f.grounded || f.airT < 0.1)) { f.vy = -(780 + Math.abs(s.v) * 0.3); f.grounded = false; f.airT = 1; w.events.push({ type: 'jump', ball: f.id, x: f.x, y: f.y + f.r }) }
    // Asked sideways only: in a corner the nearest thing is often the floor.
    const against = castCircle(w.solids, f.x, f.y - 3, s.dir, 0, f.r * 0.9, 12) < 7
    if (against && Math.abs(s.v) > 380 && f.vy > -300) {
      // Into a wall with speed: up it goes, as high as the speed allows.
      f.vy = -Math.abs(s.v) * 1.15
      f.grounded = false
      s.v *= 0.72
    }
    if (!f.climb) f.vx = against ? 0 : s.v
    settle(w, f, 2100)
    if (against && f.grounded) s.v *= 1 - 5 * DT
    // The back wheel rolls along the front one's track.
    const t0 = s.track[0]!
    if (Math.hypot(f.x - t0.x, f.y - t0.y) > 5) { s.track.unshift({ x: f.x, y: f.y }); if (s.track.length > 40) s.track.pop() }
    let left = GAP, px = f.x, py = f.y, bx = px, by = py
    for (const q of s.track) { const d = Math.hypot(q.x - px, q.y - py); if (d >= left && d > 0) { bx = px + ((q.x - px) * left) / d; by = py + ((q.y - py) * left) / d; left = 0; break } left -= d; px = bx = q.x; py = by = q.y }
    o.vx = (bx - o.x) / DT; o.vy = (by - o.y) / DT
    o.x = bx; o.y = by
    o.grounded = f.grounded; o.spin = o.vx / o.r
    for (const c of w.balls) { c.mode = fast ? 'hot' : 'free'; if (fast) hurtFoes(w, c, 5 + Math.abs(s.v) / 110, Math.abs(s.v) / 1200) }
  },
  draw(p, w, s, a) {
    band(p, w, a, 8)
    const [u, v] = [at(w.balls[0], a), at(w.balls[1], a)], x = (u.x + v.x) / 2, y = Math.min(u.y, v.y) - 62, n = Math.min(1, Math.abs(s.v) / RUN)
    p.line(x - 50, y, x + 50, y, 9, C.chalk, 0.8)
    if (n > 0.02) { p.line(x - 48, y, x - 48 + 96 * n, y, 5, n > 0.4 ? C.danger : C.ink, 1); arrow(p, x, y - 22, s.dir, 0, 0, 34, C.ink, 0.8) }
  },
})

// --- together ----------------------------------------------------------------------------

interface Whole { apart: boolean; face: 1 | -1; out: number; dash: { by: BallId; t: number; x: number; y: number } | null; coyote: number; jump: Early; spin: number; air: boolean }
export const together: Idea = idea<Whole>({
  name: 'Together',
  how: 'Joined, they run and jump. Throw Chalk, up too, and it stays there. Then Ink can fly to it and jump on from there. Apart, neither can take a step.',
  keys: [['A D', 'run'], ['Space', 'jump'], ['J', 'throw Chalk, again: call it back'], ['W', 'held: throw it up'], ['F', 'Ink flies to Chalk']],
  start: (w) => { const [a, b] = w.balls; b.x = b.px = a.x; b.y = b.py = a.y - 40; return { apart: false, face: 1, out: 0, dash: null, coyote: 0, jump: new Early(), spin: 0, air: true } },
  step(w, s, k) {
    const [a, b] = w.balls
    if (k.space) s.jump.press()
    s.jump.step()
    s.spin += DT * 5
    if (s.dash) {
      const g = s.dash, c = w.balls[g.by], p = mate(w, c), f = Math.min(1, (g.t += DT) / 0.1)
      c.vx = (p.x - g.x) / 0.1; c.vy = (p.y - g.y) / 0.1
      c.x = g.x + (p.x - g.x) * f; c.y = g.y + (p.y - g.y) * f
      c.mode = 'hot'
      hurtFoes(w, c, 14, 0.7)
      if (f < 1) return
      s.dash = null; s.apart = false; s.air = true
      a.x = b.x; a.y = b.y
      a.vx = 0; a.vy = -260
      a.grounded = false; a.guard = 0.25
      s.coyote = 0.4 // time for a jump right out of the catch
      calm(a)
      hitstop(w, 0.03)
      return
    }
    if (s.apart) {
      settle(w, a, 2300)
      a.vx *= 0.9
      s.out += DT
      if (s.out < 0.36 && b.mode === 'hot') {
        // Straight ahead, and it stays where it hits something.
        const v = Math.hypot(b.vx, b.vy) || 1, ux = b.vx / v, uy = b.vy / v, c = castCircle(w.solids, b.x, b.y, ux, uy, b.r * 0.9, v * DT + 2)
        if (c < v * DT) { b.x += ux * Math.max(0, c - 1); b.y += uy * Math.max(0, c - 1); b.vx = b.vy = 0; calm(b); w.events.push({ type: 'land', ball: 1, x: b.x, y: b.y, speed: 700 }) } else { b.x += b.vx * DT; b.y += b.vy * DT }
        hurtFoes(w, b, 12, 0.6)
      } else { if (b.mode === 'hot') calm(b); b.vx = b.vy = 0; if (Math.floor(s.out * 6) !== Math.floor((s.out - DT) * 6)) hurtFoes(w, b, 4, 0.2) }
      if (k.f || k.j) { const by: BallId = k.f ? 0 : 1, c = w.balls[by], p = mate(w, c); s.dash = { by, t: 0, x: c.x, y: c.y }; w.events.push({ type: 'seek', ball: by, x: c.x, y: c.y, tx: p.x, ty: p.y, ghost: true }) }
      return
    }
    const want = (k.right ? 1 : 0) - (k.left ? 1 : 0)
    if (want) s.face = want as 1 | -1
    const v = a.vx + Math.max(-1, Math.min(1, want * 470 - a.vx)) * Math.min(Math.abs(want * 470 - a.vx), (a.grounded ? 5200 : 3400) * DT)
    s.coyote = a.grounded ? 0.1 : Math.max(0, s.coyote - DT)
    if (s.coyote > 0 && s.jump.take()) { a.vy = -830; a.grounded = false; s.coyote = 0; w.events.push({ type: 'jump', ball: 0, x: a.x, y: a.y + a.r }) }
    a.vx = v
    settle(w, a, a.vy < 0 ? 1950 : 2700)
    if (a.grounded) a.vx = v
    // Chalk rides along on Ink's shoulder.
    b.vx = a.vx; b.vy = a.vy
    b.x = a.x - s.face * 30; b.y = a.y - 34 + Math.sin(s.spin) * 3
    b.spin = a.spin
    if (k.j) {
      s.apart = true; s.out = 0
      b.x = a.x; b.y = a.y - 4
      const side = k.up && !k.left && !k.right ? 0.25 : k.up ? 0.7 : 1, up = k.up ? -Math.sqrt(1 - side * side) : 0
      send(w, b, s.face * 1400 * side, 1400 * up, 0.6)
      a.vx = -s.face * 120
    }
    if (k.f) denied(w, 0)
  },
  draw(p, w, s, a) {
    if (!s.apart) return
    const u = at(w.balls[0], a), v = at(w.balls[1], a)
    for (let i = 1; i < 10; i++) p.circle(u.x + ((v.x - u.x) * i) / 10, u.y + ((v.y - u.y) * i) / 10, 3, C.chalk, 0.6)
  },
})
