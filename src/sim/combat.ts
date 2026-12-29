// What happens to a ball when an attack reaches it, and the shared effects of a hit on time.

import { define, num } from '../tuning.ts'
import { other, type Ball, type BallId, type World } from './types.ts'

export const Rules = define('Rules', {
  pips: num(0, -3, 6, 1, 'Extra health per ball', 'On top of what the difficulty gives. Applies after a retry'),
  mercy: num(1.2, 0, 3, 0.1, 'Mercy after a hit', 'Seconds in which a hurt ball cannot be hurt again'),
  hurtSize: num(0.78, 0.4, 1.2, 0.02, 'Hurt size', 'How much of a resting ball can be hit. Below 1 forgives near misses'),
  parrySize: num(1.5, 1, 2.5, 0.05, 'Parry reach', 'How far beyond its size a freshly launched ball catches attacks'),
  parryWindow: num(0.24, 0.05, 0.6, 0.01, 'Parry window', 'Seconds after a launch in which an attack is sent back'),
  parryHeal: num(1, 0, 3, 1, 'Health for a parry', 'Given to whichever ball has less'),
  wakeHits: num(3, 1, 8, 1, 'Hits to wake a downed ball'),
  hitstop: num(1, 0, 2, 0.05, 'Hitstop', 'Length of the short freeze on every impact'),
  retry: num(0.9, 0.3, 2, 0.05, 'Time to retry', 'Seconds from defeat to playing again'),
})

export interface Threat { x: number; y: number; dx: number; dy: number; cause: string; what: 'shot' | 'body' }

/** Freezes the world. A shorter freeze never cuts a longer one, and they never add up. */
export function hitstop(w: World, seconds: number): void { w.freeze = Math.max(w.freeze, seconds * Rules.hitstop) }

export function slowDown(w: World, scale: number, seconds: number): void {
  if (w.slow.t > 0 && scale > w.slow.scale) return
  w.slow.scale = scale
  w.slow.t = Math.max(w.slow.t, seconds)
}

/** How close an attack has to come to this ball: less than it looks when it can be hurt, more when it can parry. */
export const reach = (b: Ball): number => b.r * (b.parryT > 0 ? Rules.parrySize : b.mode === 'free' ? Rules.hurtSize : 1.1)

/** An attack touches a ball. Does everything on the ball's side and says how it went. */
export function threaten(w: World, id: BallId, a: Threat): 'parry' | 'deflect' | 'hurt' | 'safe' {
  const b = w.balls[id]
  if (b.parryT > 0) {
    b.parryT = 0
    w.events.push({ type: 'parry', ball: id, what: a.what, perfect: true, x: a.x, y: a.y, dx: -a.dx, dy: -a.dy })
    hitstop(w, 0.11)
    for (const c of w.balls) c.charges = Math.max(c.charges, 1)
    if (b.down) wake(w, id, 1)
    else heal(w, Rules.parryHeal)
    return 'parry'
  }
  if (b.mode !== 'free') {
    w.events.push({ type: 'parry', ball: id, what: a.what, perfect: false, x: a.x, y: a.y, dx: -a.dx, dy: -a.dy })
    hitstop(w, 0.03)
    return 'deflect'
  }
  if (b.down || b.inv > 0 || b.guard > 0 || w.over || w.assist.invincible) return 'safe'
  hurt(w, id, a.x, a.y, a.dx, a.dy, a.cause)
  b.vx = a.dx * 420
  b.vy = Math.min(a.dy * 300, 0) - 380
  b.grounded = false
  return 'hurt'
}

/** Takes one pip. The caller decides where the ball goes. */
export function hurt(w: World, id: BallId, x: number, y: number, dx: number, dy: number, cause: string): void {
  const b = w.balls[id]
  if (b.down || w.assist.invincible) return
  b.hp--
  b.inv = Rules.mercy
  w.events.push({ type: 'hurt', ball: id, x, y, dx, dy, hp: b.hp, cause })
  hitstop(w, 0.09)
  if (b.hp > 0) return
  b.down = true
  b.wake = 0
  b.mode = 'free'
  b.jumpBuf = b.strikeBuf = 0
  w.events.push({ type: 'down', ball: id, x: b.x, y: b.y, cause })
  if (w.balls[other(id)].down && !w.over) {
    w.over = { t: 0, cause: `${id === 0 ? 'Ink' : 'Chalk'} was hit by ${cause}` }
    w.events.push({ type: 'over', cause: w.over.cause })
    slowDown(w, 0.35, Rules.retry)
  }
}

/** Gives pips to whichever standing ball has fewer. */
export function heal(w: World, pips: number): void {
  for (let i = 0; i < pips; i++) {
    const b = [...w.balls].filter((c) => !c.down && c.hp < c.maxHp).sort((p, q) => p.hp - q.hp)[0]
    if (!b) return
    b.hp++
    w.events.push({ type: 'heal', ball: b.id, x: b.x, y: b.y, hp: b.hp })
  }
}

/** Brings a downed ball closer to getting up. 1 is all the way. */
export function wake(w: World, id: BallId, by: number): void {
  const b = w.balls[id]
  if (!b.down || w.over) return
  b.wake += by
  if (b.wake < 0.999) return
  b.down = false
  b.wake = 0
  b.hp = 1
  b.inv = Rules.mercy
  b.charges = Math.max(b.charges, 1)
  w.events.push({ type: 'wake', ball: id, x: b.x, y: b.y })
}
