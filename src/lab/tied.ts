// Ideas in which the two are tied together: one holds on, and the other can only move around it.

import { touch, type Contact } from '../sim/collide.ts'
import { hitstop } from '../sim/combat.ts'
import { C } from '../palette.ts'
import { DT, type Ball, type BallId, type World } from '../sim/types.ts'
import { Early, arc, arrow, at, band, beside, calm, crush, denied, dot, flyAndStick, hurtFoes, idea, mate, tone, type Idea } from './kit.ts'

interface Tie {
  hold: BallId | -1 // who holds on, -1: both let go and flying
  th: number // direction from the holder to the other
  dir: 1 | -1 // 1: clockwise on screen
  len: number; full: number
  speed: number // radians a second
  rest: number // a short stop where the swinging ball touched something
  seen: number // seconds since it touched, and where
  tx: number; ty: number
  chain: number
  snap: number // seconds left of pulling together
  moving: boolean
  far: number // how far round this swing has gone
  reach: number // how far the legs stretch in this step, 1 = not at all
  early: [Early, Early]
}

const tie = (w: World, len: number, speed: number): Tie => {
  const [a, b] = w.balls
  // Both on the ground, at full length, Ink holding.
  b.x = b.px = a.x + len; b.y = b.py = a.y
  for (const c of w.balls) { c.vx = c.vy = 0; calm(c) }
  return { hold: 0, th: 0, dir: -1, len, full: len, speed, rest: 0, seen: 9, tx: 0, ty: 0, chain: 0, snap: 0, moving: true, far: 0, reach: 1, early: [new Early(), new Early()] }
}

/** Solid ground for a swinging ball. Ledges only stop it on the way down. */
const bump = (w: World, x: number, y: number, r: number, vy: number): Contact | null => touch(w.solids, x, y, r, vy > 0 ? 10 : -1)

/** Turns the free ball a little further round the one that holds. Returns what stopped it. */
function turn(w: World, s: Tie, speed: number): Contact | null {
  const h = w.balls[s.hold as BallId], b = mate(w, h), th = s.th + s.dir * speed * DT
  // The legs stretch evenly over the half turn, when a longer step was needed.
  const len = s.len * (1 + (s.reach - 1) * Math.min(1, s.far / 2.6)), x = h.x + Math.cos(th) * len, y = h.y + Math.sin(th) * len
  b.vx = (x - b.x) / DT; b.vy = (y - b.y) / DT
  const c = bump(w, x, y, b.r - 1, b.vy)
  // Already touching something at the start is fine as long as it moves out of it, never further in.
  if (c && c.depth > (bump(w, b.x, b.y, b.r - 1, b.vy)?.depth ?? 0) + 0.02) return c
  s.th = th
  s.far += speed * DT
  b.x = x; b.y = y
  b.spin = s.dir * 9
  return null
}

/** Which way round is free, looking a little ahead. The way it was already going wins, otherwise the one that goes up. */
function freeWay(w: World, s: Tie, want: 1 | -1 | 0): 1 | -1 {
  const h = w.balls[s.hold as BallId], b = mate(w, h)
  const blocked = (d: number): boolean => { for (const k of [0.16, 0.3]) { const th = s.th + d * k; if (bump(w, h.x + Math.cos(th) * s.len, h.y + Math.sin(th) * s.len, b.r - 3, d * Math.cos(th))) return true } return false }
  const up = Math.cos(s.th) < 0 ? 1 : -1 // turning this way first goes up
  const first = want || up
  return blocked(first) && !blocked(-first) ? (-first as 1 | -1) : first
}

/** Should the other ball be inside something, it is turned to the nearest place where it is not. */
function clearOf(w: World, s: Tie): void {
  const h = w.balls[s.hold as BallId], p = mate(w, h)
  const free = (th: number): boolean => { const c = touch(w.solids, h.x + Math.cos(th) * s.len, h.y + Math.sin(th) * s.len, p.r - 2); return !c || c.depth < 3 }
  for (let d = 0; d < Math.PI; d += 0.06) for (const k of [1, -1]) if (free(s.th + k * d)) {
    s.th += k * d
    p.x = h.x + Math.cos(s.th) * s.len; p.y = h.y + Math.sin(s.th) * s.len
    return
  }
}

/** How far the legs must stretch so that the step does not end in a hole. 1 when an ordinary step will do. */
function stretch(w: World, s: Tie): number {
  const h = w.balls[s.hold as BallId], p = mate(w, h)
  const lands = (reach: number): boolean => {
    for (let far = 0.1; far < 4.2; far += 0.05) {
      const th = s.th + s.dir * far, len = s.len * (1 + (reach - 1) * Math.min(1, far / 2.6)), x = h.x + Math.cos(th) * len, y = h.y + Math.sin(th) * len
      const c = bump(w, x, y, p.r - 2, s.dir * Math.cos(th))
      if (c && far > 0.4) return y < h.y + 70 || c.ny < -0.6
    }
    return false
  }
  for (let r = 1; r < 2.6; r += 0.1) if (lands(r)) return r
  return 1
}

/** The ball that was swinging holds on where it is, and its partner lets go. */
function grab(w: World, s: Tie, b: Ball, want: 1 | -1 | 0): void {
  const p = mate(w, b)
  s.hold = b.id
  b.vx = b.vy = b.spin = 0
  calm(b)
  s.th = Math.atan2(p.y - b.y, p.x - b.x)
  p.x = b.x + Math.cos(s.th) * s.len; p.y = b.y + Math.sin(s.th) * s.len
  s.far = 0
  s.rest = 0
  s.seen = 9
  clearOf(w, s)
  s.dir = freeWay(w, s, want)
  s.reach = 1
  p.mode = 'hot'; p.modeT = 0; p.parryT = 0.2
  w.events.push({ type: 'land', ball: b.id, x: b.x, y: b.y, speed: 420 }, { type: 'seek', ball: p.id, x: p.x, y: p.y, tx: b.x, ty: b.y, ghost: false })
}

/** Both let go: the pair flies the way it was turning. */
function fling(w: World, s: Tie, speed: number): void {
  const h = w.balls[s.hold as BallId], b = mate(w, h), tx = -Math.sin(s.th) * s.dir, ty = Math.cos(s.th) * s.dir
  for (const c of [h, b]) { c.vx = tx * speed; c.vy = ty * speed; c.mode = 'hot'; c.modeT = 0; c.parryT = 0.25 }
  s.hold = -1
  s.far = 0
  w.events.push({ type: 'launch', ball: b.id, x: b.x, y: b.y, dx: tx, dy: ty, speed, power: 0.7, rally: 1 })
  hitstop(w, 0.03)
}

/** The pair in the air, still turning. Whoever touches something first holds on. */
function flying(w: World, s: Tie, gravity: number): void {
  const [a, b] = w.balls, cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2, vx = a.vx, vy = a.vy + gravity * DT
  const th = Math.atan2(b.y - a.y, b.x - a.x) + s.dir * 7 * DT, nx = cx + vx * DT, ny = cy + vy * DT, half = s.len / 2
  s.far += DT
  a.x = nx - Math.cos(th) * half; a.y = ny - Math.sin(th) * half
  b.x = nx + Math.cos(th) * half; b.y = ny + Math.sin(th) * half
  for (const c of w.balls) { c.vx = vx; c.vy = vy; c.mode = 'hot'; c.modeT = 0; c.spin = s.dir * 12 }
  if (s.far < 0.02) return
  for (const c of w.balls) {
    const hit = bump(w, c.x, c.y, c.r, vy)
    if (!hit) continue
    c.x += hit.nx * hit.depth; c.y += hit.ny * hit.depth
    grab(w, s, c, s.dir)
    s.moving = true
    return
  }
}

const SWING = 6.2, STEP = 9.5, FLING = 1020, FALL = 1750

function wayOfFling(s: Tie): [number, number] { return [-Math.sin(s.th) * s.dir * FLING, Math.cos(s.th) * s.dir * FLING] }

export const swing: Idea = idea<Tie>({
  name: 'Swing',
  how: 'The ringed ball holds on, the other swings round it. When the swinging one touches something, press its key to hold on there.',
  keys: [['F', 'Ink grabs'], ['J', 'Chalk grabs'], ['Space', 'let go and fly']],
  start: (w) => tie(w, 150, SWING),
  step(w, s, k) {
    if (k.f) s.early[0].press()
    if (k.j) s.early[1].press()
    for (const e of s.early) e.step()
    s.seen += DT
    if (s.hold < 0) { flying(w, s, FALL); for (const b of w.balls) hurtFoes(w, b, 10, 0.5); return }
    const h = w.balls[s.hold as BallId], b = mate(w, h)
    // Both at once: the rope snaps short, and whoever is between them is caught.
    if (s.snap <= 0 && s.early[0].on && s.early[1].on && s.early[0].t + s.early[1].t > 0.16) { s.early[0].take(); s.early[1].take(); s.snap = 0.34; crush(w, h.x, h.y, b.x, b.y, 20, 46) }
    if (s.snap > 0) { s.snap -= DT; const f = s.snap / 0.34; s.len = s.full - (s.full - 60) * Math.sin(Math.min(1, Math.max(0, f)) * Math.PI); b.x = h.x + Math.cos(s.th) * s.len; b.y = h.y + Math.sin(s.th) * s.len; if (s.snap > 0) return }
    s.len = s.full
    if (k.space) { fling(w, s, FLING * (1 + 0.05 * Math.min(6, s.chain))); return }
    if (s.rest > 0) { s.rest -= DT; if (s.rest <= 0) { s.dir = -s.dir as 1 | -1; s.far = 0 } } else {
      b.mode = 'hot'
      const c = turn(w, s, s.speed * (1 + 0.09 * Math.min(6, s.chain)))
      if (c) {
        s.rest = 0.1
        s.seen = 0
        s.tx = b.x; s.ty = b.y
        b.vx = b.vy = b.spin = 0
        w.events.push({ type: 'bounce', ball: b.id, x: c.x, y: c.y, nx: c.nx, ny: c.ny, speed: 420, hot: false })
      }
    }
    if (s.early[b.id].on && s.seen < 0.17) {
      s.early[b.id].take()
      s.chain = s.seen < 0.09 ? s.chain + 1 : 0
      const way = s.rest > 0 ? s.dir : (-s.dir as 1 | -1)
      b.x = s.tx; b.y = s.ty
      grab(w, s, b, way)
      if (s.chain > 1) w.events.push({ type: 'rally', count: s.chain })
      return
    }
    if (s.early[b.id].t > 0 && s.early[b.id].t <= DT * 1.5) { s.chain = 0; denied(w, b.id) }
    if (hurtFoes(w, b, 8 + 2 * Math.min(6, s.chain), 0.35 + 0.1 * Math.min(6, s.chain))) s.chain++
  },
  draw(p, w, s, a) {
    if (s.hold >= 0) {
      const h = w.balls[s.hold as BallId]
      for (let i = 0; i < 40; i++) { const t = (i / 40) * Math.PI * 2; dot(p, h.x + Math.cos(t) * s.full, h.y + Math.sin(t) * s.full, tone(mate(w, h).id), 0.32, 3) }
      const [vx, vy] = wayOfFling(s), b = mate(w, h)
      if (s.rest <= 0) arrow(p, b.x, b.y, vx / FLING, vy / FLING, 40, 92, C.warn, 0.75)
      p.ring(h.x, h.y, 34, 4, C.good, 0.9)
    }
    band(p, w, a)
  },
})

export const stride: Idea = idea<Tie>({
  name: 'Stride',
  how: 'Tied together, each can only step over the other, half a turn at a time. The one behind steps forward, the one in front steps back.',
  keys: [['F', 'Ink steps over Chalk'], ['J', 'Chalk steps over Ink'], ['Space', 'mid-step: let go and fly']],
  start: (w) => { const s = tie(w, 155, STEP); s.moving = false; return s },
  step(w, s, k) {
    if (k.f) s.early[0].press()
    if (k.j) s.early[1].press()
    for (const e of s.early) e.step()
    if (s.hold < 0) { flying(w, s, FALL); if (s.hold as number >= 0) s.moving = true; for (const b of w.balls) hurtFoes(w, b, 10, 0.5); return }
    if (!s.moving) for (const id of [0, 1] as const) {
      if (!s.early[id].take()) continue
      grab(w, s, w.balls[id === 0 ? 1 : 0], 0)
      s.reach = stretch(w, s)
      s.moving = true
      return
    }
    if (!s.moving) return
    const b = mate(w, w.balls[s.hold as BallId])
    if (k.space) { fling(w, s, FLING); return }
    b.mode = 'hot'
    if (turn(w, s, s.speed) || s.far > 9) {
      s.moving = false
      b.vx = b.vy = b.spin = 0
      calm(b)
      const c = beside(w, b)
      w.events.push({ type: 'land', ball: b.id, x: c?.x ?? b.x, y: c?.y ?? b.y, speed: 480 })
    }
    hurtFoes(w, b, 11, 0.5)
  },
  draw(p, w, s, a) {
    if (s.hold >= 0 && !s.moving) for (const b of w.balls) {
      // The half turn each of them would make.
      const h = mate(w, b), th = Math.atan2(b.y - h.y, b.x - h.x), t: Tie = { ...s, hold: h.id, th }, d = t.dir = freeWay(w, t, 0), reach = stretch(w, t)
      for (let i = 1; i < 60; i++) {
        const g = th + d * i * 0.11, len = s.len * (1 + (reach - 1) * Math.min(1, (i * 0.11) / 2.6)), x = h.x + Math.cos(g) * len, y = h.y + Math.sin(g) * len
        if (i > 2 && bump(w, x, y, b.r - 2, d * Math.cos(g))) { p.ring(x, y, 15, 4, tone(b.id), 0.75); break }
        if (i % 2 === 0) dot(p, x, y, tone(b.id), 0.6)
      }
    } else if (s.hold >= 0) { const b = mate(w, w.balls[s.hold as BallId]), [vx, vy] = wayOfFling(s); arrow(p, b.x, b.y, vx / FLING, vy / FLING, 40, 92, C.warn, 0.75) }
    band(p, w, a)
  },
})

// --- hammer throw ------------------------------------------------------------------------

interface Hammer { x: number; y: number; th: number; dir: 1 | -1; out: BallId | -1; t: number; early: [Early, Early]; nx: number; ny: number }
const ARM = 74, TURN = 6.4, THROW = 1500

export const hammer: Idea = idea<Hammer>({
  name: 'Hammer throw',
  how: 'The two spin round each other. Let one go and it flies straight off, holds on where it lands, and pulls the other along.',
  keys: [['F', 'let Ink go'], ['J', 'let Chalk go']],
  start: (w) => { const [a, b] = w.balls; return { x: (a.x + b.x) / 2, y: a.y - ARM - 4, th: 0, dir: 1, out: -1, t: 0, early: [new Early(), new Early()], nx: 0, ny: -1 } },
  step(w, s, k) {
    if (k.f) s.early[0].press()
    if (k.j) s.early[1].press()
    for (const e of s.early) e.step()
    s.t += DT
    if (s.out >= 0) {
      const b = w.balls[s.out as BallId], p = mate(w, b), dx = b.x - p.x, dy = b.y - p.y, l = Math.hypot(dx, dy) || 1
      b.mode = 'hot'
      // Straight as a stone at first; only a very long throw begins to fall.
      const landed = s.t > 0.03 && flyAndStick(w, b, s.t > 0.55 ? 1500 : 0)
      if (s.t <= 0.03) { b.x += b.vx * DT; b.y += b.vy * DT }
      const pull = Math.min(l, THROW * 0.92 * DT)
      p.mode = 'hot'
      p.vx = (dx / l) * THROW; p.vy = (dy / l) * THROW
      if (l > ARM * 1.4) { p.x += (dx / l) * pull; p.y += (dy / l) * pull }
      hurtFoes(w, b, 12, 0.6); hurtFoes(w, p, 6, 0.2)
      if (landed) {
        s.x = b.x + b.gnx * (ARM + 6); s.y = b.y + b.gny * (ARM + 6)
        s.nx = b.gnx; s.ny = b.gny
        s.th = Math.atan2(b.y - s.y, b.x - s.x) - b.id * Math.PI
        s.dir = -s.dir as 1 | -1
        s.out = -1
        s.t = 0
      }
      return
    }
    s.th += s.dir * TURN * DT
    for (const b of w.balls) {
      const a = s.th + b.id * Math.PI, k2 = Math.min(1, s.t * 9), x = s.x + Math.cos(a) * ARM, y = s.y + Math.sin(a) * ARM
      b.vx = -Math.sin(a) * s.dir * TURN * ARM; b.vy = Math.cos(a) * s.dir * TURN * ARM
      b.x += (x - b.x) * k2; b.y += (y - b.y) * k2
      b.mode = 'hot'; b.parryT = 0
      b.spin = s.dir * 10
      hurtFoes(w, b, 6, 0.3)
    }
    for (const b of w.balls) {
      if (!s.early[b.id].take()) continue
      const a = s.th + b.id * Math.PI
      b.vx = -Math.sin(a) * s.dir * THROW; b.vy = Math.cos(a) * s.dir * THROW
      s.out = b.id
      s.t = 0
      w.events.push({ type: 'launch', ball: b.id, x: b.x, y: b.y, dx: b.vx / THROW, dy: b.vy / THROW, speed: THROW, power: 0.7, rally: 1 })
      hitstop(w, 0.035)
      return
    }
  },
  draw(p, w, s, a) {
    band(p, w, a)
    if (s.out >= 0) return
    for (const b of w.balls) { const t = s.th + b.id * Math.PI, dx = -Math.sin(t) * s.dir, dy = Math.cos(t) * s.dir, q = at(b, a); arrow(p, q.x, q.y, dx, dy, 36, 110, tone(b.id), 0.9); arc(p, w, b.x, b.y, dx * THROW, dy * THROW, 0, tone(b.id), 0.5, 60) }
  },
})

