// The things Vesper was built from, as drawings on a 2D canvas. The city lived by its bells, so its
// builders bent everything into the same few curves: the profile of a bell, coils of rope, wheels,
// tuning forks, rings that spread like sound. Every drawing takes a tone, so the same arch can stand
// sharp beside the player or dissolve in the mist far behind.

import { arcPts, blobPts, contour, curve, flat, inkLine, inside, onSide, pathOf, css, type Ctx, type Rand } from '../brush.ts'

export interface Tone { hi: number; mid: number; lo: number; line: number; rim: number; w: number }

const TAU = Math.PI * 2

/** A painted shape: light above, dark below, a lit edge towards the upper left, and an even contour. */
export function solid(c: Ctx, pts: number[], t: Tone, r: Rand, o: { top?: number; bottom?: number; rim?: number; w?: number } = {}): void {
  let y0 = 1e9, y1 = -1e9, x0 = 1e9, x1 = -1e9
  for (let i = 0; i < pts.length; i += 2) { x0 = Math.min(x0, pts[i]!); x1 = Math.max(x1, pts[i]!); y0 = Math.min(y0, pts[i + 1]!); y1 = Math.max(y1, pts[i + 1]!) }
  const g = c.createLinearGradient(x0 * 0.7 + x1 * 0.3, y0, x0 * 0.3 + x1 * 0.7, y1)
  g.addColorStop(0, css(o.top ?? t.hi)); g.addColorStop(0.45, css(t.mid)); g.addColorStop(1, css(o.bottom ?? t.lo))
  pathOf(c, pts); c.fillStyle = g; c.fill()
  const size = Math.min(x1 - x0, y1 - y0), band = Math.max(2, Math.min(9, size * 0.1)), rim = o.rim ?? 0.55
  if (rim > 0) onSide(c, pts, band, band, () => flat(c, pts, t.rim, rim))
  onSide(c, pts, -band * 1.4, -band * 1.4, () => flat(c, pts, t.line, 0.45))
  contour(c, pts, o.w ?? t.w, { color: t.line, swell: 0.12, wobble: 0.12, rand: r })
}

export const stroke = (c: Ctx, pts: number[], w: number, color: number, r: Rand, a = 1, taper: number | [number, number] = 0.12): void =>
  inkLine(c, pts, w, { color, a, taper, swell: 0.12, wobble: 0.1, rand: r })

/** The profile every builder of Vesper knew by heart. x, y is the middle of the lip. */
export function bellPts(x: number, y: number, w: number, h: number): number[] {
  const k = (u: number, v: number): [number, number] => [x + u * w, y + v * h]
  const right = [k(0.09, -1), k(0.2, -0.93), k(0.265, -0.76), k(0.29, -0.5), k(0.345, -0.24), k(0.47, -0.05), k(0.5, 0)]
  const left = right.map(([a, b]) => [2 * x - a, b] as [number, number]).reverse()
  return [...curve([...left, ...right].flat(), false, 3), x + 0.5 * w, y]
}

export function bell(c: Ctx, x: number, y: number, w: number, h: number, t: Tone, r: Rand): void {
  const p = bellPts(x, y, w, h)
  stroke(c, arcPts(x, y - h * 1.03, w * 0.075, h * 0.07, Math.PI * 0.9, Math.PI * 2.1), Math.max(3, w * 0.05), t.line, r, 1, 0)
  solid(c, p, t, r)
  inside(c, p, () => {
    for (const v of [0.13, 0.2, 0.7, 0.75]) stroke(c, curve([x - w * 0.5, y - h * v, x, y - h * (v - 0.035), x + w * 0.5, y - h * v]), t.w * 0.55, t.line, r, 0.8, 0)
    // Rings that spread from the middle, the mark of the city.
    for (let i = 1; i < 4; i++) stroke(c, arcPts(x, y - h * 0.44, w * 0.052 * i, h * 0.045 * i, 0, TAU), t.w * 0.45, t.line, r, 0.75, 0)
    flat(c, [x - w * 0.29, y - h * 0.86, x - w * 0.2, y - h * 0.9, x - w * 0.23, y - h * 0.3, x - w * 0.36, y - h * 0.1, x - w * 0.42, y - h * 0.08], t.rim, 0.34)
  })
  const lip = arcPts(x, y, w * 0.5, h * 0.05, 0, TAU)
  flat(c, lip, t.line)
}

export function rope(c: Ctx, pts: number[], w: number, t: Tone, r: Rand): void {
  const p = curve(pts, false, 3)
  stroke(c, p, w + t.w * 0.9, t.line, r, 1, 0)
  stroke(c, p, w, t.mid, r, 1, 0)
  // The twist.
  let d = 0
  for (let i = 2; i < p.length; i += 2) {
    const dx = p[i]! - p[i - 2]!, dy = p[i + 1]! - p[i - 1]!, l = Math.hypot(dx, dy) || 1
    d += l
    if (d < w * 0.95) continue
    d = 0
    const nx = -dy / l, ny = dx / l, x = p[i]!, y = p[i + 1]!, k = w * 0.5
    stroke(c, [x + nx * k - (dx / l) * k * 0.6, y + ny * k - (dy / l) * k * 0.6, x - nx * k + (dx / l) * k * 0.6, y - ny * k + (dy / l) * k * 0.6], Math.max(1, t.w * 0.4), t.line, r, 0.9, 0)
  }
  stroke(c, p.map((v, i) => (i % 2 ? v : v - w * 0.22)), Math.max(1, w * 0.16), t.rim, r, 0.35, 0.2)
}

export function chain(c: Ctx, x: number, y: number, len: number, s: number, t: Tone, r: Rand): void {
  for (let i = 0, d = 0; d < len; i++, d += s * 1.35) {
    const yy = y + d + s * 0.8
    if (i % 2) stroke(c, [x, yy - s * 0.8, x + 0.4, yy + s * 0.8], s * 0.36, t.line, r, 1, 0)
    else { stroke(c, arcPts(x, yy, s * 0.46, s * 0.84, 0, TAU), s * 0.34, t.line, r, 1, 0); stroke(c, arcPts(x - s * 0.06, yy, s * 0.46, s * 0.84, Math.PI * 0.75, Math.PI * 1.5), s * 0.1, t.rim, r, 0.5, 0.3) }
  }
}

/** A wheel that once moved a rope. Never a whole circle of plain spokes: hub, bent spokes, a rim of planks. */
export function wheel(c: Ctx, x: number, y: number, R: number, t: Tone, r: Rand, spokes = 8, broken = 0): void {
  const ring = (a: number, b: number): void => {
    c.save(); c.beginPath(); c.arc(x, y, a, 0, TAU); c.arc(x, y, b, 0, TAU, true); c.clip()
    const g = c.createLinearGradient(x - a, y - a, x + a * 0.6, y + a)
    g.addColorStop(0, css(t.hi)); g.addColorStop(0.5, css(t.mid)); g.addColorStop(1, css(t.lo)); c.fillStyle = g; c.fillRect(x - a, y - a, a * 2, a * 2)
    c.restore()
  }
  for (let i = 0; i < spokes; i++) {
    if (i < broken) continue
    const a = (i / spokes) * TAU + 0.2, bend = 0.16, m = R * 0.5
    const p = curve([x + Math.cos(a) * R * 0.14, y + Math.sin(a) * R * 0.14, x + Math.cos(a + bend) * m, y + Math.sin(a + bend) * m, x + Math.cos(a) * R * 0.9, y + Math.sin(a) * R * 0.9])
    stroke(c, p, R * 0.075 + t.w, t.line, r, 1, 0); stroke(c, p, R * 0.075, t.mid, r, 1, 0)
    stroke(c, p.map((v) => v - R * 0.012), R * 0.016, t.rim, r, 0.5, 0.2)
  }
  ring(R, R * 0.84)
  for (const k of [1, 0.84]) stroke(c, arcPts(x, y, R * k, R * k, 0, TAU), t.w, t.line, r, 1, 0)
  for (let i = 0; i < spokes * 2; i++) { const a = (i / (spokes * 2)) * TAU; stroke(c, [x + Math.cos(a) * R * 0.85, y + Math.sin(a) * R * 0.85, x + Math.cos(a) * R * 0.99, y + Math.sin(a) * R * 0.99], t.w * 0.6, t.line, r, 0.9, 0) }
  stroke(c, arcPts(x, y, R * 0.965, R * 0.965, Math.PI * 0.95, Math.PI * 1.6), t.w * 0.6, t.rim, r, 0.75, 0.4)
  solid(c, blobPts(x, y, R * 0.2, R * 0.2, 0.03, r), t, r)
  solid(c, blobPts(x, y, R * 0.075, R * 0.075, 0.03, r), t, r, { rim: 0 })
}

/** The opening under every arch in Vesper is the outline of a bell. y is the ground. */
export function arch(c: Ctx, x: number, y: number, w: number, h: number, thick: number, t: Tone, r: Rand, hole: (() => void) | null = null): void {
  const inner = bellPts(x, y, w, h), W = w + thick * 2, H = h + thick * 1.5
  const outer = [x - W / 2, y, x - W / 2, y - H * 0.62, ...curve([x - W / 2, y - H * 0.62, x - W * 0.42, y - H * 0.86, x - W * 0.16, y - H * 1.0, x, y - H * 1.08, x + W * 0.16, y - H, x + W * 0.42, y - H * 0.86, x + W / 2, y - H * 0.62], false, 4), x + W / 2, y]
  c.save()
  pathOf(c, outer); for (let i = 0; i < inner.length; i += 2) i ? c.lineTo(inner[i]!, inner[i + 1]!) : c.moveTo(inner[i]!, inner[i + 1]!)
  c.closePath(); c.clip('evenodd')
  solid(c, outer, t, r)
  // Stones laid round the opening.
  const n = 15
  for (let i = 1; i < n; i++) {
    const k = Math.floor((i / n) * (inner.length / 2 - 2)) * 2, px = inner[k]!, py = inner[k + 1]!, dx = px - x, dy = py - (y - h * 0.45), l = Math.hypot(dx, dy) || 1
    stroke(c, [px, py, px + (dx / l) * thick * 1.7, py + (dy / l) * thick * 1.7], t.w * 0.55, t.line, r, 0.7, 0.2)
  }
  c.restore()
  if (hole) { c.save(); pathOf(c, inner); c.clip(); hole(); c.restore() }
  inkLine(c, inner, t.w, { color: t.line, taper: 0, swell: 0.1, smooth: false, rand: r })
  inkLine(c, inner.map((v, i) => (i % 2 ? v - thick * 0.16 : v + (v < x ? -1 : 1) * thick * 0.16)), t.w * 0.5, { color: t.rim, a: 0.5, taper: 0.1, smooth: false, rand: r })
  // A tuning fork on top, as other cities put a cross or a flame.
  fork(c, x, y - H * 1.07, thick * 1.5, t, r)
}

export function fork(c: Ctx, x: number, y: number, h: number, t: Tone, r: Rand): void {
  const w = h * 0.26, p = curve([x - w, y - h, x - w, y - h * 0.6, x - w * 0.7, y - h * 0.38, x, y - h * 0.3, x + w * 0.7, y - h * 0.38, x + w, y - h * 0.6, x + w, y - h], false, 3)
  for (const [k, col] of [[h * 0.14 + t.w, t.line], [h * 0.14, t.mid]] as const) { stroke(c, p, k, col, r, 1, 0); stroke(c, [x, y - h * 0.32, x, y], k, col, r, 1, 0) }
  stroke(c, p.map((v, i) => (i % 2 ? v : v - h * 0.03)), h * 0.03, t.rim, r, 0.6, 0.2)
}

export function column(c: Ctx, x: number, y: number, w: number, h: number, t: Tone, r: Rand): void {
  const p = [x - w * 0.42, y, x - w * 0.36, y - h * 0.5, x - w * 0.42, y - h, x + w * 0.42, y - h, x + w * 0.36, y - h * 0.5, x + w * 0.42, y]
  solid(c, curve(p, true, 6), t, r)
  // Rope wound round it, carved from the same stone.
  for (let i = 0; i < 4; i++) { const yy = y - h * (0.12 + i * 0.035); stroke(c, curve([x - w * 0.44, yy, x, yy + w * 0.09, x + w * 0.44, yy - w * 0.03]), t.w * 0.8, t.line, r, 0.9, 0) }
  for (const v of [0.02, 0.975]) solid(c, [x - w * 0.58, y - h * v + w * 0.13, x - w * 0.54, y - h * v - w * 0.13, x + w * 0.54, y - h * v - w * 0.13, x + w * 0.58, y - h * v + w * 0.13], t, r)
  for (const u of [-0.17, 0.04, 0.2]) stroke(c, [x + w * u, y - h * 0.3, x + w * u * 0.85, y - h * 0.9], t.w * 0.5, t.line, r, 0.55, 0.3)
}

export function pipes(c: Ctx, x: number, y: number, w: number, h: number, t: Tone, r: Rand, n = 7): void {
  const s = w / n
  for (let i = 0; i < n; i++) {
    const k = 1 - Math.abs(i - (n - 1) / 2) / n, hh = h * (0.45 + 0.62 * k) * (0.96 + r() * 0.08), px = x - w / 2 + s * (i + 0.5), q = s * 0.4
    solid(c, [px - q, y, px - q, y - hh, px + q, y - hh + s * 0.12, px + q, y], t, r, { bottom: t.mid })
    flat(c, arcPts(px, y - hh + s * 0.06, q, s * 0.16, 0, TAU), t.line)
    flat(c, [px - q * 0.6, y - s * 1.5, px, y - s * 2.3, px + q * 0.6, y - s * 1.5, px, y - s * 1.25], t.line)
  }
}

export function stair(c: Ctx, x: number, y: number, n: number, sw: number, sh: number, t: Tone, r: Rand, flip = 1): void {
  const p: number[] = [x, y]
  for (let i = 0; i < n; i++) p.push(x + flip * sw * i, y - sh * (i + 1), x + flip * sw * (i + 1), y - sh * (i + 1))
  p.push(x + flip * sw * n, y)
  if (flip < 0) { const q: number[] = []; for (let i = p.length - 2; i >= 0; i -= 2) q.push(p[i]!, p[i + 1]!); solid(c, q, t, r) } else solid(c, p, t, r)
  for (let i = 0; i < n; i++) stroke(c, [x + flip * sw * i, y - sh * (i + 1), x + flip * sw * (i + 1), y - sh * (i + 1)], t.w * 0.6, t.rim, r, 0.55, 0.1)
}

/** Rows of river stones, wound rope and bits of metal: the skin of everything that can be stood on. Its surface is y = 0. */
export function ground(c: Ctx, w: number, deep: number, t: Tone, mass: number, r: Rand, kind: number): void {
  const g = c.createLinearGradient(0, -4, 0, deep); g.addColorStop(0, css(t.lo)); g.addColorStop(1, css(mass)); c.fillStyle = g; c.fillRect(-w / 2, 5, w, deep)
  const rows = [[62, 34, 0, 1], [54, 32, 30, 0.72], [66, 34, 58, 0.42]] as const
  for (let k = rows.length - 1; k >= 0; k--) {
    const [sw, sh, y, lit] = rows[k]!
    for (let x = -w / 2 - r() * 30; x < w / 2 + 20;) {
      const ww = sw * (0.55 + r() * 0.85), hh = sh * (0.82 + r() * 0.4), cx = x + ww / 2, cy = y + hh / 2 + (k ? (r() - 0.5) * 8 : 0)
      const q = { hi: shade(t.hi, lit), mid: shade(t.mid, lit), lo: shade(t.lo, lit * 0.9), line: t.line, rim: shade(t.rim, lit * lit), w: t.w * 0.8 }
      const pts = k === 0 ? stone(cx, 0, ww, hh, r) : blobPts(cx, cy, ww * 0.52, hh * 0.54, 0.07, r)
      solid(c, pts, q, r, { rim: 0.5 * lit })
      if (k < 2 && r() < 0.34) coil(c, cx, cy + 1, Math.min(ww, hh) * 0.3, q, r)
      else if (k < 2 && r() < 0.5) stroke(c, curve([cx - ww * 0.28, cy + 2, cx - ww * 0.02, cy + 6 * (r() - 0.3), cx + ww * 0.26, cy + 4]), t.w * 0.4, t.line, r, 0.6, 0.4)
      if (k === 0) stroke(c, curve([cx - ww * 0.42, 2.4, cx, 1.2, cx + ww * 0.4, 2.6]), 2.6, t.rim, r, 0.95, 0.35)
      x += ww * 0.97
    }
  }
  c.save()
  const rgb = `${mass >> 16},${(mass >> 8) & 255},${mass & 255}`
  const v = c.createLinearGradient(0, 12, 0, deep - 4); v.addColorStop(0, `rgba(${rgb},0)`); v.addColorStop(0.5, `rgba(${rgb},.62)`); v.addColorStop(1, `rgba(${rgb},1)`)
  c.fillStyle = v; c.fillRect(-w / 2, 8, w, deep); c.restore()
  // What lies on top differs from piece to piece.
  const n = 2 + Math.floor(r() * 3)
  for (let i = 0; i < n; i++) {
    const x = (r() - 0.5) * w * 0.84
    if (kind % 3 === 0) fern(c, x, 3, 16 + r() * 20, t, r)
    else if (kind % 3 === 1) { const s = 5 + r() * 8; solid(c, blobPts(x, -s * 0.35, s, s * 0.75, 0.1, r), t, r, { w: t.w * 0.6 }) }
    else for (let j = 0; j < 5; j++) { const h = 10 + r() * 22, b = (r() - 0.4) * 16; stroke(c, curve([x + j * 5, 4, x + j * 5 + b * 0.3, -h * 0.6, x + j * 5 + b, -h]), 3.4, t.line, r, 1, [0, 0.8]) }
  }
}

function stone(cx: number, y: number, w: number, h: number, r: Rand): number[] {
  const l = cx - w * 0.5, q = cx + w * 0.5, j = (): number => (r() - 0.5) * 3
  return curve([l + 1, y + h * 0.5, l + 3, y + 7 + j(), l + w * 0.16, y + 1.2, cx + j() * 2, y + 0.2, q - w * 0.16, y + 1.4, q - 3, y + 7 + j(), q - 1, y + h * 0.52, q - w * 0.12, y + h * 0.95, cx, y + h + j(), l + w * 0.12, y + h * 0.94], true, 3)
}

const shade = (c: number, k: number): number => (Math.round((c >> 16) * k) << 16) | (Math.round(((c >> 8) & 255) * k) << 8) | Math.round((c & 255) * k)

export function coil(c: Ctx, x: number, y: number, R: number, t: Tone, r: Rand): void {
  const p: number[] = [], turns = 1.9
  for (let i = 0; i <= 40; i++) { const a = (i / 40) * turns * TAU + 0.6, k = R * (1 - (i / 40) * 0.86); p.push(x + Math.cos(a) * k, y + Math.sin(a) * k * 0.9) }
  stroke(c, p, t.w * 0.55, t.line, r, 0.9, 0.2)
}

export function fern(c: Ctx, x: number, y: number, h: number, t: Tone, r: Rand): void {
  for (let i = 0; i < 4; i++) {
    const b = (i - 1.5) * h * 0.42 + (r() - 0.5) * 8, tip = [x + b, y - h * (0.75 + r() * 0.4)] as const
    const p = curve([x, y, x + b * 0.25, y - h * 0.55, ...tip, x + b * 1.32, y - h * 0.62])
    stroke(c, p, 4.4, t.line, r, 1, [0, 0.7])
    stroke(c, p.map((v) => v - 0.8), 1.3, t.rim, r, 0.4, [0.2, 0.8])
  }
}

/** Hanging from a ceiling: roots, frayed rope, drips turned to stone. y = 0 is the ceiling. */
export function hanging(c: Ctx, w: number, t: Tone, r: Rand, long = 1): void {
  for (let x = -w / 2; x < w / 2; x += 10 + r() * 22) {
    const h = (20 + r() * r() * 150) * long, b = 5 + r() * 9
    const p = curve([x - b, -6, x - b * 0.4, h * 0.35, x + (r() - 0.5) * 6, h, x + b * 0.5, h * 0.3, x + b, -6], true, 3)
    flat(c, p, t.line)
    stroke(c, curve([x - b * 0.7, 0, x - b * 0.25, h * 0.4, x, h * 0.85]), 1.6, t.rim, r, 0.35, [0.1, 0.8])
  }
}
