// Everything that can happen to an enemy: hits, plates, weak points, parries, staggers, being thrown, dying.

import { hitstop, reach, slowDown, threaten } from './combat.ts'
import { Foes, fliesNow, rest, setAct, staggerEnemy, type Kind } from './enemy-core.ts'
import { define, num } from '../tuning.ts'
import { DT, type Ball, type BallId, type Enemy, type EnemyKind, type SimEvent, type World } from './types.ts'

export const Shell = define('Shell', {
  health: num(36, 5, 200, 1, 'Health'),
  walk: num(85, 20, 400, 5, 'Walking speed'),
  turn: num(0.6, 0, 3, 0.05, 'Time to turn round', 'How long its back stays open after a ball goes past it'),
  windup: num(0.5, 0.2, 1.5, 0.01, 'Warning before a slam'),
  reach: num(400, 100, 800, 10, 'Longest slam'),
  leap: num(0.52, 0.2, 1.2, 0.02, 'Time in the air'),
  shock: num(96, 30, 250, 2, 'Size of the slam'),
  rest: num(1, 0.2, 3, 0.05, 'Opening after a slam', 'It cannot turn meanwhile'),
  cooldown: num(1.5, 0, 6, 0.1, 'Time between slams'),
  open: num(2.2, 0.3, 6, 0.1, 'Lies open for', 'After its slam is parried or its plates pop'),
  plates: num(4, 1, 20, 1, 'Hits that pop the plates', 'Even hits on the front get there in the end'),
  low: num(-35, -90, 45, 5, 'Plates begin at', 'Degrees above its front'),
  high: num(115, 60, 180, 5, 'Plates end at', 'Degrees above its front. 90 is the top, 180 the back'),
})

export interface Hit {
  by: BallId | -1 // -1: a returned shot
  x: number; y: number // where it was touched
  dx: number; dy: number // unit direction of the ball
  dmg: number; size: number; chain: number; clash: boolean
}

// --- where it can be hit -----------------------------------------------------------------

/** Degrees from the enemy's front, up over the top to its back: 0 front, 90 top, 180 back, negative below. */
function side(e: Enemy, h: Hit): number {
  let nx = h.x - e.x, ny = h.y - e.y
  if (Math.hypot(nx, ny) < 1) { nx = -h.dx; ny = -h.dy }
  const a = (Math.atan2(-ny, nx * e.face) * 180) / Math.PI
  return a < -90 ? a + 360 : a // the back and what is under it count as one side
}

const isPlated = (e: Enemy, h: Hit): boolean => {
  if (e.armor <= 0) return false
  const a = side(e, h)
  return a >= Shell.low && a <= Shell.high
}

function isWeak(e: Enemy, h: Hit): boolean {
  if (e.act === 'stagger') return true
  switch (e.kind) {
    case 'spitter': { // the open mouth
      if (e.act !== 'windup') return false
      const mx = e.aimX - e.x, my = e.aimY - e.y, nx = h.x - e.x, ny = h.y - e.y
      return mx * nx + my * ny > 0.25 * Math.hypot(mx, my) * Math.hypot(nx, ny)
    }
    case 'ram': { const a = side(e, h); return a > 120 && a < 240 }
    case 'shell': return side(e, h) > Shell.high
    case 'wisp': return e.act === 'recover' && !e.ai.flinch
    default: return false
  }
}

/** Where to hit for more, for drawing. Null while there is no such place. The result object is reused. */
const spot = { x: 0, y: 0 }
export function weakSpot(e: Enemy): typeof spot | null {
  if (e.act === 'dead' || e.act === 'spawn') return null
  spot.x = e.x; spot.y = e.y
  if (e.act === 'stagger') return spot
  if (e.kind === 'spitter' && e.act === 'windup') {
    const d = Math.hypot(e.aimX - e.x, e.aimY - e.y) || 1
    spot.x += ((e.aimX - e.x) / d) * e.r * 0.8
    spot.y += ((e.aimY - e.y) / d) * e.r * 0.8
    return spot
  }
  if (e.kind === 'ram' || e.kind === 'shell') { spot.x -= e.face * e.r * 0.85; return spot }
  return e.kind === 'wisp' && e.act === 'recover' && !e.ai.flinch ? spot : null
}

/** Its body is a weapon right now. */
export const isDangerous = (e: Enemy): boolean => e.act === 'attack' && (e.kind === 'ram' || e.kind === 'shell' || e.kind === 'wisp')

const CAUSE: Record<EnemyKind, string> = {
  dummy: 'a dummy', spitter: "a spitter's shot", ram: 'a charging ram', shell: "a shell's slam", wisp: 'a diving wisp',
  dredger: "a dredger's bucket", winder: "a winder's handle", listener: 'a listener', knee: 'Longshanks', head: 'Longshanks',
}
export const causeOf = (k: EnemyKind): string => CAUSE[k]

// --- being hit ---------------------------------------------------------------------------

/** A hot or striking ball touches an enemy. The kill event, if any, is always the last one it adds. */
export function takeHit(w: World, e: Enemy, k: Kind, h: Hit): 'armor' | 'hit' | 'kill' | 'miss' {
  if (e.act === 'dead' || e.act === 'spawn') return 'miss'
  if (h.by >= 0 && !h.clash && e.hitBy[h.by as BallId] > 0) return 'miss'
  if (e.ai.slip > 0 && !h.clash) return 'miss' // a wisp in the middle of its dodge
  let parried = false
  if (h.by >= 0 && !h.clash && isDangerous(e)) {
    // The ball met an attack: settle that first, so a parry counts no matter which side noticed the contact.
    const l = Math.hypot(e.vx, e.vy) || 1
    const how = threaten(w, h.by as BallId, { x: h.x, y: h.y, dx: e.vx / l, dy: e.vy / l, cause: causeOf(e.kind), what: 'body' })
    if (how === 'hurt') { e.ai['met' + h.by] = 1; return 'miss' }
    parried = how === 'parry'
    if (how === 'deflect') stopAttack(e)
  }
  return strike(w, e, k, h, parried)
}

/** An attack that was knocked away: no stagger, but it is over. */
function stopAttack(e: Enemy): void {
  rest(e, 0.6, 1.2)
  e.vx *= 0.2
}

function strike(w: World, e: Enemy, k: Kind, h: Hit, parried: boolean): 'armor' | 'hit' | 'kill' {
  // Two balls at once crush the plates, and a parried slam has none to hide behind.
  if (!parried && !h.clash && isPlated(e, h)) {
    w.events.push({ type: 'armor', enemy: e.id, kind: e.kind, x: h.x, y: h.y, dx: h.dx, dy: h.dy })
    if (e.grounded && e.act !== 'windup') e.vx += h.dx * 160
    e.ai.crack += 1 / Shell.plates
    if (e.ai.crack > 0.999) openUp(w, e, Shell.open * 0.8)
    return 'armor'
  }
  const weak = parried || isWeak(e, h), inAir = !fliesNow(e, k) && !e.grounded && e.airT > 0.06
  const dmg = Math.max(1, Math.round(h.dmg * (weak ? Foes.weak : 1) * (inAir ? Foes.juggle : 1)))
  const size = Math.min(1, Math.max(h.size + (weak ? 0.2 : 0), parried || h.clash ? 0.85 : 0))
  const before = e.hp
  e.hp -= dmg
  e.hitT = 0
  e.hitDx = h.dx
  e.hitDy = h.dy
  e.ai.awake = 1
  e.ai.sleep = 0
  if (h.by >= 0) e.ai.target = h.by
  w.events.push({ type: 'hit', enemy: e.id, kind: e.kind, by: h.by, x: h.x, y: h.y, dx: h.dx, dy: h.dy, dmg, size, weak, chain: h.chain, clash: h.clash })

  if (e.hp <= 0 && e.kind === 'dummy') e.hp = 1 // there for practice: it only pretends
  if (e.hp <= 0) {
    die(w, e, h.by < 0 ? 'shot' : 'ball', h.x, h.y, h.dx, h.dy, Math.min(1, (dmg - before) / e.maxHp))
    throwEnemy(e, k, h.dx, h.dy, Math.min(1, size + 0.35))
    return 'kill'
  }
  throwEnemy(e, k, h.dx, h.dy, size)
  if (parried && e.kind === 'shell') openUp(w, e, Shell.open)
  else if (size >= Foes.heavy || weak || h.clash || (e.kind === 'dummy' && before > 1 && e.hp === 1)) staggerEnemy(w, e, Foes.stagger * k.stagger * (parried ? 1.4 : 1))
  else if (e.act !== 'stagger') {
    // Even a light hit interrupts whatever it was doing.
    rest(e, Foes.flinch, Math.max(e.ai.cool, 0.6))
    e.ai.flinch = 1
  }
  return 'hit'
}

/** The plates pop off: it lies on its back and can be hit anywhere. */
function openUp(w: World, e: Enemy, dur: number): void {
  e.ai.crack = 0
  staggerEnemy(w, e, dur)
}

/** Sends an enemy flying the way it was hit, with a little lift so that it can be hit again in the air. */
export function throwEnemy(e: Enemy, k: Kind, dx: number, dy: number, size: number): void {
  const v = (Foes.knock + Foes.knockMore * size) / k.weight
  e.ai.thrown = 1
  if (fliesNow(e, k)) { e.vx = dx * v; e.vy = dy * v; return }
  const up = (Foes.lift * (0.65 + 0.5 * size) * (e.grounded ? 1 : 1.15)) / Math.sqrt(k.weight)
  e.vx = e.vx * 0.2 + dx * v
  if (!e.grounded && dy > 0.6) e.vy = dy * v // smashed down out of the air
  else e.vy = Math.min((e.grounded && dy > 0 ? -dy * 0.3 : dy) * v - up, -up)
  e.grounded = false
  e.y -= 1
}

export function die(w: World, e: Enemy, how: 'ball' | 'shot' | 'hazard' | 'pit', x: number, y: number, dx: number, dy: number, overkill: number): void {
  e.hp = 0
  e.token = false
  e.ai.want = 0
  setAct(e, 'dead', Foes.corpse)
  let last = false
  if (e.ai.wave && w.fight.on) {
    w.fight.left = Math.max(0, w.fight.left - 1)
    last = w.fight.left === 0 && w.fight.wave >= w.fight.waves
  }
  w.events.push({ type: 'kill', enemy: e.id, kind: e.kind, x, y, dx, dy, overkill: Math.max(0, overkill), last, how })
  // The ball code gives its own hits their pause; for everything else it happens here.
  if (how !== 'ball') pause(w, last)
}

function pause(w: World, last: boolean): void {
  hitstop(w, 0.06)
  if (last) slowDown(w, 0.25, 0.5)
}

const lastEvent = (w: World): SimEvent | undefined => w.events[w.events.length - 1]

/**
 * The enemy's body as an attack: a circle that hurts, is parried or is knocked away. Each ball is met
 * once per attack. A direction of 0, 0 pushes outward. True if a ball put an end to the attack.
 */
export function strikeBalls(w: World, e: Enemy, k: Kind, x: number, y: number, r: number, dx: number, dy: number): boolean {
  for (const b of w.balls) {
    if (e.ai['met' + b.id]! > 0) continue
    const d = Math.hypot(b.x - x, b.y - y)
    if (d > r + reach(b)) continue
    const nx = d > 1 ? (b.x - x) / d : dx, ny = d > 1 ? (b.y - y) / d : dy, out = !dx && !dy
    const ax = out ? nx : dx, ay = out ? ny : dy
    const how = threaten(w, b.id, { x: x + nx * r, y: y + ny * r, dx: ax, dy: ay, cause: causeOf(e.kind), what: 'body' })
    if (how === 'safe') continue
    e.ai['met' + b.id] = 1
    if (how === 'deflect') { stopAttack(e); return true }
    if (how === 'parry') { parryBody(w, e, k, b, ax, ay); return true }
  }
  return false
}

function parryBody(w: World, e: Enemy, k: Kind, b: Ball, ax: number, ay: number): void {
  // Thrown the way the ball flies, or back where it came from if the ball hardly moves.
  const v = Math.hypot(b.vx, b.vy), dx = v > 100 ? b.vx / v : -ax, dy = v > 100 ? b.vy / v : -ay
  const how = strike(w, e, k, { by: b.id, x: b.x, y: b.y, dx, dy, dmg: Foes.parryDamage / Foes.weak, size: 0.85, chain: b.chain, clash: false }, true)
  const end = lastEvent(w)
  if (how === 'kill' && end?.type === 'kill') pause(w, end.last)
}

/** Common clocks of an enemy. */
export function tickHurt(e: Enemy): void {
  e.hitT += DT
  e.hitBy[0] = Math.max(0, e.hitBy[0] - DT)
  e.hitBy[1] = Math.max(0, e.hitBy[1] - DT)
  if (e.ai.slip > 0) e.ai.slip -= DT
}
