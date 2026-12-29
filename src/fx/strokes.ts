// Every stroke, blot and scribble the effects and the lettering use, painted once onto two pages.
// Each comes in a few versions, so that nothing is ever stamped twice in a row, and moving things can
// change version twelve times a second as if they were drawn again.

import type { Painter, Sprite } from '../gfx/api.ts'
import { powder as dust, splatter } from '../gfx/brush.ts'
import { blob, brush, crayon, ctxOf, drop, flick, rng, sheet, swell, tooth, wander, zigzag, type Ctx, type Rand } from './kit.ts'

const SIZE = 2048, GAP = 4

interface Job { s: Sprite; scale: number; seed: number; draw: (c: Ctx, r: Rand) => void }

/** Collects the pictures first and paints them at the end, tallest first, because that fills the pages best. */
class Book {
  private jobs: Job[] = []

  /** w and h in world units; draw gets them with the origin at the anchor. */
  add(w: number, h: number, scale: number, ax: number, ay: number, draw: (c: Ctx, r: Rand) => void): Sprite {
    const uw = Math.ceil(w * scale), vh = Math.ceil(h * scale), s: Sprite = { page: 0, u: 0, v: 0, uw, vh, w: uw / scale, h: vh / scale, ax, ay }
    this.jobs.push({ s, scale, seed: (this.jobs.length + 11) * 7919, draw })
    return s
  }
  set(n: number, w: number, h: number, scale: number, ax: number, ay: number, draw: (c: Ctx, r: Rand, i: number) => void): Sprite[] {
    return Array.from({ length: n }, (_, i) => this.add(w, h, scale, ax, ay, (c, r) => draw(c, r, i)))
  }

  paint(p: Painter): void {
    this.jobs.sort((m, n) => n.s.vh - m.s.vh || n.s.uw - m.s.uw)
    let page = sheet(SIZE, SIZE), c = ctxOf(page), at: Sprite[] = [], x = GAP, y = GAP, row = 0
    const done = (): void => { const n = p.addPage(page); for (const s of at) s.page = n }
    for (const { s, scale, seed, draw } of this.jobs) {
      if (x + s.uw + GAP > SIZE) { x = GAP; y += row + GAP; row = 0 }
      if (y + s.vh + GAP > SIZE) { done(); page = sheet(SIZE, SIZE); c = ctxOf(page); at = []; x = y = GAP; row = 0 }
      s.u = x; s.v = y
      c.save()
      c.beginPath(); c.rect(x, y, s.uw, s.vh); c.clip()
      c.translate(x + s.ax * s.uw, y + s.ay * s.vh)
      c.scale(scale, scale)
      draw(c, rng(seed))
      c.restore()
      x += s.uw + GAP
      row = Math.max(row, s.vh)
      at.push(s)
    }
    done()
  }
}

export interface Strokes {
  /** [ink, chalk] in these: the same thing in either ball's medium. */
  slash: Sprite[][]; spray: Sprite[][]; burst: Sprite[][]; star: Sprite[][]; ring: Sprite[][]; dash: Sprite[][]; crumb: Sprite[][]; mark: Sprite[][]; smear: Sprite[][]
  /** The ribbon behind a ball: [medium][how dry, 0 fresh to 2 nearly gone][version] */
  trail: Sprite[][][]
  puff: Sprite[][] // [how far gone][version]
  dot: Sprite[]; mini: Sprite[]
  redStar: Sprite[]; scribble: Sprite[]; piece: Sprite[]; stain: Sprite[]; coil: Sprite[]; loop: Sprite[]
  plank: Sprite[]; scrap: Sprite[]; plus: Sprite[]; cross: Sprite[]
  streak: Sprite[]; edge: Sprite[]
  // lettering
  swipe: Sprite[]; torn: Sprite[]; keyInk: Sprite[]; keyChalk: Sprite[]; under: Sprite[]; tally: Sprite[]; strike: Sprite[]; arrow: Sprite[]; warn: Sprite[]; inkBall: Sprite; chalkBall: Sprite
}

const made = new WeakMap<Painter, Strokes>()

/** Paints the pages on the first call, so call it while loading. */
export function strokes(p: Painter): Strokes {
  let s = made.get(p)
  if (!s) made.set(p, s = paint(p))
  return s
}

const WHITE = 0xffffff

const line = (x0: number, y0: number, x1: number, y1: number, bend = 0) => (t: number): [number, number] => {
  const dx = x1 - x0, dy = y1 - y0, k = Math.sin(t * Math.PI) * bend
  return [x0 + dx * t - dy * k, y0 + dy * t + dx * k]
}

function paint(p: Painter): Strokes {
  const a = new Book()

  // --- in either medium ---------------------------------------------------------------

  // The slash of a launch: comes in thin, digs in, and is flung out dry.
  const slash = [
    a.set(3, 390, 178, 1.25, 0.13, 0.5, (c, r, i) => {
      const bend = [-0.085, 0.07, -0.03][i]!
      brush(c, r, line(-38, 0, 322, 0, bend), swell(74 + 8 * i, 0.26, 0.6), { wet: 0.42, hairs: 26, rough: 2.6 })
      for (let k = 0; k < 14; k++) { const d = 60 + r() * 260; drop(c, d, -d * bend * 0.4 + (r() - 0.5) * 100, 1 + 4 * r() ** 2, (r() - 0.5) * 0.7, 6 + r() * 14) }
    }),
    a.set(3, 390, 178, 1.25, 0.13, 0.5, (c, r, i) => {
      const bend = [-0.085, 0.07, -0.03][i]!
      brush(c, r, line(-38, 0, 322, 0, bend), swell(80 + 6 * i, 0.3, 0.6), { wet: 0.6, hairs: 15, rough: 3 })
      // The further it goes, the less of the grain it still reaches.
      for (let k = 0; k < 6; k++) tooth(c, -52 + k * 66, -89, 66, 178, 0.2 + 0.09 * k, r, true)
      dust(c, 60, 0, 62, { color: WHITE, angle: 0, aim: 0.8, press: 0.25, rand: r })
    }),
  ]
  // Thrown forward: wet drops, or a cloud of powder.
  const spray = [
    a.set(4, 270, 170, 1.25, 0.16, 0.5, (c, r, i) => flick(c, r, 226, 0.42 + 0.05 * i, 9)),
    a.set(3, 270, 170, 1.25, 0.16, 0.5, (c, r, i) => {
      // A cone of powder: thick where it leaves the ball, thinner and wider as it goes.
      for (let k = 0; k < 6; k++) { const f = k / 5; dust(c, 14 + 168 * f, (r() - 0.5) * 36 * f, 26 + 42 * f, { color: WHITE, press: 0.85 - 0.7 * f, angle: 0, aim: 0.5, rand: r }) }
      if (i) tooth(c, -44, -85, 270, 170, 0.16 * i, r)
    }),
  ]
  // Going off all round.
  const burst = [
    a.set(6, 200, 200, 1.25, 0.5, 0.5, (c, r, i) => splatter(c, 0, 0, [36, 29, 42, 33, 25, 38][i]!, { color: WHITE, rand: r, drops: 1.7, tails: 1.3 })),
    a.set(5, 200, 200, 1.25, 0.5, 0.5, (c, r, i) => dust(c, 0, 0, 78 + 4 * i, { color: WHITE, press: 0.95 - 0.09 * i, rand: r })),
  ]
  // An impact star: single strokes flicked outwards round an empty middle, no two alike.
  const rays = (c: Ctx, r: Rand, n: number, inner: number, outer: number, fat: number, wet: number): void => {
    const turn = r() * 6
    for (let i = 0; i < n; i++) {
      const an = turn + ((i + (r() - 0.5) * 0.55) / n) * Math.PI * 2, from = inner * (0.8 + 0.5 * r()), to = outer * (0.5 + 0.5 * r() ** 0.7), x = Math.cos(an), y = Math.sin(an)
      brush(c, r, line(x * from, y * from, x * to, y * to, (r() - 0.5) * 0.1), swell(fat * (0.55 + 0.8 * r()), 0.05, 1.5), { wet, hairs: 5, rough: 0.8 })
    }
  }
  const star = [
    a.set(3, 230, 230, 1.1, 0.5, 0.5, (c, r, i) => { rays(c, r, 15 + i * 3, 25, 113, 15, 0.8); for (let k = 0; k < 16; k++) { const an = r() * 6.3, d = 60 + 50 * r(); drop(c, Math.cos(an) * d, Math.sin(an) * d, 0.8 + 2.6 * r() ** 2, an, 4 + r() * 8) } }),
    a.set(3, 230, 230, 1.1, 0.5, 0.5, (c, r, i) => { rays(c, r, 15 + i * 2, 24, 113, 19, 0.9); tooth(c, -115, -115, 230, 230, 0.34, r) }),
  ]
  // A circle in one breath with the brush. It never quite closes.
  const round = (c: Ctx, r: Rand, rad: number, fat: number, wet: number): void => {
    const from = r() * 6, wob = wander(r, 6)
    brush(c, r, (t) => { const an = from + t * 5.9, q = rad * (1 + wob(t) * 0.035 + t * 0.03); return [Math.cos(an) * q, Math.sin(an) * q * 0.97] }, (t) => fat * (0.45 + 0.75 * Math.sin(Math.min(1, t * 1.2 + 0.12) * Math.PI) ** 0.6) * (t < 0.03 ? t / 0.03 : 1), { wet, hairs: 9, rough: 1.2 })
  }
  const ring = [
    a.set(3, 256, 256, 1, 0.5, 0.5, (c, r, i) => round(c, r, 108, 17 + i * 3, 0.52)),
    a.set(3, 256, 256, 1, 0.5, 0.5, (c, r, i) => { round(c, r, 108, 20 + i * 2, 0.8); tooth(c, -128, -128, 256, 256, 0.42, r) }),
  ]
  // Flicks beside something fast.
  const dash = [
    a.set(4, 150, 16, 1.4, 1, 0.5, (c, r) => brush(c, r, line(-146, 0, -3, 0, (r() - 0.5) * 0.06), (t) => 8.5 * t ** 0.7 * (t > 0.94 ? (1 - t) / 0.06 : 1), { wet: 1, hairs: 3, rough: 0.8 })),
    a.set(4, 150, 16, 1.4, 1, 0.5, (c, r) => { brush(c, r, line(-146, 0, -3, 0, (r() - 0.5) * 0.06), (t) => 10 * t ** 0.6 * (t > 0.94 ? (1 - t) / 0.06 : 1), { wet: 1, hairs: 3, rough: 1.4 }); tooth(c, -150, -8, 150, 16, 0.42, r, true) }),
  ]
  // What flies off: drops of ink, crumbs of chalk. Drops point the way they fly.
  const crumb = [
    a.set(5, 40, 20, 2, 0.72, 0.5, (c, _r, i) => { c.fillStyle = '#fff'; drop(c, 2, 0, 5.4 + (i % 3) * 1.2, 0, 12 + i * 3) }),
    a.set(5, 26, 26, 2, 0.5, 0.5, (c, r) => { c.fillStyle = '#fff'; blob(c, r, 0, 0, 9, 0.42); tooth(c, -13, -13, 26, 26, 0.26, r) }),
  ]
  // What stays on ground and walls. Drawn for a surface at the top (y = 0) with the terrain below it.
  const mark = [
    a.set(6, 150, 120, 1.25, 0.5, 0.3, (c, r, i) => {
      c.save(); c.scale(1, 0.72); splatter(c, 0, 12, 24 + 3 * (i % 3), { color: WHITE, rand: r, drops: 1.4, tails: 1.1 }); c.restore()
      // A few runs that found their way down.
      for (let k = 0; k < 2 + (i % 3); k++) { const x = (r() - 0.5) * 52, l = 18 + r() * 38, w = 1.6 + r() * 1.8; brush(c, r, line(x, 8, x + (r() - 0.5) * 3, 14 + l), (t) => w * (1 - t * 0.45), { wet: 1, hairs: 1, rough: 0.3 }); blob(c, r, x, 14 + l, w * 1.1, 0.1) }
    }),
    a.set(5, 150, 120, 1.25, 0.5, 0.3, (c, r, i) => {
      c.save(); c.scale(1, 0.68); dust(c, 0, 14, 60 + 2 * i, { color: WHITE, press: 0.8, rand: r }); c.restore()
      // Struck into the grain on impact: a few short radiating scratches.
      for (let k = 0; k < 7; k++) { const an = 0.2 + r() * 2.7, d = 20 + r() * 12; crayon(c, r, [Math.cos(an) * d, Math.sin(an) * d * 0.7, Math.cos(an) * (d + 26), Math.sin(an) * (d + 26) * 0.7], 2.6, 1, 0.6) }
      tooth(c, -75, -36, 150, 120, 0.2, r)
    }),
  ]
  // A ball that skids leaves a stroke along the surface.
  const smear = [
    a.set(4, 170, 26, 1.4, 0.5, 0.3, (c, r, i) => brush(c, r, line(-82, 4, 82, 5, (r() - 0.5) * 0.03), swell(13 + i, 0.24, 0.45), { wet: 0.3, hairs: 9, rough: 1.3 })),
    a.set(4, 170, 26, 1.4, 0.5, 0.3, (c, r, i) => { brush(c, r, line(-82, 5, 82, 5, (r() - 0.5) * 0.03), swell(16 + i, 0.3, 0.45), { wet: 0.7, hairs: 6, rough: 1.8 }); tooth(c, -85, -8, 90, 26, 0.45, r, true); tooth(c, 5, -8, 80, 26, 0.68, r, true) }),
  ]

  // The ribbon behind a ball is laid out of these, end to end and overlapping. 64 long, 40 wide.
  const bristle = (c: Ctx, r: Rand, hairs: number, solid: boolean, chance: number): void => {
    c.fillStyle = '#fff'
    if (solid) {
      const top = wander(r, 9), low = wander(r, 9)
      c.beginPath()
      for (let i = 0; i <= 24; i++) c.lineTo(-36 + i * 3, -17.5 + top(i / 24) * 1.8)
      for (let i = 24; i >= 0; i--) c.lineTo(-36 + i * 3, 17.5 + low(i / 24) * 1.8)
      c.fill()
    }
    for (let j = 0; j < hairs; j++) {
      if (r() > chance) continue
      const y = ((j + 0.5) / hairs - 0.5) * 37 + (r() - 0.5) * 2, w = (40 / hairs) * (0.5 + r()), from = r() < 0.7 ? -37 : -20 * r(), to = r() < 0.7 ? 37 : 24 * r()
      brush(c, r, line(from, y, to, y + (r() - 0.5) * 2), () => w, { wet: 1, hairs: 1, rough: 0.5 })
    }
  }
  const trail = [
    [
      a.set(3, 72, 42, 1.4, 0.5, 0.5, (c, r) => bristle(c, r, 13, true, 1)),
      a.set(4, 72, 42, 1.4, 0.5, 0.5, (c, r) => bristle(c, r, 13, false, 0.8)),
      a.set(4, 72, 42, 1.4, 0.5, 0.5, (c, r) => bristle(c, r, 12, false, 0.36)),
    ],
    [
      a.set(3, 72, 42, 1.4, 0.5, 0.5, (c, r) => { bristle(c, r, 13, true, 1); tooth(c, -36, -21, 72, 42, 0.32, r, true) }),
      a.set(4, 72, 42, 1.4, 0.5, 0.5, (c, r) => { bristle(c, r, 11, true, 1); tooth(c, -36, -21, 72, 42, 0.58, r, true) }),
      a.set(4, 72, 42, 1.4, 0.5, 0.5, (c, r) => { bristle(c, r, 11, true, 1); tooth(c, -36, -21, 72, 42, 0.8, r) }),
    ],
  ]
  // Dust: a dab of chalk powder that breaks up.
  const puff = [0.3, 0.5, 0.72].map((holes, k) => a.set(4, 64, 64, 1.3, 0.5, 0.5, (c, r) => {
    c.fillStyle = '#fff'
    for (let i = 0; i < 5; i++) { const an = r() * 6.3, d = 9 * r() + k * 2; blob(c, r, Math.cos(an) * d, Math.sin(an) * d, 13 + 5 * r() - k, 0.24) }
    tooth(c, -32, -32, 64, 64, holes, r)
    c.fillStyle = '#fff'
    for (let i = 0; i < 26 + k * 16; i++) { const an = r() * 6.3, d = 14 + 16 * r(), s = 0.8 + r() * 1.3; c.fillRect(Math.cos(an) * d, Math.sin(an) * d, s, s) }
  }))
  // The aiming line: dabs of ink for Ink, short chalk dashes for Chalk.
  const dot = a.set(4, 14, 14, 3, 0.5, 0.5, (c, r) => { c.fillStyle = '#fff'; blob(c, r, 0, 0, 4.7, 0.16) })
  const mini = a.set(4, 26, 12, 3, 0.5, 0.5, (c, r) => { brush(c, r, line(-10.5, 0, 10.5, (r() - 0.5) * 2, 0.04), swell(7.5, 0.45, 0.35), { wet: 1, hairs: 1, rough: 0.8 }); tooth(c, -13, -6, 26, 12, 0.24, r, true) })

  // --- the beasts' red crayon -----------------------------------------------------------

  const redStar = a.set(3, 230, 230, 1.1, 0.5, 0.5, (c, r, i) => {
    const n = 10 + i, turn = r() * 6
    for (let k = 0; k < n; k++) {
      const an = turn + ((k + (r() - 0.5) * 0.5) / n) * Math.PI * 2, x = Math.cos(an), y = Math.sin(an), to = 78 + 34 * r(), w = 6 + 5 * r()
      // Each ray is scribbled out and back.
      crayon(c, r, [x * 26 - y * w, y * 26 + x * w, x * to, y * to, x * 30 + y * w * 0.2, y * 30 - x * w * 0.2, x * to * 0.86, y * to * 0.86, x * 26 + y * w, y * 26 - x * w], 4.6, 1, 1.5)
    }
    crayon(c, r, zigzag(r, 0, 0, 70, 58, 9, 0.4), 4.4, 1, 2)
    tooth(c, -115, -115, 230, 230, 0.22, r)
  })
  const scribble = a.set(4, 150, 110, 1.25, 0.5, 0.5, (c, r, i) => { crayon(c, r, zigzag(r, 0, 0, 104, 76, 9 + i, 0.4), 5, 2, 2.4); tooth(c, -75, -55, 150, 110, 0.24, r, true, -0.9) })
  // What a beast comes apart into: the strokes it was drawn with.
  const piece = a.set(10, 56, 34, 1.8, 0.5, 0.5, (c, r, i) => {
    const l = 15 + (i % 5) * 2.2, h = i < 6 ? (r() - 0.5) * 24 : 0
    if (i < 7) crayon(c, r, [-l, h * 0.4, -l * 0.3, -h * 0.4, l * 0.4, -h * 0.35, l, h * 0.5], 6.5 + (i % 3) * 1.6, 2, 1.4)
    else { c.fillStyle = '#fff'; blob(c, r, 0, 0, 12, 0.34, 1.25, 0.9) }
    tooth(c, -28, -17, 56, 34, 0.24, r, true, r() * 3)
  })
  const stain = a.set(4, 170, 110, 1.2, 0.5, 0.26, (c, r, i) => {
    crayon(c, r, zigzag(r, 0, 16, 112 - i * 6, 48, 9 + i, 0.5), 5.2, 2, 3)
    for (let k = 0; k < 7; k++) { const an = 0.1 + r() * 2.9, d = 46 + r() * 20; crayon(c, r, [Math.cos(an) * d, 10 + Math.sin(an) * d * 0.6, Math.cos(an) * (d + 16), 10 + Math.sin(an) * (d + 16) * 0.6], 4, 1, 1) }
    tooth(c, -85, -29, 170, 110, 0.4, r, true, -0.7)
  })
  // Something is being drawn: a coil that is scribbled in, in three steps.
  const coil = a.set(3, 170, 170, 1.15, 0.5, 0.5, (c, _r, i) => {
    const r = rng(4242), pts: number[] = [], turns = [1.5, 2.9, 4.3][i]!, wob = wander(r, 14)
    for (let k = 0; k <= 90; k++) { const t = k / 90, an = t * turns * Math.PI * 2, d = 76 - 13.5 * (an / (Math.PI * 2)) + wob(t) * 7; pts.push(Math.cos(an) * d, Math.sin(an) * d * 0.94) }
    crayon(c, r, pts, 4.6, 1, 1.5)
    tooth(c, -85, -85, 170, 170, 0.22, r)
  })
  // A circle drawn round something in a hurry, twice.
  const loop = a.set(3, 150, 150, 1.3, 0.5, 0.5, (c, r) => {
    const pts: number[] = [], wob = wander(r, 12), from = r() * 6
    for (let k = 0; k <= 80; k++) { const t = k / 80, an = from + t * 12, d = 64 + wob(t) * 6; pts.push(Math.cos(an) * d, Math.sin(an) * d) }
    crayon(c, r, pts, 4, 1, 1)
    tooth(c, -75, -75, 150, 150, 0.2, r)
  })

  // --- things --------------------------------------------------------------------------

  const plank = a.set(4, 60, 22, 1.8, 0.5, 0.5, (c, r) => {
    const w = 21 + r() * 5, h = 5 + r() * 2.5, pts = [-w, -h * (0.5 + r() * 0.5), w * (0.7 + 0.3 * r()), -h, w, -h * 0.1, w * 0.8, h * (0.6 + 0.4 * r()), -w * 0.8, h, -w * (0.9 + 0.1 * r()), h * 0.2]
    c.fillStyle = '#a67c4a'
    c.beginPath()
    for (let i = 0; i < pts.length; i += 2) c.lineTo(pts[i]!, pts[i + 1]!)
    c.closePath(); c.fill()
    c.strokeStyle = '#17141f'; c.lineJoin = 'round'; c.lineWidth = 2.4; c.stroke()
    c.lineWidth = 1.1
    for (let i = 0; i < 2; i++) { const y = (i - 0.5) * h * 0.8; c.beginPath(); c.moveTo(-w * 0.7 * (0.4 + 0.6 * r()), y); c.lineTo(w * 0.7 * (0.4 + 0.6 * r()), y + (r() - 0.5) * 2); c.stroke() }
    c.strokeStyle = '#fffaf0'; c.lineWidth = 1.5
    c.beginPath(); c.moveTo(-w * 0.7, -h * 0.55); c.lineTo(w * 0.4, -h * 0.75); c.stroke()
  })
  // Torn paper for the celebration, some with a bit of drawing left on it.
  const scrap = a.set(6, 34, 34, 2, 0.5, 0.5, (c, r, i) => {
    const pts: number[] = [], n = 13
    for (let k = 0; k < n; k++) { const an = (k / n) * Math.PI * 2, q = 11 + 3.6 * r(); pts.push(Math.cos(an) * q * (1 + 0.25 * (i % 2)), Math.sin(an) * q) }
    c.fillStyle = '#fff'
    c.beginPath(); for (let k = 0; k < pts.length; k += 2) c.lineTo(pts[k]!, pts[k + 1]!); c.closePath(); c.fill()
    c.save(); c.clip()
    c.strokeStyle = 'rgba(23,20,31,.8)'; c.lineWidth = 1.6
    if (i % 3 === 0) for (let k = -3; k < 4; k++) { c.beginPath(); c.moveTo(k * 5 - 8, -14); c.lineTo(k * 5 + 4, 14); c.stroke() }
    if (i % 3 === 1) { c.beginPath(); c.arc(2, 3, 7, 0.4, 5); c.stroke() }
    c.restore()
  })
  const plus = a.set(3, 30, 30, 2.2, 0.5, 0.5, (c, r) => { crayon(c, r, [-9, 0, 9, (r() - 0.5) * 3], 6, 2, 1); crayon(c, r, [0, -9, (r() - 0.5) * 3, 9], 6, 2, 1); tooth(c, -15, -15, 30, 30, 0.2, r) })
  const cross = a.set(2, 40, 40, 2, 0.5, 0.5, (c, r) => { brush(c, r, line(-13, -12, 13, 13, 0.05), swell(6.5, 0.3, 0.5), { wet: 0.7, hairs: 3, rough: 0.6 }); brush(c, r, line(13, -13, -12, 12, -0.05), swell(6.5, 0.3, 0.5), { wet: 0.7, hairs: 3, rough: 0.6 }) })
  // Long strokes that point at an impact, and a fringe of them for the edge of the page.
  const streak = a.set(4, 420, 26, 1, 0, 0.5, (c, r, i) => brush(c, r, line(4, 0, 412, 0, (r() - 0.5) * 0.02), (t) => (12 + i * 2) * t ** 0.8, { wet: 0.75, hairs: 5, rough: 1 }))
  const edge = a.set(2, 150, 720, 0.8, 0, 0.5, (c, r) => {
    for (let i = 0; i < 30; i++) { const y = -345 + i * 24 + (r() - 0.5) * 14, l = 44 + 92 * r() * Math.sin(((i + 0.5) / 30) * Math.PI) ** 0.6; brush(c, r, line(-8, y, l, y + (r() - 0.5) * 26, 0.03), (t) => (10 + r() * 2) * (1 - t) ** 0.7, { wet: 0.7, hairs: 4, rough: 1.2 }) }
    tooth(c, 0, -360, 150, 720, 0.25, r, true)
  })

  // --- lettering -----------------------------------------------------------------------

  // One pull of a wide brush, for white words on it.
  const swipe = a.set(2, 1300, 200, 1, 0.5, 0.5, (c, r, i) => brush(c, r, line(-630, 8, 630, -6, i ? -0.012 : 0.01), (t) => 158 * Math.min(1, Math.sin(Math.min(1, t / 0.045) * Math.PI / 2) ** 0.7 + 0.12) * (1 - 0.12 * t), { wet: 0.66, hairs: 52, rough: 4 }))
  // Torn strips of lighter paper for one to four lines.
  const torn = [66, 108, 150, 192].map((h) => a.add(660, h + 16, 1.5, 0.5, 0.5, (c, r) => {
    const outline = (grow: number, rr: Rand): void => {
      const w = 322 + grow, y = h / 2 + grow, n = 60, m = 9, top = wander(rr, 34), low = wander(rr, 34), le = wander(rr, 8), ri = wander(rr, 8)
      c.beginPath()
      for (let i = 0; i <= n; i++) c.lineTo(-w + (2 * w * i) / n, -y + top(i / n) * 2.6)
      for (let i = 1; i < m; i++) c.lineTo(w + ri(i / m) * 5, -y + (2 * y * i) / m)
      for (let i = n; i >= 0; i--) c.lineTo(-w + (2 * w * i) / n, y + low(i / n) * 2.6)
      for (let i = m - 1; i > 0; i--) c.lineTo(-w + le(i / m) * 5, -y + (2 * y * i) / m)
      c.closePath()
    }
    // The torn edge shows the white inside of the paper.
    c.fillStyle = '#fffdf7'; outline(4, rng(5 + h)); c.fill()
    c.fillStyle = '#f1e6cf'; outline(0, rng(9 + h)); c.fill()
    c.save(); c.clip()
    for (let i = 0; i < 700; i++) { c.fillStyle = r() < 0.5 ? 'rgba(120,90,50,.10)' : 'rgba(255,255,255,.35)'; const l = 1 + r() * 7; c.fillRect((r() - 0.5) * 660, (r() - 0.5) * h, l, 0.8) }
    c.restore()
  }))
  // A key is a square dabbed with the brush: black for Ink, white with a drawn outline for Chalk.
  const square = (c: Ctx, r: Rand, w: number, half: number): void => {
    c.beginPath()
    const e = [0, 1, 2, 3].map(() => wander(r, 5)), n = 10
    for (let s = 0; s < 4; s++) for (let i = 0; i < n; i++) {
      const t = (i / n) * 2 - 1, k = e[s]!(i / n) * 1.5, q = half + k - Math.abs(t) ** 6 * 1.6
      c.lineTo(...([[t * w, -q], [w + k, t * half], [-t * w, q], [-w - k, -t * half]][s] as [number, number]))
    }
    c.closePath()
  }
  const widths = [15, 23, 34] // half widths, for one letter, a short word and a longer one
  const keyInk = widths.map((w) => a.add(w * 2 + 14, 44, 2.4, 0.5, 0.5, (c, r) => {
    c.fillStyle = '#fff'; square(c, r, w, 15.5); c.fill()
    for (let i = 0; i < 4; i++) { const y = -10 + i * 7; brush(c, r, line(w - 4, y, w + 5 + r() * 2, y + r() * 2), () => 3, { wet: 0.4, hairs: 2 }) }
  }))
  const keyChalk = widths.map((w) => a.add(w * 2 + 14, 44, 2.4, 0.5, 0.5, (c, r) => {
    c.fillStyle = '#fffaf0'; square(c, r, w, 15.5); c.fill()
    c.strokeStyle = '#17141f'; c.lineJoin = 'round'; c.lineWidth = 2.6; square(c, r, w, 15.5); c.stroke()
    c.lineWidth = 1.1; square(c, r, w + 0.8, 16); c.stroke()
    // shaded at the lower right like everything here
    for (let i = 0; i < 4; i++) { c.beginPath(); c.moveTo(w - 1 - i * 3.4, 14); c.lineTo(w - 1, 11 - i * 3.4); c.stroke() }
  }))
  const under = a.set(2, 190, 24, 2, 0, 0.5, (c, r, i) => brush(c, r, line(3, 1, 184, i ? 3 : -2, i ? -0.02 : 0.025), (t) => 11 * Math.min(1, (t / 0.06) ** 0.6) * (1 - 0.35 * t), { wet: 0.62, hairs: 6, rough: 1 }))
  const tally = a.set(5, 16, 46, 2.4, 0.5, 0.5, (c, r) => brush(c, r, line((r() - 0.5) * 4 + 1.5, -18, (r() - 0.5) * 4 - 1.5, 18, (r() - 0.5) * 0.08), swell(6, 0.35, 0.35), { wet: 0.78, hairs: 3, rough: 0.6 }))
  const strike = a.set(3, 50, 32, 2.4, 0.5, 0.5, (c, r) => brush(c, r, line(-20, 9, 20, -9, 0.05), swell(5.5, 0.3, 0.5), { wet: 0.6, hairs: 3, rough: 0.6 }))
  // Points along x. The first two for a ball, jagged red ones for a threat.
  const arrow = a.set(2, 44, 44, 2.4, 0.5, 0.5, (c, r) => { brush(c, r, line(-10, -14, 13, 0, -0.08), swell(8, 0.7, 0.5), { wet: 1, hairs: 2, rough: 0.7 }); brush(c, r, line(13, 0, -11, 14, -0.08), swell(8, 0.3, 0.5), { wet: 0.9, hairs: 2, rough: 0.7 }) })
  const warn = a.set(3, 74, 74, 2, 0.5, 0.5, (c, r) => {
    const n = 9, pts: number[] = []
    for (let i = 0; i < n * 2; i++) { const an = (i / (n * 2)) * Math.PI * 2, tip = i === 0 ? 34 : i & 1 ? 18 : 25 + 3 * r(); pts.push(Math.cos(an) * tip, Math.sin(an) * tip) }
    c.fillStyle = '#fff'
    c.beginPath(); for (let i = 0; i < pts.length; i += 2) c.lineTo(pts[i]!, pts[i + 1]!); c.closePath(); c.fill()
    tooth(c, -37, -37, 74, 74, 0.12, r)
  })
  const inkBall = a.add(34, 34, 3, 0.5, 0.5, (c, r) => {
    c.fillStyle = '#17141f'; blob(c, r, 0, 0, 13.5, 0.05); c.strokeStyle = '#fffaf0'; c.lineCap = 'round'; c.lineWidth = 2.6
    for (const x of [-2.5, 4]) { c.beginPath(); c.moveTo(x, -3.5); c.lineTo(x, 2.5); c.stroke() }
    c.lineWidth = 1.5; c.beginPath(); c.arc(0, 0, 10.5, 3.5, 4.5); c.stroke()
  })
  const chalkBall = a.add(34, 34, 3, 0.5, 0.5, (c, r) => {
    c.fillStyle = '#fffaf0'; blob(c, r, 0, 0, 13, 0.04); c.strokeStyle = '#17141f'; c.lineCap = 'round'; c.lineWidth = 2.2; c.stroke()
    c.lineWidth = 2.6
    for (const x of [-4, 2.5]) { c.beginPath(); c.moveTo(x, -3.5); c.lineTo(x, 2.5); c.stroke() }
    c.lineWidth = 1.1; for (let i = 0; i < 3; i++) { c.beginPath(); c.moveTo(3 + i * 2.6, 10.5 - i * 2); c.lineTo(9.5, 5 - i * 2.6); c.stroke() }
  })

  a.paint(p)
  return {
    slash, spray, burst, star, ring, dash, crumb, mark, smear, trail, puff, dot, mini, redStar, scribble, piece, stain, coil, loop, plank, scrap, plus, cross, streak, edge,
    swipe, torn, keyInk, keyChalk, under, tally, strike, arrow, warn, inkBall, chalkBall,
  }
}

const crop: Sprite = { page: 0, u: 0, v: 0, uw: 0, vh: 0, w: 0, h: 0, ax: 0, ay: 0 }
/**
 * Draws only the part of a stroke between two shares of its length, so that it can be pulled across
 * the page and run out again. Everything else as in painter.sprite.
 */
export function part(p: Painter, s: Sprite, from: number, to: number, x: number, y: number, sx: number, sy: number, angle: number, a: number, tint: number): void {
  const w = to - from
  if (w <= 0.005) return
  crop.page = s.page; crop.v = s.v; crop.vh = s.vh; crop.h = s.h; crop.ay = s.ay
  crop.u = s.u + s.uw * from; crop.uw = s.uw * w; crop.w = s.w * w
  crop.ax = (s.ax - from) / w
  p.sprite(crop, x, y, sx, sy, angle, a, tint)
}
