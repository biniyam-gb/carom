// What all the ideas in the lab share: keys, the course, bodies that fly, stick or roll, and drawing helpers.
// An idea is one small file part with its own rules for the two balls. Everything else stays the same,
// so what is compared is the idea and nothing else.

import type { Painter } from '../gfx/api.ts'
import { C } from '../palette.ts'
import { climbOn } from '../sim/balls.ts'
import { castCircle, moveCircle, slide, touch, type Contact } from '../sim/collide.ts'
import { hitstop } from '../sim/combat.ts'
import { hitEnemy } from '../sim/enemies.ts'
import type { Room } from '../sim/room.ts'
import { DT, other, type Ball, type BallId, type Enemy, type Solid, type SolidKind, type World } from '../sim/types.ts'

/** One press each. left, right and up are the only keys that say "while held", and only one idea uses them. */
export interface Keys { f: boolean; j: boolean; d: boolean; k: boolean; space: boolean; left: boolean; right: boolean; up: boolean; down: boolean }
export const noKeys = (): Keys => ({ f: false, j: false, d: false, k: false, space: false, left: false, right: false, up: false, down: false })

export interface Idea<S = any> {
  name: string
  how: string // one or two plain sentences
  keys: [string, string][] // what is printed on the key, what it does
  start(w: World): S
  step(w: World, s: S, k: Keys): void
  draw?(p: Painter, w: World, s: S, a: number): void
}
export const idea = <S>(i: Idea<S>): Idea<S> => i

// --- the course --------------------------------------------------------------------------

let id = 0
function poly(kind: SolidKind, ...pts: number[]): Solid {
  const xs = pts.filter((_, i) => i % 2 === 0), ys = pts.filter((_, i) => i % 2 === 1)
  return { id: ++id, kind, pts, x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys), on: true, hp: 1 }
}
const box = (x0: number, y0: number, x1: number, y1: number, kind: SolidKind = 'solid'): Solid => poly(kind, x0, y0, x1, y0, x1, y1, x0, y1)
export const END = 6300

export function course(): Room {
  id = 0
  const DEEP = 700, TOP = -1500, floor = (x0: number, x1: number, y = 0): Solid => box(x0, y, x1, DEEP)
  return {
    bounds: { x0: -200, y0: TOP, x1: END, y1: 420 }, spawn: { x: 300, y: -4 },
    solids: [
      box(-400, TOP - 200, 0, DEEP), box(END - 200, TOP - 200, END + 200, DEEP), box(-400, TOP - 200, END + 200, TOP),
      floor(0, 1400), floor(1680, 2600), floor(2600, 3400, -130), floor(3400, 4300, -470), floor(4300, END),
      box(900, -190, 1140, -162, 'ledge'), box(3700, -720, 3980, -692, 'ledge'), box(5000, -210, 5260, -182, 'ledge'),
      box(5820, -120, 5960, 0),
    ],
    enemies: [{ kind: 'dummy', x: 760, y: -40 }, { kind: 'dummy', x: 1020, y: -250 }, { kind: 'dummy', x: 2150, y: -40 }, { kind: 'dummy', x: 3000, y: -170 }, { kind: 'ram', x: 5250, y: -40 }, { kind: 'spitter', x: 5890, y: -160 }],
    bells: [], signs: [],
    checkpoints: [{ x: 1800, y: 0 }, { x: 2720, y: -130 }, { x: 3520, y: -470 }, { x: 4460, y: 0 }],
  }
}

// --- bodies ------------------------------------------------------------------------------

export const mate = (w: World, b: Ball): Ball => w.balls[other(b.id)]
export const dist = (a: Ball, b: Ball): number => Math.hypot(a.x - b.x, a.y - b.y)
export const sideOf = (from: { x: number }, to: { x: number }, or = 1): 1 | -1 => ((Math.sign(to.x - from.x) || or) as 1 | -1)

/** What a ball touches or almost touches, or null. */
export const beside = (w: World, b: Ball, extra = 4): Contact | null => touch(w.solids, b.x, b.y, b.r + extra, 8)

/** Throws a ball: from now on it hurts what it meets and cannot be hurt. */
export function send(w: World, b: Ball, vx: number, vy: number, power = 0.4): void {
  b.vx = vx; b.vy = vy
  b.mode = 'hot'
  b.modeT = 0
  b.parryT = 0.25
  b.grounded = false
  b.climb = 0
  b.touched = false
  b.power = power
  b.from.x = b.x; b.from.y = b.y
  b.spin = vx / b.r
  const v = Math.hypot(vx, vy) || 1
  w.events.push({ type: 'launch', ball: b.id, x: b.x, y: b.y, dx: vx / v, dy: vy / v, speed: v, power, rally: 1 })
  hitstop(w, 0.025)
}

export function calm(b: Ball): void { b.mode = 'free'; b.modeT = 0; b.parryT = 0 }

/** Going steeply up right beside a wall also counts as running up it, so it goes over the edge at the top. */
function hug(w: World, b: Ball): void {
  if (b.climb || b.vy > -200 || Math.abs(b.vx) > -b.vy) return
  const c = touch(w.solids, b.x, b.y, b.r + 6)
  if (c && Math.abs(c.nx) > 0.9 && b.vx * c.nx < 120) { b.climb = -Math.sign(c.nx) * 320; b.vx = 0 }
}

/** Flies until it touches something, and holds on there. True in the step it lands. A steep flight runs up a wall and over its edge. */
export function flyAndStick(w: World, b: Ball, gravity: number, pass?: (c: Contact) => boolean): boolean {
  hug(w, b)
  climbOn(w, b)
  b.vy += gravity * DT
  let stuck = false
  moveCircle(w.solids, b, (c, into) => {
    if (pass?.(c)) { slide(b, c, into); return }
    if (Math.abs(c.nx) > 0.9 && b.vy < -200 && -b.vy > 0.8 * into) { slide(b, c, into); b.climb = -Math.sign(c.nx) * 320; return }
    if (stuck) return
    stuck = true
    b.gnx = c.nx; b.gny = c.ny
    w.events.push({ type: 'land', ball: b.id, x: c.x, y: c.y, speed: Math.max(260, into) })
    b.vx = b.vy = b.spin = 0
    return false
  })
  if (stuck) { b.grounded = b.gny < -0.6; calm(b) }
  return stuck
}

/** Falls and rests on the ground without rolling. True while it stands on something. */
export function settle(w: World, b: Ball, gravity = 2400): boolean {
  const was = b.grounded, fall = b.vy
  hug(w, b)
  climbOn(w, b)
  b.vy = Math.min(b.vy + gravity * DT, 1500)
  b.grounded = false
  moveCircle(w.solids, b, (c, into) => {
    if (Math.abs(c.nx) > 0.9 && b.vy < -200 && -b.vy > 0.8 * into) { slide(b, c, into); b.climb = -Math.sign(c.nx) * 320; return }
    slide(b, c, into)
    if (c.ny < -0.6) {
      b.grounded = true
      b.gnx = c.nx; b.gny = c.ny
      if (!was && into > 120) w.events.push({ type: 'land', ball: b.id, x: c.x, y: c.y, speed: fall })
    }
  })
  if (b.grounded) { b.vx *= 0.8; if (Math.abs(b.vx) < 12) b.vx = 0; b.airT = 0; if (b.mode === 'hot' && b.modeT > 0.05) calm(b) } else b.airT += DT
  b.spin = b.vx / b.r
  return b.grounded
}

/** Hurts whoever a ball touches. Returns the first one hit. */
export function hurtFoes(w: World, b: Ball, dmg: number, size = 0.4, reach = 1.3): Enemy | null {
  const v = Math.hypot(b.vx, b.vy) || 1
  for (const e of w.enemies) {
    if (e.act === 'dead' || e.act === 'spawn' || e.hitBy[b.id] > 0 || Math.hypot(e.x - b.x, e.y - b.y) > e.r + b.r * reach) continue
    const how = hitEnemy(w, e, { by: b.id, x: (b.x + e.x) / 2, y: (b.y + e.y) / 2, dx: b.vx / v, dy: b.vy / v, dmg, size, chain: 0, clash: false })
    if (how === 'miss') continue
    e.hitBy[b.id] = 0.28
    hitstop(w, 0.045 + size * 0.05)
    return e
  }
  return null
}

/** Hurts everyone on the line between two points: whoever is caught between the balls. */
export function crush(w: World, x0: number, y0: number, x1: number, y1: number, dmg: number, wide = 34, quiet = false): number {
  const dx = x1 - x0, dy = y1 - y0, l2 = dx * dx + dy * dy || 1
  let n = 0
  for (const e of w.enemies) {
    if (e.act === 'dead' || e.act === 'spawn') continue
    const t = Math.max(0, Math.min(1, ((e.x - x0) * dx + (e.y - y0) * dy) / l2))
    if (Math.hypot(e.x - x0 - dx * t, e.y - y0 - dy * t) > e.r + wide) continue
    const how = hitEnemy(w, e, { by: 0, x: e.x, y: e.y, dx: 0, dy: -1, dmg, size: 1, chain: n, clash: true })
    e.hitBy[0] = e.hitBy[1] = 0.3
    if (how === 'hit' || how === 'kill') n++
  }
  if (quiet) w.events.push({ type: 'move', name: 'shock', ball: -1, x: (x0 + x1) / 2, y: (y0 + y1) / 2, dx: 0, dy: -1, n })
  else w.events.push({ type: 'clash', x: (x0 + x1) / 2, y: (y0 + y1) / 2, dx: dx / Math.sqrt(l2), dy: dy / Math.sqrt(l2), hits: n })
  hitstop(w, n ? 0.12 : 0.05)
  return n
}

/** Remembers a press for a moment, so one that comes slightly early still counts. */
export class Early {
  t = 0
  press(): void { this.t = 0.14 }
  step(): void { this.t = Math.max(0, this.t - DT) }
  /** True once, if there was a press. */
  take(): boolean { const was = this.t > 0; this.t = 0; return was }
  get on(): boolean { return this.t > 0 }
}

/** Is there ground to stand on below this place, not too far down? */
export const ground = (w: World, x: number, y: number, down = 420): boolean => castCircle(w.solids, x, y, 0, 1, 20, down + 40) < down

export const denied = (w: World, ball: BallId): void => { w.events.push({ type: 'denied', ball, what: 'strike' }) }

// --- drawing -----------------------------------------------------------------------------

export const tone = (b: BallId): number => (b === 0 ? C.ink : C.chalk)
export const at = (b: Ball, a: number): { x: number; y: number } => ({ x: b.px + (b.x - b.px) * a, y: b.py + (b.y - b.py) * a })

/** The band or rope between the two. */
export function band(p: Painter, w: World, a: number, width = 6): void {
  const u = at(w.balls[0], a), v = at(w.balls[1], a)
  p.line(u.x, u.y, v.x, v.y, width + 4, C.chalk, 0.75)
  p.line(u.x, u.y, v.x, v.y, width, C.ink, 0.95)
}

const probe = { x: 0, y: 0, vx: 0, vy: 0, r: 24 }
/** Dots along the way something would fly, up to the first thing it touches. */
export function arc(p: Painter, w: World, x: number, y: number, vx: number, vy: number, g: number, color: number, alpha = 0.7, steps = 130): void {
  const m = probe
  m.x = x; m.y = y; m.vx = vx; m.vy = vy
  let hit = false, i = 0
  for (; i < steps && !hit; i++) {
    if (i % 6 === 4) dot(p, m.x, m.y, color, Math.min(1, alpha * 1.5) * (1 - (i / steps) * 0.35))
    m.vy += g * DT
    moveCircle(w.solids, m, () => { if (i > 4) hit = true; return false })
  }
  if (hit) { p.ring(m.x, m.y, 18, 9, color === C.ink ? C.chalk : C.ink, alpha * 0.8); p.ring(m.x, m.y, 17, 5, color, 1) }
}
export function dot(p: Painter, x: number, y: number, color: number, alpha: number, r = 6): void {
  p.circle(x, y, r + 2, color === C.ink ? C.chalk : C.ink, alpha * 0.8)
  p.circle(x, y, r, color, alpha)
}
export function arrow(p: Painter, x: number, y: number, dx: number, dy: number, from: number, to: number, color: number, alpha = 1): void {
  const back = color === C.ink ? C.chalk : C.ink, x1 = x + dx * to, y1 = y + dy * to
  for (const [w, c] of [[9, back], [5, color]] as const) {
    p.line(x + dx * from, y + dy * from, x1, y1, w, c, alpha)
    for (const s of [2.5, -2.5]) { const cos = Math.cos(s), sin = Math.sin(s); p.line(x1, y1, x1 + (dx * cos - dy * sin) * 17, y1 + (dx * sin + dy * cos) * 17, w, c, alpha) }
  }
}
