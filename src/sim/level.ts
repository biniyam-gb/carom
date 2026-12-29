// How hard the game pushes. Levels change how much time and room for mistakes there is,
// never the rules, so whatever is learned on one level holds on the others.

import type { World } from './types.ts'

export type Level = 'gentle' | 'normal' | 'hard'

interface Ease {
  warn: number // length of warnings
  pace: number // speed of shots, charges and dives
  pause: number // time between the attacks of one enemy
  attackers: number // at once
  health: number // of enemies
  pips: number // health of each ball
  parry: number // length of the parry window
}

const LEVELS: Record<Level, Ease> = {
  gentle: { warn: 1.7, pace: 0.72, pause: 1.9, attackers: 1, health: 0.75, pips: 5, parry: 1.6 },
  normal: { warn: 1.3, pace: 0.86, pause: 1.4, attackers: 1, health: 0.9, pips: 4, parry: 1.3 },
  hard: { warn: 1, pace: 1, pause: 1, attackers: 2, health: 1, pips: 3, parry: 1 },
}

/** Fights that reach their last waves on normal let a second enemy join in. */
export function easeOf(w: World): Ease {
  const l = LEVELS[w.assist.level]
  if (w.assist.level !== 'normal' || w.fight.wave < 5) return l
  return LATE
}
const LATE: Ease = { ...LEVELS.normal, attackers: 2 }
