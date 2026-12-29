// Circles against convex polygons. Everything that moves is a circle, so rolling, slopes,
// corners and bank shots all come from the same few functions.

import { DT, type Solid } from './types.ts'

export interface Contact {
  nx: number; ny: number // away from the terrain
  depth: number
  x: number; y: number // the touched point
  solid: Solid
}

const near = { d: 0, nx: 0, ny: 0, x: 0, y: 0 }

/** Signed distance from a point to a polygon, negative inside. The result object is reused. */
export function distanceTo(s: Solid, x: number, y: number): typeof near {
  const p = s.pts, n = p.length
  let inside = true, best = Infinity, deep = -Infinity
  for (let i = 0; i < n; i += 2) {
    const ax = p[i]!, ay = p[i + 1]!, bx = p[(i + 2) % n]!, by = p[(i + 3) % n]!
    const ex = bx - ax, ey = by - ay, len = Math.hypot(ex, ey) || 1
    const nx = ey / len, ny = -ex / len // outward for a clockwise polygon with y down
    const side = (x - ax) * nx + (y - ay) * ny
    if (side > 0) inside = false
    if (inside && side > deep) { deep = side; near.nx = nx; near.ny = ny; near.x = x - nx * side; near.y = y - ny * side }
  }
  if (inside) { near.d = deep; return near }
  for (let i = 0; i < n; i += 2) {
    const ax = p[i]!, ay = p[i + 1]!, ex = p[(i + 2) % n]! - ax, ey = p[(i + 3) % n]! - ay
    const t = Math.max(0, Math.min(1, ((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey || 1)))
    const cx = ax + ex * t, cy = ay + ey * t, d = Math.hypot(x - cx, y - cy)
    if (d < best) { best = d; near.x = cx; near.y = cy; near.nx = (x - cx) / (d || 1); near.ny = (y - cy) / (d || 1) }
  }
  near.d = best
  return near
}

const isWall = (s: Solid): boolean => s.on && s.kind !== 'hazard' && s.kind !== 'ledge'

/** The deepest terrain contact of a circle, or null. Ledges only count when `fromAbove` says how far it moved down. */
export function touch(solids: Solid[], x: number, y: number, r: number, fromAbove = -1): Contact | null {
  let out: Contact | null = null
  for (const s of solids) {
    if (!s.on || s.kind === 'hazard' || x + r < s.x0 || x - r > s.x1 || y + r < s.y0 || y - r > s.y1) continue
    if (s.kind === 'ledge' && (fromAbove < 0 || y + r - fromAbove > s.y0 + 4)) continue
    const c = distanceTo(s, x, y)
    if (s.kind === 'ledge' && c.ny > -0.7) continue
    const depth = r - c.d
    if (depth > 0 && (!out || depth > out.depth)) out = { nx: c.nx, ny: c.ny, depth, x: c.x, y: c.y, solid: s }
  }
  return out
}

/** The first hazard a circle touches, or null. */
export function hazardAt(solids: Solid[], x: number, y: number, r: number): Contact | null {
  for (const s of solids) {
    if (!s.on || s.kind !== 'hazard' || x + r < s.x0 || x - r > s.x1 || y + r < s.y0 || y - r > s.y1) continue
    const c = distanceTo(s, x, y)
    if (c.d < r) return { nx: c.nx, ny: c.ny, depth: r - c.d, x: c.x, y: c.y, solid: s }
  }
  return null
}

export interface Mover { x: number; y: number; vx: number; vy: number; r: number; climb?: number; from?: { x: number; y: number } }

/**
 * Moves a circle for one step and pushes it out of terrain. `respond` decides what happens to the
 * speed at each contact; return false to stop moving for this step. Ledges are ignored if `ledges` is false.
 */
export function moveCircle(solids: Solid[], b: Mover, respond: (c: Contact, into: number) => boolean | void, ledges = true, dt = DT): void {
  const steps = Math.max(1, Math.ceil((Math.hypot(b.vx, b.vy) * dt) / (b.r * 0.35)))
  const h = dt / steps
  for (let i = 0; i < steps; i++) {
    const down = b.vy * h
    b.x += b.vx * h
    b.y += down
    for (let k = 0; k < 4; k++) {
      const c = touch(solids, b.x, b.y, b.r, ledges && b.vy >= 0 ? Math.max(down, 0) : -1)
      if (!c) break
      b.x += c.nx * c.depth
      b.y += c.ny * c.depth
      const into = -(b.vx * c.nx + b.vy * c.ny)
      if (into > 0 && respond(c, into) === false) return
    }
  }
}

/** The usual answers to a contact: slide along it, or bounce off it. */
export function slide(b: Mover, c: Contact, into: number): void { b.vx += c.nx * into; b.vy += c.ny * into }
export function bounce(b: Mover, c: Contact, into: number, bounciness: number): void {
  b.vx += c.nx * into * (1 + bounciness)
  b.vy += c.ny * into * (1 + bounciness)
}

/** How far a circle can travel from a point in a unit direction before it meets a wall (ledges and hazards do not count). */
export function castCircle(solids: Solid[], x: number, y: number, dx: number, dy: number, r: number, max: number): number {
  // Only what lies along the way can stop it, and that is usually nothing.
  const ex = x + dx * max, ey = y + dy * max
  const lx = Math.min(x, ex) - r, hx = Math.max(x, ex) + r, ly = Math.min(y, ey) - r, hy = Math.max(y, ey) + r
  let n = 0
  for (const s of solids) if (isWall(s) && s.x1 > lx && s.x0 < hx && s.y1 > ly && s.y0 < hy) along[n++] = s
  if (n === 0) return max
  let at = 0
  for (let i = 0; i < 80 && at < max; i++) {
    const cx = x + dx * at, cy = y + dy * at
    let d = max - at + r
    for (let k = 0; k < n; k++) {
      const s = along[k]!
      const bx = Math.max(s.x0 - cx, cx - s.x1, 0), by = Math.max(s.y0 - cy, cy - s.y1, 0)
      if (bx * bx + by * by < d * d) d = Math.min(d, distanceTo(s, cx, cy).d)
    }
    if (d - r < 0.5) return at
    at += d - r
  }
  return Math.min(at, max)
}
const along: Solid[] = []

export const clearPath = (solids: Solid[], x0: number, y0: number, x1: number, y1: number, r: number): boolean => {
  const d = Math.hypot(x1 - x0, y1 - y0)
  return d < 1 || castCircle(solids, x0, y0, (x1 - x0) / d, (y1 - y0) / d, r, d) >= d - 1
}
