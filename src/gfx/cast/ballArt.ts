// The drawings of the two balls. Ink is a heavy black blot of rubber with a little chalk light on it,
// Chalk its negative: powder white with ink shading. When the strike is spent the medium has run dry.
//
// A ball is stacked from layers that turn in different ways:
//   body     outline, tone and light. Baked for five directions of the light; mirrored that covers a full circle,
//            so the light stays at the upper left whichever way the ball is squashed.
//   tread    seam and grip, which turn as it rolls
//   eyes     always upright

import { C } from '../../palette.ts'
import {
  Atlas, arcPts, blobPts, chalkLine, contour, crayonLine, curve, flat, grainStyle, hatch, inkLine, inside, mix, pathOf, powder, type Ctx, type Rand,
} from '../brush.ts'
import type { Sprite } from '../api.ts'
import { takes, type Take } from './rig.ts'

const TAU = Math.PI * 2
export const R = 26
export const LIGHTS = 5 // directions of the light from 0 to a quarter turn
export const TREADS = 9 // turns of the seam over half a turn, after which it repeats
export const PX = 3

export type EyeKind = 'calm' | 'half' | 'set' | 'wide' | 'wince' | 'happy' | 'shut' | 'dizzy'

export interface BallSet {
  body: Take[] // by light
  spent: Take[]
  tread: Sprite[]; treadFast: Take
  mane: Take
  eyes: Record<EyeKind, Take>
  pupil: Take
}

export function ballSet(at: Atlas, id: 0 | 1): BallSet {
  const ink = id === 0, seed = 100 + id * 50, box = 66
  const body: Take[] = [], spent: Take[] = []
  for (let l = 0; l < LIGHTS; l++) {
    const lit = (l / (LIGHTS - 1)) * (TAU / 4)
    body.push(takes(at, 3, seed + l, box, box, PX, (c, r) => (ink ? inkBody : chalkBody)(c, r, lit)))
    spent.push(takes(at, 2, seed + 20 + l, box, box, PX, (c, r) => (ink ? inkSpent : chalkSpent)(c, r, lit)))
  }
  const tread: Sprite[] = []
  for (let i = 0; i < TREADS; i++) tread.push(takes(at, 1, seed + 30, 54, 54, PX, (c, r) => { c.rotate((i / TREADS) * Math.PI); treads(c, r, ink) })[0]!)
  const eye = (k: EyeKind, n: number): Take => takes(at, k === 'dizzy' ? 3 : 2, seed + 40 + n, 26, 30, 4, (c, r, i) => eyeOf(c, r, ink, k, i))
  return {
    body, spent, tread,
    treadFast: takes(at, 2, seed + 32, 54, 54, PX, (c, r) => blur(c, r, ink)),
    mane: takes(at, 3, seed + 34, 108, 74, 2.5, (c, r) => mane(c, r, ink), 0.72, 0.5),
    eyes: { calm: eye('calm', 0), half: eye('half', 1), set: eye('set', 2), wide: eye('wide', 3), wince: eye('wince', 4), happy: eye('happy', 5), shut: eye('shut', 6), dizzy: eye('dizzy', 7) },
    pupil: takes(at, 2, seed + 49, 12, 14, 4, (c, r) => pupil(c, r, ink)),
  }
}

// --- bodies ------------------------------------------------------------------------------

/** A piece of the disc like a waxing moon: between the rim and a flatter curve, around direction `dir`. */
function moon(dir: number, half: number, deep: number, rim = R - 1): number[] {
  const out: number[] = [], n = 22
  for (let i = 0; i <= n; i++) { const t = dir - half + (2 * half * i) / n; out.push(Math.cos(t) * rim, Math.sin(t) * rim) }
  for (let i = n; i >= 0; i--) {
    const k = (i / n) * 2 - 1, t = dir + half * k, q = rim - deep * (1 - k * k)
    out.push(Math.cos(t) * q, Math.sin(t) * q)
  }
  return out
}

function inkBody(c: Ctx, r: Rand, lit: number): void {
  const edge = blobPts(0, 0, R, R, 0.018, r)
  // A breath of chalk round it keeps black off black: strong towards the light, nearly gone on the other side.
  chalkLine(c, arcPts(0, 0, R + 1.6, R + 1.6, lit - 2.5, lit + 2.3), 3, { rand: r, press: 0.75, taper: 0.3 })
  chalkLine(c, arcPts(0, 0, R + 1.3, R + 1.3, lit + 2.1, lit + 3.9), 1.7, { rand: r, press: 0.5, taper: 0.3 })
  flat(c, edge, C.ink)
  // The brush went round twice, and not quite in the same place.
  inkLine(c, arcPts(0, 0, R - 1.2, R - 1.2, r() * TAU, 5.6 + r() * TAU), 3.4, { rand: r, taper: 0.3, wobble: 0.16, dry: 0.25 })
  inside(c, edge, () => {
    // Bounced light low on the dark side makes it a sphere and not a disc.
    hatch(c, moon(lit + Math.PI, 0.95, 7, R - 2.6), lit + Math.PI / 2 + 0.5, 2.3, 0.85, { rand: r, color: C.inkLight, a: 0.95, bend: -0.06 })
    // Light on matt rubber: one broad drag of chalk, and one small hard dab where it is brightest.
    chalkLine(c, arcPts(0, 0, 19.6, 19.6, lit - 0.98, lit + 0.62), 4.6, { rand: r, press: 0.42, taper: [0.35, 0.6] })
    chalkLine(c, arcPts(0, 0, 14.6, 14.6, lit - 0.7, lit + 0.12), 2, { rand: r, press: 0.2, taper: 0.5 })
    inkLine(c, arcPts(0, 0, 19.8, 19.8, lit - 0.5, lit - 0.06), 3.2, { rand: r, color: C.chalk, taper: 0.4 })
  })
}

function inkSpent(c: Ctx, r: Rand, lit: number): void {
  const edge = blobPts(0, 0, R - 0.5, R - 0.5, 0.022, r)
  chalkLine(c, arcPts(0, 0, R + 1.4, R + 1.4, lit - 1.7, lit + 1.5), 2, { rand: r, press: 0.5, taper: 0.35 })
  // Only a thin grey wash and the scratches of a dry brush are left of it.
  flat(c, edge, mix(C.ink, C.inkLight, 0.72))
  inside(c, edge, () => {
    c.fillStyle = grainStyle(c, mix(C.inkLight, C.chalk, 0.32), 0.42)
    c.fillRect(-30, -30, 60, 60)
    hatch(c, edge, lit + 1.9, 4.4, 2.6, { rand: r, loose: 0.9, taper: [0.1, 0.5], bend: 0.05 })
    hatch(c, moon(lit + Math.PI, 1.2, 15), lit + 1.2, 3.2, 1.7, { rand: r, loose: 0.6 })
    chalkLine(c, arcPts(0, 0, 19.6, 19.6, lit - 0.8, lit + 0.5), 3, { rand: r, press: 0.25, taper: 0.5 })
  })
  contour(c, edge, 3, { rand: r, from: lit, shade: 0.4 })
}

function chalkBody(c: Ctx, r: Rand, lit: number): void {
  const edge = blobPts(0, 0, R, R, 0.018, r)
  // The powder does not care much for the line drawn round it.
  powder(c, Math.cos(lit) * 5, Math.sin(lit) * 5, R + 2.5, { rand: r, press: 0.75 })
  flat(c, edge, C.chalk)
  inside(c, edge, () => {
    c.fillStyle = grainStyle(c, C.chalkShade, 0.3)
    pathOf(c, moon(lit + Math.PI, 2.1, 21)); c.fill()
    c.fillStyle = grainStyle(c, mix(C.chalkShade, C.ink, 0.22), 0.45)
    pathOf(c, moon(lit + Math.PI, 1.5, 10)); c.fill()
    // Shade that bends with the form, two layers deep at the darkest place.
    hatch(c, moon(lit + Math.PI + 0.1, 1.5, 12.5, R), lit + Math.PI + 0.75, 2.7, 1.25, { rand: r, bend: 0.1, loose: 0.6, taper: [0.05, 0.75] })
    hatch(c, moon(lit + Math.PI, 0.85, 6.5, R), lit + Math.PI - 0.5, 2.7, 1.05, { rand: r, bend: -0.06, taper: [0.05, 0.6] })
  })
  contour(c, edge, 3.7, { rand: r, from: lit, shade: 0.8, taper: 0.12, wobble: 0.1 })
}

function chalkSpent(c: Ctx, r: Rand, lit: number): void {
  const edge = blobPts(0, 0, R - 0.5, R - 0.5, 0.022, r)
  // Rubbed off: the paper shows through what is left.
  flat(c, edge, mix(C.chalkShade, C.ink, 0.3), 0.92)
  inside(c, edge, () => {
    c.fillStyle = grainStyle(c, C.chalk, 0.4)
    c.fillRect(-30, -30, 60, 60)
    hatch(c, edge, lit + 1.9, 6, 4, { rand: r, medium: 'chalk', color: C.chalk, press: 0.42, loose: 0.9 })
    hatch(c, moon(lit + Math.PI, 1.6, 15), lit + Math.PI + 0.75, 3, 1.2, { rand: r, bend: 0.1 })
  })
  contour(c, edge, 2.8, { rand: r, from: lit, shade: 0.6 })
}

// --- seam and grip -----------------------------------------------------------------------

/** Two arcs like on a tennis ball, and rows of small nubs in the outer fields. */
function treads(c: Ctx, r: Rand, ink: boolean): void {
  const line = ink ? mix(C.ink, C.chalk, 0.62) : C.ink, edge = blobPts(0, 0, R - 1.6, R - 1.6, 0, r)
  inside(c, edge, () => {
    for (let s = -1; s <= 1; s += 2) {
      const mid = s < 0 ? 0 : Math.PI, from = mid - 0.92, to = mid + 0.92
      const seam = arcPts(s * 32, 0, 22.5, 22.5, from, to), lip = arcPts(s * 32, 0, 20, 20, from, to)
      if (ink) {
        chalkLine(c, seam, 2.5, { rand: r, color: line, press: 0.72, taper: 0.05 })
        inkLine(c, lip, 0.8, { rand: r, color: C.inkLight, taper: 0.1 })
      } else {
        inkLine(c, seam, 2, { rand: r, taper: 0.08, swell: 0.2 })
        inkLine(c, lip, 0.8, { rand: r, taper: 0.1, a: 0.6 })
      }
      for (let i = -2; i <= 2; i++) {
        const t = mid + i * 0.3, x = s * 32 + Math.cos(t) * 14.2, y = Math.sin(t) * 14.2, dx = Math.cos(t) * 2.4, dy = Math.sin(t) * 2.4
        if (ink) crayonLine(c, [x - dx, y - dy, x + dx, y + dy], 1.9, { rand: r, color: line, press: 0.6 })
        else inkLine(c, [x - dx, y - dy, x + dx, y + dy], 1.5, { rand: r, taper: 0.2, a: 0.85 })
      }
    }
    // Stitches across the seam's middle.
    for (let s = -1; s <= 1; s += 2) for (let i = -1; i <= 1; i++) {
      const t = (s < 0 ? 0 : Math.PI) + i * 0.24, x = s * 32 + Math.cos(t) * 25.6, y = Math.sin(t) * 25.6
      if (ink) crayonLine(c, [x, y, x + Math.cos(t) * 3, y + Math.sin(t) * 3], 1.3, { rand: r, color: line, press: 0.45 })
      else inkLine(c, [x, y, x + Math.cos(t) * 3, y + Math.sin(t) * 3], 1, { rand: r, taper: 0.3, a: 0.7 })
    }
  })
}

/** Too fast for the eye: the pattern smears into rings. */
function blur(c: Ctx, r: Rand, ink: boolean): void {
  const color = ink ? mix(C.ink, C.chalk, 0.5) : C.ink
  for (const [q, w, n] of [[21.5, 1.5, 3], [17.5, 2, 2], [13, 1.4, 3], [8.5, 1.2, 1]] as const) for (let i = 0; i < n; i++) {
    const from = (i / n) * TAU + r() * 1.4, pts = arcPts(0, 0, q, q, from, from + (0.7 + r() * 0.8) * (3 / (n + 1)))
    if (ink) chalkLine(c, pts, w, { rand: r, color, press: 0.45, taper: 0.45 })
    else inkLine(c, pts, w * 0.8, { rand: r, taper: 0.5, a: 0.75 })
  }
}

// --- the launched ball ---------------------------------------------------------------------

/** What trails off a ball that was struck: a few hard brush marks torn from its back. Flies to the right. */
function mane(c: Ctx, r: Rand, ink: boolean): void {
  for (let i = 0; i < 7; i++) {
    const k = i / 3 - 1 + (r() - 0.5) * 0.12, y = k * (R - 1.5), x = -Math.sqrt(Math.max(0, R * R - y * y)) + 5, long = (24 + r() * 26) * (1.15 - 0.5 * Math.abs(k)), w = (6.5 - 3 * Math.abs(k)) * (0.8 + r() * 0.5)
    const end = y * 0.72 + (r() - 0.5) * 4, pts = [x, y, x - long * 0.5, (y + end) / 2 + (r() - 0.5) * 2, x - long, end]
    if (ink) {
      chalkLine(c, [x, y - w * 0.72, x - long * 0.55, (y + end) / 2 - w * 0.55], 1.4, { rand: r, press: 0.55, taper: 0.3 })
      inkLine(c, pts, w, { rand: r, dry: 0.75, taper: [0.02, 0.4] })
    } else {
      inkLine(c, [x, y + w * 0.62, x - long * 0.55, (y + end) / 2 + w * 0.5, x - long * 0.92, end + 1], 1.7, { rand: r, taper: [0.05, 0.8] })
      chalkLine(c, pts, w * 1.15, { rand: r, press: 0.95, taper: [0.02, 0.45] })
    }
  }
}

// --- eyes ----------------------------------------------------------------------------------
// The left eye; the right one is its mirror. Ink looks out of white eyes, Chalk out of black ones.

function eyeOf(c: Ctx, r: Rand, ink: boolean, k: EyeKind, take: number): void {
  const on = ink ? C.chalk : C.ink, off = ink ? C.ink : C.chalk
  const stroke = (pts: number[], w: number, color: number = on): void => inkLine(c, pts, w, { rand: r, color, taper: 0.22, wobble: 0.05 })
  switch (k) {
    case 'calm': case 'half': case 'set': case 'wide': {
      const w = k === 'wide' ? 7.3 : 6.1, h = k === 'wide' ? 9.6 : k === 'half' ? 7.6 : 8.3, e = blobPts(0, 0, w, h, 0.03, r)
      if (ink) flat(c, e, on)
      else { flat(c, blobPts(0, 0, w + 1, h + 1, 0.03, r), off); flat(c, e, on) }
      if (k === 'half') {
        // A heavy lid.
        flat(c, curve([-10, -11, 10, -11, 9, -1.6, 0, -2.6, -9, -1.2], true), off)
        stroke([-7.4, -1.4, 0, -2.5, 7, -1.6], 1.9)
      } else if (k === 'set') {
        // The lid slants towards the middle, and a brow presses on it.
        flat(c, [-11, -13, 12, -13, 11, 0.6, -10, -6.4], off)
        stroke([-9.4, -8.6, 0, -5, 8.6, 0], 3.3)
      }
      break
    }
    case 'shut': stroke([-6.6, 0, 0, 2.8, 6.6, 0.2], 2.7); break
    case 'happy': stroke([-6.8, 3.4, -3, -2.6, 2, -3, 6.6, 3.2], 3.2); break
    case 'wince': stroke([-6, -6, 5.4, 0.2], 3.1); stroke([5.6, -0.4, -5.4, 5.4], 3.1); break
    case 'dizzy': {
      const pts: number[] = [], turn = (take * TAU) / 3
      for (let i = 0; i <= 34; i++) { const t = i / 34, q = 0.6 + 7 * t, a = turn + t * TAU * 2.1; pts.push(Math.cos(a) * q, Math.sin(a) * q * 1.08) }
      inkLine(c, pts, 1.9, { rand: r, color: on, taper: [0.1, 0.25], wobble: 0.04 })
    }
  }
}

function pupil(c: Ctx, r: Rand, ink: boolean): void {
  if (ink) { flat(c, blobPts(0, 0, 3.3, 4.3, 0.04, r), C.ink); flat(c, blobPts(-1.1, -1.7, 1.05, 1.25, 0.05, r), C.chalk) }
  else flat(c, blobPts(0, 0, 2.3, 2.9, 0.06, r), C.chalk)
}
