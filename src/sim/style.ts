// The style meter: variety and aggression raise a rank, doing the same thing over and over does not.
// It only reads events, so no other rule has to know about it.

import { define, num } from '../tuning.ts'
import { DT, RANKS, type SimEvent, type World } from './types.ts'

export const Style = define('Style', {
  gain: num(1, 0, 3, 0.05, 'Style gain'),
  drain: num(0.045, 0, 0.3, 0.005, 'Style lost a second', 'Higher ranks drain faster'),
  stale: num(0.55, 0, 1, 0.05, 'Worth of a repeat', 'Each recent repeat of the same trick is worth this much of the one before'),
})

function trick(e: SimEvent): [string, number] | null {
  switch (e.type) {
    case 'clash': return e.hits > 1 ? ['Double clash', 0.5] : e.hits === 1 ? ['Clash', 0.3] : null
    case 'parry': return e.perfect ? (e.what === 'shot' ? ['Return to sender', 0.4] : ['Stopped cold', 0.4]) : ['Deflect', 0.08]
    case 'kill':
      if (e.how === 'hazard') return ['Spiked', 0.45]
      if (e.how === 'pit') return ['Long way down', 0.4]
      if (e.how === 'shot') return ['Own medicine', 0.35]
      return e.overkill > 0.6 ? ['Flattened', 0.35] : ['Knockout', 0.22]
    case 'hit': return e.clash ? null : e.chain > 0 ? [`Carom x${e.chain + 1}`, 0.14 + 0.08 * Math.min(e.chain, 5)] : e.weak ? ['Weak spot', 0.16] : ['Hit', 0.06]
    case 'rally': return e.count >= 3 ? ['Rally', 0.03 + 0.012 * Math.min(e.count, 10)] : null
    default: return null
  }
}

/** Scores the events added since `from`. */
export function stepStyle(w: World, from: number): void {
  const s = w.style
  const set = (rank: number, points: number, up: boolean): void => {
    s.rank = rank
    s.points = points
    w.events.push({ type: 'rank', rank, up })
  }
  const end = w.events.length
  for (let i = from; i < end; i++) {
    const e = w.events[i]!
    if (e.type === 'hurt') { s.points -= 0.6; continue }
    const t = trick(e)
    if (!t) continue
    const [word, worth] = t, repeats = s.recent.filter((r) => r === word).length
    s.points += (worth * Style.gain * Style.stale ** repeats) / (1 + s.rank * 0.25)
    if (word !== 'Hit' || !s.recent.includes('Hit')) { s.recent.push(word); if (s.recent.length > 6) s.recent.shift() }
    if (s.points >= 1 && s.rank < RANKS.length - 1) set(s.rank + 1, 0.3, true)
  }
  s.points = Math.min(1, s.points - Style.drain * (1 + s.rank * 0.35) * DT)
  if (s.points < 0) {
    if (s.rank > 0) set(s.rank - 1, 0.7, false)
    else { s.points = 0; s.recent.length = 0 }
  }
}
