// The shell: slow, plated on its front and top. Hit it from behind, bank a ball off a wall, catch it
// between both balls, or parry its slam to throw it on its back.

import { DT, type Ball, type Enemy, type World } from './types.ts'
import { aiming, askTurn, attack, floorBelow, leapTo, prowl, rest, targetOf, turnsOf, wander, windup, type Kind } from './enemy-core.ts'
import { Shell, strikeBalls } from './enemy-hurt.ts'

/** Finds ground for the slam to land on: under the target, or as far on the way there as it can reach. */
function landing(w: World, e: Enemy, t: Ball): boolean {
  const d = Math.max(-Shell.reach, Math.min(Shell.reach, t.x - e.x))
  for (let part = 1; part > 0.2; part -= 0.25) {
    const x = e.x + d * part, y = floorBelow(w.solids, x, Math.max(t.y, e.y - 330), 700)
    if (y < Infinity && Math.abs(d * part) > 50) { e.aimX = x; e.aimY = y; return true }
  }
  return false
}

export const shell: Kind = {
  r: 38, weight: 1.6, flies: false, stagger: 1,
  hp: () => Shell.health,
  setup(_w, e) { e.armor = 1; e.ai.turnT = 0; e.ai.crack = 0 },
  think(w, e) {
    const a = e.ai, t = targetOf(w, e)
    e.armor = 1 // whatever opened it is over once it thinks again
    if (e.act === 'windup') {
      a.go = 0
      a.grip = 900
      if (t && aiming(e) && (t.x - e.x) * e.face > 0) landing(w, e, t)
      if (e.actT >= e.actDur) leap(w, e)
      return
    }
    if (e.act === 'attack') {
      if (!e.grounded || e.actT < 0.08) {
        const l = Math.hypot(e.vx, e.vy) || 1
        if (strikeBalls(w, e, shell, e.x, e.y, e.r, e.vx / l, e.vy / l)) return
        // Came down somewhere odd, such as wedged between walls: never stay in the air for ever.
        if (e.actT > 3) rest(e, Shell.rest, Shell.cooldown)
        return
      }
      slam(w, e)
      return
    }
    if (!t || !a.awake) { wander(w, e, Shell.walk * 0.5); return }
    // Too slow to walk round anyone: it stays on its side, and needs time to notice that you changed yours.
    a.side = e.x >= t.x ? 1 : -1
    a.blocked = 0
    const speed = Shell.walk * (turnsOf(w).hurry ? 1.8 : 1)
    prowl(w, e, t, 110, 260, speed)
    const want = t.x > e.x ? 1 : -1
    if (want === e.face || Math.abs(t.x - e.x) < 12) a.turnT = 0
    else if ((a.turnT += DT) > Shell.turn) { e.face = want; a.turnT = 0 }
    const d = Math.abs(t.x - e.x), high = e.y - t.y
    // When it has been quiet it also leaps just to get closer.
    const inReach = e.grounded && want === e.face && d > 50 && d < (turnsOf(w).hurry ? 1000 : Shell.reach + 60) && high < 340 && high > -500
    if (askTurn(w, e, inReach && landing(w, e, t))) windup(w, e, Shell.windup, e.x + e.face * e.r * 0.6, e.y - e.r * 0.6)
  },
}

function leap(w: World, e: Enemy): void {
  const T = leapTo(e, e.aimX, e.aimY, Shell.leap), l = Math.hypot(e.vx, e.vy) || 1
  attack(w, e, T, e.vx / l, e.vy / l)
}

/** The landing. A second attack event, pointing down, marks the moment for sound and dust. */
function slam(w: World, e: Enemy): void {
  w.events.push({ type: 'attack', enemy: e.id, kind: 'shell', x: e.x, y: e.y + e.r, dx: 0, dy: 1 })
  // A low, wide circle: balls on the ground nearby are caught, whoever jumped is above it.
  if (strikeBalls(w, e, shell, e.x, e.y + e.r * 0.6, Shell.shock, 0, 0)) return
  e.vx = 0
  rest(e, Shell.rest, Shell.cooldown * (0.8 + w.rand() * 0.4))
}
