// The things Vesper was built from, as drawings on a 2D canvas. The city lived by its bells, so its
// builders bent everything into the same few curves: the profile of a bell, coils of rope, wheels,
// tuning forks, rings that spread like sound. Every drawing takes a tone, so the same arch can stand
// sharp beside the player or dissolve in the mist far behind.

import { arcPts, blobPts, contour, curve, flat, hatch, inkLine, inside, onSide, pathOf, css, type Ctx, type Rand } from '../brush.ts'

/** etch: how strongly the shaded side is worked with the needle, 0 for what is too far away to see it. */
export interface Tone { hi: number; mid: number; lo: number; line: number; rim: number; w: number; etch: number }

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
  // Shade is cut in lines, as on a copper plate, one set over the other where it is darkest.
  if (t.etch > 0 && size > 16) {
    const step = Math.max(3.4, Math.min(6.5, size * 0.075))
    onSide(c, pts, -size * 0.3, -size * 0.22, () => hatch(c, pts, 0.9, step, 1.5, { color: t.line, a: 0.62 * t.etch, rand: r, loose: 0.3 }))
    onSide(c, pts, -size * 0.13, -size * 0.12, () => hatch(c, pts, 2.2, step * 1.05, 1.4, { color: t.line, a: 0.6 * t.etch, rand: r, loose: 0.3 }))
    onSide(c, pts, size * 0.2, size * 0.16, () => hatch(c, pts, 0.9, step * 1.5, 1.1, { color: t.rim, a: 0.34 * t.etch, rand: r, loose: 0.5 }))
  } else onSide(c, pts, -band * 1.4, -band * 1.4, () => flat(c, pts, t.line, 0.4))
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

/** A tuning fork: two long straight tines, a short bend, a stem that ends in a knob. */
export function fork(c: Ctx, x: number, y: number, h: number, t: Tone, r: Rand): void {
  const w = h * 0.105, k = Math.max(3, h * 0.062), b = y - h * 0.36
  const u = [x - w, y - h, ...curve([x - w, b, x - w * 0.86, b + w * 0.9, x, b + w * 1.5, x + w * 0.86, b + w * 0.9, x + w, b], false, 2), x + w, y - h]
  for (const [g, col] of [[k + t.w, t.line], [k, t.mid]] as const) { inkLine(c, u, g, { color: col, taper: 0, swell: 0, smooth: false, rand: r }); stroke(c, [x, b + w * 1.4, x, y - h * 0.03], g * 0.85, col, r, 1, 0) }
  for (const s of [-1, 1]) stroke(c, [x + s * w - k * 0.22, y - h * 0.985, x + s * w - k * 0.22, b], Math.max(1, k * 0.24), t.rim, r, 0.85, 0.15)
  solid(c, blobPts(x, y - h * 0.02, k * 0.95, k * 0.95, 0.03, r), t, r, { rim: 0.7 })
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

/**
 * The ground of Vesper. For centuries every toll went into the stone, and it kept them: layer over layer of
 * waves, bending round whatever lies buried. On top a worn skin of bronze plates. Its surface is y = 0.
 */
export function ground(c: Ctx, w: number, deep: number, t: Tone, mass: number, r: Rand, kind: number): void {
  const rgb = `${mass >> 16},${(mass >> 8) & 255},${mass & 255}`
  const g = c.createLinearGradient(0, 0, 0, deep); g.addColorStop(0, css(t.lo)); g.addColorStop(0.35, css(shade(t.lo, 0.7))); g.addColorStop(1, css(mass))
  c.fillStyle = g; c.fillRect(-w / 2, 6, w, deep)
  // Something round lies in it, and the waves go round that.
  const hx = (r() - 0.5) * w * 0.6, hy = 62 + r() * 26, hr = 15 + r() * 13, buried = kind % 2 === 0
  const p1 = r() * TAU, p2 = r() * TAU
  for (let y = 26, k = 0; y < deep - 8; y += 7 + k * 0.7, k++) {
    const pts: number[] = [], lit = 1 - y / deep
    for (let x = -w / 2 - 4; x <= w / 2 + 4; x += 8) {
      const dx = x - hx, dy = y - hy, push = buried ? Math.exp(-(dx * dx) / (hr * hr * 5)) * (dy >= 0 ? 1 : -1) * hr * 1.2 * Math.exp(-Math.abs(dy) / (hr * 2.4)) : 0
      // The waves have to meet at the ends, where the next piece begins.
      const still = Math.min(1, (w / 2 - Math.abs(x) + 6) / 60)
      pts.push(x, y + still * (3.4 * Math.sin(x * 0.03 + p1 + k * 0.35) + 2 * Math.sin(x * 0.071 + p2)) + push)
    }
    stroke(c, pts, k % 3 === 0 ? 2.6 : 1.5, k % 3 === 0 ? t.line : mix2(t.lo, t.rim, 0.34), r, (k % 3 === 0 ? 0.95 : 0.75) * lit, 0)
  }
  if (buried) {
    const q = { ...t, hi: shade(t.hi, 0.62), mid: shade(t.mid, 0.6), lo: shade(t.lo, 0.7), rim: shade(t.rim, 0.55), w: t.w * 0.7 }
    if (kind % 4 === 0) bell(c, hx, hy + hr * 0.9, hr * 2, hr * 2, q, r)
    else for (let i = 3; i > 0; i--) { flat(c, blobPts(hx, hy, hr * i * 0.33, hr * i * 0.33, 0.03, r), i % 2 ? q.mid : q.lo); stroke(c, arcPts(hx, hy, hr * i * 0.33, hr * i * 0.33, 0, TAU), 1.8, t.line, r, 1, 0) }
  }
  const v = c.createLinearGradient(0, 34, 0, deep - 4); v.addColorStop(0, `rgba(${rgb},0)`); v.addColorStop(0.55, `rgba(${rgb},.6)`); v.addColorStop(1, `rgba(${rgb},1)`)
  c.fillStyle = v; c.fillRect(-w / 2, 24, w, deep)
  // The plates.
  for (let x = -w / 2; x < w / 2 - 1;) {
    let q = 62 + r() * 96
    if (x + q > w / 2 - 40) q = w / 2 - x
    const h = 19 + r() * 5, sag = r() * 1.4
    const pts = curve([x + 1, 4, x + 5, 0.6, x + q * 0.5, sag, x + q - 5, 0.6, x + q - 1, 4, x + q - 2, h - 3, x + q - 8, h, x + q * 0.5, h + 2, x + 8, h, x + 2, h - 3], true, 4)
    solid(c, pts, t, r, { rim: 0.3 })
    stroke(c, [x + 5, 1.7, x + q * 0.5, 1.2 + sag, x + q - 5, 1.7], 3, t.rim, r, 1, 0.08)
    for (const s of [x + 11, x + q - 11]) { flat(c, blobPts(s, h * 0.58, 2.5, 2.5, 0.04, r), t.line); flat(c, blobPts(s - 0.8, h * 0.58 - 0.9, 1, 1, 0, r), t.rim, 0.9) }
    x += q
  }
  // Tines, like the comb of a music box, instead of grass; and here and there a shard.
  if (kind % 3 !== 1) { const x = (r() - 0.5) * w * 0.7, n = 5 + Math.floor(r() * 5), up = r() < 0.5; for (let i = 0; i < n; i++) tine(c, x + i * 7.5, 2, 12 + (up ? i : n - i) * 4.2, t, r) }
  else for (let i = 0; i < 2; i++) { const x = (r() - 0.5) * w * 0.8, s = 6 + r() * 7; solid(c, [x - s, 2, x - s * 0.3, -s * 1.1, x + s * 0.5, -s * 0.5, x + s, 2], t, r, { w: t.w * 0.6 }) }
}

function tine(c: Ctx, x: number, y: number, h: number, t: Tone, r: Rand): void {
  stroke(c, [x, y, x, y - h], 5.2, t.line, r, 1, 0)
  stroke(c, [x - 0.4, y - 1, x - 0.4, y - h + 1.4], 2.1, t.hi, r, 1, 0)
}

const mix2 = (a: number, b: number, k: number): number => {
  const f = (s: number): number => Math.round(((a >> s) & 255) + (((b >> s) & 255) - ((a >> s) & 255)) * k)
  return (f(16) << 16) | (f(8) << 8) | f(0)
}

const shade = (c: number, k: number): number => (Math.round((c >> 16) * k) << 16) | (Math.round(((c >> 8) & 255) * k) << 8) | Math.round((c & 255) * k)

export function coil(c: Ctx, x: number, y: number, R: number, t: Tone, r: Rand): void {
  const p: number[] = [], turns = 1.9
  for (let i = 0; i <= 40; i++) { const a = (i / 40) * turns * TAU + 0.6, k = R * (1 - (i / 40) * 0.86); p.push(x + Math.cos(a) * k, y + Math.sin(a) * k * 0.9) }
  stroke(c, p, t.w * 0.55, t.line, r, 0.9, 0.2)
}

/** A fan of springs that broke loose from some great clockwork. The nearest thing to a plant down here. */
export function fern(c: Ctx, x: number, y: number, h: number, t: Tone, r: Rand): void {
  const n = 5
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + (i - (n - 1) / 2) * 0.27 + (r() - 0.5) * 0.08, l = h * (0.72 + 0.3 * Math.cos((i - 2) * 0.7)), ex = x + Math.cos(a) * l, ey = y + Math.sin(a) * l
    const p = curve([x + (i - 2) * 2.4, y, x + Math.cos(a) * l * 0.5 + (i - 2), y + Math.sin(a) * l * 0.56, ex, ey])
    stroke(c, p, Math.max(3, h * 0.08), t.line, r, 1, 0)
    if (t.etch > 0) stroke(c, p.map((v) => v - 0.7), Math.max(1.1, h * 0.03), t.rim, r, 0.6, 0.1)
    flat(c, blobPts(ex, ey, Math.max(2.4, h * 0.075), Math.max(2.4, h * 0.075), 0.02, r), t.line)
  }
}

/** Under every ceiling hang the chimes that once told the hours in each street. y = 0 is the ceiling. */
export function hanging(c: Ctx, w: number, t: Tone, r: Rand, long = 1): void {
  flat(c, curve([-w / 2 - 4, -12, -w / 2 - 4, 5, -w / 4, 9, 0, 5, w / 4, 9, w / 2 + 4, 5, w / 2 + 4, -12], true, 6), t.line)
  for (let x = -w / 2 + 12 + r() * 20; x < w / 2 - 12;) {
    const n = 3 + Math.floor(r() * 5), base = (26 + r() * 52) * long, swell = r() < 0.5
    for (let i = 0; i < n && x < w / 2 - 8; i++) {
      const h = base + (swell ? Math.sin(((i + 0.5) / n) * Math.PI) : 1 - i / n) * 58 * long, k = 6.4 * Math.min(1.5, long)
      stroke(c, [x, 0, x, 14], 1.8, t.line, r, 1, 0)
      flat(c, [x - k / 2, 12, x + k / 2, 12, x + k / 2, h, x - k / 2, h + k * 0.5], t.line)
      stroke(c, [x - k * 0.22, 15, x - k * 0.22, h - 2], 1.3, t.rim, r, 0.55, 0.1)
      x += k + 4
    }
    x += 30 + r() * 80
  }
}
