// Finds a way through open space, so a striking ball can fly round a wall to its partner.
// Only used when the straight line is blocked.

import { touch } from './collide.ts'
import type { Solid, World } from './types.ts'

const CELL = 32

interface Grid { cols: number; rows: number; x0: number; y0: number; open: Uint8Array; from: Int32Array; queue: Int32Array; key: string }
const grids = new WeakMap<Solid[], Grid>()

/** Crates do not count as walls: a striking ball smashes through them. */
function gridOf(w: World, r: number): Grid {
  let key = ''
  for (const s of w.solids) if (s.kind === 'gate') key += s.on ? 1 : 0
  const old = grids.get(w.solids)
  if (old && old.key === key) return old
  const { x0, y0, x1, y1 } = w.bounds, cols = Math.ceil((x1 - x0) / CELL), rows = Math.ceil((y1 + 100 - y0) / CELL)
  const walls = w.solids.filter((s) => s.kind !== 'crate' && s.kind !== 'ledge')
  const open = new Uint8Array(cols * rows)
  for (let i = 0; i < open.length; i++) open[i] = touch(walls, x0 + ((i % cols) + 0.5) * CELL, y0 + (Math.floor(i / cols) + 0.5) * CELL, r) ? 0 : 1
  const g = { cols, rows, x0, y0, open, from: new Int32Array(open.length), queue: new Int32Array(open.length), key }
  grids.set(w.solids, g)
  return g
}

/** The nearest open cell, since a ball lying against a wall often covers a closed one. */
function cellAt(g: Grid, x: number, y: number): number {
  const cx = Math.floor((x - g.x0) / CELL), cy = Math.floor((y - g.y0) / CELL)
  let best = -1, near = Infinity
  for (let j = cy - 2; j <= cy + 2; j++) for (let i = cx - 2; i <= cx + 2; i++) {
    if (i < 0 || j < 0 || i >= g.cols || j >= g.rows || !g.open[j * g.cols + i]) continue
    const d = Math.hypot(g.x0 + (i + 0.5) * CELL - x, g.y0 + (j + 0.5) * CELL - y)
    if (d < near) { near = d; best = j * g.cols + i }
  }
  return best
}

/** Points from the first position to the second, x0,y0,x1,y1..., or null when there is no way. */
export function findPath(w: World, ax: number, ay: number, bx: number, by: number, r: number): number[] | null {
  const g = gridOf(w, r), { cols, rows, open, from, queue } = g
  const start = cellAt(g, ax, ay), goal = cellAt(g, bx, by)
  if (start < 0 || goal < 0) return null
  // Searched from the partner backwards, so following `from` leads the striker there in order.
  from.fill(-1)
  from[goal] = goal
  queue[0] = goal
  let head = 0, tail = 1
  while (head < tail && from[start] < 0) {
    const c = queue[head++]!, cx = c % cols, cy = Math.floor(c / cols)
    for (let k = 0; k < 8; k++) {
      // Straight neighbours first, which keeps paths from zigzagging.
      const dx = k < 4 ? [1, -1, 0, 0][k]! : [1, 1, -1, -1][k - 4]!, dy = k < 4 ? [0, 0, 1, -1][k]! : [1, -1, 1, -1][k - 4]!
      const nx = cx + dx, ny = cy + dy
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue
      const n = ny * cols + nx
      if (!open[n] || from[n]! >= 0 || (dx && dy && (!open[cy * cols + nx] || !open[ny * cols + cx]))) continue
      from[n] = c
      queue[tail++] = n
    }
  }
  if (from[start]! < 0) return null
  const pts: number[] = []
  for (let c = start; ; c = from[c]!) {
    pts.push(g.x0 + ((c % cols) + 0.5) * CELL, g.y0 + (Math.floor(c / cols) + 0.5) * CELL)
    if (c === goal) return pts
  }
}

export function lengthOf(pts: number[]): number {
  let d = 0
  for (let i = 2; i < pts.length; i += 2) d += Math.hypot(pts[i]! - pts[i - 2]!, pts[i + 1]! - pts[i - 1]!)
  return d
}
