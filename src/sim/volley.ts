// Volleyball: another set of rules for the strike, to be compared with the others (Movement > Launch direction).
//
// Which ball is pressed decides the side: Ink always sends Chalk to the right, Chalk always sends Ink to
// the left. When it is pressed decides the height, by what the partner is doing at that moment:
//
//   on the ground   push    a short hop, for getting along
//   rising          high    up and over
//   at the top      flat    straight and fast, the strongest
//   falling         smash   down into the ground, but only out of its own jump. A ball that is merely coming
//                           down at the end of a flight carries on in an ordinary arc
//   just struck     tap     hardly anything: hammering the buttons gets nobody anywhere
//
// The same shot is the same every time. What happens after it still is rubber: it bounces and rolls.

import { define, num } from '../tuning.ts'
import { castCircle, clearPath, touch } from './collide.ts'
import { hitstop } from './combat.ts'
import { Hits, Move, give, growRally } from './balls.ts'
import { heat, say } from './moves.ts'
import { DT, type Ball, type BallId, type Shot5, type World } from './types.ts'

export const Volley = define('Volleyball', {
  top: num(270, 60, 700, 10, 'Top of the jump', 'Slower than this up or down counts as being at the top. Higher makes the flat shot easier'),
  soon: num(0.24, 0, 0.8, 0.02, 'Too soon', 'Seconds after a hit in which another one is only a tap'),
  pushX: num(720, 100, 2500, 10, 'Push: speed'), pushY: num(420, 0, 1500, 10, 'Push: lift'),
  highX: num(560, 100, 2500, 10, 'High: speed'), highY: num(1130, 0, 2000, 10, 'High: lift'),
  flatX: num(1620, 100, 3000, 10, 'Flat: speed'), flatY: num(150, 0, 1000, 10, 'Flat: lift'),
  smashX: num(820, 100, 2500, 10, 'Smash: speed'), smashY: num(1300, 0, 2500, 10, 'Smash: down'),
  tapX: num(430, 50, 1500, 10, 'Tap: speed'), tapY: num(260, 0, 1000, 10, 'Tap: lift'),
})
const MIGHT: Record<Shot5, number> = { push: 0.6, tap: 0.4, high: 0.9, flat: 1.4, smash: 1.8 }
const AIM = (5 * Math.PI) / 180

/** What a strike would be right now, by what the partner is doing. */
export function shotFor(p: Ball): Shot5 {
  if (p.mode === 'hot' && p.modeT < Volley.soon) return 'tap'
  if (p.grounded) return 'push'
  return p.vy < -Volley.top ? 'high' : p.vy <= Volley.top ? 'flat' : p.jumped ? 'smash' : 'push'
}

const out = { x: 0, y: 0 }
/** The speed a shot gives. A flat one turns up to five degrees to meet an enemy, and the aiming line shows it. */
export function shotSpeed(w: World, by: BallId, p: { x: number; y: number }, shot: Shot5): typeof out {
  const side = by === 0 ? 1 : -1, V = Volley
  const [vx, vy] = shot === 'push' ? [V.pushX, -V.pushY] : shot === 'tap' ? [V.tapX, -V.tapY] : shot === 'high' ? [V.highX, -V.highY] : shot === 'flat' ? [V.flatX, -V.flatY] : [V.smashX, V.smashY]
  out.x = vx * side
  out.y = vy
  if (shot !== 'flat' || !w.assist.aim) return out
  const v = Math.hypot(vx, vy), here = Math.atan2(vy, vx)
  let best = AIM
  for (const e of w.enemies) {
    if (e.act === 'dead' || e.act === 'spawn' || e.act === 'sleep') continue
    const ex = (e.x - p.x) * side, ey = e.y - p.y, d = Math.hypot(ex, ey)
    if (ex < 40 || d > 1000) continue
    const t = d / v, turn = Math.atan2(ey - 0.5 * Move.hotGravity * t * t, ex) - here
    if (Math.abs(turn) >= best || !clearPath(w.solids, p.x, p.y, e.x, e.y, 4)) continue
    best = Math.abs(turn)
    out.x = Math.cos(here + turn) * v * side
    out.y = Math.sin(here + turn) * v
  }
  return out
}

/** The striker sweeps round to the side it hits from. True once it is there. */
export function volleySeek(b: Ball, p: Ball): boolean {
  const k = b.seek, side = b.id === 0 ? 1 : -1, shot = k.shot
  const time = Math.min(0.2, 0.06 + k.length / 7000), f = Math.min(1, (b.modeT + DT) / time)
  // From below for a high one, from above for a smash, otherwise from behind.
  const tx = p.x - side * (shot === 'high' || shot === 'smash' ? 34 : 48), ty = p.y + (shot === 'high' ? 36 : shot === 'smash' ? -36 : 0)
  // Already on the far side: over the partner's head rather than through it.
  const round = (k.sx - tx) * side > 10 ? Math.sin(f * Math.PI) * -64 : 0
  const x = k.sx + (tx - k.sx) * f, y = k.sy + (ty - k.sy) * f + round
  b.vx = (x - b.x) / DT; b.vy = (y - b.y) / DT
  b.x = x; b.y = y
  b.spin = b.vx / b.r
  return f >= 1
}

export function launchShot(w: World, a: Ball, p: Ball): void {
  const shot = a.seek.shot, side = a.id === 0 ? 1 : -1, v = shotSpeed(w, a.id, p, shot), speed = Math.hypot(v.x, v.y)
  w.rally.dry++
  growRally(w, a.id, 1)
  heat(w, p)
  p.vx = v.x; p.vy = v.y
  p.spin = p.vx / p.r
  p.might = MIGHT[shot]
  p.jumped = false // from here on it flies because it was struck
  p.power = shot === 'flat' || shot === 'smash' ? 1 : shot === 'high' ? 0.5 : 0.15
  p.slam = shot === 'smash'
  if (shot === 'push' || shot === 'tap') p.parryT *= 0.6
  if (w.rally.dry <= Move.tire) give(w, p)
  // The striker takes its partner's place, or stays right there if a wall is behind it.
  if (touch(w.solids, a.x, a.y, a.r * 0.95)) { a.x = p.x; a.y = p.y }
  a.mode = 'free'
  a.modeT = 0
  a.guard = 0.22
  // It follows a little, but never over an edge it was not sent across.
  const ground = (x: number): boolean => castCircle(w.solids, x, a.y, 0, 1, a.r * 0.8, 420) < 400
  a.vx = !ground(a.x) || (ground(a.x + side * 70) && ground(a.x + side * 140)) ? side * 210 : 0
  a.vy = shot === 'smash' ? -520 : -270
  a.grounded = false
  a.airT = 1
  w.fresh = { by: a.id, t: w.t, sx: a.seek.sx, sy: a.seek.sy }
  w.events.push({ type: 'launch', ball: p.id, x: (a.x + p.x) / 2, y: (a.y + p.y) / 2, dx: v.x / speed, dy: v.y / speed, speed, power: p.power, rally: w.rally.count })
  if (shot === 'smash') say(w, 'stomp', a.id, a.x, a.y, 0, -1)
  hitstop(w, Hits.launchStop * (0.6 + p.power * 0.9))
}
