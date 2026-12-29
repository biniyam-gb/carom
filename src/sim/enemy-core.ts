// What all enemies share: numbers, acts, walking, being thrown, finding a target and taking turns.
//
// How to read an enemy from outside (drawing, effects, sound):
//   act, actT / actDur   what it is doing and how far along it is. idle and move have no end; their actDur is 1.
//   aimX, aimY           the world point its attack goes to. It follows the target during the first part of a
//                        windup, then ai.locked becomes 1 and it stays where it is.
//   ai.awake             1 once it has noticed the balls
//   ai.air               1 for a dummy that hangs in the air
//   ai.thrown            1 while it flies or slides because of a hit
//   ai.ready             wisp: 1 while it can still dodge
//   ai.flinch            1 while recover comes from being hit, 0 while it is the pause after an attack
//   ai.crack             shell: 0..1, how close the plates are to popping open
//   armor                shell: 1 with its plates on (front and top), 0 while it lies open

import { define, num } from '../tuning.ts'
import { easeOf } from './level.ts'
import { bounce, hazardAt, moveCircle, slide, type Contact } from './collide.ts'
import { DT, type Ball, type BallId, type Enemy, type EnemyAct, type Solid, type World } from './types.ts'

export const Foes = define('Enemies', {
  attackers: num(0, -1, 6, 1, 'More attackers at once', 'On top of what the difficulty allows. The others wait for their turn'),
  gap: num(0.4, 0, 2, 0.05, 'Pause between attacks', 'Two attacks never begin closer together than this'),
  quiet: num(1.2, 0.3, 5, 0.1, 'Longest quiet', 'After this many seconds without an attack, enemies come closer faster and cut their pauses short'),
  notice: num(720, 200, 2000, 20, 'Notices a ball within'),
  health: num(1, 0.25, 4, 0.05, 'Health', 'Multiplies every enemy that appears from now on'),
  lock: num(0.4, 0, 0.9, 0.05, 'Aim is fixed after', 'Share of the warning in which the aim still follows the target'),
  slow: num(1.5, 1, 3, 0.1, 'Slower warnings', 'How much longer warnings last with that assist on'),
  spacing: num(36, 0, 200, 2, 'Distance to each other'),
  weak: num(1.75, 1, 4, 0.05, 'Weak point damage'),
  juggle: num(1.2, 1, 3, 0.05, 'Damage while in the air'),
  heavy: num(0.8, 0.2, 1, 0.05, 'Weight that staggers', 'A hit at least this heavy staggers, 1 is the heaviest'),
  stagger: num(1.1, 0.2, 4, 0.1, 'Stagger time'),
  flinch: num(0.32, 0, 1.5, 0.02, 'Flinch time', 'After a light hit'),
  parryDamage: num(8, 0, 40, 1, 'Damage of a parry', 'To a charging, diving or slamming enemy. The ball usually hits right after it'),
  knock: num(230, 0, 1500, 10, 'Knockback'),
  knockMore: num(620, 0, 2000, 10, 'Knockback of a heavy hit', 'Added at full weight'),
  lift: num(310, 0, 900, 10, 'Lift', 'Upward throw of every hit'),
  gravity: num(2000, 500, 5000, 50, 'Gravity on enemies'),
  float: num(0.5, 0.1, 1, 0.05, 'Float after a hit', 'Gravity right after a hit in the air. Lower is easier to juggle'),
  slam: num(560, 100, 2000, 20, 'Wall slam speed', 'Thrown into a wall faster than this, an enemy staggers'),
  corpse: num(0.5, 0.1, 2, 0.05, 'Time a beaten enemy flies'),
})

export interface Kind {
  r: number
  weight: number // how hard it is to throw
  flies: boolean
  stagger: number // multiplies the stagger time
  hp: () => number
  setup?: (w: World, e: Enemy) => void
  /** Runs while it is idle, moving, winding up or attacking. The other acts are the same for everyone. */
  think: (w: World, e: Enemy) => void
}

// --- acts --------------------------------------------------------------------------------

export function setAct(e: Enemy, act: EnemyAct, dur = 1): void {
  e.act = act
  e.actT = 0
  e.actDur = Math.max(dur, DT)
}

/** Starts to show an attack. x, y is where the warning belongs. */
export function windup(w: World, e: Enemy, dur: number, x = e.x, y = e.y): void {
  const d = dur * easeOf(w).warn * (w.assist.slowTelegraphs ? Foes.slow : 1)
  setAct(e, 'windup', d)
  e.ai.locked = 0
  w.events.push({ type: 'windup', enemy: e.id, kind: e.kind, x, y, dur: d })
}

/** True while the aim may still follow the target. Afterwards it is fixed, so moving away works. */
export function aiming(e: Enemy): boolean {
  if (e.actT < e.actDur * Foes.lock) return true
  e.ai.locked = 1
  return false
}

export function attack(w: World, e: Enemy, dur: number, dx: number, dy: number, x = e.x, y = e.y): void {
  setAct(e, 'attack', dur)
  e.ai.met0 = e.ai.met1 = 0
  w.events.push({ type: 'attack', enemy: e.id, kind: e.kind, x, y, dx, dy })
}

/** The attack is over: the opening for the player, and the turn goes to someone else. */
export function rest(e: Enemy, dur: number, cooldown: number): void {
  setAct(e, 'recover', dur)
  e.token = false
  e.ai.cool = cooldown
  e.ai.flinch = 0
}

export function staggerEnemy(w: World, e: Enemy, dur: number): void {
  e.token = false
  e.ai.cool = Math.max(e.ai.cool, 0.5)
  if (e.act === 'stagger') {
    // Hits on a staggered enemy keep it open a little longer, but never start the whole time again.
    e.actT = Math.min(e.actT, Math.max(0, e.actDur - 0.5))
    return
  }
  setAct(e, 'stagger', dur)
  e.armor = 0 // off balance means open, also for the shell
  w.events.push({ type: 'stagger', enemy: e.id, kind: e.kind, x: e.x, y: e.y })
}

// --- targets and turns -------------------------------------------------------------------

/** Who may attack when. Kept beside the world because nobody else needs it. */
interface Turns { gap: number; quiet: number; hurry: boolean }
const turns = new WeakMap<World, Turns>()
export function turnsOf(w: World): Turns {
  let t = turns.get(w)
  if (!t) turns.set(w, t = { gap: 0, quiet: 0, hurry: false })
  return t
}

export const targetOf = (w: World, e: Enemy): Ball | null => e.ai.target < 0 ? null : w.balls[e.ai.target as BallId]

/** Notices balls, and picks the one to go for: near, standing, and rather not one that is flying as a weapon. */
export function lookAround(w: World, e: Enemy): void {
  let best = -1, bestD = Infinity, nearest = Infinity
  for (const b of w.balls) {
    if (b.down) continue
    const d = Math.hypot(b.x - e.x, b.y - e.y)
    nearest = Math.min(nearest, d)
    const cost = d + (b.mode === 'free' ? 0 : 160) + (b.inv > 0 ? 200 : 0) - (e.ai.target === b.id ? 90 : 0)
    if (cost < bestD) { bestD = cost; best = b.id }
  }
  if (nearest < Foes.notice) { e.ai.awake = 1; e.ai.sleep = 0 }
  else if (e.ai.awake && !e.ai.wave && nearest > Foes.notice * 1.5) {
    e.ai.sleep += DT
    if (e.ai.sleep > 3) e.ai.awake = 0
  }
  // The target of an attack that has begun does not change.
  if (e.act !== 'windup' && e.act !== 'attack') e.ai.target = best
}

/** Close enough to the balls to be on screen: an attack from outside it would not be fair. */
export function onScreen(w: World, e: Enemy): boolean {
  const [a, b] = w.balls, wide = e.kind === 'spitter' && turnsOf(w).hurry ? 1300 : 740
  return Math.abs(e.x - (a.x + b.x) / 2) < wide && Math.abs(e.y - (a.y + b.y) / 2) < 460
}

/** Asks for a turn. True once it has one, which is the moment to start the windup. */
export function askTurn(w: World, e: Enemy, inReach: boolean): boolean {
  const ok = inReach && e.ai.awake === 1 && e.ai.cool <= (turnsOf(w).hurry ? 1 : 0) && onScreen(w, e)
  if (e.token) {
    if (ok) return true
    e.token = false // the moment passed before it could begin
  }
  e.ai.want = ok ? 1 : 0
  return false
}

/** Hands out turns: only a few attack at once, the longest waiting first, and it never stays quiet for long. */
export function dealTurns(w: World): void {
  const t = turnsOf(w)
  t.gap -= DT
  let busy = 0, awake = 0, showing = false, next: Enemy | null = null
  for (const e of w.enemies) {
    if (e.kind === 'dummy' || e.act === 'dead') continue
    if (e.ai.awake && e.act !== 'spawn') awake++
    if (e.token) busy++
    if (e.act === 'windup' || e.act === 'attack') showing = true
    if (!e.ai.want) { e.ai.waited = 0; continue }
    e.ai.waited += DT
    if (!next || e.ai.waited > next.ai.waited) next = e
  }
  t.quiet = showing || !awake ? 0 : t.quiet + DT
  t.hurry = t.quiet > Foes.quiet
  if (next && busy < easeOf(w).attackers + Foes.attackers && t.gap <= 0) {
    next.token = true
    next.ai.want = next.ai.waited = 0
    t.gap = Foes.gap
  }
}

// --- terrain -----------------------------------------------------------------------------

/** Height of the upper side of a solid above or below x, or Infinity beside it. */
export function topOf(s: Solid, x: number): number {
  const p = s.pts, n = p.length
  let top = Infinity
  if (x < s.x0 || x > s.x1) return top
  for (let i = 0; i < n; i += 2) {
    const ax = p[i]!, ay = p[i + 1]!, bx = p[(i + 2) % n]!, by = p[(i + 3) % n]!
    if ((x < ax && x < bx) || (x > ax && x > bx)) continue
    top = Math.min(top, ax === bx ? Math.min(ay, by) : ay + ((by - ay) * (x - ax)) / (bx - ax))
  }
  return top
}

/** The first ground below a point, at most `max` away. Infinity if there is none, or if it is spikes. */
export function floorBelow(solids: Solid[], x: number, y: number, max: number): number {
  let best = Infinity, spikes = false
  for (const s of solids) {
    if (!s.on || s.x1 < x || s.x0 > x || s.y1 < y || s.y0 > y + max) continue
    const top = topOf(s, x)
    if (top > y + max || (s.kind === 'ledge' && top < y)) continue
    const at = Math.max(top, y) // inside something: it stands right here
    if (at < best) { best = at; spikes = s.kind === 'hazard' }
  }
  return spikes ? Infinity : best
}

/** Would a step this way go over an edge or into spikes? `drop` is how far down it is willing to fall. */
export function edgeAhead(w: World, e: Enemy, dir: number, drop = 48): boolean {
  return floorBelow(w.solids, e.x + dir * (e.r + 12), e.y, e.r + drop) === Infinity || hazardAt(w.solids, e.x + dir * 22, e.y, e.r) !== null
}

/** Speed that lands on a spot from above, after about `T` seconds or longer if it is high up. Returns the time it takes. */
export function leapTo(e: Enemy, x: number, floor: number, T: number): number {
  const dy = floor - e.r - e.y, g = Foes.gravity
  // It has to be on its way down at the end, or it would pass through a ledge instead of landing on it.
  T = Math.max(T, (240 + Math.sqrt(Math.max(0, 240 * 240 - 2 * g * dy))) / g)
  e.vx = (x - e.x) / T
  e.vy = dy / T - (g * T) / 2
  e.grounded = false
  e.ai.thrown = 0
  e.y -= 1
  return T
}

/** Follows a target that sits higher up: walks near the next ledge and hops onto it. True while it is busy with that. */
export function climb(w: World, e: Enemy, t: Ball, speed: number): boolean {
  const a = e.ai
  a.low = e.y - t.y > 170 ? a.low + DT : 0
  if (a.low < 0.6 || !e.grounded) return false
  let gx = 0, top = Infinity, best = Infinity
  for (const s of w.solids) {
    const up = e.y + e.r - s.y0
    if (s.kind !== 'ledge' || !s.on || up < 90 || up > 340 || s.y0 < t.y - 60) continue
    const x = Math.max(s.x0 + e.r + 12, Math.min(s.x1 - e.r - 12, e.x)), d = Math.abs(x - e.x) + Math.abs(x - t.x) * 0.5
    if (d < best) { best = d; gx = x; top = s.y0 }
  }
  if (top === Infinity) return false
  const dx = gx - e.x
  if (Math.abs(dx) < 240) {
    a.low = -0.4
    leapTo(e, gx, top, 0.4)
    if (e.act !== 'move') setAct(e, 'move')
    return true
  }
  if (edgeAhead(w, e, Math.sign(dx)) || a.wall === -Math.sign(dx)) return false
  a.go = Math.sign(dx) * speed
  if (e.act !== 'move') setAct(e, 'move')
  return true
}

/** Is there ground all the way from one place to another? A ram does not set off across a gap. */
export function groundBetween(w: World, x0: number, x1: number, y: number): boolean {
  const n = Math.ceil(Math.abs(x1 - x0) / 50)
  for (let i = 1; i < n; i++) if (floorBelow(w.solids, x0 + ((x1 - x0) * i) / n, y, 130) === Infinity) return false
  return true
}

// --- motion ------------------------------------------------------------------------------

export const fliesNow = (e: Enemy, k: Kind): boolean => k.flies || e.ai.air === 1

export const toward = (v: number, goal: number, most: number): number => v < goal ? Math.min(goal, v + most) : Math.max(goal, v - most)

// One handler for every enemy instead of a new function each step.
let mover: Enemy, impact = 0
function onTouch(c: Contact, into: number): void {
  const e = mover
  if (c.ny < -0.6) {
    if (e.ai.thrown && into > 460) { bounce(e, c, into, 0.32); return }
    slide(e, c, into)
    e.grounded = true
    e.ai.gnx = c.nx
    e.ai.gny = c.ny
    return
  }
  if (Math.abs(c.nx) > 0.7) { e.ai.wall = c.nx > 0 ? 1 : -1; impact = Math.max(impact, into) }
  if (e.ai.thrown) bounce(e, c, into, 0.4)
  else slide(e, c, into)
}

const STICK = 60 // small pull into the ground that keeps walkers on slopes

/** Moves an enemy that walks: `ai.go` is the speed it wants along the ground, `ai.grip` how fast it gets there. */
export function moveWalker(w: World, e: Enemy): void {
  if (e.grounded) {
    const tx = -e.ai.gny, ty = e.ai.gnx
    const v = toward(e.vx * tx + e.vy * ty, e.ai.go, e.ai.grip * DT)
    e.vx = tx * v - e.ai.gnx * STICK
    e.vy = ty * v - e.ai.gny * STICK
    if (e.ai.thrown && Math.abs(v) < 90) e.ai.thrown = 0
  } else {
    const hung = e.ai.thrown && e.hitT < 0.28 ? Foes.float : 1
    e.vy = Math.min(e.vy + Foes.gravity * hung * DT, 1500)
  }
  collide(w, e)
}

export function moveFlyer(w: World, e: Enemy): void {
  if (e.ai.thrown) {
    const keep = Math.exp(-3.2 * DT)
    e.vx *= keep
    e.vy *= keep
    if (Math.hypot(e.vx, e.vy) < 170) e.ai.thrown = 0
  }
  collide(w, e)
  e.ai.floor = e.grounded ? 1 : 0 // touched it just now
  e.grounded = false
}

function collide(w: World, e: Enemy): void {
  mover = e
  impact = 0
  e.grounded = false
  e.ai.wall = 0
  moveCircle(w.solids, e, onTouch, !e.ai.flying)
  e.airT = e.grounded ? 0 : e.airT + DT
  if (impact > Foes.slam && e.ai.thrown && e.act !== 'dead' && e.act !== 'stagger') staggerEnemy(w, e, Foes.stagger)
}

/** Which way the others push, about -1..1, so that enemies do not stand inside each other. */
export function crowdX(w: World, e: Enemy): number {
  let push = 0
  for (const o of w.enemies) {
    if (o === e || o.act === 'dead' || o.kind === 'dummy' || Math.abs(o.y - e.y) > 90) continue
    const dx = e.x - o.x, gap = e.r + o.r + Foes.spacing - Math.abs(dx)
    if (gap > 0) push += ((dx || e.id - o.id) > 0 ? 1 : -1) * Math.min(1, gap / 40)
  }
  return Math.max(-1, Math.min(1, push))
}

/**
 * Picks the side of the target with fewer enemies on it, so that they come from both sides.
 * Being unable to get any further for a while also changes the side, which keeps them from grinding at a wall.
 */
export function pickSide(w: World, e: Enemy, t: Ball): void {
  const a = e.ai
  a.sideT -= DT
  if (a.blocked > 0.6) { a.side = -a.side; a.blocked = 0; a.sideT = 2.5; return }
  if (a.sideT > 0) return
  a.sideT = 1 + w.rand() * 0.8
  let left = 0, right = 0
  for (const o of w.enemies) {
    if (o === e || o.act === 'dead' || o.kind === 'dummy' || !o.ai.awake) continue
    if ((o.kind === 'spitter' ? o.x - t.x : o.ai.side) > 0) right++
    else left++
  }
  const here = e.x >= t.x ? 1 : -1
  a.side = left === right ? here : right > left ? -1 : 1
}

/** Walks to a comfortable distance beside the target, facing it. Stops at edges. */
export function prowl(w: World, e: Enemy, t: Ball, near: number, far: number, speed: number): void {
  const a = e.ai, at = (e.x - t.x) * a.side
  let go = 0
  if (at < near || at > far) go = Math.max(-1, Math.min(1, (t.x + a.side * (near + far) * 0.5 - e.x) / 60)) * speed
  // The target is further down: keep going one way until there is an edge to drop from.
  const above = t.y - e.y > 120
  if (!above) a.down = 0
  else { if (!a.down) a.down = t.x > e.x ? 1 : -1; go = a.down * speed }
  go += crowdX(w, e) * speed * 0.6
  go = Math.max(-speed, Math.min(speed, go))
  const dir = Math.sign(go)
  if (Math.abs(go) > 10 && (a.wall === -dir || (e.grounded && edgeAhead(w, e, dir, above ? 700 : 48)))) { go = 0; a.down = -a.down; a.blocked += DT }
  else a.blocked = Math.max(0, a.blocked - DT * 0.5)
  a.go = go
  a.grip = 1100
  const act = Math.abs(go) > 15 ? 'move' : 'idle'
  if (e.act !== act) setAct(e, act)
}

/** Nothing to do yet: small walks around home. */
export function wander(w: World, e: Enemy, speed: number): void {
  const a = e.ai
  a.roam -= DT
  if (a.roam <= 0) { a.roam = 1.2 + w.rand() * 2; a.spot = w.rand() < 0.4 ? e.x : e.homeX + (w.rand() - 0.5) * 220 }
  const d = a.spot - e.x, dir = Math.sign(d)
  if (Math.abs(d) < 8 || a.wall === -dir || edgeAhead(w, e, dir)) { a.go = 0; a.spot = e.x }
  else { a.go = dir * speed; e.face = dir > 0 ? 1 : -1 }
  const act = a.go ? 'move' : 'idle'
  if (e.act !== act) setAct(e, act)
}

export function faceTo(e: Enemy, x: number): void { if (Math.abs(x - e.x) > 4) e.face = x > e.x ? 1 : -1 }
