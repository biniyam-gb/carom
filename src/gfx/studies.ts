// The drawings the world is put together from: strokes, hatching, plants, stones, ruins. Each is drawn
// once at load onto the atlas pages, in world units, and then used many times.
//
// Light comes from the upper left: chalk goes on edges that face it, hatching on the sides that do not.

import type { Sprite } from './api.ts'
import { Atlas, chalkLine, crayonFill, crayonLine, css, hatch, inkLine, rng, splatter, type Ctx } from './brush.ts'

export type Rand = () => number
const span = (r: Rand, lo: number, hi: number): number => lo + (hi - lo) * r()
const TAU = Math.PI * 2
const INK = 0x17141f, CHALK = 0xfffaf0, WOOD = 0x8b6236, GREEN = 0x1c9a70, RED = 0xc93a20

/** A smooth curve through the given points, as many short pieces. */
function curve(p: number[], steps = 8): number[] {
  const n = p.length / 2, out: number[] = []
  const at = (i: number, k: number): number => p[Math.max(0, Math.min(n - 1, i)) * 2 + k]!
  for (let i = 0; i < n - 1; i++) for (let s = 0; s < steps; s++) {
    const t = s / steps, t2 = t * t, t3 = t2 * t
    for (let k = 0; k < 2; k++) {
      const a = at(i - 1, k), b = at(i, k), c = at(i + 1, k), d = at(i + 2, k)
      out.push(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (3 * b - a - 3 * c + d) * t3))
    }
  }
  out.push(p[p.length - 2]!, p[p.length - 1]!)
  return out
}

/** One hand at work: keeps the canvas, the dice and the habits together. */
class Hand {
  readonly c: Ctx
  readonly r: Rand
  constructor(c: Ctx, seed: number) { this.c = c; this.r = rng(seed) }

  ink(pts: number[], w: number, taper: number | [number, number] = 0.7, dry = 0.1): void { inkLine(this.c, pts, w, { taper, dry, color: INK, rand: this.r }) }
  chalk(pts: number[], w: number): void { chalkLine(this.c, pts, w, { color: CHALK, rand: this.r }) }
  shade(poly: number[], angle: number, gap: number, w = 1): void { hatch(this.c, poly, angle, gap, w, { color: INK, rand: this.r }) }

  /** A flat thin wash of ink, so that a thing hides what is behind it a little. */
  wash(poly: number[], a: number, color = INK): void {
    const c = this.c
    c.save(); c.globalAlpha = a; c.fillStyle = css(color)
    c.beginPath(); c.moveTo(poly[0]!, poly[1]!)
    for (let i = 2; i < poly.length; i += 2) c.lineTo(poly[i]!, poly[i + 1]!)
    c.closePath(); c.fill(); c.restore()
  }

  /** A straight edge as a hand draws it: slightly bowed, running a little past both corners. */
  edge(x0: number, y0: number, x1: number, y1: number, w: number, over = 3): void {
    const l = Math.hypot(x1 - x0, y1 - y0) || 1, ux = (x1 - x0) / l, uy = (y1 - y0) / l, r = this.r, o0 = over * r(), o1 = over * r(), b = span(r, -0.012, 0.012) * l
    this.ink(curve([x0 - ux * o0, y0 - uy * o0, (x0 + x1) / 2 - uy * b, (y0 + y1) / 2 + ux * b, x1 + ux * o1, y1 + uy * o1], 6), w * span(r, 0.85, 1.15))
  }

  outline(poly: number[], w: number, over = 3): void {
    for (let i = 0, n = poly.length; i < n; i += 2) this.edge(poly[i]!, poly[i + 1]!, poly[(i + 2) % n]!, poly[(i + 3) % n]!, w, over)
  }

  /** A cut stone. light 0..1: how much chalk it gets. */
  stone(x: number, y: number, w: number, h: number, line = 1.6, light = 0.7): void {
    const r = this.r, j = (): number => span(r, -1, 1) * Math.min(w, h) * 0.05
    const q = [x + j(), y + j(), x + w + j(), y + j(), x + w + j(), y + h + j(), x + j(), y + h + j()]
    this.wash(q, span(r, 0.03, 0.11))
    this.outline(q, line, 4)
    this.shade([q[4]! - w * 0.34, y + h, x + w, y + h * 0.35, x + w, y + h], -1.05, 4.2, 0.9)
    if (r() < light) { this.chalk([x + w * 0.08, y + 3.4, x + w * span(r, 0.5, 0.85), y + 3], 2.6); if (r() < 0.6) this.chalk([x + 3.4, y + 5, x + 3, y + h * span(r, 0.4, 0.7)], 2.2) }
    if (r() < 0.3) this.ink([x + w * span(r, 0.2, 0.8), y, x + w * span(r, 0.3, 0.7), y + h * 0.3, x + w * span(r, 0.2, 0.8), y + h * 0.55], 1, 1)
  }

  /** Leaves as a bundle of small loops, dense on the shaded side. */
  leaves(x: number, y: number, rx: number, ry: number, n: number, size: number): void {
    const r = this.r
    for (let i = 0; i < n; i++) {
      const t = r() * TAU, d = Math.sqrt(r()), px = x + Math.cos(t) * d * rx, py = y + Math.sin(t) * d * ry, a = r() * TAU, s = size * span(r, 0.6, 1.3)
      this.ink(curve([px, py, px + Math.cos(a) * s, py + Math.sin(a) * s, px + Math.cos(a + 1.1) * s * 1.1, py + Math.sin(a + 1.1) * s * 1.1, px + Math.cos(a + 2) * s * 0.4, py + Math.sin(a + 2) * s * 0.4], 4), size * 0.17, 0.8)
    }
    this.shade([x + rx * 0.1, y + ry * 0.95, x + rx * 0.95, y - ry * 0.1, x + rx * 0.7, y + ry * 0.7], -1.05, size * 0.5, size * 0.12)
  }

  note(text: string, x: number, y: number, size: number, turn = 0): void {
    const c = this.c
    c.save(); c.translate(x, y); c.rotate(turn); c.fillStyle = css(INK); c.font = `400 ${size}px "Caveat Brush"`; c.fillText(text, 0, 0); c.restore()
  }
}

export interface Studies {
  // edges
  bold: Sprite[]; thin: Sprite[]; light: Sprite[]
  hatch: Sprite[]; side: Sprite[]; sideLit: Sprite[]; over: Sprite[]; deep: Sprite[]
  // in the ground
  masonry: Sprite[]; cracks: Sprite[]; roots: Sprite[]; strata: Sprite[]; finds: Sprite[]; notes: Sprite[]
  // on the ground
  tufts: Sprite[]; weeds: Sprite[]; pebbles: Sprite[]
  // props
  plankL: Sprite; plankM: Sprite[]; plankR: Sprite; crate: Sprite; gate: Sprite; gateEnd: Sprite; bell: Sprite; tongue: Sprite; frame: Sprite
  pole: Sprite; flag: Sprite; flagLit: Sprite; thorns: Sprite[]; contact: Sprite
  // the distance
  near: Sprite[]; mid: Sprite[]; far: Sprite[]; sky: Sprite[]
}

export function drawStudies(a: Atlas, b: Atlas): Studies {
  let seed = 100
  const many = (n: number, w: number, h: number, scale: number, draw: (h: Hand, i: number) => void, ax = 0.5, ay = 0.5, on = a): Sprite[] =>
    Array.from({ length: n }, (_, i) => on.add(w, h, scale, (c) => { c.translate(-ax * w, -ay * h); draw(new Hand(c, ++seed * 7919), i) }, ax, ay))
  const one = (w: number, h: number, scale: number, draw: (h: Hand) => void, ax = 0.5, ay = 0.5, on = a): Sprite => many(1, w, h, scale, draw, ax, ay, on)[0]!
  const S = 1.5 // pixels per unit: a little more than the closest the camera comes

  // --- edges: strokes run left to right through the middle of their picture ---
  const bold = many(6, 250, 26, S, (h, i) => {
    const r = h.r, y = 13, p = [5, y + span(r, -1, 1)]
    for (let x = 45; x < 240; x += 40) p.push(x, y + span(r, -1.5, 1.5))
    p.push(245, y + span(r, -1, 1))
    h.ink(curve(p), span(r, 7, 9), 0.22, i % 3 === 2 ? 0.3 : 0)
    // A second, lighter pass that does not quite follow the first: the way a contour is searched for.
    if (i % 2) h.ink(curve([span(r, 10, 60), y + 4, 125, y + span(r, 2, 5), span(r, 180, 240), y + 3]), 2, 0.9, 0.2)
  })
  const thin = many(5, 220, 18, S, (h) => { const r = h.r; h.ink(curve([4, 9, 60, 9 + span(r, -2, 2), 130, 9 + span(r, -2, 2), 216, 9]), span(r, 2.6, 3.8), 0.8, 0.15) })
  const light = many(5, 220, 22, S, (h) => {
    const r = h.r, to = span(r, 150, 212)
    h.chalk(curve([6, 11, 70, 11 + span(r, -2, 2), to, 11]), span(r, 6, 9))
    if (r() < 0.7) h.chalk([span(r, 20, 60), 16, span(r, 100, 170), 17], 3.4)
  })
  // Hatching hangs down from the top of its picture and thins out.
  const slant = -1.08
  const hang = (h: Hand, W: number, H: number, gap: number, w: number, keep: number): void => {
    const r = h.r
    for (let x = 4; x < W; x += gap * span(r, 0.65, 1.4)) {
      const bay = 0.62 + 0.38 * Math.sin((x / W) * Math.PI * 2 + 1), l = H * span(r, 0.25, 1) * bay
      if (r() > keep) continue
      const x1 = x - (l * Math.cos(slant)) / -Math.sin(slant)
      h.ink(curve([x, span(r, 0, 4), (x + x1) / 2 + span(r, -2, 2), l / 2, x1, l]), w * span(r, 0.7, 1.3), 1, 0.25)
    }
  }
  const hatches = many(6, 200, 84, S, (h) => hang(h, 200, 84, 7, 1.9, 0.94), 0.5, 0)
  // The same slant on every side of a block, as the light does not turn with the wall: strokes that leave a wall
  // which faces right, that end at one which faces left, and that stop above a ceiling.
  const side = many(4, 70, 200, S, (h) => { const r = h.r; for (let y = -10; y < 170; y += span(r, 4.5, 9)) { const l = span(r, 16, 66) * (0.65 + 0.35 * Math.sin(y * 0.07)), c = Math.cos(slant) * l, q = -Math.sin(slant) * l; h.ink(curve([68, y, 68 - c * 0.5 + span(r, -1, 1), y + q * 0.5, 68 - c, y + q]), 2 * span(r, 0.7, 1.25), 1, 0.2) } }, 1, 0.5)
  const sideLit = many(3, 60, 200, S, (h) => { const r = h.r; for (let y = 30; y < 196; y += span(r, 12, 40)) { const l = span(r, 14, 40), c = Math.cos(slant) * l, q = -Math.sin(slant) * l; h.ink([3 + c, y - q, 3, y], 1.5, 1, 0.3) } }, 0, 0.5)
  const over = many(4, 200, 84, S, (h) => { const r = h.r; for (let x = -8; x < 194; x += span(r, 4.2, 8.5)) { const l = span(r, 18, 80) * (0.6 + 0.4 * Math.sin(x * 0.05 + 1)), c = Math.cos(slant) * l, q = -Math.sin(slant) * l; h.ink(curve([x + c, 82 - q, x + c * 0.5 + span(r, -1, 1), 82 - q * 0.5, x, 82]), 2 * span(r, 0.7, 1.25), [0.7, 0.1], 0) } }, 0.5, 1)
  const deep = many(4, 260, 150, 1, (h) => {
    const r = h.r
    for (let i = 0; i < 26; i++) { const x = span(r, 60, 250), y = span(r, 4, 80), l = span(r, 24, 64); h.ink([x, y, x - l * 0.5, y + l], span(r, 1, 1.7), 1, 0.35) }
  })

  // --- set into the ground ---
  const masonry = many(6, 270, 150, 1.2, (h, i) => {
    // Only a few stones are drawn out; the eye builds the rest of the wall. No two courses are the same height.
    const r = h.r
    let y = 8, x0 = span(r, 10, 40)
    for (let k = 0; k < 3; k++) {
      const row = span(r, 30, 52), n = [2, 3, 1, 3, 2, 1][i]! - (k === 2 ? 1 : 0)
      if (y + row > 146) break
      let x = x0 + (k % 2 ? span(r, -30, -8) : span(r, 0, 16))
      for (let q = 0; q < n; q++) { const w = span(r, 46, 96); if (x >= 4 && x + w <= 264) h.stone(x, y, w - 4, row - 4, span(r, 1.8, 2.8), 0.8); x += w }
      y += row; x0 += span(r, -10, 26)
    }
  })
  const cracks = many(5, 90, 130, S, (h) => {
    const r = h.r
    let x = 45, y = 2, w = 4
    for (let i = 0; i < 6; i++) { const nx = x + span(r, -16, 16), ny = y + span(r, 12, 24); h.ink([x, y, (x + nx) / 2 + span(r, -3, 3), (y + ny) / 2, nx, ny], w, 0.6); if (r() < 0.6) h.ink([nx, ny, nx + span(r, -22, 22), ny + span(r, 6, 18)], w * 0.6, 1); x = nx; y = ny; w *= 0.72 }
  }, 0.5, 0)
  const roots = many(5, 130, 150, S, (h) => {
    const r = h.r
    for (let i = 0; i < 6; i++) {
      const x = 30 + i * 14, p = [x, 0]
      let q = x, y = 0
      for (let k = 0; k < 5; k++) { q += span(r, -14, 14); y += span(r, 14, 29); p.push(q, y); if (r() < 0.5) h.ink(curve([q, y, q + span(r, -12, 12), y + 10, q + span(r, -24, 24), y + 22]), 1.6, 1) }
      const w = span(r, 4, 9), l = curve(p)
      h.ink(l, w, 1)
      if (w > 6) h.chalk(l.slice(0, Math.floor(l.length / 5) * 2).map((v, k) => v - (k % 2 ? 0 : 1.6)), 2)
    }
  }, 0.5, 0)
  const strata = many(4, 420, 60, 1, (h) => { const r = h.r; for (let k = 0; k < 3; k++) { const y = 12 + k * 17, p: number[] = []; for (let x = span(r, 6, 90); x < span(r, 300, 412); x += 46) p.push(x, y + span(r, -5, 5)); if (p.length > 5) h.ink(curve(p), span(r, 1.2, 2.2), 1, 0.4) } })
  const finds = [
    // An ammonite.
    one(110, 110, S, (h) => {
      const p: number[] = [], q: number[] = []
      for (let t = 0; t < TAU * 2.6; t += 0.16) { const d = 46 * Math.exp(-t * 0.135); p.push(55 + Math.cos(t + 0.4) * d, 55 + Math.sin(t + 0.4) * d); q.push(d) }
      const ring: number[] = []; for (let t = 0; t < TAU; t += 0.3) ring.push(55 + Math.cos(t) * 45, 55 + Math.sin(t) * 43)
      h.wash(ring, 0.12); h.ink(p, 3.4, 0.6)
      for (let t = 0; t < TAU * 1.9; t += 0.2) { const d = 46 * Math.exp(-t * 0.135), e = d * 0.5; h.ink(curve([55 + Math.cos(t + 0.4) * d, 55 + Math.sin(t + 0.4) * d, 55 + Math.cos(t + 0.5) * (d + e) / 2, 55 + Math.sin(t + 0.5) * (d + e) / 2, 55 + Math.cos(t + 0.42) * e, 55 + Math.sin(t + 0.42) * e], 3), 1.3, 0.9) }
      h.shade([70, 100, 104, 50, 98, 84], -1.05, 4, 1); h.chalk(curve([16, 40, 28, 22, 48, 12]), 4)
    }),
    // A skull with one tooth.
    one(100, 100, S, (h) => {
      const top = curve([20, 62, 14, 40, 26, 18, 52, 10, 78, 20, 88, 44, 80, 62])
      h.wash([...top, 72, 84, 30, 84], 0.1); h.ink(top, 3.4); h.ink(curve([20, 62, 30, 68, 32, 82, 52, 88, 70, 82, 72, 68, 80, 62]), 2.8)
      for (const x of [36, 63]) { const o: number[] = []; for (let t = 0; t < TAU; t += 0.5) o.push(x + Math.cos(t) * 9.5, 46 + Math.sin(t) * 11); h.wash(o, 0.85); h.outline(o, 1.6, 1) }
      h.wash([50, 58, 45, 68, 55, 68], 0.85); for (let x = 38; x < 68; x += 6) h.ink([x, 72, x + span(h.r, -1, 1), 83], 1.6)
      h.shade([70, 80, 86, 38, 82, 62], -1.05, 4, 1.1); h.chalk(curve([24, 34, 34, 20, 52, 15]), 4.4)
    }),
    // The two balls, carved by whoever was here before.
    one(130, 110, S, (h) => {
      h.stone(8, 8, 112, 92, 2.6, 1)
      const ring = (x: number, y: number, d: number): number[] => { const o: number[] = []; for (let t = 0; t < TAU + 0.3; t += 0.35) o.push(x + Math.cos(t) * d, y + Math.sin(t) * d); return o }
      h.wash(ring(50, 60, 21), 0.8); h.ink(ring(50, 60, 21), 2.4); h.ink(ring(80, 46, 21), 2.6)
      h.chalk(curve([66, 38, 74, 30, 88, 30]), 3); for (let i = 0; i < 4; i++) h.chalk([70 + i * 4, 52 - i, 88 - i, 44 - i * 4], 3); h.chalk([38, 50, 46, 43], 2.4)
    }),
    // A big old key.
    one(130, 60, S, (h) => {
      const o: number[] = []; for (let t = 0; t < TAU + 0.3; t += 0.35) o.push(24 + Math.cos(t) * 17, 28 + Math.sin(t) * 15)
      h.ink(o, 5); h.ink([41, 28, 118, 30], 5.5, 0.3); h.ink([104, 31, 104, 48], 5, 0.3); h.ink([92, 31, 92, 43], 4.5, 0.3); h.chalk([44, 26, 100, 27], 2)
    }),
  ]

  const writing = (h: Hand, x: number, y: number, w: number, lines: number): void => {
    // Too hasty to read, as notes are.
    const r = h.r
    for (let l = 0; l < lines; l++) { let q = x; const end = x + w * (l === lines - 1 ? 0.55 : span(r, 0.85, 1)); while (q < end) { const word = span(r, 12, 34), p: number[] = []; for (let k = 0; k < word; k += 2.6) p.push(q + k, y + l * 15 + (r() < 0.18 ? -7 : Math.sin(k * 1.7) * 2.1 + span(r, -0.8, 0.8))); if (p.length > 5) h.ink(p, 1.25, 0.2, 0); q += word + 7 } }
  }
  const notes = [
    // How a ball leaves a wall, and why.
    one(250, 170, S, (h) => { h.ink([14, 146, 236, 144], 3); h.shade([14, 146, 236, 144, 230, 162, 20, 164], -1.05, 9, 1.1); const o = (x: number, y: number, d: number): number[] => { const l: number[] = []; for (let t = 0; t < TAU + 0.3; t += 0.35) l.push(x + Math.cos(t) * d, y + Math.sin(t) * d); return l }; h.wash(o(38, 34, 15), 0.75); h.ink(o(38, 34, 15), 2.2); h.ink(o(204, 38, 15), 2.2); h.chalk([196, 34, 206, 30], 3); h.ink([49, 47, 120, 143], 1.5, 0.5); h.ink([120, 143, 192, 50], 1.5, 0.5); h.ink([192, 50, 180, 56], 1.6); h.ink([192, 50, 189, 63], 1.6); h.ink([120, 20, 120, 143], 0.9, 0.5, 0.4); h.ink(curve([101, 118, 110, 111, 120, 109]), 1.3); h.ink(curve([120, 109, 130, 111, 139, 118]), 1.3); h.note('a', 104, 104, 17); h.note('a', 128, 104, 17); h.note('fig. I', 100, 14, 17) }),
    one(240, 110, S, (h) => { h.note('nota bene', 12, 24, 22, -0.03); writing(h, 12, 44, 210, 4); h.ink(curve([12, 30, 50, 28, 92, 30]), 1.6) }),
    one(200, 130, S, (h) => { const c: number[] = []; for (let t = 0; t < TAU + 0.3; t += 0.2) c.push(66 + Math.cos(t) * 48, 66 + Math.sin(t) * 48); h.ink(c, 1.6, 0.3); h.ink([6, 66, 128, 66], 0.9); h.ink([66, 6, 66, 126], 0.9); h.ink([66, 66, 106, 40], 2); h.note('r', 82, 50, 18); writing(h, 128, 34, 62, 4) }),
  ]

  // --- growing on it: the foot of each is at the anchor ---
  const tufts = many(9, 90, 66, S, (h, i) => {
    const r = h.r, n = 8 + (i % 4) * 3
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n * 2 - 1, x = 45 + t * 20, l = span(r, 16, 48) * (1 - t * t * 0.4), lean = t * 18 + span(r, -8, 8)
      h.ink(curve([x, 62, x + lean * 0.3, 62 - l * 0.55, x + lean, 62 - l], 5), span(r, 2, 3.8), 1)
      if (t < 0 && r() < 0.4) h.chalk(curve([x - 2, 58, x + lean * 0.3 - 2, 62 - l * 0.5, x + lean - 2, 64 - l], 5), 1.6)
    }
  }, 0.5, 0.94)
  const weeds = [
    // Thistle.
    one(90, 130, S, (h) => { const r = h.r; for (const [x, l] of [[45, 104], [30, 70], [62, 80]] as const) { const tx = x + span(r, -10, 10), ty = 126 - l; h.ink(curve([45, 126, (45 + x) / 2, 126 - l * 0.5, tx, ty]), 2.6); for (let k = 0; k < 9; k++) { const t = -Math.PI + (k / 8) * Math.PI; h.ink([tx, ty, tx + Math.cos(t) * 11, ty - 3 + Math.sin(t) * 14], 1.8, 1) } h.ink(curve([tx - 6, ty + 5, tx, ty + 9, tx + 6, ty + 5]), 4) } for (let k = 0; k < 6; k++) { const y = 118 - k * 13, s = k % 2 ? 1 : -1; h.ink(curve([45, y, 45 + s * 14, y - 8, 45 + s * 24, y - 3]), 2.4, 1) } h.chalk([38, 28, 42, 20], 2) }, 0.5, 0.97),
    // Fern.
    one(130, 90, S, (h) => { for (let i = 0; i < 6; i++) { const t = -2.75 + i * 0.47, l = 58, p = [65, 86]; for (let k = 1; k <= 5; k++) p.push(65 + Math.cos(t) * l * k / 5, 86 + Math.sin(t) * l * k / 5 + k * k * 0.6); const q = curve(p, 5); h.ink(q, 2, 1); for (let k = 6; k < q.length - 2; k += 4) { const s = 9 * (1 - k / q.length) + 2; for (const d of [-1, 1]) h.ink([q[k]!, q[k + 1]!, q[k]! + Math.cos(t + d * 1.1) * s, q[k + 1]! + Math.sin(t + d * 1.1) * s], 1.7, 1) } } }, 0.5, 0.95),
    // Reeds.
    one(80, 150, S, (h) => { const r = h.r; for (let i = 0; i < 7; i++) { const x = 18 + i * 7, l = span(r, 60, 130), e = x + span(r, -10, 12); h.ink(curve([x, 146, (x + e) / 2 - 2, 146 - l * 0.6, e, 146 - l]), 2, 0.9); if (i % 2) { h.ink([e, 146 - l, e + 1, 146 - l + 22], 6.5, 0.4); h.chalk([e - 2, 148 - l, e - 1, 160 - l], 1.6) } } }, 0.5, 0.97),
    // Mushrooms.
    one(100, 80, S, (h) => { for (const [x, l, R] of [[34, 34, 19], [62, 48, 25], [82, 22, 12]] as const) { const y = 76 - l, cap = curve([x - R, y + 6, x - R * 0.8, y - R * 0.5, x, y - R * 0.85, x + R * 0.8, y - R * 0.5, x + R, y + 6]); h.wash(cap, 0.16); h.ink([x - 3, 76, x - 2, y + 5], 2); h.ink([x + 4, 76, x + 3, y + 5], 2.4); h.ink(cap, 3); h.ink(curve([x - R, y + 6, x, y + 10, x + R, y + 6]), 2.2); h.shade([x + R * 0.1, y + 6, x + R * 0.9, y - R * 0.2, x + R, y + 6], -1.05, 3.4, 0.9); h.chalk(curve([x - R * 0.6, y - R * 0.3, x - R * 0.3, y - R * 0.6, x, y - R * 0.7]), 2.8) } }, 0.5, 0.96),
    // A snail that lives here and is nobody's enemy.
    one(70, 46, S, (h) => { const p: number[] = []; for (let t = 0; t < TAU * 2; t += 0.3) { const d = 14 * Math.exp(-t * 0.16); p.push(30 + Math.cos(-t + 2.6) * d, 25 + Math.sin(-t + 2.6) * d) } h.ink(p, 2.4); h.ink(curve([8, 42, 30, 42, 50, 41, 58, 32, 60, 24]), 2.6); h.ink([60, 24, 65, 15], 1.4); h.ink([59, 25, 57, 14], 1.4); h.chalk([22, 17, 30, 13], 2) }, 0.5, 0.95),
  ]
  const pebbles = many(5, 110, 46, S, (h) => {
    const r = h.r
    for (let i = 0; i < 4; i++) {
      const x = 16 + i * 24 + span(r, -5, 5), w = span(r, 7, 17), t = span(r, 6, 17), o = curve([x - w, 42, x - w * 0.9, 42 - t * 0.7, x - w * 0.2, 42 - t, x + w * 0.7, 42 - t * 0.75, x + w, 42])
      h.wash(o, 0.12); h.ink(o, 2.6, 0.4); h.ink([x - w, 42, x + w, 42.5], 1.6); h.shade([x + w * 0.1, 42, x + w * 0.8, 42 - t * 0.6, x + w, 42], -1.05, 3.4, 0.9); if (w > 10) h.chalk([x - w * 0.6, 42 - t * 0.7, x, 42 - t * 0.85], 2.2)
    }
  }, 0.5, 0.92)

  // --- props ---
  const board = (h: Hand, x0: number, x1: number, capL: boolean, capR: boolean): void => {
    const r = h.r, y0 = 12, y1 = 31, q = [x0, y0, x1, y0, x1, y1, x0, y1]
    h.wash(q, 0.55, WOOD); h.wash(q, 0.1)
    // Grain, a knot, and shade on the lower half.
    for (let k = 0; k < 4; k++) { const y = y0 + 4 + k * 4; h.ink(curve([x0, y, (x0 + x1) / 2, y + span(r, -1.4, 1.4), x1, y + span(r, -0.8, 0.8)]), 0.9, 0.3, 0.3) }
    h.shade([x0, y1 - 8, x1, y1 - 8, x1, y1, x0, y1], -1.05, 4.6, 1)
    h.ink([x0, y1, x1, y1 + span(r, -0.6, 0.6)], 3.2, 0); h.ink([x0, y0, x1, y0], 5.4, 0)
    h.chalk([x0 + (capL ? 6 : 0), y0 + 4.4, x1 - (capR ? 6 : 0), y0 + 4.2], 3.4)
    if (capL) { h.edge(x0, y0 - 2, x0 + 1, y1 + 2, 4.2, 2); h.ink([x0 + 9, y0 + 7, x0 + 10, y0 + 8], 3.4, 0) }
    if (capR) { h.edge(x1, y0 - 2, x1 - 1, y1 + 2, 4.6, 2); h.ink([x1 - 9, y0 + 7, x1 - 10, y0 + 8], 3.4, 0) }
  }
  // Middle pieces reach a little past their share, so the joints are hidden by the next one.
  const plankL = one(60, 60, S, (h) => { board(h, 8, 60, true, false); h.ink(curve([20, 32, 24, 46, 16, 56]), 2.4); h.ink([26, 32, 22, 44], 1.8) }, 8 / 60, 12 / 60)
  const plankM = many(3, 60, 44, S, (h) => board(h, 0, 60, false, false), 0, 12 / 44)
  const plankR = one(60, 60, S, (h) => { board(h, 0, 52, false, true); h.ink(curve([40, 32, 36, 44, 42, 54]), 2.2) }, 52 / 60, 12 / 60)

  const crate = one(96, 96, S, (h) => {
    const q = [13, 13, 83, 13, 83, 83, 13, 83]
    h.wash(q, 0.62, WOOD); h.wash(q, 0.06)
    for (let i = 0; i < 4; i++) { h.edge(14, 27 + i * 14, 82, 27 + i * 14, 1.7, 0); h.ink(curve([18, 21 + i * 14, 48, 20 + i * 14 + span(h.r, -2, 2), 78, 21 + i * 14]), 0.8, 0.6, 0.3) }
    h.wash([13, 72, 73, 13, 83, 13, 83, 23, 23, 83, 13, 83], 0.55, 0xb98a55); h.edge(13, 72, 73, 13, 2.6, 2); h.edge(23, 83, 83, 23, 2.6, 2)
    h.shade([48, 83, 83, 46, 83, 83], -1.05, 4.4, 1.2); h.outline(q, 5.6, 5)
    h.chalk([18, 18, 70, 17], 3.6); h.chalk([18, 22, 17.5, 62], 3); h.chalk([22, 66, 62, 26], 2.6)
    for (const [x, y] of [[19, 19], [77, 19], [77, 77], [19, 77]] as const) h.ink([x, y, x + 1, y + 1], 4, 0)
  })

  // A portcullis: this piece repeats upwards.
  const gate = one(84, 100, S, (h) => {
    for (const x of [18, 42, 66]) { h.wash([x - 5, 0, x + 5, 0, x + 5, 100, x - 5, 100], 0.75); h.ink([x - 5, 0, x - 5, 100], 2.6, 0); h.ink([x + 5, 0, x + 5, 100], 3.2, 0); h.chalk([x - 2.4, 2, x - 2.4, 97], 2.2) }
    for (const y of [22, 72]) { const q = [6, y - 6, 78, y - 6, 78, y + 6, 6, y + 6]; h.wash(q, 0.8); h.edge(6, y - 6, 78, y - 6, 2.6); h.edge(6, y + 6, 78, y + 6, 3.4); h.chalk([10, y - 3, 70, y - 3], 2.2); for (const x of [18, 42, 66]) { h.wash([x - 3.4, y - 3, x + 3.4, y - 3, x + 3.4, y + 3, x - 3.4, y + 3], 1); h.chalk([x - 2, y - 1.6, x + 1, y - 1.8], 1.8) } }
  }, 0.5, 1)
  const gateEnd = one(84, 46, S, (h) => { for (const x of [18, 42, 66]) { const q = [x - 7, 0, x + 7, 0, x, 42]; h.wash(q, 0.85); h.ink([x - 7, 0, x, 43], 3); h.ink([x + 7, 0, x, 43], 3.4); h.chalk([x - 3.4, 3, x - 1, 24], 2) } }, 0.5, 0)

  const bell = one(110, 110, S, (h) => {
    const side = curve([42, 14, 34, 26, 30, 52, 24, 78, 12, 92]), other = curve([68, 14, 76, 26, 80, 52, 86, 78, 98, 92]), body = [...side]
    for (let i = other.length - 2; i >= 0; i -= 2) body.push(other[i]!, other[i + 1]!)
    h.wash(body, 0.85, 0xd9a52c); h.wash(body, 0.05)
    h.shade([58, 90, 80, 40, 92, 90], -1.05, 4, 1.5); h.shade([70, 90, 82, 60, 96, 91], 0.3, 4.4, 1.1)
    h.ink(side, 4.6, 0.3); h.ink(other, 5.2, 0.3); h.ink(curve([12, 92, 34, 98, 76, 98, 98, 92]), 6, 0.3); h.ink(curve([42, 14, 55, 8, 68, 14]), 5, 0.3)
    h.ink(curve([25, 78, 55, 84, 85, 78]), 2); h.ink(curve([31, 48, 55, 53, 79, 48]), 1.8); h.ink(curve([49, 10, 46, 2, 55, 0, 64, 2, 61, 10]), 3)
    h.chalk(curve([42, 24, 38, 50, 32, 74]), 5); h.chalk(curve([24, 88, 40, 92, 54, 92]), 2.6)
  }, 0.5, 0.02)
  const tongue = one(30, 90, S, (h) => { h.ink([15, 0, 15, 70], 3.4, 0); h.wash([7, 72, 15, 64, 23, 72, 22, 82, 15, 86, 8, 82], 0.95); h.ink(curve([7, 74, 12, 65, 20, 66, 23, 76, 17, 86, 9, 83, 7, 74]), 3); h.chalk([11, 71, 14, 69], 2) }, 0.5, 0)
  const frame = one(220, 250, 1.2, (h) => {
    const beam = (x0: number, y0: number, x1: number, y1: number, w: number): void => { const l = Math.hypot(x1 - x0, y1 - y0), nx = (-(y1 - y0) / l) * w / 2, ny = ((x1 - x0) / l) * w / 2, q = [x0 + nx, y0 + ny, x0 - nx, y0 - ny, x1 - nx, y1 - ny, x1 + nx, y1 + ny]; h.wash(q, 0.62, WOOD); h.wash(q, 0.08); h.edge(q[0]!, q[1]!, q[6]!, q[7]!, 3.6, 3); h.edge(q[2]!, q[3]!, q[4]!, q[5]!, 4.4, 3); h.edge(q[4]!, q[5]!, q[6]!, q[7]!, 3.4, 2); h.edge(q[0]!, q[1]!, q[2]!, q[3]!, 3.4, 2); h.ink([x0 + (x1 - x0) * 0.1, y0 + (y1 - y0) * 0.1, x0 + (x1 - x0) * 0.8, y0 + (y1 - y0) * 0.8], 1, 1, 0.3) }
    beam(40, 24, 22, 248, 15); beam(180, 24, 198, 248, 15); beam(34, 78, 74, 30, 9); beam(186, 78, 146, 30, 9); beam(10, 22, 210, 22, 18)
    h.chalk([16, 17, 190, 17], 3.6); h.chalk([33, 60, 21, 200], 3); h.chalk([174, 60, 184, 200], 2.6)
    h.ink(curve([100, 30, 104, 38, 100, 46]), 3); h.ink(curve([120, 30, 116, 38, 120, 46]), 3)
    h.shade([28, 246, 36, 180, 30, 246], -1.05, 4, 1)
  }, 0.5, 1)

  const pole = one(40, 170, S, (h) => { h.wash([16, 12, 24, 12, 25, 168, 15, 168], 0.6, WOOD); h.edge(16, 12, 15, 168, 3, 2); h.edge(24, 12, 25, 168, 3.6, 2); h.chalk([18.6, 20, 18.4, 150], 2); h.ink(curve([12, 10, 14, 2, 26, 2, 28, 10, 20, 14, 12, 10]), 3.4, 0.3) }, 0.5, 1)
  const cloth = (h: Hand, lit: boolean): void => {
    const top = lit ? curve([6, 10, 40, 4, 74, 14, 116, 6]) : curve([6, 10, 16, 14, 24, 24, 26, 36]), low = lit ? curve([6, 66, 38, 60, 74, 72, 112, 62]) : curve([6, 92, 14, 98, 22, 92, 30, 100])
    const q = [...top, ...(lit ? [100, 34] : [])]; for (let i = low.length - 2; i >= 0; i -= 2) q.push(low[i]!, low[i + 1]!)
    h.wash(q, lit ? 0.92 : 0.2, lit ? GREEN : INK)
    if (lit) crayonFill(h.c, q, 0x23ad7f, { rand: h.r })
    h.ink(top, 3.6, 0.3); h.ink(low, 4, 0.3)
    if (lit) { h.ink([116, 6, 100, 34, 112, 62], 3.6, 0.3); h.chalk(curve([10, 15, 40, 9, 72, 19, 104, 13]), 3); h.shade([64, 70, 82, 16, 90, 18, 78, 72], -1.05, 4.4, 1.2); h.chalk([36, 36, 48, 50], 7); h.chalk([48, 50, 72, 22], 7) } else { h.ink(curve([26, 36, 24, 60, 30, 100]), 3.4, 0.4); h.ink(curve([14, 16, 13, 50, 16, 92]), 1.6); h.ink(curve([20, 24, 19, 60, 23, 90]), 1.4); h.shade([18, 98, 27, 50, 29, 98], -1.05, 4, 1.2) }
  }
  const flag = one(40, 106, S, (h) => cloth(h, false), 6 / 40, 10 / 106), flagLit = one(124, 80, S, (h) => cloth(h, true), 6 / 124, 10 / 80)

  // Red, sharp, crooked: grow upwards from the anchor.
  const thorns = many(5, 60, 80, S, (h, i) => {
    const r = h.r
    for (let k = 0; k < 3; k++) {
      const x = 14 + k * 15 + span(r, -3, 3), l = span(r, 36, 66) * (k === 1 ? 1.1 : 0.9), tip = x + span(r, -12, 12), w = span(r, 6, 9)
      const a1 = curve([x - w, 78, x - w * 0.5, 78 - l * 0.5, tip, 78 - l]), b1 = curve([tip, 78 - l, x + w * 0.7, 78 - l * 0.45, x + w, 78]), q = [...a1, ...b1]
      h.wash(q, 0.9, 0xd5341c); crayonFill(h.c, q, 0xf0301c, { rand: r }); crayonLine(h.c, a1, 3, { color: RED, rand: r })
      h.ink(b1, 2.8, 0.6); h.ink(a1, 1.8, 0.8); h.chalk([x - w * 0.45, 72, x - w * 0.1 + (tip - x) * 0.4, 78 - l * 0.55], 2); h.shade([x, 78, x + w * 0.5, 78 - l * 0.4, x + w, 78], -1.05, 3.4, 1)
    }
    if (i === 0) splatter(h.c, 30, 74, 3, { color: INK, rand: r })
  }, 0.5, 0.96)
  // The mark under something in the air: a few strokes on the ground right below it.
  const contact = one(80, 18, S, (h) => { for (let i = 0; i < 11; i++) { const t = (i / 10) * 2 - 1, l = 9 * (1 - t * t) + 3; h.ink([40 + t * 32 + l * 0.6, 3, 40 + t * 32 - l * 0.4, 3 + l], 2.4, 0.8, 0.2) } }, 0.5, 0.2)

  // --- the distance: fewer and thinner lines the further away ---
  const pier = (h: Hand, x: number, y0: number, y1: number, w: number, line: number): void => {
    h.wash([x - w / 2, y0, x + w / 2, y0, x + w / 2, y1, x - w / 2, y1], 0.09)
    h.edge(x - w / 2, y0, x - w / 2 + 2, y1, line, 6); h.edge(x + w / 2, y0, x + w / 2, y1, line * 1.2, 6)
    h.shade([x + w * 0.1, y0, x + w / 2, y0, x + w / 2, y1, x + w * 0.1, y1], -1.05, 7, line * 0.55)
    for (let y = y0 + 20; y < y1 - 10; y += span(h.r, 26, 58)) { const a1 = span(h.r, -0.5, 0), b1 = span(h.r, 0, 0.5); h.edge(x + a1 * w, y, x + b1 * w, y, line * 0.55, 2) }
    h.edge(x - w * 0.62, y0, x + w * 0.62, y0, line * 1.3, 4); h.edge(x - w * 0.56, y0 + 9, x + w * 0.56, y0 + 9, line * 0.8, 3)
  }
  const ring = (x: number, y: number, R: number, from: number, to: number, squash = 1): number[] => { const p: number[] = []; for (let i = 0; i <= 14; i++) { const t = from + ((to - from) * i) / 14; p.push(x + Math.cos(t) * R, y + Math.sin(t) * R * squash) } return p }
  const vault = (h: Hand, x: number, y: number, R: number, thick: number, from: number, to: number, line: number): void => {
    h.ink(ring(x, y, R, from, to), line, 0.5); h.ink(ring(x, y, R + thick, from, to), line * 1.1, 0.5)
    for (let t = from; t <= to + 0.01; t += 0.2) h.ink([x + Math.cos(t) * R, y + Math.sin(t) * R, x + Math.cos(t) * (R + thick), y + Math.sin(t) * (R + thick)], line * 0.6, 0.5)
  }
  const oak = (h: Hand, x: number, y: number, l: number, a0: number, w: number, depth: number, leaf: number): void => {
    const r = h.r, x1 = x + Math.cos(a0) * l, y1 = y + Math.sin(a0) * l, b0 = span(r, -0.16, 0.16) * l
    h.ink(curve([x, y, (x + x1) / 2 + Math.sin(a0) * b0, (y + y1) / 2 - Math.cos(a0) * b0, x1 + Math.cos(a0) * w * 0.4, y1 + Math.sin(a0) * w * 0.4], 6), w, depth === 0 ? [0, 0.8] : 0, 0)
    if (depth > 0) { h.ink([x1 - Math.cos(a0) * w, y1 - Math.sin(a0) * w, x1, y1], w * 0.92, 0, 0) }
    if (depth === 0) { if (leaf > 0) h.leaves(x1, y1, 26, 18, leaf, 8); return }
    const n = depth > 2 ? 2 : 3
    for (let i = 0; i < n; i++) oak(h, x1, y1, l * span(r, 0.62, 0.84), a0 + (i - (n - 1) / 2) * span(r, 0.55, 0.85) + span(r, -0.15, 0.15), w * 0.63, depth - 1, leaf)
  }
  const D = 0.85 // these are pale and thin, so fewer pixels do
  const near = [
    // A broken arch.
    one(520, 640, D, (h) => {
      pier(h, 90, 250, 640, 84, 3.4); pier(h, 420, 250, 640, 84, 3.4)
      vault(h, 255, 250, 124, 46, Math.PI, Math.PI * 1.62, 3.2); vault(h, 255, 250, 124, 46, Math.PI * 1.86, TAU, 3)
      for (let i = 0; i < 6; i++) h.stone(130 + i * 26, 640 - span(h.r, 20, 60), 30, 24, 2, 0)
      h.leaves(96, 230, 60, 34, 60, 11); for (let i = 0; i < 5; i++) { const x = 60 + i * 15, l = span(h.r, 50, 150); h.ink(curve([x, 250, x + 5, 250 + l * 0.5, x - 3, 250 + l]), 2, 1); for (let y = 12; y < l; y += 13) h.ink(curve([x, 250 + y, x + 8, 246 + y, x + 5, 254 + y], 4), 2) }
      h.ink(ring(255, 250, 196, Math.PI * 1.05, Math.PI * 1.95), 0.8, 1, 0.4); h.ink([255, 60, 255, 330], 0.8, 1, 0.4); h.note('fig. II', 270, 330, 28, -0.06)
    }, 0.5, 1, b),
    // A bare tree that has seen everything.
    one(480, 640, D, (h) => {
      // One solid trunk, darker on its right side, that the limbs grow out of.
      const lft = curve([196, 640, 214, 570, 210, 470, 222, 392, 218, 340]), rgt = curve([272, 340, 270, 400, 280, 470, 276, 570, 300, 640]), t = [...lft, ...rgt]
      h.wash(t, 0.8); h.ink(lft, 6, 0.2, 0); h.ink(rgt, 8, 0.2, 0)
      h.shade([252, 345, 272, 345, 280, 470, 298, 640, 262, 640], -1.05, 5.4, 2.4); for (let i = 0; i < 6; i++) h.ink(curve([218 + i * 10, 622, 222 + i * 8, 520, 226 + i * 7, 392]), 1.8, 1, 0.3)
      for (const s of [-1, 1]) for (let i = 0; i < 3; i++) h.ink(curve([248 + s * 30, 598 + i * 10, 248 + s * (66 + i * 12), 626, 248 + s * (100 + i * 26), 638]), 9 - i * 2, [0, 0.8], 0)
      const o = ring(240, 470, 13, 0, TAU, 1.5); h.wash(o, 0.7); h.outline(o, 2.4, 1)
      oak(h, 230, 362, 112, -2.15, 19, 4, 3); oak(h, 246, 356, 118, -1.4, 20, 4, 3); oak(h, 262, 384, 98, -0.65, 13, 3, 4)
    }, 0.52, 1, b),
    // Builders' scaffold with a wheel crane.
    one(440, 640, D, (h) => {
      for (const x of [70, 190, 310]) { h.edge(x, 90, x + 4, 640, 5, 10); h.edge(x + 7, 96, x + 11, 640, 2, 6) }
      for (const y of [200, 340, 480]) { h.wash([40, y, 340, y - 4, 340, y + 9, 40, y + 12], 0.2); h.edge(40, y, 344, y - 4, 4, 8); h.edge(40, y + 11, 344, y + 8, 3, 8) }
      h.edge(72, 480, 190, 340, 2.6); h.edge(192, 480, 312, 340, 2.6); h.edge(190, 340, 72, 200, 2.4)
      for (let y = 210; y < 476; y += 19) h.edge(214, y, 240, y - 1, 2, 2)
      h.edge(214, 196, 212, 484, 2.6); h.edge(241, 196, 240, 484, 2.6)
      const R = 62; h.ink(ring(254, 128, R, 0, TAU + 0.2), 4.4); h.ink(ring(254, 128, R - 12, 0, TAU + 0.2), 2); for (let t = 0.2; t < Math.PI; t += 0.52) h.edge(254 + Math.cos(t) * R, 128 + Math.sin(t) * R, 254 - Math.cos(t) * R, 128 - Math.sin(t) * R, 2, 0)
      h.edge(254, 128, 414, 30, 5, 4); h.ink([412, 32, 412, 250], 1.8, 0.2); h.stone(388, 250, 48, 34, 2.4, 0); h.note('a b c', 300, 212, 24, 0.04); h.note('fig. VII', 88, 172, 28, -0.05)
    }, 0.45, 1, b),
    // Stairs that lead nowhere.
    one(520, 480, D, (h) => {
      const p = [20, 480]; for (let i = 0; i < 9; i++) p.push(20 + i * 42, 480 - (i + 1) * 36, 20 + (i + 1) * 42, 480 - (i + 1) * 36)
      h.wash([...p, 398, 480], 0.09); for (let i = 0; i < p.length - 2; i += 2) h.edge(p[i]!, p[i + 1]!, p[i + 2]!, p[i + 3]!, i % 4 ? 3.6 : 2.4, 3)
      pier(h, 440, 60, 480, 84, 3.2); h.shade([200, 480, 392, 190, 398, 480], -1.05, 9, 1.7)
      for (let i = 0; i < 5; i++) h.edge(60 + i * 84, 412 - i * 72, 60 + i * 84, 340 - i * 72, 2.6, 2); h.edge(40, 356, 420, 30, 3.4, 8)
      vault(h, 210, 480, 60, 20, Math.PI, TAU, 2.2)
    }, 0.5, 1, b),
  ]
  near.push(
    // A colossal stone hand, pointing at nothing.
    one(360, 600, D, (h) => {
      const arm = [118, 600, 112, 470, 96, 400, 104, 330, 128, 296], back = [256, 600, 250, 480, 266, 420, 268, 350, 250, 300]
      h.wash([...arm, 140, 120, 176, 116, 184, 290, ...[250, 300, 268, 350, 266, 420, 250, 480, 256, 600]], 0.09)
      h.ink(curve(arm), 4); h.ink(curve(back), 5)
      h.ink(curve([128, 296, 134, 210, 138, 130, 156, 106, 176, 124, 180, 210, 182, 292]), 4) // the pointing finger
      h.ink(curve([182, 292, 190, 268, 212, 262, 222, 284, 222, 340, 206, 356, 190, 344]), 3.6); h.ink(curve([222, 290, 236, 276, 252, 286, 256, 312, 250, 356, 232, 366, 220, 350]), 3.6)
      h.ink(curve([104, 340, 78, 320, 62, 290, 74, 272, 98, 288, 126, 326, 150, 352, 186, 352]), 4)
      h.ink([140, 208, 158, 212, 178, 206], 2); h.ink([140, 214, 156, 218], 1.6); h.ink([144, 160, 160, 163, 176, 158], 1.8); h.ink(curve([148, 112, 158, 118, 168, 114]), 1.8)
      h.shade([214, 360, 266, 350, 252, 480, 256, 600, 220, 600], -1.05, 8, 1.9); h.shade([160, 130, 178, 130, 182, 292, 164, 292], -1.05, 7, 1.5); h.shade([86, 300, 126, 330, 140, 360, 108, 350], -1.05, 7, 1.4)
      h.ink([112, 470, 148, 486, 170, 470, 206, 492, 250, 480], 2.6, 0.6); h.ink([150, 484, 158, 530, 146, 570], 2, 1); h.leaves(120, 590, 60, 20, 40, 10)
      h.note('manus', 270, 200, 30, -0.08); h.ink(curve([268, 194, 230, 180, 188, 176]), 1.2, 1, 0.3)
    }, 0.5, 1, b),
    // What is left of a great round window.
    one(460, 620, D, (h) => {
      const cx = 230, cy = 220
      h.wash([30, 620, 30, 90, 90, 40, 150, 10, 250, 24, 300, 6, 410, 60, 430, 180, 430, 620], 0.08)
      h.edge(30, 620, 30, 90, 4, 6); h.ink([30, 90, 58, 66, 90, 40, 120, 34, 150, 10, 200, 28, 250, 24, 300, 6], 3.6, 0.3); h.ink([410, 60, 428, 110, 420, 150, 430, 180, 430, 620], 4.4, 0.3)
      for (const [R, l] of [[150, 4.6], [134, 2.2], [52, 3.2], [42, 1.8]] as const) h.ink(ring(cx, cy, R, R > 100 ? -0.9 : 0, R > 100 ? TAU * 0.8 : TAU + 0.2), l, 0.5)
      for (let i = 0; i < 12; i++) { const t = (i / 12) * TAU + 0.1; if (i > 9) continue; const c = Math.cos(t), q = Math.sin(t); h.edge(cx + c * 52, cy + q * 52, cx + c * 134, cy + q * 134, 2.8, 0); h.ink(ring(cx + Math.cos(t + 0.26) * 112, cy + Math.sin(t + 0.26) * 112, 24, t - 1.3, t + 1.8), 2, 0.6) }
      h.shade([250, 380, 430, 300, 430, 620, 300, 620], -1.05, 10, 1.7); for (let i = 0; i < 9; i++) h.stone(span(h.r, 40, 340), span(h.r, 400, 570), span(h.r, 44, 74), 30, 2, 0)
      h.ink(ring(cx, cy, 176, 0, TAU), 0.8, 1, 0.4); h.ink([cx, 20, cx, 420], 0.8, 1, 0.4); h.ink([40, cy, 420, cy], 0.8, 1, 0.4)
    }, 0.5, 1, b),
  )
  const mid = [
    one(300, 460, D, (h) => { // a drafting compass as tall as a house, halfway through its circle
      h.ink([150, 40, 66, 456], 5, 0.5); h.ink([164, 44, 82, 440], 2.6, 0.5); h.ink([156, 40, 240, 452], 5.4, 0.5); h.ink([142, 48, 226, 444], 2.4, 0.5)
      const k = ring(153, 36, 17, 0, TAU + 0.2); h.wash(k, 0.4); h.ink(k, 3.4); h.edge(153, 18, 153, -2, 4, 0); h.ink(curve([106, 236, 154, 250, 204, 234]), 2.6)
      h.ink(ring(66, 456, 176, -1.5, -0.02), 1.6, 0.8, 0.3); h.shade([160, 60, 200, 260, 220, 430, 230, 440, 172, 60], -1.05, 6, 1.3); h.note('r', 150, 452, 26)
    }, 0.5, 1, b),
    one(420, 460, D, (h) => { // a buttressed wall
      pier(h, 330, 60, 460, 96, 2.4); pier(h, 60, 200, 460, 50, 2.2); h.ink(ring(290, 330, 226, Math.PI * 1.04, Math.PI * 1.5), 2.4); h.ink(ring(290, 330, 250, Math.PI * 1.02, Math.PI * 1.5), 2.6)
      const w = ring(330, 150, 22, Math.PI, TAU); h.wash([...w, 352, 220, 308, 220], 0.3); h.ink([308, 220, 308, 150], 2); h.ink(w, 2); h.ink([352, 150, 352, 220], 2)
      h.outline([282, 60, 330, 8, 378, 60], 2.4, 4)
    }, 0.6, 1, b),
    one(300, 470, D, (h) => { // a round tower
      h.wash([80, 130, 220, 130, 226, 470, 74, 470], 0.09); h.edge(80, 130, 74, 470, 2.6); h.edge(220, 130, 226, 470, 3); h.shade([160, 134, 220, 134, 226, 470, 168, 470], -1.05, 8, 1.3)
      h.outline([62, 132, 150, 10, 238, 132], 2.8, 6); h.shade([160, 130, 154, 24, 232, 130], -1.05, 6, 1.4); h.ink(curve([62, 132, 150, 148, 238, 132]), 2.6)
      for (const [x, y] of [[118, 220], [150, 320], [112, 400]] as const) { const w = ring(x, y, 9, Math.PI, TAU); h.wash([...w, x + 9, y + 26, x - 9, y + 26], 0.55) }
      for (let i = 0; i < 14; i++) { const x = span(h.r, 86, 200), y = span(h.r, 170, 460); h.edge(x, y, x + span(h.r, 12, 30), y, 1.2, 0) }
      h.ink([150, 10, 150, -2], 2)
    }, 0.5, 1, b),
    one(420, 300, D, (h) => { // crags
      const p = [0, 300, 40, 210, 74, 226, 112, 96, 150, 60, 176, 130, 206, 118, 262, 24, 300, 90, 330, 84, 380, 220, 420, 300]
      h.wash(p, 0.09); for (let i = 0; i < p.length - 2; i += 2) h.edge(p[i]!, p[i + 1]!, p[i + 2]!, p[i + 3]!, 2.8, 5)
      for (const q of [[150, 60, 176, 130, 170, 260, 128, 200], [262, 24, 300, 90, 330, 250, 270, 180], [40, 210, 74, 226, 70, 300, 50, 290]]) h.shade(q, -1.05, 7, 1.5)
      h.ink([112, 96, 120, 170, 104, 240], 1.6, 1); h.ink([206, 118, 214, 200, 200, 280], 1.6, 1); h.ink([330, 84, 326, 170, 344, 250], 1.6, 1)
    }, 0.5, 1, b),
    one(260, 420, D, (h) => { // a fluted column with a broken head
      h.wash([92, 90, 172, 74, 176, 420, 88, 420], 0.09); h.edge(92, 90, 88, 420, 2.6); h.edge(172, 74, 176, 420, 3); for (let i = 1; i < 6; i++) h.ink([92 + i * 14, 92 - i * 3, 90 + i * 15, 418], i > 3 ? 2 : 1.2, 0.6, 0.2); h.shade([140, 84, 172, 78, 176, 420, 146, 420], -1.05, 7, 1.2)
      h.ink([92, 90, 108, 66, 122, 88, 140, 58, 158, 84, 172, 74], 2.8); h.stone(24, 384, 56, 34, 2.2, 0); h.ink(ring(214, 392, 26, 0, TAU + 0.2), 2.4); h.ink(ring(214, 392, 15, 0, TAU), 1.4)
    }, 0.5, 1, b),
    one(330, 420, D, (h) => { h.ink(curve([160, 420, 164, 350, 156, 276]), 12, 0, 0); oak(h, 157, 282, 74, -1.95, 9, 3, 4); oak(h, 158, 280, 70, -1.1, 9, 3, 4) }, 0.48, 1, b),
  ]
  const far = [
    one(560, 240, 0.75, (h) => { // a town on a hill
      h.ink(curve([0, 236, 90, 190, 200, 160, 330, 156, 470, 196, 560, 238]), 2.2)
      for (const [x, y, w, t] of [[150, 176, 30, 46], [190, 166, 40, 70], [240, 160, 26, 104], [280, 158, 46, 56], [330, 158, 34, 84], [372, 166, 44, 44]] as const) { h.edge(x, y, x, y - t, 1.7); h.edge(x + w, y, x + w, y - t, 2); h.outline([x - 3, y - t, x + w / 2, y - t - w * 0.7, x + w + 3, y - t], 1.8, 2); h.shade([x + w * 0.55, y, x + w, y - t, x + w, y], -1.05, 6, 1) }
    }, 0.5, 1, b),
    one(620, 260, 0.75, (h) => { const p = [0, 258, 70, 170, 120, 196, 210, 60, 262, 118, 320, 22, 392, 130, 440, 106, 530, 210, 620, 258]; for (let i = 0; i < p.length - 2; i += 2) h.edge(p[i]!, p[i + 1]!, p[i + 2]!, p[i + 3]!, 2, 5); h.shade([210, 60, 262, 118, 250, 220, 226, 150], -1.05, 8, 1.1); h.shade([320, 22, 392, 130, 380, 240, 338, 120], -1.05, 8, 1.1) }, 0.5, 1, b),
    one(600, 190, 0.75, (h) => { for (let i = 0; i < 7; i++) { const x = 30 + i * 84; h.edge(x, 60, x, 190, 1.8); h.edge(x + 18, 60, x + 18, 190, 2); if (i < 6) h.ink(ring(x + 51, 92, 33, Math.PI, TAU), 1.8) } h.edge(6, 50, 596, 44, 2.4, 6); h.edge(6, 34, 596, 30, 2, 6) }, 0.5, 1, b),
    one(200, 260, 0.75, (h) => { h.edge(70, 258, 82, 110, 2); h.edge(130, 258, 118, 110, 2.2); h.ink(curve([82, 110, 100, 84, 118, 110]), 2.2); h.shade([104, 250, 116, 120, 128, 250], -1.05, 7, 1.1); for (let i = 0; i < 4; i++) { const t = 0.5 + (i * TAU) / 4, x = 100 + Math.cos(t) * 88, y = 104 + Math.sin(t) * 88, nx = -Math.sin(t) * 14, ny = Math.cos(t) * 14; h.edge(100, 104, x, y, 2); h.outline([100 + Math.cos(t) * 24 + nx, 104 + Math.sin(t) * 24 + ny, x + nx, y + ny, x, y], 1.3, 2) } }, 0.5, 1, b),
  ]
  const sky = [
    one(260, 260, 1, (h) => { // the sun, with a face, as in the old maps
      h.ink(ring(130, 130, 52, 0, TAU + 0.15), 3); h.ink(ring(131, 129, 57, 0.3, TAU + 0.1), 1.4)
      for (let i = 0; i < 16; i++) { const t = (i / 16) * TAU, c = Math.cos(t), q = Math.sin(t); if (i % 2) h.ink(curve([130 + c * 64, 130 + q * 64, 130 + c * 84 - q * 7, 130 + q * 84 + c * 7, 130 + c * 100 + q * 6, 130 + q * 100 - c * 6, 130 + c * 120, 130 + q * 120]), 2.8, 0.9); else h.outline([130 + c * 62 - q * 9, 130 + q * 62 + c * 9, 130 + c * 112, 130 + q * 112, 130 + c * 62 + q * 9, 130 + q * 62 - c * 9], 2, 2) }
      h.ink(curve([104, 116, 112, 110, 121, 115]), 2.4); h.ink(curve([139, 115, 148, 110, 156, 116]), 2.4); h.ink([110, 122, 118, 122], 3, 0.2); h.ink([142, 122, 150, 122], 3, 0.2)
      h.ink(curve([131, 118, 126, 138, 134, 141]), 2); h.ink(curve([112, 152, 130, 161, 148, 151]), 2.4); h.shade([130, 180, 176, 150, 178, 108, 160, 158], -1.05, 6, 1.2)
    }, 0.5, 0.5, b),
    ...many(3, 340, 110, 1, (h) => { // clouds as rolled lines
      const r = h.r; let x = 24
      while (x < 280) { const R = span(r, 18, 34), y = 84 - R * 0.4, p: number[] = []; for (let t = Math.PI * 0.95; t < Math.PI * 2.5; t += 0.3) { const d = R * (1 - Math.max(0, t - Math.PI * 1.9) * 0.35); p.push(x + R + Math.cos(t) * d, y + Math.sin(t) * d) } h.ink(p, 2.4, 0.8); x += R * 1.35 }
      h.ink(curve([10, 90, 120, 94, 230, 90, 330, 95]), 2, 1); h.ink(curve([60, 101, 170, 104, 270, 100]), 1.5, 1)
    }, 0.5, 0.5, b),
    one(140, 70, 1, (h) => { for (const [x, y, s] of [[24, 40, 1], [66, 22, 0.8], [104, 44, 0.7]] as const) { h.ink(curve([x - 16 * s, y - 8 * s, x - 7 * s, y - 11 * s, x, y]), 2.4, 0.9); h.ink(curve([x, y, x + 8 * s, y - 13 * s, x + 18 * s, y - 9 * s]), 2.4, 0.9) } }, 0.5, 0.5, b),
  ]
  return { bold, thin, light, hatch: hatches, side, sideLit, over, deep, masonry, cracks, roots, strata, finds, notes, tufts, weeds, pebbles, plankL, plankM, plankR, crate, gate, gateEnd, bell, tongue, frame, pole, flag, flagLit, thorns, contact, near, mid, far, sky }
}
