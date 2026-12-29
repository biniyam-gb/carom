// The two balls: jumping, striking, launching, bouncing. This is the whole game in one file.
//
// A ball never steers. It moves because its partner hits it, because it jumped, or because it
// rolls. The aiming line is worked out by running this same code ahead of time, so what it shows
// is what happens.

import { choice, define, num } from '../tuning.ts'
import { bounce, clearPath, castCircle, hazardAt, moveCircle, slide, type Contact, type Mover } from './collide.ts'
import { Rules, hitstop, hurt, slowDown, threaten, wake } from './combat.ts'
import { hitEnemy } from './enemies.ts'
import { Moves, heat, jumpWhileHot, say, shock, slingOf, startWhirl, stepWhirl, twinLeap } from './moves.ts'
import { findPath, lengthOf } from './path.ts'
import { DT, other, type Ball, type BallId, type World } from './types.ts'

export const Move = define('Movement', {
  rule: choice('loft', {
    cue: 'Cue',
    loft: 'Lifted cue',
    snap: '16 directions',
    leap: 'Leapfrog',
  }, 'Launch direction', 'Cue: straight along the line between the balls. Lifted cue: the same, but flat shots rise a little. 16 directions: the line snaps to fixed angles. Leapfrog: the partner goes up and over while the striker shoots on underneath, so taking turns travels'),
  limit: choice('rally', {
    rally: 'Rally',
    cooldown: 'Cooldown',
    stock: 'Stock of 3',
  }, 'What limits strikes', 'Rally: one strike each, given back by landing, being struck, or hitting something. Cooldown: comes back after a moment. Stock of 3: three each, refilled by landing'),
  speed: num(1240, 500, 2500, 25, 'Launch speed'),
  runup: num(0, 0, 1000, 25, 'Extra speed for a long run-up', 'Added when the striker comes from 600 or more away'),
  rallySpeed: num(0, 0, 0.15, 0.005, 'Extra speed per rally step'),
  tire: num(4, 1, 20, 1, 'Launches in empty air', 'After this many without touching a floor, a wall or an enemy, being struck no longer gives a strike back, so nobody can hover for good'),
  keep: num(0, 0, 1, 0.05, 'Momentum kept', 'How much speed already going the right way is added to a launch'),
  maxSpeed: num(2100, 1000, 4000, 50, 'Top speed'),
  lift: num(0.42, 0, 1.5, 0.02, 'Lift on flat shots', 'Only for Lifted cue'),
  leapAngle: num(56, 10, 80, 1, 'Leap angle', 'Only for Leapfrog: degrees the partner is thrown upward'),
  leapFollow: num(1.3, 0, 1.5, 0.05, 'Leap follow-through', 'Only for Leapfrog: share of the launch speed the striker keeps along the ground'),
  follow: num(0.34, -0.5, 1.2, 0.02, 'Striker follows through', 'Share of the launch speed the striker keeps. Below 0 it bounces back'),
  hop: num(330, 0, 900, 10, 'Striker hop', 'Upward speed the striker gets, so it stays near its partner'),
  seekSpeed: num(1850, 600, 5000, 50, 'Strike speed'),
  seekTime: num(0.3, 0.1, 1, 0.01, 'Longest strike time', 'A strike from far away flies faster so it never takes longer than this'),
  cooldown: num(0.55, 0.1, 2, 0.05, 'Cooldown', 'Only when the limit is Cooldown'),
  clash: num(0.13, 0.03, 0.3, 0.01, 'Clash window', 'Seconds between two strikes that still count as the same moment'),
  buffer: num(0.15, 0, 0.4, 0.01, 'Early presses remembered'),
  jump: num(800, 300, 1500, 10, 'Jump speed'),
  coyote: num(0.1, 0, 0.3, 0.01, 'Coyote time', 'A jump still works this long after rolling off an edge'),
  rise: num(1950, 500, 5000, 50, 'Gravity going up'),
  fall: num(2700, 500, 6000, 50, 'Gravity going down'),
  apex: num(0.55, 0.1, 1, 0.05, 'Gravity at the top of a jump'),
  hotGravity: num(1800, 200, 4000, 50, 'Gravity on a launched ball', 'Constant, so shots are easy to repeat'),
  maxFall: num(1500, 500, 3000, 50, 'Fastest fall'),
  roll: num(700, 0, 2500, 20, 'Rolling drag'),
  hotRoll: num(700, 0, 2500, 10, 'Rolling drag on a launched ball'),
  grip: num(0.65, 0.3, 1, 0.01, 'Speed kept along the floor', 'Rubber grips: share of the sideways speed left after each bounce on a floor'),
  rubber: num(0.84, 0, 1, 0.02, 'Bounce off walls when launched'),
  thud: num(0.2, 0, 1, 0.05, 'Bounce without a run-up', 'Share of the bounce left when a ball is struck right against a wall'),
  runway: num(420, 50, 1500, 10, 'Full bounce after', 'Distance a ball needs before it bounces off a wall at full strength'),
  rubberFloor: num(0.6, 0, 1, 0.02, 'Bounce off floors when launched'),
  soft: num(0.34, 0, 1, 0.02, 'Bounce when not launched'),
  cool: num(430, 100, 1200, 10, 'Cools below this speed'),
  hotTime: num(2.6, 0.5, 6, 0.1, 'Longest time launched'),
  climb: num(0.8, 0, 3, 0.05, 'Runs up walls', 'A shot at least this steep (up against sideways) runs up a wall it meets instead of bouncing back. 0 turns it off'),
  over: num(300, 100, 900, 10, 'Speed over the top', 'Sideways speed after running up a wall'),
  corner: num(14, 0, 40, 1, 'Corner help', 'Clipping an edge by less than this moves the ball past or onto it'),
  aim: num(6, 0, 20, 0.5, 'Aim help', 'Degrees a launch may turn to line up with an enemy'),
})

export const Hits = define('Ball hits', {
  damage: num(10, 1, 50, 1, 'Damage of a launch'),
  seekDamage: num(0.5, 0, 2, 0.05, 'Striker damage', 'Share of launch damage for hitting something on the way to the partner'),
  clash: num(2, 1, 5, 0.25, 'Clash damage', 'Multiplier for whoever is between the balls'),
  rally: num(0.12, 0, 0.5, 0.01, 'Extra damage per rally step'),
  chain: num(0.5, 0, 2, 0.05, 'Extra damage per enemy already hit'),
  reach: num(1.3, 1, 2, 0.05, 'Hit reach', 'How much larger a launched ball is than it looks'),
  recoil: num(520, 0, 1500, 10, 'Bounce off enemies: back', 'Always the way it came from, always the same'),
  pop: num(620, 0, 1500, 10, 'Bounce off enemies: up'),
  stop: num(0.045, 0, 0.2, 0.005, 'Hitstop on a light hit'),
  stopMore: num(0.055, 0, 0.2, 0.005, 'Added on a heavy hit'),
  launchStop: num(0.05, 0, 0.2, 0.005, 'Hitstop on a launch'),
})

export const BALL_R = 26
const MAX_RALLY = 12

export function makeBall(id: BallId, x: number, y: number, pips = Rules.pips): Ball {
  return {
    id, x, y, px: x, py: y, vx: 0, vy: 0, r: BALL_R, angle: 0, pangle: 0, spin: 0,
    mode: 'free', modeT: 0, parryT: 0, grounded: false, gnx: 0, gny: -1, airT: 0, restT: 0, jumped: false,
    jumpBuf: 0, strikeBuf: 0, charges: 1, recharge: 0, seek: { sx: x, sy: y, ghost: false, slid: 0, path: null, at: 0, length: 0, drive: false },
    chain: 0, walls: 0, power: 0, hp: pips, maxHp: pips, inv: 0, down: false, wake: 0,
    safeX: x, safeY: y, guard: 0, from: { x, y },
    touched: false, floorT: 9, wallT: 9, wallX: 0, jumpT: 9, skips: 0, slam: false, pierce: false, climb: 0,
  }
}

// --- launching ---------------------------------------------------------------------------

const out = { x: 0, y: 0, speed: 0, power: 0 }

/** Direction and speed a ball gets when struck along (dx, dy). The result object is reused. */
function launchVector(w: World, b: Mover, dx: number, dy: number, runup: number, rally: number, aimHelp: boolean): typeof out {
  if (Move.rule === 'loft') {
    // Only flat shots are lifted. A shot from above still goes down, so it can be banked off the floor.
    dy -= Move.lift * (1 - Math.abs(dy))
  } else if (Move.rule === 'snap') {
    const step = Math.PI / 8, a = Math.round(Math.atan2(dy, dx) / step) * step
    dx = Math.cos(a); dy = Math.sin(a)
  } else if (Move.rule === 'leap') {
    // Straight up and down stay what they are; anything sideways becomes an arc over the striker's path.
    const side = leapSide(dx), a = (Move.leapAngle * Math.PI) / 180
    if (side) { const up = Math.max(Math.sin(a), -dy); dx = side * Math.sqrt(Math.max(0, 1 - up * up)); dy = -up }
  }
  const len = Math.hypot(dx, dy) || 1
  dx /= len; dy /= len
  const power = Math.min(1, runup / 600), n = Math.min(rally, MAX_RALLY)
  let speed = (Move.speed + Move.runup * power) * (1 + n * Move.rallySpeed)
  speed += Math.max(0, b.vx * dx + b.vy * dy) * Move.keep
  speed = Math.min(speed, Move.maxSpeed) * tired(w.rally.dry)
  if (aimHelp && w.assist.aim) {
    let best = (Move.aim * Math.PI) / 180, turn = 0
    const here = Math.atan2(dy, dx)
    for (const e of w.enemies) {
      if (e.act === 'dead') continue
      const ex = e.x - b.x, ey = e.y - b.y, d = Math.hypot(ex, ey)
      if (d > 900 || d < e.r + b.r) continue
      const t = d / speed, drop = 0.5 * Move.hotGravity * t * t
      let da = Math.atan2(ey - drop, ex) - here
      if (da > Math.PI) da -= 2 * Math.PI
      if (da < -Math.PI) da += 2 * Math.PI
      if (Math.abs(da) < best && clearPath(w.solids, b.x, b.y, e.x, e.y, 4)) { best = Math.abs(da); turn = da }
    }
    if (turn) { const a = here + turn; dx = Math.cos(a); dy = Math.sin(a) }
  }
  out.x = dx; out.y = dy; out.speed = speed
  out.power = Math.min(1, Math.max(0, (speed / Move.speed - 0.9) / 0.9))
  return out
}

/** Where strikes come back by themselves, two balls hitting nothing but each other run out of push instead. */
const tired = (dry: number): number => Move.limit === 'rally' ? 1 : 0.8 ** Math.max(0, dry - Move.tire)

/** Which way a leap goes, 0 when the balls are nearly above each other. */
const leapSide = (dx: number): number => (Math.abs(dx) < 0.2 ? 0 : Math.sign(dx))

/** The way from striker to partner; straight up when they sit exactly on each other. */
function line(sx: number, sy: number, b: Mover): { x: number; y: number; d: number } {
  const x = b.x - sx, y = b.y - sy, d = Math.hypot(x, y)
  return d < 1 ? { x: 0, y: -1, d: 0 } : { x: x / d, y: y / d, d }
}

function growRally(w: World, by: BallId, amount: number): void {
  const r = w.rally
  // Only taking turns makes it grow; the same ball twice merely keeps it alive.
  if (r.last !== by && r.dry <= Move.tire) {
    r.count += amount
    r.best = Math.max(r.best, r.count)
    if (r.count > 1) w.events.push({ type: 'rally', count: r.count })
  }
  r.last = by
  r.t = 0.6
}

function launch(w: World, by: BallId): void {
  const a = w.balls[by], b = w.balls[other(by)]
  const l = line(a.seek.sx, a.seek.sy, b), run = Math.hypot(b.x - a.seek.sx, b.y - a.seek.sy)
  // Direction comes from where the striker arrives, which for a straight strike is where it started.
  const n = line(a.x, a.y, b)
  const dir = n.d > 4 ? n : l
  const drive = a.seek.drive
  w.rally.dry++
  growRally(w, by, 1)
  const v = launchVector(w, b, dir.x, dir.y, run, w.rally.count, true)
  const stomp = dir.y > 0.7 && castCircle(w.solids, b.x, b.y, 0, 1, b.r * 0.9, Moves.stompFloor) < Moves.stompFloor
  heat(w, b)
  if (drive) { b.pierce = true; v.speed = Math.min(v.speed * Moves.driveSpeed, Move.maxSpeed) }
  b.slam = stomp
  b.vx = v.x * v.speed
  b.vy = v.y * v.speed
  b.power = v.power
  b.spin = b.vx / b.r
  if (w.rally.dry <= Move.tire) give(w, b)

  a.mode = 'free'
  a.modeT = 0
  a.guard = 0.22
  const side = Move.rule === 'leap' ? leapSide(dir.x) : 0
  a.vx = side ? side * v.speed * Move.leapFollow : dir.x * v.speed * Move.follow
  a.vy = side ? 0 : Math.min(dir.y * v.speed * Move.follow, 0) - Move.hop
  if (!side && a.vx && !footing(w, a)) a.vx = 0
  if (stomp) { a.vx *= 0.5; a.vy = -Moves.stompUp * tired(w.rally.dry) }
  a.grounded = false
  a.airT = 1
  w.fresh = { by, t: w.t, sx: a.seek.sx, sy: a.seek.sy }
  w.events.push({ type: 'launch', ball: b.id, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, dx: v.x, dy: v.y, speed: v.speed, power: v.power, rally: w.rally.count })
  if (stomp) say(w, 'stomp', by, a.x, a.y, 0, -1)
  else if (drive) say(w, 'drive', b.id, b.x, b.y, v.x, v.y)
  hitstop(w, Hits.launchStop * (1 + v.power * 0.6))
}

/**
 * Would the striker's own follow-through come down on something? Without this it slid into the hole it had just
 * sent its partner across, which nobody asked for. Only checked when it stands on firm ground now.
 */
function footing(w: World, a: Ball): boolean {
  const drop = (x: number): number => castCircle(w.solids, x, a.y, 0, 1, a.r * 0.8, 400)
  if (drop(a.seek.sx) > 60 && drop(a.x) > 60) return true // already in the air over nothing: it needs the speed
  for (const s of [0.5, 1, 1.35]) if (drop(a.x + a.vx * 0.36 * s) > 380) return false
  return true
}

/** Both struck at once: they meet, everyone between them is caught, and they burst apart. */
function clash(w: World, s0: { x: number; y: number }, s1: { x: number; y: number }): void {
  const [a, b] = w.balls
  const x = (a.x + b.x) / 2, y = (a.y + b.y) / 2
  let dx = s1.x - s0.x, dy = s1.y - s0.y
  const len = Math.hypot(dx, dy)
  if (len < 1) { dx = 1; dy = 0 } else { dx /= len; dy /= len }
  const spin = w.rally.count >= Moves.whirlAt
  growRally(w, w.rally.last === 0 ? 1 : 0, 2)
  const speed = Math.min((Move.speed + Move.runup * Math.min(1, len / 900)) * (1 + Math.min(w.rally.count, MAX_RALLY) * Move.rallySpeed), Move.maxSpeed)
  let hits = 0
  for (const e of w.enemies) {
    if (e.act === 'dead') continue
    // Between where the two started, or right where they met.
    const t = Math.max(0, Math.min(len, (e.x - s0.x) * dx + (e.y - s0.y) * dy))
    const near = Math.min(Math.hypot(e.x - s0.x - dx * t, e.y - s0.y - dy * t), Math.hypot(e.x - x, e.y - y) - 60)
    if (near > e.r + a.r * Hits.reach) continue
    const how = hitEnemy(w, e, { by: 0, x: e.x, y: e.y, dx: 0, dy: -1, dmg: Hits.damage * Hits.clash * rallyPower(w), size: 1, chain: hits, clash: true })
    if (how === 'hit' || how === 'kill') hits++
    e.hitBy[0] = e.hitBy[1] = 0.25
  }
  w.rally.dry = hits ? 0 : w.rally.dry + 1
  w.events.push({ type: 'clash', x, y, dx, dy, hits })
  hitstop(w, 0.1 + (hits ? 0.05 : 0))
  if (hits) slowDown(w, 0.4, 0.25)
  w.fresh = null
  if (spin && startWhirl(w, x, y, dx, dy)) return
  // Each goes back the way it came.
  for (const c of w.balls) {
    const s = c.id === 0 ? -1 : 1
    heat(w, c)
    c.vx = dx * s * speed
    c.vy = dy * s * speed - (1 - Math.abs(dy)) * speed * 0.3
    c.power = 1
    c.spin = c.vx / c.r
    c.charges = Math.max(c.charges, 1)
  }
}

const rallyPower = (w: World): number => 1 + Math.min(w.rally.count, MAX_RALLY) * Hits.rally

/** A strike comes back. */
function give(w: World, b: Ball): void {
  const most = Move.limit === 'stock' ? 3 : 1
  if (b.down || b.charges >= most) return
  b.charges = Move.limit === 'stock' ? Math.min(most, b.charges + 1) : most
  b.recharge = 0
  w.events.push({ type: 'recharge', ball: b.id })
}

// --- buttons -----------------------------------------------------------------------------

export function pressJump(b: Ball): void { b.jumpBuf = Math.max(Move.buffer, DT) }
export function pressStrike(b: Ball): void { b.strikeBuf = Math.max(Move.buffer, DT) }

/** Called while time is stopped too: a second strike just after a point-blank launch still makes a clash. */
export function lateClash(w: World): boolean {
  const f = w.fresh
  if (!f || w.freeze <= 0) return false
  const b = w.balls[other(f.by)]
  if (b.strikeBuf <= 0 || b.down) return false
  b.strikeBuf = 0
  const s = { x: f.sx, y: f.sy }, t = { x: b.x, y: b.y }
  clash(w, f.by === 0 ? s : t, f.by === 0 ? t : s)
  return true
}

function tryJump(w: World, b: Ball): void {
  if (b.jumpBuf <= 0) return
  if (b.down) { b.jumpBuf = 0; w.events.push({ type: 'denied', ball: b.id, what: 'jump' }); return }
  if (b.mode === 'seek') return
  if (b.mode === 'hot' && b.touched) {
    if (!jumpWhileHot(w, b) && b.jumpBuf <= DT * 1.01) w.events.push({ type: 'denied', ball: b.id, what: 'jump' })
    return
  }
  if (!b.grounded && (b.airT > Move.coyote || b.jumped)) {
    if (b.jumpBuf <= DT * 1.01) w.events.push({ type: 'denied', ball: b.id, what: 'jump' })
    return
  }
  b.jumpBuf = 0
  // A jump right after being launched adds to the launch instead of replacing it.
  b.vy = Math.min(b.vy, 0) * 0.5 - Move.jump
  b.jumped = true
  b.grounded = false
  b.airT = 1
  b.jumpT = 0
  w.events.push({ type: 'jump', ball: b.id, x: b.x, y: b.y + b.r })
  twinLeap(w, b)
}

function tryStrike(w: World, b: Ball): void {
  if (b.strikeBuf <= 0) return
  const p = w.balls[other(b.id)]
  if (b.down) { b.strikeBuf = 0; w.events.push({ type: 'denied', ball: b.id, what: 'strike' }); return }
  if (b.mode === 'seek') return
  // While the partner is on its way here, wait for it: the answer becomes the next beat of the rally.
  if (p.mode === 'seek' && p.modeT > Move.clash) return
  if (b.charges < 1) {
    if (b.strikeBuf <= DT * 1.01) w.events.push({ type: 'denied', ball: b.id, what: 'strike' })
    return
  }
  b.strikeBuf = 0
  b.charges--
  b.recharge = 0
  b.mode = 'seek'
  b.modeT = 0
  b.parryT = 0
  b.grounded = false
  aim(w, b.seek, b, p)
  // Striking again before the partner has touched anything drives it home. Judged now, by what the player sees.
  b.seek.drive = w.rally.last === b.id && !p.touched && !p.grounded
  w.events.push({ type: 'seek', ball: b.id, x: b.x, y: b.y, tx: p.x, ty: p.y, ghost: b.seek.ghost })
}

/**
 * Works out how to get to the partner: straight, round whatever is in the way, or, when the two are
 * sealed off from each other (a gate closed between them), through the wall. So they can never be stuck apart.
 */
function aim(w: World, k: Ball['seek'], b: { x: number; y: number; r: number }, p: Mover): void {
  k.sx = b.x; k.sy = b.y; k.slid = 0; k.at = 0; k.path = null; k.ghost = false
  k.length = Math.hypot(p.x - b.x, p.y - b.y)
  if (clearPath(w.solids, b.x, b.y, p.x, p.y, b.r * SLIM)) return
  k.path = findPath(w, b.x, b.y, p.x, p.y, b.r * 0.9)
  if (k.path) k.length = lengthOf(k.path)
  else k.ghost = true
}

/** A striker squeezes past edges that would stop a ball of its full size. */
const SLIM = 0.6

/** Where the striker heads right now. Skips every point it can already see past. The result object is reused. */
const goal = { x: 0, y: 0 }
function heading(w: World, k: Ball['seek'], x: number, y: number, r: number, p: Mover): typeof goal {
  goal.x = p.x; goal.y = p.y
  const path = k.path
  if (!path) return goal
  if (clearPath(w.solids, x, y, p.x, p.y, r * SLIM)) { k.path = null; return goal }
  while (k.at + 2 < path.length && clearPath(w.solids, x, y, path[k.at + 2]!, path[k.at + 3]!, r * 0.85)) k.at += 2
  if (Math.hypot(path[k.at]! - x, path[k.at + 1]! - y) < 10 && k.at + 2 < path.length) k.at += 2
  goal.x = path[k.at]!; goal.y = path[k.at + 1]!
  return goal
}

// --- motion ------------------------------------------------------------------------------

const gravityOf = (mode: Ball['mode'], vy: number): number =>
  mode === 'hot' ? Move.hotGravity : vy >= 0 ? Move.fall : vy > -150 ? Move.rise * Move.apex : Move.rise

/** Speed towards the partner that arrives in time from any distance. The long way round may take a little longer. */
const seekSpeed = (k: Ball['seek']): number => Math.max(Move.seekSpeed, k.length / (Move.seekTime * (k.path ? 1.5 : 1)))

/**
 * What a contact does to a flying ball. Shared by the real balls and the aiming line.
 * Returns the speed into the surface if it was a real bounce, otherwise 0.
 */
function reflect(b: Mover, c: Contact, into: number, hot: boolean): number {
  const v = Math.hypot(b.vx, b.vy)
  // Corner help: a launched ball that merely grazes an edge slips past without losing its line.
  if (hot && c.ny > -0.6 && into < v * 0.3 && isCorner(c)) { slide(b, c, into); return 0 }
  const floor = c.ny < -0.6
  if (hot && Move.climb && Math.abs(c.nx) > 0.9 && b.vy < 0 && -b.vy > Move.climb * into) {
    slide(b, c, into)
    b.climb = -Math.sign(c.nx) * Move.over
    return 0
  }
  // Struck when it already lies against the wall, a ball has no run-up and only thuds. That keeps the two together for the next try.
  const room = floor || !b.from ? 1 : Math.min(1, Math.abs(b.x - b.from.x) / Move.runway)
  const e = hot ? (floor ? Move.rubberFloor : Move.rubber * (Move.thud + (1 - Move.thud) * room)) : Move.soft
  if (into < (hot ? 90 : 170)) { slide(b, c, into); return 0 }
  bounce(b, c, into, e)
  if (floor) {
    // Only the part along the surface is slowed, so the height of the bounce stays predictable.
    const along = (b.vx * -c.ny + b.vy * c.nx) * (1 - Move.grip)
    b.vx += c.ny * along
    b.vy -= c.nx * along
  }
  return into
}

/** A ball running up a wall leans over the edge as soon as it is past it, and lets go when it runs out of speed. */
export function climbOn(w: World, b: Mover): void {
  if (!b.climb) return
  const side = Math.sign(b.climb)
  if (b.vy >= 0) b.climb = 0
  else if (castCircle(w.solids, b.x, b.y, side, 0, b.r * 0.9, 14) > 12) { b.vx = b.climb; b.climb = 0 }
}

const isCorner = (c: Contact): boolean => {
  const p = c.solid.pts
  for (let i = 0; i < p.length; i += 2) if (Math.abs(p[i]! - c.x) < 1 && Math.abs(p[i + 1]! - c.y) < 1) return true
  return false
}

/** Nearly made it onto a ledge: lift the ball over the edge instead of dropping it. */
function ledgeHelp(w: World, b: Ball, c: Contact, into: number): boolean {
  if (c.ny > 0.15 || c.ny < -0.75 || Math.abs(c.nx) < 0.5 || into < 40 || !isCorner(c)) return false
  const below = b.y + b.r - c.y // how far the ball's underside is under the edge
  if (below <= 0 || below > b.r + Move.corner) return false
  const nx = b.x - c.nx * 6, ny = c.y - b.r - 0.5
  if (!clearPath(w.solids, b.x, ny, nx, ny, b.r * 0.9) || castCircle(w.solids, b.x, b.y, 0, -1, b.r * 0.8, b.y - ny) < b.y - ny - 2) return false
  b.x = nx
  b.y = ny
  b.vy = Math.min(b.vy, 0)
  return true
}

export function moveBall(w: World, b: Ball): void {
  const hot = b.mode === 'hot'
  if (!b.grounded || Math.abs(b.gnx) > 0.02) b.vy = Math.min(b.vy + gravityOf(b.mode, b.vy) * DT, hot ? Move.maxSpeed : Move.maxFall)
  else b.vy += Move.fall * DT // keeps it pressed to the floor so it notices edges

  climbOn(w, b)
  const was = b.grounded, fallSpeed = b.vy
  b.grounded = false
  moveCircle(w.solids, b, (c, into) => {
    const s = c.solid
    if (s.kind === 'crate' && hot && into > 250) { breakCrate(w, b, c); return }
    if (ledgeHelp(w, b, c, into)) return
    const hit = reflect(b, c, into, hot)
    if (c.ny < 0.6) w.rally.dry = 0 // a ceiling is no place to rest on
    b.touched = true
    if (c.ny < -0.6) b.floorT = 0
    else if (hot && Math.abs(c.nx) > 0.7) { b.wallT = 0; b.wallX = Math.sign(c.nx) }
    if (b.slam && c.ny < -0.6) { shock(w, b, c.x, c.y); return }
    if (c.ny < -0.6) { b.grounded = true; b.gnx = c.nx; b.gny = c.ny }
    if (hit > 0) {
      const floor = c.ny < -0.6
      if (floor && !hot) w.events.push({ type: 'land', ball: b.id, x: c.x, y: c.y, speed: hit })
      else {
        if (!floor) b.walls++
        w.events.push({ type: 'bounce', ball: b.id, x: c.x, y: c.y, nx: c.nx, ny: c.ny, speed: hit, hot })
      }
    } else if (c.ny < -0.6 && !was && into > 60) w.events.push({ type: 'land', ball: b.id, x: c.x, y: c.y, speed: fallSpeed })
  })

  if (b.grounded) {
    const drag = (hot ? Move.hotRoll : Move.roll) * DT, v = Math.hypot(b.vx, b.vy)
    const flat = b.gny < -0.995
    if (v <= drag || (flat && v < 10)) { b.vx = 0; if (flat) b.vy = 0 } else { b.vx -= (b.vx / v) * drag; if (!flat) b.vy -= (b.vy / v) * drag }
    b.spin = b.vx / b.r
    b.airT = 0
    b.jumped = false
    if (Move.limit !== 'cooldown') { if (Move.limit === 'stock') { if (b.charges < 3 && !hot) { b.charges = 2; give(w, b) } } else give(w, b) }
    if (flat && !hot && !hazardAt(w.solids, b.x, b.y, b.r + 40)) { b.safeX = b.x; b.safeY = b.y }
  } else b.airT += DT

  if (hot && b.modeT > 0.12 && (Math.hypot(b.vx, b.vy) < Move.cool || b.modeT > Move.hotTime)) {
    b.mode = 'free'
    b.modeT = 0
    b.parryT = 0
  }
}

function breakCrate(w: World, b: Ball, c: Contact): void {
  c.solid.on = false
  b.vx *= 0.82
  b.vy *= 0.82
  w.events.push({ type: 'crate', x: (c.solid.x0 + c.solid.x1) / 2, y: (c.solid.y0 + c.solid.y1) / 2, dx: -c.nx, dy: -c.ny })
  hitstop(w, 0.03)
}

function moveSeeker(w: World, b: Ball): void {
  const p = w.balls[other(b.id)], both = p.mode === 'seek'
  const v = seekSpeed(b.seek), to = heading(w, b.seek, b.x, b.y, b.r, p)
  const gx = to.x - b.x, gy = to.y - b.y, left = Math.hypot(gx, gy) || 1
  // Never past the point it is heading for, so it cannot swing back and forth around it.
  const go = Math.min(v, left / DT)
  b.vx = (gx / left) * go
  b.vy = (gy / left) * go
  b.spin = b.vx / b.r
  if (b.seek.ghost) {
    b.x += b.vx * DT
    b.y += b.vy * DT
  } else {
    const bx = b.x, by = b.y
    moveCircle(w.solids, b, (c, into) => {
      if (c.solid.kind === 'crate' && into > 250) { breakCrate(w, b, c); return }
      slide(b, c, into)
    }, false)
    if (Math.hypot(b.x - bx, b.y - by) < go * DT * 0.3) b.seek.slid += DT
    // The partner moved behind something, or an edge is in the way: look again, and then stop being polite.
    if (b.seek.slid > 0.05 && !b.seek.path) { const { sx, sy } = b.seek; aim(w, b.seek, b, p); b.seek.sx = sx; b.seek.sy = sy }
    if (b.seek.slid > 0.05 || b.modeT > 0.8) { b.seek.ghost = true; b.seek.path = null }
  }
  if (Math.hypot(p.x - b.x, p.y - b.y) > b.r + p.r + 1) return
  if (both) {
    // Meet in the middle, both of them, whichever moved first this step.
    clash(w, w.balls[0].id === b.id ? { x: b.seek.sx, y: b.seek.sy } : { x: p.seek.sx, y: p.seek.sy },
      w.balls[1].id === b.id ? { x: b.seek.sx, y: b.seek.sy } : { x: p.seek.sx, y: p.seek.sy })
  } else launch(w, b.id)
}

/** Hot and striking balls against everything that can be hit. */
export function hitThings(w: World, b: Ball): void {
  if (b.mode === 'free') return
  const seeking = b.mode === 'seek', p = w.balls[other(b.id)]
  if (seeking && p.mode === 'seek') return // a clash hits everyone at once when they meet
  const v = Math.hypot(b.vx, b.vy) || 1
  for (const e of w.enemies) {
    if (e.act === 'dead' || e.hitBy[b.id] > 0) continue
    const nx = b.x - e.x, ny = b.y - e.y, d = Math.hypot(nx, ny)
    if (d > e.r + b.r * Hits.reach) continue
    // Moving away already: it was hit on the way in, or it just started next to it.
    if (d > e.r + b.r * 0.6 && b.vx * nx + b.vy * ny > v * d * 0.35) continue
    const strong = Math.min(1.7, 0.5 + (0.5 * v) / Move.speed)
    const dmg = Hits.damage * (seeking ? Hits.seekDamage : strong) * rallyPower(w) * (1 + b.chain * Hits.chain)
    const size = Math.min(1, (dmg / Hits.damage - 0.4) / 2.2)
    const how = hitEnemy(w, e, { by: b.id, x: e.x + (nx / (d || 1)) * e.r, y: e.y + (ny / (d || 1)) * e.r, dx: b.vx / v, dy: b.vy / v, dmg, size: Math.max(0, size), chain: b.chain, clash: false })
    if (how === 'miss') continue
    e.hitBy[b.id] = 0.16
    if (how === 'armor') {
      hitstop(w, 0.05)
      if (seeking) { b.mode = 'free'; b.modeT = 0; b.guard = 0.15; w.events.push({ type: 'blocked', ball: b.id, x: b.x, y: b.y }) }
      rebound(b, nx, seeking ? 0.6 : 1)
      return
    }
    b.chain++
    w.rally.dry = 0
    for (const c of w.balls) give(w, c) // a hit keeps the attack going: both may strike again
    if (b.down) wake(w, b.id, (how === 'kill' ? 1.5 : 1) / Rules.wakeHits)
    w.rally.t = Math.max(w.rally.t, 0.6)
    hitstop(w, Hits.stop + Hits.stopMore * Math.max(0, size) + (how === 'kill' ? 0.025 : 0))
    const end = w.events[w.events.length - 1]
    if (end?.type === 'kill' && end.last) { slowDown(w, 0.22, 0.7); hitstop(w, 0.14) }
    if (seeking) continue // the striker goes straight through to its partner
    if (b.pierce) continue // driven: nothing short of armour stops it
    if (how === 'kill') { b.vx *= 0.96; b.vy *= 0.96 } else rebound(b, nx, 1)
  }
  if ((b.mode as Ball['mode']) === 'free') return // an armoured enemy just stopped it
  for (const bell of w.bells) {
    if (bell.t < 0.6 || Math.hypot(bell.x - b.x, bell.y - b.y) > bell.r + b.r) continue
    bell.t = 0
    w.events.push({ type: 'bell', x: bell.x, y: bell.y, dx: b.vx / v, dy: b.vy / v })
    hitstop(w, 0.06)
  }
}

/** Every hit bounces a ball back the way it came, in the same arc, wherever exactly it touched. */
function rebound(b: Ball, nx: number, share: number): void {
  const side = Math.abs(b.vx) > 60 ? -Math.sign(b.vx) : Math.sign(nx) || 1
  b.vx = side * Hits.recoil * share
  b.vy = -Hits.pop * share
  b.climb = 0
  b.spin = b.vx / b.r
}

export function hazards(w: World, b: Ball): void {
  const c = hazardAt(w.solids, b.x, b.y, b.r * (b.mode === 'free' ? 0.85 : 1))
  if (c) {
    if (b.mode === 'free' && !b.down) threaten(w, b.id, { x: c.x, y: c.y, dx: c.nx, dy: c.ny, cause: 'spikes', what: 'body' })
    if (b.mode === 'seek') return
    const into = -(b.vx * c.nx + b.vy * c.ny)
    if (into > 0) { b.x += c.nx * c.depth; b.y += c.ny * c.depth; bounce(b, c, into, 0.9) }
    if (Math.abs(b.vx * c.nx + b.vy * c.ny) < 420) { b.vx += c.nx * 420; b.vy += c.ny * 420 }
  }
  if (b.y < w.bounds.y1 + 80) return
  // Fell out of the world: one pip, and back beside the partner if it stands somewhere safe.
  const p = w.balls[other(b.id)], safe = p.grounded && !p.down && p.y < w.bounds.y1 ? p : b
  w.events.push({ type: 'fall', ball: b.id, x: b.x, y: b.y })
  if (!b.down) { b.inv = 0; hurt(w, b.id, b.x, w.bounds.y1, 0, -1, 'a fall') }
  b.x = b.px = safe.safeX + (safe === p ? (p.id === 0 ? 8 : -8) : 0)
  b.y = b.py = safe.safeY - 70
  b.vx = b.vy = b.spin = 0
  b.mode = 'free'
  b.modeT = 0
  b.guard = 0.6
  b.charges = Math.max(b.charges, 1)
  if (p.mode === 'seek') { p.mode = 'free'; p.modeT = 0 }
  w.events.push({ type: 'respawn', ball: b.id, x: b.x, y: b.y })
}

/** Resting on top of each other gives no direction to launch in, so calm balls roll apart. */
export function separate(w: World): void {
  const [a, b] = w.balls
  if (a.mode !== 'free' || b.mode !== 'free' || !a.grounded || !b.grounded) return
  const dx = b.x - a.x, gap = a.r + b.r - Math.hypot(dx, b.y - a.y)
  if (gap <= 0) return
  const push = Math.min(gap * 6, 90) * DT * 4 * (dx >= 0 ? 1 : -1)
  for (const [c, s] of [[a, -1], [b, 1]] as const) {
    const to = push * s, room = castCircle(w.solids, c.x, c.y - 1, Math.sign(to), 0, c.r * 0.9, Math.abs(to) + 2)
    if (room > Math.abs(to)) c.x += to
  }
}

/** Everything about a ball that simply runs on, whatever rules move it. */
export function runTimers(w: World): void {
  for (const b of w.balls) {
    b.floorT += DT
    b.wallT += DT
    b.jumpT += DT
    b.modeT += DT
    b.inv = Math.max(0, b.inv - DT)
    b.guard = Math.max(0, b.guard - DT)
    if (b.mode === 'hot') b.parryT = Math.max(0, b.parryT - DT)
    if (Move.limit === 'cooldown' && b.charges < 1 && !b.down) {
      b.recharge += DT / Move.cooldown
      if (b.recharge >= 1) give(w, b)
    }
    if (b.down) b.charges = 0
    b.restT = b.grounded && b.mode === 'free' && Math.abs(b.vx) < 25 ? b.restT + DT : 0
  }
}

export function stepBalls(w: World): void {
  runTimers(w)
  if (w.whirl) { stepWhirl(w); return }
  for (const b of w.balls) { tryJump(w, b); tryStrike(w, b) }
  for (const b of w.balls) {
    if (b.mode === 'seek') moveSeeker(w, b)
    else moveBall(w, b)
  }
  separate(w)
  for (const b of w.balls) {
    hitThings(w, b)
    hazards(w, b)
    b.jumpBuf = Math.max(0, b.jumpBuf - DT)
    b.strikeBuf = Math.max(0, b.strikeBuf - DT)
    b.angle += b.spin * DT
    b.vx = Math.max(-Move.maxSpeed * 1.5, Math.min(Move.maxSpeed * 1.5, b.vx))
  }
  const r = w.rally, calm = w.balls.every((b) => b.mode === 'free' && b.grounded)
  if (calm) r.t -= DT
  if (r.count > 0 && r.t <= 0) {
    if (r.count > 1) w.events.push({ type: 'rallyEnd', count: r.count })
    r.count = 0
    r.last = -1
  }
}

// --- the aiming line ---------------------------------------------------------------------

/** hit: the id of the enemy the path ends at, or -1. self: the path is the striker's own, because it is about to be let go from a whirl. */
export interface Preview { pts: number[]; n: number; ok: boolean; ghost: boolean; dx: number; dy: number; hit: number; self: boolean; rests: boolean }
const previews: [Preview, Preview] = [0, 1].map(() => ({ pts: new Array(340).fill(0), n: 0, ok: false, ghost: false, dx: 0, dy: 0, hit: -1, self: false, rests: false })) as [Preview, Preview]
const ghostBall: Ball = makeBall(0, 0, 0)

/** Searching for a way round is the one slow part, so the aiming line only repeats it when a ball has moved. */
const routes = [0, 1].map(() => ({ key: '', path: null as number[] | null, ghost: false, length: 0, corner: -1 }))
function aimCached(w: World, who: BallId, k: Ball['seek'], a: Ball, p: Mover): void {
  const straight = clearPath(w.solids, a.x, a.y, p.x, p.y, a.r * SLIM), c = routes[who]!
  k.sx = a.x; k.sy = a.y; k.at = 0; k.path = null; k.ghost = false
  k.length = Math.hypot(p.x - a.x, p.y - a.y)
  if (straight) return
  const key = `${Math.round(a.x / 24)},${Math.round(a.y / 24)},${Math.round(p.x / 24)},${Math.round(p.y / 24)},${w.fight.on}`
  if (c.key !== key) { aim(w, k, a, p); c.key = key; c.path = k.path; c.ghost = k.ghost; c.length = k.length; c.corner = -1; return }
  k.path = c.path; k.ghost = c.ghost; k.length = c.length
}

/** The path the partner would take if this ball struck right now. The result object is reused. */
export function preview(w: World, striker: BallId): Preview {
  const a = w.balls[striker], real = w.balls[other(striker)], o = previews[striker]
  o.n = 0
  o.ok = !a.down && a.mode !== 'seek' && a.charges > 0
  o.hit = -1
  o.self = false
  const b = ghostBall
  if (w.whirl) {
    const { dx, dy } = slingOf(w, striker)
    o.ok = o.self = true
    o.ghost = false
    o.dx = dx; o.dy = dy
    b.x = a.x; b.y = a.y; b.vx = dx * Moves.sling; b.vy = dy * Moves.sling; b.r = a.r
    fly(w, b, o)
    return o
  }
  b.x = real.x; b.y = real.y; b.vx = real.vx; b.vy = real.vy; b.r = real.r
  // The partner keeps moving while the striker is on its way.
  const k = ghostBall.seek
  aimCached(w, striker, k, a, b)
  o.ghost = k.ghost
  // Round a wall, only the last stretch matters: it decides the direction the partner is hit from.
  let x = a.x, y = a.y, before = 0
  const v = seekSpeed(k), path = k.path
  if (path) {
    const c = routes[striker]!
    if (c.corner < 0) { c.corner = path.length - 2; while (c.corner > 0 && clearPath(w.solids, path[c.corner - 2]!, path[c.corner - 1]!, b.x, b.y, a.r * SLIM)) c.corner -= 2 }
    const i = c.corner
    x = path[i]!; y = path[i + 1]!
    before = Math.max(0, k.length - Math.hypot(b.x - x, b.y - y)) / v
  }
  // An order to jump given to the partner happens at the same moment as the strike.
  const hop = w.held.on && w.held.orders[real.id].jump && real.grounded
  if (hop) b.vy = -Move.jump
  // Ink moves before Chalk in every step, so the partner is a moment further along for one of them.
  const early = striker === 0
  const moving = real.mode !== 'seek' && (!real.grounded || hop || Math.abs(b.vx) > 1)
  const drift = (): void => {
    b.vy += real.grounded && !hop ? 0 : gravityOf(real.mode, b.vy) * DT
    moveCircle(w.solids, b, (c, into) => { reflect(b, c, into, real.mode === 'hot') })
  }
  for (let i = 0; i < 90; i++) {
    if (!early && moving) drift()
    if (before > 0) before -= DT
    else {
      const dx = b.x - x, dy = b.y - y, d = Math.hypot(dx, dy)
      if (d <= a.r + b.r + 1) break
      const go = Math.min(v * DT, d) / d
      x += dx * go
      y += dy * go
      if (Math.hypot(b.x - x, b.y - y) <= a.r + b.r + 1) break
    }
    if (early && moving) drift()
  }
  const l = line(x, y, b)
  const rally = w.rally.count + (w.rally.last === striker || w.rally.dry >= Move.tire ? 0 : 1)
  w.rally.dry++ // as it will be when this strike lands
  const s = launchVector(w, b, l.x, l.y, Math.hypot(b.x - a.x, b.y - a.y), rally, true)
  w.rally.dry--
  o.dx = s.x; o.dy = s.y
  b.vx = s.x * s.speed
  b.vy = s.y * s.speed
  fly(w, b, o)
  return o
}

/** Runs a launched ball ahead and writes down its way until it hits an enemy, comes to rest or falls. */
function fly(w: World, b: Ball, o: Preview): void {
  b.climb = 0
  b.from.x = b.x; b.from.y = b.y
  o.rests = false
  let hot = true, floor = false, slow = 0
  const respond = (c: Contact, into: number): void => {
    // The same small bounces the real ball makes, launched or not.
    reflect(b, c, into, hot)
    if (c.ny < -0.6) floor = true
  }
  for (let i = 0; i < 660; i++) {
    if (i % 4 === 0) { o.pts[o.n * 2] = b.x; o.pts[o.n * 2 + 1] = b.y; o.n++ }
    if (hot && i > 15 && Math.hypot(b.vx, b.vy) < Move.cool) hot = false
    if (hot) for (const e of w.enemies) {
      if (e.act === 'dead' || e.act === 'spawn' || Math.hypot(e.x - b.x, e.y - b.y) > e.r + b.r * Hits.reach) continue
      o.pts[o.n * 2] = b.x; o.pts[o.n * 2 + 1] = b.y; o.n++
      o.hit = e.id
      return
    }
    if (b.y > w.bounds.y1) return
    climbOn(w, b)
    b.vy += (hot ? Move.hotGravity : gravityOf('free', b.vy)) * DT
    floor = false
    moveCircle(w.solids, b, respond)
    if (floor) b.vx -= Math.sign(b.vx) * Math.min(Math.abs(b.vx), (hot ? Move.hotRoll : Move.roll) * DT)
    slow = floor && Math.abs(b.vx) < 15 ? slow + 1 : 0
    if (slow > 6) break
  }
  o.rests = true
  o.pts[o.n * 2] = b.x; o.pts[o.n * 2 + 1] = b.y; o.n++
}
