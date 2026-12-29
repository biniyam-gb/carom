// One step of the lab: whatever idea is being tried moves the balls, the rest of the world is the game's own.

import { stepEnemies, stepShots } from '../sim/enemies.ts'
import { DT, type World } from '../sim/types.ts'
import { createWorld } from '../sim/world.ts'
import { course, noKeys, type Idea, type Keys } from './kit.ts'

export interface Run { w: World; idea: Idea; s: any; clear: number }

export function begin(idea: Idea, at?: { x: number; y: number }): Run {
  const w = createWorld(course(), 1, at, 'normal')
  // Both lie on the ground, Ink on the left.
  const x = (at ?? w.spawn).x, y = (at ?? { y: 0 }).y - 26.5
  w.balls.forEach((b, i) => { b.x = b.px = x + (i ? 45 : -45); b.y = b.py = y; b.grounded = true })
  const r: Run = { w, idea, s: null, clear: 0 }
  r.s = idea.start(w)
  return r
}

/** Uses up the presses. While a hit freezes time they are kept for afterwards. */
export function step(r: Run, k: Keys): void {
  const { w } = r
  if (w.freeze > 0) { w.freeze -= DT; return }
  w.t += DT
  w.tick++
  for (const b of w.balls) {
    b.px = b.x; b.py = b.y; b.pangle = b.angle
    b.modeT += DT; b.airT += DT; b.floorT += DT; b.wallT += DT; b.jumpT += DT
    b.inv = Math.max(0, b.inv - DT)
    b.guard = Math.max(0, b.guard - DT)
    b.parryT = Math.max(0, b.parryT - DT)
  }
  for (const e of w.enemies) { e.px = e.x; e.py = e.y }
  for (const s of w.shots) { s.px = s.x; s.py = s.y }
  const keys = { ...k }
  Object.assign(k, noKeys(), { left: k.left, right: k.right, up: k.up, down: k.down })
  r.idea.step(w, r.s, keys)
  for (const b of w.balls) b.angle += b.spin * DT
  stepEnemies(w)
  stepShots(w)
  for (const c of w.checkpoints) if (!c.lit && w.balls.some((b) => Math.abs(b.x - c.x) < 70 && b.y > c.y - 260 && b.y < c.y + 20)) {
    c.lit = true
    w.spawn = { x: c.x, y: c.y }
    for (const b of w.balls) b.hp = b.maxHp
    w.events.push({ type: 'checkpoint', x: c.x, y: c.y })
  }
  // Nothing may leave the room, whatever an idea does.
  const g = w.bounds
  if (w.balls.some((b) => b.x < -10 || b.x > g.x1 - 190 || b.y < g.y0 + 10)) back(r)
  if (w.over || w.balls.some((b) => b.y > w.bounds.y1 + 60 || b.down)) back(r)
}

/** Fell or was beaten: both are back at the last flag at once. */
export function back(r: Run): void {
  const { w } = r, fell = w.balls.find((b) => b.y > w.bounds.y1)
  if (fell) w.events.push({ type: 'fall', ball: fell.id, x: fell.x, y: fell.y })
  w.balls.forEach((b, i) => {
    Object.assign(b, { x: w.spawn.x + (i ? 45 : -45), y: w.spawn.y - 26.5, vx: 0, vy: 0, spin: 0, mode: 'free', modeT: 0, grounded: true, climb: 0, down: false, hp: b.maxHp, inv: 1, gnx: 0, gny: -1 })
    b.px = b.x; b.py = b.y
  })
  w.over = null
  w.shots.length = 0
  w.freeze = 0
  r.s = r.idea.start(w)
  w.events.push({ type: 'respawn', ball: 0, x: w.spawn.x, y: w.spawn.y })
}
