// Puts the simulation together: one world, one step, the same result every time for the same presses.

import { BALL_R, lateClash, makeBall, pressJump, pressStrike, stepBalls } from './balls.ts'
import { Rules, heal, wake } from './combat.ts'
import { spawnEnemy, stepEnemies, stepShots } from './enemies.ts'
import { startFight, stepFight } from './fight.ts'
import { makeGiant, stepGiant } from './giant.ts'
import { easeOf } from './level.ts'
import { hearStep } from './noise.ts'
import { stepRest, stepStory } from './story.ts'
import type { Room } from './room.ts'
import { stepStyle } from './style.ts'
import { DT, type Press, type World } from './types.ts'

function seeded(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Starts at the last lit checkpoint when given one, with everything else fresh. */
export function createWorld(room: Room, seed = 1, at?: { x: number; y: number }, level: World['assist']['level'] = 'normal', fresh = false): World {
  const p = at ?? room.spawn
  const w: World = {
    t: 0, tick: 0, rand: seeded(seed),
    balls: [makeBall(0, p.x - 45, p.y - BALL_R), makeBall(1, p.x + 45, p.y - BALL_R)],
    enemies: [], shots: [], solids: room.solids,
    bells: room.bells.map((b) => ({ r: 34, ...b, t: 99 })),
    checkpoints: room.checkpoints.map((c) => ({ ...c, lit: !!at && c.x <= at.x })),
    signs: room.signs.map((s) => ({ ...s, seen: 0 })),
    events: [], freeze: 0, slow: { scale: 1, t: 0 },
    rally: { count: 0, best: 0, last: -1, t: 0, dry: 0 }, style: { points: 0, rank: 0, recent: [] },
    fight: { on: false, wave: 0, waves: 0, left: 0, restT: 0, intensity: 0 },
    bounds: room.bounds, spawn: { ...p }, over: null,
    assist: { invincible: false, aim: true, slowTelegraphs: false, level }, nextId: 1, fresh: null, rule: null,
    place: room.place ?? 'test', awake: 0, noises: [], decor: room.decor ?? [], giant: null, resonance: 0, resting: 0,
    tales: (room.tales ?? []).map((t) => ({ who: '', ...t, near: false, t: 0, told: false })),
    opening: fresh && room.place === 'well' ? { t: 0 } : null, silent: fresh && room.place === 'well',
    held: { on: false, orders: [{ jump: false, strike: false }, { jump: false, strike: false }] }, whirl: null,
  }
  for (const b of w.balls) b.hp = b.maxHp = Math.max(1, easeOf(w).pips + Rules.pips)
  for (const e of room.enemies) spawnEnemy(w, e.kind, e.x, e.y)
  if (room.giant) makeGiant(w, room.giant)
  w.events.length = 0
  return w
}

export function step(w: World, presses: Press[]): void {
  if (w.opening) {
    // The first lines, over black. Any key goes on.
    w.opening.t += DT
    if (w.opening.t < OPENING && !(presses.length && w.opening.t > 0.4)) return
    w.opening = null
    w.events.push({ type: 'opening', over: true })
    return
  }
  // Presses count even while time stands still, so nothing is ever swallowed by a hitstop.
  for (const p of presses) {
    if (p === 'freeze') { hold(w, !w.held.on); continue }
    if (w.held.on) { order(w, p); continue }
    if (p === 'inkJump') pressJump(w.balls[0])
    else if (p === 'chalkJump') pressJump(w.balls[1])
    else if (p === 'inkStrike') pressStrike(w.balls[0])
    else pressStrike(w.balls[1])
  }
  if (w.held.on) return
  const from = w.events.length
  if (w.freeze > 0) {
    w.freeze -= DT
    if (!lateClash(w)) return
  } else {
    w.fresh = null
    w.t += DT
    w.tick++
    for (const b of w.balls) { b.px = b.x; b.py = b.y; b.pangle = b.angle }
    for (const e of w.enemies) { e.px = e.x; e.py = e.y }
    for (const s of w.shots) { s.px = s.x; s.py = s.y }
    for (const b of w.bells) b.t += DT
    ;(w.rule ?? stepBalls)(w)
    stepEnemies(w)
    stepShots(w)
    if (w.giant) stepGiant(w)
    stepFight(w)
    places(w)
    stepRest(w, from)
    stepStory(w, from)
    hearStep(w, from)
  }
  for (let i = from; i < w.events.length; i++) if (w.events[i]!.type === 'bell' && !w.fight.on && w.place === 'test') { startFight(w); break }
  if (w.place === 'test') stepStyle(w, from) // the story keeps no score
  // Slow motion and the wait for a retry run on real time, so slowing the world does not stretch them.
  const real = w.slow.t > 0 ? DT / w.slow.scale : DT
  w.slow.t = Math.max(0, w.slow.t - real)
  if (w.slow.t === 0) w.slow.scale = 1
  if (w.over && (w.over.t += real) >= Rules.retry && !w.events.some((e) => e.type === 'retry')) w.events.push({ type: 'retry' })
}

/** Seconds of the opening, long enough to read three short lines. */
export const OPENING = 11

function places(w: World): void {
  for (const s of w.signs) if (w.balls.some((b) => b.x > s.x && b.x < s.x + s.w && b.y > s.y && b.y < s.y + s.h)) s.seen += DT
  for (const c of w.checkpoints) {
    if (c.lit || !w.balls.some((b) => !b.down && Math.abs(b.x - c.x) < 60 && b.y > c.y - 260 && b.y < c.y + 20)) continue
    c.lit = true
    w.spawn = { x: c.x, y: c.y }
    for (const b of w.balls) wake(w, b.id, 1)
    heal(w, 9)
    w.events.push({ type: 'checkpoint', x: c.x, y: c.y })
  }
  // With no danger around, a downed ball gets up by itself, just slowly.
  if (!w.fight.on && w.fight.intensity < 0.15) for (const b of w.balls) if (b.down) wake(w, b.id, DT / 5)
}

/** Stops time, or lets it go on and carries out every order at the same moment. */
export function hold(w: World, on: boolean): void {
  if (w.over || w.held.on === on) return
  w.held.on = on
  w.events.push({ type: 'hold', on })
  if (on) return
  for (const b of w.balls) {
    const o = w.held.orders[b.id]
    if (o.jump) pressJump(b)
    if (o.strike) pressStrike(b)
    o.jump = o.strike = false
  }
}

/** The same button once more takes the order back. */
function order(w: World, p: Press): void {
  const id = p.startsWith('ink') ? 0 : 1, what = p.endsWith('Jump') ? 'jump' : 'strike', b = w.balls[id], o = w.held.orders[id]
  const can = !b.down && (!!w.whirl || (what === 'strike' ? b.charges > 0 && b.mode !== 'seek' : b.mode !== 'seek' && (b.grounded || b.mode === 'hot')))
  if (!o[what] && !can) { w.events.push({ type: 'denied', ball: id, what }); return }
  o[what] = !o[what]
  // A ball does one thing at a time.
  if (o[what] && o[what === 'jump' ? 'strike' : 'jump']) {
    o[what === 'jump' ? 'strike' : 'jump'] = false
    w.events.push({ type: 'order', ball: id, what: what === 'jump' ? 'strike' : 'jump', on: false })
  }
  w.events.push({ type: 'order', ball: id, what, on: o[what] })
}
