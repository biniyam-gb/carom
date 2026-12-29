// The dummy: something safe to hit. It never attacks, sways back home and is as good as new a moment later.

import { faceTo, setAct, targetOf, type Kind } from './enemy-core.ts'
import { define, num } from '../tuning.ts'

export const Dummy = define('Dummy', {
  health: num(60, 5, 500, 5, 'Health'),
  heal: num(1.3, 0.2, 5, 0.1, 'Whole again after', 'Seconds without being hit'),
  sway: num(26, 2, 120, 1, 'Pull towards home'),
  damp: num(2.4, 0, 12, 0.2, 'How soon it stops swaying'),
})

export const dummy: Kind = {
  r: 34, weight: 1, flies: false, stagger: 0.8,
  hp: () => Dummy.health,
  think(w, e) {
    const a = e.ai, t = targetOf(w, e)
    if (e.act !== 'idle') setAct(e, 'idle')
    if (t) faceTo(e, t.x)
    if (a.air) return
    const d = e.homeX - e.x
    a.go = Math.abs(d) < 3 || e.hitT < 0.5 ? 0 : Math.max(-280, Math.min(280, d * 4))
    a.grip = 1200
  },
}
