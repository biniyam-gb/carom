// A set fight: the gates shut, enemies come in waves, the gates open. Also measures how tense
// things are, for the music, whether a set fight is on or not.

import { hazardAt, clearPath, touch } from './collide.ts'
import { Foes, topOf } from './enemy-core.ts'
import { radiusOf, spawnEnemy } from './enemies.ts'
import { define, num } from '../tuning.ts'
import { DT, type EnemyKind, type World } from './types.ts'

export const Fights = define('Fight', {
  first: num(0.8, 0, 5, 0.1, 'Pause before the first wave'),
  rest: num(1.5, 0, 8, 0.1, 'Pause between waves'),
  apart: num(0.45, 0, 3, 0.05, 'Pause between arrivals', 'Enemies of one wave appear one after the other'),
  near: num(270, 100, 800, 10, 'Appear at least this far away', 'Distance to the closer ball'),
  far: num(640, 300, 1500, 10, 'Appear at most this far away', 'Measured from the middle between the balls'),
})

export type Wave = readonly EnemyKind[]

/** Each kind is met by itself first, then together with something that asks for a different answer. */
export const WAVES: readonly Wave[] = [
  ['spitter', 'spitter'],
  ['ram', 'ram'],
  ['shell', 'spitter'],
  ['wisp', 'wisp'],
  ['ram', 'spitter', 'wisp'],
  ['shell', 'ram', 'wisp', 'spitter'],
]

interface Plan { waves: readonly Wave[]; queue: EnemyKind[]; next: number; side: number; tries: number; endT: number }
const plans = new WeakMap<World, Plan>()

/** Shuts the gates and begins, at the first wave or a later one. Does nothing while a fight is already on. */
export function startFight(w: World, waves: readonly Wave[] = WAVES, from = 1): void {
  if (w.fight.on || !waves.length) return
  plans.set(w, { waves, queue: [], next: 0, side: w.rand() < 0.5 ? -1 : 1, tries: 0, endT: 0 })
  const f = w.fight
  f.on = true
  f.wave = Math.max(0, Math.min(from, waves.length) - 1)
  f.waves = waves.length
  f.left = 0
  f.restT = Math.max(Fights.first, DT)
  gates(w, true)
  w.events.push({ type: 'fightStart', waves: waves.length })
}

function gates(w: World, shut: boolean): void { for (const s of w.solids) if (s.kind === 'gate') s.on = shut }

export function stepFight(w: World): void {
  feel(w)
  const f = w.fight, p = plans.get(w)
  if (!p || !f.on || w.over) return
  if (f.restT > 0) {
    f.restT -= DT
    if (f.restT > 0) return
    f.restT = 0
    p.queue = [...(p.waves[f.wave] ?? [])]
    p.next = p.tries = 0
    f.wave++
    f.left = p.queue.length
    w.events.push({ type: 'wave', n: f.wave, of: f.waves })
  }
  p.next -= DT
  if (p.queue.length && p.next <= 0) arrive(w, p)
  let left = p.queue.length
  for (const e of w.enemies) if (e.ai.wave && e.act !== 'dead') left++
  f.left = left
  if (left) { p.endT = 0; return }
  if (f.wave < f.waves) { f.restT = Math.max(Fights.rest, DT); return }
  // Let the last one fly before the gates open.
  p.endT += DT
  if (p.endT < 0.5) return
  f.on = false
  gates(w, false)
  plans.delete(w)
  w.events.push({ type: 'fightEnd' })
}

function arrive(w: World, p: Plan): void {
  const kind = p.queue[0]!, at = findSpot(w, kind, p.side, p.tries > 8)
  if (!at) {
    // No room right now, perhaps because the balls are in the way. Try again soon, and in the end go without it:
    // a fight that cannot finish would be worse than one enemy less.
    p.next = 0.25
    if (++p.tries > 24) { p.queue.shift(); p.tries = 0 }
    return
  }
  p.queue.shift()
  p.tries = 0
  p.next = Fights.apart
  p.side = -p.side
  const e = spawnEnemy(w, kind, at.x, at.y)
  e.ai.wave = e.ai.awake = 1
  e.ai.side = at.x >= at.midX ? 1 : -1
}

/** A free place on the ground, or in the air for flyers: in view, not too close to a ball, rather on the given side. */
function findSpot(w: World, kind: EnemyKind, side: number, desperate: boolean): { x: number; y: number; midX: number } | null {
  const [a, b] = w.balls, midX = (a.x + b.x) / 2, midY = (a.y + b.y) / 2, r = radiusOf(kind)
  let x0 = Math.max(w.bounds.x0 + r + 10, midX - Fights.far), x1 = Math.min(w.bounds.x1 - r - 10, midX + Fights.far)
  // Stay between the gates that hold the balls in.
  for (const s of w.solids) {
    if (s.kind !== 'gate' || !s.on || s.y1 < midY - 300 || s.y0 > midY + 300) continue
    if (s.x1 <= midX) x0 = Math.max(x0, s.x1 + r + 10)
    else if (s.x0 >= midX) x1 = Math.min(x1, s.x0 - r - 10)
  }
  let best: { x: number; y: number; midX: number } | null = null, bestScore = -Infinity
  const near = desperate ? r + a.r + 60 : Fights.near, n = 28
  for (let i = 0; i < n; i++) {
    const x = x0 + ((x1 - x0) * (i + w.rand())) / n
    for (const s of w.solids) {
      if (!s.on || s.kind === 'hazard' || s.kind === 'gate' || s.kind === 'crate') continue
      const top = topOf(s, x)
      if (top === Infinity || Math.abs(top - midY) > 420) continue
      const y = kind === 'wisp' ? top - 190 - w.rand() * 60 : top - r - 1
      if (y < w.bounds.y0 + r || touch(w.solids, x, y, r) || hazardAt(w.solids, x, y, r + 24)) continue
      const d = Math.min(Math.hypot(x - a.x, y - a.y), Math.hypot(x - b.x, y - b.y))
      if (d < near) continue
      let score = w.rand() * 60 - Math.abs(d - 420) * 0.25
      if ((x - midX) * side > 0) score += 90
      if (clearPath(w.solids, x, y - 6, a.x, a.y, 10) || clearPath(w.solids, x, y - 6, b.x, b.y, 10)) score += 200
      if (kind === 'spitter') score += Math.max(0, 100 - Math.abs(midY - y - 200) * 0.35) // likes to look down, but not from out of reach
      else if (kind !== 'wisp') {
        // Walkers want ground under them on both sides, on about the height of the balls.
        if (topOf(s, x - 90) === Infinity || topOf(s, x + 90) === Infinity) score -= 150
        score -= Math.abs(y - midY) * 0.4
      }
      for (const e of w.enemies) if (e.act !== 'dead' && Math.hypot(e.x - x, e.y - y) < e.r + r + Foes.spacing) score -= 300
      if (score > bestScore) { bestScore = score; best = { x, y, midX } }
    }
  }
  return best
}

/** How tense it is, 0..1: rises quickly, calms down slowly. */
function feel(w: World): void {
  const f = w.fight, [a, b] = w.balls
  let near = 0
  for (const e of w.enemies) {
    if (e.kind === 'dummy' || e.act === 'dead' || !e.ai.awake) continue
    const d = Math.min(Math.hypot(e.x - a.x, e.y - a.y), Math.hypot(e.x - b.x, e.y - b.y))
    if (d < 800) near += (1 - d / 1600) * (e.act === 'windup' || e.act === 'attack' ? 0.24 : 0.15)
  }
  let goal = Math.min(0.5, near)
  if (f.on) goal += 0.15 + 0.15 * (f.wave / Math.max(1, f.waves))
  for (const c of w.balls) if (c.mode === 'hot') goal += near > 0 ? 0.08 : 0.04
  goal += Math.min(0.2, Math.max(0, w.rally.count - 1) * 0.03)
  if (near > 0 && (a.down || b.down || Math.min(a.hp, b.hp) <= 1)) goal += 0.15
  goal = Math.min(1, goal)
  f.intensity += (goal - f.intensity) * (1 - Math.exp(-DT / (goal > f.intensity ? 0.5 : 2.4)))
}
