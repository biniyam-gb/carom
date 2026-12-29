// Signs drawn over the figures: warnings, weak spots, health, the parry ring, and the shots.
//
// Most are baked in white with a black edge and coloured when drawn (black stays black when multiplied),
// so one drawing serves for a warning, for danger and for a parry.

import { C } from '../../palette.ts'
import { Atlas, arcPts, blobPts, chalkLine, contour, crayonFill, crayonLine, curve, flat, hatch, inkLine, mix, splatter, type Ctx, type Rand } from '../brush.ts'
import { takes, type Take } from './rig.ts'

const TAU = Math.PI * 2, WHITE = 0xffffff

export const RING_WIDE = 80, RING_TIGHT = 42, ENSO = 39, DOME = 96, EDGE = 120

export interface Marks {
  ringWide: Take; ringTight: Take // a scribble that closes in
  bang: Take
  enso: Take; ensoThin: Take // the parry
  cross: Take // hit here
  dome: Take; hop: Take // where a slam lands, and the way there
  edge: Take; chevron: Take; spot: Take // a straight attack
  pip: Take; pipGone: Take; tick: Take
  bar: Take; barFill: Take
  star: Take; glint: Take
  burr: Take; burrTail: Take; blot: Take; blotTail: Take
  scrawl: Take // the first lines of something being drawn
}

/** A white stroke with a dark edge. */
function edged(c: Ctx, pts: number[], w: number, r: Rand, edge = 1.6, taper: number | [number, number] = 0.12): void {
  inkLine(c, pts, w + edge * 2, { rand: r, taper, wobble: 0.04 })
  crayonLine(c, pts, w, { rand: r, color: WHITE, press: 1, taper, wobble: 0.04 })
}

/** Round and round with a loose wrist: every turn a little beside the last. */
function rounds(R: number, turns: number, off: number, r: Rand): number[] {
  const out: number[] = [], n = Math.ceil(turns * 30), from = r() * TAU, p = r() * TAU, q = r() * TAU
  for (let i = 0; i <= n; i++) {
    const u = i / n, t = from + u * turns * TAU, k = R + off * (Math.sin(t * 0.63 + p) + 0.6 * Math.sin(t * 1.37 + q))
    out.push(Math.cos(t) * k, Math.sin(t) * k * (1 + 0.02 * Math.sin(p)))
  }
  return out
}

export function bakeMarks(at: Atlas): Marks {
  const ring = (R: number, w: number, turns: number, seed: number, scale: number): Take => takes(at, 3, seed, R * 2 + 26, R * 2 + 26, scale, (c, r) => {
    const pts = rounds(R, turns, w * 0.9, r)
    inkLine(c, pts, w * 0.75 + 2, { rand: r, taper: 0.05, a: 0.55, smooth: false })
    crayonLine(c, pts, w, { rand: r, color: WHITE, press: 1, taper: 0.05, smooth: false })
  })
  return {
    dome: takes(at, 2, 210, DOME * 2 + 24, DOME + 22, 1.6, (c, r) => {
      // A patch scribbled on the ground, as wide as the blow.
      const pts = arcPts(0, 0, DOME, DOME, -Math.PI, 0)
      crayonLine(c, pts, 4.5, { rand: r, color: WHITE, press: 1, taper: 0.03, over: 5 })
      hatch(c, [...pts], -0.9, 15, 2.6, { rand: r, medium: 'crayon', color: WHITE, press: 0.6, loose: 1, taper: 0.2 })
      crayonLine(c, [-DOME - 6, 1, -30, 3, 40, 0, DOME + 6, 2], 6.5, { rand: r, color: WHITE, press: 1, taper: 0.08 })
    }, 0.5, (DOME + 11) / (DOME + 22)),
    ringWide: ring(RING_WIDE, 3.4, 2.15, 201, 1.7),
    ringTight: ring(RING_TIGHT, 5.2, 2.3, 202, 2.3),
    enso: takes(at, 3, 204, ENSO * 2 + 24, ENSO * 2 + 24, 2.3, (c, r) => {
      // One breath, one stroke: it starts wet and runs dry before it closes.
      const from = r() * TAU, pts = arcPts(0, 0, ENSO, ENSO * 0.98, from, from + TAU * 0.965)
      inkLine(c, pts, 9.4, { rand: r, taper: [0.02, 0.2], dry: 0.42, smooth: false })
      inkLine(c, pts, 5.8, { rand: r, color: WHITE, taper: [0.03, 0.2], dry: 0.42, smooth: false })
    }),
    ensoThin: takes(at, 2, 205, ENSO * 2 + 14, ENSO * 2 + 14, 2.1, (c, r) => {
      const from = r() * TAU, pts = arcPts(0, 0, ENSO, ENSO, from, from + TAU * 1.03)
      inkLine(c, pts, 5, { rand: r, taper: 0.1, smooth: false })
      inkLine(c, pts, 2.6, { rand: r, color: WHITE, taper: 0.1, smooth: false })
    }),
    bang: takes(at, 3, 203, 30, 56, 3, (c, r) => {
      // Two dabs of a loaded brush, leaning a little.
      const top = [3.5 + r() * 2, -23, 2 + r(), -8, -1.5, 6.5]
      const dab = (g: number, color: number): void => {
        const s = curve([top[0]! - 6.6 - g, top[1]! + 1 - g, top[0]! + 6.4 + g, top[1]! - 1.6 - g, top[2]! + 5 + g, -8, top[4]! + 2.4 + g * 0.8, 7 + g, top[4]! - 2.6 - g * 0.8, 6.6 + g, top[2]! - 5.6 - g, -8], true)
        flat(c, s, color)
        flat(c, blobPts(-3.2, 17, 5 + g, 4.7 + g, 0.09, r), color)
      }
      dab(3, C.ink); dab(0, WHITE)
      hatch(c, [top[0]! + 1, -20, top[0]! + 6, -21, 4, 4, 0, 4], 1.5, 2.6, 0.8, { rand: r, a: 0.55 })
    }),
    cross: takes(at, 3, 206, 40, 40, 3, (c, r) => {
      const j = (): number => (r() - 0.5) * 2.4
      const a = [-12 + j(), -12 + j(), j() * 0.5, j() * 0.5, 13 + j(), 12 + j()], b = [12 + j(), -13 + j(), j() * 0.5, j() * 0.5, -12 + j(), 13 + j()]
      inkLine(c, a, 9.6, { rand: r, taper: 0.12 }); inkLine(c, b, 9.6, { rand: r, taper: 0.12 })
      inkLine(c, a, 5.4, { rand: r, color: WHITE, taper: 0.16 }); inkLine(c, b, 5.4, { rand: r, color: WHITE, taper: 0.16 })
    }),
    hop: takes(at, 2, 211, 16, 12, 2.5, (c, r) => crayonLine(c, [-5, 1, 0, -1, 5, 0.6], 5, { rand: r, color: WHITE, press: 1 })),
    edge: takes(at, 3, 212, EDGE + 8, 10, 2, (c, r) => crayonLine(c, [-EDGE / 2 - 2, 0.6, -20, -1, 30, 1, EDGE / 2 + 2, -0.4], 3.4, { rand: r, color: WHITE, press: 1, taper: 0.03 })),
    chevron: takes(at, 3, 213, 26, 30, 2.5, (c, r) => {
      const j = (): number => (r() - 0.5) * 1.6
      crayonLine(c, [-7 + j(), -11 + j(), 8, j()], 5, { rand: r, color: WHITE, press: 1, taper: [0.2, 0.05] })
      crayonLine(c, [8.6, j() - 1, -7 + j(), 11 + j()], 5, { rand: r, color: WHITE, press: 1, taper: [0.05, 0.3] })
    }),
    spot: takes(at, 2, 214, 44, 44, 2.5, (c, r) => {
      crayonLine(c, rounds(15, 1.7, 1.6, r), 3.6, { rand: r, color: WHITE, press: 1, smooth: false })
      crayonLine(c, [-6, -6, 6, 6], 4, { rand: r, color: WHITE, press: 1 }); crayonLine(c, [6, -6, -6, 6], 4, { rand: r, color: WHITE, press: 1 })
    }),
    pip: takes(at, 3, 220, 12, 18, 4, (c, r) => edged(c, [0.8 + r(), -5.4, -0.4, 0, -0.8 - r(), 5.4], 3.6, r, 1.7, [0.1, 0.25])),
    pipGone: takes(at, 2, 221, 12, 18, 4, (c, r) => inkLine(c, [0.8 + r(), -5, -0.4, 0, -0.8 - r(), 5], 1.9, { rand: r, a: 0.75 })),
    tick: takes(at, 3, 222, 16, 10, 3, (c, r) => edged(c, [-4.6, 0.3, 0, -0.5, 4.8, 0.2], 3.2, r, 1.5)),
    bar: takes(at, 2, 223, 76, 16, 3, (c, r) => {
      const box = curve([-33, -3.6, -33, -3.6, 0, -4.4, 33, -3.8, 33, -3.8, 33.4, 3.8, 33.4, 3.8, 0, 4.2, -33.4, 3.6, -33.4, 3.6], true)
      flat(c, box, C.chalk, 0.85)
      contour(c, box, 2.2, { rand: r, shade: 0.5 })
    }),
    barFill: takes(at, 2, 224, 66, 10, 3, (c, r) => {
      hatch(c, [-31, -3, 31, -3, 31, 3, -31, 3], 2.0, 3, 3.2, { rand: r, medium: 'crayon', color: WHITE, press: 0.95, loose: 0.8, taper: 0.1 })
      crayonLine(c, [-31, 0.4, 0, -0.6, 31, 0.5], 4.6, { rand: r, color: WHITE, press: 0.8, taper: 0.02 })
    }),
    star: takes(at, 3, 225, 20, 20, 3, (c, r) => {
      const p: number[] = [], a0 = r()
      for (let i = 0; i <= 5; i++) { const t = a0 + (i * 2 * TAU) / 5; p.push(Math.cos(t) * 7, Math.sin(t) * 7) }
      inkLine(c, p, 4.4, { rand: r, smooth: false, taper: 0.05 }); inkLine(c, p, 2, { rand: r, color: WHITE, smooth: false, taper: 0.05 })
    }),
    glint: takes(at, 2, 226, 36, 36, 3, (c, r) => {
      for (let i = 0; i < 4; i++) { const t = (i * TAU) / 4 + 0.2 + r() * 0.1, a = 4, b = 12 + r() * 4; edged(c, [Math.cos(t) * a, Math.sin(t) * a, Math.cos(t) * b, Math.sin(t) * b], 2.8, r, 1.4, [0.1, 0.6]) }
    }),
    scrawl: takes(at, 3, 230, 100, 100, 2, (c, r) => {
      // How anyone starts a figure: a loose oval and two lines through it.
      crayonLine(c, rounds(36, 1.8, 3, r), 2.6, { rand: r, color: C.enemy, press: 0.6, smooth: false })
      crayonLine(c, [-44, 5, 0, -2, 45, -4], 1.9, { rand: r, color: C.enemy, press: 0.5 }); crayonLine(c, [3, -45, -2, 0, -4, 45], 1.9, { rand: r, color: C.enemy, press: 0.5 })
    }),

    // --- shots: radius 14 ---
    burr: takes(at, 3, 240, 54, 54, 3, (c, r) => {
      const n = 9, star: number[] = [], a0 = r()
      for (let i = 0; i < n; i++) {
        const t = a0 + ((i + (r() - 0.5) * 0.3) / n) * TAU, far = 19 + r() * 5, u = t + TAU / n / 2
        star.push(Math.cos(t) * far, Math.sin(t) * far, Math.cos(u) * 10.5, Math.sin(u) * 10.5)
      }
      flat(c, star, C.enemyDark)
      crayonFill(c, star, C.danger, { rand: r, press: 0.95, width: 4, angle: r() * 3 })
      contour(c, star, 2.8, { rand: r, shade: 0.5 })
      crayonLine(c, rounds(6, 2.2, 1.2, r), 2, { rand: r, color: mix(C.danger, C.chalk, 0.6), press: 0.8, smooth: false })
      flat(c, blobPts(0, 0, 3.4, 3.4, 0.15, r), C.ink)
    }),
    burrTail: takes(at, 3, 241, 60, 34, 2.5, (c, r) => {
      for (let i = -1; i <= 1; i++) crayonLine(c, [-8, i * 7.5, -26, i * 6 + (r() - 0.5) * 3, -38 - r() * 14 + Math.abs(i) * 10, i * 5], 3.8 - Math.abs(i), { rand: r, color: C.danger, press: 0.85, taper: [0.05, 0.7] })
    }, 0.92, 0.5),
    blot: takes(at, 3, 242, 62, 62, 3, (c, r) => {
      splatter(c, 0, 0, 13, { rand: r, color: C.parry, drops: 0.5, tails: 0.35 })
      flat(c, blobPts(0, 0, 12, 12, 0.03, r), C.parry)
      contour(c, blobPts(0, 0, 12.4, 12.4, 0.03, r), 2.6, { rand: r })
      const ring2 = arcPts(0, 0, 18.5, 18.5, r() * 6, r() * 6 + 6 + TAU)
      inkLine(c, ring2, 3.8, { rand: r, taper: 0.1, a: 0.9 }); inkLine(c, ring2, 2, { rand: r, color: mix(C.parry, C.chalk, 0.25), taper: 0.1 })
      chalkLine(c, arcPts(0, 0, 7.5, 7.5, -2.9, -1.5), 2.6, { rand: r, press: 0.9 })
    }),
    blotTail: takes(at, 3, 243, 84, 36, 2.5, (c, r) => {
      for (let i = -1; i <= 1; i++) inkLine(c, [-6, i * 7, -34, i * 6 + (r() - 0.5) * 3, -56 - r() * 18 + Math.abs(i) * 14, i * 4], 6 - Math.abs(i) * 2.4, { rand: r, color: C.parry, dry: 0.7, taper: [0.05, 0.5] })
    }, 0.94, 0.5),
  }
}
