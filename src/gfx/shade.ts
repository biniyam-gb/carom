// Where the ground is below something, for its shadow.

import type { Solid } from '../sim/types.ts'
import { topOf } from '../sim/enemy-core.ts'

export const under = { y: Infinity, slope: 0 }

/** The first surface below a point. The result is reused. */
export function groundBelow(solids: Solid[], x: number, y: number, most: number): typeof under {
  under.y = Infinity; under.slope = 0
  let on: Solid | null = null
  for (const s of solids) {
    if (!s.on || s.kind === 'hazard' || x < s.x0 || x > s.x1 || s.y1 < y || s.y0 > y + most) continue
    const t = topOf(s, x)
    if (t >= y - 2 && t < under.y && t <= y + most) { under.y = t; on = s }
  }
  if (on) {
    const x0 = Math.max(on.x0, x - 3), x1 = Math.min(on.x1, x + 3)
    if (x1 > x0) under.slope = (topOf(on, x1) - topOf(on, x0)) / (x1 - x0)
    if (!Number.isFinite(under.slope) || Math.abs(under.slope) > 3) under.slope = 0
  }
  return under
}
