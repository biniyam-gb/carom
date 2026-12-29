// What the beasts are made of: how a shape becomes flesh, steel, bone or wood, and the eyes they share.

import { C } from '../../palette.ts'
import { Atlas, blobPts, contour, crayonFill, crayonLine, curve, flat, hatch, inkLine, mix, onSide, type Ctx, type Rand } from '../brush.ts'
import { takes, type Take } from './rig.ts'

export interface Skin { base: number; ground: number; lit: number; dark: number }

export const RED: Skin = { base: mix(C.enemy, C.danger, 0.22), ground: mix(C.enemy, C.enemyDark, 0.6), lit: mix(C.enemy, C.chalk, 0.42), dark: C.enemyDark }
export const WINE: Skin = { base: mix(C.enemyDark, C.enemy, 0.3), ground: mix(C.enemyDark, C.ink, 0.35), lit: mix(C.enemy, C.chalk, 0.18), dark: mix(C.enemyDark, C.ink, 0.6) }
export const PINK: Skin = { base: mix(C.enemy, C.chalk, 0.52), ground: mix(C.enemy, C.chalk, 0.36), lit: mix(C.enemy, C.chalk, 0.8), dark: C.enemy }
export const STEEL: Skin = { base: C.armor, ground: mix(C.armor, C.ink, 0.5), lit: mix(C.armor, C.chalk, 0.62), dark: C.ink }
export const BONE: Skin = { base: mix(C.chalk, C.chalkShade, 0.35), ground: C.chalkShade, lit: C.chalk, dark: mix(C.chalkShade, C.ink, 0.5) }
export const WOOD: Skin = { base: mix(C.chalkShade, C.paperSand, 0.5), ground: mix(C.paperSand, C.inkLight, 0.3), lit: C.chalk, dark: mix(C.paperSand, C.ink, 0.62) }

export interface SkinOpts {
  line?: number // width of the outline
  deep?: number // how wide the bands of shade and light are
  angle?: number // of the crayon strokes
  width?: number
  ink?: number // 0..1, how much ink hatching sits in the shade
  light?: number // 0..1
}

/** A shape rubbed in with crayon, shaded on the lower right, lit on the upper left, and outlined in ink. */
export function skin(c: Ctx, poly: number[], s: Skin, r: Rand, o: SkinOpts = {}): void {
  const deep = o.deep ?? 7, angle = o.angle ?? -0.85, ink = o.ink ?? 0.8, light = o.light ?? 0.8
  flat(c, poly, s.ground)
  crayonFill(c, poly, s.base, { rand: r, angle, width: o.width ?? 4.5, press: 0.75 })
  onSide(c, poly, -deep, -deep * 1.15, () => hatch(c, poly, angle + 0.25, 2.8, 2.8, { rand: r, medium: 'crayon', color: s.dark, press: 0.7, loose: 0.7 }))
  if (ink > 0) onSide(c, poly, -deep * 0.62, -deep * 0.72, () => hatch(c, poly, angle + 0.5, 3, 1.05, { rand: r, a: ink, bend: 0.05, taper: [0.05, 0.5] }))
  if (light > 0) onSide(c, poly, deep * 0.55, deep * 0.6, () => hatch(c, poly, angle - 0.2, 2.6, 2.4, { rand: r, medium: 'crayon', color: s.lit, press: 0.35 + 0.4 * light, loose: 0.9, gaps: 0.12 }))
  contour(c, poly, o.line ?? 2.8, { rand: r })
}

export type EyeName = 'calm' | 'angry' | 'wide' | 'shut' | 'dizzy' | 'tired'
export type Eyes = Record<EyeName, Take> & { pupil: Take }

/** One set of eyes for all of them, 8 units in radius. Drawn as looking to the right; the brow falls towards the nose. */
export function bakeEyes(at: Atlas): Eyes {
  const eye = (k: EyeName, n: number): Take => takes(at, k === 'dizzy' ? 3 : 2, 300 + n, 26, 26, 3, (c, r, i) => {
    const ball = blobPts(0, 0, 8, 8.2, 0.035, r)
    if (k !== 'shut') { flat(c, ball, C.chalk); contour(c, ball, 2.5, { rand: r, shade: 0.5 }) }
    if (k === 'calm') { inkLine(c, [-8.6, -3.4, -3, -7.6, 4, -7.4, 8.8, -3], 3, { rand: r, taper: 0.2 }) }
    else if (k === 'angry') {
      flat(c, curve([-10, -10, -10, -10, 11, -10, 11, -10, 11, 0.4, 11, 0.4, 0, -3.6, -10, -6.4, -10, -6.4], true), C.enemyDark)
      inkLine(c, [-10.6, -8, -2, -5.4, 10.6, 0.6], 4.6, { rand: r, taper: [0.3, 0.12] })
    } else if (k === 'tired') {
      flat(c, curve([-9.4, -9, 9.4, -9, 8.8, 0, 0, 1.4, -8.8, 0.6], true), mix(C.enemy, C.enemyDark, 0.3))
      inkLine(c, [-9, 0.8, 0, 1.6, 9, 0], 2.8, { rand: r, taper: 0.2 })
    } else if (k === 'shut') { inkLine(c, [-8, -1, 0, 3, 8, -0.6], 3, { rand: r, taper: 0.25 }); inkLine(c, [-4, 2.6, -5, 5], 1.2, { rand: r }); inkLine(c, [4, 2.4, 5.2, 5], 1.2, { rand: r }) }
    else if (k === 'dizzy') {
      const p: number[] = [], turn = (i * Math.PI * 2) / 3
      for (let j = 0; j <= 30; j++) { const t = j / 30, q = 0.4 + 6.2 * t, a = turn + t * 12.5; p.push(Math.cos(a) * q, Math.sin(a) * q) }
      inkLine(c, p, 1.7, { rand: r, taper: 0.12, wobble: 0.03 })
    }
  })
  return {
    calm: eye('calm', 0), angry: eye('angry', 1), wide: eye('wide', 2), shut: eye('shut', 3), dizzy: eye('dizzy', 4), tired: eye('tired', 5),
    pupil: takes(at, 2, 310, 10, 10, 3, (c, r) => { flat(c, blobPts(0, 0, 2.9, 3.2, 0.06, r), C.ink); flat(c, blobPts(-1, -1.1, 0.8, 0.8, 0.05, r), C.chalk) }),
  }
}

/** Little marks that make a surface: warts, pores, dots. */
export function dots(c: Ctx, at: readonly number[], size: number, color: number, r: Rand): void {
  for (let i = 0; i < at.length; i += 2) flat(c, blobPts(at[i]!, at[i + 1]!, size * (0.7 + r() * 0.6), size * (0.6 + r() * 0.5), 0.1, r), color)
}

/** A row of hairs from a line, all leaning one way. */
export function fur(c: Ctx, along: ArrayLike<number>, gap: number, long: number, lean: number, width: number, r: Rand, color: number = C.ink, crayon = false): void {
  let left = gap * r()
  for (let i = 2; i < along.length; i += 2) {
    const x0 = along[i - 2]!, y0 = along[i - 1]!, x1 = along[i]!, y1 = along[i + 1]!, l = Math.hypot(x1 - x0, y1 - y0)
    while (left < l) {
      const k = left / l, x = x0 + (x1 - x0) * k, y = y0 + (y1 - y0) * k, t = Math.atan2(y1 - y0, x1 - x0) - Math.PI / 2 + lean + (r() - 0.5) * 0.45, q = long * (0.65 + r() * 0.6)
      const pts = [x - Math.cos(t) * 2, y - Math.sin(t) * 2, x + Math.cos(t + 0.12) * q * 0.5, y + Math.sin(t + 0.12) * q * 0.5, x + Math.cos(t - 0.1) * q, y + Math.sin(t - 0.1) * q]
      if (crayon) crayonLine(c, pts, width, { rand: r, color, taper: [0, 0.8], press: 0.9 })
      else inkLine(c, pts, width, { rand: r, color, taper: [0, 0.95] })
      left += gap * (0.7 + r() * 0.6)
    }
    left -= l
  }
}
