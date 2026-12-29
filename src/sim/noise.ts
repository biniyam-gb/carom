// Sound as something the world can notice. The hushed go by these, not by where the balls are.

import { define, num } from '../tuning.ts'
import { DT, type World } from './types.ts'

export const Noise = define('Noise', {
  strike: num(430, 0, 1500, 10, 'A strike carries', 'How far away it is heard'),
  hit: num(560, 0, 1500, 10, 'A hit carries'),
  land: num(240, 0, 1000, 10, 'A hard landing carries'),
  clash: num(900, 0, 2000, 10, 'Both striking together carries'),
})

export function makeNoise(w: World, x: number, y: number, reach: number, loud: number): void {
  w.noises.push({ x, y, reach, loud, t: 0 })
  w.events.push({ type: 'noise', x, y, reach, loud })
}

/** Turns what happened in this step into noises, so no other rule has to think of it. */
export function hearStep(w: World, from: number): void {
  for (const n of w.noises) n.t += DT
  while (w.noises.length && w.noises[0]!.t > 5) w.noises.shift()
  const end = w.events.length
  for (let i = from; i < end; i++) {
    const e = w.events[i]!
    if (e.type === 'launch') makeNoise(w, e.x, e.y, Noise.strike, 0.5)
    else if (e.type === 'clash') makeNoise(w, e.x, e.y, Noise.clash, 1)
    else if (e.type === 'hit' || e.type === 'armor' || e.type === 'part') makeNoise(w, e.x, e.y, Noise.hit, 0.8)
    else if ((e.type === 'land' || e.type === 'bounce') && e.speed > 420) makeNoise(w, e.x, e.y, Noise.land, 0.3)
    else if (e.type === 'crate') makeNoise(w, e.x, e.y, Noise.hit, 0.8)
  }
}
