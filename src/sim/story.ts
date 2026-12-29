// The quiet rules: what is told and when, healing by lying still, and a place waking when its bell rings.

import { define, num } from '../tuning.ts'
import { heal, hitstop, slowDown } from './combat.ts'
import { DT, type World } from './types.ts'

export const Quiet = define('Rest', {
  hit: num(0.11, 0, 1, 0.01, 'Resonance from a hit', 'Hitting fills it, resting spends it'),
  parry: num(0.3, 0, 1, 0.01, 'Resonance from a parry'),
  part: num(0.2, 0, 1, 0.01, 'Resonance from a broken part'),
  cost: num(0.33, 0.05, 1, 0.01, 'Resonance for one health'),
  time: num(1.25, 0.3, 4, 0.05, 'Seconds of rest for one health', 'Both have to lie still beside each other for this long'),
  near: num(190, 60, 600, 10, 'Beside each other means within'),
  wake: num(5, 1, 15, 0.5, 'Seconds a place takes to wake'),
})

/** Healing is a decision: it asks for stillness, and stillness is dangerous. */
export function stepRest(w: World, from: number): void {
  for (let i = from; i < w.events.length; i++) {
    const e = w.events[i]!
    if (e.type === 'hit' && e.kind !== 'dummy') w.resonance += Quiet.hit
    else if (e.type === 'parry' && e.perfect) w.resonance += Quiet.parry
    else if (e.type === 'part') w.resonance += Quiet.part
  }
  w.resonance = Math.min(1, w.resonance)
  const [a, b] = w.balls
  const still = w.balls.every((c) => c.grounded && c.mode === 'free' && !c.down && c.inv <= 0 && Math.abs(c.vx) < 30) && Math.hypot(a.x - b.x, a.y - b.y) < Quiet.near
  const can = still && w.resonance >= Quiet.cost && w.balls.some((c) => c.hp < c.maxHp) && !w.over
  if (!can) {
    if (w.resting > 0) { w.resting = 0; w.events.push({ type: 'rest', on: false }) }
    return
  }
  if (w.resting === 0) w.events.push({ type: 'rest', on: true })
  w.resting += DT / Quiet.time
  if (w.resting < 1) return
  w.resting = 0
  w.resonance -= Quiet.cost
  heal(w, 1)
}

export function stepStory(w: World, from: number): void {
  for (let i = 0; i < w.tales.length; i++) {
    const t = w.tales[i]!
    t.near = w.balls.some((b) => b.x > t.x && b.x < t.x + t.w && b.y > t.y && b.y < t.y + t.h)
    if (t.near) t.t += DT
    if (t.near && !t.told) { t.told = true; w.events.push({ type: 'tale', tale: i }) }
  }
  for (let i = from; i < w.events.length; i++) {
    const e = w.events[i]!
    // Whoever held the gate at the wheel is gone, so its ropes run out.
    if (e.type === 'kill' && e.kind === 'winder') for (const s of w.solids) if (s.kind === 'gate' && Math.abs(s.x0 - e.x) < 700) s.on = false
    if (e.type === 'launch' && w.silent) { w.silent = false; w.events.push({ type: 'firstSound' }) }
    if (e.type !== 'clash' || w.awake > 0) continue
    // The bell of a place takes both of them, at the same moment.
    const bell = w.bells.find((b) => b.great && Math.hypot(b.x - e.x, b.y - e.y) < b.r + 150)
    if (!bell) continue
    bell.t = 0
    w.awake = 0.0001
    for (const f of w.enemies) if (f.act !== 'dead') { f.act = 'sleep'; f.actT = 0; f.vx = 0 }
    w.shots.length = 0
    w.events.push({ type: 'bell', x: bell.x, y: bell.y, dx: 0, dy: -1 }, { type: 'wakeUp', x: bell.x, y: bell.y })
    hitstop(w, 0.25)
    slowDown(w, 0.3, 1.6)
  }
  if (w.awake > 0) w.awake = Math.min(1, w.awake + DT / Quiet.wake)
}
