// The spitter and its shots. Rooted and patient: it teaches the parry, because the easiest way
// to beat it is to send its own shot back.

import { reach, threaten } from './combat.ts'
import { clearPath, hazardAt, touch } from './collide.ts'
import { aiming, askTurn, attack, faceTo, rest, setAct, targetOf, turnsOf, windup, type Kind } from './enemy-core.ts'
import { causeOf, takeHit } from './enemy-hurt.ts'
import { define, num } from '../tuning.ts'
import { easeOf } from './level.ts'
import { DT, type Enemy, type EnemyKind, type Shot, type World } from './types.ts'

export const Spitter = define('Spitter', {
  health: num(24, 5, 200, 1, 'Health'),
  windup: num(0.5, 0.2, 1.5, 0.01, 'Warning before a shot'),
  range: num(720, 200, 1500, 20, 'Range'),
  speed: num(360, 100, 1200, 10, 'Shot speed'),
  size: num(14, 5, 40, 1, 'Shot size'),
  rest: num(0.8, 0.1, 3, 0.05, 'Opening after a shot'),
  cooldown: num(1.3, 0, 6, 0.1, 'Time between shots'),
  back: num(1200, 300, 3000, 50, 'Speed of a returned shot'),
  backDamage: num(30, 1, 100, 1, 'Damage of a returned shot'),
  homing: num(7, 0, 30, 0.5, 'Returned shots turn', 'How sharply they follow whoever fired them. 0 flies straight'),
})

export const spitter: Kind = {
  r: 32, weight: 1.35, flies: false, stagger: 1.1,
  hp: () => Spitter.health,
  think(w, e) {
    const t = targetOf(w, e)
    e.ai.go = 0
    e.ai.grip = 1600
    if (e.act === 'windup') {
      if (t && aiming(e)) { e.aimX = t.x; e.aimY = t.y; faceTo(e, t.x) }
      if (e.actT >= e.actDur) spit(w, e)
      return
    }
    if (e.act === 'attack') {
      if (e.actT >= e.actDur) rest(e, Spitter.rest, Spitter.cooldown * (0.85 + w.rand() * 0.4))
      return
    }
    if (e.act !== 'idle') setAct(e, 'idle')
    if (!t || !e.ai.awake) return
    faceTo(e, t.x)
    const d = Math.hypot(t.x - e.x, t.y - e.y)
    // A shot from the edge of the screen is slow enough to be seen coming, so when it is quiet that is fair too.
    const sees = d < Spitter.range * (turnsOf(w).hurry ? 1.8 : 1) && clearPath(w.solids, e.x, e.y, t.x, t.y, 8)
    if (askTurn(w, e, sees && e.grounded)) {
      e.aimX = t.x
      e.aimY = t.y
      windup(w, e, Spitter.windup, e.x + ((t.x - e.x) / (d || 1)) * e.r, e.y + ((t.y - e.y) / (d || 1)) * e.r)
    }
  },
}

function spit(w: World, e: Enemy): void {
  const l = Math.hypot(e.aimX - e.x, e.aimY - e.y)
  const dx = l > 1 ? (e.aimX - e.x) / l : e.face, dy = l > 1 ? (e.aimY - e.y) / l : 0
  const x = e.x + dx * e.r * 0.8, y = e.y + dy * e.r * 0.8
  attack(w, e, 0.18, dx, dy, x, y)
  w.shots.push({
    id: w.nextId++, x, y, px: x, py: y, vx: dx * Spitter.speed * easeOf(w).pace, vy: dy * Spitter.speed * easeOf(w).pace,
    r: Spitter.size, from: e.id, side: 'enemy', life: 6, dmg: Spitter.backDamage,
  })
}

// --- shots -------------------------------------------------------------------------------

function gone(w: World, s: Shot, dx: number, dy: number): void {
  s.life = 0
  w.events.push({ type: 'shotGone', x: s.x, y: s.y, dx, dy, side: s.side })
}

/** Flight, terrain, balls while it belongs to an enemy, enemies once it was sent back. */
export function moveShots(w: World, kinds: Record<EnemyKind, Kind>): void {
  if (!w.shots.length) return
  for (const s of w.shots) {
    s.px = s.x
    s.py = s.y
    s.life -= DT
    if (s.life <= 0) { gone(w, s, 0, -1); continue }
    if (s.side === 'player') follow(w, s)
    s.x += s.vx * DT
    s.y += s.vy * DT
    const v = Math.hypot(s.vx, s.vy) || 1, dx = s.vx / v, dy = s.vy / v
    // Smaller against terrain than it looks, so that it does not die on the floor it skims.
    const wall = touch(w.solids, s.x, s.y, s.r * 0.6) ?? hazardAt(w.solids, s.x, s.y, s.r * 0.4)
    if (wall) { gone(w, s, wall.nx, wall.ny); continue }
    if (s.x < w.bounds.x0 - 200 || s.x > w.bounds.x1 + 200 || s.y < w.bounds.y0 - 400 || s.y > w.bounds.y1 + 100) { s.life = 0; continue }
    if (s.side === 'enemy') againstBalls(w, s, dx, dy)
    else againstEnemies(w, s, dx, dy, kinds)
  }
  let n = 0
  for (const s of w.shots) if (s.life > 0) w.shots[n++] = s
  w.shots.length = n
}

function againstBalls(w: World, s: Shot, dx: number, dy: number): void {
  for (const b of w.balls) {
    if (Math.hypot(b.x - s.x, b.y - s.y) > s.r + reach(b)) continue
    const how = threaten(w, b.id, { x: s.x, y: s.y, dx, dy, cause: causeOf('spitter'), what: 'shot' })
    if (how === 'safe') continue
    if (how !== 'parry') { gone(w, s, -dx, -dy); return }
    // Back to whoever fired it. If that one is gone, simply back the way it came.
    const o = w.enemies.find((e) => e.id === s.from && e.act !== 'dead')
    let bx = -dx, by = -dy
    if (o) { const l = Math.hypot(o.x - s.x, o.y - s.y) || 1; bx = (o.x - s.x) / l; by = (o.y - s.y) / l }
    s.side = 'player'
    s.vx = bx * Spitter.back
    s.vy = by * Spitter.back
    s.life = 3
    return
  }
}

/** Turns a returned shot a little towards its owner. */
function follow(w: World, s: Shot): void {
  const o = w.enemies.find((e) => e.id === s.from && e.act !== 'dead')
  if (!o) return
  const v = Math.hypot(s.vx, s.vy), here = Math.atan2(s.vy, s.vx)
  let turn = Math.atan2(o.y - s.y, o.x - s.x) - here
  if (turn > Math.PI) turn -= 2 * Math.PI
  if (turn < -Math.PI) turn += 2 * Math.PI
  const most = Spitter.homing * DT, a = here + Math.max(-most, Math.min(most, turn))
  s.vx = Math.cos(a) * v
  s.vy = Math.sin(a) * v
}

function againstEnemies(w: World, s: Shot, dx: number, dy: number, kinds: Record<EnemyKind, Kind>): void {
  for (const e of w.enemies) {
    if (e.act === 'dead' || e.act === 'spawn' || Math.hypot(e.x - s.x, e.y - s.y) > e.r + s.r * 1.4) continue
    const nx = s.x - e.x, ny = s.y - e.y, l = Math.hypot(nx, ny) || 1
    const how = takeHit(w, e, kinds[e.kind], { by: -1, x: e.x + (nx / l) * e.r, y: e.y + (ny / l) * e.r, dx, dy, dmg: s.dmg, size: 0.9, chain: 0, clash: false })
    if (how === 'miss') continue
    gone(w, s, -dx, -dy)
    return
  }
}
