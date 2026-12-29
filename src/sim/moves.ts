// The special moves. None has a button of its own: each comes from what the two balls are doing
// at the moment an ordinary jump or strike is pressed.
//
//   Stomp      strike from above: the striker bounces high, its partner slams the floor
//   Skip       jump as a launched ball touches the floor: it skims on, faster
//   Wall kick  jump as a launched ball touches a wall: it kicks off upwards
//   Drive      strike the same ball again before it lands: it goes straight through enemies
//   Twin leap  jump with both at once: both go twice as high
//   Whirl      clash during a rally of 4 or more: they spin round each other until one is let go

import { define, num } from '../tuning.ts'
import { bounce, moveCircle, touch } from './collide.ts'
import { Rules, hitstop } from './combat.ts'
import { hitEnemy } from './enemies.ts'
import { easeOf } from './level.ts'
import { DT, other, type Ball, type BallId, type MoveName, type World } from './types.ts'

export const Moves = define('Moves', {
  timing: num(0.1, 0.02, 0.4, 0.01, 'Timing', 'How late a jump may come after touching a floor or wall. Early ones are remembered anyway'),
  stompFloor: num(200, 40, 600, 10, 'Stomp: floor within', 'Only a ball this close above a floor can be slammed into it'),
  stompUp: num(1130, 400, 2000, 10, 'Stomp: bounce of the striker'),
  shock: num(200, 50, 500, 10, 'Stomp: reach of the shock'),
  shockDamage: num(8, 0, 40, 1, 'Stomp: damage of the shock'),
  skipUp: num(470, 100, 1000, 10, 'Skip: height'),
  skipSpeed: num(1.1, 0.8, 1.5, 0.01, 'Skip: speed gained', 'For the first four in a row, then it slows down'),
  kickUp: num(900, 300, 1600, 10, 'Wall kick: height'),
  kickOut: num(560, 100, 1500, 10, 'Wall kick: push off'),
  driveSpeed: num(1.12, 1, 1.6, 0.01, 'Drive: speed gained'),
  twinUp: num(1110, 800, 2000, 10, 'Twin leap: speed'),
  twinNear: num(320, 60, 1000, 10, 'Twin leap: how near'),
  whirlAt: num(4, 2, 12, 1, 'Whirl: rally needed'),
  whirlTime: num(1.5, 0.3, 4, 0.1, 'Whirl: longest time'),
  whirlSpin: num(9, 3, 20, 0.5, 'Whirl: turning speed', 'Radians a second. Slower is easier to aim'),
  whirlSize: num(74, 40, 160, 2, 'Whirl: distance from the middle'),
  whirlDamage: num(6, 0, 40, 1, 'Whirl: damage a touch'),
  sling: num(1600, 500, 2600, 25, 'Whirl: speed when let go'),
})

export function say(w: World, name: MoveName, ball: BallId | -1, x: number, y: number, dx: number, dy: number, n = 1): void {
  w.events.push({ type: 'move', name, ball, x, y, dx, dy, n })
}

/** Makes a ball a projectile. */
export function heat(w: World, b: Ball, parry = 1): void {
  b.mode = 'hot'
  b.modeT = 0
  b.parryT = Rules.parryWindow * easeOf(w).parry * parry
  b.chain = b.walls = b.skips = 0
  b.grounded = b.touched = b.pierce = b.slam = false
  b.floorT = b.wallT = 9
  b.might = 1
  b.from = { x: b.x, y: b.y }
}

/** A jump by a ball that is flying as a projectile. True if it became a move. */
export function jumpWhileHot(w: World, b: Ball): boolean {
  if (b.floorT < Moves.timing) skip(w, b)
  else if (b.wallT < Moves.timing) kick(w, b)
  else return false
  b.jumpBuf = 0
  b.modeT = 0
  b.parryT = Math.max(b.parryT, Rules.parryWindow * 0.6)
  b.floorT = b.wallT = 9
  b.grounded = false
  b.airT = 1
  return true
}

function skip(w: World, b: Ball): void {
  b.skips++
  const v = Math.abs(b.vx), s = Math.sign(b.vx) || 1
  b.vx = s * Math.min(2100, Math.max(v * (b.skips <= 4 ? Moves.skipSpeed : 0.8), Math.min(v * 2, 760)))
  b.vy = -Moves.skipUp
  say(w, 'skip', b.id, b.x, b.y + b.r, s, 0, b.skips)
}

function kick(w: World, b: Ball): void {
  b.vx = b.wallX * Math.max(Math.abs(b.vx), Moves.kickOut)
  b.vy = -Moves.kickUp
  say(w, 'kick', b.id, b.x - b.wallX * b.r, b.y, b.wallX, -1, b.walls)
}

/** Both jumped at the same moment and close together. */
export function twinLeap(w: World, b: Ball): void {
  const p = w.balls[other(b.id)]
  if (p.jumpT > 0.11 || p.mode !== 'free' || b.mode !== 'free' || Math.hypot(p.x - b.x, p.y - b.y) > Moves.twinNear) return
  for (const c of w.balls) { c.vy = -Moves.twinUp; c.jumpT = 9 }
  say(w, 'twin', -1, (b.x + p.x) / 2, Math.max(b.y, p.y) + b.r, 0, -1)
}

/** A stomped ball hits the floor and everyone standing near it feels it. */
export function shock(w: World, b: Ball, x: number, y: number): void {
  b.slam = false
  let hits = 0
  for (const e of w.enemies) {
    if (e.act === 'dead' || e.act === 'spawn') continue
    const dx = e.x - x, dy = e.y - y
    if (Math.abs(dx) > Moves.shock + e.r || Math.abs(dy) > e.r + 90) continue
    const how = hitEnemy(w, e, { by: b.id, x: e.x, y: e.y + e.r, dx: Math.sign(dx) * 0.35, dy: -0.94, dmg: Moves.shockDamage, size: 0.7, chain: hits, clash: false })
    if (how === 'hit' || how === 'kill') hits++
    e.hitBy[0] = e.hitBy[1] = 0.2
  }
  b.vy = Math.min(b.vy, -620)
  say(w, 'shock', b.id, x, y, 0, -1, hits)
  hitstop(w, 0.05 + (hits ? 0.04 : 0))
}

// --- whirl -------------------------------------------------------------------------------

/** Starts spinning where the two met. False if there is no room for it. */
export function startWhirl(w: World, x: number, y: number, dx: number, dy: number): boolean {
  const r = Moves.whirlSize + w.balls[0].r, c = touch(w.solids, x, y, r)
  if (c && c.depth > r * 0.75) return false
  // Turn the way the balls were already going past each other.
  w.whirl = { t: 0, x, y, vx: 0, vy: -330, r, angle: Math.atan2(dy, dx) + Math.PI, dir: dx >= 0 ? 1 : -1, size: 20 }
  for (const b of w.balls) { heat(w, b); b.jumpBuf = b.strikeBuf = 0; b.charges = Math.max(b.charges, 1) }
  w.rally.count = 0
  w.rally.last = -1
  say(w, 'whirl', -1, x, y, 0, -1)
  return true
}

/** Where ball `id` would fly if it were let go now. */
export function slingOf(w: World, id: BallId): { dx: number; dy: number } {
  const q = w.whirl!, a = q.angle + id * Math.PI
  return { dx: -Math.sin(a) * q.dir, dy: Math.cos(a) * q.dir }
}

/** Runs instead of the normal motion of both balls while they spin. */
export function stepWhirl(w: World): void {
  const q = w.whirl!
  q.t += DT
  q.size += (Moves.whirlSize - q.size) * 0.12
  q.r = q.size + w.balls[0].r
  q.vy += 520 * DT
  moveCircle(w.solids, q, (c, into) => { bounce(q, c, into, 0.7) }, false)
  q.angle += q.dir * Moves.whirlSpin * DT
  for (const b of w.balls) {
    const a = q.angle + b.id * Math.PI, { dx, dy } = slingOf(w, b.id), v = Moves.whirlSpin * q.size
    b.x = q.x + Math.cos(a) * q.size
    b.y = q.y + Math.sin(a) * q.size
    b.vx = q.vx + dx * v
    b.vy = q.vy + dy * v
    b.mode = 'hot'
    b.modeT = 0
    b.parryT = 0
    b.spin = q.dir * 14
    b.angle += b.spin * DT
  }
  for (const e of w.enemies) {
    if (e.act === 'dead' || e.act === 'spawn' || e.hitBy[0] > 0) continue
    const dx = e.x - q.x, dy = e.y - q.y, d = Math.hypot(dx, dy) || 1
    if (d > q.r + e.r + 8) continue
    const how = hitEnemy(w, e, { by: 0, x: q.x + (dx / d) * q.r, y: q.y + (dy / d) * q.r, dx: dx / d, dy: Math.min(dy / d, -0.3), dmg: Moves.whirlDamage, size: 0.45, chain: 1, clash: false })
    e.hitBy[0] = e.hitBy[1] = 0.22
    if (how === 'hit' || how === 'kill') hitstop(w, 0.03)
  }
  // Any button lets its own ball go; the other is thrown the opposite way, gently.
  for (const b of w.balls) if (b.jumpBuf > 0 || b.strikeBuf > 0) { letGo(w, b.id); return }
  if (q.t > Moves.whirlTime || q.y > w.bounds.y1) letGo(w, w.balls[0].vy < w.balls[1].vy ? 0 : 1)
}

function letGo(w: World, id: BallId): void {
  const b = w.balls[id], p = w.balls[other(id)], { dx, dy } = slingOf(w, id)
  for (const c of w.balls) { heat(w, c); c.jumpBuf = c.strikeBuf = 0; c.guard = 0.3 }
  b.vx = dx * Moves.sling
  b.vy = dy * Moves.sling
  b.power = 1
  p.mode = 'free'
  p.vx = -dx * 420
  p.vy = Math.min(-dy * 420, -260)
  w.whirl = null
  w.rally.last = other(id)
  say(w, 'release', id, b.x, b.y, dx, dy)
  hitstop(w, 0.06)
}
