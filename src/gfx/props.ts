// The parts of a room that move or change: gates, crates, bells, checkpoints.

import type { Bell, Checkpoint, Solid } from '../sim/types.ts'
import { clamp01, lerp } from './look.ts'
import type { FullPainter } from './painter.ts'
import { groundBelow } from './shade.ts'
import type { Studies } from './studies.ts'

/** shut: 0 open .. 1 closed. A portcullis that drops out of the ceiling; the ground drawn later hides what is above and below. */
export function gate(p: FullPainter, art: Studies, s: Solid, shut: number, shake: number): void {
  const w = s.x1 - s.x0, x = (s.x0 + s.x1) / 2 + shake, low = lerp(s.y0 + 8, s.y1 - 14, shut), k = w / 60, unit = art.gate.h * k
  for (let y = low; y > s.y0 - 20; y -= unit) p.sprite(art.gate, x, y + 0.5, k, k * 1.01)
  p.sprite(art.gateEnd, x, low, k, k)
}

export function crate(p: FullPainter, art: Studies, s: Solid): void {
  const w = s.x1 - s.x0, h = s.y1 - s.y0
  p.sprite(art.crate, (s.x0 + s.x1) / 2, (s.y0 + s.y1) / 2, w / 70, h / 70)
}

/** Hangs in a wooden frame. swing is its angle, tongue lags behind it. */
export function bell(p: FullPainter, art: Studies, b: Bell, solids: Solid[], swing: number, tongue: number): void {
  const top = b.y - 52, g = groundBelow(solids, b.x, b.y, 500).y, feet = Number.isFinite(g) ? g + 3 : b.y + 153
  p.sprite(art.frame, b.x, feet, 1, (feet - top + 28) / 232)
  p.sprite(art.tongue, b.x - Math.sin(swing) * 20, top + 22, 1, 1, tongue)
  p.sprite(art.bell, b.x, top, 1, 1, swing)
}

/** A banner on a pole. Not reached: it hangs limp and bare. Reached: green, flying, with a tick. up: 0..1. */
export function checkpoint(p: FullPainter, art: Studies, c: Checkpoint, up: number, t: number): void {
  p.sprite(art.pole, c.x, c.y + 4)
  const y = c.y - 152
  if (up < 0.5) p.sprite(art.flag, c.x + 3, y, 1 - up, 1, Math.sin(t * 1.1) * 0.03)
  // On twos, like everything drawn by hand.
  else { const d = Math.floor(t * 12) / 12; p.sprite(art.flagLit, c.x + 3, y, (up - 0.5) * 2 * (1 + 0.03 * Math.sin(d * 7)), 1 + 0.05 * Math.sin(d * 5.3), 0.05 * Math.sin(d * 3.7)) }
}

/** A few strokes on the ground right below something, so one can see where it will land. Fewer the higher it is. */
export function contact(p: FullPainter, art: Studies, solids: Solid[], x: number, y: number, r: number, most: number): void {
  const g = groundBelow(solids, x, y, most + r)
  if (!Number.isFinite(g.y)) return
  const k = 1 - clamp01((g.y - y - r) / most)
  p.sprite(art.contact, x, g.y + 5, (r / 30) * (0.5 + 0.55 * k), 1, Math.atan(g.slope), 0.25 + 0.65 * k)
}
