// The wisp: hovers, dodges one straight launch, then needs a moment. Hit it again in that moment,
// bank a ball so that it does not see it coming, or catch it between both balls.

import { castCircle, clearPath } from './collide.ts'
import { aiming, askTurn, attack, faceTo, pickSide, rest, setAct, staggerEnemy, targetOf, toward, turnsOf, windup, type Kind } from './enemy-core.ts'
import { strikeBalls } from './enemy-hurt.ts'
import { define, num } from '../tuning.ts'
import { easeOf } from './level.ts'
import { DT, other, type Enemy, type World } from './types.ts'

export const Wisp = define('Wisp', {
  health: num(19, 5, 200, 1, 'Health'),
  speed: num(300, 50, 1000, 10, 'Flying speed'),
  height: num(190, 40, 500, 10, 'Hovers this far above'),
  sees: num(0.17, 0.02, 0.6, 0.01, 'Dodges this early', 'Seconds before a launched ball would hit it'),
  react: num(0.06, 0, 0.4, 0.01, 'Reaction time', 'A launch from closer than this cannot be dodged'),
  dodge: num(640, 100, 1500, 20, 'Dodge speed'),
  tired: num(1.1, 0.1, 4, 0.05, 'Opening after a dodge'),
  windup: num(0.45, 0.2, 1.5, 0.01, 'Warning before a dive'),
  dive: num(760, 200, 1800, 20, 'Dive speed'),
  range: num(520, 150, 1000, 10, 'Dive range'),
  past: num(110, 0, 400, 10, 'Dives past the target by'),
  rest: num(1, 0.1, 3, 0.05, 'Opening after a dive'),
  cooldown: num(2.4, 0, 6, 0.1, 'Time between dives'),
})

function steer(e: Enemy, x: number, y: number, speed: number, grip: number): void {
  const dx = x - e.x, dy = y - e.y, d = Math.hypot(dx, dy) || 1, v = Math.min(speed, d * 3.5)
  e.vx = toward(e.vx, (dx / d) * v, grip * DT)
  e.vy = toward(e.vy, (dy / d) * v, grip * DT)
}

/** Slips sideways out of the way of a ball that is about to hit it. */
function dodge(w: World, e: Enemy): boolean {
  for (const b of w.balls) {
    const p = w.balls[other(b.id)]
    // Both strikes at once come from two sides, and a banked ball from where it does not look.
    if (b.mode === 'free' || b.modeT < Wisp.react || b.walls > 0 || b.chain > 0) continue
    if (b.mode === 'seek' && p.mode === 'seek') continue
    const rx = e.x - b.x, ry = e.y - b.y, v = Math.hypot(b.vx, b.vy)
    if (v < 300) continue
    const dx = b.vx / v, dy = b.vy / v, along = rx * dx + ry * dy
    if (along < 0 || along > v * Wisp.sees + e.r + b.r) continue
    const miss = ry * dx - rx * dy // signed distance from the ball's line
    if (Math.abs(miss) > e.r + b.r * 1.5) continue
    // Away from the line on the side it is already on, unless there is no room there.
    let s = miss >= 0 ? 1 : -1
    if (castCircle(w.solids, e.x, e.y, -dy * s, dx * s, e.r, 110) < 90 && castCircle(w.solids, e.x, e.y, dy * s, -dx * s, e.r, 110) > 90) s = -s
    const nx = -dy * s, ny = dx * s
    rest(e, Wisp.tired, Math.max(e.ai.cool, Wisp.tired * 0.8))
    e.vx = nx * Wisp.dodge
    e.vy = ny * Wisp.dodge
    e.ai.slip = 0.16
    e.ai.ready = 0
    e.ai.thrown = 0
    w.events.push({ type: 'dodge', enemy: e.id, kind: 'wisp', x: e.x, y: e.y, dx: nx, dy: ny })
    return true
  }
  return false
}

export const wisp: Kind = {
  r: 24, weight: 0.8, flies: true, stagger: 1.1,
  hp: () => Wisp.health,
  setup(w, e) { e.ai.bob = w.rand() * 6; e.ai.cool = 1.6 + w.rand() * 0.8; e.ai.dx = 1; e.ai.dy = 0; e.ai.len = 0; e.ai.run = 0; e.ai.ready = 1 },
  think(w, e) {
    const a = e.ai, t = targetOf(w, e)
    if (e.act === 'windup') {
      if (!a.locked && dodge(w, e)) return // from then on it has made up its mind
      const l = Math.hypot(e.aimX - e.x, e.aimY - e.y) || 1
      if (t && aiming(e)) { e.aimX = t.x; e.aimY = t.y; faceTo(e, t.x) }
      // Draws back a little, away from where it will go.
      e.vx = toward(e.vx, (-(e.aimX - e.x) / l) * 70, 900 * DT)
      e.vy = toward(e.vy, (-(e.aimY - e.y) / l) * 70, 900 * DT)
      if (e.actT >= e.actDur) {
        a.dx = (e.aimX - e.x) / l
        a.dy = (e.aimY - e.y) / l
        a.len = l + Wisp.past
        a.run = 0
        attack(w, e, a.len / (Wisp.dive * easeOf(w).pace), a.dx, a.dy)
      }
      return
    }
    if (e.act === 'attack') {
      a.run += Wisp.dive * easeOf(w).pace * DT
      if (a.wall && a.wall === -Math.sign(a.dx) && Math.abs(a.dx) > 0.7) { staggerEnemy(w, e, 1); a.cool = Wisp.cooldown; return }
      if (a.floor || a.skim) { a.skim = 1; a.dy = Math.min(a.dy, -0.12) } // skims along the floor instead of stopping in it
      e.vx = a.dx * Wisp.dive * easeOf(w).pace
      e.vy = a.dy * Wisp.dive * easeOf(w).pace
      if (strikeBalls(w, e, wisp, e.x, e.y, e.r, a.dx, a.dy)) return
      if (a.run >= a.len) rest(e, Wisp.rest, Wisp.cooldown * (0.8 + w.rand() * 0.4))
      return
    }
    a.ready = 1
    a.bob += DT
    a.skim = 0
    if (e.act !== 'move') setAct(e, 'move')
    if (dodge(w, e)) return
    const bob = Math.sin(a.bob * 2.4) * 16
    if (!t || !a.awake) { steer(e, e.homeX + Math.sin(a.bob * 0.7) * 60, e.homeY + bob, Wisp.speed * 0.4, 500); return }
    faceTo(e, t.x)
    pickSide(w, e, t)
    // Keep a little distance from the other flyers.
    let gx = t.x + a.side * 230, gy = t.y - Wisp.height + bob
    for (const o of w.enemies) {
      if (o === e || o.kind !== 'wisp' || o.act === 'dead') continue
      const dx = e.x - o.x, dy = e.y - o.y, d = Math.hypot(dx, dy)
      if (d < 130) { gx += ((dx || e.id - o.id) / (d || 1)) * 120; gy += (dy / (d || 1)) * 60 }
    }
    gx = Math.max(w.bounds.x0 + 60, Math.min(w.bounds.x1 - 60, gx))
    gy = Math.max(w.bounds.y0 + 60, gy)
    steer(e, gx, gy, Wisp.speed * (turnsOf(w).hurry ? 1.4 : 1), 1100)
    if (a.wall && Math.abs(gx - e.x) > 40) a.blocked += DT
    else a.blocked = Math.max(0, a.blocked - DT)
    const d = Math.hypot(t.x - e.x, t.y - e.y)
    if (askTurn(w, e, d < Wisp.range && d > 110 && clearPath(w.solids, e.x, e.y, t.x, t.y, 12))) { e.aimX = t.x; e.aimY = t.y; windup(w, e, Wisp.windup) }
  },
}
