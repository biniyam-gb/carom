// The ram: walks, lowers its head, charges in a straight line. Launch a ball into the charge to throw
// it back, jump over it to hit its back, or let it run into a wall or over an edge.

import { clearPath } from './collide.ts'
import { aiming, askTurn, attack, climb, faceTo, groundBetween, pickSide, prowl, rest, staggerEnemy, targetOf, turnsOf, wander, windup, type Kind } from './enemy-core.ts'
import { strikeBalls } from './enemy-hurt.ts'
import { define, num } from '../tuning.ts'
import { easeOf } from './level.ts'

export const Ram = define('Ram', {
  health: num(38, 5, 200, 1, 'Health'),
  walk: num(170, 20, 600, 10, 'Walking speed'),
  windup: num(0.48, 0.2, 1.5, 0.01, 'Warning before a charge'),
  speed: num(680, 200, 1600, 20, 'Charge speed'),
  far: num(700, 200, 1500, 20, 'Longest charge'),
  past: num(170, 0, 600, 10, 'Runs past the target by'),
  rest: num(0.85, 0.1, 3, 0.05, 'Opening after a charge'),
  dizzy: num(1.4, 0.2, 4, 0.1, 'Dizzy after hitting a wall'),
  cooldown: num(1.2, 0, 6, 0.1, 'Time between charges'),
})

export const ram: Kind = {
  r: 34, weight: 1.15, flies: false, stagger: 1,
  hp: () => Ram.health,
  setup(_w, e) { e.ai.dir = 1; e.ai.run = 0; e.ai.len = 0 },
  think(w, e) {
    const a = e.ai, t = targetOf(w, e)
    if (e.act === 'windup') {
      if (t && aiming(e)) { faceTo(e, t.x); a.len = Math.min(Ram.far, Math.max(260, Math.abs(t.x - e.x) + Ram.past)) }
      a.dir = e.face
      e.aimX = e.x + a.dir * a.len
      e.aimY = e.y
      a.go = -a.dir * 55 // leans back before it goes
      a.grip = 900
      if (e.actT >= e.actDur) { a.run = 0; attack(w, e, a.len / (Ram.speed * easeOf(w).pace) + 0.12, a.dir, 0) }
      return
    }
    if (e.act === 'attack') {
      a.go = a.dir * Ram.speed * easeOf(w).pace
      a.grip = 5200
      a.run += Math.abs(e.x - e.px)
      if (strikeBalls(w, e, ram, e.x, e.y, e.r * 0.95, a.dir, 0)) return
      if (a.wall === -a.dir && e.actT > 0.05) {
        // Head first into the wall: its own fault, and a present for the player.
        e.vx = -a.dir * 230
        e.vy = -230
        e.grounded = false
        staggerEnemy(w, e, Ram.dizzy)
        a.cool = Ram.cooldown
      } else if (a.run >= a.len || e.actT > e.actDur + 0.35) rest(e, Ram.rest, Ram.cooldown * (0.8 + w.rand() * 0.4))
      return
    }
    if (!t || !a.awake) { wander(w, e, Ram.walk * 0.4); return }
    // Trots when it is left behind, so running away does not end the fight.
    const pace = Ram.walk * (turnsOf(w).hurry || Math.abs(t.x - e.x) > 560 ? 2 : 1)
    if (climb(w, e, t, pace)) { faceTo(e, t.x); return }
    pickSide(w, e, t)
    prowl(w, e, t, 210, 400, pace)
    faceTo(e, t.x)
    const dx = t.x - e.x, d = Math.abs(dx)
    const level = t.y - e.y < 70 && e.y - t.y < 190
    // Up close it first makes room, unless it cannot or it has been quiet for too long.
    const inReach = e.grounded && level && d < Ram.far - 60 && (d > 130 || a.blocked > 0.2 || turnsOf(w).hurry) &&
      clearPath(w.solids, e.x, e.y - 6, t.x, t.y - 6, 14) && groundBetween(w, e.x, t.x, e.y)
    if (askTurn(w, e, inReach)) { a.len = Math.min(Ram.far, d + Ram.past); a.dir = e.face; windup(w, e, Ram.windup, e.x + e.face * e.r, e.y) }
  },
}
