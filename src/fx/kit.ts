// The strokes the effects are made of, painted once at load on a 2D canvas: a loaded brush that runs
// dry, flicked ink, crayon scribbles. Blots and powder come from the shared kit in gfx/brush.ts. Everything is painted in plain white and
// coloured when it is drawn, so one brush stroke can be ink, chalk, red or gold.
//
// The three media differ in how they meet the paper: ink covers it with crisp wet edges, chalk only
// touches the top of the grain, crayon drags across it in waxy streaks.

export type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
export type Rand = () => number

export function rng(seed: number): Rand {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export type Sheet = OffscreenCanvas | HTMLCanvasElement
export function sheet(w: number, h: number): Sheet {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h)
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  return c
}
// Painted by the processor: many small strokes, read back once for the graphics card.
export const ctxOf = (c: Sheet): Ctx => (c as HTMLCanvasElement).getContext('2d', { willReadFrequently: true })!

/** Smooth wandering value, about -1..1, for edges and lines that should not be straight. */
export function wander(rand: Rand, knots: number): (t: number) => number {
  const v = Array.from({ length: knots + 2 }, () => rand() * 2 - 1)
  return (t) => {
    const x = Math.max(0, Math.min(0.9999, t)) * knots, i = Math.floor(x), f = x - i, s = f * f * (3 - 2 * f)
    return v[i]! + (v[i + 1]! - v[i]!) * s
  }
}

// --- the grain of the paper --------------------------------------------------------------

const TILE = 256
const grains = new Map<string, Sheet>()
/** The height of the paper at every point, and the same heights in order. Worked out once for each kind. */
const papers = new Map<boolean, { v: Float32Array; order: Float32Array }>()

function paper(long: boolean): { v: Float32Array; order: Float32Array } {
  const old = papers.get(long)
  if (old) return old
  const rand = rng(long ? 507 : 7), n = TILE * TILE, a = new Float32Array(n)
  for (let i = 0; i < n; i++) a[i] = rand()
  const soften = (from: Float32Array, dx: number, dy: number): Float32Array => {
    const to = new Float32Array(n), c = (dx * 2 + 1) * (dy * 2 + 1)
    for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
      let s = 0
      for (let j = -dy; j <= dy; j++) for (let i = -dx; i <= dx; i++) s += from[((y + j) & (TILE - 1)) * TILE + ((x + i) & (TILE - 1))]!
      to[y * TILE + x] = s / c
    }
    return to
  }
  // The fine tooth, a coarser one under it, and slow hollows where the hand pressed less.
  const fine = soften(a, long ? 3 : 1, 0), rough = soften(soften(a, 2, 2), 1, 1), v = new Float32Array(n), turn = (2 * Math.PI) / TILE
  for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
    const i = y * TILE + x, hollow = Math.sin((x * 3 + 7 * Math.sin(y * 2 * turn)) * turn) * Math.sin(y * 4 * turn + 1.3)
    v[i] = (fine[i]! - 0.5) * 0.62 + (rough[i]! - 0.5) * 1.5 + 0.045 * hollow
  }
  const made = { v, order: Float32Array.from(v).sort() }
  papers.set(long, made)
  return made
}

/** A tile that is opaque where the medium does not reach the paper. holes: 0..1. long: stretched along x, for crayon. */
function grain(holes: number, long: boolean): Sheet {
  const key = `${holes.toFixed(2)}${long}`, old = grains.get(key)
  if (old) return old
  const { v, order } = paper(long), n = v.length, cut = order[Math.min(n - 1, Math.floor(holes * n))]!
  const c = sheet(TILE, TILE), g = ctxOf(c), img = g.createImageData(TILE, TILE)
  for (let i = 0; i < n; i++) img.data[i * 4 + 3] = Math.max(0, Math.min(255, (cut - v[i]!) * 2600 + (v[i]! < cut ? 40 : 0)))
  g.putImageData(img, 0, 0)
  grains.set(key, c)
  return c
}

/** Takes the medium off again where the grain is low. Works on the part of the canvas given, in its own units. */
export function tooth(c: Ctx, x: number, y: number, w: number, h: number, holes: number, rand: Rand, long = false, angle = 0): void {
  c.save()
  c.beginPath(); c.rect(x, y, w, h); c.clip()
  c.globalCompositeOperation = 'destination-out'
  c.globalAlpha = 1
  c.fillStyle = c.createPattern(grain(holes, long) as CanvasImageSource, 'repeat')!
  c.translate(x + w / 2, y + h / 2)
  c.rotate(angle)
  const r = Math.hypot(w, h) + TILE, ox = rand() * TILE, oy = rand() * TILE
  c.translate(-ox, -oy)
  c.fillRect(ox - r, oy - r, r * 2, r * 2)
  c.restore()
}

// --- a loaded brush ----------------------------------------------------------------------

export interface BrushOpts {
  wet?: number // up to here (0..1 of its length) the brush covers fully; after that it splits into its hairs
  hairs?: number
  rough?: number // raggedness of the wet edge, in units
}

/** One stroke along a path. width gives the full width at each point of the way. */
export function brush(c: Ctx, rand: Rand, path: (t: number) => [number, number], width: (t: number) => number, o: BrushOpts = {}): void {
  const wet = o.wet ?? 0.6, rough = o.rough ?? 1.4, N = 96
  const px = new Float32Array(N + 1), py = new Float32Array(N + 1), nx = new Float32Array(N + 1), ny = new Float32Array(N + 1), wd = new Float32Array(N + 1)
  let most = 0
  for (let i = 0; i <= N; i++) { const [x, y] = path(i / N); px[i] = x; py[i] = y; wd[i] = Math.max(0, width(i / N)); most = Math.max(most, wd[i]!) }
  for (let i = 0; i <= N; i++) {
    const a = Math.max(0, i - 1), b = Math.min(N, i + 1), dx = px[b]! - px[a]!, dy = py[b]! - py[a]!, l = Math.hypot(dx, dy) || 1
    nx[i] = -dy / l; ny[i] = dx / l
  }
  c.fillStyle = c.strokeStyle = '#fff'
  c.lineCap = c.lineJoin = 'round'
  // The wet body, cut off where the ink gives out: from there on the hairs carry it.
  const ea = wander(rand, 30), eb = wander(rand, 30), fa = wander(rand, 90), fb = wander(rand, 90), last = Math.min(N, Math.ceil(wet * N))
  c.beginPath()
  for (let pass = 0; pass < 2; pass++) {
    for (let k = 0; k <= last; k++) {
      const i = pass ? last - k : k, t = i / N, e = pass ? eb(t) + 0.4 * fb(t) : ea(t) + 0.4 * fa(t)
      const w = (wd[i]! / 2) * (pass ? -1 : 1) + e * rough * Math.min(1, wd[i]! / 6), x = px[i]! + nx[i]! * w, y = py[i]! + ny[i]! * w
      if (k === 0 && pass === 0) c.moveTo(x, y); else c.lineTo(x, y)
    }
  }
  c.fill()
  const hairs = o.hairs ?? Math.max(5, Math.round(most / 3)), gap = most / hairs
  /** One hair from t0 to t1, in a few pieces that get thinner. */
  const hair = (u: number, t0: number, t1: number, thick: number, thin: number): void => {
    const sway = wander(rand, 5), a = Math.floor(t0 * N), b = Math.floor(t1 * N), step = Math.max(3, Math.ceil((b - a) / 5))
    for (let i = a; i < b; i += step) {
      const e = Math.min(b, i + step), f = (i - a) / Math.max(1, b - a)
      // It lifts off now and then once it is dry.
      if (thin < 1 && f > 0.3 && rand() < 0.2) continue
      c.beginPath()
      for (let k = i; k <= e; k++) { const off = (wd[k]! / 2) * (u + sway(k / N) * 0.09); c.lineTo(px[k]! + nx[k]! * off, py[k]! + ny[k]! * off) }
      c.lineWidth = Math.max(0.5, thick * (1 - f * (1 - thin)))
      c.stroke()
    }
  }
  if (wet < 0.98) for (let j = 0; j < hairs; j++) {
    const u = (((j + 0.5) / hairs) * 2 - 1) * 0.94 + (rand() - 0.5) * (1.2 / hairs)
    // A few run all the way, most give up early, and the ends of the brush first.
    hair(u, Math.max(0, wet - 0.1), Math.min(1, wet + (1 - wet) * (0.1 + 0.9 * rand() ** 1.3) * (1.05 - Math.abs(u) * 0.3)), gap * (1 + rand() * 0.8), 0.35)
  }
  // Where the hairs parted, the paper shows through the second half of the stroke.
  if (most > 12) {
    c.save()
    c.globalCompositeOperation = 'destination-out'
    for (let j = 0; j < hairs * 0.55; j++) { const t0 = wet * (0.25 + 0.65 * rand()); hair((rand() * 2 - 1) * 0.9, t0, Math.min(1, t0 + 0.12 + 0.4 * rand()), gap * (0.14 + 0.3 * rand()), 1) }
    c.restore()
  }
}

/** The width of a stroke that begins and ends in a point and is thickest at `at`. */
export const swell = (most: number, at: number, sharp = 0.75) => (t: number): number =>
  most * Math.max(0, t < at ? Math.sin((t / at) * (Math.PI / 2)) : Math.cos(((t - at) / (1 - at)) * (Math.PI / 2))) ** sharp

// --- wet ink -----------------------------------------------------------------------------

/** A closed shape around a point whose radius wanders. */
export function blob(c: Ctx, rand: Rand, x: number, y: number, r: number, rough: number, sx = 1, sy = 1): void {
  const w = wander(rand, 9), N = 40
  c.beginPath()
  for (let i = 0; i <= N; i++) {
    // The last stretch blends into the first so that the seam cannot be seen.
    const t = i / N, k = t > 0.85 ? (t - 0.85) / 0.15 : 0, v = w(t) * (1 - k) + w(0) * k, q = r * (1 + v * rough), a = t * Math.PI * 2
    const px = x + Math.cos(a) * q * sx, py = y + Math.sin(a) * q * sy
    if (i === 0) c.moveTo(px, py); else c.lineTo(px, py)
  }
  c.fill()
}

/** A drop that was thrown: round in front, with a tail pointing back. */
export function drop(c: Ctx, x: number, y: number, r: number, a: number, tail: number): void {
  const ux = Math.cos(a), uy = Math.sin(a)
  c.beginPath()
  c.arc(x, y, r, a - Math.PI / 2, a + Math.PI / 2)
  c.quadraticCurveTo(x - uy * r * 0.7 - ux * r * 0.8, y + ux * r * 0.7 - uy * r * 0.8, x - ux * tail, y - uy * tail)
  c.quadraticCurveTo(x + uy * r * 0.7 - ux * r * 0.8, y - ux * r * 0.7 - uy * r * 0.8, x + uy * r, y - ux * r)
  c.fill()
}

/**
 * Wet ink flicked off a brush: it leaves in a fan of strings that break into drops, large and close
 * together near the start, fine and scattered far out. long is how far it reaches.
 */
export function flick(c: Ctx, rand: Rand, long: number, spread: number, fat: number): void {
  c.fillStyle = '#fff'
  // The strings: thin, a little curved, each ending in a drop.
  for (let i = 0; i < 9; i++) {
    const a = ((i + 0.5) / 9 - 0.5) * 2 * spread * (0.8 + 0.3 * rand()) + (rand() - 0.5) * 0.1, l = long * (0.22 + 0.6 * rand() ** 1.4), w = fat * (0.5 + 0.8 * rand()) * (1 - Math.abs(a) * 0.4)
    const x = Math.cos(a) * l, y = Math.sin(a) * l, bend = (rand() - 0.5) * 0.12, mx = x * 0.5 - y * bend, my = y * 0.5 + x * bend, ux = -Math.sin(a), uy = Math.cos(a)
    c.beginPath()
    c.moveTo(ux * w, uy * w)
    c.quadraticCurveTo(mx + ux * w * 0.3, my + uy * w * 0.3, x + ux * w * 0.32, y + uy * w * 0.32)
    c.lineTo(x - ux * w * 0.32, y - uy * w * 0.32)
    c.quadraticCurveTo(mx - ux * w * 0.3, my - uy * w * 0.3, -ux * w, -uy * w)
    c.fill()
    drop(c, x, y, w * (0.55 + 0.35 * rand()), a, w * 2.4)
  }
  for (let i = 0; i < 90; i++) {
    const f = rand() ** 0.8, a = (rand() + rand() + rand() - 1.5) * spread * 1.35, d = long * (0.12 + 0.86 * f), s = fat * (0.1 + 0.62 * rand() ** 3) * (1.15 - f * 0.7)
    drop(c, Math.cos(a) * d, Math.sin(a) * d, s, a, s * (1.4 + rand() * 3.4))
  }
}

// --- crayon ------------------------------------------------------------------------------

/** A line gone over a few times, never quite in the same place. */
export function crayon(c: Ctx, rand: Rand, pts: readonly number[], width: number, passes = 2, loose = 1.6): void {
  c.strokeStyle = '#fff'
  c.lineCap = c.lineJoin = 'round'
  for (let k = 0; k < passes; k++) {
    const wx = wander(rand, 8), wy = wander(rand, 8), n = pts.length / 2
    c.lineWidth = width * (k ? 0.7 : 1)
    c.beginPath()
    for (let i = 0; i < n; i++) {
      const t = n > 1 ? i / (n - 1) : 0, x = pts[i * 2]! + wx(t) * loose, y = pts[i * 2 + 1]! + wy(t) * loose
      if (i === 0) c.moveTo(x, y); else c.lineTo(x, y)
    }
    c.stroke()
  }
}

/** Back and forth along x with a shaking hand, as when filling something in quickly. */
export function zigzag(rand: Rand, x: number, y: number, w: number, h: number, turns: number, slant = 0.35): number[] {
  const pts: number[] = []
  for (let i = 0; i <= turns; i++) {
    const t = i / turns, side = i & 1 ? 1 : -1, reach = 0.72 + 0.28 * rand()
    const px = x - w / 2 + w * t + side * h * slant * 0.5, py = y + side * (h / 2) * reach
    const lx = pts[pts.length - 2], ly = pts[pts.length - 1]
    if (lx !== undefined && ly !== undefined) for (let k = 1; k < 5; k++) pts.push(lx + (px - lx) * (k / 5), ly + (py - ly) * (k / 5))
    pts.push(px, py)
  }
  return pts
}
